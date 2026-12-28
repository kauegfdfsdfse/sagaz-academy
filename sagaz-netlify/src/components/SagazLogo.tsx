interface SagazLogoProps {
  compact?: boolean;
  className?: string;
}

export function SagazLogo({ compact = false, className = '' }: SagazLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <svg
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="sagaz-logo-crest shrink-0"
      >
        <path
          d="M16 2L28 9V23L16 30L4 23V9L16 2Z"
          fill="#12121A"
          stroke="#8B5CF6"
          strokeWidth="1.6"
        />
        <path
          d="M21 10.5H13.5L11 13.5L19.5 17.5L21 19.5L18.5 22H11"
          stroke="#F4F4F5"
          strokeWidth="2.3"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
        <path d="M19.5 10.5H21.5" stroke="#A855F7" strokeWidth="2.3" strokeLinecap="square" />
      </svg>
      <span
        className={`font-display-heading font-bold tracking-[0.14em] text-white ${
          compact ? 'text-xl' : 'text-2xl'
        } leading-none`}
      >
        SAGAZ
      </span>
    </span>
  );
}
