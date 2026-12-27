import { bootstrap } from "./bootstrap";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}
export function csrfToken() {
  const cookie = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1];
  return cookie ? decodeURIComponent(cookie) : bootstrap.csrfToken;
}
export async function api<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  headers.set("X-Requested-With", "XMLHttpRequest");
  if (options.method && !["GET", "HEAD"].includes(options.method)) {
    headers.set("X-CSRFToken", csrfToken());
    if (!(options.body instanceof FormData))
      headers.set("Content-Type", "application/json");
  }
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
    headers,
  });
  const json = response.headers
    .get("Content-Type")
    ?.includes("application/json");
  const data = json ? await response.json() : {};
  if (!response.ok || !json) {
    const message =
      response.status === 401
        ? "Your session expired. Please sign in again."
        : data.code === "pin_required"
          ? "Your access expired. Please verify the site PIN."
          : response.status >= 500
            ? "The service is unavailable. Please try again or contact support@proflab.us."
            : typeof data.error === "string"
              ? data.error
              : "The request could not be completed. Please refresh and try again.";
    throw new ApiError(message, response.status, data);
  }
  return data as T;
}
export function post<T>(url: string, body: unknown) {
  return api<T>(url, { method: "POST", body: JSON.stringify(body) });
}
export function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}
