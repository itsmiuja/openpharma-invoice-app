import { useState, type FormEvent } from "react";
import { getRepos } from "../core/services";
import { DuplicateCompanyCodeError } from "../core/storage/repositories";
import { newId, type Company } from "../core/models";
import { toLatinDigits, toPersianDigits } from "../core/gtin";
import { useAsync } from "../app/hooks";
import { Btn, ConfirmModal, Icons, inputCls, PageHeader } from "../ui/kit";

interface FormState {
  id: string | null; // null = افزودن
  code: string;
  name: string;
}

export function CompaniesPage() {
  const repos = getRepos();
  const { data: companies, loading, reload } = useAsync(() => repos.companies.list(), []);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<{ company: Company; invoices: number } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const code = toLatinDigits(form.code).trim();
    const name = form.name.trim();
    if (!code) return setError("کد شرکت الزامی است");
    if (!name) return setError("نام شرکت الزامی است");
    try {
      if (form.id) await repos.companies.update({ id: form.id, code, name });
      else await repos.companies.add({ id: newId("co"), code, name });
      setForm(null);
      setError(null);
      reload();
    } catch (err) {
      setError(err instanceof DuplicateCompanyCodeError ? "این کد شرکت قبلاً ثبت شده است" : "ذخیره‌ی شرکت ناموفق بود");
    }
  };

  const askDelete = async (company: Company) => {
    setToDelete({ company, invoices: await repos.invoices.countByCompany(company.id) });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="شرکت‌ها"
        actions={
          !form && (
            <Btn className="h-10 px-3 text-sm" onClick={() => (setForm({ id: null, code: "", name: "" }), setError(null))}>
              <Icons.plus width={16} height={16} />
              شرکت جدید
            </Btn>
          )
        }
      />

      {form && (
        <form onSubmit={submit} className="flex-none space-y-3 border-b border-slate-200 bg-slate-50 p-3" noValidate>
          <h2 className="font-bold">{form.id ? "ویرایش شرکت" : "افزودن شرکت"}</h2>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">کد شرکت</span>
            <input
              autoFocus
              className={inputCls}
              dir="ltr"
              value={form.code}
              onChange={(e) => (setForm({ ...form, code: e.target.value }), setError(null))}
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">نام شرکت</span>
            <input className={inputCls} value={form.name} onChange={(e) => (setForm({ ...form, name: e.target.value }), setError(null))} />
          </label>
          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <Btn type="submit" className="flex-1">
              ذخیره
            </Btn>
            <Btn variant="secondary" className="flex-1" onClick={() => (setForm(null), setError(null))}>
              انصراف
            </Btn>
          </div>
        </form>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3">
        {loading && <p className="py-10 text-center text-slate-500">در حال بارگذاری…</p>}
        {companies && companies.length === 0 && <p className="py-12 text-center text-slate-500">هنوز شرکتی تعریف نشده است.</p>}
        <ul className="flex flex-col gap-2">
          {companies?.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{c.name}</div>
                <div className="text-sm text-slate-500">
                  کد: <span dir="ltr" className="inline-block font-mono">{c.code}</span>
                </div>
              </div>
              <button
                type="button"
                aria-label={`ویرایش ${c.name}`}
                onClick={() => (setForm({ id: c.id, code: c.code, name: c.name }), setError(null))}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 active:bg-slate-100"
              >
                <Icons.pencil />
              </button>
              <button
                type="button"
                aria-label={`حذف ${c.name}`}
                onClick={() => void askDelete(c)}
                className="flex h-11 w-11 items-center justify-center rounded-lg text-red-600 active:bg-red-50"
              >
                <Icons.trash />
              </button>
            </li>
          ))}
        </ul>
      </div>

      {toDelete && (
        <ConfirmModal
          title={`حذف شرکت «${toDelete.company.name}»؟`}
          message={
            toDelete.invoices > 0
              ? `${toPersianDigits(toDelete.invoices)} فاکتور به این شرکت مرتبط است. فاکتورها حذف نمی‌شوند، اما شرکت آن‌ها «حذف‌شده» نمایش داده می‌شود و پیش از ارسال به LAN باید شرکت دیگری برایشان انتخاب کنید.`
              : "این شرکت حذف می‌شود."
          }
          onCancel={() => setToDelete(null)}
          onConfirm={async () => {
            await repos.companies.remove(toDelete.company.id);
            setToDelete(null);
            reload();
          }}
        />
      )}
    </div>
  );
}
