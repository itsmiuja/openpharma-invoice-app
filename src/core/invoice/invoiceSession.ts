/**
 * Invoice Engine — نشست ویرایش یک فاکتور.
 *
 * - وضعیت در حافظه نگه‌داشته می‌شود و هر تغییر بلافاصله (و به‌ترتیب) در مخزن ذخیره می‌شود؛
 *   ذخیره‌سازی وابسته به دکمه‌ی «پایان» نیست.
 * - تغییرها (اسکن، ورود دستی، ویرایش...) همگی روی آخرین وضعیت اعمال می‌شوند (functional update)،
 *   بنابراین اسکن هم‌زمان با ویرایش دستی هیچ ردیفی را گم نمی‌کند.
 * - به بارکد، دوربین و Parser وابسته نیست.
 */
import type { Invoice, InvoiceItem } from "../models";
import type { InvoiceRepository } from "../storage/repositories";
import * as ops from "./invoiceOps";

export type SaveState = "saved" | "saving" | "error";

export class InvoiceSession {
  private invoice: Invoice;
  private listeners = new Set<() => void>();
  private dirty = false;
  private deleted = false;
  private writing: Promise<void> | null = null;
  private saveState: SaveState = "saved";
  lastError: unknown = null;

  constructor(
    private repo: InvoiceRepository,
    initial: Invoice,
  ) {
    this.invoice = initial;
  }

  /* --- اتصال به React (useSyncExternalStore) --- */
  getSnapshot = (): Invoice => this.invoice;
  getSaveState = (): SaveState => this.saveState;
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  private emit() {
    this.listeners.forEach((l) => l());
  }

  /* --- عملیات --- */
  updateMeta(patch: Partial<ops.InvoiceMeta>) {
    this.commit(ops.updateMeta(this.invoice, patch));
  }

  addItem(data: ops.ItemData): InvoiceItem {
    const { invoice, item } = ops.addItem(this.invoice, data);
    this.commit(invoice);
    return item;
  }

  updateItem(id: string, patch: Partial<ops.ItemData>) {
    this.commit(ops.updateItem(this.invoice, id, patch));
  }

  removeItem(id: string) {
    this.commit(ops.removeItem(this.invoice, id));
  }

  setItemQuantity(id: string, quantity: number) {
    this.commit(ops.setItemQuantity(this.invoice, id, quantity));
  }

  moveItem(id: string, toIndex: number) {
    this.commit(ops.moveItem(this.invoice, id, toIndex));
  }

  /** منتظر ماندن تا همه‌ی تغییرات در IndexedDB نوشته شود */
  async flush(): Promise<void> {
    while (this.writing) await this.writing;
  }

  retrySave() {
    this.schedule();
  }

  /** منع هرگونه نوشتن مجدد بعد از حذف الفاکتور از برگه/تب دیگری. */
  markDeleted() {
    this.deleted = true;
    this.dirty = false;
  }

  /* --- ذخیره‌سازی --- */
  private commit(next: Invoice) {
    if (this.deleted || next === this.invoice) return;
    this.invoice = next;
    this.emit();
    this.schedule();
  }

  private schedule() {
    if (this.deleted) return;
    this.dirty = true;
    if (!this.writing) this.writing = this.drain();
  }

  private setSave(s: SaveState) {
    if (this.saveState !== s) {
      this.saveState = s;
      this.emit();
    }
  }

  private async drain() {
    this.setSave("saving");
    let failed = false;
    try {
      while (this.dirty) {
        this.dirty = false;
        try {
          await this.repo.put(this.invoice);
          failed = false;
        } catch (e) {
          failed = true;
          this.lastError = e;
        }
      }
    } finally {
      this.writing = null;
      this.setSave(failed ? "error" : "saved");
    }
  }
}
