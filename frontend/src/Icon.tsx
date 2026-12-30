const P: Record<string, string> = {
  watch: 'M4 6h16M4 12h16M4 18h10',
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  chart: 'M4 19V5M4 19h16M8 15l3-4 3 2 5-6',
  options: 'M4 5h16v14H4zM4 10h16M10 5v14M15 5v14',
  target: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8zM12 11.5a.5.5 0 100 1',
  sectors: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bell: 'M6 16V11a6 6 0 1112 0v5l1.5 2h-15zM10 21h4',
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3M8 15h8',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-2-4-2 1a7 7 0 00-2-1l-.5-2h-5L9 8a7 7 0 00-2 1l-2-1-2 4 2 1a7 7 0 000 2l-2 1 2 4 2-1a7 7 0 002 1l.5 2h5l.5-2a7 7 0 002-1l2 1 2-4-2-1a7 7 0 000-2z',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l5 5',
  close: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
  ideas: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.9.7 1.5 1.5 1.5 2.1h4c0-.6.6-1.4 1.5-2.1A6 6 0 0012 3z',
  portfolio: 'M4 8h16v12H4zM9 8V5h6v3M4 13h16',
  plus: 'M12 5v14M5 12h14',
  spike: 'M4 20V11M9 20V4M14 20v-9M19 20V7',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h2M12 14h2M8 17h2',
  ipo: 'M5 21V4M5 4h11l-2 4 2 4H5M9 17h10M9 21h10',
  star:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1L3.2 9.5l6.1-.9z',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  split: 'M4 5h16v14H4zM12 5v14',
  chevup: 'M6 15l6-6 6 6',
  chevdown: 'M6 9l6 6 6-6',
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  indicators: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  eraser: 'M4 17l9-11 7 6-6 7H8zM9 21h11',
  candles: 'M7 4v3M7 17v3M5 7h4v10H5zM17 3v4M17 15v5M15 7h4v8h-4z',
  linechart: 'M3 17l5-6 4 3 8-9',
  building: 'M4 21V4h10v17M14 9h6v12M8 8h2M8 12h2M8 16h2M3 21h18',
  help: 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 9.5a2.5 2.5 0 114 2c-.8.6-1.5 1-1.5 2M12 17v.01',
}

export default function Icon({ name, size = 20 }: { name: keyof typeof P; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name]} />
    </svg>
  )
}
