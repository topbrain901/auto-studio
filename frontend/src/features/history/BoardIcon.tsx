import { jobBoardLabel } from "@/lib/format";

/* Small marks for the job boards Paul recognizes from a posting URL. */
function glyph(name: string) {
  switch (name) {
    case "Greenhouse":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#1f8a4c" />
          <path d="M12 17.5V11" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M12 12.2c-2.6 0-3.6-2.5-3.6-3.6 2.5 0 3.6 1.8 3.6 3.6Z" fill="#fff" />
          <path d="M12 13.2c2.6 0 3.6-2.6 3.6-3.7-2.5 0-3.6 1.9-3.6 3.7Z" fill="#d9ffe6" />
        </>
      );
    case "Lever":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#5b4bff" />
          <path d="M7 7h7.5a3.2 3.2 0 0 1 0 6.4H10.2L16 17.2" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case "Ashby":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#1b1b1f" />
          <path d="M12 5.5 17.5 16h-2.1l-1-2.2h-4.8L8.6 16H6.5L12 5.5Zm0 4.1-1.5 3.2h3L12 9.6Z" fill="#fff" />
        </>
      );
    case "Workday":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#e26b16" />
          <path d="M6.2 15.5 8.4 8.2h1.7l2 5.2 2-5.2h1.7l2.2 7.3h-1.8l-1.1-4.2-1.8 4.2h-1.4l-1.8-4.2-1.1 4.2H6.2Z" fill="#fff" />
        </>
      );
    case "Workable":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#1570ef" />
          <path d="M6.4 8.2 9.2 15h1.6l1.2-3.2L13.2 15h1.6l2.8-6.8h-1.7l-1.5 4.3-1.4-4.3h-1.6l-1.4 4.3-1.5-4.3H6.4Z" fill="#fff" />
        </>
      );
    case "SmartRecruiters":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#0b6bcb" />
          <path d="M14.8 8.2c-1.6 0-2.6.9-2.6 2.3 0 2.4 3.6 1.8 3.6 3.2 0 .6-.5 1-1.3 1-.9 0-1.5-.4-1.7-1.1l-1.6.6c.4 1.5 1.7 2.4 3.4 2.4 2 0 3.3-1.1 3.3-2.7 0-2.5-3.6-1.9-3.6-3.2 0-.5.4-.9 1.1-.9.8 0 1.3.4 1.5 1l1.6-.6c-.4-1.4-1.5-2-3.1-2Z" fill="#fff" />
        </>
      );
    case "iCIMS":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#16324f" />
          <path d="M11.2 9.2h1.6V17h-1.6V9.2Zm.8-2.6a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3Z" fill="#fff" />
        </>
      );
    case "Jobvite":
      return (
        <>
          <rect width="24" height="24" rx="6" fill="#2f9e44" />
          <path d="M14.6 16.6V9.2c0-1.5-.8-2.3-2.2-2.3-1.2 0-2 .6-2.3 1.6l1.5.5c.1-.4.4-.7.9-.7.6 0 1 .3 1 .9v.5h-1.4c-2 0-3.2 1-3.2 2.7 0 1.6 1.1 2.6 2.7 2.6 1.1 0 1.9-.5 2.2-1.3h.1v1.1h1.7Zm-3.2-2.3c-.7 0-1.2-.4-1.2-1s.5-1 1.2-1h1.5v1c0 .6-.6 1-1.5 1Z" fill="#fff" />
        </>
      );
    default:
      return null;
  }
}

/** The job-board mark when the URL is recognized, otherwise the company's initial. */
export function CompanyMark({ jobUrl, company, size = 32 }: { jobUrl: string; company: string; size?: number }) {
  const board = jobBoardLabel(jobUrl);
  const mark = glyph(board);
  if (mark) {
    return (
      <span className="company-mark" style={{ width: size, height: size }} title={board}>
        <svg viewBox="0 0 24 24" width={size} height={size} aria-label={board} role="img">{mark}</svg>
      </span>
    );
  }
  const letter = (company.trim()[0] || "?").toUpperCase();
  return (
    <span className="company-mark letter" style={{ width: size, height: size, fontSize: Math.round(size * 0.44) }} title={board || undefined} aria-hidden="true">
      {letter}
    </span>
  );
}
