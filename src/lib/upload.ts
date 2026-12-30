import { mkdir, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { del, put } from "@vercel/blob";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "audio/mpeg", "audio/mp4", "audio/x-m4a"];
const MAX_BYTES = 4 * 1024 * 1024;

/** Filer man kan vedhæfte et event: filtype → pænt navn */
const ATTACHMENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".txt": "text/plain",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};
export const ATTACHMENT_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.ms-excel": "XLS",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.ms-powerpoint": "PPT",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "text/plain": "TXT",
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "image/webp": "WEBP",
};

export function uploadsEnabled() {
  return !!process.env.BLOB_READ_WRITE_TOKEN || process.env.NODE_ENV !== "production";
}

async function store(file: File, folder: string, contentType: string): Promise<string> {
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, "");
  const ext = (extname(file.name) || ".bin").toLowerCase().replace(/[^.a-z0-9]/g, "");
  const name = `${Date.now()}-${randomBytes(4).toString("hex")}${ext}`;

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`${safeFolder}/${name}`, file, { access: "public", contentType });
    return blob.url;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("Upload er ikke sat op endnu (mangler BLOB_READ_WRITE_TOKEN i Vercel)");
  }
  const dir = join(process.cwd(), "public", "uploads", safeFolder);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), Buffer.from(await file.arrayBuffer()));
  return `/uploads/${safeFolder}/${name}`;
}

/**
 * Gemmer en fil fra admin og returnerer dens offentlige adresse.
 * I drift bruges Vercel Blob (kræver BLOB_READ_WRITE_TOKEN); lokalt gemmes i public/uploads.
 */
export async function saveUpload(file: File, folder: string): Promise<string> {
  if (!ALLOWED.includes(file.type)) throw new Error("Kun billeder (JPG, PNG, WebP, GIF) og lyd (MP3, M4A) er tilladt");
  if (file.size > MAX_BYTES) throw new Error("Filen er for stor (max 4 MB)");
  return store(file, folder, file.type);
}

/** Gemmer en fil der vedhæftes et event (PDF, dokument, regneark, billede …) */
export async function saveAttachment(file: File, folder = "events"): Promise<{ url: string; type: string }> {
  const ext = (extname(file.name) || "").toLowerCase();
  const type = ATTACHMENT_TYPES[ext] ?? (ATTACHMENT_TYPES[`.${file.type.split("/")[1]?.toLowerCase()}`] ? file.type : "");
  if (!type) throw new Error("Filtypen kan ikke vedhæftes – brug PDF, Word, Excel, PowerPoint, tekst eller billede");
  if (file.size > MAX_BYTES) throw new Error("Filen er for stor (max 4 MB)");
  return { url: await store(file, folder, type), type };
}

/** Sletter en uploadet fil igen (kun Vercel Blob; lokale filer bliver liggende) */
export async function deleteUpload(url: string) {
  if (!/\.public\.blob\.vercel-storage\.com\//.test(url) || !process.env.BLOB_READ_WRITE_TOKEN) return;
  try {
    await del(url);
  } catch {
    // filen kan allerede være væk – det er ikke en fejl for admin
  }
}

/** Pænt filnavn ud fra filens navn: "26_Horsens-Silkeborg_A3.pdf" → "26 Horsens Silkeborg A3" */
export function prettyFileName(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}
