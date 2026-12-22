// LS Stocks brand mark: the candlestick symbol followed by the "LS" monogram (monogram follows the text colour, so it works in light and dark themes).
export default function Brand({ height = 28 }: { height?: number }) {
  return (
    <svg className="brandmark" height={height} viewBox="0 0 590 200" role="img" aria-label="LS" style={{ width: 'auto' }}>
      <defs>
        <linearGradient id="bm1" gradientUnits="userSpaceOnUse" x1="0" y1="110" x2="0" y2="180"><stop offset="0" stopColor="#3FB6C9" /><stop offset="1" stopColor="#1E78B4" /></linearGradient>
        <linearGradient id="bm2" gradientUnits="userSpaceOnUse" x1="0" y1="100" x2="0" y2="180"><stop offset="0" stopColor="#4FB35E" /><stop offset="1" stopColor="#1E8AA8" /></linearGradient>
        <linearGradient id="bm3" gradientUnits="userSpaceOnUse" x1="0" y1="58" x2="0" y2="176"><stop offset="0" stopColor="#7ACB52" /><stop offset="1" stopColor="#1E9966" /></linearGradient>
        <linearGradient id="bma" gradientUnits="userSpaceOnUse" x1="12" y1="100" x2="190" y2="6"><stop offset="0" stopColor="#1E78B4" /><stop offset="1" stopColor="#B8E24C" /></linearGradient>
      </defs>
      <path d="M34 114V176M86 100V180M138 58V176" strokeWidth="6" strokeLinecap="round" stroke="#2E8FB0" />
      <rect x="20" y="128" width="28" height="34" rx="4" fill="url(#bm1)" />
      <rect x="72" y="108" width="28" height="50" rx="4" fill="url(#bm2)" />
      <rect x="124" y="70" width="28" height="76" rx="4" fill="url(#bm3)" />
      <path d="M12 98L52 66L84 86L160 24" fill="none" stroke="url(#bma)" strokeWidth="13" strokeLinejoin="round" />
      <path d="M190 6L152 14L180 42Z" fill="#B8E24C" stroke="#B8E24C" strokeWidth="4" strokeLinejoin="round" />
      <g transform="translate(232 48) scale(1.55)" fill="none" stroke="currentColor" strokeWidth="20" strokeLinejoin="round">
        <path d="M10 0V69Q10 90 31 90H96" />
        <path d="M211 10H149Q129 10 129 30Q129 50 149 50H191Q211 50 211 70Q211 90 191 90H129" />
      </g>
    </svg>
  )
}
