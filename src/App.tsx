import { useRoute, navigate } from "./app/router";
import { Icons } from "./ui/kit";
import { cn } from "./utils/cn";
import { HistoryPage } from "./pages/HistoryPage";
import { NewInvoicePage } from "./pages/NewInvoicePage";
import { InvoicePage } from "./pages/InvoicePage";
import { InvoiceGalleryPage } from "./pages/InvoiceGalleryPage";
import { CompaniesPage } from "./pages/CompaniesPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ProductsPage } from "./pages/ProductsPage";
import { ReferenceCompaniesPage } from "./pages/ReferenceCompaniesPage";

const TABS = [
  { path: "/products", label: "کالاها", Icon: Icons.barcode },
  { path: "/", label: "فاکتورها", Icon: Icons.list },
  { path: "/companies", label: "شرکت‌ها", Icon: Icons.building },
  { path: "/settings", label: "تنظیمات", Icon: Icons.sliders },
];

export default function App() {
  const { path, query } = useRoute();

  if (path === "/invoice/new") return <NewInvoicePage />;
  const gallery = /^\/invoice\/([^/]+)\/gallery$/.exec(path);
  if (gallery) return <InvoiceGalleryPage id={decodeURIComponent(gallery[1])} />;
  const m = /^\/invoice\/([^/]+)$/.exec(path);
  if (m) return <InvoicePage id={decodeURIComponent(m[1])} autoScan={query.get("scan") === "1"} />;

  return (
    <div className="flex h-dvh flex-col">
      {path === "/products" ? <ProductsPage /> : path === "/companies" ? <ReferenceCompaniesPage /> : path === "/companies/manage" ? <CompaniesPage /> : path === "/settings" ? <SettingsPage /> : <HistoryPage />}
      <nav className="flex flex-none border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)]" aria-label="ناوبری اصلی">
        {TABS.map(({ path: p, label, Icon }) => {
          const active = p === "/" ? path === "/" : p === "/companies" ? path === "/companies" || path === "/companies/manage" : path === p;
          return (
            <button
              key={p}
              type="button"
              aria-current={active ? "page" : undefined}
              onClick={() => navigate(p)}
              className={cn(
                "flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs",
                active ? "font-bold text-teal-700" : "text-slate-500",
              )}
            >
              <Icon width={22} height={22} />
              {label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
