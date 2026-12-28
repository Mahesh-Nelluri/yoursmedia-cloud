export const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message, status = 0, code = "error", details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/** Small fetch wrapper: JSON by default, cookies always included, clear errors. */
export async function api(path, { method = "GET", body, signal, headers = {} } = {}) {
  const options = {
    method,
    credentials: "include",
    headers: { Accept: "application/json", ...headers },
    signal,
  };

  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, options);
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0, "network_error");
  }

  const contentType = response.headers.get("content-type") || "";
  let data = null;
  if (contentType.includes("application/json")) {
    data = await response.json().catch(() => null);
  }

  if (!response.ok) {
    const payload = (data && data.error) || {};
    const error = new ApiError(
      payload.message || `Request failed (${response.status})`,
      response.status,
      payload.code || "error",
      payload.details || null
    );
    if (response.status === 401 && !path.startsWith("/api/auth/login")) {
      window.dispatchEvent(new CustomEvent("ym:unauthorized"));
    }
    throw error;
  }

  return data;
}

/** Build a query string, skipping empty values. */
export function qs(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  });
  return search.toString();
}
