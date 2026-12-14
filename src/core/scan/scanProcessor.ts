/**
 * اتصال Reader → Parser → Invoice Engine.
 * فقط تابع‌های تزریق‌شده را صدا می‌زند؛ به UI، دوربین و ساختار خام بارکد وابسته نیست.
 *
 * - هر اسکن موفق دقیقاً یک ردیف می‌سازد (بدون تجمیع).
 * - چون دوربین یک بسته را در ده‌ها فریم می‌بیند، همان مقدار خام تا وقتی در دید دوربین
 *   باشد (یا کمتر از repeatWindowMs از آخرین دیدنش گذشته باشد) نادیده گرفته می‌شود.
 *   با دور کردن بسته از دوربین و نشان دادن مجدد، ردیف جدید ثبت می‌شود.
 * - خطای Parser هیچ ردیفی نمی‌سازد و روند اسکن را متوقف نمی‌کند.
 */
import type { InvoiceItem } from "../models";
import type { ParseFailure, ParseResult, ParseSuccess } from "../parser/types";

export type ScanOutcome =
  | { kind: "added"; item: InvoiceItem; parsed: ParseSuccess }
  | { kind: "rejected"; failure: ParseFailure }
  | { kind: "ignored" };

export interface ScanProcessorDeps {
  parse: (raw: string) => ParseResult;
  /** فقط gtin/exp/lot — UID عمداً منتقل نمی‌شود */
  addItem: (data: { gtin: string; exp: string; lot: string }) => InvoiceItem;
  now?: () => number;
  repeatWindowMs?: number;
}

export class ScanProcessor {
  private lastSeen = new Map<string, number>();
  private now: () => number;
  private windowMs: number;

  constructor(private deps: ScanProcessorDeps) {
    this.now = deps.now ?? Date.now;
    this.windowMs = deps.repeatWindowMs ?? 2500;
  }

  handle(raw: string): ScanOutcome {
    const t = this.now();
    const prev = this.lastSeen.get(raw);
    this.lastSeen.set(raw, t);
    if (this.lastSeen.size > 200) {
      for (const [k, v] of this.lastSeen) if (t - v > this.windowMs) this.lastSeen.delete(k);
    }
    if (prev !== undefined && t - prev < this.windowMs) return { kind: "ignored" };

    const parsed = this.deps.parse(raw);
    if (!parsed.success) return { kind: "rejected", failure: parsed };

    const item = this.deps.addItem({
      gtin: parsed.gtin,
      exp: parsed.exp ?? "",
      lot: parsed.lot ?? "",
    });
    return { kind: "added", item, parsed };
  }

  reset() {
    this.lastSeen.clear();
  }
}
