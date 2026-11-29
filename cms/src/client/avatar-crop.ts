import Cropper from "cropperjs";
import "cropperjs/dist/cropper.css";

/* Square crop for CMS profile photos. Replaces the file on the input so the
   form posts a clean JPEG instead of a phone-camera original. */

const SIZE = 800;
const QUALITY = 0.92;

const ensureDialog = (): HTMLDialogElement => {
  let dialog = document.querySelector<HTMLDialogElement>("[data-avatar-crop-dialog]");
  if (dialog) return dialog;

  dialog = document.createElement("dialog");
  dialog.className = "cms-dialog cms-dialog-crop";
  dialog.setAttribute("data-avatar-crop-dialog", "");
  dialog.innerHTML = `
    <div class="cms-dialog-card cms-crop-card">
      <header class="cms-dialog-head">
        <div>
          <h2>Crop photo</h2>
          <p class="meta">Drag to frame. Scroll or pinch to zoom.</p>
        </div>
        <button type="button" class="cms-dialog-close" data-avatar-crop-cancel aria-label="Close">×</button>
      </header>
      <div class="cms-crop-stage">
        <img data-avatar-crop-image alt="" />
      </div>
      <div class="cms-dialog-actions">
        <button type="button" data-avatar-crop-apply>Use photo</button>
        <button type="button" class="ghost" data-avatar-crop-cancel>Cancel</button>
      </div>
    </div>
  `;
  document.body.appendChild(dialog);
  return dialog;
};

const setInputFile = (input: HTMLInputElement, file: File) => {
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
};

export const mountAvatarCrop = (): void => {
  const dialog = ensureDialog();
  const image = dialog.querySelector<HTMLImageElement>("[data-avatar-crop-image]");
  const applyBtn = dialog.querySelector<HTMLButtonElement>("[data-avatar-crop-apply]");
  const cancelBtns = dialog.querySelectorAll("[data-avatar-crop-cancel]");
  if (!image || !applyBtn) return;

  let cropper: Cropper | null = null;
  let objectUrl = "";
  let activeInput: HTMLInputElement | null = null;
  let activeFrame: Element | null = null;

  const teardown = () => {
    cropper?.destroy();
    cropper = null;
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = "";
    }
    image.removeAttribute("src");
    activeInput = null;
    activeFrame = null;
  };

  const close = () => {
    if (dialog.open) dialog.close();
    teardown();
  };

  const cancel = () => {
    if (activeInput) activeInput.value = "";
    close();
  };

  const openFor = (input: HTMLInputElement, file: File) => {
    teardown();
    activeInput = input;
    activeFrame = input.closest("[data-preview-frame]");
    objectUrl = URL.createObjectURL(file);
    image.src = objectUrl;
    if (!dialog.open) dialog.showModal();
    cropper = new Cropper(image, {
      aspectRatio: 1,
      viewMode: 1,
      dragMode: "move",
      autoCropArea: 1,
      responsive: true,
      background: false,
      movable: true,
      zoomable: true,
      rotatable: false,
      scalable: false,
      guides: true,
      center: true,
      highlight: false,
      cropBoxMovable: true,
      cropBoxResizable: true,
    });
  };

  applyBtn.addEventListener("click", () => {
    if (!cropper || !activeInput) return;
    const canvas = cropper.getCroppedCanvas({
      width: SIZE,
      height: SIZE,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high",
    });
    if (!canvas) return;
    canvas.toBlob(
      (blob) => {
        if (!blob || !activeInput) return;
        const base = (activeInput.files?.[0]?.name || "photo.jpg").replace(/\.[^.]+$/, "");
        const file = new File([blob], `${base}-square.jpg`, { type: "image/jpeg" });
        setInputFile(activeInput, file);

        const flag = activeFrame?.querySelector("[data-remove-flag]");
        if (flag instanceof HTMLInputElement) flag.value = "";
        const preview = activeFrame?.querySelector("[data-preview]");
        if (preview instanceof HTMLImageElement) {
          const previous = preview.dataset.objectUrl;
          if (previous) URL.revokeObjectURL(previous);
          const url = URL.createObjectURL(file);
          preview.dataset.objectUrl = url;
          preview.src = url;
          preview.hidden = false;
        }
        const empty = activeFrame?.querySelector("[data-preview-empty]");
        if (empty instanceof HTMLElement) empty.hidden = true;
        const clearBtn = activeFrame?.querySelector("[data-clear-media]");
        if (clearBtn instanceof HTMLElement) clearBtn.hidden = false;

        close();
      },
      "image/jpeg",
      QUALITY,
    );
  });

  cancelBtns.forEach((btn) => btn.addEventListener("click", cancel));
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    cancel();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) cancel();
  });

  for (const input of document.querySelectorAll<HTMLInputElement>("input[data-avatar-crop]")) {
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      openFor(input, file);
    });
  }
};
