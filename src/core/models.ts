/**
 * مدل‌های داده‌ای مشترک. تمام مقادیر کد‌گونه (GTIN، EXP، LOT، کد شرکت) به‌صورت
 * string نگهداری می‌شوند تا صفرهای ابتدایی از بین نرود.
 * UID عمداً در هیچ‌یک از این مدل‌ها وجود ندارد.
 */

export interface Company {
  id: string;
  code: string;
  name: string;
}

export interface Product {
  gtin: string;
  name_fa: string;
}

export interface InvoiceItem {
  /** شناسه محلی ردیف (برای رندر، ویرایش و جابه‌جایی) */
  id: string;
  gtin: string;
  /** مقدار خام YYMMDD؛ رشته خالی یعنی ثبت نشده */
  exp: string;
  lot: string;
  /** ترتیب ردیف، از ۱ */
  position: number;
  /** تعداد دریافتی؛ رکوردهای قدیمی ممکن است فاقد این فیلد باشند */
  quantity?: number;
}

export interface Invoice {
  id: string;
  /** میلادی ISO (YYYY-MM-DD) */
  invoice_date: string;
  company_id: string;
  invoice_number: string;
  /** تاریخ ثبت محموله — ISO */
  received_date: string;
  items: InvoiceItem[];
  created_at: number;
  updated_at: number;
}

/** سند تصویری پیوست‌شده به خود فاکتور؛ مستقل از ردیف‌های کالا */
export interface InvoiceImage {
  id: string;
  invoice_id: string;
  blob: Blob;
  created_at: number;
  mime_type: string;
  size: number;
  file_name: string | null;
}

export interface LanSettings {
  protocol: "http" | "https";
  host: string;
  port: string;
}

export const DEFAULT_LAN_SETTINGS: LanSettings = {
  protocol: "http",
  host: "",
  port: "",
};

export function newId(prefix: string): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return `${prefix}-${c.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
