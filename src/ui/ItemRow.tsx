import { memo, useEffect, useState } from "react";
import type { InvoiceItem } from "../core/models";
import { cleanCodeInput, toLatinDigits, validateGtinInput } from "../core/gtin";
import { cn } from "../utils/cn";
import { Icons, inputCls } from "./kit";

export const NOT_FOUND_TEXT = "کالا در جدول محصولات پیدا نشد";

interface Props {
  item: InvoiceItem;
  index: number;
  itemCount: number;
  name: string | undefined;
  highlight: boolean;
  onUpdate: (id: string, patch: { gtin: string; exp: string; lot: string }) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, toIndex: number) => void;
}

function ItemRowImpl({ item, index, itemCount, name, highlight, onUpdate, onRemove, onMove }: Props) {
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
      data-row-id={item.id}
      className={cn("relative flex overflow-hidden rounded-lg border bg-white", highlight ? "border-emerald-500 bg-emerald-50" : "border-slate-200")}
    >
      <div className="flex w-12 flex-none flex-col items-center justify-center gap-1 border-e border-slate-100 bg-slate-50 py-1">
        <button
          type="button"
          aria-label={`انتقال ردیف ${toLatinDigits(item.position)} به بالا`}
          disabled={index === 0}
          onClick={() => onMove(item.id, index - 1)}
          className="flex h-11 w-11 items-center justify-center rounded-md text-xl leading-none text-slate-600 enabled:active:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-300"
        >
          ↑
        </button>
        <span
          data-row-number
          aria-label={`شماره ردیف ${toLatinDigits(index + 1)}`}
          className="flex h-8 w-11 flex-none items-center justify-center text-sm font-semibold tabular-nums text-slate-700"
        >
          {toLatinDigits(index + 1)}
        </span>
        <button
          type="button"
          aria-label={`انتقال ردیف ${toLatinDigits(item.position)} به پایین`}
          disabled={index === itemCount - 1}
          onClick={() => onMove(item.id, index + 1)}
          className="flex h-11 w-11 items-center justify-center rounded-md text-xl leading-none text-slate-600 enabled:active:bg-slate-200 disabled:cursor-not-allowed disabled:text-slate-300"
        >
          ↓
        </button>
      </div>

      <div className="min-w-0 flex-1">
        <div className="px-2 py-1.5 sm:px-3">
          <Cell label="GTIN" value={item.gtin} className="text-[15px] font-semibold" />
        </div>
        <div className="border-t border-slate-200 px-2 py-1.5 sm:px-3">
          <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4" dir="ltr">
            <Cell label="LOT" value={item.lot} />
            <Cell label="EXP" value={item.exp} />
          </div>
        </div>
        <div className={cn("border-t border-slate-200 px-2 py-1.5 text-center text-sm sm:px-3", name ? "text-slate-800" : "text-amber-700")}>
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

function Cell({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div dir="ltr" className="flex min-w-0 items-baseline gap-1 text-left">
      <span className="flex-none text-[10px] font-medium leading-5 text-slate-500">{label}</span>
      <span aria-hidden="true" className="flex-none text-slate-300">|</span>
      <span className={cn("min-w-0 break-all whitespace-normal font-mono text-[15px] leading-5 tabular-nums text-slate-900", className)} data-field={label.toLowerCase()}>{value ? toLatinDigits(value) : "—"}</span>
    </div>
  );
}

export const ItemRow = memo(ItemRowImpl);
