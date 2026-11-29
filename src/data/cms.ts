// Content from the admin (cms/), pulled into src/data/cms/<region>.json by tools/cms/pull.mjs.
// A region's site only ever sees the content mapped to that region. With no file (no database,
// or nothing published yet) every list is empty and the site is exactly the hand-written one.
import { REGION } from "@/brand/regions";

export type CmsPost = {
  slug: string;
  title: string;
  category: string;
  date: string;
  modified: string;
  excerpt: string;
  author: string;
  words: number;
  minutes: number;
  toc: { id: string; text: string }[];
  faqs: { q: string; a: string }[];
  html: string;
  cover: string | null;
  coverAlt: string;
  seo: { title: string; description: string; keywords: string; canonical: string };
};

export type CmsEvent = {
  slug: string;
  name: string;
  start: string;
  end: string;
  venue: string;
  city: string;
  text: string;
  register?: string;
  photo: { src: string; alt: string; position?: string } | null;
};

export type CmsPaper = {
  slug: string;
  title: string;
  topic: string;
  summary: string;
  points: string[];
  cover: { src: string; alt: string } | null;
  href: string | null;
};

type CmsData = { posts: CmsPost[]; events: CmsEvent[]; papers: CmsPaper[] };

const files = import.meta.glob<CmsData>("./cms/*.json", { eager: true, import: "default" });
const data: CmsData = files[`./cms/${REGION.id}.json`] ?? { posts: [], events: [], papers: [] };

export const CMS_POSTS: CmsPost[] = data.posts ?? [];
export const CMS_EVENTS: CmsEvent[] = data.events ?? [];
export const CMS_PAPERS: CmsPaper[] = data.papers ?? [];

/** Stand-ins when an editor has not uploaded an image. */
export const FALLBACK_POST_IMAGE = "/og-image.jpg";
export const FALLBACK_EVENT_PHOTO = "/images/photos/company/events/midsize-enterprise-summit.jpg";
export const FALLBACK_PAPER_COVER = "/og-image.jpg";
