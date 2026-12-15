import type { SVGProps } from 'react'
const paths: Record<string, React.ReactNode> = {
  Chevron: <path d="m6 9 6 6 6-6" />,
  Arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  Paste: (
    <>
      <rect x="8" y="3" width="8" height="4" rx="1.5" />
      <path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M8 12h8m-8 4h5" />
    </>
  ),
  Format: <path d="M4 5h16M9 10h9m-9 5h6M4 20h16M3 10l2.5 2.5L3 15" />,
  Validate: <path d="m4 12 5 5L20 6" />,
  Diff: <path d="M3 7h17l-4-4M21 17H4l4 4M6 4v6m12 4v6" />,
  Convert: <path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4" />,
  Undo: <path d="M10 4 4 10l6 6m-6-6h10a6 6 0 0 1 6 6v4" />,
  Embed: <path d="m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16" />,
  'Copy escaped': <path d="M3 10V6h4v4H3m14 0V6h4v4h-4M9 4l6 16" />,
  'Copy minified': <path d="m4 4 6 6m-6 0h6V4m10 16-6-6m6 0h-6v6" />,
  'HTTPS import': (
    <path d="M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2M14 10a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2" />
  ),
  'Save as': <path d="M15 4H4v16h16v-8m-6-5 4-4 3 3-4 4-6 6-4 1 1-4z" />,
  Tree: (
    <>
      <path d="M6 4v15m0-11h5m-5 6h5m-5 5h5" />
      <rect x="12" y="6" width="6" height="4" rx="1" />
      <rect x="12" y="12" width="6" height="4" rx="1" />
      <path d="M12 20h6" />
    </>
  ),
  Text: (
    <>
      <path d="M8 6l-5 6 5 6m8-12l5 6-5 6m-3-14l-2 16" />
    </>
  ),
  Column: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M10 4v16m4-11h3m-3 4h3" />
    </>
  ),
  Table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9h18M3 14h18M10 4v16M15 4v16" />
    </>
  ),
  'New tab': <path d="M12 5v14M5 12h14" />,
  'Open file': (
    <path d="M3 18V6a2 2 0 012-2h4l2 3h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
  ),
  Save: (
    <>
      <path d="M5 3h12l4 4v12a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z" />
      <path d="M7 3v6h10V3M7 21v-7h10v7" />
    </>
  ),
  Download: <path d="M12 3v12m-5-5l5 5 5-5M4 16v4h16v-4" />,
  Clear: <path d="M4 6h16M10 6V3h4v3m4 0-1 14H7L6 6m4 4v6m4-6v6" />,
  Copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 5V4H4v12h1" />
    </>
  ),
  Share: (
    <>
      <circle cx="5" cy="12" r="2" />
      <circle cx="18" cy="5" r="2" />
      <circle cx="18" cy="19" r="2" />
      <path d="m7 11 9-5m-9 7 9 5" />
    </>
  ),
  Diagram: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m4 17 6-7 4 4 3-3 4 5" />
      <circle cx="16" cy="8" r="1" />
    </>
  ),
  'Local mock': <path d="m13 2-8 12h6l-1 8 9-12h-6z" />,
  'More tools': (
    <>
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </>
  ),
  'Local files': (
    <>
      <path d="M3 9h18v11H3zM6 9V4h12v5m-9 5h6" />
    </>
  ),
  Query: (
    <>
      <path d="M4 5h16l-6 7v6l-4 2v-8z" />
    </>
  ),
  Settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3m0 12v3M3 12h3m12 0h3M6 6l2 2m8 8 2 2m0-12-2 2M8 16l-2 2" />
    </>
  ),
  Help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9a3 3 0 016 0c0 2-3 2-3 4m0 3v.5" />
    </>
  ),
}
export function Icon({
  name,
  ...props
}: SVGProps<SVGSVGElement> & { name: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name] ?? paths['More tools']}
    </svg>
  )
}
export function Mark({ size = 23 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="1"
        y="1"
        width="38"
        height="38"
        rx="10"
        fill="var(--mark,#165dcc)"
      />
      <path
        d="M15 10h-2.4c-1.3 0-2.1.9-2.1 2.2V17l-2.6 3 2.6 3v4.8c0 1.3.8 2.2 2.1 2.2H15m10-20h2.4c1.3 0 2.1.9 2.1 2.2V17l2.6 3-2.6 3v4.8c0 1.3-.8 2.2-2.1 2.2H25"
        stroke="#fff"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m22.5 15-5 10"
        stroke="#bad5ff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

// Original line art: a document, its source and its structure.
export function EmptyIllustration() {
  return (
    <svg
      className="empty-art"
      viewBox="0 0 244 130"
      fill="none"
      aria-hidden="true"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g stroke="var(--accent)" opacity=".28" strokeWidth="1.4">
        <path d="M26 90h6m-3-3v6m175-65h8m-4-4v8M55 22h6m-3-3v6" />
        <circle cx="213" cy="91" r="2" />
        <circle cx="33" cy="58" r="1.5" />
      </g>
      <g stroke="var(--accent)" strokeWidth="1.35" fill="var(--canvas)">
        <g transform="rotate(-11 84 74)">
          <rect
            x="51"
            y="39"
            width="63"
            height="71"
            rx="8"
            fill="var(--accent-pale)"
            strokeOpacity=".42"
          />
          <path
            d="M64 53h13m-13 9h25m-25 9h18m-18 9h28m-28 9h20"
            strokeWidth="3"
            opacity=".46"
          />
        </g>
        <g transform="rotate(11 164 74)">
          <rect
            x="130"
            y="39"
            width="63"
            height="71"
            rx="8"
            fill="var(--accent-pale)"
            strokeOpacity=".42"
          />
          <path
            d="M158 54v30h12m-12-15h12"
            strokeOpacity=".58"
            strokeWidth="2"
          />
          <rect
            x="153"
            y="50"
            width="11"
            height="8"
            rx="2"
            fill="var(--canvas)"
            strokeOpacity=".65"
          />
          <rect
            x="170"
            y="65"
            width="11"
            height="8"
            rx="2"
            fill="var(--canvas)"
            strokeOpacity=".65"
          />
          <rect
            x="170"
            y="80"
            width="11"
            height="8"
            rx="2"
            fill="var(--canvas)"
            strokeOpacity=".65"
          />
        </g>
        <path
          d="M86 27a9 9 0 0 1 9-9h43l21 21v61a9 9 0 0 1-9 9H95a9 9 0 0 1-9-9z"
          strokeWidth="1.8"
        />
        <path
          d="M138 18v14a7 7 0 0 0 7 7h14z"
          fill="var(--accent-pale)"
          strokeWidth="1.8"
        />
        <path
          d="M112 47h-3q-4 0-4 5v6q0 6-5 6 5 0 5 6v6q0 5 4 5h3m21-34h3q4 0 4 5v6q0 6 5 6-5 0-5 6v6q0 5-4 5h-3"
          strokeWidth="3.4"
        />
        <path d="m126 55-7 18" strokeWidth="3.4" opacity=".55" />
        <path d="M112 94h21" strokeWidth="2.5" opacity=".23" />
      </g>
    </svg>
  )
}
