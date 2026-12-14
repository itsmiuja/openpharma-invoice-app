import { memo, useEffect, useRef, useState } from "react";
import type { InvoiceItem } from "../core/models";
import { cleanCodeInput, toLatinDigits, toPersianDigits, validateGtinInput } from "../core/gtin";
import { cn } from "../utils/cn";
import { Icons, inputCls } from "./kit";

export const NOT_FOUND_TEXT = "کالا در جدول محصولات پیدا نشد";

export interface DragVisual {
  dragging: boolean;
  dy: number;
  mark: "before" | "after" | null;
}

interface Props {
  item: InvoiceItem;
  name: string | undefined;
  highlight: boolean;
  drag: DragVisual;
  registerEl: (id: string, el: HTMLElement | null) => void;
  onUpdate: (id: string, patch: { gtin: string; exp: string; lot: string }) => void;
  onRemove: (id: string) => void;
  onHandleDown: (e: React.PointerEvent, id: string) => void;
  onHandleMove: (e: React.PointerEvent) => void;
  onHandleUp: (e: React.PointerEvent, commit: boolean) => void;
  onKeyMove: (id: string, delta: number) => void;
}

function ItemRowImpl({
  item,
  name,
  highlight,
  drag,
  registerEl,
  onUpdate,
  onRemove,
  onHandleDown,
  onHandleMove,
  onHandleUp,
  onKeyMove,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState({ gtin: "", exp: "", lot: "" });
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const startDelete = () => {
    setConfirming(true);
    timer.current = window.setTimeout(() => setConfirming(false), 4000);
  };

  const startEdit = () => {
    setDraft({ gtin: item.gtin, exp: item.exp, lot: item.lot });
    setError(null);
    setEditing(true);
  };

  const save = () => {
    const r = validateGtinInput(draft.gtin);
    if (!r.ok) return setError(r.message);
    onUpdate(item.id, { gtin: r.gtin, exp: cleanCodeInput(draft.exp), lot: cleanCodeInput(draft.lot) });
    setEditing(false);
  };

  const field = (key: "gtin" | "exp" | "lot") => ({
    value: draft[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      setDraft((d) => ({ ...d, [key]: toLatinDigits(e.target.value) }));
      setError(null);
    },
  });

  return (
    <li
      ref={(el) => registerEl(item.id, el)}
      data-row-id={item.id}
      style={drag.dragging ? { transform: `translateY(${drag.dy}px)`, zIndex: 20 } : undefined}
      className={cn(
        "relative flex overflow-hidden rounded-lg border bg-white",
        highlight ? "border-emerald-500 bg-emerald-50" : "border-slate-200",
        drag.dragging && "shadow-lg ring-2 ring-teal-600",
        drag.mark === "before" && "before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-teal-600 before:content-['']",
        drag.mark === "after" && "after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:bg-teal-600 after:content-['']",
      )}
    >
      {/* دستگیره‌ی جابه‌جایی */}
      <button
        type="button"
        aria-label={`جابه‌جایی ردیف ${toPersianDigits(item.position)} (کشیدن یا کلیدهای بالا/پایین)`}
        className="flex w-9 flex-none touch-none select-none flex-col items-center justify-center gap-1 border-e border-slate-100 bg-slate-50 text-slate-400 active:bg-slate-200"
        onPointerDown={(e) => onHandleDown(e, item.id)}
        onPointerMove={onHandleMove}
        onPointerUp={(e) => onHandleUp(e, true)}
        onPointerCancel={(e) => onHandleUp(e, false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") (e.preventDefault(), onKeyMove(item.id, -1));
          if (e.key === "ArrowDown") (e.preventDefault(), onKeyMove(item.id, 1));
        }}
      >
        <span className="text-[11px] font-medium text-slate-500">{toPersianDigits(item.position)}</span>
        <Icons.grip width={18} height={18} />
      </button>

      {/* محتوا */}
      <div className="min-w-0 flex-1">
        {editing ? (
          <div className="p-2" dir="ltr">
            <div className="grid grid-cols-[1.7fr_1fr_1.2fr] gap-2">
              <input aria-label="GTIN" className={cn(inputCls, "h-10")} inputMode="numeric" placeholder="GTIN" {...field("gtin")} />
              <input aria-label="EXP" className={cn(inputCls, "h-10")} inputMode="numeric" placeholder="EXP" {...field("exp")} />
              <input aria-label="LOT" className={cn(inputCls, "h-10")} placeholder="LOT" {...field("lot")} />
            </div>
            {error && <p className="mt-1 text-sm text-red-600" dir="rtl">{error}</p>}
            <div className="mt-2 flex gap-2" dir="rtl">
              <button type="button" onClick={save} className="h-10 flex-1 rounded-lg bg-teal-700 text-white active:bg-teal-800">
                ذخیره
              </button>
              <button type="button" onClick={() => setEditing(false)} className="h-10 flex-1 rounded-lg border border-slate-300 active:bg-slate-100">
                انصراف
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-[1.7fr_1fr_1.2fr] gap-2 px-3 py-2">
              <Cell label="GTIN" value={item.gtin} />
              <Cell label="EXP" value={item.exp} />
              <Cell label="LOT" value={item.lot} />
            </div>
            <div className={cn("border-t border-slate-200 px-3 py-1.5 text-sm", name ? "text-slate-800" : "text-amber-700")}>
              {name ?? NOT_FOUND_TEXT}
            </div>
          </>
        )}
      </div>

      {/* عملیات */}
      {!editing && (
        <div className="flex w-14 flex-none flex-col border-s border-slate-100">
          {confirming ? (
            <>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                className="flex-1 bg-red-600 text-sm font-medium text-white active:bg-red-700"
              >
                حذف شود
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="flex-1 text-sm text-slate-600 active:bg-slate-100">
                لغو
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label="ویرایش ردیف"
                onClick={startEdit}
                className="flex min-h-10 flex-1 items-center justify-center text-slate-600 active:bg-slate-100"
              >
                <Icons.pencil width={19} height={19} />
              </button>
              <button
                type="button"
                aria-label="حذف ردیف"
                onClick={startDelete}
                className="flex min-h-10 flex-1 items-center justify-center border-t border-slate-100 text-red-600 active:bg-red-50"
              >
                <Icons.trash width={19} height={19} />
              </button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] leading-4 text-slate-500" dir="ltr">
        {label}
      </div>
      <div dir="ltr" className="truncate text-right font-mono text-[15px] leading-5 tabular-nums text-slate-900" data-field={label.toLowerCase()}>
        {value || "—"}
      </div>
    </div>
  );
}

export const ItemRow = memo(ItemRowImpl);
