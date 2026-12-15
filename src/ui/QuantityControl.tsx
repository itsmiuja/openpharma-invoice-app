import { useEffect, useRef, useState } from "react";
import { consumeRotaryDistance, quantityAfterRotary } from "./quantityRotary";

interface Props { value: number; onChange: (value: number) => void; label: string }
type Roll = { from: number; to: number; direction: "up" | "down"; phase: "start" | "moving" | "settled" };

/** Compact, touch-friendly rotary received-quantity control. */
export function QuantityControl({ value, onChange, label }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ value, onChange });
  const drag = useRef<{ pointerId: number; lastY: number; baseValue: number; appliedSteps: number; remainder: number } | null>(null);
  const previousValue = useRef(value);
  const animationFrame = useRef<number | null>(null);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [roll, setRoll] = useState<Roll>({ from: value, to: value, direction: "up", phase: "settled" });
  latest.current = { value, onChange };

  useEffect(() => {
    if (value === previousValue.current) return;
    const from = previousValue.current;
    const direction = value > from ? "up" : "down";
    previousValue.current = value;
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
    setRoll({ from, to: value, direction, phase: "start" });
    animationFrame.current = requestAnimationFrame(() => {
      setRoll((current) => ({ ...current, phase: "moving" }));
      settleTimer.current = setTimeout(() => setRoll((current) => ({ ...current, phase: "settled" })), 145);
    });
  }, [value]);

  useEffect(() => () => {
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current);
    if (settleTimer.current !== null) clearTimeout(settleTimer.current);
  }, []);

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.deltaY) latest.current.onChange(quantityAfterRotary(latest.current.value, event.deltaY > 0 ? 1 : -1));
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest("button") || !event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    drag.current = { pointerId: event.pointerId, lastY: event.clientY, baseValue: latest.current.value, appliedSteps: 0, remainder: 0 };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const consumed = consumeRotaryDistance(event.clientY - current.lastY, current.remainder);
    current.lastY = event.clientY;
    current.remainder = consumed.remainder;
    current.appliedSteps += consumed.steps;
    if (consumed.steps) latest.current.onChange(quantityAfterRotary(current.baseValue, current.appliedSteps));
  };
  const stopPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  };

  const transition = roll.phase === "moving" ? "transform 145ms cubic-bezier(0.22, 0.75, 0.25, 1), opacity 145ms ease" : "none";
  const oldY = roll.phase === "settled" ? 0 : roll.phase === "start" ? 0 : roll.direction === "up" ? -100 : 100;
  const newY = roll.phase === "settled" ? 0 : roll.phase === "start" ? (roll.direction === "up" ? 100 : -100) : 0;
  return <div ref={rootRef}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={stopPointer} onPointerCancel={stopPointer} onLostPointerCapture={stopPointer}
    className="flex w-12 flex-none flex-col items-center justify-center gap-0.5 border-e border-slate-200 bg-slate-50 py-1 dark:border-slate-700 dark:bg-slate-800 select-none touch-none"
    aria-label={`${label} rotary control`}>
    <button type="button" aria-label={`${label}: افزایش`} onPointerDown={(event) => event.stopPropagation()} onClick={() => latest.current.onChange(latest.current.value + 1)} className="flex h-9 w-10 touch-manipulation items-center justify-center rounded-md text-lg text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-700">↑</button>
    <div role="spinbutton" aria-label={label} aria-valuemin={0} aria-valuenow={value} tabIndex={0} className="relative flex h-8 w-11 items-center justify-center overflow-hidden rounded-md text-sm font-semibold tabular-nums text-slate-800 dark:text-slate-100">
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center" style={{ transform: `translateY(${oldY}%)`, transition, opacity: roll.phase === "settled" ? 0 : 1 }}>{roll.from}</span>
      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center" style={{ transform: `translateY(${newY}%)`, transition, opacity: roll.phase === "start" ? 0 : 1 }}>{roll.to}</span>
      <span className="sr-only">{value}</span>
    </div>
    <button type="button" aria-label={`${label}: کاهش`} disabled={value <= 0} onPointerDown={(event) => event.stopPropagation()} onClick={() => latest.current.onChange(quantityAfterRotary(latest.current.value, -1))} className="flex h-9 w-10 touch-manipulation items-center justify-center rounded-md text-lg text-slate-600 enabled:active:bg-slate-200 disabled:text-slate-300 dark:text-slate-300 dark:enabled:active:bg-slate-700">↓</button>
  </div>;
}
