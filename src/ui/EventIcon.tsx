/** Icons for the event categories. */
type Props = { category: string; subtype?: string | null; size?: number; title?: string };

const S = 24;
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 1.9,
                 strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function EventIcon({ category, subtype, size = 22, title }: Props) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${S} ${S}`} role="img"
         aria-label={title ?? category} focusable="false">
      {title && <title>{title}</title>}
      {glyph(category, subtype ?? null)}
    </svg>
  );
}

function glyph(category: string, subtype: string | null) {
  switch (category) {
    case "gaze": {
      const away = subtype === "away";
      return (
        <g {...stroke}>
          <path d="M1.6 12S5.4 5.6 12 5.6 22.4 12 22.4 12 18.6 18.4 12 18.4 1.6 12 1.6 12Z" />
          <circle cx={away ? 9.4 : 12} cy="12" r="3.4" />
          <circle cx={away ? 8.4 : 12} cy="12" r="1.15" fill="currentColor" stroke="none" />
          {away && <path d="M17.2 8.6 20.6 5.4M18.8 12h4M17.2 15.4l3.4 3.2" opacity="0.55" />}
        </g>
      );
    }

    case "proxemics": {
      const order = ["intimate", "personal", "social", "public"];
      const idx = Math.max(0, order.indexOf(subtype ?? "public"));
      return (
        <g {...stroke}>
          {[3.4, 6.0, 8.6, 11.0].map((r, i) => (
            <circle key={r} cx="12" cy="12" r={r}
                    opacity={i <= idx ? 1 : 0.3}
                    fill={i === idx ? "currentColor" : "none"}
                    fillOpacity={i === idx ? 0.22 : 0} />
          ))}
        </g>
      );
    }

    case "passing": {
      const right = subtype === "right";
      return (
        <g {...stroke} transform={right ? "translate(24 0) scale(-1 1)" : undefined}>
          <circle cx="15.4" cy="12" r="2.6" fill="currentColor" stroke="none" />
          <path d="M14.2 21.4C7.2 19.6 4.6 16.4 4.6 12S7.2 4.4 14.2 2.6" />
          <path d="M11.4 3.5 14.6 2.5 15.4 5.7" />
        </g>
      );
    }

    case "collision": {
      const turn = { front: 0, right: 90, behind: 180, left: 270 }[subtype ?? "front"] ?? 0;
      return (
        <g {...stroke}>
          <g transform={`rotate(${turn} 12 12)`}>
            <circle cx="12" cy="16.6" r="2.9" fill="currentColor" stroke="none" />
            <path d="M12 3.2v6.4" />
            <path d="M9.5 7.1 12 9.8l2.5-2.7" />
            <path d="M8.6 12.6 7.1 11.1M15.4 12.6l1.5-1.5" opacity="0.85" />
          </g>
        </g>
      );
    }

    case "manual":
    case "__custom":
      return (
        <g {...stroke}>
          <path d="M4.2 19.8h3.4L19 8.4a2.4 2.4 0 0 0-3.4-3.4L4.2 16.4Z" />
          <path d="M14.6 6 18 9.4" />
          <path d="M4.2 19.8 5.5 15.3" opacity="0.6" />
        </g>
      );

    default:
      return (
        <g {...stroke}>
          <path d="M4.2 19.8h3.4L19 8.4a2.4 2.4 0 0 0-3.4-3.4L4.2 16.4Z" />
          <path d="M14.6 6 18 9.4" />
          <path d="M4.2 19.8 5.5 15.3" opacity="0.6" />
        </g>
      );
  }
}
