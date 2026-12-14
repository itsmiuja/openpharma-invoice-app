import { Gs1Engine } from "./gs1";
import type { BarcodeParserEngine, ParseFailure, ParseResult } from "./types";

export * from "./types";
export { Gs1Engine, normalizeGs1Input, GS } from "./gs1";

/**
 * Parser چندفرمتی. فرمت جدید = پیاده‌سازی BarcodeParserEngine و register؛
 * هیچ تغییری در Invoice Engine یا UI لازم نیست.
 */
export class BarcodeParser {
  private engines: BarcodeParserEngine[];

  constructor(engines: BarcodeParserEngine[] = []) {
    this.engines = [...engines];
  }

  register(engine: BarcodeParserEngine): this {
    this.engines.push(engine);
    return this;
  }

  parse(raw: string): ParseResult {
    const input = typeof raw === "string" ? raw : "";
    if (!input.trim()) {
      return { success: false, format: null, code: "EMPTY", message: "بارکد خالی است", raw: input };
    }
    let firstFailure: ParseFailure | null = null;
    for (const engine of this.engines) {
      try {
        if (!engine.canParse(input)) continue;
        const result = engine.parse(input);
        if (result.success) return result;
        firstFailure ??= result;
      } catch {
        firstFailure ??= {
          success: false,
          format: engine.format,
          code: "INTERNAL_ERROR",
          message: "خطای داخلی در پردازش بارکد",
          raw: input,
        };
      }
    }
    return (
      firstFailure ?? {
        success: false,
        format: null,
        code: "UNSUPPORTED_FORMAT",
        message: "فرمت بارکد پشتیبانی نمی‌شود",
        raw: input,
      }
    );
  }
}

export const defaultParser = new BarcodeParser([new Gs1Engine()]);
