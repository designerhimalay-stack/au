import { saveMedia } from "@/cms/db";

/* Cover art, profile photos and white paper files are stored in Postgres, so
   a new deploy does not drop them. */

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const FILE_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const IMAGE_MAX = 20_000_000;
const FILE_MAX = 20_000_000;

const sniffImage = (bytes: Buffer): string | undefined => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return "image/gif";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return undefined;
};

const sniffFile = (bytes: Buffer, name: string): string | undefined => {
  if (bytes.length >= 4 && bytes.toString("ascii", 0, 4) === "%PDF") return "application/pdf";
  const lower = name.toLowerCase();
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  if (lower.endsWith(".doc")) return "application/msword";
  return undefined;
};

const asFile = (value: FormDataEntryValue | null): File | undefined =>
  value instanceof File && value.size > 0 ? value : undefined;

export const readImage = async (value: FormDataEntryValue | null): Promise<{ id: number } | { empty: true } | { error: string }> => {
  const file = asFile(value);
  if (!file) return { empty: true };
  if (file.size > IMAGE_MAX) return { error: "That image is over 20MB." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = IMAGE_TYPES.has(file.type) ? file.type : sniffImage(bytes);
  if (!mime) return { error: "Use a JPEG, PNG, WebP or GIF." };
  const id = await saveMedia(bytes, mime, file.name);
  return { id };
};

export const readDocument = async (
  value: FormDataEntryValue | null,
): Promise<{ id: number; name: string } | { empty: true } | { error: string }> => {
  const file = asFile(value);
  if (!file) return { empty: true };
  if (file.size > FILE_MAX) return { error: "That file is over 20MB." };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = FILE_TYPES.has(file.type) ? file.type : sniffFile(bytes, file.name);
  if (!mime || !FILE_TYPES.has(mime)) return { error: "Use a PDF or Word file." };
  const id = await saveMedia(bytes, mime, file.name);
  return { id, name: file.name };
};
