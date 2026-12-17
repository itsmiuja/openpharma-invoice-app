import { useState, type FormEvent } from "react";
import { getRepos } from "../core/services";
import { createInvoice } from "../core/invoice/invoiceOps";
import { todayISO } from "../core/dates";
import { navigate } from "../app/router";
import { useAsync } from "../app/hooks";
import { Btn, Field, Icons, inputCls } from "../ui/kit";
import { JalaliDateInput } from "../ui/JalaliDateInput";

export function NewInvoicePage() {
  const repos = getRepos();
  const { data: companies, loading } = useAsync(() => repos.companies.list(), []);
  const [invoiceDate, setInvoiceDate] = useState(todayISO());
  const [receivedDate, setReceivedDate] = useState(todayISO());
  const [companyId, setCompanyId] = useState("");
  const [number, setNumber] = useState("");
  const [errors, setErrors] = useState<{ company?: string; number?: string }>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (!companyId) errs.company = "شرکت را انتخاب کنید";
    if (!number.trim()) errs.number = "شماره فاکتور الزامی است";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const inv = createInvoice({
        invoice_date: invoiceDate,
        received_date: receivedDate,
        company_id: companyId,
        invoice_number: number.trim(),
      });
      await repos.invoices.put(inv);
      navigate(`/invoice/${inv.id}?scan=1`, { replace: true });
    } catch {
      setSaveError("ذخیره‌ی فاکتور ناموفق بود");
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="flex h-14 flex-none items-center gap-2 border-b border-slate-200 px-2">
        <button type="button" aria-label="بازگشت" onClick={() => navigate("/")} className="flex h-11 w-11 items-center justify-center rounded-lg active:bg-slate-100">
          <Icons.back />
        </button>
        <h1 className="text-lg font-bold">فاکتور جدید</h1>
      </header>

      <form onSubmit={submit} className="flex-1 space-y-4 p-4" noValidate>
        <JalaliDateInput label="تاریخ فاکتور" value={invoiceDate} onChange={setInvoiceDate} />

        <Field label="شرکت پخش" error={errors.company}>
          <select
            className={inputCls}
            value={companyId}
            onChange={(e) => {
              setCompanyId(e.target.value);
              setErrors((x) => ({ ...x, company: undefined }));
            }}
          >
            <option value="">— انتخاب شرکت —</option>
            {companies?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
        </Field>
        {!loading && companies?.length === 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            هنوز شرکتی تعریف نشده است.{" "}
            <button type="button" className="font-bold underline" onClick={() => navigate("/companies/manage")}>
              افزودن شرکت
            </button>
          </p>
        )}

        <Field label="شماره فاکتور" error={errors.number}>
          <input
            className={inputCls}
            value={number}
            autoComplete="off"
            onChange={(e) => {
              setNumber(e.target.value);
              setErrors((x) => ({ ...x, number: undefined }));
            }}
          />
        </Field>

        <JalaliDateInput label="تاریخ ثبت محموله" value={receivedDate} onChange={setReceivedDate} />

        {saveError && <p className="text-sm text-red-600">{saveError}</p>}
        <Btn type="submit" className="h-12 w-full" disabled={busy}>
          <Icons.camera width={20} height={20} />
          ایجاد فاکتور و شروع اسکن
        </Btn>
      </form>
    </div>
  );
}
