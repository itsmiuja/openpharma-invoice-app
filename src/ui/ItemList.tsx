import { useCallback, useEffect, useRef, useState } from "react";
import type { InvoiceItem } from "../core/models";
import { normalizeGtin } from "../core/gtin";
import { ItemRow, type DragVisual } from "./ItemRow";

interface DragInfo {
  id: string;
  startY: number;
  startScroll: number;
  pointerY: number;
  target: { id: string; side: "before" | "after" } | null;
}

interface DragView {
  id: string;
  dy: number;
  target: DragInfo["target"];
}

const IDLE: DragVisual = { dragging: false, dy: 0, mark: null };

/**
 * فهرست ردیف‌ها با اسکرول مستقل، جابه‌جایی با کشیدن (Pointer Events، مناسب لمس)
 * و اسکرول خودکار به ردیف جدید.
 */
export function ItemList({
  items,
  products,
  highlightId,
  onUpdate,
  onRemove,
  onMove,
}: {
  items: InvoiceItem[];
  products: Map<string, string>;
  highlightId: string | null;
  onUpdate: (id: string, patch: { gtin: string; exp: string; lot: string }) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const itemsRef = useRef(items);
  const dragRef = useRef<DragInfo | null>(null);
  const [view, setView] = useState<DragView | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  });

  /* اسکرول خودکار هنگام افزوده شدن ردیف (اگر کاربر نزدیک انتهای فهرست است) */
  const prevLen = useRef(items.length);
  const nearBottom = useRef(true);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && items.length > prevLen.current && nearBottom.current && !dragRef.current) {
      el.scrollTo({ top: el.scrollHeight });
    }
    prevLen.current = items.length;
  }, [items.length]);

  const registerEl = useCallback((id: string, el: HTMLElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  }, []);

  /* ---- Drag & Drop ---- */
  const recompute = useCallback(() => {
    const d = dragRef.current;
    const sc = scrollRef.current;
    if (!d || !sc) return;
    const dy = d.pointerY - d.startY + (sc.scrollTop - d.startScroll);
    const others = itemsRef.current.filter((i) => i.id !== d.id);
    let target: DragInfo["target"] = null;
    for (const o of others) {
      const r = els.current.get(o.id)?.getBoundingClientRect();
      if (r && d.pointerY < r.top + r.height / 2) {
        target = { id: o.id, side: "before" };
        break;
      }
    }
    if (!target && others.length) target = { id: others[others.length - 1].id, side: "after" };
    d.target = target;
    setView({ id: d.id, dy, target });
  }, []);

  const onHandleDown = useCallback(
    (e: React.PointerEvent, id: string) => {
      const sc = scrollRef.current;
      if (!sc) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { id, startY: e.clientY, startScroll: sc.scrollTop, pointerY: e.clientY, target: null };
      recompute();
    },
    [recompute],
  );

  const onHandleMove = useCallback(
    (e: React.PointerEvent) => {
      if (!dragRef.current) return;
      dragRef.current.pointerY = e.clientY;
      recompute();
    },
    [recompute],
  );

  const onHandleUp = useCallback(
    (_e: React.PointerEvent, commit: boolean) => {
      const d = dragRef.current;
      dragRef.current = null;
      setView(null);
      if (!d || !commit || !d.target) return;
      // محاسبه‌ی اندیس نهایی روی آخرین وضعیت فهرست (ممکن است در حین کشیدن ردیف اسکن شده باشد)
      const others = itemsRef.current.filter((i) => i.id !== d.id);
      const t = others.findIndex((i) => i.id === d.target!.id);
      if (t < 0) return;
      onMove(d.id, d.target.side === "before" ? t : t + 1);
    },
    [onMove],
  );

  const onKeyMove = useCallback(
    (id: string, delta: number) => {
      const idx = itemsRef.current.findIndex((i) => i.id === id);
      if (idx >= 0) onMove(id, idx + delta);
    },
    [onMove],
  );

  /* اسکرول خودکار کنار لبه‌ها هنگام کشیدن */
  const dragId = view?.id;
  useEffect(() => {
    if (!dragId) return;
    let raf = 0;
    const loop = () => {
      const d = dragRef.current;
      const sc = scrollRef.current;
      if (d && sc) {
        const r = sc.getBoundingClientRect();
        const v = d.pointerY < r.top + 50 ? -10 : d.pointerY > r.bottom - 50 ? 10 : 0;
        if (v) {
          sc.scrollTop += v;
          recompute();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [dragId, recompute]);

  return (
    <div
      ref={scrollRef}
      onScroll={(e) => {
        const el = e.currentTarget;
        nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-100 p-2"
      aria-label="ردیف‌های فاکتور"
    >
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">هنوز ردیفی ثبت نشده است. بارکد را اسکن کنید یا ردیف دستی بیفزایید.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            let drag = IDLE;
            if (view) {
              if (view.id === item.id) drag = { dragging: true, dy: view.dy, mark: null };
              else if (view.target?.id === item.id) drag = { dragging: false, dy: 0, mark: view.target.side };
            }
            return (
              <ItemRow
                key={item.id}
                item={item}
                name={products.get(normalizeGtin(item.gtin))}
                highlight={highlightId === item.id}
                drag={drag}
                registerEl={registerEl}
                onUpdate={onUpdate}
                onRemove={onRemove}
                onHandleDown={onHandleDown}
                onHandleMove={onHandleMove}
                onHandleUp={onHandleUp}
                onKeyMove={onKeyMove}
              />
            );
          })}
        </ul>
      )}
    </div>
  );
}
