import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

interface TooltipState {
  anchor: HTMLElement | null;
  text: string;
  visible: boolean;
}

interface TooltipContextValue {
  show: (el: HTMLElement, text: string) => void;
  hide: () => void;
  toggle: (el: HTMLElement, text: string) => void;
}

const TooltipContext = createContext<TooltipContextValue | null>(null);

export function TooltipProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TooltipState>({ anchor: null, text: "", visible: false });
  const [pos, setPos] = useState({ left: 12, top: 8 });
  const tipRef = useRef<HTMLDivElement>(null);

  const show = useCallback((anchor: HTMLElement, text: string) => {
    setState({ anchor, text, visible: true });
  }, []);

  const hide = useCallback(() => {
    setState((prev) => (prev.visible ? { anchor: null, text: "", visible: false } : prev));
  }, []);

  const toggle = useCallback((anchor: HTMLElement, text: string) => {
    setState((prev) =>
      prev.visible && prev.anchor === anchor ? { anchor: null, text: "", visible: false } : { anchor, text, visible: true }
    );
  }, []);

  useEffect(() => {
    if (!state.visible) return;
    const onDocClick = () => hide();
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, [state.visible, hide]);

  useLayoutEffect(() => {
    if (!state.visible || !state.anchor || !tipRef.current) return;
    const rect = state.anchor.getBoundingClientRect();
    const tipRect = tipRef.current.getBoundingClientRect();
    const left = Math.min(window.innerWidth - tipRect.width - 12, Math.max(12, rect.left - tipRect.width / 2 + rect.width / 2));
    const top = rect.bottom + 8 + tipRect.height > window.innerHeight ? rect.top - tipRect.height - 8 : rect.bottom + 8;
    setPos({ left, top: Math.max(8, top) });
  }, [state.visible, state.anchor, state.text]);

  return (
    <TooltipContext.Provider value={{ show, hide, toggle }}>
      {children}
      <div
        ref={tipRef}
        className={`floating-tooltip ${state.visible ? "is-visible" : ""}`}
        role="tooltip"
        style={{ left: `${pos.left}px`, top: `${pos.top}px` }}
      >
        {state.text}
      </div>
    </TooltipContext.Provider>
  );
}

export function TipButton({ tip, ariaLabel }: { tip: string; ariaLabel: string }) {
  const ctx = useContext(TooltipContext);
  return (
    <button
      type="button"
      className="tip-btn"
      aria-label={ariaLabel}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") ctx?.show(e.currentTarget, tip);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") ctx?.hide();
      }}
      onFocus={(e) => ctx?.show(e.currentTarget, tip)}
      onBlur={() => ctx?.hide()}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        ctx?.toggle(e.currentTarget, tip);
      }}
    >
      ?
    </button>
  );
}
