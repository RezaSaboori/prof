export interface Session {
  authenticated: boolean;
  user: { id: number; email: string; displayName: string } | null;
  urls: { login: string; google: string; logout: string; pin: string };
}
export interface Bootstrap extends Session {
  csrfToken: string;
  page: string;
  pin: { error: string | null; next: string };
  messages: { tone: string; message: string }[];
  showcase: boolean;
}
const element = document.getElementById("prof-bootstrap");
if (!element)
  throw new Error(
    "Open Prof through the Django server, not the Vite index page.",
  );
export const bootstrap: Bootstrap = JSON.parse(element.textContent || "{}");
