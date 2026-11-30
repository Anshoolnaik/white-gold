// GET  /api/showings  -> upcoming saved showings with the current forecast
// POST /api/showings  -> save a showing (with a snapshot of today's forecast)
import { json } from "@/lib/http";
import { connection } from "next/server";
import { ShowingError, createShowing, listUpcomingShowings, showingInput } from "@/lib/showings";
import { torontoToday } from "@/lib/time";
import type { ApiError, ShowingsResponse } from "@/lib/api-types";

export async function GET() {
  await connection(); // always run at request time, never prerender at build
  try {
    const showings = await listUpcomingShowings();
    return json<ShowingsResponse>({ today: torontoToday(), showings });
  } catch (err) {
    console.error("GET /api/showings failed:", err);
    return json<ApiError>(
      { error: "We couldn't load saved showings right now. Please try again." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json<ApiError>({ error: "Invalid request." }, { status: 400 });
  }

  const parsed = showingInput.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return json<ApiError>(
      { error: "Please check the highlighted fields.", fields },
      { status: 400 },
    );
  }

  try {
    const saved = await createShowing(parsed.data);
    return json(saved, { status: 201 });
  } catch (err) {
    if (err instanceof ShowingError) {
      return json<ApiError>(
        { error: err.message, fields: err.field ? { [err.field]: err.message } : undefined },
        { status: err.status },
      );
    }
    console.error("POST /api/showings failed:", err);
    return json<ApiError>(
      { error: "We couldn't save this showing. Please try again." },
      { status: 500 },
    );
  }
}
