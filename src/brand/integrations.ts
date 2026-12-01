// Third-party hooks the client fills in before launch (client P0 list, 2026-11-20, rows 1 and 2).
// Empty values are safe: no tag loads, and the form falls back to opening the visitor's
// email app, as before.
import { asset } from "./brand";

/** Lead capture: the contact form POSTs JSON to the site's own /api/lead (src/pages/api/lead.ts), which
 *  forwards it to the oERP CRM website-form webhook with the secret OERP_LEAD_API_KEY. Where that endpoint
 *  is missing (static hosting) or the key is not set, the form falls back to opening the visitor's email app. */
export const LEADS = {
  endpoint: asset("/api/lead"),
};

/** Google Tag Manager container (GA4 is configured inside GTM). Events pushed to the
 *  dataLayer: generate_lead (form sent), phone_click, email_click, whatsapp_click. */
export const ANALYTICS = {
  gtmId: "GTM-5P63WLRV",
};

type DataLayerEvent = { event: string } & Record<string, unknown>;

/** Push an analytics event to GTM's dataLayer (a no-op until GTM is installed). */
export function track(e: DataLayerEvent) {
  if (typeof window === "undefined") return;
  const w = window as unknown as { dataLayer?: DataLayerEvent[] };
  (w.dataLayer ??= []).push(e);
}
