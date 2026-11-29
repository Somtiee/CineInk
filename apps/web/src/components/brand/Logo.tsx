/**
 * CINEINK mark: a film frame (sprocketed) holding an ink drop split like a pen nib —
 * cinema + ink in one glyph. Original artwork for this project.
 */
export function LogoMark({ size = 28, className = "", title }: { size?: number; className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="3" y="5" width="26" height="22" rx="2.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <g fill="currentColor">
        {[8, 14.9, 21.8].map((y) => (
          <g key={y}>
            <rect x="5.3" y={y} width="1.8" height="2.2" rx=".4" />
            <rect x="24.9" y={y} width="1.8" height="2.2" rx=".4" />
          </g>
        ))}
      </g>
      <path d="M16 9.2c0 0-4.8 6-4.8 9.2a4.8 4.8 0 0 0 9.6 0c0-3.2-4.8-9.2-4.8-9.2z" fill="var(--color-gold-fill)" />
      <path d="M16 14.6v5.4" stroke="var(--color-ink)" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark size={26} />
      <span className="font-display text-[1.35rem] leading-none tracking-[-0.01em]">
        Cine<em className="text-gold">ink</em>
      </span>
    </span>
  );
}
