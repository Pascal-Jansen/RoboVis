/** Icons for people, the robot, and cameras. */
type Kind = "camera" | "person" | "robot";

const S = 24;

const CAMERA = (
  <path d="M3 7.2h9.6c1.2 0 2.2 1 2.2 2.2v1l5.1-2.9a1 1 0 0 1 1.5.9v7.2a1 1 0 0 1-1.5.9l-5.1-2.9v1c0 1.2-1 2.2-2.2 2.2H3c-1.2 0-2.2-1-2.2-2.2V9.4C.8 8.2 1.8 7.2 3 7.2Z" />
);

const PERSON = (
  <>
    <circle cx="12" cy="6.6" r="3.5" />
    <path d="M12 11.4c-4 0-6.9 2.6-6.9 6.1v2.1c0 .6.5 1 1.1 1h11.6c.6 0 1.1-.4 1.1-1v-2.1c0-3.5-2.9-6.1-6.9-6.1Z" />
  </>
);

const ROBOT = (
  <>
    <path d="M4.4 8.2h15.2c.9 0 1.6.7 1.6 1.6v5.6c0 .9-.7 1.6-1.6 1.6H4.4c-.9 0-1.6-.7-1.6-1.6v-5.6c0-.9.7-1.6 1.6-1.6Z" />
    <circle cx="7.4" cy="18.6" r="2.2" />
    <circle cx="16.6" cy="18.6" r="2.2" />
    <path d="M11.2 4.2h1.6v4h-1.6z" />
    <circle cx="12" cy="3.4" r="1.5" />
  </>
);

export function EntityIcon({
  kind, colour, size = 15, title,
}: { kind: Kind; colour?: string; size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${S} ${S}`} role="img"
         aria-label={title ?? kind} focusable="false"
         style={{ color: colour, flex: "none" }}>
      {title && <title>{title}</title>}
      <g fill="currentColor">
        {kind === "camera" ? CAMERA : kind === "person" ? PERSON : ROBOT}
      </g>
    </svg>
  );
}
