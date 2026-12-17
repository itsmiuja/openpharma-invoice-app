import { useCallback, useEffect, useState } from "react";
import { Btn } from "../../ui/kit";
import { getDatabaseStatus, referenceDatabase, type ReferenceDatabaseStatus } from "../../core/referenceDb/referenceDb";

const formatBytes = (bytes?: number) => {
  if (bytes == null || !Number.isFinite(bytes)) return "—";
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
};
const installedDate = (value?: string | number) => value ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)) : "—";

export function ReferenceDatabaseSettings() {
  const [status, setStatus] = useState<ReferenceDatabaseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const inputId = "reference-database-zip";

  const refresh = useCallback(async () => {
    setLoading(true);
    setStatus(await getDatabaseStatus());
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const install = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setProgress(1);
    setMessage(null);
    try {
      if (navigator.storage?.persist) void navigator.storage.persist().catch(() => false);
      const result = await referenceDatabase.install(file, setProgress);
      setMessage({ ok: true, text: `دیتابیس معتبر نصب شد؛ ${result.productCount.toLocaleString("fa-IR")} محصول یافت شد.` });
      await refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "پردازش ZIP یا نصب دیتابیس ناموفق بود؛ دیتابیس قبلی حفظ شد." });
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const ready = status?.status === "installed";
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="پایگاه داده مرجع">
    <div><h2 className="font-bold">پایگاه داده مرجع SQLite</h2><p className="mt-1 text-sm leading-6 text-slate-600">فایل ZIP در همین مرورگر استخراج و در فضای OPFS ذخیره می‌شود. دیتابیس فقط‌خواندنی است و به سرور ارسال نمی‌شود.</p></div>
    <dl className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-3">
      <div><dt className="text-xs text-slate-500">وضعیت</dt><dd className={ready ? "font-medium text-emerald-700" : status?.status === "error" ? "font-medium text-red-700" : "font-medium text-slate-700"}>{loading ? "در حال بررسی…" : ready ? "آماده" : status?.status === "error" ? "خطا / پشتیبانی‌نشده" : "نصب نشده"}</dd></div>
      <div><dt className="text-xs text-slate-500">فایل بارگذاری‌شده</dt><dd className="break-all font-medium">{status?.sourceName ?? "—"}</dd></div>
      <div><dt className="text-xs text-slate-500">حجم دیتابیس</dt><dd dir="ltr" className="text-start font-medium">{formatBytes(status?.size)}</dd></div>
      <div><dt className="text-xs text-slate-500">تعداد محصولات</dt><dd className="font-medium">{status?.productCount?.toLocaleString("fa-IR") ?? "—"}</dd></div>
      <div><dt className="text-xs text-slate-500">اتصال SQLite</dt><dd className={status?.connected ? "font-medium text-emerald-700" : "font-medium text-slate-600"}>{status?.connected ? `متصل (${status.sqliteVersion ?? "SQLite"})` : ready ? "قطع؛ با درخواست باز می‌شود" : "—"}</dd></div>
      <div><dt className="text-xs text-slate-500">تاریخ نصب</dt><dd className="font-medium">{installedDate(status?.installedAt ?? status?.lastModified)}</dd></div>
    </dl>
    {status?.error && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800">{status.error}</p>}
    {message && <p role={message.ok ? "status" : "alert"} className={`rounded-lg p-3 text-sm leading-6 ${message.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{message.text}</p>}
    {busy && <div><div className="mb-1 flex justify-between text-xs text-slate-600"><span>استخراج و اعتبارسنجی در Worker…</span><span dir="ltr">{progress}%</span></div><div role="progressbar" aria-label="پیشرفت نصب دیتابیس" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-teal-600 transition-[width]" style={{ width: `${progress}%` }} /></div></div>}
    <input id={inputId} className="sr-only" type="file" accept=".zip,application/zip" aria-label="انتخاب فایل ZIP دیتابیس مرجع" disabled={busy} onChange={(event) => { void install(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }} />
    <div className="flex flex-wrap items-center gap-2"><label htmlFor={inputId} className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-teal-700 px-3 text-sm font-medium text-white hover:bg-teal-800 ${busy ? "pointer-events-none opacity-50" : ""}`}>{busy ? "در حال پردازش…" : ready ? "جایگزینی دیتابیس ZIP" : "انتخاب دیتابیس ZIP"}</label><Btn variant="secondary" className="h-10 px-3 text-sm" onClick={() => void refresh()} disabled={loading || busy}>{loading ? "در حال بررسی…" : "به‌روزرسانی وضعیت"}</Btn></div>
    <p className="text-xs leading-5 text-slate-500">برای OPFS در محیط تولید، HTTPS و هدرهای Cross-Origin-Opener-Policy: same-origin و Cross-Origin-Embedder-Policy: require-corp لازم‌اند. فایل باید شامل دقیقاً یک دیتابیس با پسوند sqlite/sqlite3/db باشد.</p>
  </section>;
}
