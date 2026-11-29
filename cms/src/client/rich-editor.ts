import Quill from "quill";
import "quill/dist/quill.snow.css";

/* Mount Quill on every [data-rich-editor] in the CMS edit forms. Kept as a
   plain module so Vite always resolves Quill, and so the page script can live
   inside the Shell document (sibling scripts after </html> never run). */

const toolbarHtml = (mode: string): string => {
  if (mode === "article") {
    return `
      <span class="ql-formats">
        <select class="ql-header">
          <option value="2">Heading</option>
          <option value="3">Subhead</option>
          <option value="4">Small</option>
          <option selected>Body</option>
        </select>
      </span>
      <span class="ql-formats">
        <button type="button" class="ql-bold"></button>
        <button type="button" class="ql-italic"></button>
        <button type="button" class="ql-link"></button>
      </span>
      <span class="ql-formats">
        <button type="button" class="ql-list" value="ordered"></button>
        <button type="button" class="ql-list" value="bullet"></button>
        <button type="button" class="ql-blockquote"></button>
      </span>
      <span class="ql-formats">
        <button type="button" class="ql-image"></button>
        <button type="button" class="ql-clean"></button>
      </span>
    `;
  }
  return `
    <span class="ql-formats">
      <button type="button" class="ql-bold"></button>
      <button type="button" class="ql-italic"></button>
      <button type="button" class="ql-link"></button>
    </span>
    <span class="ql-formats">
      <button type="button" class="ql-list" value="ordered"></button>
      <button type="button" class="ql-list" value="bullet"></button>
      <button type="button" class="ql-clean"></button>
    </span>
  `;
};

const uploadImage = async (uploadUrl: string, file: File): Promise<string> => {
  const body = new FormData();
  body.append("file", file);
  const response = await fetch(uploadUrl, { method: "POST", body, credentials: "same-origin" });
  const data = (await response.json()) as { url?: string; error?: string };
  if (!response.ok || !data.url) throw new Error(data.error || "Could not upload that image.");
  return data.url;
};

export const mountRichEditors = (): void => {
  if (document.documentElement.dataset.richEditors === "1") return;
  document.documentElement.dataset.richEditors = "1";

  const uploadUrl =
    document.querySelector("[data-upload-url]")?.getAttribute("data-upload-url") || "/admin/upload/";
  const form = document.querySelector("[data-rich-form]");
  const editors: { quill: Quill; source: HTMLTextAreaElement }[] = [];

  for (const wrap of document.querySelectorAll("[data-rich-editor]")) {
    if (!(wrap instanceof HTMLElement)) continue;
    if (wrap.dataset.richReady === "1") continue;
    const host = wrap.querySelector(".rich-host");
    const source = wrap.querySelector(".rich-source");
    if (!(host instanceof HTMLElement) || !(source instanceof HTMLTextAreaElement)) continue;
    const mode = wrap.dataset.richMode || "basic";

    const toolbar = document.createElement("div");
    toolbar.className = "rich-toolbar";
    toolbar.innerHTML = toolbarHtml(mode);
    wrap.insertBefore(toolbar, host);

    const quill = new Quill(host, {
      theme: "snow",
      placeholder: mode === "article" ? "Start writing…" : "Write here…",
      modules: {
        toolbar: {
          container: toolbar,
          handlers: {
            image() {
              const picker = document.createElement("input");
              picker.type = "file";
              picker.accept = "image/jpeg,image/png,image/webp,image/gif";
              picker.addEventListener("change", async () => {
                const file = picker.files?.[0];
                if (!file) return;
                try {
                  const url = await uploadImage(uploadUrl, file);
                  const range = quill.getSelection(true);
                  quill.insertEmbed(range?.index ?? 0, "image", url, "user");
                } catch (error) {
                  window.alert(error instanceof Error ? error.message : "Upload failed.");
                }
              });
              picker.click();
            },
          },
        },
      },
    });
    if (source.value.trim()) quill.clipboard.dangerouslyPasteHTML(source.value);
    wrap.dataset.richReady = "1";
    editors.push({ quill, source });
  }

  form?.addEventListener("submit", () => {
    for (const { quill, source } of editors) {
      const html =
        typeof (quill as { getSemanticHTML?: () => string }).getSemanticHTML === "function"
          ? (quill as { getSemanticHTML: () => string }).getSemanticHTML()
          : quill.root.innerHTML;
      source.value = html === "<p></p>" || html === "<p><br></p>" ? "" : html;
    }
  });
};
