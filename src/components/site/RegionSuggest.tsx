// "We have a local website" suggestion. When a visitor opens a regional site from outside that region (or a
// regional site from a country with no site of its own), a small card offers the site that suits them and lets
// them stay. Pages are static, so the country is asked from /api/geo (CDN geo header) and falls back to the
// browser time zone. Nothing is redirected: the visitor chooses, and the choice is remembered.
//   ?geo=IN on any page forces a country, to preview the card (ignores the remembered choice).
import { useEffect, useState } from "react";
import { asset } from "@/brand/brand";
import { countryFromTimeZone, suggestRegion } from "@/brand/geo";
import { REGIONS, REGION_ORDER, type RegionId } from "@/brand/regions";
import { track } from "@/brand/integrations";
import { cn } from "@/lib/utils";
import s from "./RegionSuggest.module.css";

const KEY = "apta_region_choice";
const SNOOZE_DAYS = 30;

type Target = { id: RegionId; label: string; flag: string; code: string; home: string; same: string };

function countryName(code: string) {
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function snoozed() {
  try {
    const t = Number(localStorage.getItem(KEY));
    return t > 0 && Date.now() - t < SNOOZE_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

async function visitorCountry(): Promise<string | null> {
  const forced = new URLSearchParams(window.location.search).get("geo");
  if (forced && /^[A-Za-z]{2}$/.test(forced)) return forced.toUpperCase();
  try {
    const r = await fetch(asset("/api/geo"), { headers: { Accept: "application/json" } });
    if (r.ok) {
      const { country } = (await r.json()) as { country: string | null };
      if (country) return country;
    }
  } catch {
    // fall through to the time zone
  }
  return countryFromTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

function Flag({ code }: { code: string }) {
  return <img className={s.flag} src={asset(`/images/flags/${code}.svg`)} alt="" width={28} height={21} />;
}

export function RegionSuggest({ current, pagePath }: { current: RegionId; pagePath: string }) {
  const [view, setView] = useState<{ target: Target; country: string } | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).has("geo");
    if (!forced) {
      // Skip when the visitor already chose (or came here from another page of the site, e.g. the region switcher).
      let seen = false;
      try {
        seen = sessionStorage.getItem(KEY) === "1";
      } catch {
        // storage blocked: treat as unseen
      }
      let internal = false;
      try {
        internal = !!document.referrer && new URL(document.referrer).host === window.location.host;
      } catch {
        // bad referrer
      }
      if (seen || internal || snoozed()) return;
    }
    let live = true;
    visitorCountry().then((country) => {
      if (!live || !country) return;
      const id = suggestRegion(country, current, REGION_ORDER);
      if (!id) return;
      const r = REGIONS[id];
      setView({
        country,
        target: { id, label: r.label, flag: r.flag, code: r.code, home: `${r.base}/`, same: `${r.base}${pagePath}` },
      });
      try {
        sessionStorage.setItem(KEY, "1");
      } catch {
        // storage blocked
      }
      track({ event: "region_suggest_shown", from_region: current, to_region: id, visitor_country: country });
    });
    return () => {
      live = false;
    };
  }, [current, pagePath]);

  const close = (why: "stay" | "close") => {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      // storage blocked
    }
    if (view) track({ event: "region_suggest_dismissed", from_region: current, to_region: view.target.id, action: why });
    setLeaving(true);
    window.setTimeout(() => setView(null), 220);
  };

  useEffect(() => {
    if (!view) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close("close");
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!view) return null;
  const { target, country } = view;
  const local = target.id !== "us" || country === "US";
  const name = countryName(country);

  // The same page when the other site has it, otherwise that site's home page.
  const go = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    track({ event: "region_suggest_accepted", from_region: current, to_region: target.id });
    let href = target.home;
    try {
      const r = await fetch(target.same, { method: "HEAD" });
      if (r.ok) href = target.same;
    } catch {
      // use the home page
    }
    window.location.href = href;
  };

  return (
    <div className={cn(s.card, leaving && s.leaving)} role="dialog" aria-label="Suggested regional website" aria-live="polite">
      <button type="button" className={s.close} aria-label="Close" onClick={() => close("close")}>
        <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
      <div className={s.head}>
        <Flag code={target.flag} />
        <p className={s.title}>{local ? `We have a website for ${target.label}` : "Visit our global website"}</p>
      </div>
      <p className={s.text}>
        {local
          ? `It looks like you are visiting from ${name}. AptaCloud ${target.label} has local content, contacts, and offers for you.`
          : `You are viewing our ${REGIONS[current].label} site. For visitors from ${name}, our global website is the best fit.`}
      </p>
      <div className={s.actions}>
        <a className={s.primary} href={target.same} onClick={go}>
          Go to {local ? `${target.label} site` : "global site"}
        </a>
        <button type="button" className={s.secondary} onClick={() => close("stay")}>
          Stay on {REGIONS[current].label}
        </button>
      </div>
    </div>
  );
}

export default RegionSuggest;
