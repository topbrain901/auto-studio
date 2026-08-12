import { useEffect, useRef, useState } from "react";
import { downloadResumeEventFile } from "@/lib/api";

export function ResumePreview({ eventId, available }: { eventId: string; available: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setExpanded(false);
    setState("idle");
    setError("");
    if (containerRef.current) containerRef.current.innerHTML = "";
  }, [eventId]);

  async function loadPreview() {
    setExpanded((current) => !current);
    if (state === "ready" || state === "loading" || !available) return;
    setState("loading");
    setError("");
    try {
      const [{ blob }, { renderAsync }] = await Promise.all([
        downloadResumeEventFile(eventId),
        import("docx-preview"),
      ]);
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
      setError(caught instanceof Error ? caught.message : "The DOCX could not be previewed.");
      setState("error");
    }
  }

  return (
    <div className="card-body detail-section resume-preview-section">
      <button className="resume-preview-toggle" type="button" onClick={() => void loadPreview()} disabled={!available}>
        <span><strong>Resume preview</strong><small>{available ? "Render the stored DOCX here" : "No stored DOCX is available"}</small></span>
        <span>{expanded ? "Hide" : "Preview"}</span>
      </button>
      {expanded ? (
        <div className="resume-preview-panel">
          {state === "loading" ? <p className="faint">Loading and rendering DOCX…</p> : null}
          {state === "error" ? <p className="error">{error}</p> : null}
          <div ref={containerRef} className={state === "ready" ? "docx-preview-host ready" : "docx-preview-host"} />
        </div>
      ) : null}
    </div>
  );
}
