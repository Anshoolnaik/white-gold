import type { ApiError } from "@/lib/api-types";

export class RequestError extends Error {
  constructor(
    message: string,
    public fields?: Record<string, string>,
  ) {
    super(message);
  }
}

const TIMEOUT_MS = 15000;

/** fetch() with a timeout and plain-English error messages. */
export async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new RequestError("This is taking too long. Check your connection and try again.");
    }
    throw new RequestError("Can't reach the planner. Check your internet connection and try again.");
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // Non-JSON response (e.g. a proxy error page); handled below.
  }

  if (!res.ok) {
    const apiError = body as ApiError | null;
    throw new RequestError(
      apiError?.error ?? "Something went wrong. Please try again.",
      apiError?.fields,
    );
  }
  return body as T;
}
