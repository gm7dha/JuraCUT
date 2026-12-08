import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 20, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const Icons = {
  /** Sending to the other app: an arrow out of a box. */
  Share: (p: IconProps) => (
    <Svg {...p}>
      <path d="M14 4h6v6M20 4l-9 9" />
      <path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </Svg>
  ),
  Import: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v10M8 9.5l4 4 4-4" />
      <path d="M4 14.5v4A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-4" />
    </Svg>
  ),
  Undo: (p: IconProps) => (
    <Svg {...p}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </Svg>
  ),
  Redo: (p: IconProps) => (
    <Svg {...p}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
    </Svg>
  ),
  History: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </Svg>
  ),
  Check: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3 4 6v6c0 4.4 3.4 8.2 8 9 4.6-.8 8-4.6 8-9V6z" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </Svg>
  ),
  Export: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 17v3h16v-3" />
    </Svg>
  ),
  Help: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01" />
    </Svg>
  ),
  Eye: (p: IconProps) => (
    <Svg {...p}>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </Svg>
  ),
  EyeOff: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 3l18 18M10.6 5.6A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.3 4M6.5 6.6C3.8 8.3 2 12 2 12s3.6 6.5 10 6.5c1.8 0 3.3-.5 4.6-1.2" />
      <path d="M9.9 9.9a2.8 2.8 0 0 0 4 4" />
    </Svg>
  ),
  Duplicate: (p: IconProps) => (
    <Svg {...p}>
      <rect x="8" y="8" width="12" height="12" rx="1.5" />
      <path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8" />
      <path d="M14 11.5v5M11.5 14h5" />
    </Svg>
  ),
  Move: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v18M3 12h18" />
      <path d="m9 6 3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" />
    </Svg>
  ),
  Mirror: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v18" strokeDasharray="2 2" />
      <path d="M9 7 4 17h5zM15 7l5 10h-5z" />
    </Svg>
  ),
  Warning: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3 2 20h20z" />
      <path d="M12 10v4M12 17h.01" />
    </Svg>
  ),
  Tick: (p: IconProps) => (
    <Svg {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Svg>
  ),
  Cross: (p: IconProps) => (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Svg>
  ),
  Plus: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 5v14M5 12h14" />
    </Svg>
  ),
  Laser: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 2v9" />
      <path d="M9 2h6" />
      <path d="M12 11l-1.5 3h3z" />
      <path d="M4 20h16" />
      <path d="M8 17l-2 3M16 17l2 3" strokeDasharray="1.5 1.5" />
    </Svg>
  ),
  Settings: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </Svg>
  ),
  Search: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5 5" />
    </Svg>
  ),
  Fit: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </Svg>
  ),
  Select: (p: IconProps) => (
    <Svg {...p}>
      <path d="M5 3l14 8-6 1.5L10 19z" />
    </Svg>
  ),
  Line: (p: IconProps) => (
    <Svg {...p}>
      <path d="M5 19 19 5" />
      <circle cx="5" cy="19" r="1.6" fill="currentColor" />
      <circle cx="19" cy="5" r="1.6" fill="currentColor" />
    </Svg>
  ),
  Rectangle: (p: IconProps) => (
    <Svg {...p}>
      <rect x="4" y="6" width="16" height="12" />
    </Svg>
  ),
  Measure: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3.5 15.5 15.5 3.5l5 5-12 12z" />
      <path d="M7 12l2 2M10 9l2 2M13 6l2 2" />
    </Svg>
  ),
  Pattern: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <circle cx="8" cy="8" r="1.6" />
      <circle cx="16" cy="8" r="1.6" />
      <circle cx="12" cy="12" r="1.6" />
      <circle cx="8" cy="16" r="1.6" />
      <circle cx="16" cy="16" r="1.6" />
    </Svg>
  ),
  Apart: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
      <path d="M12 7.2v9.6" strokeDasharray="1.6 1.6" />
    </Svg>
  ),
  MirrorCopy: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v18" strokeDasharray="2 2" />
      <path d="M9.5 6 4 18h5.5zM14.5 6 20 18h-5.5z" />
    </Svg>
  ),
  Border: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="4" width="18" height="16" rx="3.5" />
      <path d="M8 15l3-6 2 4 1.5-2 2 4z" />
    </Svg>
  ),
  TwoPoint: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="5" cy="19" r="1.8" />
      <path d="M6.5 17.5 19 5M6.5 18.5 19 14" />
      <path d="M15 16.5a9 9 0 0 0 0-8" strokeDasharray="2 2" />
    </Svg>
  ),
  Lock: (p: IconProps) => (
    <Svg {...p}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  ),
  Unlock: (p: IconProps) => (
    <Svg {...p}>
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </Svg>
  ),
  Qr: (p: IconProps) => (
    <Svg {...p}>
      <rect x="4" y="4" width="6" height="6" />
      <rect x="14" y="4" width="6" height="6" />
      <rect x="4" y="14" width="6" height="6" />
      <path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14h2" />
    </Svg>
  ),
  Knife: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 20 15.5 8.5l3 3L8 20H4Z" />
      <path d="m15.5 8.5 3-3a2.1 2.1 0 0 1 3 3l-3 3" />
    </Svg>
  ),
  Trim: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M8.5 7.8 20 16M8.5 16.2 20 8" />
    </Svg>
  ),
  Ellipse: (p: IconProps) => (
    <Svg {...p}>
      <ellipse cx="12" cy="12" rx="9" ry="6" />
    </Svg>
  ),
  Polygon: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3.5 20.1 9.4 17 18.9H7L3.9 9.4Z" />
    </Svg>
  ),
  Star: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3.2 14.6 9 20.8 9.5 16.1 13.6 17.5 19.8 12 16.5 6.5 19.8 7.9 13.6 3.2 9.5 9.4 9Z" />
    </Svg>
  ),
  Circle: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </Svg>
  ),
  Trash: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </Svg>
  ),
  Open: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 6h6l2 2h10v11H3z" />
      <path d="M3 10h18" />
    </Svg>
  ),
  Save: (p: IconProps) => (
    <Svg {...p}>
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v5h7V3M8 21v-7h8v7" />
    </Svg>
  ),
  New: (p: IconProps) => (
    <Svg {...p}>
      <path d="M14 3H6v18h12V7z" />
      <path d="M14 3v4h4M12 11v6M9 14h6" />
    </Svg>
  ),
  Text: (p: IconProps) => (
    <Svg {...p}>
      <path d="M5 6V4h14v2M12 4v16M9 20h6" />
    </Svg>
  ),
  Rotate: (p: IconProps) => (
    <Svg {...p}>
      <path d="M20 12a8 8 0 1 1-2.3-5.7" />
      <path d="M20 4v5h-5" />
    </Svg>
  ),
  Arrange: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="4" width="7" height="7" rx="1" />
      <rect x="14" y="4" width="7" height="5" rx="1" />
      <rect x="3" y="15" width="10" height="5" rx="1" />
      <rect x="16" y="13" width="5" height="7" rx="1" />
    </Svg>
  ),
  Cut: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="6" cy="6" r="2.5" />
      <path d="M8 7.5 20 17M8 16.5 20 7" />
    </Svg>
  ),
  Score: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 16c3-6 6-6 8 0s5 6 8 0" />
    </Svg>
  ),
  Engrave: (p: IconProps) => (
    <Svg {...p}>
      <rect x="5" y="5" width="14" height="14" rx="1.5" fill="currentColor" stroke="none" />
    </Svg>
  ),
  Up: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 19V5M5 12l7-7 7 7" />
    </Svg>
  ),
  Down: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 5v14M5 12l7 7 7-7" />
    </Svg>
  ),
  Library: (p: IconProps) => (
    <Svg {...p}>
      <rect x="4" y="4" width="6" height="16" rx="1" />
      <rect x="11" y="4" width="5" height="16" rx="1" />
      <path d="m17 5 3.5 14.5" />
    </Svg>
  ),
  Group: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" />
      <rect x="7" y="7" width="6" height="6" rx="1" />
      <circle cx="15" cy="15" r="3" />
    </Svg>
  ),
  Ungroup: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <circle cx="16.5" cy="16.5" r="4" />
    </Svg>
  ),
  AlignLeft: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 3v18" />
      <rect x="7" y="6" width="12" height="4" rx="1" />
      <rect x="7" y="14" width="7" height="4" rx="1" />
    </Svg>
  ),
  AlignCentre: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 3v18" strokeDasharray="2 2" />
      <rect x="5" y="6" width="14" height="4" rx="1" />
      <rect x="8" y="14" width="8" height="4" rx="1" />
    </Svg>
  ),
  AlignRight: (p: IconProps) => (
    <Svg {...p}>
      <path d="M20 3v18" />
      <rect x="5" y="6" width="12" height="4" rx="1" />
      <rect x="10" y="14" width="7" height="4" rx="1" />
    </Svg>
  ),
  AlignTop: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 4h18" />
      <rect x="6" y="7" width="4" height="12" rx="1" />
      <rect x="14" y="7" width="4" height="7" rx="1" />
    </Svg>
  ),
  AlignMiddle: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 12h18" strokeDasharray="2 2" />
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </Svg>
  ),
  AlignBottom: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 20h18" />
      <rect x="6" y="5" width="4" height="12" rx="1" />
      <rect x="14" y="10" width="4" height="7" rx="1" />
    </Svg>
  ),
  SpreadX: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 4v16M21 4v16" />
      <rect x="9" y="8" width="6" height="8" rx="1" />
    </Svg>
  ),
  SpreadY: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 3h16M4 21h16" />
      <rect x="8" y="9" width="8" height="6" rx="1" />
    </Svg>
  ),
  /** Offset: a shape with a second outline round it. */
  Offset: (p: IconProps) => (
    <Svg {...p}>
      <rect x="8" y="8" width="8" height="8" rx="0.5" />
      <rect x="4" y="4" width="16" height="16" rx="4" strokeDasharray="2.5 2" />
    </Svg>
  ),
  /** Join (weld): two overlapping circles as one outline. */
  Join: (p: IconProps) => (
    <Svg {...p}>
      <path d="M12 7.5a5.5 5.5 0 1 0 0 9a5.5 5.5 0 1 0 0-9z" />
    </Svg>
  ),
  /** Cut out: a square with a circle taken out of it. */
  CutOut: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 4h16v16H4z" />
      <circle cx="14" cy="14" r="4" fill="currentColor" fillOpacity={0.25} />
    </Svg>
  ),
  /** Keep the overlap: two circles, the shared part filled. */
  Overlap: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="9" cy="12" r="5.5" />
      <circle cx="15" cy="12" r="5.5" />
      <path d="M12 7.4a5.5 5.5 0 0 1 0 9.2a5.5 5.5 0 0 1 0-9.2z" fill="currentColor" fillOpacity={0.45} stroke="none" />
    </Svg>
  ),
  /** Break apart: a shape in pieces. */
  BreakApart: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <rect x="13" y="13" width="8" height="8" rx="1" />
      <path d="M14 6h5M16.5 3.5v5" />
    </Svg>
  ),
  /** Round corners. */
  Corners: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 20V10a6 6 0 0 1 6-6h10" />
      <path d="M4 20h16" strokeDasharray="2 2" />
    </Svg>
  ),
  /** Fill with lines (hatch). */
  Hatch: (p: IconProps) => (
    <Svg {...p}>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M4 10l6-6M4 16l12-12M8 20l12-12M14 20l6-6" />
    </Svg>
  ),
  /** Copies in a grid. */
  GridCopies: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </Svg>
  ),
  /** Copies round a circle. */
  RoundCopies: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="7" strokeDasharray="2 2.5" />
      <circle cx="12" cy="5" r="2" />
      <circle cx="18" cy="15.5" r="2" />
      <circle cx="6" cy="15.5" r="2" />
    </Svg>
  ),
  /** Copies along a path. */
  AlongPath: (p: IconProps) => (
    <Svg {...p}>
      <path d="M3 18c4-10 14-10 18 0" strokeDasharray="2 2.5" />
      <circle cx="5" cy="14" r="1.8" />
      <circle cx="12" cy="9.5" r="1.8" />
      <circle cx="19" cy="14" r="1.8" />
    </Svg>
  ),
  /** Wrap outline (rubber band). */
  Wrap: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="8" cy="9" r="3" />
      <rect x="13" y="12" width="6" height="6" rx="1" />
      <path d="M5 7l6-4l9 8v8l-8 2l-8-6z" strokeDasharray="2.5 2" />
    </Svg>
  ),
  /** A barcode. */
  Barcode: (p: IconProps) => (
    <Svg {...p}>
      <path d="M4 5v14M7 5v14M9 5v14M12.5 5v14M15 5v14M17 5v14M20 5v14" />
    </Svg>
  ),
  /** More… (three dots). */
  More: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" />
    </Svg>
  ),
};
