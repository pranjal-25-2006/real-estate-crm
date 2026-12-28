const PATHS = {
  dashboard: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  leads:
    'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M16 3.5a4 4 0 0 1 0 7.4M18.5 14.6A6 6 0 0 1 22 20v1',
  pipeline: 'M4 4h4v16H4zM10 4h4v11h-4zM16 4h4v7h-4z',
  visits:
    'M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21zM12 12a2.6 2.6 0 1 0 0-5.2 2.6 2.6 0 0 0 0 5.2z',
  followups: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2',
  properties: 'M4 21V5l8-2v18M12 8l8 2v11M2 21h20M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2',
  payments: 'M7 4h11M7 8.5h11M14.5 21 7 13h2.5a4.5 4.5 0 0 0 0-9',
  analytics: 'M3 20h18M6 16v-5M11 16V5M16 16v-8M21 16v-3',
  team: 'M12 3l8 3v6c0 4.8-3.4 8-8 9-4.6-1-8-4.2-8-9V6zM8.8 12l2.3 2.3 4.2-4.4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  plus: 'M12 5v14M5 12h14',
  call: 'M5 3h4l1.6 5-2.3 1.6a13 13 0 0 0 6 6L16 13.400l5 1.600v4a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.2 2 2 0 0 1 5 3z',
  chat: 'M4 20l1.3-4A8.5 8.5 0 1 1 8.5 19zM8.5 11h.01M12 11h.01M15.5 11h.01',
  mail: 'M3 6h18v12H3zM3 7l9 6.500L21 7',
  note: 'M5 3h14v12l-6 6H5zM13 21v-6h6M8.5 8h7M8.5 11.500h4',
  check: 'M5 12.500l4.5 4.500L19 7',
  later: 'M5 12h13M13 6.500l5.5 5.5-5.5 5.5',
  close: 'M6 6l12 12M18 6L6 18',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  menu: 'M4 7h16M4 12h16M4 17h16',
  upload: 'M12 16V4M7.5 8.5 12 4l4.5 4.500M4 16v4h16v-4',
  download: 'M12 4v12M7.5 11.5 12 16l4.5-4.500M4 16v4h16v-4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5.5 5 12.5 0 18-5-5.5-5-12.5 0-18z',
  star: 'M12 3.500l2.6 5.4 5.9.8-4.3 4.1 1 5.900L12 16.900l-5.2 2.8 1-5.900L3.5 9.700l5.9-.8z',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  bed: 'M3 19v-13M3 15h18v4M21 15v-2a4 4 0 0 0-4-4h-7v6M6.5 12.200a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.400z',
  area: 'M4 9V4h5M20 15v5h-5M4 4l7 7M20 20l-7-7',
  sun: 'M12 16.500a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.400M17.6 17.6 19 19M19 5l-1.4 1.400M6.4 17.6 5 19',
  exit: 'M10 4H5v16h5M9 12h11M16 8l4 4-4 4',
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path d={PATHS[name]} />
  </svg>
);
