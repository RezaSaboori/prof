import type { ReactNode } from "react";

const icons = {
  edit: (
    <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
  ),
  save: (
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8" />
  ),
  close: <path d="m18 6-12 12M6 6l12 12" />,
  copy: (
    <>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </>
  ),
  undo: <path d="m9 7-5 5 5 5m-5-5h10c3.3137 0 6 2.6863 6 6" />,
  redo: <path d="m15 7 5 5-5 5m5-5H10c-3.3137 0-6 2.6863-6 6" />,
  info: (
    <g
      transform="translate(.132 .132) scale(.26344)"
      fill="currentColor"
      stroke="none"
    >
      <path d="M49.083 71.489l5.776-21.96 4.186-15.247c3.497-16.18-32.704-2.439-38.002 1.695l.425 4.853c4.824-3.395 23.091-7.744 19.449 4.275l-1.634 6.135-8.329 31.071c-3.497 16.18 32.704 2.439 38.002-1.695l-.425-4.853C63.708 79.159 45.441 83.508 49.083 71.489z" />
      <circle cx="53.871" cy="11.201" r="11.201" />
    </g>
  ),
  source: (
    <path
      fill="currentColor"
      stroke="none"
      d="M14 9V5L21 12L14 19V14.9C9 14.9 5.5 16.5 3 20C4 15 7 10 14 9Z"
    />
  ),
  location: (
    <>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  salary: (
    <>
      <path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
    </>
  ),
  people: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 2v-4a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      <circle cx="9" cy="7" r="4" />
    </>
  ),
  unlock: (
    <>
      <rect x="3" y="11" width="18" height="11" rx="2" />
      <path d="M7 11V7a5 5 0 0 1 9.9-1" />
    </>
  ),
  resume: (
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6" />
  ),
  letter: (
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm0 0v6h6M8 13h8m-8 4h8m-8-8h2" />
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
} satisfies Record<string, ReactNode>;

export function JobIcon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      className="job-icon"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={
        ["edit", "save", "close", "copy", "undo", "redo"].includes(name)
          ? 2
          : 1.75
      }
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}
