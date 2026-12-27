export type IconName =
  | "home"
  | "dashboard"
  | "user"
  | "jobs"
  | "logout"
  | "login"
  | "search"
  | "settings"
  | "arrow"
  | "plus"
  | "minus"
  | "check"
  | "close";
const paths: Record<IconName, string> = {
  home: "m3 10 9-7 9 7v11h-7v-7h-4v7H3Z",
  dashboard: "M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z",
  user: "M20 21a8 8 0 0 0-16 0M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  jobs: "M3 7h18v14H3ZM8 7V3h8v4",
  logout: "M9 3H3v18h6m6-14 5 5-5 5m-8-5h13",
  login: "M14 3h7v18h-7M3 12h12m-5-5 5 5-5 5",
  search: "m21 21-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
  settings: "M4 7h16M4 17h16M8 3v8m8 2v8",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  plus: "M12 4v16M4 12h16",
  minus: "M4 12h16",
  check: "m5 12 4 4L19 6",
  close: "m6 6 12 12M6 18 18 6",
};
export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function SearchIcon() {
  return <Icon name="search" />;
}
