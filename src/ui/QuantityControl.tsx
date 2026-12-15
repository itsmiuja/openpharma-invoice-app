import { useEffect, useRef } from "react";
import { cn } from "../utils/cn";

/** Compact accessible received-quantity rotary control. */
export function QuantityControl({ value, onChange, label }: { value: number; onChange: (value: number) => void; label: string }) {
  const touchY = useRef<number | null>(null);
  const touchDistance = useRef(0);
  const controlRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    const node = controlRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY) latest.current.onChange(Math.max(0, latest.current.value + (event.deltaY < 0 ? 1 : -1)));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);
  return <div ref={controlRef} className="flex w-12 flex-none flex-col items-center justify-center gap-0.5 border-e border-slate-200 bg-slate-50 py-1 dark:border-slate-700 dark:bg-slate-800">
    <button type="button" aria-label={`${label}: افزایش`} onClick={() => onChange(value + 1)} className="flex h-9 w-10 touch-manipulation items-center justify-center rounded-md text-lg text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-700">↑</button>
    <div role="spinbutton" aria-label={label} aria-valuemin={0} aria-valuenow={value} tabIndex={0}
      onTouchStart={(event) => { touchY.current = event.touches[0]?.clientY ?? null; touchDistance.current = 0; }}
      onTouchMove={(event) => {
        if (touchY.current === null) return;
        const y = event.touches[0]?.clientY;
        if (y === undefined) return;
        touchDistance.current += touchY.current - y;
        touchY.current = y;
        const steps = Math.trunc(touchDistance.current / 24);
        if (steps) { onChange(Math.max(0, value + steps)); touchDistance.current -= steps * 24; }
        event.preventDefault();
      }}
      onTouchEnd={() => { touchY.current = null; touchDistance.current = 0; }}
      className={cn("flex h-8 w-11 select-none items-center justify-center rounded-md text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100", "touch-none transition-transform duration-100 active:scale-95")}>{value}</div>
    <button type="button" aria-label={`${label}: کاهش`} disabled={value <= 0} onClick={() => onChange(Math.max(0, value - 1))} className="flex h-9 w-10 touch-manipulation items-center justify-center rounded-md text-lg text-slate-600 enabled:active:bg-slate-200 disabled:text-slate-300 dark:text-slate-300 dark:enabled:active:bg-slate-700">↓</button>
  </div>;
}
