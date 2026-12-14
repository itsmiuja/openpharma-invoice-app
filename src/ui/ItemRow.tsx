import { memo, useEffect, useState } from "react";
import type { InvoiceItem } from "../core/models";
import { cleanCodeInput, toLatinDigits, validateGtinInput } from "../core/gtin";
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

function ItemRowImpl({ item, name, highlight, drag, registerEl, onUpdate, onRemove, onHandleDown, onHandleMove, onHandleUp, onKeyMove }: Props) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draft, setDraft] = useState({ gtin: item.gtin, exp: item.exp, lot: item.lot });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!dialogOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialogOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dialogOpen]);

  const openEdit = () => {
    setDraft({ gtin: item.gtin, exp: item.exp, lot: item.lot });
    setError(null);
    setConfirmingDelete(false);
    setDialogOpen(true);
  };
  const save = () => {
    const result = validateGtinInput(draft.gtin);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onUpdate(item.id, { gtin: result.gtin, exp: cleanCodeInput(draft.exp), lot: cleanCodeInput(draft.lot) });
    setDialogOpen(false);
  };
  const field = (key: "gtin" | "exp" | "lot") => ({
    value: draft[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      setDraft((current) => ({ ...current, [key]: toLatinDigits(event.target.value) }));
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
      <button
        type="button"
        aria-label={`جابه‌جایی ردیف ${toLatinDigits(item.position)}`}
        className="flex w-9 flex-none touch-none select-none flex-col items-center justify-center gap-1 border-e border-slate-100 bg-slate-50 text-slate-400 active:bg-slate-200"
        onPointerDown={(event) => onHandleDown(event, item.id)}
        onPointerMove={onHandleMove}
        onPointerUp={(event) => onHandleUp(event, true)}
        onPointerCancel={(event) => onHandleUp(event, false)}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") (event.preventDefault(), onKeyMove(item.id, -1));
          if (event.key === "ArrowDown") (event.preventDefault(), onKeyMove(item.id, 1));
        }}
      >
        <span className="text-[11px] font-medium text-slate-500">{toLatinDigits(item.position)}</span>
        <Icons.grip width={18} height={18} />
      </button>

      <div className="min-w-0 flex-1">
        <div className="grid grid-cols-[1.7fr_1fr_1.2fr] gap-2 px-3 py-2">
          <Cell label="GTIN" value={item.gtin} />
          <Cell label="EXP" value={item.exp} />
          <Cell label="LOT" value={item.lot} />
        </div>
        <div className={cn("border-t border-slate-200 px-3 py-1.5 text-sm", name ? "text-slate-800" : "text-amber-700")}>
          {name ?? NOT_FOUND_TEXT}
        </div>
      </div>

      <div className="flex w-12 flex-none border-s border-slate-100">
        <button
          type="button"
          aria-label={`عملیات ردیف ${toLatinDigits(item.position)}`}
          onClick={openEdit}
          className="flex min-h-10 flex-1 items-center justify-center text-slate-600 active:bg-slate-100"
        >
          <Icons.pencil width={19} height={19} />
        </button>
      </div>

      {dialogOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/45 p-3"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setDialogOpen(false); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={`item-edit-title-${item.id}`}
            className="my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto rounded-xl bg-white p-4 shadow-xl"
            dir="rtl"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id={`item-edit-title-${item.id}`} className="text-base font-semibold text-slate-900">ویرایش ردیف {toLatinDigits(item.position)}</h2>
              <button type="button" aria-label="بستن" onClick={() => setDialogOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100">
                <Icons.x width={18} height={18} />
              </button>
            </div>

            {confirmingDelete ? (
              <div>
                <p className="mb-5 text-sm text-slate-700">آیا از حذف این رکورد مطمئن هستید؟</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => { onRemove(item.id); setDialogOpen(false); }} className="h-11 flex-1 rounded-lg bg-red-600 px-3 text-sm font-medium text-white active:bg-red-700">حذف رکورد</button>
                  <button type="button" onClick={() => setConfirmingDelete(false)} className="h-11 flex-1 rounded-lg border border-slate-300 px-3 text-sm text-slate-700 active:bg-slate-100">بازگشت</button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" dir="ltr">
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">GTIN</span>
                    <input aria-label="GTIN" className={inputCls} inputMode="numeric" autoComplete="off" {...field("gtin")} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">EXP</span>
                    <input aria-label="EXP" className={inputCls} inputMode="numeric" autoComplete="off" placeholder="YYMMDD" {...field("exp")} />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs text-slate-500">LOT</span>
                    <input aria-label="LOT" className={inputCls} autoComplete="off" {...field("lot")} />
                  </label>
                </div>
                {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
                <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={save} className="h-11 flex-1 rounded-lg bg-teal-700 px-3 text-sm font-medium text-white active:bg-teal-800">ذخیره تغییرات</button>
                  <button type="button" onClick={() => setConfirmingDelete(true)} className="h-11 rounded-lg border border-red-300 px-4 text-sm text-red-700 active:bg-red-50">حذف رکورد</button>
                  <button type="button" onClick={() => setDialogOpen(false)} className="h-11 rounded-lg border border-slate-300 px-4 text-sm text-slate-700 active:bg-slate-100">انصراف</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </li>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] leading-4 text-slate-500" dir="ltr">{label}</div>
      <div dir="ltr" className="truncate text-right font-mono text-[15px] leading-5 tabular-nums text-slate-900" data-field={label.toLowerCase()}>{value ? toLatinDigits(value) : "—"}</div>
    </div>
  );
}

export const ItemRow = memo(ItemRowImpl);
