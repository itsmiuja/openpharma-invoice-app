import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getRepos } from "../core/services";
import { InvoiceSession } from "../core/invoice/invoiceSession";
import { ScanProcessor } from "../core/scan/scanProcessor";
import { defaultParser } from "../core/parser";
import { feedback } from "../core/feedback";
import { formatJalali } from "../core/dates";
import { toLatinDigits } from "../core/gtin";
import { normalizeGtin } from "../core/gtin";
import { navigate } from "../app/router";
import { useAsync, useProductMap } from "../app/hooks";
import { cn } from "../utils/cn";
import { Btn, ConfirmModal, Field, Icons, inputCls } from "../ui/kit";
import { JalaliDateInput } from "../ui/JalaliDateInput";
import { ScannerPanel, type ScanStatus } from "../ui/ScannerPanel";
import { ManualRowForm } from "../ui/ManualRowForm";
import { ItemList } from "../ui/ItemList";

export function InvoicePage({ id, autoScan }: { id: string; autoScan: boolean }) {
  const [session, setSession] = useState<InvoiceSession | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const repos = getRepos();
    repos.invoices.get(id).then(
      (inv) => {
        if (cancelled) return;
        if (inv) setSession(new InvoiceSession(repos.invoices, inv));
        else setMissing(true);
      },
      () => !cancelled && setMissing(true),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (missing)
    return (
      <div className="p-6 text-center">
        <p className="mb-4">فاکتور پیدا نشد.</p>
        <Btn onClick={() => navigate("/")}>بازگشت به فهرست فاکتورها</Btn>
      </div>
    );
  if (!session) return <div className="p-6 text-center text-slate-500">در حال بارگذاری…</div>;
  return <InvoiceEditor key={id} session={session} autoScan={autoScan} />;
}

function InvoiceEditor({ session, autoScan }: { session: InvoiceSession; autoScan: boolean }) {
  const repos = getRepos();
  const invoice = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const saveState = useSyncExternalStore(session.subscribe, session.getSaveState);
  const { data: companies = [] } = useAsync(() => repos.companies.list(), []);
  const products = useProductMap();

  const [infoOpen, setInfoOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const statusTimer = useRef<number | null>(null);
  const hlTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (statusTimer.current) clearTimeout(statusTimer.current);
      if (hlTimer.current) clearTimeout(hlTimer.current);
    },
    [],
  );

  const showStatus = useCallback((s: ScanStatus) => {
    setStatus(s);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = window.setTimeout(() => setStatus(null), 3000);
  }, []);

  /* Reader → Parser → Invoice Engine */
  const processor = useMemo(
    () =>
      new ScanProcessor({
        parse: (raw) => defaultParser.parse(raw),
        addItem: (d) => session.addItem(d),
      }),
    [session],
  );

  const handleRaw = useCallback(
    (raw: string) => {
      const out = processor.handle(raw);
      if (out.kind === "added") {
        feedback("ok");
        setHighlightId(out.item.id);
        if (hlTimer.current) clearTimeout(hlTimer.current);
        hlTimer.current = window.setTimeout(() => setHighlightId(null), 1800);
        showStatus({ tone: "ok", text: `ثبت شد — ردیف ${toLatinDigits(out.item.position)}` });
      } else if (out.kind === "rejected") {
        feedback("error");
        showStatus({ tone: "error", text: `${out.failure.message} — ردیفی ثبت نشد` });
      }
    },
    [processor, showStatus],
  );

  const addManual = useCallback(
    (d: { gtin: string; exp: string; lot: string }) => {
      const item = session.addItem(d);
      setHighlightId(item.id);
      if (hlTimer.current) clearTimeout(hlTimer.current);
      hlTimer.current = window.setTimeout(() => setHighlightId(null), 1800);
    },
    [session],
  );

  const onUpdate = useCallback((id: string, p: { gtin: string; exp: string; lot: string }) => session.updateItem(id, p), [session]);
  const onRemove = useCallback((id: string) => session.removeItem(id), [session]);
  const onMove = useCallback((id: string, to: number) => session.moveItem(id, to), [session]);
  const productName = useCallback((g: string) => products.get(normalizeGtin(g)), [products]);

  const company = companies.find((c) => c.id === invoice.company_id);
  const companyMissing = companies.length > 0 && !company;

  const remove = async () => {
    await session.flush();
    await repos.invoices.remove(invoice.id);
    navigate("/", { replace: true });
  };

  const saveLabel = saveState === "saved" ? "ذخیره شد" : saveState === "saving" ? "در حال ذخیره…" : "خطا در ذخیره";

  return (
    <div className="flex h-dvh flex-col bg-white">
      {/* سربرگ */}
      <header className="flex h-14 flex-none items-center gap-2 border-b border-slate-200 px-2">
        <button
          type="button"
          aria-label="بازگشت به فهرست"
          onClick={() => void session.flush().then(() => navigate("/"))}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 active:bg-slate-100"
        >
          <Icons.back />
        </button>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate font-bold">{company?.name ?? (companyMissing ? "شرکت حذف‌شده" : "…")}</div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="truncate">
              فاکتور {invoice.invoice_number ? toLatinDigits(invoice.invoice_number) : "—"} · {toLatinDigits(invoice.items.length)} ردیف
            </span>
            <span
              className={cn(
                "flex-none",
                saveState === "error" ? "text-red-600" : saveState === "saving" ? "text-amber-600" : "text-emerald-700",
              )}
            >
              {saveLabel}
            </span>
          </div>
        </div>
        {saveState === "error" && (
          <Btn variant="danger" className="h-9 px-3 text-sm" onClick={() => session.retrySave()}>
            تلاش مجدد
          </Btn>
        )}
        <Btn variant={infoOpen ? "primary" : "secondary"} className="h-10 px-3 text-sm" onClick={() => setInfoOpen((o) => !o)}>
          اطلاعات
        </Btn>
      </header>

      {/* اطلاعات فاکتور */}
      {infoOpen && (
        <div className="max-h-[60dvh] flex-none space-y-3 overflow-y-auto border-b border-slate-200 bg-slate-50 p-3">
          <JalaliDateInput label="تاریخ فاکتور" value={invoice.invoice_date} onChange={(v) => session.updateMeta({ invoice_date: v })} />
          <Field label="شرکت پخش" error={companyMissing ? "شرکت این فاکتور حذف شده است؛ شرکت دیگری انتخاب کنید" : null}>
            <select
              className={inputCls}
              value={company ? invoice.company_id : ""}
              onChange={(e) => session.updateMeta({ company_id: e.target.value })}
            >
              {!company && <option value="">— انتخاب شرکت —</option>}
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </Field>
          <Field label="شماره فاکتور">
            <input className={inputCls} value={invoice.invoice_number} onChange={(e) => session.updateMeta({ invoice_number: e.target.value })} />
          </Field>
          <JalaliDateInput label="تاریخ ثبت محموله" value={invoice.received_date} onChange={(v) => session.updateMeta({ received_date: v })} />
          <Btn variant="secondary" className="w-full text-red-600" onClick={() => setConfirmDelete(true)}>
            <Icons.trash width={18} height={18} />
            حذف کامل فاکتور
          </Btn>
        </div>
      )}

      {/* دوربین */}
      <ScannerPanel onRaw={handleRaw} autoStart={autoScan} compact={manualOpen || infoOpen} status={status} />

      {/* نوار ردیف‌ها */}
      <div className="flex h-12 flex-none items-center justify-between border-b border-slate-200 px-3">
        <span className="font-medium">ردیف‌ها ({toLatinDigits(invoice.items.length)})</span>
        <Btn
          variant={manualOpen ? "secondary" : "primary"}
          className="h-9 px-3 text-sm"
          onClick={() => setManualOpen((o) => !o)}
          aria-expanded={manualOpen}
        >
          <Icons.plus width={16} height={16} />
          ردیف دستی
        </Btn>
      </div>

      {manualOpen && <ManualRowForm onAdd={addManual} onClose={() => setManualOpen(false)} productName={productName} />}

      {/* ردیف‌ها */}
      <ItemList
        items={invoice.items}
        products={products}
        highlightId={highlightId}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onMove={onMove}
      />

      {confirmDelete && (
        <ConfirmModal
          title="حذف کامل فاکتور؟"
          message={`فاکتور شماره ${invoice.invoice_number || "—"} (${formatJalali(invoice.invoice_date)}) با ${toLatinDigits(invoice.items.length)} ردیف برای همیشه حذف می‌شود.`}
          confirmText="حذف فاکتور"
          onConfirm={() => void remove()}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  );
}
