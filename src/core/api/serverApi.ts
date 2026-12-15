/**
 * رابط ارتباط با سرور LAN. Invoice Engine و UI فقط به رابط ServerApi وابسته‌اند؛
 * پیاده‌سازی HTTP واقعی در همین ماژول است و بدون تغییر بقیه‌ی برنامه قابل جایگزینی است.
 *
 * ⚠️ مسیرها و ساختار JSON نمونه‌اند و باید با سرور نهایی هماهنگ شوند.
 */
import type { Company, Invoice, LanSettings, Product } from "../models";

export interface RemoteCompany {
  code: string;
  name: string;
}

export interface InvoicePayload {
  id: string;
  invoice_number: string;
  invoice_date: string;
  received_date: string;
  company: { code: string; name: string };
  items: Array<{ position: number; gtin: string; exp: string | null; lot: string | null; quantity: number }>;
  sent_at: string;
}

export interface SendResult {
  status: number;
  message: string;
}

export interface ServerApi {
  getCompanies(): Promise<RemoteCompany[]>;
  getProducts(): Promise<Product[]>;
  sendInvoice(payload: InvoicePayload): Promise<SendResult>;
}

export type ApiErrorKind =
  | "NOT_CONFIGURED"
  | "MIXED_CONTENT"
  | "NETWORK"
  | "TIMEOUT"
  | "HTTP"
  | "INVALID_RESPONSE";

export class ApiError extends Error {
  constructor(
    public kind: ApiErrorKind,
    message: string,
    public status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** ساخت Payload نهایی؛ فقط فیلدهای مجاز انتخاب می‌شوند (UID هرگز وارد نمی‌شود) */
export function buildInvoicePayload(invoice: Invoice, company: Company, now: Date = new Date()): InvoicePayload {
  return {
    id: invoice.id,
    invoice_number: invoice.invoice_number,
    invoice_date: invoice.invoice_date,
    received_date: invoice.received_date,
    company: { code: company.code, name: company.name },
    items: invoice.items.map((i) => ({
      position: i.position,
      gtin: i.gtin,
      exp: i.exp === "" ? null : i.exp,
      lot: i.lot === "" ? null : i.lot,
      quantity: Math.max(0, i.quantity ?? 0),
    })),
    sent_at: now.toISOString(),
  };
}

export const API_PATHS = {
  companies: "/api/companies",
  products: "/api/products",
  invoices: "/api/invoices",
} as const;

export function validateLanSettings(s: LanSettings): string[] {
  const errors: string[] = [];
  const host = s.host.trim();
  if (!host) errors.push("آدرس IP الزامی است");
  else if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(host) && !/^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(host)) {
    errors.push("آدرس IP یا نام میزبان معتبر نیست");
  } else if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host) && host.split(".").some((p) => Number(p) > 255)) {
    errors.push("آدرس IP معتبر نیست");
  }
  const port = Number(s.port);
  if (!s.port.trim()) errors.push("پورت الزامی است");
  else if (!/^\d+$/.test(s.port.trim()) || port < 1 || port > 65535) errors.push("پورت باید عددی بین 1 تا 65535 باشد");
  return errors;
}

export function buildBaseUrl(s: LanSettings): string {
  return `${s.protocol}://${s.host.trim()}:${s.port.trim()}`;
}

const isLoopback = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

export class HttpServerApi implements ServerApi {
  constructor(
    private settings: LanSettings,
    private timeoutMs = 10000,
    private pageProtocol: string = typeof location !== "undefined" ? location.protocol : "http:",
  ) {}

  private async request(path: string, init?: RequestInit): Promise<Response> {
    if (validateLanSettings(this.settings).length > 0) {
      throw new ApiError("NOT_CONFIGURED", "آدرس و پورت سرور در تنظیمات تکمیل نشده است");
    }
    if (this.pageProtocol === "https:" && this.settings.protocol === "http" && !isLoopback(this.settings.host.trim())) {
      throw new ApiError(
        "MIXED_CONTENT",
        "مرورگر اجازه نمی‌دهد صفحه‌ی HTTPS به سرور HTTP درخواست بزند (Mixed Content). " +
          "راه‌حل: سرور LAN را با HTTPS و گواهی معتبر روی شبکه‌ی داخلی اجرا کنید، " +
          "یا پروتکل را در تنظیمات روی HTTPS بگذارید.",
      );
    }
    const url = buildBaseUrl(this.settings) + path;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    try {
      return await fetch(url, {
        ...init,
        signal: ctrl.signal,
        headers: { Accept: "application/json", ...(init?.headers ?? {}) },
      });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") {
        throw new ApiError("TIMEOUT", "پاسخی از سرور دریافت نشد (پایان مهلت اتصال)");
      }
      throw new ApiError(
        "NETWORK",
        "اتصال به سرور برقرار نشد. آدرس/پورت، روشن بودن سرور، اتصال به همان شبکه، تنظیمات CORS و اعتبار گواهی HTTPS را بررسی کنید.",
      );
    } finally {
      clearTimeout(timer);
    }
  }

  private async json<T>(res: Response): Promise<T> {
    if (!res.ok) throw new ApiError("HTTP", await this.errorText(res), res.status);
    try {
      return (await res.json()) as T;
    } catch {
      throw new ApiError("INVALID_RESPONSE", "پاسخ سرور JSON معتبر نیست");
    }
  }

  private async errorText(res: Response): Promise<string> {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* ignore */
    }
    return `سرور خطا برگرداند (${res.status}${res.statusText ? " " + res.statusText : ""})${detail ? ": " + detail : ""}`;
  }

  async getCompanies(): Promise<RemoteCompany[]> {
    const data = await this.json<unknown>(await this.request(API_PATHS.companies));
    if (!Array.isArray(data)) throw new ApiError("INVALID_RESPONSE", "فهرست شرکت‌ها باید آرایه باشد");
    return data.map((c) => ({ code: String((c as RemoteCompany).code), name: String((c as RemoteCompany).name) }));
  }

  async getProducts(): Promise<Product[]> {
    const data = await this.json<unknown>(await this.request(API_PATHS.products));
    if (!Array.isArray(data)) throw new ApiError("INVALID_RESPONSE", "فهرست محصولات باید آرایه باشد");
    return data.map((p) => ({ gtin: String((p as Product).gtin), name_fa: String((p as Product).name_fa) }));
  }

  async sendInvoice(payload: InvoicePayload): Promise<SendResult> {
    const res = await this.request(API_PATHS.invoices, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new ApiError("HTTP", await this.errorText(res), res.status);
    return { status: res.status, message: "فاکتور با موفقیت به سرور ارسال شد" };
  }
}

/** نقطه‌ی جایگزینی: در آینده می‌توان پیاده‌سازی دیگری برگرداند */
export function createServerApi(settings: LanSettings): ServerApi {
  return new HttpServerApi(settings);
}
