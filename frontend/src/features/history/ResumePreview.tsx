import { useEffect, useRef, useState } from "react";
import { downloadResumeEventFile } from "@/lib/api";
import { EmptyState, Spinner } from "@/ui/common";

/** Renders the stored resume inline: PDFs in a frame, DOCX files through docx-preview. */
export function ResumePreview({
  eventId,
  available,
  filename,
  mimeType,
}: {
  eventId: string;
  available: boolean;
  filename: string;
  mimeType: string | null;
}) {
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const isPdf = mimeType === "application/pdf" || /\.pdf$/i.test(filename);

  useEffect(() => {
    if (!available) return;
    let cancelled = false;
    let objectUrl = "";
    setState("loading");
    setError("");
    setPdfUrl("");
    if (containerRef.current) containerRef.current.innerHTML = "";
    void (async () => {
      try {
        const { blob } = await downloadResumeEventFile(eventId);
        if (cancelled) return;
        if (isPdf || blob.type === "application/pdf") {
          objectUrl = URL.createObjectURL(blob);
          setPdfUrl(objectUrl);
          setState("ready");
          return;
        }
        const { renderAsync } = await import("docx-preview");
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = "";
        await renderAsync(blob, containerRef.current, undefined, {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
        });
        if (!cancelled) setState("ready");
      } catch (caught) {
        if (cancelled) return;
        setError(caught instanceof Error ? caught.message : "The resume could not be previewed.");
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [available, eventId, isPdf]);

  if (!available) {
    return (
      <EmptyState icon="document" title="No stored resume">
        This application was synced before file storage was enabled. Sync it again from the extension to store the file.
      </EmptyState>
    );
  }

  return (
    <div className="resume-preview">
      {state === "loading" ? <div className="resume-preview-state"><Spinner label="Loading preview…" /></div> : null}
      {state === "error" ? <p className="field-error" role="alert">{error}</p> : null}
      {pdfUrl
        ? <iframe className="resume-preview-frame" src={pdfUrl} title={`Preview of ${filename}`} />
        : <div ref={containerRef} className={state === "ready" ? "docx-host ready" : "docx-host"} />}
    </div>
  );
}
