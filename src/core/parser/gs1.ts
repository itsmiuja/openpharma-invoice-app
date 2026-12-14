/**
 * موتور GS1: بارکد را بر اساس جدول Application Identifier پردازش می‌کند،
 * نه با تقسیم موقعیت‌ثابت.
 *
 *  - AIهای طول‌ثابت با طول تعریف‌شده خوانده می‌شوند.
 *  - AIهای طول‌متغیر (مثل 10 و 21) تا کاراکتر GS (ASCII 29) ادامه می‌یابند.
 *  - اگر اسکنر/کتابخانه GS را حذف کرده باشد (مثل نمونه‌های داخلی)، همه‌ی تقسیم‌های
 *    ممکن با backtracking آزموده می‌شود و فقط تقسیمی پذیرفته می‌شود که کل رشته را
 *    با AIهای معتبر (تاریخ‌های معتبر، GTIN با رقم کنترل درست) مصرف کند.
 *  - اگر بیش از یک تقسیم معتبر وجود داشت، «طول ترجیحی» AI (پیش‌فرض: سریال ۲۱ = ۲۰ کاراکتر)
 *    ملاک است؛ در غیر این صورت خطای AMBIGUOUS برمی‌گردد (حدس زده نمی‌شود).
 */
import { isValidGtin } from "../gtin";
import type { BarcodeParserEngine, ParseResult, ParseFailure } from "./types";

export const GS = "\x1d";

interface AIDef {
  ai: string;
  kind: "fixed" | "var";
  /** fixed: طول دقیق، var: حداکثر طول */
  len: number;
  numeric?: boolean;
  date?: boolean;
}

const DEFS = new Map<string, AIDef>();
const fixed = (ai: string, len: number, extra: Partial<AIDef> = {}) =>
  DEFS.set(ai, { ai, kind: "fixed", len, numeric: true, ...extra });
const variable = (ai: string, len: number, extra: Partial<AIDef> = {}) =>
  DEFS.set(ai, { ai, kind: "var", len, ...extra });

fixed("00", 18);
fixed("01", 14);
fixed("02", 14);
for (const ai of ["11", "12", "13", "15", "16", "17"]) fixed(ai, 6, { date: true });
fixed("20", 2);
fixed("402", 17);
for (let i = 410; i <= 417; i++) fixed(String(i), 13);
fixed("7001", 13);
for (let a = 310; a <= 369; a++) for (let d = 0; d <= 9; d++) fixed(`${a}${d}`, 6);

variable("10", 20);
variable("21", 20);
variable("22", 20);
variable("30", 8, { numeric: true });
variable("37", 8, { numeric: true });
variable("240", 30);
variable("241", 30);
variable("242", 6, { numeric: true });
variable("243", 20);
variable("250", 30);
variable("251", 30);
variable("253", 17);
variable("254", 20);
variable("400", 30);
variable("401", 30);
variable("403", 30);
variable("420", 20);
variable("421", 15);
variable("90", 30);
for (let i = 91; i <= 99; i++) variable(String(i), 90);

function lookup(s: string, pos: number): AIDef | undefined {
  for (const n of [2, 3, 4]) {
    const def = DEFS.get(s.substr(pos, n));
    if (def) return def;
  }
  return undefined;
}

// کاراکترهای مجاز مقدار در GS1 (زیرمجموعه‌ی قابل چاپ ASCII بدون فاصله)
const VALUE_CHARS = /^[\x21-\x7e]+$/;

function isValidDate6(v: string): boolean {
  if (!/^\d{6}$/.test(v)) return false;
  const mm = Number(v.slice(2, 4));
  const dd = Number(v.slice(4, 6));
  if (mm < 1 || mm > 12) return false;
  if (dd === 0) return true; // در GS1 یعنی «آخر ماه»
  const maxDay = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1];
  return dd <= maxDay;
}

function isValidValue(def: AIDef, v: string): boolean {
  if (v.length === 0 || (def.kind === "var" && v.length > def.len)) return false;
  if (def.numeric && !/^\d+$/.test(v)) return false;
  if (!VALUE_CHARS.test(v)) return false;
  if (def.date && !isValidDate6(v)) return false;
  return true;
}

interface Segment {
  ai: string;
  value: string;
}

const MAX_PARSES = 64;

/** AIهای رایج بسته‌بندی دارویی؛ برای رفع ابهام در حالت بدون GS ترجیح داده می‌شوند */
const CORE_AIS = new Set(["01", "10", "11", "13", "15", "17", "21"]);

function walk(s: string, pos: number, acc: Segment[], out: Segment[][]): void {
  if (out.length >= MAX_PARSES) return;
  if (pos === s.length) {
    if (acc.length > 0) out.push(acc);
    return;
  }
  const def = lookup(s, pos);
  if (!def || acc.some((a) => a.ai === def.ai)) return;
  const start = pos + def.ai.length;

  if (def.kind === "fixed") {
    const end = start + def.len;
    if (end > s.length) return;
    const value = s.slice(start, end);
    if (!isValidValue(def, value)) return;
    walk(s, s[end] === GS ? end + 1 : end, [...acc, { ai: def.ai, value }], out);
    return;
  }

  const g = s.indexOf(GS, start);
  if (g >= 0 && g - start <= def.len) {
    const value = s.slice(start, g);
    if (isValidValue(def, value)) walk(s, g + 1, [...acc, { ai: def.ai, value }], out);
    return;
  }
  // جداکننده‌ای در دسترس نیست: همه‌ی طول‌های ممکن را بیازما
  const maxEnd = Math.min(s.length, start + def.len);
  for (let end = maxEnd; end > start; end--) {
    const value = s.slice(start, end);
    if (!isValidValue(def, value)) continue;
    walk(s, end, [...acc, { ai: def.ai, value }], out);
  }
}

/** یکسان‌سازی ورودی خام: شناسه‌ی نمادینگی، جداکننده‌ها، قالب پرانتزی */
export function normalizeGs1Input(raw: string): string {
  let s = raw.replace(/\r?\n+$/g, "").trim();
  s = s.replace(/^\][A-Za-z]\d/, ""); // مثل ]d2 یا ]C1
  s = s.replace(/<GS>/gi, GS).replace(/[\u00e8\u241d]/g, GS); // FNC1 به‌صورت متنی
  // Leading FNC1 separators do not delimit a preceding variable-length field.
  // Strip only this prefix; internal GS characters remain essential boundaries.
  s = s.replace(/^\x1d+/, "");
  if (/^\(\d{2,4}\)/.test(s)) {
    // قالب انسان‌خوان (01)...(21)... → AI+value با GS بین مقادیر
    const parts = [...s.matchAll(/\((\d{2,4})\)([^(]*)/g)];
    s = parts.map((m) => m[1] + m[2]).join(GS);
  }
  return s;
}

const fail = (raw: string, code: ParseFailure["code"], message: string): ParseFailure => ({
  success: false,
  format: "GS1",
  code,
  message,
  raw,
});

export interface Gs1Options {
  /** طول‌های ترجیحی برای رفع ابهام وقتی GS وجود ندارد. پیش‌فرض: سریال (21) = ۲۰ کاراکتر */
  preferredLengths?: Record<string, number[]>;
}

export class Gs1Engine implements BarcodeParserEngine {
  readonly format = "GS1";
  private preferred: Record<string, number[]>;

  constructor(options: Gs1Options = {}) {
    this.preferred = options.preferredLengths ?? { "21": [20] };
  }

  canParse(raw: string): boolean {
    return /^(?:\][A-Za-z]\d)?\x1d*(?:\(\d{2,4}\)|\d{2})/.test(raw.trim());
  }

  parse(raw: string): ParseResult {
    const s = normalizeGs1Input(raw);
    if (!s) return fail(raw, "EMPTY", "بارکد خالی است");

    const parses: Segment[][] = [];
    walk(s, 0, [], parses);

    if (parses.length === 0) {
      // تشخیص دقیق‌تر علت برای پیام بهتر
      if (s.startsWith("01")) {
        const g = s.slice(2, 16);
        if (!/^\d{14}$/.test(g)) return fail(raw, "INVALID_GTIN", "GTIN داخل بارکد ناقص یا نامعتبر است");
        if (!isValidGtin(g)) return fail(raw, "INVALID_GTIN", "رقم کنترل GTIN نامعتبر است");
      }
      return fail(raw, "INVALID_STRUCTURE", "ساختار بارکد GS1 قابل پردازش نیست");
    }

    const withGtin = parses.filter((p) => p.some((x) => x.ai === "01"));
    if (withGtin.length === 0) return fail(raw, "MISSING_GTIN", "GTIN (AI 01) در بارکد وجود ندارد");

    const valid = withGtin.filter((p) => isValidGtin(p.find((x) => x.ai === "01")!.value));
    if (valid.length === 0) return fail(raw, "INVALID_GTIN", "رقم کنترل GTIN نامعتبر است");

    let chosen = valid;
    if (chosen.length > 1) {
      chosen = chosen.filter((p) =>
        Object.entries(this.preferred).every(([ai, lens]) => {
          const seg = p.find((x) => x.ai === ai);
          return !seg || lens.includes(seg.value.length);
        }),
      );
    }
    if (chosen.length > 1) {
      // بدون GS، AIهای داخلی/نادر (مثل 91–99) نباید از دل LOT یا سریال «ساخته» شوند
      const core = chosen.filter((p) => p.every((x) => CORE_AIS.has(x.ai)));
      if (core.length >= 1) chosen = core;
    }
    if (chosen.length !== 1) {
      return fail(raw, "AMBIGUOUS", "بارکد بدون جداکننده GS است و تفسیر یکتا ندارد");
    }

    const get = (ai: string) => chosen[0].find((x) => x.ai === ai)?.value ?? null;
    return {
      success: true,
      format: this.format,
      gtin: get("01")!,
      uid: get("21"),
      exp: get("17"),
      lot: get("10"),
      raw,
    };
  }
}
