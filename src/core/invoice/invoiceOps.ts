/**
 * عملیات خالص روی فاکتور (بدون وابستگی به UI، دوربین یا بارکد).
 * هیچ تجمیعی انجام نمی‌شود: هر addItem دقیقاً یک ردیف مستقل می‌سازد.
 */
import { newId, type Invoice, type InvoiceItem } from "../models";

export interface InvoiceMeta {
  invoice_date: string;
  company_id: string;
  invoice_number: string;
  received_date: string;
}

export interface ItemData {
  gtin: string;
  exp: string;
  lot: string;
}

export function createInvoice(meta: InvoiceMeta, now: number = Date.now()): Invoice {
  return { id: newId("inv"), ...meta, items: [], created_at: now, updated_at: now };
}

export function reindex(items: InvoiceItem[]): InvoiceItem[] {
  return items.map((it, i) => (it.position === i + 1 ? it : { ...it, position: i + 1 }));
}

const touch = (inv: Invoice, patch: Partial<Invoice>, now = Date.now()): Invoice => ({
  ...inv,
  ...patch,
  updated_at: now,
});

export function updateMeta(inv: Invoice, patch: Partial<InvoiceMeta>): Invoice {
  return touch(inv, patch);
}

export function addItem(inv: Invoice, data: ItemData): { invoice: Invoice; item: InvoiceItem } {
  const item: InvoiceItem = {
    id: newId("row"),
    gtin: data.gtin,
    exp: data.exp,
    lot: data.lot,
    position: inv.items.length + 1,
    quantity: 0,
  };
  return { invoice: touch(inv, { items: [...inv.items, item] }), item };
}

export function updateItem(inv: Invoice, id: string, patch: Partial<ItemData>): Invoice {
  if (!inv.items.some((i) => i.id === id)) return inv;
  return touch(inv, { items: inv.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
}

export function setItemQuantity(inv: Invoice, id: string, quantity: number): Invoice {
  const item = inv.items.find((i) => i.id === id);
  if (!item) return inv;
  const safeQuantity = Number.isFinite(quantity) ? Math.max(0, Math.floor(quantity)) : 0;
  if ((item.quantity ?? 0) === safeQuantity) return inv;
  return touch(inv, { items: inv.items.map((i) => i.id === id ? { ...i, quantity: safeQuantity } : i) });
}

export function removeItem(inv: Invoice, id: string): Invoice {
  if (!inv.items.some((i) => i.id === id)) return inv;
  return touch(inv, { items: reindex(inv.items.filter((i) => i.id !== id)) });
}

/** جابه‌جایی ردیف با شناسه‌ی خودش به اندیس مقصد (مبتنی بر شناسه، نه اندیس قدیمی) */
export function moveItem(inv: Invoice, id: string, toIndex: number): Invoice {
  const from = inv.items.findIndex((i) => i.id === id);
  if (from < 0) return inv;
  const to = Math.max(0, Math.min(inv.items.length - 1, toIndex));
  if (from === to) return inv;
  const items = [...inv.items];
  const [moved] = items.splice(from, 1);
  items.splice(to, 0, moved);
  return touch(inv, { items: reindex(items) });
}
