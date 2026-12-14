import { useRef, useState } from "react";
import { getRepos } from "../core/services";
import { formatJalali } from "../core/dates";
import { toLatinDigits } from "../core/gtin";
import { navigate } from "../app/router";
import { useAsync } from "../app/hooks";
import { ApiError, buildInvoicePayload, createServerApi } from "../core/api/serverApi";
import { Btn, Icons, PageHeader } from "../ui/kit";

export function HistoryPage() {
  const repos = getRepos();
  const { data, loading, error } = useAsync(async () => {
    const [invoices, companies] = await Promise.all([repos.invoices.list(), repos.companies.list()]);
    return { invoices, companies, companyMap: new Map(companies.map((c) => [c.id, c])) };
  }, []);
  const inFlight = useRef(new Set<string>());
  const [sending, setSending] = useState<Set<string>>(() => new Set());
  const [messages, setMessages] = useState<Record<string, { ok: boolean; text: string }>>({});

  const sendInvoice = async (id: string) => {
    if (inFlight.current.has(id)) return;
    const invoice = data?.invoices.find((entry) => entry.id === id);
    const company = invoice && data?.companyMap.get(invoice.company_id);
    if (!invoice || !invoice.invoice_number.trim() || !company) {
      setMessages((current) => ({ ...current, [id]: { ok: false, text: "برای ارسال، شماره فاکتور و شرکت معتبر لازم است" } }));
      return;
    }
    inFlight.current.add(id);
    setSending((current) => new Set(current).add(id));
    setMessages((current) => ({ ...current, [id]: { ok: true, text: "در حال ارسال…" } }));
    try {
      // دریافت مجدد بر اساس شناسه، مستقل از صفحه/ردیف‌های قابل مشاهده است.
      const latest = await repos.invoices.get(id);
      if (!latest) throw new Error("فاکتور دیگر در حافظه‌ی محلی موجود نیست");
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
        {data && data.invoices.length === 0 && (
          <div className="py-16 text-center text-slate-500"><p>هنوز فاکتوری ثبت نشده است.</p><p className="mt-1 text-sm">با دکمه‌ی «فاکتور جدید» شروع کنید.</p></div>
        )}
        <ul className="flex flex-col gap-2">
          {data?.invoices.map((inv) => {
            const message = messages[inv.id];
            return (
              <li key={inv.id} className="rounded-xl border border-slate-200 bg-white p-3">
                <button type="button" onClick={() => navigate(`/invoice/${inv.id}`)} className="w-full text-start active:bg-slate-50">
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
                <div className="mt-3 border-t border-slate-100 pt-2">
                  <Btn className="h-10 w-full" disabled={sending.has(inv.id)} onClick={() => void sendInvoice(inv.id)}>
                    <Icons.send width={17} height={17} />
                    {sending.has(inv.id) ? "در حال ارسال…" : "ارسال به LAN"}
                  </Btn>
                  {message && <p role="status" className={`mt-2 text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex-none border-t border-slate-200 bg-white p-2">
        <Btn className="h-12 w-full" onClick={() => navigate("/invoice/new")}><Icons.plus width={20} height={20} />فاکتور جدید</Btn>
      </div>
    </div>
  );
}
