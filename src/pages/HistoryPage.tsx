import { getRepos } from "../core/services";
import { formatJalali } from "../core/dates";
import { toPersianDigits } from "../core/gtin";
import { navigate } from "../app/router";
import { useAsync } from "../app/hooks";
import { Btn, Icons, PageHeader } from "../ui/kit";

export function HistoryPage() {
  const repos = getRepos();
  const { data, loading, error } = useAsync(async () => {
    const [invoices, companies] = await Promise.all([repos.invoices.list(), repos.companies.list()]);
    return { invoices, names: new Map(companies.map((c) => [c.id, c.name])) };
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="فاکتورها" />
      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3">
        {loading && <p className="py-10 text-center text-slate-500">در حال بارگذاری…</p>}
        {error && <p className="py-10 text-center text-red-600">خطا در خواندن حافظه‌ی محلی: {error.message}</p>}
        {data && data.invoices.length === 0 && (
          <div className="py-16 text-center text-slate-500">
            <p>هنوز فاکتوری ثبت نشده است.</p>
            <p className="mt-1 text-sm">با دکمه‌ی «فاکتور جدید» شروع کنید.</p>
          </div>
        )}
        <ul className="flex flex-col gap-2">
          {data?.invoices.map((inv) => (
            <li key={inv.id}>
              <button
                type="button"
                onClick={() => navigate(`/invoice/${inv.id}`)}
                className="w-full rounded-xl border border-slate-200 bg-white p-3 text-start active:bg-slate-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-bold">{data.names.get(inv.company_id) ?? "شرکت حذف‌شده"}</span>
                  <span className="flex-none rounded-md bg-teal-50 px-2 py-0.5 text-sm text-teal-800">
                    {toPersianDigits(inv.items.length)} ردیف
                  </span>
                </div>
                <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-xs text-slate-500">شماره فاکتور</dt>
                    <dd className="truncate">{toPersianDigits(inv.invoice_number) || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">تاریخ فاکتور</dt>
                    <dd>{formatJalali(inv.invoice_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">ثبت محموله</dt>
                    <dd>{formatJalali(inv.received_date)}</dd>
                  </div>
                </dl>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex-none border-t border-slate-200 bg-white p-2">
        <Btn className="h-12 w-full" onClick={() => navigate("/invoice/new")}>
          <Icons.plus width={20} height={20} />
          فاکتور جدید
        </Btn>
      </div>
    </div>
  );
}
