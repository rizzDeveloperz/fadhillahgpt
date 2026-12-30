interface BrandMarkProps {
  size?: number
  tone?: 'forest' | 'cream'
  className?: string
}

export function BrandMark({ size = 32, tone = 'forest', className = '' }: BrandMarkProps) {
  return (
    <svg
      className={`brand-mark brand-mark--${tone} ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="32" height="32" rx="9" className="brand-mark__bg" />
      <path d="M10.5 8.5h11v3.4h-7.2v3.2h6.1v3.3h-6.1v5.1h-3.8z" className="brand-mark__fg" />
      <circle cx="25" cy="24" r="1.7" className="brand-mark__dot" />
    </svg>
  )
}
