// Small stroke icon set for the member app (24x24, currentColor).
const P = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  trophy: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3',
  camera: 'M4 8h3l2-3h6l2 3h3v12H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  chat: 'M4 5h16v11H9l-5 4z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  gift: 'M3 9h18v4H3zM5 13h14v8H5zM12 9v12M12 9S10 4 7.5 5 9 9 12 9zM12 9s2-5 4.5-4S15 9 12 9z',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  play: 'M5 4l15 8-15 8z',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  flame: 'M12 22a7 7 0 0 0 7-7c0-4-3-6-4-9-1 3-3 4-3 4s0-3-3-6c-1 4-4 6-4 11a7 7 0 0 0 7 7z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  back: 'M15 5l-7 7 7 7',
  send: 'M4 12 20 4l-6 16-3-7z',
  check: 'M5 12l5 5L20 7',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  scale: 'M5 4h14l-2 16H7zM9 9a3 3 0 0 1 6 0',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.5',
  heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  chevron: 'M9 5l7 7-7 7',
  medal: 'M8 3h8l-2 6h-4zM12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12z',
};
export default function Icon({ name, size = 22, stroke = 2, className, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden="true">
      <path d={P[name] || P.info} />
    </svg>
  );
}
