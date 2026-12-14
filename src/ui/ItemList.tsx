import { useEffect, useRef } from "react";
import type { InvoiceItem } from "../core/models";
import { normalizeGtin } from "../core/gtin";
import { ItemRow } from "./ItemRow";

/** فهرست ردیف‌ها با اسکرول مستقل و پیمایش خودکار به ردیف تازه‌افزوده‌شده. */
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
  const prevLen = useRef(items.length);
  const nearBottom = useRef(true);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && items.length > prevLen.current && nearBottom.current) {
      el.scrollTo({ top: el.scrollHeight });
    }
    prevLen.current = items.length;
  }, [items.length]);

  return (
    <div
      ref={scrollRef}
      onScroll={(event) => {
        const el = event.currentTarget;
        nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
      }}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-100 p-2"
      aria-label="ردیف‌های فاکتور"
    >
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">هنوز ردیفی ثبت نشده است. بارکد را اسکن کنید یا ردیف دستی بیفزایید.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item, index) => (
            <ItemRow
              key={item.id}
              item={item}
              index={index}
              itemCount={items.length}
              name={products.get(normalizeGtin(item.gtin))}
              highlight={highlightId === item.id}
              onUpdate={onUpdate}
              onRemove={onRemove}
              onMove={onMove}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
