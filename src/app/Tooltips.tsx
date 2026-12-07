/**
 * Quick, readable tips for the tool bars (the browser's own title tips are slow and plain). Any element with
 * `data-tip` (and optionally `data-tip-title`, `data-tip-key`, `data-tip-off` — why it's greyed out — and
 * `data-tip-side="right"`) gets one, shown just after the pointer rests on it, below it (or to its right), always
 * inside the window.
 */
import { useEffect, useRef, useState } from "react";

interface Shown {
  title: string;
  key: string;
  text: string;
  off: string;
  right: boolean;
  at: DOMRect;
}

const WAIT_MS = 350;

export function Tooltips() {
  const [shown, setShown] = useState<Shown | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    let timer = 0;
    let over: Element | null = null;
    const hide = () => {
      window.clearTimeout(timer);
      over = null;
      setShown(null);
      setPlace(null);
    };
    // Pointer moves are watched on the whole window, as greyed-out (disabled) buttons send no events of their own.
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-tip]") ?? null;
      if (el === over) return;
      hide();
      over = el;
      if (!el) return;
      timer = window.setTimeout(() => {
        const d = (el as HTMLElement).dataset;
        setShown({ title: d.tipTitle ?? "", key: d.tipKey ?? "", text: d.tip ?? "", off: d.tipOff ?? "", right: d.tipSide === "right", at: el.getBoundingClientRect() });
      }, WAIT_MS);
    };
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("keydown", hide, true);
    window.addEventListener("blur", hide);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("keydown", hide, true);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", hide, true);
    };
  }, []);

  // Placed once it's drawn and its size is known: below the element (beside it for the tall bar down the left).
  useEffect(() => {
    if (!shown || !box.current) return;
    const r = shown.at;
    const t = box.current.getBoundingClientRect();
    const pad = 8;
    const tall = shown.right;
    let left = tall ? r.right + pad : r.left + r.width / 2 - t.width / 2;
    let top = tall ? r.top + r.height / 2 - t.height / 2 : r.bottom + pad;
    if (!tall && top + t.height > window.innerHeight - pad) top = r.top - t.height - pad;
    left = Math.max(pad, Math.min(window.innerWidth - t.width - pad, left));
    top = Math.max(pad, Math.min(window.innerHeight - t.height - pad, top));
    setPlace({ left, top });
  }, [shown]);

  if (!shown) return null;
  return (
    <div ref={box} className="tool-tip" role="tooltip" style={place ? { left: place.left, top: place.top } : { left: -9999, top: 0 }}>
      {shown.title && (
        <div className="tool-tip-title">
          {shown.title}
          {shown.key && <kbd>{shown.key}</kbd>}
        </div>
      )}
      {shown.text && <div>{shown.text}</div>}
      {shown.off && <div className="tool-tip-off">{shown.off}</div>}
    </div>
  );
}
