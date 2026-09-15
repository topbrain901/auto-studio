import { useEffect, useRef, useState } from "react";
import { downloadResumeEventFile } from "@/lib/api";

type ResumePreviewProps = {
  eventId: string;
  available: boolean;
  filename: string;
  mimeType: string | null;
};

export function ResumePreview({ eventId, available, filename, mimeType }: ResumePreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const pdfUrlRef = useRef("");
  const containerRef = useRef<HTMLDivElement>(null);
  const isPdf = mimeType === "application/pdf" || /\.pdf$/i.test(filename);

  useEffect(() => {
    setExpanded(false);
    setState("idle");
    setError("");
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
    pdfUrlRef.current = "";
    setPdfUrl("");
    if (containerRef.current) containerRef.current.innerHTML = "";
  }, [eventId]);

  useEffect(() => () => {
    if (pdfUrlRef.current) URL.revokeObjectURL(pdfUrlRef.current);
  }, []);

  async function loadPreview() {
    setExpanded((current) => !current);
    if (state === "ready" || state === "loading" || !available) return;
    setState("loading");
    setError("");
    try {
      const { blob } = await downloadResumeEventFile(eventId);
      if (isPdf || blob.type === "application/pdf") {
        const url = URL.createObjectURL(blob);
        pdfUrlRef.current = url;
        setPdfUrl(url);
        setState("ready");
        return;
      }
      const { renderAsync } = await import("docx-preview");
      if (!containerRef.current) return;
      containerRef.current.innerHTML = "";
      await renderAsync(blob, containerRef.current, undefined, {
        className: "docx",
        inWrapper: true,
        ignoreWidth: false,
        ignoreHeight: false,
        breakPages: true,
      });
      setState("ready");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The resume could not be previewed.");
      setState("error");
    }
  }

  return (
    <div className="card-body detail-section resume-preview-section">
      <button className="resume-preview-toggle" type="button" onClick={() => void loadPreview()} disabled={!available}>
        <span><strong>Resume preview</strong><small>{available ? `Preview the stored ${isPdf ? "PDF" : "DOCX"} here` : "No stored resume is available"}</small></span>
        <span>{expanded ? "Hide" : "Preview"}</span>
      </button>
      {expanded ? (
        <div className="resume-preview-panel">
          {state === "loading" ? <p className="faint">Loading resume preview…</p> : null}
          {state === "error" ? <p className="error">{error}</p> : null}
          {pdfUrl
            ? <iframe className="pdf-preview-frame" src={pdfUrl} title={`Preview of ${filename}`} />
            : <div ref={containerRef} className={state === "ready" ? "docx-preview-host ready" : "docx-preview-host"} />}
        </div>
      ) : null}
    </div>
  );
}
