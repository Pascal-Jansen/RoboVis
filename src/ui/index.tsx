/** Basic controls. */
import {
  forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState,
  type ButtonHTMLAttributes, type ReactNode,
} from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "plain" | "destructive";
  size?: "regular" | "large";
  icon?: boolean;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "default", size = "regular", icon, className = "", ...rest }, ref) => (
    <button
      ref={ref}
      className={[
        "btn",
        variant !== "default" ? `btn--${variant}` : "",
        size === "large" ? "btn--lg" : "",
        icon ? "btn--icon" : "",
        className,
      ].filter(Boolean).join(" ")}
      {...rest}
    />
  ),
);
Button.displayName = "Button";

export type SegmentedOption<T extends string> =
  { value: T; label: ReactNode; title?: string;
    disabled?: boolean };

export function Segmented<T extends string>({
  options, value, onChange, ariaLabel,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ x: 0, w: 0 });

  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLElement>(`[data-v="${value}"]`);
    if (!el || !wrap.current) return;
    const p = wrap.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setThumb({ x: r.left - p.left, w: r.width });
  }, [value, options]);

  const move = (dir: 1 | -1) => {
    const i = options.findIndex((o) => o.value === value);
    for (let k = 1; k <= options.length; k++) {
      const next = options[(((i + dir * k) % options.length) + options.length) % options.length];
      if (next && !next.disabled && next.value !== value) { onChange(next.value); return; }
    }
  };

  return (
    <div
      ref={wrap}
      className="segmented"
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") { e.preventDefault(); move(1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); move(-1); }
      }}
    >
      <span className="segmented__thumb" style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }} />
      {options.map((o) => (
        <button
          key={o.value}
          data-v={o.value}
          role="tab"
          title={o.title}
          aria-selected={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          className="segmented__item"
          disabled={o.disabled}
          onClick={() => { if (!o.disabled) onChange(o.value); }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  checked, onChange, disabled, ariaLabel,
}: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; ariaLabel?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      className="switch"
      onClick={() => onChange(!checked)}
    >
      <span className="switch__knob" />
    </button>
  );
}

export const Group = ({ children, plain }: { children: ReactNode; plain?: boolean }) => (
  <div className={`group${plain ? " group--plain" : ""}`}>{children}</div>
);

export const Row = ({ label, value, children }: { label: ReactNode; value?: ReactNode; children?: ReactNode }) => (
  <div className="group__row">
    <span className="group__label">{label}</span>
    {value !== undefined && <span className="group__value">{value}</span>}
    {children}
  </div>
);

export const SectionTitle = ({ children }: { children: ReactNode }) => (
  <div className="section-title">{children}</div>
);

export const Badge = ({ children }: { children: ReactNode }) => <span className="badge">{children}</span>;

export function useHotkey(key: string, fn: () => void, deps: unknown[] = []) {
  const cb = useCallback(fn, deps);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key.toLowerCase() === key.toLowerCase() && !e.metaKey && !e.ctrlKey) { e.preventDefault(); cb(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [key, cb]);
}
