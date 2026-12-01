// Contact — Agentcraft's closing banner copy in a
// dark section, pill tag | heading whose words fill from grey to white as it
// scrolls through + muted lead; then the form card (fields below,
// full-width white submit pill) in the right two columns and the direct
// contacts + "Book AI workshop" in the first column. Fields: name, email address,
// company name, phone number and "How can we help you?" (name and email always required;
// company, phone, and the message are required per-region, from /api/settings.json).
//
// Submitting validates the required fields, then POSTs the lead to the CRM / booking
// tool (LEADS.endpoint in src/brand/integrations.ts), shows a thank-you message, and
// pushes a generate_lead event for GTM (client P0, 2026-11-20). Until the endpoint is
// set, it falls back to opening the visitor's mail app with a pre-filled `mailto:`.

import { motion, useScroll, useTransform, type MotionValue } from "@/lib/motion";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import { BRAND, PRIMARY_CTA, whatsappHref } from "@/brand/brand";
import { REGION } from "@/brand/regions";
import { LEADS, track } from "@/brand/integrations";
import { formNameFor } from "@/brand/form-names";
import { NEXT_STEPS } from "@/data/services/shared";
import { Reveal } from "@/components/ui/Reveal";
import { Turnstile, TURNSTILE_ON, type TurnstileHandle } from "./Turnstile";
import { RollingText } from "@/components/ui/RollingText";
import { cn } from "@/lib/utils";
import s from "./CTA.module.css";

// Home defaults; service pages pass their own heading, lead and submit label.
// AI consulting positioning (client, 2026-11-20): the old line read like custom software development.
const HEADING = "Bring us a business problem. We will show where AI solves it.";
const LEAD = "Tell us about the workflow or decision you want to improve. A senior AI consultant will map where AI fits, what it should return, and how to prove it on your data first.";
const SUBMIT = PRIMARY_CTA.label;

type Field = "name" | "email" | "company" | "phone" | "message";
type Errors = Partial<Record<Field, string>>;
/** Which fields are required right now: name and email always, the rest following the
    per-region toggles read from /api/settings.json. */
type Required = Record<Field, boolean>;

type FieldSpec = {
  id: Field;
  label: string;
  type?: "text" | "email" | "tel";
  autoComplete?: string;
  inputMode?: "email" | "tel";
  multiline?: boolean;
};

const FIELD_DEFS: FieldSpec[] = [
  { id: "name", label: "Name", autoComplete: "name" },
  { id: "email", label: "Email address", type: "email", autoComplete: "email", inputMode: "email" },
  { id: "company", label: "Company name", autoComplete: "organization" },
  { id: "phone", label: "Phone number", type: "tel", autoComplete: "tel", inputMode: "tel" },
  { id: "message", label: "Tell us what you are working on", multiline: true },
];

const EMPTY: Record<Field, string> = { name: "", email: "", company: "", phone: "", message: "" };
// How long the "Sending..." state stays up at minimum, so it is visible even when the
// response comes back in well under that (a fast LAN or local dev server can resolve in
// 20-50ms, too fast to register as a spinner rather than a flicker).
const MIN_SENDING_MS = 700;
// Every field required by default, matching the server's own on-by-default settings, so the
// form matches server behavior before the /api/settings.json fetch below resolves.
const DEFAULT_REQUIRED: Required = { name: true, email: true, company: true, phone: true, message: true };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[\d\s().-]{7,20}$/;
// The domain list itself stays server-only; this is only shown if the server rejects an
// address and, for some reason, does not send its own message back.
const BUSINESS_EMAIL_FALLBACK = "Please use your work email address. Personal email providers like Gmail or Yahoo are not accepted.";
const FIELD_ERROR_FALLBACK: Record<Field, string> = {
  name: "Please enter your name.",
  email: BUSINESS_EMAIL_FALLBACK,
  company: "Please enter your company name.",
  phone: "Please enter a valid phone number.",
  message: "Please tell us how we can help.",
};

type SiteFlagsResponse = {
  businessEmailsOnly?: boolean;
  phoneMandatory?: boolean;
  companyNameRequired?: boolean;
  enquiryDetailMandatory?: boolean;
};

function validate(values: Record<Field, string>, required: Required): Errors {
  const errors: Errors = {};
  if (!values.name.trim()) errors.name = "Please enter your name.";
  if (!values.email.trim()) errors.email = "Please enter your email address.";
  else if (!EMAIL_RE.test(values.email.trim())) errors.email = "Please enter a valid email address.";
  if (required.company && !values.company.trim()) errors.company = "Please enter your company name.";
  if (required.phone && !values.phone.trim()) errors.phone = "Please enter your phone number.";
  else if (values.phone.trim() && !PHONE_RE.test(values.phone.trim())) errors.phone = "Please enter a valid phone number.";
  if (required.message && !values.message.trim()) errors.message = "Please tell us how we can help.";
  return errors;
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];

/** The visit's utm_* parameters, kept for the session so a lead from a later page still carries the campaign. */
function utmParams(): Record<string, string> {
  try {
    const fresh = new URLSearchParams(window.location.search);
    if (UTM_KEYS.some((k) => fresh.has(k))) {
      const found = Object.fromEntries(UTM_KEYS.filter((k) => fresh.get(k)).map((k) => [k, fresh.get(k)!]));
      sessionStorage.setItem("apta_utm", JSON.stringify(found));
      return found;
    }
    return JSON.parse(sessionStorage.getItem("apta_utm") ?? "{}");
  } catch {
    return {};
  }
}

function mailtoHref({ name, email, company, phone, message }: Record<Field, string>, topic: string, formName: string) {
  const who = company.trim() ? `${name.trim()} (${company.trim()})` : name.trim();
  const subject = `${topic}: ${who}`;
  const signature = [name, company, email, phone].map((v) => v.trim()).filter(Boolean).join("\n");
  const body = `${message.trim()}\n\n${signature}\n\nForm: ${formName}`;
  return `mailto:${BRAND.contact.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function Word({ word, i, n, progress }: { word: string; i: number; n: number; progress: MotionValue<number> }) {
  const color = useTransform(progress, [i / n, (i + 1) / n], ["var(--fill-from)", "var(--fill-to)"]);
  return (
    <motion.span className={s.word} style={{ color }}>
      {word}
    </motion.span>
  );
}

/** Words fill from grey to white as the heading scrolls through the viewport. */
function FillHeading({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.95", "end 0.7"] });
  const words = text.split(" ");
  return (
    <h2 ref={ref} className={s.heading} aria-label={text}>
      {words.map((w, i) => (
        <Fragment key={i}>
          <Word word={w} i={i} n={words.length} progress={scrollYProgress} />{" "}
        </Fragment>
      ))}
    </h2>
  );
}

function PhoneIcon() {
  return (
    <svg className={s.tagIcon} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M6.6 3.25H4.75a1.5 1.5 0 0 0-1.5 1.6c.4 6.2 5.7 11.5 11.9 11.9a1.5 1.5 0 0 0 1.6-1.5V13.4a1 1 0 0 0-.75-.97l-2.7-.68a1 1 0 0 0-.98.28l-1.07 1.1a9.6 9.6 0 0 1-4.53-4.53l1.1-1.07a1 1 0 0 0 .28-.98l-.68-2.7a1 1 0 0 0-.97-.75Z"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="4.75" width="14" height="10.5" rx="2" stroke="currentColor" strokeWidth="1.25" />
      <path d="m3.75 6 6.25 4.75L16.25 6" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 17.25s5.25-4.6 5.25-9a5.25 5.25 0 0 0-10.5 0c0 4.4 5.25 9 5.25 9Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
      <circle cx="10" cy="8.25" r="1.9" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}

/** Chat bubble (line icon, matching the row set) for the WhatsApp row. */
function ChatIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M10 3.25a6.75 6.75 0 0 0-5.85 10.12l-.9 3.38 3.45-.9A6.75 6.75 0 1 0 10 3.25Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
      <path d="M7.6 7.4c.15 2.2 2.8 4.85 5 5l.9-1.15-1.6-.8-.65.65c-.8-.35-1.6-1.15-1.95-1.95l.65-.65-.8-1.6-1.15.9Z" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
    </svg>
  );
}

function RowArrow() {
  return (
    <svg className={s.rowArrow} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M4.5 11.5 11.5 4.5M5.5 4.5h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Submit button's "sending" indicator: a spinning ring, stopped under prefers-reduced-motion. */
function Spinner() {
  return (
    <svg className={s.spinner} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className={s.spinnerTrack} cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2.5" opacity="0.3" />
      <circle className={s.spinnerArc} cx="12" cy="12" r="9.25" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="14 44" />
    </svg>
  );
}

function ContactForm({ submit, submitShort, topic, formName }: { submit: string; submitShort?: string; topic: string; formName: string }) {
  const [values, setValues] = useState<Record<Field, string>>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  // idle → sending → sent (CRM accepted it) | mailto (no endpoint: mail app opened) | failed
  const [state, setState] = useState<"idle" | "sending" | "sent" | "mailto" | "failed" | "captcha">("idle");
  const setSent = (on: boolean) => setState(on ? "sent" : "idle");
  const refs = useRef<Partial<Record<Field, HTMLInputElement | HTMLTextAreaElement | null>>>({});
  // Sent to the server as evidence of a real browser: a render timestamp (reject a submission
  // too soon after) and a flag set on the first focus/input a visitor makes in any field.
  // Replaces an earlier hidden-field honeypot, which Chrome's autofill kept finding ways to
  // fill in, silently dropping real visitors' submissions.
  const renderedAt = useRef(Date.now());
  const interacted = useRef(false);
  const markInteracted = () => {
    interacted.current = true;
  };
  const captcha = useRef<TurnstileHandle>(null);
  const [token, setToken] = useState("");
  // Only booleans come from the server; the server also enforces them, so the actual
  // domain list never has to reach the browser. Defaults match the server's on-by-default
  // settings, so the form behaves the same before this fetch resolves.
  const [businessEmailsOnly, setBusinessEmailsOnly] = useState(true);
  const [required, setRequired] = useState<Required>(DEFAULT_REQUIRED);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/settings.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: SiteFlagsResponse | null) => {
        if (cancelled || !data) return;
        if (typeof data.businessEmailsOnly === "boolean") setBusinessEmailsOnly(data.businessEmailsOnly);
        setRequired((prev) => ({
          ...prev,
          company: typeof data.companyNameRequired === "boolean" ? data.companyNameRequired : prev.company,
          phone: typeof data.phoneMandatory === "boolean" ? data.phoneMandatory : prev.phone,
          message: typeof data.enquiryDetailMandatory === "boolean" ? data.enquiryDetailMandatory : prev.message,
        }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const update = (field: Field) => (e: { target: { value: string } }) => {
    markInteracted();
    const next = { ...values, [field]: e.target.value };
    setValues(next);
    setSent(false);
    // Once a field has shown an error, re-check it as the visitor types.
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: validate(next, required)[field] }));
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validate(values, required);
    setErrors(found);
    const first = FIELD_DEFS.find((f) => found[f.id]);
    if (first) {
      setSent(false);
      refs.current[first.id]?.focus();
      return;
    }
    if (TURNSTILE_ON && !token) {
      setState("captcha");
      return;
    }
    const viaMail = () => {
      window.location.href = mailtoHref(values, topic, formName);
      track({ event: "generate_lead", form_topic: topic, form_name: formName, method: "mailto" });
      setState("mailto");
    };
    if (!LEADS.endpoint) return viaMail();
    setState("sending");
    const startedAt = Date.now();
    // Keeps the spinner/disabled state up for at least MIN_SENDING_MS, so a fast response
    // (same-LAN or local dev server) still reads as a deliberate "sending" state, not a flicker.
    const afterMinDelay = (run: () => void): void => {
      setTimeout(run, Math.max(0, MIN_SENDING_MS - (Date.now() - startedAt)));
    };
    const lead = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
    fetch(LEADS.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        ...lead,
        "form-name": formName,
        topic,
        page: window.location.href,
        region: REGION.id,
        rendered_at: renderedAt.current,
        interacted: interacted.current ? "1" : "",
        "cf-turnstile-response": token,
        ...utmParams(),
      }),
    })
      .then((r) => {
        // No lead endpoint here (static hosting) or no CRM key set yet: use the visitor's mail app.
        if (r.status === 404 || r.status === 503) return afterMinDelay(viaMail);
        if (r.status === 403) return afterMinDelay(() => setState("captcha"));
        if (r.status === 422) {
          return r
            .json()
            .catch(() => null)
            .then((data: { field?: string; message?: string } | null) => {
              afterMinDelay(() => {
                const field: Field = data?.field && data.field in EMPTY ? (data.field as Field) : "email";
                setErrors((prev) => ({ ...prev, [field]: data?.message || FIELD_ERROR_FALLBACK[field] }));
                setState("idle");
                refs.current[field]?.focus();
              });
            });
        }
        if (!r.ok) throw new Error(String(r.status));
        afterMinDelay(() => {
          track({ event: "generate_lead", form_topic: topic, form_name: formName, method: "crm" });
          setValues(EMPTY);
          setState("sent");
        });
      })
      .catch(() => afterMinDelay(() => setState("failed")))
      .finally(() => captcha.current?.reset());
  };

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate aria-label={submit} name={formName} data-form-name={formName}>
      <input type="hidden" name="form-name" value={formName} />
      <div className={s.fields}>
        {FIELD_DEFS.map((f) => {
          const id = `contact-${f.id}`;
          const error = errors[f.id];
          const isRequired = required[f.id];
          const label = f.id === "email" && businessEmailsOnly ? "Work email address" : f.label;
          const common = {
            id,
            name: f.id,
            placeholder: isRequired ? `${label} *` : label,
            required: isRequired,
            "aria-required": isRequired ? true : undefined,
            "aria-invalid": error ? true : undefined,
            "aria-describedby": error ? `${id}-error` : undefined,
            value: values[f.id],
            onChange: update(f.id),
            onFocus: markInteracted,
          } as const;
          return (
            <div key={f.id} className={cn(s.field, f.multiline && s.fieldWide)}>
              <label htmlFor={id} className={s.srOnly}>
                {f.label}
              </label>
              {f.multiline ? (
                <textarea
                  ref={(el) => {
                    refs.current[f.id] = el;
                  }}
                  {...common}
                  className={cn(s.input, s.textarea, error && s.invalid)}
                />
              ) : (
                <input
                  ref={(el) => {
                    refs.current[f.id] = el;
                  }}
                  {...common}
                  type={f.type ?? "text"}
                  autoComplete={f.autoComplete}
                  inputMode={f.inputMode}
                  className={cn(s.input, error && s.invalid)}
                />
              )}
              {error && (
                <p id={`${id}-error`} className={s.error}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>

      <Turnstile ref={captcha} onToken={setToken} className={s.captcha} />

      <button type="submit" className={cn("roll-host", s.submit)} disabled={state === "sending"} aria-busy={state === "sending" || undefined}>
        {state === "sending" ? (
          <span className={s.sending}>
            <Spinner />
            <span>Sending...</span>
          </span>
        ) : submitShort ? (
          <>
            <RollingText text={submit} className="max-[519.98px]:!hidden" />
            <RollingText text={submitShort} className="min-[520px]:!hidden" />
          </>
        ) : (
          <RollingText text={submit} />
        )}
      </button>

      <p className={s.status} role="status" aria-live="polite">
        {state === "sent" && <>Thank you. Your note is with our team, and a specialist will reply by email.</>}
        {state === "mailto" && (
          <>
            Your email app should open with the message ready to send. If it doesn’t, write to us at{" "}
            <a href={`mailto:${BRAND.contact.email}`}>{BRAND.contact.email}</a>.
          </>
        )}
        {state === "captcha" && <>Please complete the verification above, then send your note again.</>}
        {state === "failed" && (
          <>
            We could not send your message just now. Please try again, or write to us at{" "}
            <a href={`mailto:${BRAND.contact.email}`}>{BRAND.contact.email}</a>.
          </>
        )}
      </p>
    </form>
  );
}

export function CTA({
  heading = HEADING,
  lead = LEAD,
  submit = SUBMIT,
  submitShort,
  topic = "AI assessment request",
  formName = formNameFor(""),
  steps = NEXT_STEPS,
}: {
  heading?: string;
  lead?: string;
  submit?: string;
  /** Shorter submit label for narrow phones. */
  submitShort?: string;
  /** Email subject prefix, e.g. the service name. */
  topic?: string;
  /** Reported as `form-name`; same names as the live sites (see src/brand/form-names.ts). Defaults to the home form. */
  formName?: string;
  /** Optional "What happens next" list above the direct contacts (service pages). */
  steps?: { title: string; text: string }[];
}) {
  return (
    <section id="contact" className={s.section}>
      <div className={s.container}>
        <div className={s.content}>
          <Reveal y={30} duration={1} amount={0.3} className={s.tagCol}>
            <p className={s.tag}>
              <PhoneIcon />
              <span>Contact</span>
            </p>
          </Reveal>
          <div className={s.copy}>
            <FillHeading text={heading} />
            <Reveal y={30} duration={1} delay={0.1} amount={0.3}>
              <p className={s.lead}>{lead}</p>
            </Reveal>
          </div>
        </div>

        <Reveal y={30} duration={1} delay={0.1} amount={0.2} className={s.body}>
          <aside className={s.direct} aria-label="Contact details">
            <div className={s.infoCard}>
              <p className={s.infoTitle}>What happens next</p>
              <ol className={s.nextList}>
                {steps.map((st, i) => (
                  <li key={st.title} className={s.nextItem}>
                    <span className={s.nextNum}>{i + 1}</span>
                    <div>
                      <p className={s.nextTitle}>{st.title}</p>
                      <p className={s.nextText}>{st.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className={s.infoCard}>
              <p className={s.infoTitle}>Talk to us directly</p>
              <ul className={s.rows}>
                {BRAND.contact.phones.map((p) => (
                  <li key={p.number}>
                    <a href={`tel:${p.number.replace(/[^+\d]/g, "")}`} className={s.row}>
                      <span className={s.rowIcon}>
                        <PhoneIcon />
                      </span>
                      <span className={s.rowValue}>{p.number}</span>
                      <RowArrow />
                    </a>
                  </li>
                ))}
                {BRAND.contact.whatsapp && (
                  <li>
                    <a href={whatsappHref(BRAND.contact.whatsapp)} className={s.row} target="_blank" rel="noopener">
                      <span className={s.rowIcon}>
                        <ChatIcon />
                      </span>
                      <span className={s.rowValue}>Chat on WhatsApp</span>
                      <RowArrow />
                    </a>
                  </li>
                )}
                <li>
                  <a href={`mailto:${BRAND.contact.email}`} className={s.row}>
                    <span className={s.rowIcon}>
                      <MailIcon />
                    </span>
                    <span className={cn(s.rowValue, s.email)}>{BRAND.contact.email}</span>
                    <RowArrow />
                  </a>
                </li>
                <li>
                  <span className={cn(s.row, s.rowStatic)}>
                    <span className={s.rowIcon}>
                      <PinIcon />
                    </span>
                    <span className={s.rowValue}>
                      {BRAND.contact.address.map((line) => (
                        <span key={line} className={s.addressLine}>
                          {line}
                        </span>
                      ))}
                    </span>
                  </span>
                </li>
              </ul>
              {BRAND.contact.note && <p className={s.nextText}>{BRAND.contact.note}</p>}
            </div>
          </aside>

          <div className={s.card}>
            <ContactForm submit={submit} submitShort={submitShort} topic={topic} formName={formName} />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default CTA;
