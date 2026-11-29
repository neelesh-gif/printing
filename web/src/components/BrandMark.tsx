interface BrandMarkProps {
  size?: number;
}

/** Crisp geometric Davalath Printers press-arch D and registration dot emblem. */
export function BrandMark({ size = 20 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M2.5 3h10a9 9 0 0 1 0 18h-10V3zm4 4v10h6a5 5 0 0 0 0-10h-6z"
      />
      <circle cx="12.2" cy="12" r="2.4" fill="var(--accent)" />
    </svg>
  );
}
