/** ابزارهای GTIN و ارقام. بدون وابستگی به UI یا پارسر. */

const PERSIAN = "۰۱۲۳۴۵۶۷۸۹";
const ARABIC = "٠١٢٣٤٥٦٧٨٩";

/** تبدیل ارقام فارسی/عربی به لاتین (برای ورودی دستی) */
export function toLatinDigits(input: string | number): string {
  return String(input).replace(/[۰-۹٠-٩]/g, (ch) => {
    const p = PERSIAN.indexOf(ch);
    if (p >= 0) return String(p);
    return String(ARABIC.indexOf(ch));
  });
}

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN[Number(d)]);
}

/** رقم کنترل GS1 برای بدنه‌ی بدون رقم کنترل */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = body.charCodeAt(body.length - 1 - i) - 48;
    sum += digit * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidGtin(value: string): boolean {
  if (!/^\d+$/.test(value)) return false;
  if (![8, 12, 13, 14].includes(value.length)) return false;
  const body = value.slice(0, -1);
  return gtinCheckDigit(body) === value.charCodeAt(value.length - 1) - 48;
}

/** تبدیل GTIN-8/12/13 به GTIN-14 با صفر ابتدایی (برای مقایسه و ذخیره‌سازی یکسان) */
export function normalizeGtin(value: string): string {
  return value.padStart(14, "0");
}

export type GtinInputResult = { ok: true; gtin: string } | { ok: false; message: string };

/** اعتبارسنجی GTIN واردشده توسط کاربر */
export function validateGtinInput(raw: string): GtinInputResult {
  const v = toLatinDigits(raw).trim();
  if (!v) return { ok: false, message: "GTIN الزامی است" };
  if (!/^\d+$/.test(v)) return { ok: false, message: "GTIN فقط باید شامل رقم باشد" };
  if (![8, 12, 13, 14].includes(v.length)) {
    return { ok: false, message: "طول GTIN باید 8، 12، 13 یا 14 رقم باشد" };
  }
  if (!isValidGtin(v)) return { ok: false, message: "رقم کنترل GTIN نامعتبر است" };
  return { ok: true, gtin: normalizeGtin(v) };
}

/** پاک‌سازی EXP/LOT ورودی دستی: ارقام لاتین، بدون فاصله‌ی اضافی */
export function cleanCodeInput(raw: string): string {
  return toLatinDigits(raw).trim();
}
