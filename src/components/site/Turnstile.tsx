// Cloudflare Turnstile captcha for the contact form. The site key is public and read at build time from
// PUBLIC_TURNSTILE_SITE_KEY; the secret key stays on the server (TURNSTILE_SECRET_KEY, see src/pages/api/lead.ts).
// Without a site key nothing renders and the form works as before.
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

type Api = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id?: string) => void;
};

declare global {
  interface Window {
    turnstile?: Api;
  }
}

const SITE_KEY: string = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? "";
export const TURNSTILE_ON = SITE_KEY !== "";

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const el = document.createElement("script");
    el.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    el.async = true;
    el.onload = () => resolve();
    el.onerror = () => {
      loading = null;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(el);
  });
  return loading;
}

export type TurnstileHandle = { reset: () => void };

/** The challenge. `onToken` gets the token when it passes and "" when it expires or errors; tokens work once, so reset after each send. */
export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string) => void; className?: string }>(function Turnstile(
  { onToken, className },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const callback = useRef(onToken);
  callback.current = onToken;

  useImperativeHandle(ref, () => ({
    reset: () => {
      callback.current("");
      if (widget.current) window.turnstile?.reset(widget.current);
    },
  }));

  useEffect(() => {
    if (!TURNSTILE_ON || !host.current) return;
    let gone = false;
    loadScript()
      .then(() => {
        if (gone || !host.current || !window.turnstile) return;
        widget.current = window.turnstile.render(host.current, {
          sitekey: SITE_KEY,
          theme: "dark",
          size: "flexible",
          callback: (token: string) => callback.current(token),
          "expired-callback": () => callback.current(""),
          "error-callback": () => callback.current(""),
        });
      })
      .catch(() => callback.current(""));
    return () => {
      gone = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    };
  }, []);

  if (!TURNSTILE_ON) return null;
  return <div ref={host} className={className} />;
});
