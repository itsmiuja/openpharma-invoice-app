/** قرارداد خروجی Parser؛ مستقل از فرمت ورودی، UI و Reader. */

export interface ParseSuccess {
  success: true;
  /** نام فرمت تشخیص‌داده‌شده، مثل "GS1" */
  format: string;
  gtin: string;
  /** UID فقط داده‌ی واسط است و هرگز در فاکتور ذخیره نمی‌شود */
  uid: string | null;
  /** مقدار خام YYMMDD */
  exp: string | null;
  lot: string | null;
  raw: string;
}

export type ParseErrorCode =
  | "EMPTY"
  | "UNSUPPORTED_FORMAT"
  | "INVALID_STRUCTURE"
  | "MISSING_GTIN"
  | "INVALID_GTIN"
  | "AMBIGUOUS"
  | "INTERNAL_ERROR";

export interface ParseFailure {
  success: false;
  format: string | null;
  code: ParseErrorCode;
  /** پیام فارسی قابل نمایش به کاربر */
  message: string;
  raw: string;
}

export type ParseResult = ParseSuccess | ParseFailure;

/** هر فرمت بارکد با پیاده‌سازی این رابط به Parser اضافه می‌شود. */
export interface BarcodeParserEngine {
  readonly format: string;
  /** تشخیص سریع و ارزان این‌که این موتور مسئول این ورودی است یا نه */
  canParse(raw: string): boolean;
  parse(raw: string): ParseResult;
}
