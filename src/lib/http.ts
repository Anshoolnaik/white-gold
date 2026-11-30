/** Typed JSON response helper (Response.json itself is not generic). */
export function json<T>(body: T, init?: ResponseInit): Response {
  return Response.json(body, init);
}
