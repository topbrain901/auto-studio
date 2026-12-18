// Original 24 × 24 sprites. Keep the grid aligned when scaling for high-DPI screens.
const sprites = {
  scroll: <>
    <path fill="#ad5738" d="M6 2h15v2h2v6h-5v10h-2v2H3v-2H1v-6h4V4h1z"/>
    <path fill="#ffcf7b" d="M7 3h13v1h2v4h-5v11h-2v2H4v-1H2v-5h4V5h1z"/>
    <path fill="#fff1b9" d="M8 4h10v1h-1v11H7V5h1z"/>
    <path fill="#cd7e46" d="M19 5h2v3h-2zM3 15h10v1h2v3h-2v-2H3z"/>
    <path fill="#fff8cb" d="M3 16h9v1H3z"/>
    <path fill="#986147" d="M9 7h6v1H9zM9 10h5v1H9zM9 13h3v1H9z"/>
    <path fill="#ba3752" d="M16 14h5v2h1v3h-1v3l-2-1-2 2v-4h-2v-4h1z"/>
    <path fill="#ff6d64" d="M16 14h4v1h1v3h-1v1h-4z"/>
    <path fill="#ffd483" d="M17 15h2v2h-2z"/>
  </>,
  flag: <>
    <path fill="#c2b3ff" d="M5 4h2v18H5zM3 21h8v2H3z"/>
    <path fill="#ffe592" d="M5 1h2v1h1v2H4V2h1z"/>
    <path fill="#763fbf" d="M7 5h9v2h7l-4 4 4 5H12v-2H7z"/>
    <path fill="#a672ff" d="M8 5h7v8H8zM16 8h5l-3 3 3 4h-5z"/>
    <path fill="#e4ccff" d="M7 4h8v2H7zM16 7h6v1h-6z"/>
    <path fill="#fff1ae" d="M11 7h1v1h2v2h-2v2h-1v-2H9V8h2z"/>
  </>,
  calendar: <>
    <path fill="#554583" d="M3 4h18v2h1v14h-2v2H4v-1H2V6h1z"/>
    <path fill="#b3c8ff" d="M3 8h18v12H3z"/>
    <path fill="#e6f4ff" d="M4 9h15v10H4z"/>
    <path fill="#3687bd" d="M2 5h20v5H2z"/>
    <path fill="#5be0df" d="M3 4h18v4H3z"/>
    <path fill="#7276ad" d="M6 2h3v5H6zM15 2h3v5h-3zM6 12h2v2H6zM10 12h2v2h-2zM6 16h2v2H6zM10 16h2v2h-2z"/>
    <path fill="#fff3ce" d="M6 1h2v4H6zM15 1h2v4h-2z"/>
    <path fill="#178481" d="M13 16h2v-2h6v2h2v5h-2v2h-6v-2h-2z"/>
    <path fill="#4ddab1" d="M14 16h2v-2h4v2h2v4h-2v2h-4v-2h-2z"/>
    <path fill="#fff" d="M15 17h2v1h1v-1h1v-1h2v1h-1v1h-1v1h-1v1h-1v-1h-2z"/>
  </>,
  trophy: <>
    <path fill="#cd782d" d="M5 3h14v2h4v7h-2v2h-5v2h-2v3h4v4H6v-4h4v-3H8v-2H3v-2H1V5h4zm0 4H3v4h3zm14 0-1 4h3V7z" fillRule="evenodd"/>
    <path fill="#ffcf51" d="M6 3h12v8h-2v2h-2v2h-4v-2H8v-2H6zM11 15h2v4h-2zM7 19h10v2H7z"/>
    <path fill="#ffffbf" d="M5 2h14v2H5zM7 5h2v5H7zM20 1h2v2h-2z"/>
    <path fill="#f39822" d="M11 6h2v2h2v1h-2v2h-2V9H9V8h2z"/>
  </>,
  shield: <>
    <path fill="#6945ac" d="M2 3h6V2h8v1h6v11h-2v3h-2v2h-3v2h-2v2h-2v-2H9v-2H6v-2H4v-3H2z"/>
    <path fill="#ab8bff" d="M3 4h6V3h6v1h6v9h-2v3h-2v2h-3v2h-4v-2H7v-2H5v-3H3z"/>
    <path fill="#514692" d="M6 6h12v7h-2v2h-2v2h-4v-2H8v-2H6z"/>
    <path fill="#ffdf87" d="M11 7h2v2h2v2h-2v3h-2v-3H9V9h2z"/>
  </>,
  gear: <>
    <path fill="#68b9d9" d="M9 1h6v3h2V3h3v2h2v3h-2v2h3v5h-3v2h2v2h-2v2h-3v-1h-2v3H9v-3H7v1H4v-2H2v-3h2v-1H1v-5h3V8H2V5h2V3h3v1h2z"/>
    <path fill="#a5f2ff" d="M9 1h6v3H9zM4 3h3v3H4zM17 3h3v3h-3zM1 10h3v2H1zM20 10h3v2h-3z"/>
    <path fill="#325385" d="M9 6h6v2h2v2h1v5h-2v2H8v-2H6v-5h1V8h2z"/>
    <path fill="#141e4e" d="M10 9h4v1h1v4h-1v1h-4v-1H9v-4h1z"/>
  </>,
  plug: <>
    <path fill="#c6c4ed" d="M7 1h3v6H7zM15 1h3v6h-3z"/>
    <path fill="#a96030" d="M4 6h17v5h-2v5h-3v2H9v-2H6v-5H4z"/>
    <path fill="#ffca6e" d="M4 6h17v3H4zM7 10h11v4h-2v2H9v-2H7z"/>
    <path fill="#ffefbe" d="M5 6h14v1H5zM8 10h2v4H8z"/>
    <path fill="#aa96ee" d="M11 18h3v3h-2v2H4v-3h7z"/>
  </>,
  star: <path fill="currentColor" d="M11 1h2v6h2v2h2v2h6v2h-6v2h-2v2h-2v6h-2v-6H9v-2H7v-2H1v-2h6V9h2V7h2z"/>,
  arrow: <path fill="currentColor" d="M14 4h2v2h2v2h2v2h2v4h-2v2h-2v2h-2v2h-2v-3h2v-3H2v-4h14V7h-2z"/>,
  book: <path fill="currentColor" fillRule="evenodd" d="M1 4h8v1h2v1h2V5h2V4h8v15h-8v1h-2v1h-2v-1H9v-1H1zm2 2v11h6v1h2V8H9V6zm18 0h-6v2h-2v10h2v-1h6z"/>,
  play: <path fill="currentColor" d="M5 3h3v2h3v2h3v2h3v2h3v2h-3v2h-3v2h-3v2H8v2H5z"/>,
};

export function PixelIcon({ name, size = 24 }: { name: keyof typeof sprites; size?: number }) {
  return <svg className="pixel-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" shapeRendering="crispEdges">{sprites[name]}</svg>;
}
