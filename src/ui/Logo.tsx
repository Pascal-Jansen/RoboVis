/** The RoboVis logo. */
export function Logo() {
  return (
    <div className="logo" aria-label="RoboVis">
      <svg className="logo__mark" viewBox="0 0 28 28" width="22" height="22"
           fill="none" stroke="currentColor" strokeWidth="1.6"
           strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <g className="logo__frame">
          <path d="M2.6 8.6V4.4a1.8 1.8 0 0 1 1.8-1.8h4.2" />
          <path d="M25.4 8.6V4.4a1.8 1.8 0 0 0-1.8-1.8h-4.2" />
          <path d="M2.6 19.4v4.2a1.8 1.8 0 0 0 1.8 1.8h4.2" />
          <path d="M25.4 19.4v4.2a1.8 1.8 0 0 1-1.8 1.8h-4.2" />
        </g>

        <rect x="6.6" y="8.4" width="14.8" height="12" rx="3.4" />
        <path d="M14 8.4V5.4" />
        <circle cx="14" cy="4.1" r="1.4" fill="currentColor" stroke="none" />

        <g className="logo__eye">
          <circle cx="14" cy="14" r="3.4" />
          <circle cx="14" cy="14" r="1.15" fill="currentColor" stroke="none" />
        </g>
        <g className="logo__iris">
          <circle cx="14" cy="14" r="3.4" />
          <path d="M14 10.6 11.9 14M14 10.6l2.1 3.4M11.9 14l1.05 3.24M16.1 14l-1.05 3.24" />
        </g>
      </svg>

      <span className="logo__word">
        Robo<span className="logo__word-b">Vis</span>
      </span>
    </div>
  );
}
