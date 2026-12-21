import { useEffect, useRef, useState } from "react";

export function useElementSize<T extends Element>(defaultW: number, defaultH: number) {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: defaultW, height: defaultH });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const w = el.clientWidth >= 140 ? Math.round(el.clientWidth) : defaultW;
      const h = el.clientHeight >= 100 ? Math.round(el.clientHeight) : defaultH;
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    update();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(update);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [defaultW, defaultH]);

  return { ref, width: size.width, height: size.height };
}

export interface ChartPalette {
  grid: string;
  muted: string;
  pos: string;
  brand: string;
  warn: string;
  neg: string;
  band: string;
  surface: string;
  track: string;
  
}

export function useThemePalette(theme: string): ChartPalette {
  const [palette, setPalette] = useState<ChartPalette>({
    grid: "rgba(15,23,42,0.08)",
    muted: "#526074",
    pos: "#008a44",
    brand: "#4f46e5",
    warn: "#b45309",
    neg: "#dc2626",
    band: "rgba(79,70,229,0.14)",
    surface: "#ffffff",
    track: "rgba(15,23,42,0.08)",
  });

  useEffect(() => {
    const cs = getComputedStyle(document.documentElement);
    const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
    setPalette({
      grid: v("--grid-line", "rgba(15,23,42,0.08)"),
      muted: v("--muted", "#526074"),
      pos: v("--pos", "#008a44"),
      brand: v("--brand", "#4f46e5"),
      warn: v("--warn", "#b45309"),
      neg: v("--neg", "#dc2626"),
      band: v("--chart-band", "rgba(79,70,229,0.14)"),
      surface: v("--surface", "#ffffff"),
      track: v("--hairline", "rgba(15,23,42,0.08)"),
    });
  }, [theme]);

  return palette;
}
