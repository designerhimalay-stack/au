// Content from the admin (cms/), read from Postgres on every request by src/data/cms-live.ts
// (cached for a few seconds), so adding or editing a post, event or white paper never needs a rebuild.
// Without a database every list is empty and the site is exactly the hand-written one.

export type CmsPost = {
  slug: string;
  title: string;
  category: string;
  date: string;
  modified: string;
  excerpt: string;
  /** Bylines: the CMS user on the post (users.first_name/last_name), or the legacy
   *  free-text name stored in the entry body when no user is linked. Empty when neither. */
  author: string;
  /** The linked user's bio and photo, shown in the byline block. Empty when not set. */
  authorBio: string;
  /** "/media/<id>" for the linked user's photo, or null. */
  authorImage: string | null;
  /** The linked user's name as a URL slug ("jane-doe"), for /blog/author/<slug>/. Empty without a user. */
  authorSlug: string;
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

export type CmsData = { posts: CmsPost[]; events: CmsEvent[]; papers: CmsPaper[] };

export const EMPTY_CMS: CmsData = { posts: [], events: [], papers: [] };

/** Stand-ins when an editor has not uploaded an image. */
export const FALLBACK_POST_IMAGE = "/og-image.jpg";
export const FALLBACK_EVENT_PHOTO = "/images/photos/company/events/midsize-enterprise-summit.jpg";
export const FALLBACK_PAPER_COVER = "/og-image.jpg";
