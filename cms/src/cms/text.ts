/* Blog articles, event descriptions and paper intros are edited as HTML. */

const ALLOWED_TAGS = new Set([
  "p", "h2", "h3", "h4", "ul", "ol", "li", "strong", "em", "b", "i", "a",
  "blockquote", "br", "table", "thead", "tbody", "tr", "th", "td", "img", "span",
]);

export const cleanText = (value: string): string =>
  value.replace(/<\s*\/?\s*script\b[^>]*>/gi, "");

const attr = (source: string, name: string): string => {
  const match = source.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return match?.[2] ?? match?.[3] ?? "";
};

/** An internal capital that is one word, not the start of the next column. */
const HEADER_COMPOUNDS = [
  "CircuitPython",
  "DevOps",
  "GitHub",
  "GitLab",
  "GraphQL",
  "JavaScript",
  "MicroPython",
  "MySQL",
  "NoSQL",
  "OpenAI",
  "OpenCL",
  "PostgreSQL",
  "PowerShell",
  "PureScript",
  "PyTorch",
  "SystemVerilog",
  "TensorFlow",
  "TypeScript",
  "WebAssembly",
  "WordPress",
  "iOS",
  "macOS",
];

/** A piece still contains a column boundary, so the split is not finished. */
const hasOpenBoundary = (part: string): boolean =>
  /[a-z)][A-Z]/.test(part) || /[A-Z]{2}(?=[A-Z][a-z])/.test(part);

/** Split a header whose cells were concatenated ("factorPython", "#Language", "USACommon"). */
const splitHeaderTitle = (title: string): string[] => {
  const raw = title
    .split(/(?<=#)(?=[A-Za-z])|(?<=[a-z)])(?=[A-Z])|(?<=[A-Z]{2})(?=[A-Z][a-z])/)
    .map((part) => part.trim())
    .filter(Boolean);
  const compounds = [...HEADER_COMPOUNDS].sort((a, b) => b.length - a.length);
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const next = raw[i + 1];
    const name = next
      ? compounds.find((compound) => {
          const head = raw[i];
          if (head.length >= compound.length) return false;
          if (!compound.toLowerCase().startsWith(head.toLowerCase())) return false;
          return next.toLowerCase().startsWith(compound.slice(head.length).toLowerCase());
        })
      : undefined;
    if (name && next) {
      parts.push(raw[i] + next);
      i += 1;
      continue;
    }
    parts.push(raw[i]);
  }
  return parts;
};

/** Column titles for a header that arrived as one cell. A blank corner cell
    (the label column on a comparison table) disappears in the concatenation,
    so a finished split that is one short gets that empty title back. */
const headerPartsFor = (title: string, bodyWidth: number): string[] | null => {
  const parts = splitHeaderTitle(title);
  if (parts.length === bodyWidth) return parts;
  if (
    bodyWidth >= 3 &&
    parts.length === bodyWidth - 1 &&
    parts.every((part) => part.length > 0 && !hasOpenBoundary(part))
  ) {
    return ["", ...parts];
  }
  return null;
};

/** A WordPress header row sometimes arrives as one cell, with the column
    titles run together at the old cell boundaries ("factorPython"). When every
    other row has the same width, split that title back into header cells. */
const repairMergedHeader = (tableHtml: string): string => {
  const rows = [...tableHtml.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)];
  if (rows.length < 2) return tableHtml;
  const cellsOf = (row: string): string[] =>
    [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((match) =>
      match[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(),
    );
  const widths = rows.map((row) => cellsOf(row[0]).length);
  const bodyWidth = widths[1];
  if (widths[0] !== 1 || bodyWidth < 2 || widths.slice(1).some((width) => width !== bodyWidth)) return tableHtml;
  const parts = headerPartsFor(cellsOf(rows[0][0])[0] ?? "", bodyWidth);
  if (!parts) return tableHtml;
  const header = `<tr>${parts.map((part) => `<th scope="col">${part}</th>`).join("")}</tr>`;
  return tableHtml.replace(rows[0][0], header);
};

const normalizeTable = (tableHtml: string): string => {
  let table = repairMergedHeader(tableHtml);
  // First row of <th> inside tbody → proper <thead>
  table = table.replace(
    /<table(?:\s[^>]*)?>\s*<tbody>\s*<tr>\s*((?:<th\b[\s\S]*?<\/th>\s*)+)<\/tr>/i,
    (_full, cells: string) =>
      `<table><thead><tr>${cells}</tr></thead><tbody>`,
  );
  // Bare table that starts with a <tr> of <th> (no thead/tbody)
  table = table.replace(
    /<table(?:\s[^>]*)?>\s*<tr>\s*((?:<th\b[\s\S]*?<\/th>\s*)+)<\/tr>/i,
    (_full, cells: string) =>
      `<table><thead><tr>${cells}</tr></thead><tbody>`,
  );
  // Close a tbody we opened if the original had none
  if (/<thead>/i.test(table) && !/<\/tbody>\s*<\/table>/i.test(table) && /<tbody>/i.test(table)) {
    table = table.replace(/<\/table>/i, "</tbody></table>");
  }
  // Avoid double-wrapping if already inside our frame
  if (/data-ac-article-table/i.test(table)) return table;
  return `<div data-ac-article-table role="region" aria-label="Table" tabindex="0">${table}</div>`;
};

/** Strip WordPress spacer junk and normalize structure for consistent article rendering. */
const normalizeArticleHtml = (html: string): string => {
  let out = html;
  // Imported articles often use a non-breaking space as the only space, which
  // keeps lines from wrapping and hides headings such as "Frequently Asked Questions".
  out = out.replace(/&nbsp;|&#160;|&#x0*a0;/gi, " ").replace(/\u00a0/g, " ");
  // Drop empty headings (common in older WP markup)
  out = out.replace(/<h([2-4])(?:\s[^>]*)?>\s*(?:&nbsp;|\s|<br\s*\/?>)*<\/h\1>/gi, "");
  // Drop empty / nbsp-only paragraphs used as vertical space
  out = out.replace(/<p(?:\s[^>]*)?>\s*(?:&nbsp;|\s|<br\s*\/?>)*<\/p>/gi, "");
  // Unwrap pointless spans so paragraph/heading styles apply cleanly
  out = out.replace(/<\/?span(?:\s[^>]*)?>/gi, "");
  // Headings are bold via CSS - unwrap nested bold tags inside them
  out = out.replace(
    /<(h[2-4])(?:\s[^>]*)?>\s*(?:<(?:strong|b)(?:\s[^>]*)?>\s*)([\s\S]*?)(?:\s*<\/(?:strong|b)>\s*)<\/\1>/gi,
    "<$1>$2</$1>",
  );
  // Collapse runs of <br> into a single break
  out = out.replace(/(?:<br\s*\/?>\s*){2,}/gi, "<br>");
  // Wrap every table in the same scroll frame used by block tables
  // (strip an existing frame first so sanitize is idempotent)
  out = out.replace(
    /(?:<div\b[^>]*\bdata-ac-article-table\b[^>]*>\s*)?<table\b[\s\S]*?<\/table>(?:\s*<\/div>)?/gi,
    (chunk) => {
      const table = chunk.match(/<table\b[\s\S]*?<\/table>/i)?.[0] ?? chunk;
      return normalizeTable(table);
    },
  );
  // Tidy whitespace between block tags
  out = out.replace(/>\s+</g, "><");
  out = out.replace(/<\/(p|h2|h3|h4|ul|ol|blockquote|table|div)></gi, "</$1>\n<");
  return out.trim();
};

export const sanitizeHtml = (html: string): string => {
  const without = cleanText(html)
    .replace(/<\s*script[\s\S]*?<\/script>/gi, "")
    .replace(/<\s*style[\s\S]*?<\/style>/gi, "")
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  const filtered = without.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?>/g, (full, rawTag: string, rawAttrs = "") => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return "";
    if (full.startsWith("</")) return `</${tag}>`;
    if (tag === "br") return "<br>";
    if (tag === "img") {
      const src = attr(rawAttrs, "src");
      if (!src || !/^(\/|https?:\/\/)/i.test(src) || /javascript:/i.test(src)) return "";
      const alt = attr(rawAttrs, "alt").replace(/"/g, "");
      return `<img src="${src}" alt="${alt}">`;
    }
    if (tag === "a") {
      const href = attr(rawAttrs, "href");
      if (!href || /javascript:/i.test(href)) return "<a>";
      if (!/^(https?:\/\/|\/|#|mailto:|@blog\/)/i.test(href)) return "<a>";
      return `<a href="${href}">`;
    }
    return `<${tag}>`;
  });
  return normalizeArticleHtml(filtered);
};

export const readTimeForHtml = (html: string): string => {
  const words = html
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
};

export const isEmptyHtml = (html: string): boolean =>
  !html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();

export const paragraphsToHtml = (parts: string[]): string =>
  parts.map((part) => `<p>${part}</p>`).join("");

export const plainFromHtml = (html: string): string =>
  html
    .replace(/<\/(p|h2|h3|h4|li|div|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

export const slugifyTitle = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);

export const parseParagraphs = (source: string): string[] =>
  cleanText(source)
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((part) => part.replace(/\n/g, " ").trim())
    .filter(Boolean);

export const parseHighlights = (source: string): { title: string; body: string }[] =>
  cleanText(source)
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n\s*\n/)
    .map((chunk) => {
      const [title, ...rest] = chunk.split("\n");
      return { title: title.trim(), body: rest.join(" ").trim() };
    })
    .filter((item) => item.title);

export const formatHighlights = (items: { title: string; body: string }[]): string =>
  items.map((item) => (item.body ? `${item.title}\n${item.body}` : item.title)).join("\n\n");
