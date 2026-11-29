// Turns the HTML of a live WordPress post (Elementor/Gutenberg markup) into the clean article HTML the site uses:
// layout wrappers unwrapped, scripts/forms/buttons dropped, headings given ids, a table of contents, image sources
// collected as __IMG<n>__ placeholders for the importer to replace. The rules are the ones tools/blog/import.mjs
// applied to the first 77 articles (that file stays as the record of how those were made).
import { ELEMENT_NODE, TEXT_NODE, parse } from "ultrahtml";

// Elements dropped with their content; elements kept (attributes stripped); renames.
const DROP = new Set(["script", "style", "svg", "nav", "iframe", "form", "button", "input", "noscript", "col", "colgroup", "link", "meta", "video", "audio", "object", "embed", "select", "textarea", "label"]);
const KEEP = new Set(["p", "ul", "ol", "li", "strong", "em", "a", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "th", "td", "blockquote", "br", "hr", "code", "pre", "details", "summary", "h2", "h3", "h4"]);
const BLOCK = new Set(["p", "div", "section", "article", "ul", "ol", "li", "table", "thead", "tbody", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "details", "summary", "blockquote", "figure", "figcaption", "hr", "pre", "header", "footer", "aside", "main"]);
const INLINE_CTX = new Set(["p", "li", "td", "th", "a", "strong", "em", "figcaption", "summary", "blockquote"]);
const RENAME = { b: "strong", i: "em", h1: "h2", h5: "h4", h6: "h4", tfoot: "tbody" };

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", hellip: "…", rarr: "→", larr: "←", bull: "•", middot: "·", trade: "™", reg: "®", copy: "©" };
const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, k) => NAMED[k.toLowerCase()] ?? m)
    .replace(/ /g, " ");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s) => esc(s).replace(/"/g, "&quot;");
const isCss = (s) => /[.#]?[a-z][\w-]*(\s+[.#]?[\w-]+)*\s*\{[^}]*:[^}]*;/i.test(s);
const textOf = (n) => (n.type === TEXT_NODE ? (isCss(decode(n.value)) ? "" : decode(n.value)) : (n.children ?? []).map(textOf).join(""));
const clean = (s) => s.replace(/\s+/g, " ").trim();
const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 60).replace(/-$/, "");

function emit(n, ctx) {
  // Stylesheet code pasted into the live posts as text is dropped.
  if (n.type === TEXT_NODE) return isCss(decode(n.value)) ? "" : esc(decode(n.value));
  if (n.type !== ELEMENT_NODE) return (n.children ?? []).map((c) => emit(c, ctx)).join("");
  const raw = n.name.toLowerCase();
  if (DROP.has(raw)) return "";
  const cls = (n.attributes?.class ?? "").split(/\s+/);
  // The live blog's call-to-action banners and spacer blocks don't carry over.
  if (cls.some((c) => c.startsWith("banner-blog")) || cls.includes("wp-block-spacer")) return "";
  const name = RENAME[raw] ?? raw;
  const kids = (inline = ctx.inline) => (n.children ?? []).map((c) => emit(c, { ...ctx, inline })).join("");

  if (name === "h2" || name === "h3" || name === "h4") {
    const text = clean(textOf(n));
    if (!text || text.toLowerCase() === ctx.title.toLowerCase()) return "";
    const base = slugify(text) || "section";
    let id = base;
    for (let k = 2; ctx.ids.has(id); k++) id = `${base}-${k}`;
    ctx.ids.add(id);
    if (name === "h2") ctx.toc.push({ id, text });
    return `<${name} id="${id}">${esc(text)}</${name}>`;
  }
  if (name === "summary") return `<summary>${esc(clean(textOf(n)))}</summary>`;
  if (name === "a") {
    const href = (n.attributes?.href ?? "").trim();
    const body = kids(true);
    // Dead button links from the live blog ("#", styled as buttons) are dropped.
    if ((!href || href === "#") && (/padding|background/i.test(n.attributes?.style ?? "") || cls.some((c) => /button|btn/i.test(c)))) return "";
    if (!href || href.startsWith("#") || /^javascript:/i.test(href)) return body;
    return `<a href="${attr(href)}">${body}</a>`;
  }
  if (name === "img") {
    const src = n.attributes?.["data-src"] || n.attributes?.src || "";
    if (!src || src.startsWith("data:")) return "";
    ctx.images.push(src);
    return `<img src="__IMG${ctx.images.length - 1}__" alt="${attr(clean(decode(n.attributes?.alt ?? "")))}" loading="lazy" decoding="async">`;
  }
  if (name === "br") return "<br>";
  if (name === "hr") return "<hr>";
  if (name === "td" || name === "th") {
    const span = ["colspan", "rowspan"].map((a) => (n.attributes?.[a] ? ` ${a}="${attr(n.attributes[a])}"` : "")).join("");
    return `<${name}${span}>${kids(true).trim()}</${name}>`;
  }
  if (name === "table") return `<div class="table"><table>${kids(false)}</table></div>`;
  // Layout wrappers (div, section, span, u, …) unwrap. Outside a paragraph, list item, or
  // cell, runs of loose inline content between block children become paragraphs.
  if (!KEEP.has(name)) return ctx.inline || (!BLOCK.has(raw) && !hasBlock(n)) ? kids() : blocks(n.children, ctx);
  if (name === "details") {
    const [summary, ...rest] = [(n.children ?? []).filter((c) => c.type === ELEMENT_NODE && c.name.toLowerCase() === "summary")[0], ...(n.children ?? []).filter((c) => !(c.type === ELEMENT_NODE && c.name.toLowerCase() === "summary"))];
    return `<details>${summary ? emit(summary, ctx) : ""}${blocks(rest, ctx)}</details>`;
  }
  if (name === "ul" || name === "ol") {
    // Stray content straight inside a list (broken markup on the live blog) becomes list items.
    let out = "";
    let run = "";
    const flush = () => {
      if (clean(run.replace(/<[^>]+>/g, ""))) out += `<li>${run.trim()}</li>`;
      run = "";
    };
    for (const c of n.children ?? []) {
      if (c.type === ELEMENT_NODE && c.name.toLowerCase() === "li") {
        flush();
        out += emit(c, ctx);
      } else run += emit(c, { ...ctx, inline: true });
    }
    flush();
    return `<${name}>${out}</${name}>`;
  }
  return `<${name}>${kids(INLINE_CTX.has(name) || ctx.inline).trim()}</${name}>`;
}

/** Does this element hold block content anywhere inside it? */
const hasBlock = (n) => (n.children ?? []).some((c) => c.type === ELEMENT_NODE && (BLOCK.has(c.name.toLowerCase()) || hasBlock(c)));

/** Splits a run of loose inline HTML into paragraphs at line breaks, keeping inline tags whole. */
function paras(run) {
  const out = [];
  let buf = "";
  for (const part of run.split(/(?:<br>\s*)+|\n+/)) {
    buf = buf ? `${buf} ${part}` : part;
    const open = (buf.match(/<(strong|em|a)\b/g) ?? []).length;
    const close = (buf.match(/<\/(strong|em|a)>/g) ?? []).length;
    if (open <= close) {
      out.push(buf);
      buf = "";
    }
  }
  if (buf) out.push(buf);
  return out
    .map((s) => s.trim())
    .filter((s) => clean(s.replace(/<[^>]+>/g, "")) || /<img /.test(s))
    .map((s) => `<p>${s}</p>`)
    .join("");
}

function blocks(children = [], ctx) {
  let out = "";
  let run = "";
  for (const c of children) {
    const block = c.type === ELEMENT_NODE && (BLOCK.has(c.name.toLowerCase()) || hasBlock(c));
    const html = emit(c, { ...ctx, inline: !block });
    if (block) {
      out += paras(run) + html;
      run = "";
    } else run += html;
  }
  return out + paras(run);
}

/** Closes list items the live blog leaves open (the parser would nest everything after them). */
const closeListItems = (s) =>
  s
    .replace(/<li(\s[^>]*)?>/gi, (m) => `</li>${m}`)
    .replace(/<\/(ul|ol)>/gi, "</li></$1>")
    .replace(/<\/li>(\s*<\/li>)+/gi, "</li>")
    .replace(/(<(?:ul|ol)(?:\s[^>]*)?>)\s*<\/li>/gi, "$1");

const tidy = (html) =>
  html
    .replace(/<\/ul>\s*<ul>/g, "")
    .replace(/<\/ol>\s*<ol>/g, "")
    .replace(/<p>(\s*<br>)+/g, "<p>")
    .replace(/(<br>\s*)+<\/p>/g, "</p>")
    .replace(/<(p|li|strong|em|summary|figcaption)>\s*<\/\1>/g, "")
    .replace(/<p>\s*<p>/g, "<p>")
    .replace(/<\/p>\s*<\/p>/g, "</p>")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    // Safety net: a loose line of text between block elements becomes a paragraph.
    .replace(/(^|<\/(?:p|ul|ol|h[2-4]|div|table|details|blockquote|figure)>)\n?((?:(?!<\/?(?:p|ul|ol|li|h[2-4]|div|table|details|blockquote|figure|summary)[\s>])[^\n])+)(?=\n?(?:<(?:p|ul|ol|h[2-4]|div|table|details|blockquote|figure)[\s>]|$))/g, (m, close, text) => (text.replace(/<[^>]+>/g, "").trim() ? `${close}\n<p>${text.trim()}</p>` : m))
    .trim();


export function cleanHtml(raw, title) {
  const ctx = { title, ids: new Set(), toc: [], images: [], inline: false };
  const html = tidy(emit(parse(`<div>${closeListItems(raw)}</div>`), ctx));
  return { html, toc: ctx.toc, images: ctx.images };
}

/** Plain text of an HTML snippet, entities decoded. */
export const plainText = (html) => clean(decode(html.replace(/<[^>]+>/g, " ")));
export { decode };
