import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { getRepos } from "../core/services";
import { InvoiceSession } from "../core/invoice/invoiceSession";
import { ScanProcessor } from "../core/scan/scanProcessor";
import { defaultParser } from "../core/parser";
import { feedback } from "../core/feedback";
import { toLatinDigits } from "../core/gtin";
import { normalizeGtin } from "../core/gtin";
import { executeQuery, type QueryRow } from "../core/referenceDb/referenceDb";
import { navigate } from "../app/router";
import { useAsync, useProductMap } from "../app/hooks";
import { cn } from "../utils/cn";
import { Btn, Icons } from "../ui/kit";
import { ScannerPanel, type ScanStatus } from "../ui/ScannerPanel";
import { ManualRowForm } from "../ui/ManualRowForm";
import { ItemList, type ItemProductLookup } from "../ui/ItemList";

export function InvoicePage({ id, autoScan }: { id: string; autoScan: boolean }) {
  const [session, setSession] = useState<InvoiceSession | null>(null);
  const [missing, setMissing] = useState(false);
  const [deletedElsewhere, setDeletedElsewhere] = useState(false);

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

  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel("openpharma-invoices");
    channel.onmessage = (event: MessageEvent) => {
      if (event.data?.type === "deleting" && event.data.id === id) {
        session?.markDeleted();
        setDeletedElsewhere(true);
        void session?.flush().finally(() => channel.postMessage({ type: "ready", id }));
      }
    };
    return () => channel.close();
  }, [id, session]);

  if (missing || deletedElsewhere)
    return (
      <div className="p-6 text-center">
        <p className="mb-4">فاکتور پیدا نشد.</p>
        <Btn onClick={() => navigate("/")}>بازگشت به فهرست فاکتورها</Btn>
      </div>
    );
  if (!session) return <div className="p-6 text-center text-slate-500">در حال بارگذاری…</div>;
  return <InvoiceEditor key={id} session={session} autoScan={autoScan} />;
}

function productNames(rows: QueryRow[]): ItemProductLookup {
  const names = new Set<string>();
  for (const row of rows) {
    const faName = row.fa_brand_name == null ? "" : String(row.fa_brand_name).trim();
    const enName = row.en_brand_name == null ? "" : String(row.en_brand_name).trim();
    const name = faName || enName;
    if (name) names.add(name);
  }
  return names.size ? { status: "found", names: [...names] } : { status: "not-found", names: [] };
}

function InvoiceEditor({ session, autoScan }: { session: InvoiceSession; autoScan: boolean }) {
  const repos = getRepos();
  const invoice = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const saveState = useSyncExternalStore(session.subscribe, session.getSaveState);
  const { data: companies = [] } = useAsync(() => repos.companies.list(), []);
  const products = useProductMap();
  const [referenceProducts, setReferenceProducts] = useState<Map<string, ItemProductLookup>>(new Map());
  const referenceProductCache = useRef(new Map<string, Promise<ItemProductLookup>>());

  useEffect(() => {
    const gtins = new Set(invoice.items.map((item) => item.gtin));
    for (const gtin of gtins) {
      if (referenceProductCache.current.has(gtin)) continue;

      setReferenceProducts((current) => new Map(current).set(gtin, { status: "loading", names: [] }));
      const lookup = executeQuery(
        "SELECT DISTINCT fa_brand_name, en_brand_name FROM products WHERE CAST(gtin AS TEXT) = ?",
        [gtin],
      ).then(
        productNames,
        (error: unknown): ItemProductLookup => ({
          status: "error",
          names: [],
          error: error instanceof Error ? error.message : "خطا در دسترسی به پایگاه داده مرجع",
        }),
      );
      referenceProductCache.current.set(gtin, lookup);
      void lookup.then((result) => {
        setReferenceProducts((current) => new Map(current).set(gtin, result));
      });
    }
  }, [invoice.items]);

  const [manualOpen, setManualOpen] = useState(false);
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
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
  const onQuantityChange = useCallback((id: string, quantity: number) => session.setItemQuantity(id, quantity), [session]);
  const productName = useCallback((g: string) => products.get(normalizeGtin(g)), [products]);

  const company = companies.find((c) => c.id === invoice.company_id);
  const companyMissing = companies.length > 0 && !company;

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
      </header>

      {/* دوربین */}
      <ScannerPanel onRaw={handleRaw} autoStart={autoScan} compact={manualOpen} status={status} />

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
        lookups={referenceProducts}
        highlightId={highlightId}
        onUpdate={onUpdate}
        onRemove={onRemove}
        onQuantityChange={onQuantityChange}
      />
    </div>
  );
}
