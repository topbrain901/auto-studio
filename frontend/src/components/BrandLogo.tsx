import { Link } from "react-router-dom";

export function BrandLogo({ size = "small" }: { size?: "small" | "medium" | "large" }) {
  return (
    <Link className={`brand brand-${size}`} to="/" aria-label="Paul home">
      <img src="/paul.svg" alt="" width="36" height="36" />
      Paul
    </Link>
  );
}
