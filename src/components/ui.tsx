import type { ReactNode } from "react";
import type { Rating } from "@/lib/scoring";

export const RATING_TEXT: Record<Rating, string> = { good: "Good", ok: "OK", poor: "Poor" };

/** Soft fill + strong text: used on the daylight bars and badges. */
export const RATING_SOFT: Record<Rating, string> = {
  good: "bg-good-soft text-good",
  ok: "bg-ok-soft text-ok",
  poor: "bg-poor-soft text-poor",
};

export const RATING_DOT: Record<Rating, string> = {
  good: "bg-good",
  ok: "bg-ok",
  poor: "bg-poor",
};

export function RatingTag({ rating, score }: { rating: Rating; score?: number }) {
  return (
    <span
      className={`inline-flex shrink-0 items-baseline gap-1.5 rounded-[3px] px-2 py-0.5 text-[13px] font-semibold tracking-wide uppercase ${RATING_SOFT[rating]}`}
    >
      {RATING_TEXT[rating]}
      {score != null && <span className="font-medium normal-case opacity-75">{score}/100</span>}
    </span>
  );
}

export function Section({
  id,
  title,
  aside,
  children,
}: {
  id?: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <div className="mb-3 flex items-end justify-between gap-3 border-b-2 border-ink pb-1.5">
        <h2 className="sign-type text-[1.6rem]">{title}</h2>
        {aside && <div className="pb-0.5 text-sm text-ink-soft">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Notice({
  tone,
  title,
  children,
  action,
}: {
  tone: "error" | "warning" | "info" | "success";
  title?: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  const bar = { error: "border-poor", warning: "border-ok", info: "border-ink-soft", success: "border-good" }[tone];
  const head = { error: "text-poor", warning: "text-ok", info: "text-ink", success: "text-good" }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-3 border-l-4 bg-card px-4 py-3 ${bar}`}
    >
      <div className="text-[15px] leading-snug text-ink-soft">
        {title && <p className={`font-semibold ${head}`}>{title}</p>}
        {children}
      </div>
      {action}
    </div>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "quiet" }) {
  const base =
    "inline-flex min-h-12 items-center justify-center gap-2 rounded-[4px] px-5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55";
  const styles =
    variant === "primary"
      ? "bg-ink text-white hover:bg-dusk active:bg-dusk"
      : "border-2 border-ink bg-transparent text-ink hover:bg-ink hover:text-white";
  return (
    <button className={`${base} ${styles} ${className}`} {...props}>
      {children}
    </button>
  );
}
