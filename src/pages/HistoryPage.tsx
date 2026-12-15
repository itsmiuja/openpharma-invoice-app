import { useRef, useState } from "react";
import type { Company, Invoice } from "../core/models";
import { getRepos } from "../core/services";
import { formatJalali } from "../core/dates";
import { toLatinDigits } from "../core/gtin";
import { navigate } from "../app/router";
import { useAsync } from "../app/hooks";
import { ApiError, buildInvoicePayload, createServerApi } from "../core/api/serverApi";
import { Btn, ConfirmModal, Field, Icons, PageHeader, inputCls } from "../ui/kit";
import { JalaliDateInput } from "../ui/JalaliDateInput";

export function HistoryPage() {
  const repos = getRepos();
  const { data, loading, error, reload } = useAsync(async () => {
    const [invoices, companies] = await Promise.all([repos.invoices.list(), repos.companies.list()]);
    const imageCounts = await Promise.all(invoices.map(async (invoice) => [invoice.id, await repos.invoiceImages.countByInvoice(invoice.id)] as const));
    return { invoices, companies, companyMap: new Map(companies.map((c) => [c.id, c])), imageCounts: new Map(imageCounts) };
  }, []);
  const inFlight = useRef(new Set<string>());
  const [sending, setSending] = useState<Set<string>>(() => new Set());
  const [messages, setMessages] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
  const [managing, setManaging] = useState<{ invoice: Invoice; imageCount: number } | null>(null);
  const [deleting, setDeleting] = useState<{ invoice: Invoice; imageCount: number; busy: boolean; error?: string } | null>(null);
  const deleteInFlight = useRef(false);

  const confirmDeleteInvoice = async () => {
    if (!deleting || deleteInFlight.current) return;
    deleteInFlight.current = true;
    setDeleting({ ...deleting, busy: true, error: undefined });
    try {
      await removeInvoiceById(deleting.invoice.id);
      setOpenInvoiceId((current) => current === deleting.invoice.id ? null : current);
      setDeleting(null);
      reload();
    } catch (e) {
      setDeleting((current) => current ? { ...current, busy: false, error: e instanceof Error ? e.message : "حذف فاکتور ناموفق بود" } : null);
    } finally {
      deleteInFlight.current = false;
    }
  };

  const sendInvoice = async (id: string) => {
    if (inFlight.current.has(id)) return;
    const company = data?.companyMap.get(data.invoices.find((entry) => entry.id === id)?.company_id ?? "");
    if (!company) {
      setMessages((current) => ({ ...current, [id]: { ok: false, text: "برای ارسال، شماره فاکتور و شرکت معتبر لازم است" } }));
      return;
    }
    inFlight.current.add(id);
    setSending((current) => new Set(current).add(id));
    setMessages((current) => ({ ...current, [id]: { ok: true, text: "در حال ارسال…" } }));
    try {
      const latest = await repos.invoices.get(id);
      if (!latest) throw new Error("فاکتور دیگر در حافظه‌ی محلی موجود نیست");
      if (!latest.invoice_number.trim()) throw new Error("برای ارسال، شماره فاکتور معتبر لازم است");
      const lan = await repos.settings.getLan();
      const result = await createServerApi(lan).sendInvoice(buildInvoicePayload(latest, company));
      setMessages((current) => ({ ...current, [id]: { ok: true, text: `${result.message} (${toLatinDigits(latest.items.length)} ردیف)` } }));
    } catch (e) {
      setMessages((current) => ({ ...current, [id]: { ok: false, text: e instanceof ApiError ? e.message : e instanceof Error ? e.message : "ارسال ناموفق بود: خطای نامشخص" } }));
    } finally {
      inFlight.current.delete(id);
      setSending((current) => { const next = new Set(current); next.delete(id); return next; });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="فاکتورها" />
      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3">
        {loading && <p className="py-10 text-center text-slate-500">در حال بارگذاری…</p>}
        {error && <p className="py-10 text-center text-red-600">خطا در خواندن حافظه‌ی محلی: {error.message}</p>}
        {data && data.invoices.length === 0 && <div className="py-16 text-center text-slate-500"><p>هنوز فاکتوری ثبت نشده است.</p><p className="mt-1 text-sm">با دکمه‌ی «فاکتور جدید» شروع کنید.</p></div>}
        <ul className="flex flex-col gap-2">
          {data?.invoices.map((inv) => (
            <li key={inv.id} className="rounded-xl border border-slate-200 bg-white p-3">
              <button
                type="button"
                aria-label={`${openInvoiceId === inv.id ? "بستن" : "بازکردن"} ابزارهای فاکتور ${toLatinDigits(inv.invoice_number) || "بدون شماره"}`}
                aria-expanded={openInvoiceId === inv.id}
                aria-controls={`invoice-tools-${inv.id}`}
                onClick={() => setOpenInvoiceId((current) => current === inv.id ? null : inv.id)}
                className="w-full text-start active:bg-slate-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{data.companyMap.get(inv.company_id)?.name ?? "شرکت حذف‌شده"}</span>
                  <span className="flex-none rounded-md bg-teal-50 px-2 py-0.5 text-sm text-teal-800">{toLatinDigits(inv.items.length)} ردیف</span>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div><dt className="text-xs text-slate-500">شماره فاکتور</dt><dd className="truncate">{toLatinDigits(inv.invoice_number) || "—"}</dd></div>
                  <div><dt className="text-xs text-slate-500">تاریخ فاکتور</dt><dd>{formatJalali(inv.invoice_date)}</dd></div>
                  <div><dt className="text-xs text-slate-500">ثبت محموله</dt><dd>{formatJalali(inv.received_date)}</dd></div>
                </dl>
              </button>
              {(() => {
                const isOpen = openInvoiceId === inv.id;
                const tools = [
                  { label: "گالری تصاویر", icon: <Icons.camera width={19} height={19} />, run: () => navigate(`/invoice/${inv.id}/gallery`) },
                  { label: "ارسال به LAN", icon: <Icons.send width={19} height={19} />, run: () => void sendInvoice(inv.id), disabled: sending.has(inv.id) },
                  { label: "مدیریت فاکتور", icon: <Icons.info width={19} height={19} />, run: () => setManaging({ invoice: inv, imageCount: data.imageCounts.get(inv.id) ?? 0 }) },
                  { label: "اسکن بارکدها", icon: <Icons.barcode width={19} height={19} />, run: () => navigate(`/invoice/${inv.id}`) },
                  { label: "حذف فاکتور", icon: <Icons.trash width={19} height={19} />, run: () => setDeleting({ invoice: inv, imageCount: data.imageCounts.get(inv.id) ?? 0, busy: false }), danger: true },
                ];
                return <div
                  id={`invoice-tools-${inv.id}`}
                  role="group"
                  aria-label={`ابزارهای فاکتور ${toLatinDigits(inv.invoice_number) || "بدون شماره"}`}
                  aria-hidden={!isOpen}
                  onClick={(event) => event.stopPropagation()}
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none ${isOpen ? "mt-3 grid-rows-[1fr] border-t border-slate-100 pt-2 opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="flex flex-wrap items-center gap-2">
                      {tools.map((tool) => <button
                        key={tool.label}
                        type="button"
                        aria-label={tool.label}
                        title={tool.label}
                        tabIndex={isOpen ? 0 : -1}
                        disabled={!isOpen || tool.disabled}
                        onClick={(event) => { event.stopPropagation(); tool.run(); }}
                        className={`flex h-11 w-11 flex-none items-center justify-center rounded-lg border bg-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 ${tool.danger ? "border-red-200 text-red-700 hover:border-red-300 hover:bg-red-50 hover:text-red-800 active:bg-red-100 focus-visible:ring-red-600 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950" : "border-slate-200 text-slate-700 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 active:bg-teal-100 focus-visible:ring-teal-600"}`}
                      >{tool.icon}</button>)}
                    </div>
                  </div>
                </div>;
              })()}
              {messages[inv.id] && <p role="status" className={`mt-2 text-sm ${messages[inv.id].ok ? "text-emerald-700" : "text-red-700"}`}>{messages[inv.id].text}</p>}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex-none border-t border-slate-200 bg-white p-2">
        <Btn className="h-12 w-full" onClick={() => navigate("/invoice/new")}><Icons.plus width={20} height={20} />فاکتور جدید</Btn>
      </div>
      {managing && <ManageInvoiceModal invoice={managing.invoice} companies={data?.companies ?? []} onClose={() => setManaging(null)} onSaved={() => { setManaging(null); reload(); }} />}
      {deleting && <ConfirmModal
        title="تأیید حذف فاکتور"
        message={`فاکتور ${toLatinDigits(deleting.invoice.invoice_number) || "—"} متعلق به ${data?.companyMap.get(deleting.invoice.company_id)?.name ?? "شرکت حذف‌شده"} و تمام ${toLatinDigits(deleting.invoice.items.length)} ردیف آن برای همیشه حذف می‌شوند. ${toLatinDigits(deleting.imageCount)} تصویر وابسته نیز حذف خواهند شد. این عملیات قابل بازگشت نیست.`}
        confirmText={deleting.busy ? "در حال حذف…" : "حذف فاکتور و ردیف‌ها"}
        onConfirm={() => void confirmDeleteInvoice()}
        onCancel={() => { if (!deleting.busy) setDeleting(null); }}
      />}
      {deleting?.error && <div role="alert" className="fixed inset-x-4 bottom-4 z-[60] rounded-lg bg-red-50 p-3 text-sm text-red-800 shadow-lg">{deleting.error}</div>}
    </div>
  );
}

async function removeInvoiceById(invoiceId: string): Promise<void> {
  const repos = getRepos();
  if (typeof BroadcastChannel !== "undefined") {
    const channel = new BroadcastChannel("openpharma-invoices");
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 150);
      channel.onmessage = (event: MessageEvent) => {
        if (event.data?.type === "ready" && event.data.id === invoiceId) {
          clearTimeout(timeout);
          resolve();
        }
      };
      channel.postMessage({ type: "deleting", id: invoiceId });
    });
    channel.close();
  }
  await repos.invoices.remove(invoiceId);
}

function ManageInvoiceModal({ invoice, companies, onClose, onSaved }: { invoice: Invoice; companies: Company[]; onClose: () => void; onSaved: () => void }) {
  const repos = getRepos();
  const [invoiceNumber, setInvoiceNumber] = useState(invoice.invoice_number);
  const [invoiceDate, setInvoiceDate] = useState(invoice.invoice_date);
  const [receivedDate, setReceivedDate] = useState(invoice.received_date);
  const [companyId, setCompanyId] = useState(invoice.company_id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true); setError(null);
    try {
      const latest = await repos.invoices.get(invoice.id);
      if (!latest) throw new Error("این فاکتور دیگر وجود ندارد");
      await repos.invoices.put({ ...latest, invoice_number: invoiceNumber, invoice_date: invoiceDate, received_date: receivedDate, company_id: companyId, updated_at: Date.now() });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "ذخیره تغییرات ناموفق بود"); }
    finally { setBusy(false); }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-slate-950/45 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="manage-invoice-title">
      <section className="modal-surface my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 shadow-xl">
        <h2 id="manage-invoice-title" className="mb-4 text-lg font-bold">مدیریت فاکتور {toLatinDigits(invoice.invoice_number) || "—"}</h2>
        <div className="space-y-3">
          <JalaliDateInput label="تاریخ فاکتور" value={invoiceDate} onChange={setInvoiceDate} />
          <Field label="شرکت پخش"><select className={inputCls} value={companyId} onChange={(event) => setCompanyId(event.target.value)}><option value="">— انتخاب شرکت —</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name} ({company.code})</option>)}</select></Field>
          <Field label="شماره فاکتور"><input className={inputCls} value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} /></Field>
          <JalaliDateInput label="تاریخ ثبت محموله" value={receivedDate} onChange={setReceivedDate} />
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Btn disabled={busy || !companyId} onClick={() => void save()}>ذخیره</Btn>
            <Btn variant="secondary" disabled={busy} onClick={onClose}>لغو</Btn>
          </div>
        </div>
      </section>
    </div>
  );
}
