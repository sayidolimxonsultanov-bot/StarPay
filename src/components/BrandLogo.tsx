export function StarPayIcon({ className = 'w-8 h-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <polygon
        points="32,4 57,18.5 57,45.5 32,60 7,45.5 7,18.5"
        fill="#2E7472"
        stroke="#2DD4BF"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <polygon
        points="32,12 50,22.5 50,41.5 32,52 14,41.5 14,22.5"
        fill="none"
        stroke="#091014"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <rect
        x="24.5"
        y="24.5"
        width="15"
        height="15"
        rx="2.5"
        transform="rotate(45 32 32)"
        fill="#091014"
      />
    </svg>
  );
}

export function BrandLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}) {
  const iconSizes = {
    sm: 'w-6 h-6',
    md: 'w-8 h-8',
    lg: 'w-10 h-10',
  };
  const textSizes = {
    sm: 'text-base',
    md: 'text-xl',
    lg: 'text-2xl',
  };

  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${className}`}>
      <StarPayIcon className={`${iconSizes[size]} shrink-0 drop-shadow-sm`} />
      {showWordmark && (
        <span
          className={`font-display ${textSizes[size]} font-extrabold tracking-tight text-slate-900 dark:text-white`}
        >
          Star<span className="text-teal-600 dark:text-teal-400">Pay</span>
        </span>
      )}
    </span>
  );
}
