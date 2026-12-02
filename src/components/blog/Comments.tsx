// Comments on a blog post: the thread plus the form that adds to it.
//
// Rendered on the server with the post (so the comments are in the HTML) and hydrated in the
// browser for the form. Posting goes to this region's own /api/comments, which stores the comment
// and hands it back;
// the new comment is appended to the list without a reload.
//
// The anti-spam signals (a render timestamp and an interaction flag set on the first focus, the
// same pair the contact form sends) and the captcha follow src/components/site/CTA.tsx. There is
// deliberately no hidden honeypot field: browser autofill filled the old one and real visitors
// were dropped silently.
import { useRef, useState, type FormEvent } from "react";
import { Turnstile, TURNSTILE_ON, type TurnstileHandle } from "../site/Turnstile";
import { asset } from "@/brand/brand";
import { containsLink } from "@/lib/comment-text";
import { commentDate } from "@/lib/comment-date";
import type { PublicComment } from "@/data/comments";
import s from "./Comments.module.css";

type Field = "name" | "email" | "body";
type Errors = Partial<Record<Field, string>>;

const EMPTY = { name: "", email: "", body: "" };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** How long the "Posting..." state stays up at minimum, so a fast reply still reads as sending. */
const MIN_SENDING_MS = 500;

/**
 * This region's own comment endpoint.
 *
 * The site is built once per region, so the path has to carry that region's base: the India page
 * must post to "/in/api/comments", not "/api/comments". The un-prefixed path sent every region's
 * comments to the US build, which rejected the other regions' posts as unknown_post and stored
 * Australian ones under the United States. asset() applies the build's base, exactly as
 * LEADS.endpoint does for the contact form (src/brand/integrations.ts).
 */
const ENDPOINT = asset("/api/comments");

type Status = "idle" | "sending" | "sent" | "failed" | "captcha";

function validate(values: typeof EMPTY): Errors {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = "Please enter your name.";
  if (!EMAIL_RE.test(values.email.trim())) errors.email = "Please enter a valid email address.";
  const body = values.body.trim();
  if (!body) errors.body = "Please write a comment.";
  else if (containsLink(body)) errors.body = "Please do not include links in your comment.";
  return errors;
}

/** Submit button's "posting" indicator: a spinning ring, stopped under prefers-reduced-motion. */
function Spinner() {
  return (
    <svg className={s.spinner} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className={s.spinnerTrack} cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2.5" opacity="0.3" />
      <circle className={s.spinnerArc} cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="14 44" />
    </svg>
  );
}

export function Comments({ slug, initial, lang, timeZone }: { slug: string; initial: PublicComment[]; lang: string; timeZone: string }) {
  const [comments, setComments] = useState<PublicComment[]>(initial);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");
  const [token, setToken] = useState("");
  const captcha = useRef<TurnstileHandle>(null);
  // Sent as evidence of a real browser: a render timestamp (a submission too soon after the page
  // loaded is a bot) and a flag set on the first focus or keystroke in any field.
  const renderedAt = useRef(Date.now());
  const interacted = useRef(false);
  const markInteracted = () => {
    interacted.current = true;
  };

  const update = (field: Field) => (event: { target: { value: string } }) => {
    markInteracted();
    const next = { ...values, [field]: event.target.value };
    setValues(next);
    if (status !== "idle") setStatus("idle");
    // Once a field has shown an error, re-check it as the visitor types.
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: validate(next)[field] }));
  };

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    const first = (["name", "email", "body"] as Field[]).find((field) => found[field]);
    if (first) {
      setStatus("idle");
      return;
    }
    if (TURNSTILE_ON && !token) {
      setStatus("captcha");
      return;
    }
    setStatus("sending");
    const startedAt = Date.now();
    const wait = () => new Promise((resolve) => setTimeout(resolve, Math.max(0, MIN_SENDING_MS - (Date.now() - startedAt))));

    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          slug,
          name: values.name.trim(),
          email: values.email.trim(),
          body: values.body.trim(),
          rendered_at: renderedAt.current,
          interacted: interacted.current ? "1" : "",
          "cf-turnstile-response": token,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | { ok?: boolean; comment?: PublicComment; field?: string; message?: string }
        | null;

      if (response.ok && data?.comment) {
        const created = data.comment;
        await wait();
        setComments((prev) => [...prev, created]);
        setValues(EMPTY);
        setStatus("sent");
        return;
      }
      await wait();
      if (response.status === 403) {
        setStatus("captcha");
        return;
      }
      const field = data?.field && data.field in EMPTY ? (data.field as Field) : null;
      if (field) {
        setErrors((prev) => ({ ...prev, [field]: data?.message || "Please check this field." }));
        setStatus("idle");
        return;
      }
      setStatus("failed");
    } catch {
      await wait();
      setStatus("failed");
    } finally {
      captcha.current?.reset();
    }
  };

  return (
    <section id="comments" className={s.comments} aria-labelledby="comments-heading">
      <h2 id="comments-heading" className={s.heading}>
        Comments
        {comments.length > 0 && <span className={s.count}>{comments.length}</span>}
      </h2>

      {comments.length > 0 ? (
        <ol className={s.list}>
          {comments.map((comment) => (
            <li key={comment.id} className={s.item}>
              <p className={s.meta}>
                <span className={s.author}>{comment.name}</span>
                <span aria-hidden="true">·</span>
                <time dateTime={comment.createdAt}>{commentDate(comment.createdAt, lang, timeZone)}</time>
              </p>
              <p className={s.body}>{comment.body}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className={s.empty}>Be the first to comment.</p>
      )}

      <form className={s.form} onSubmit={onSubmit} noValidate aria-label="Post a comment">
        <div className={s.fields}>
          <label className={s.field}>
            <span className={s.label}>Name</span>
            <input
              type="text"
              name="name"
              autoComplete="name"
              maxLength={80}
              value={values.name}
              onChange={update("name")}
              onFocus={markInteracted}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "comment-name-error" : undefined}
              className={errors.name ? s.invalid : undefined}
            />
            {errors.name && (
              <span id="comment-name-error" className={s.error}>
                {errors.name}
              </span>
            )}
          </label>

          <label className={s.field}>
            <span className={s.label}>Email</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              maxLength={160}
              value={values.email}
              onChange={update("email")}
              onFocus={markInteracted}
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? "comment-email-error" : undefined}
              className={errors.email ? s.invalid : undefined}
            />
            {errors.email && (
              <span id="comment-email-error" className={s.error}>
                {errors.email}
              </span>
            )}
            <span className={s.hint}>Not published.</span>
          </label>
        </div>

        <label className={s.field}>
          <span className={s.label}>Comment</span>
          <textarea
            name="body"
            rows={4}
            maxLength={2000}
            value={values.body}
            onChange={update("body")}
            onFocus={markInteracted}
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={errors.body ? "comment-body-error" : undefined}
            className={errors.body ? s.invalid : undefined}
          />
          {errors.body && (
            <span id="comment-body-error" className={s.error}>
              {errors.body}
            </span>
          )}
        </label>

        <Turnstile ref={captcha} onToken={setToken} className={s.captcha} />

        <button type="submit" className={s.submit} disabled={status === "sending"} aria-busy={status === "sending" || undefined}>
          {status === "sending" ? (
            <span className={s.sending}>
              <Spinner />
              <span>Posting...</span>
            </span>
          ) : (
            "Post comment"
          )}
        </button>

        <p className={s.status} role="status" aria-live="polite">
          {status === "sent" && <>Thanks — your comment is live.</>}
          {status === "captcha" && <>Please complete the verification above, then post your comment again.</>}
          {status === "failed" && <>We could not post your comment just now. Please try again.</>}
        </p>
      </form>
    </section>
  );
}

export default Comments;
