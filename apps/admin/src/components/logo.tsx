/**
 * Navigator compass mark: a rounded-square tile with a four-point compass rose. The north needle
 * is amber (the accent), the rest stays on cobalt. Drawn by hand; not derived from any real logo.
 */
export function CompassMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#2F4BE0" />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.2" />
      {/* east / west / south points */}
      <path d="M16 16 L27 16 L16 18.2 Z M16 16 L5 16 L16 13.8 Z M16 16 L18.2 16 L16 27 Z M16 16 L13.8 16 L16 27 Z" fill="#fff" fillOpacity="0.9" />
      <path d="M16 16 L27 16 L16 13.8 Z M16 16 L5 16 L16 18.2 Z" fill="#fff" fillOpacity="0.55" />
      {/* north needle */}
      <path d="M16 4.6 L18.3 16 L13.7 16 Z" fill="#F5A524" />
      <circle cx="16" cy="16" r="1.7" fill="#0B1430" stroke="#fff" strokeWidth="1" />
    </svg>
  );
}

export function Wordmark({ sub }: { sub?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <CompassMark />
      <div className="leading-none">
        <div className="text-[15px] font-semibold tracking-[-0.01em]">Navigator</div>
        {sub && <div className="mt-0.5 text-[11px] opacity-60">{sub}</div>}
      </div>
    </div>
  );
}
