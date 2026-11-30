// Simple line icons for WMO weather codes (instead of emoji).

type Kind = "clear" | "partly" | "cloudy" | "fog" | "rain" | "freezing" | "snow" | "storm";

function kindFor(code: number | null): Kind {
  if (code == null) return "cloudy";
  if (code <= 1) return "clear";
  if (code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ([56, 57, 66, 67].includes(code)) return "freezing";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "rain";
}

const cloud = "M7 17h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 10.2 3.5 3.5 0 0 0 7 17Z";

export function WeatherIcon({ code, className = "h-5 w-5" }: { code: number | null; className?: string }) {
  const kind = kindFor(code);
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      {kind === "clear" && (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
        </>
      )}
      {kind === "partly" && (
        <>
          <path d="M8 4.5v1.2M3.8 8.8H5M4.9 5.7l.9.9M11.1 5.7l-.9.9" />
          <path d="M5.6 11.2A3 3 0 0 1 10.7 8" />
          <path d={cloud} transform="translate(1.5 2)" />
        </>
      )}
      {kind === "cloudy" && <path d={cloud} />}
      {kind === "fog" && (
        <>
          <path d={cloud} transform="translate(0 -3)" />
          <path d="M5 18h14M7 21h10" />
        </>
      )}
      {(kind === "rain" || kind === "freezing" || kind === "storm") && (
        <path d={cloud} transform="translate(0 -3)" />
      )}
      {kind === "rain" && <path d="m8 17-1 3M12 17l-1 3M16 17l-1 3" />}
      {kind === "freezing" && <path d="m8 17-1 3M15 18.5h3M16.5 17v3" />}
      {kind === "storm" && <path d="m12.5 15-2 3.5h3l-2 3.5" />}
      {kind === "snow" && (
        <>
          <path d={cloud} transform="translate(0 -3)" />
          <path d="M8 18.5h.01M12 20h.01M16 18.5h.01M10 21.5h.01M14 21.5h.01" strokeWidth={2.4} />
        </>
      )}
    </svg>
  );
}
