import { useEffect, useState, type ComponentType } from "react";
import { getRepos } from "../core/services";
import { DEFAULT_LAN_SETTINGS, type LanSettings } from "../core/models";
import { ApiError, buildBaseUrl, createServerApi, validateLanSettings } from "../core/api/serverApi";
import { toLatinDigits } from "../core/gtin";
import { useAsync } from "../app/hooks";
import { Btn, Field, inputCls, PageHeader } from "../ui/kit";
import { StorageSettings } from "./settings/StorageSettings";
import { ReferenceDatabaseSettings } from "./settings/ReferenceDatabaseSettings";
import { useTheme, type Theme } from "../app/theme";

type SettingsCategory = { id: string; title: string; description: string; Page: ComponentType };

// Add new settings categories here; the shared page shell and navigation remain unchanged.
const SETTINGS_CATEGORIES: SettingsCategory[] = [
  { id: "communications", title: "ارتباطات", description: "اتصال به سامانه‌ها و سرویس‌های خارجی", Page: CommunicationsSettings },
  { id: "storage", title: "حافظه", description: "مصرف فضای ذخیره‌سازی این Origin و وضعیت ماندگاری", Page: StorageSettings },
  { id: "reference-db", title: "پایگاه مرجع", description: "نصب و مدیریت پایگاه دادهٔ مرجع SQLite", Page: ReferenceDatabaseSettings },
  { id: "interface", title: "رابط کاربری", description: "انتخاب ظاهر روشن یا تاریک برنامه", Page: InterfaceSettings },
];

export function SettingsPage() {
  const [activeCategory, setActiveCategory] = useState(SETTINGS_CATEGORIES[0].id);
  const selected = SETTINGS_CATEGORIES.find((category) => category.id === activeCategory) ?? SETTINGS_CATEGORIES[0];
  const ActivePage = selected.Page;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="تنظیمات" />
      <div className="min-h-0 flex-1 overflow-y-auto bg-slate-100 p-3 sm:p-4">
        <nav aria-label="دسته‌بندی تنظیمات" className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {SETTINGS_CATEGORIES.map((category) => (
            <button key={category.id} type="button" aria-pressed={activeCategory === category.id} onClick={() => setActiveCategory(category.id)}
              className={`min-w-0 rounded-xl border p-3 text-start transition-colors ${activeCategory === category.id ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
              <span className="block font-semibold">{category.title}</span>
              <span className="mt-1 block text-xs leading-5 text-slate-500">{category.description}</span>
            </button>
          ))}
        </nav>
        <ActivePage />
      </div>
    </div>
  );
}

function InterfaceSettings() {
  const { theme, setTheme } = useTheme();
  const options: { value: Theme; title: string; description: string }[] = [
    { value: "light", title: "روشن", description: "پس‌زمینهٔ روشن و مناسب محیط‌های پرنور" },
    { value: "dark", title: "تاریک", description: "سطوح تیره با کنتراست خوانا" },
  ];
  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="تنظیمات رابط کاربری">
      <div><h2 className="font-bold">تم برنامه</h2><p className="mt-1 text-sm text-slate-600">ظاهر انتخاب‌شده فوراً در همهٔ صفحه‌ها اعمال و برای بازدید بعدی ذخیره می‌شود.</p></div>
      <div role="group" aria-label="انتخاب تم" className="grid grid-cols-2 gap-2">
        {options.map((option) => <button
          key={option.value}
          type="button"
          aria-pressed={theme === option.value}
          onClick={() => setTheme(option.value)}
          className={`rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${theme === option.value ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
        ><span className="block font-semibold">{option.title}</span><span className="mt-1 block text-xs text-slate-500">{option.description}</span></button>)}
      </div>
    </section>
  );
}

function CommunicationsSettings() {
  const repos = getRepos();
  const [lan, setLan] = useState<LanSettings>(DEFAULT_LAN_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const { data: products } = useAsync(() => repos.products.list(), []);

  useEffect(() => {
    repos.settings.getLan().then((settings) => { setLan(settings); setLoaded(true); }).catch(() => setLoaded(true));
  }, [repos]);

  const save = async () => {
    const validationErrors = validateLanSettings(lan);
    setErrors(validationErrors);
    if (validationErrors.length) return setMsg(null);
    const clean = { ...lan, host: lan.host.trim(), port: lan.port.trim() };
    try {
      await repos.settings.setLan(clean);
      setLan(clean);
      setMsg({ tone: "ok", text: "تنظیمات ذخیره شد" });
    } catch {
      setMsg({ tone: "error", text: "ذخیره تنظیمات ناموفق بود" });
    }
  };

  const test = async () => {
    const validationErrors = validateLanSettings(lan);
    setErrors(validationErrors);
    if (validationErrors.length) return;
    setTesting(true);
    setMsg(null);
    try {
      const list = await createServerApi(lan).getCompanies();
      setMsg({ tone: "ok", text: `اتصال برقرار است (${toLatinDigits(list.length)} شرکت دریافت شد؛ ذخیره نشد)` });
    } catch (error) {
      setMsg({ tone: "error", text: error instanceof ApiError ? error.message : "اتصال ناموفق بود" });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <h2 className="font-bold">اتصال به سرور LAN</h2>
        <Field label="IP Address"><input className={inputCls} dir="ltr" inputMode="decimal" placeholder="192.168.1.100" value={lan.host} disabled={!loaded} onChange={(event) => setLan({ ...lan, host: toLatinDigits(event.target.value) })} /></Field>
        <div className="grid grid-cols-[1fr_1fr] gap-2">
          <Field label="Port"><input className={inputCls} dir="ltr" inputMode="numeric" placeholder="8080" value={lan.port} disabled={!loaded} onChange={(event) => setLan({ ...lan, port: toLatinDigits(event.target.value) })} /></Field>
          <Field label="پروتکل"><select className={inputCls} value={lan.protocol} onChange={(event) => setLan({ ...lan, protocol: event.target.value as LanSettings["protocol"] })}><option value="http">HTTP</option><option value="https">HTTPS</option></select></Field>
        </div>
        {lan.host && lan.port && <p className="text-xs text-slate-500" dir="ltr">{buildBaseUrl(lan)}</p>}
        {errors.map((error) => <p key={error} className="text-sm text-red-600">{error}</p>)}
        {msg && <p className={msg.tone === "ok" ? "text-sm text-emerald-700" : "text-sm leading-6 text-red-600"} role="status">{msg.text}</p>}
        <div className="flex gap-2"><Btn className="flex-1" onClick={() => void save()}>ذخیره</Btn><Btn variant="secondary" className="flex-1" onClick={() => void test()} disabled={testing}>{testing ? "در حال تست…" : "تست اتصال"}</Btn></div>
        <p className="rounded-lg bg-slate-50 p-2 text-xs leading-6 text-slate-600">دوربین فقط روی HTTPS کار می‌کند. اگر برنامه با HTTPS باز شده باشد، مرورگر درخواست به سرور HTTP را مسدود می‌کند (Mixed Content)؛ در این حالت سرور LAN هم باید با HTTPS و گواهی معتبر اجرا شود و CORS برای آدرس این برنامه مجاز باشد.</p>
      </section>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <h2 className="font-bold">محصولات</h2>
        <p className="text-sm text-slate-600">فهرست محصولات فقط‌خواندنی است و در آینده از سرور LAN دریافت می‌شود. تعداد فعلی: {toLatinDigits(products?.length ?? 0)}</p>
        {products && products.length > 0 && <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-sm">{products.slice(0, 200).map((product) => <li key={product.gtin} className="flex justify-between gap-2 p-2"><span>{product.name_fa}</span><span dir="ltr" className="font-mono text-slate-500">{product.gtin}</span></li>)}</ul>}
      </section>
      <section className="rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6 text-slate-600"><h2 className="mb-1 font-bold text-slate-900">حریم خصوصی</h2>تصویر دوربین فقط روی همین گوشی پردازش می‌شود و هیچ‌گاه ارسال نمی‌شود. فاکتورها در حافظه‌ی محلی مرورگر (IndexedDB) ذخیره می‌شوند.</section>
    </div>
  );
}
