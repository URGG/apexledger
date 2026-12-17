import { useEffect, useId, useRef, useState } from "react";
import type { SelectOption } from "../../types/planner";

interface CustomSelectProps<T extends string> {
  id?: string;
  options: SelectOption<T>[];
  value: T | string;
  fallbackLabel?: string;
  disabled?: boolean;
  pill?: boolean;
  menuRight?: boolean;
  onChange: (value: T) => void;
}

export function CustomSelect<T extends string>({
  id,
  options,
  value,
  fallbackLabel,
  disabled = false,
  pill = false,
  menuRight = false,
  onChange,
}: CustomSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const selectedIdx = options.findIndex((o) => o.value === value);
  const selectedOpt = selectedIdx >= 0 ? options[selectedIdx] : null;
  const displayLabel = selectedOpt
    ? selectedOpt.pillLabel || selectedOpt.label
    : fallbackLabel || options[0]?.label || "";

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onDocKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onDocKey);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onDocKey);
    };
  }, [open]);

  const commit = (opt: SelectOption<T> | undefined) => {
    if (!opt || disabled) return;
    setOpen(false);
    triggerRef.current?.focus();
    onChange(opt.value);
  };

  const handleToggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    setOpen((prev) => {
      const next = !prev;
      if (next) setActiveIdx(selectedIdx >= 0 ? selectedIdx : 0);
      return next;
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIdx(selectedIdx >= 0 ? selectedIdx : 0);
      } else {
        setActiveIdx((prev) => (prev + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      setActiveIdx(options.length - 1);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      commit(options[activeIdx]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  return (
    <div
      ref={rootRef}
      id={id}
      className={`custom-select ${pill ? "compact-select" : ""} ${open ? "is-open" : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        className={`select-trigger ${pill ? "select-pill" : ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
      >
        <span className="select-value">{displayLabel}</span>
        <svg className="select-chevron" width="14" height="14" viewBox="0 0 16 16" fill="none">
          <path d="M4 6l4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      <ul id={menuId} className={`select-menu ${menuRight ? "select-menu-right" : ""}`} role="listbox">
        {options.map((o, idx) => {
          const isSelected = o.value === value;
          const isActive = open && idx === activeIdx;
          return (
            <li
              key={o.value}
              role="option"
              aria-selected={isSelected}
              className={`select-option ${isSelected ? "is-selected" : ""} ${isActive ? "is-active-opt" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                commit(o);
              }}
            >
              <span className="opt-title">{o.label}</span>
              <span className="opt-desc">{o.desc}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
