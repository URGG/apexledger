import { useRef, useState, type PointerEvent } from "react";

export function usePointerScrub(
  totalW: number,
  padL: number,
  padR: number,
  onFraction: (frac: number) => void
) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const computeAndEmit = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg || totalW <= padL + padR) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((clientX - rect.left) / rect.width) * totalW;
    const frac = Math.min(1, Math.max(0, (relX - padL) / (totalW - padL - padR)));
    onFraction(frac);
  };

  return {
    svgRef,
    handlers: {
      onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
        if (e.pointerType !== "mouse") setDragging(true);
        computeAndEmit(e.clientX);
      },
      onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === "mouse" || dragging) computeAndEmit(e.clientX);
      },
      onPointerUp: () => {
        setDragging(false);
        onFraction(-1);
      },
      onPointerCancel: () => {
        setDragging(false);
        onFraction(-1);
      },
      onPointerLeave: (e: PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === "mouse") {
          setDragging(false);
          onFraction(-1);
        }
      },
    },
  };
}
