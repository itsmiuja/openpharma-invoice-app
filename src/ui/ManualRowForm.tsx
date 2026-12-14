import { useRef, useState, type FormEvent } from "react";
import { cleanCodeInput, normalizeGtin, toLatinDigits, validateGtinInput } from "../core/gtin";
import { Btn, Icons, inputCls } from "./kit";

/**
 * فرم ورود دستی ردیف. تمام وضعیت آن محلی است و به فهرست ردیف‌ها وابسته نیست؛
 * بنابراین اضافه شدن ردیف اسکن‌شده، متن در حال تایپ و فوکوس را از بین نمی‌برد.
 */
export function ManualRowForm({
  onAdd,
  onClose,
  productName,
}: {
  onAdd: (data: { gtin: string; exp: string; lot: string }) => void;
  onClose: () => void;
  productName: (gtin: string) => string | undefined;
}) {
  const [gtin, setGtin] = useState("");
  const [exp, setExp] = useState("");
  const [lot, setLot] = useState("");
  const [error, setError] = useState<string | null>(null);
  const gtinRef = useRef<HTMLInputElement>(null);

  const preview = (() => {
    const r = validateGtinInput(gtin);
    return r.ok ? productName(normalizeGtin(r.gtin)) : undefined;
  })();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = validateGtinInput(gtin);
    if (!r.ok) {
      setError(r.message);
      gtinRef.current?.focus();
      return;
    }
    onAdd({ gtin: r.gtin, exp: cleanCodeInput(exp), lot: cleanCodeInput(lot) });
    setGtin("");
    setExp("");
    setLot("");
    setError(null);
    gtinRef.current?.focus();
  };

  const latin = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => set(toLatinDigits(e.target.value));

  return (
    <form onSubmit={submit} className="flex-none border-b border-slate-200 bg-slate-50 p-3" aria-label="ورود دستی ردیف" noValidate>
      <div className="grid grid-cols-[1.7fr_1fr_1.2fr] gap-2" dir="ltr">
        <label className="block">
          <span className="mb-0.5 block text-xs text-slate-500">GTIN</span>
          <input
            ref={gtinRef}
            name="gtin"
            className={inputCls}
            inputMode="numeric"
            autoComplete="off"
            placeholder="GTIN"
            value={gtin}
            onChange={(e) => {
              latin(setGtin)(e);
              setError(null);
            }}
          />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-xs text-slate-500">EXP</span>
          <input name="exp" className={inputCls} inputMode="numeric" autoComplete="off" placeholder="YYMMDD" value={exp} onChange={latin(setExp)} />
        </label>
        <label className="block">
          <span className="mb-0.5 block text-xs text-slate-500">LOT</span>
          <input name="lot" className={inputCls} autoComplete="off" placeholder="LOT" value={lot} onChange={latin(setLot)} />
        </label>
      </div>
      {error && (
        <p className="mt-1 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {!error && preview && <p className="mt-1 text-sm text-emerald-700">{preview}</p>}
      <div className="mt-2 flex gap-2">
        <Btn type="submit" className="flex-1">
          <Icons.plus width={18} height={18} />
          افزودن ردیف
        </Btn>
        <Btn variant="secondary" onClick={onClose}>
          بستن فرم
        </Btn>
      </div>
    </form>
  );
}
