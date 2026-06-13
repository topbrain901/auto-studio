type BrandLogoProps = {
  size?: "small" | "medium" | "large";
  withTagline?: boolean;
};

export function CrownMark({ width = 26 }: { width?: number }) {
  return (
    <svg className="crown-mark" width={width} viewBox="0 0 64 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <linearGradient id="crown-gold" x1="0" y1="0" x2="64" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#f6e27a" />
          <stop offset="0.45" stopColor="#d4af37" />
          <stop offset="0.75" stopColor="#b8860b" />
          <stop offset="1" stopColor="#f6e27a" />
        </linearGradient>
      </defs>
      {/* five-point crown */}
      <path
        d="M32 2 L36.5 16 L48 6.5 L46 20 L60 14 L52 30 H12 L4 14 L18 20 L16 6.5 L27.5 16 Z"
        fill="url(#crown-gold)"
      />
      {/* crown pearls */}
      <circle cx="32" cy="3.4" r="2.6" fill="url(#crown-gold)" />
      <circle cx="47.6" cy="7.2" r="2.3" fill="url(#crown-gold)" />
      <circle cx="16.4" cy="7.2" r="2.3" fill="url(#crown-gold)" />
      <circle cx="59" cy="14.4" r="2.1" fill="url(#crown-gold)" />
      <circle cx="5" cy="14.4" r="2.1" fill="url(#crown-gold)" />
      {/* base band */}
      <rect x="14" y="33.4" width="36" height="3.4" rx="1.7" fill="url(#crown-gold)" />
      <rect x="17" y="39.2" width="30" height="3.2" rx="1.6" fill="url(#crown-gold)" />
    </svg>
  );
}

export function BrandLogo({ size = "small", withTagline = false }: BrandLogoProps) {
  return (
    <span className={`brand brand-${size}`}>
      <CrownMark width={size === "large" ? 44 : size === "medium" ? 32 : 24} />
      <span className="brand-text">
        <span className="brand-name">ROREX</span>
        {withTagline ? <span className="brand-tagline">Resume Intelligence</span> : null}
      </span>
    </span>
  );
}
