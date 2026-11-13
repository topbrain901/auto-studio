import { describe, expect, it } from "vitest";
import {
  canonicalResumeFilename,
  cleanSourceFilename,
  contentDispositionAttachment,
  detectResumeExtension,
  resumeFilenameIdentity,
  sniffResumeExtension,
  safelyDecodeUriRepeatedly,
} from "./resumeFilename.js";

describe("canonical resume filenames", () => {
  it.each([
    ["Senior Engineer.pdf", "Senior Engineer.pdf"],
    ["Senior%20Engineer.pdf", "Senior Engineer.pdf"],
    ["Senior%2520Engineer.pdf", "Senior Engineer.pdf"],
  ])("normalizes literal and encoded spaces in %s", (source, expected) => {
    expect(cleanSourceFilename(source)).toBe(expected);
  });

  it("bounded-decodes malformed input without throwing", () => {
    expect(safelyDecodeUriRepeatedly("%2525252520", 99)).toBe("%20");
    expect(safelyDecodeUriRepeatedly("bad%E0%A4%A")).toBe("bad%E0%A4%A");
  });

  it("strips paths, controls, and Windows-invalid punctuation", () => {
    expect(canonicalResumeFilename({
      companyName: "../Acme:<Corp>\u0000",
      jobTitle: "Platform/Cloud? Engineer",
      sourceFilenames: ["C:\\fake\\resume.PDF"],
    })).toBe("AcmeCorp_Platform Cloud Engineer_Jared Michael Blatt.pdf");
  });

  it("identifies PDF and DOCX payloads from their file headers", () => {
    expect(sniffResumeExtension(Buffer.from("%PDF-1.7\n"))).toBe("pdf");
    expect(sniffResumeExtension(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]))).toBe("docx");
    expect(sniffResumeExtension(Buffer.from("docx"))).toBeNull();
  });

  it("prefers trustworthy MIME over a conflicting decoded suffix", () => {
    expect(detectResumeExtension("application/pdf; charset=binary", "resume.docx")).toBe("pdf");
    expect(detectResumeExtension(
      "application/octet-stream",
      "resume%252EDOCX",
    )).toBe("docx");
  });

  it("creates PDF/DOCX siblings with one extension-insensitive identity", () => {
    const pdf = canonicalResumeFilename({
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      mimeType: "application/pdf",
    });
    const docx = canonicalResumeFilename({
      companyName: "Acme",
      jobTitle: "Senior Engineer",
      mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });

    expect(pdf).toBe("Acme_Senior Engineer_Jared Michael Blatt.pdf");
    expect(docx).toBe("Acme_Senior Engineer_Jared Michael Blatt.docx");
    expect(resumeFilenameIdentity(pdf)).toBe(resumeFilenameIdentity(docx));
  });

  it("uses the same decoded and Unicode-normalized contract as the extension", () => {
    expect(canonicalResumeFilename({
      companyName: "Acme%2520Corp",
      jobTitle: "Senior%20Engineer",
      mimeType: "application/pdf",
    })).toBe("Acme Corp_Senior Engineer_Jared Michael Blatt.pdf");

    expect(canonicalResumeFilename({
      companyName: "Ａｃｍｅ",
      jobTitle: "Senior Engineer",
      mimeType: "application/pdf",
    })).toBe("Acme_Senior Engineer_Jared Michael Blatt.pdf");
  });

  it("caps canonical names and emits literal-space Content-Disposition safely", () => {
    const filename = canonicalResumeFilename({
      companyName: "A".repeat(400),
      jobTitle: "B".repeat(400),
      mimeType: "application/pdf",
    });
    expect(filename).toBe(
      `${"A".repeat(80)}_${"B".repeat(80)}_Jared Michael Blatt.pdf`,
    );
    expect(filename.length).toBeLessThanOrEqual(240);

    const disposition = contentDispositionAttachment(
      "Acme_Senior Engineer_Jared Michael Blatt.pdf",
    );
    expect(disposition).toContain('filename="Acme_Senior Engineer_Jared Michael Blatt.pdf"');
    expect(disposition).toContain(
      "filename*=UTF-8''Acme_Senior%20Engineer_Jared%20Michael%20Blatt.pdf",
    );
    expect(disposition).not.toContain("%2520");
  });
});
