import { useCallback, useEffect, useState } from "react";
import { Btn } from "../../ui/kit";
import { loadStorageSnapshot, requestPersistentStorage, type PartialEstimate, type StorageSnapshot } from "./storageUsage";

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
function formatBytes(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes)) return "قابل اندازه‌گیری نیست";
  if (bytes < 1024 * 1024) return `${numberFormat.format(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  const gb = bytes / (1024 * 1024 * 1024);
  return gb >= 1 ? `${numberFormat.format(gb)} GB (${numberFormat.format(mb)} MB)` : `${numberFormat.format(mb)} MB`;
}
function estimateLabel(value: PartialEstimate): string {
  if (value.bytes == null) return value.note ?? "غیرقابل اندازه‌گیری دقیق";
  return `${formatBytes(value.bytes)}${value.status === "partial" ? " (حداقل تخمینی)" : " (تخمینی)"}`;
}
function imageBytesLabel(value: PartialEstimate): string {
  if (value.bytes == null) return value.note ?? "قابل اندازه‌گیری نیست";
  return `${formatBytes(value.bytes)}${value.status === "partial" ? " (حداقل اندازهٔ Blobها)" : " (اندازهٔ Blobها)"}`;
}

export function StorageSettings() {
  const [snapshot, setSnapshot] = useState<StorageSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [persisting, setPersisting] = useState(false);
  const [persistMessage, setPersistMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setSnapshot(await loadStorageSnapshot());
    } catch {
      setError("خواندن وضعیت حافظه با خطا روبه‌رو شد. می‌توانید دوباره تلاش کنید.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const requestPersistent = async () => {
    setPersisting(true);
    setPersistMessage(null);
    try {
      const granted = await requestPersistentStorage();
      setPersistMessage(granted ? "مرورگر ذخیره‌سازی پایدار را تأیید کرد." : "مرورگر درخواست ذخیره‌سازی پایدار را نپذیرفت.");
      await refresh();
    } catch {
      setPersistMessage("درخواست ذخیره‌سازی پایدار در این مرورگر پشتیبانی نمی‌شود یا ناموفق بود.");
    } finally {
      setPersisting(false);
    }
  };

  const percent = snapshot?.usage != null && snapshot.quota != null && snapshot.quota > 0
    ? Math.min(100, Math.max(0, (snapshot.usage / snapshot.quota) * 100))
    : null;
  const known = snapshot ? [snapshot.indexedDb.bytes, snapshot.cache.bytes, snapshot.localStorage.bytes] : [];
  const breakdownComplete = snapshot?.indexedDb.status === "ok" && snapshot.cache.status === "ok" && snapshot.localStorage.status === "ok";
  const residual = snapshot?.usage != null && breakdownComplete && known.every((value) => value != null)
    ? Math.max(0, snapshot.usage - known.reduce<number>((sum, value) => sum + (value ?? 0), 0))
    : null;

  return (
    <section className="space-y-4" aria-label="تنظیمات حافظه">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-bold">مصرف فضای ذخیره‌سازی</h2><p className="text-sm text-slate-600">آمار مربوط به همین Origin است؛ مقادیر تفکیکی تقریبی هستند.</p></div>
        <Btn variant="secondary" className="h-10 px-3 text-sm" onClick={() => void refresh()} disabled={loading}>{loading ? "در حال محاسبه…" : "به‌روزرسانی"}</Btn>
      </div>

      {loading && <p role="status" className="rounded-lg bg-white p-4 text-sm text-slate-600">در حال محاسبهٔ مصرف حافظه…</p>}
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!loading && snapshot && (
        <>
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" aria-label="مصرف کلی Origin">
            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div><p className="text-xs text-slate-500">Origin فعلی</p><p className="truncate text-xs text-slate-600" dir="ltr">{window.location.origin}</p></div>
              <div><p className="text-xs text-slate-500">مصرف فعلی</p><p className="font-semibold tabular-nums" dir="ltr">{formatBytes(snapshot.usage)}</p></div>
              <div><p className="text-xs text-slate-500">ظرفیت تخمینی</p><p className="font-semibold tabular-nums" dir="ltr">{formatBytes(snapshot.quota)}</p></div>
              <div><p className="text-xs text-slate-500">فضای تقریبی باقی‌مانده</p><p className="font-semibold tabular-nums" dir="ltr">{formatBytes(snapshot.usage != null && snapshot.quota != null ? Math.max(0, snapshot.quota - snapshot.usage) : null)}</p></div>
            </div>
            <div>
              <div className="mb-1 flex justify-between gap-2 text-sm"><span>مصرف ظرفیت</span><span dir="ltr" className="font-semibold tabular-nums">{percent == null ? "غیرقابل محاسبه" : `${numberFormat.format(percent)}%`}</span></div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label="درصد مصرف حافظه" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent ?? 0}>
                <div className="h-full rounded-full bg-teal-600 transition-[width]" style={{ width: `${percent ?? 0}%` }} />
              </div>
            </div>
            <p className="text-xs text-slate-500">آخرین به‌روزرسانی: <time dateTime={snapshot.updatedAt.toISOString()} dir="ltr">{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(snapshot.updatedAt)}</time></p>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 p-3"><h3 className="font-bold">جزئیات تفکیکی (تخمینی)</h3><p className="text-xs leading-5 text-slate-500">روش محاسبه با ظرفیت دقیق تخصیص‌یافتهٔ مرورگر یکسان نیست؛ اختلاف مجموع طبیعی است.</p></div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] text-start text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="px-3 py-2">بخش</th><th className="px-3 py-2">میزان مصرف</th><th className="px-3 py-2">توضیحات</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  <tr><th className="px-3 py-2 font-medium">IndexedDB</th><td className="px-3 py-2 tabular-nums" dir="ltr">{estimateLabel(snapshot.indexedDb)}</td><td className="px-3 py-2 text-xs text-slate-500">فاکتورها، رکوردها و محصولات؛ تخمین ساختاری</td></tr>
                  <tr><th className="px-3 py-2 font-medium">تصاویر فاکتورها</th><td className="px-3 py-2 tabular-nums" dir="ltr">{imageBytesLabel(snapshot.invoiceImages)}</td><td className="px-3 py-2 text-xs text-slate-500">حجم واقعی Blobها؛ زیرمجموعهٔ IndexedDB و در جمع دوباره‌شماری نمی‌شود</td></tr>
                  <tr><th className="px-3 py-2 font-medium">Cache Storage</th><td className="px-3 py-2 tabular-nums" dir="ltr">{estimateLabel(snapshot.cache)}</td><td className="px-3 py-2 text-xs text-slate-500">جمع اندازهٔ بدنهٔ Responseهای کش‌شده</td></tr>
                  <tr><th className="px-3 py-2 font-medium">LocalStorage</th><td className="px-3 py-2 tabular-nums" dir="ltr">{estimateLabel(snapshot.localStorage)}</td><td className="px-3 py-2 text-xs text-slate-500">طول کلیدها و مقادیر متنی، تخمینی</td></tr>
                  <tr><th className="px-3 py-2 font-medium">سایر داده‌های Origin</th><td className="px-3 py-2 tabular-nums" dir="ltr">{residual == null ? "قابل تفکیک دقیق نیست" : `${formatBytes(residual)} (باقیماندهٔ تقریبی)`}</td><td className="px-3 py-2 text-xs text-slate-500">باقیمانده شامل اختلاف روش‌های تخمین نیز می‌شود</td></tr>
                  <tr className="bg-slate-50"><th className="px-3 py-2 font-semibold">مجموع مصرف Origin</th><td className="px-3 py-2 font-semibold tabular-nums" dir="ltr">{formatBytes(snapshot.usage)}</td><td className="px-3 py-2 text-xs text-slate-500">برآورد مستقیم Storage API مرورگر</td></tr>
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
            <h3 className="font-bold">ذخیره‌سازی پایدار مرورگر</h3>
            <p role="status" className="text-sm">{snapshot.persistent == null ? "وضعیت Persistent Storage قابل بررسی نیست؛ API پشتیبانی نمی‌شود." : snapshot.persistent ? "فعال است؛ مرورگر Persistent Storage را تأیید کرده است." : "فعال نیست؛ مرورگر هنوز آن را تأیید نکرده است."}</p>
            {!snapshot.persistent && snapshot.persistentSupported && <Btn className="h-10 px-3 text-sm" disabled={persisting} onClick={() => void requestPersistent()}>{persisting ? "در حال درخواست…" : "درخواست ذخیره‌سازی پایدار"}</Btn>}
            {persistMessage && <p className="text-sm text-slate-600">{persistMessage}</p>}
          </section>
        </>
      )}
    </section>
  );
}
