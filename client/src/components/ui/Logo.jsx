// Three-dot brand mark from the design (violet → pink → orange).
const Logo = ({ size = 36 }) => (
  <svg width={size} height={size} viewBox="0 0 36 36" aria-label="Tenantly">
    <circle cx="18" cy="10" r="7" fill="#9b7bff" />
    <circle cx="10" cy="24" r="7" fill="#d4389f" opacity="0.9" />
    <circle cx="26" cy="24" r="7" fill="#f0841f" opacity="0.9" />
  </svg>
);

export default Logo;
