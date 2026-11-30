/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Cloudflare Turnstile site key (public). Read at build time; leave empty to turn the captcha off. */
  readonly PUBLIC_TURNSTILE_SITE_KEY?: string;
}

/** yyyy-mm-dd of the build, set in astro.config.mjs; the "last modified" of pages that are built ahead of time. */
declare const __BUILT_AT__: string;
