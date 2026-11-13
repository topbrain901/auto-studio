export const PDF_MIME = "application/pdf";
export const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export type ResumeExtension = "pdf" | "docx";

const MAX_DECODE_PASSES = 4;
const MAX_FILENAME_LENGTH = 240;
const CANONICAL_SUFFIX = "_Jared Michael Blatt";

export function safelyDecodeUriRepeatedly(value: string, maxPasses = MAX_DECODE_PASSES) {
  let decoded = String(value ?? "");
  const passes = Math.max(0, Math.min(maxPasses, MAX_DECODE_PASSES));

  for (let pass = 0; pass < passes; pass += 1) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }

  return decoded;
}

export function cleanSourceFilename(value: string) {
  const decoded = safelyDecodeUriRepeatedly(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "");
  const basename = decoded.split(/[\\/]/).at(-1) || "";
  return basename.replace(/%20/gi, " ").replace(/\s+/g, " ").trim();
}

export function sanitizeResumeFilenameSegment(value: string, maxLength = 80) {
  return safelyDecodeUriRepeatedly(value)
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .normalize("NFKC")
    .replace(/[\\/]/g, " ")
    .replace(/%20/gi, " ")
    .replace(/[<>:"|?*#,;!@#$%^&+=]+/g, "")
    .replace(/[.,()'-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[ .]+$/g, "")
    .slice(0, Math.max(0, maxLength))
    .trim()
    .replace(/[ .]+$/g, "");
}

function mimeExtension(mimeType?: string | null): ResumeExtension | null {
  const normalized = String(mimeType || "").split(";", 1)[0]!.trim().toLowerCase();
  if (normalized === PDF_MIME) return "pdf";
  if (normalized === DOCX_MIME) return "docx";
  return null;
}

function suffixExtension(sourceFilename?: string | null): ResumeExtension | null {
  const filename = cleanSourceFilename(sourceFilename || "");
  if (/\.pdf$/i.test(filename)) return "pdf";
  if (/\.docx$/i.test(filename)) return "docx";
  return null;
}

export function sniffResumeExtension(bytes: Uint8Array): ResumeExtension | null {
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return "pdf";
  }
  // A DOCX file is a zip archive and starts with the local-file header.
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return "docx";
  }
  return null;
}

export function detectResumeExtension(
  mimeType?: string | null,
  ...sourceFilenames: Array<string | null | undefined>
): ResumeExtension {
  return (
    mimeExtension(mimeType) ||
    sourceFilenames.map(suffixExtension).find((extension) => extension !== null) ||
    "docx"
  );
}

export function canonicalResumeFilename(input: {
  companyName?: string | null;
  jobTitle?: string | null;
  mimeType?: string | null;
  sourceFilenames?: Array<string | null | undefined>;
}) {
  const extension = detectResumeExtension(input.mimeType, ...(input.sourceFilenames || []));
  const reservedLength = CANONICAL_SUFFIX.length + extension.length + 3;
  const available = MAX_FILENAME_LENGTH - reservedLength;
  const company = sanitizeResumeFilenameSegment(input.companyName || "") || "Company";
  const title = sanitizeResumeFilenameSegment(input.jobTitle || "") || "Role";

  // Split the available base-name space evenly, then let either short segment
  // donate its unused characters to the other.
  const half = Math.floor((available - 1) / 2);
  const companyLimit = Math.min(company.length, half + Math.max(0, half - title.length));
  const titleLimit = Math.min(title.length, available - companyLimit - 1);
  const safeCompany = company.slice(0, companyLimit).trim().replace(/[ .]+$/g, "") || "Company";
  const safeTitle = title.slice(0, titleLimit).trim().replace(/[ .]+$/g, "") || "Role";

  return `${safeCompany}_${safeTitle}${CANONICAL_SUFFIX}.${extension}`;
}

export function resumeFilenameIdentity(filename: string) {
  return cleanSourceFilename(filename)
    .replace(/\.(?:pdf|docx)$/i, "")
    .normalize("NFKC")
    .toLocaleLowerCase("en-US");
}

export function contentDispositionAttachment(filename: string) {
  const canonical = cleanSourceFilename(filename) || "resume.docx";
  const fallback = canonical
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(canonical)}`;
}
