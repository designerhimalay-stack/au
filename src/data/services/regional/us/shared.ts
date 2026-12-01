// Shared bits for the US-only solution pages (regional/us-pages.ts).
//
// The live aptacloud.com site has a solution page under each insurance, oil and gas,
// and engineering and construction segment (the "Deep dive" links), plus a few
// service pages that were linked from inside other pages rather than the menu.
// They are rebuilt here from their own live pages: every section in live order,
// copy rewritten to the brand guidelines, case studies as "typical engagements"
// (no figures or client names), testimonials, client logos, and unapproved
// claims left out. Each page has its own photos; none repeats another page's.

import type { ServicePage, ServicePhoto } from "../../types";

export const US = ["us"] as ServicePage["regions"];

const P = "/images/photos/us/solutions";

/** A photo from public/images/photos/us/solutions/. */
export const ph = (file: string, alt: string, position = "50% 45%"): ServicePhoto => ({ src: `${P}/${file}.jpg`, alt, position });
