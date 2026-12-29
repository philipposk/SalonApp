// Thin-line icons in the style of Apple's SF Symbols (1.5px strokes, rounded ends).
type P = { className?: string; size?: number };
const base = (size = 18) => ({ width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true });

export const PhoneIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><path d="M6.6 3.5h-1.2A1.9 1.9 0 0 0 3.5 5.6c.6 8 6.9 14.3 14.9 14.9a1.9 1.9 0 0 0 2.1-1.9v-1.2a1.5 1.5 0 0 0-1.1-1.4l-2.9-.8a1.5 1.5 0 0 0-1.5.4l-1 1a11.6 11.6 0 0 1-5.1-5.1l1-1a1.5 1.5 0 0 0 .4-1.5l-.8-2.9A1.5 1.5 0 0 0 6.6 3.5Z" /></svg>
);
export const MenuIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M4 8h16M4 16h16" /></svg>);
export const BellIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15ZM10 20.5h4" /></svg>);
export const ThumbIcon = ({ className, size, down }: P & { down?: boolean }) => (<svg {...base(size)} className={className} transform={down ? "rotate(180)" : undefined}><path d="M7.5 10.5v9H5A1.5 1.5 0 0 1 3.5 18v-6A1.5 1.5 0 0 1 5 10.5Zm0 0 3.4-6.6a2 2 0 0 1 2.6 2.4l-.9 3.2h5.3a2 2 0 0 1 2 2.4l-1.1 6a2 2 0 0 1-2 1.6H7.5" /></svg>);
export const WidgetsIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><rect x="4" y="4" width="7" height="7" rx="1.8" /><rect x="13.5" y="4" width="6.5" height="7" rx="1.8" /><rect x="4" y="13.5" width="16" height="6.5" rx="1.8" /></svg>);
export const CloseIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>);
export const CheckIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="m5 12.5 4.2 4.2L19 7" /></svg>);
export const ArrowLeftIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M19 12H5m6-6-6 6 6 6" /></svg>);
export const ArrowRightIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M5 12h14m-6-6 6 6-6 6" /></svg>);
export const ArrowUpRightIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M7 17 17 7M9 7h8v8" /></svg>);
export const CameraIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.4-2h6.2L16.5 7h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="13" r="3.4" /></svg>
);
export const PhotosIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="8.6" cy="9.4" r="1.6" /><path d="m4 17 4.6-4.4 3.2 3 3.9-4.1 4.5 4.6" /></svg>
);
export const TrashIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.8 12.2h9.4L17.5 7M10.2 10.5v5.5M13.8 10.5v5.5" /></svg>);
export const HandIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12m0-6.5V4.5a1.5 1.5 0 0 1 3 0V12m0-6a1.5 1.5 0 0 1 3 0v6m0-3.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.6a6 6 0 0 1-4.6-2.2L5 15.4a1.5 1.5 0 0 1 2.3-1.9L8 14.4" /></svg>
);
export const ScissorsIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><circle cx="6.5" cy="6.5" r="2.5" /><circle cx="6.5" cy="17.5" r="2.5" /><path d="M8.6 8 20 18M8.6 16 20 6" /></svg>
);
export const BagIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><path d="M5.5 8h13l-1 11.2a1.5 1.5 0 0 1-1.5 1.3H8a1.5 1.5 0 0 1-1.5-1.3Z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></svg>
);
export const PlusIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M12 5v14M5 12h14" /></svg>);
export const MinusIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M5 12h14" /></svg>);
export const SunIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><circle cx="12" cy="12" r="3.8" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></svg>);
export const MoonIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7Z" /></svg>);
export const WhatsAppIcon = ({ className, size }: P) => (
  <svg {...base(size)} className={className}><path d="M3.8 20.2 5 16.1a8.4 8.4 0 1 1 3.1 3Z" /><path d="M9.1 8.2c.3-.3.8-.3 1 .1l.7 1.3c.1.3.1.6-.1.8l-.5.6a5.6 5.6 0 0 0 2.8 2.8l.6-.5c.2-.2.5-.2.8-.1l1.3.7c.4.2.4.7.1 1-.7.8-1.6 1.1-2.6.8a8 8 0 0 1-4.9-4.9c-.3-1 0-1.9.8-2.6Z" /></svg>
);
export const CalendarIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" /></svg>);
export const GlobeIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17" /></svg>);
export const PeopleIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19.5c0-3.6 2.4-5.6 6-5.6s6 2 6 5.6M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.4c2.2.6 3.5 2.4 3.5 5.1" /></svg>);
export const MoreIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><circle cx="5.5" cy="12" r="1.3" /><circle cx="12" cy="12" r="1.3" /><circle cx="18.5" cy="12" r="1.3" /></svg>);
export const EyeIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>);
export const ChartIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M4 20h16M7 16.5v-4M12 16.5v-9M17 16.5v-6.5" /></svg>);
export const StoreIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M5 11v8.5h14V11M3.5 9.2 5.2 4.5h13.6l1.7 4.7a2.8 2.8 0 0 1-5.6.3 2.9 2.9 0 0 1-5.8 0 2.8 2.8 0 0 1-5.6-.3ZM10 19.5v-5h4v5" /></svg>);
export const CardIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><circle cx="8.7" cy="10.6" r="1.7" /><path d="M6 15.5c.3-1.4 1.3-2.1 2.7-2.1s2.4.7 2.7 2.1M14 10.5h4M14 13.8h3" /></svg>);
export const TagIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M12.6 4H20v7.4l-8.3 8.3a1.5 1.5 0 0 1-2.1 0l-5.3-5.3a1.5 1.5 0 0 1 0-2.1Z" /><circle cx="16" cy="8" r="1.2" /></svg>);
export const StarIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7Z" /></svg>);
export const BottleIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M10 10.5V4h4v6.5M8 10.5h8a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 20H8a1.5 1.5 0 0 1-1.5-1.5V12A1.5 1.5 0 0 1 8 10.5Z" /></svg>);
export const HomeIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M4 11l8-7 8 7" /><path d="M6 9.5V20h12V9.5" /></svg>);
export const PinIcon = ({ className, size }: P) => (<svg {...base(size)} className={className}><path d="M19 10c0 5-7 10.5-7 10.5S5 15 5 10a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.4" /></svg>);
