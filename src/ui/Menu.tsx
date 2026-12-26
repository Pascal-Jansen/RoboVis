/** Menu bar. */
import {
  createContext, useCallback, useContext, useEffect, useRef, useState,
  type ReactNode,
} from "react";

const Bar = createContext<{
  open: string | null;
  setOpen: (v: string | null) => void;
}>({ open: null, setOpen: () => {} });

export function MenuBar({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const t = setTimeout(() => document.addEventListener("mousedown", away));
    document.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="menubar" role="menubar" ref={box}>
      <Bar.Provider value={{ open, setOpen }}>{children}</Bar.Provider>
    </div>
  );
}

export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const { open, setOpen } = useContext(Bar);
  const isOpen = open === label;
  return (
    <div className="menubar__slot">
      <button
        className="menubar__title" role="menuitem"
        aria-haspopup="menu" aria-expanded={isOpen}
        onClick={() => setOpen(isOpen ? null : label)}
        onMouseEnter={() => { if (open && !isOpen) setOpen(label); }}
      >
        {label}
      </button>
      {isOpen && <div className="menu__list" role="menu">{children}</div>}
    </div>
  );
}

export function MenuItem({
  children, onSelect, checked, disabled, hint, keepOpen, title,
}: {
  children: ReactNode;
  onSelect: () => void;
  checked?: boolean;
  disabled?: boolean;
  hint?: string;
  title?: string;
  keepOpen?: boolean;
}) {
  const { setOpen } = useContext(Bar);
  const choose = useCallback(() => {
    onSelect();
    if (!keepOpen) setOpen(null);
  }, [onSelect, keepOpen, setOpen]);
  return (
    <button
      className="menu__item" disabled={disabled} title={title}
      role={checked === undefined ? "menuitem" : "menuitemcheckbox"}
      aria-checked={checked}
      onClick={choose}
    >
      <span className="menu__tick">{checked ? "✓" : ""}</span>
      <span className="menu__text">{children}</span>
      {hint && <span className="menu__hint">{hint}</span>}
    </button>
  );
}

export const MenuSeparator = () => <div className="menu__rule" />;

export const MenuSection = ({ children }: { children: ReactNode }) => (
  <div className="menu__section">{children}</div>
);

export const MenuBarSeparator = () => <div className="menubar__rule" aria-hidden />;
