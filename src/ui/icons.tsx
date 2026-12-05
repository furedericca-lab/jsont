import type { SVGProps } from 'react'
const paths: Record<string, React.ReactNode> = {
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
