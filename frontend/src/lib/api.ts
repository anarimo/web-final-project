const API_V1_PREFIX = "/api/v1";

function normalizeOrigin(raw: string) {
  return raw.replace(/\/$/, "");
}

/** HTTP origin (no path): REST under `${origin}/api/v1`, static under `${origin}/static/...` */
export const apiOrigin = normalizeOrigin(
  process.env.NEXT_PUBLIC_API_ORIGIN ??
    (process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1\/?$/, "") || "http://localhost:8000")
);

export function getToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem("token") ?? "";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers = new Headers(init?.headers);
  if (!(init?.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const pathPart = path.startsWith("/") ? path : `/${path}`;
  const res = await fetch(`${apiOrigin}${API_V1_PREFIX}${pathPart}`, { ...init, headers });
  if (!res.ok) {
    const payload = await res.text();
    throw new Error(payload || "Request failed");
  }
  return (await res.json()) as T;
}

export function toAssetUrl(path?: string | null) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  return `${apiOrigin}${path}`;
}
