import { useEffect, useState } from "react";
import { isoToJalali, isValidISODate, JALALI_MONTHS, jalaliMonthLength, jalaliToISO, todayISO } from "../core/dates";
import { toLatinDigits, toPersianDigits } from "../core/gtin";
import { inputCls } from "./kit";

/**
 * ورود تاریخ شمسی (سال/ماه/روز). مقدار بیرونی ISO میلادی است.
 * هر نمونه مستقل است؛ تغییر یکی روی دیگری اثر ندارد.
 */
export function JalaliDateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const j = isoToJalali(isValidISODate(value) ? value : todayISO());
  const [yearText, setYearText] = useState(String(j.jy));
  useEffect(() => setYearText(String(j.jy)), [j.jy]);

  const emit = (jy: number, jm: number, jd: number) => {
    const day = Math.min(jd, jalaliMonthLength(jy, jm));
    onChange(jalaliToISO(jy, jm, day));
  };

  const days = Array.from({ length: jalaliMonthLength(j.jy, j.jm) }, (_, i) => i + 1);

  return (
    <fieldset>
      <legend className="mb-1 text-sm text-slate-600">{label}</legend>
      <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-2">
        <select
          aria-label={`${label} — روز`}
          className={inputCls}
          value={j.jd}
          onChange={(e) => emit(j.jy, j.jm, Number(e.target.value))}
        >
          {days.map((d) => (
            <option key={d} value={d}>
              {toPersianDigits(d)}
            </option>
          ))}
        </select>
        <select
          aria-label={`${label} — ماه`}
          className={inputCls}
          value={j.jm}
          onChange={(e) => emit(j.jy, Number(e.target.value), j.jd)}
        >
          {JALALI_MONTHS.map((m, i) => (
            <option key={m} value={i + 1}>
              {m}
            </option>
          ))}
        </select>
        <input
          aria-label={`${label} — سال`}
          className={inputCls + " text-center"}
          inputMode="numeric"
          maxLength={4}
          value={toPersianDigits(yearText)}
          onChange={(e) => {
            const t = toLatinDigits(e.target.value).replace(/\D/g, "");
            setYearText(t);
            const y = Number(t);
            if (t.length === 4 && y >= 1300 && y <= 1500) emit(y, j.jm, j.jd);
          }}
          onBlur={() => setYearText(String(j.jy))}
        />
      </div>
    </fieldset>
  );
}
