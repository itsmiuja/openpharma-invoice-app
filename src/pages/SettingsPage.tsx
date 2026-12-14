import { useEffect, useState } from "react";
import { getRepos } from "../core/services";
import { DEFAULT_LAN_SETTINGS, type LanSettings } from "../core/models";
import { ApiError, buildBaseUrl, createServerApi, validateLanSettings } from "../core/api/serverApi";
import { toLatinDigits, toPersianDigits } from "../core/gtin";
import { useAsync } from "../app/hooks";
import { Btn, Field, inputCls, PageHeader } from "../ui/kit";

export function SettingsPage() {
  const repos = getRepos();
  const [lan, setLan] = useState<LanSettings>(DEFAULT_LAN_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: products } = useAsync(() => repos.products.list(), []);

  useEffect(() => {
    repos.settings.getLan().then((s) => {
      setLan(s);
      setLoaded(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    const errs = validateLanSettings(lan);
    setErrors(errs);
    if (errs.length) return setMsg(null);
    const clean = { ...lan, host: lan.host.trim(), port: lan.port.trim() };
    await repos.settings.setLan(clean);
    setLan(clean);
    setMsg({ tone: "ok", text: "تنظیمات ذخیره شد" });
  };

  const test = async () => {
    const errs = validateLanSettings(lan);
    setErrors(errs);
    if (errs.length) return;
    setTesting(true);
    setMsg(null);
    try {
      const list = await createServerApi(lan).getCompanies();
      setMsg({ tone: "ok", text: `اتصال برقرار است (${toPersianDigits(list.length)} شرکت دریافت شد؛ ذخیره نشد)` });
    } catch (e) {
      setMsg({ tone: "error", text: e instanceof ApiError ? e.message : "اتصال ناموفق بود" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="تنظیمات" />
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-slate-100 p-3">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
          <h2 className="font-bold">اتصال به سرور LAN</h2>
          <Field label="IP Address">
            <input
              className={inputCls}
              dir="ltr"
              inputMode="decimal"
              placeholder="192.168.1.100"
              value={lan.host}
              disabled={!loaded}
              onChange={(e) => setLan({ ...lan, host: toLatinDigits(e.target.value) })}
            />
          </Field>
          <div className="grid grid-cols-[1fr_1fr] gap-2">
            <Field label="Port">
              <input
                className={inputCls}
                dir="ltr"
                inputMode="numeric"
                placeholder="8080"
                value={lan.port}
                disabled={!loaded}
                onChange={(e) => setLan({ ...lan, port: toLatinDigits(e.target.value) })}
              />
            </Field>
            <Field label="پروتکل">
              <select
                className={inputCls}
                value={lan.protocol}
                onChange={(e) => setLan({ ...lan, protocol: e.target.value as LanSettings["protocol"] })}
              >
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
              </select>
            </Field>
          </div>
          {lan.host && lan.port && (
            <p className="text-xs text-slate-500" dir="ltr">
              {buildBaseUrl(lan)}
            </p>
          )}
          {errors.map((e) => (
            <p key={e} className="text-sm text-red-600">
              {e}
            </p>
          ))}
          {msg && (
            <p className={msg.tone === "ok" ? "text-sm text-emerald-700" : "text-sm leading-6 text-red-600"} role="status">
              {msg.text}
            </p>
          )}
          <div className="flex gap-2">
            <Btn className="flex-1" onClick={() => void save()}>
              ذخیره
            </Btn>
            <Btn variant="secondary" className="flex-1" onClick={() => void test()} disabled={testing}>
              {testing ? "در حال تست…" : "تست اتصال"}
            </Btn>
          </div>
          <p className="rounded-lg bg-slate-50 p-2 text-xs leading-6 text-slate-600">
            دوربین فقط روی HTTPS کار می‌کند. اگر برنامه با HTTPS باز شده باشد، مرورگر درخواست به سرور HTTP را مسدود می‌کند
            (Mixed Content)؛ در این حالت سرور LAN هم باید با HTTPS و گواهی معتبر اجرا شود و CORS برای آدرس این برنامه مجاز باشد.
          </p>
        </section>

        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <h2 className="font-bold">محصولات</h2>
          <p className="text-sm text-slate-600">
            فهرست محصولات فقط‌خواندنی است و در آینده از سرور LAN دریافت می‌شود. تعداد فعلی: {toPersianDigits(products?.length ?? 0)}
          </p>
          {products && products.length > 0 && (
            <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">
              {products.slice(0, 200).map((p) => (
                <li key={p.gtin} className="flex justify-between gap-2 p-2">
                  <span>{p.name_fa}</span>
                  <span dir="ltr" className="font-mono text-slate-500">
                    {p.gtin}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6 text-slate-600">
          <h2 className="mb-1 font-bold text-slate-900">حریم خصوصی</h2>
          تصویر دوربین فقط روی همین گوشی پردازش می‌شود و هیچ‌گاه ارسال نمی‌شود. فاکتورها در حافظه‌ی محلی مرورگر (IndexedDB) ذخیره می‌شوند.
        </section>
      </div>
    </div>
  );
}
