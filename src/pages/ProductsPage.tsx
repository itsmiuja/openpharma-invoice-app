import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { executeQuery, type QueryRow } from "../core/referenceDb/referenceDb";
import { Icons, inputCls, PageHeader } from "../ui/kit";

const MIN_SEARCH_LENGTH = 3;
const SEARCH_DEBOUNCE_MS = 200;
const SEARCH_SQL = `
  SELECT
    irc_no, subsystem_id, subsystem_title, fa_brand_name, en_brand_name,
    index_name, gtin, issuance_date, expiration_date, create_date,
    package_count, is_temporary_irc, license_owner, license_owner_national_id,
    brand_owner, brand_owner_country, producer, producer_country
  FROM v_products_full
  WHERE replace(COALESCE(fa_brand_name, ''), 'آ', 'ا') LIKE ? ESCAPE '\\'
     OR replace(COALESCE(en_brand_name, ''), 'آ', 'ا') LIKE ? ESCAPE '\\'
     OR replace(COALESCE(index_name, ''), 'آ', 'ا') LIKE ? ESCAPE '\\'
  ORDER BY irc_no COLLATE BINARY ASC
  LIMIT 50
`;

const PRODUCT_FIELDS: Array<{ key: string; label: string }> = [
  { key: "irc_no", label: "شماره IRC" },
  { key: "subsystem_id", label: "شناسه زیرسیستم" },
  { key: "subsystem_title", label: "عنوان زیرسیستم" },
  { key: "fa_brand_name", label: "نام فارسی کالا" },
  { key: "en_brand_name", label: "نام انگلیسی کالا" },
  { key: "index_name", label: "نام شاخص" },
  { key: "gtin", label: "GTIN" },
  { key: "issuance_date", label: "تاریخ صدور" },
  { key: "expiration_date", label: "تاریخ انقضا" },
  { key: "create_date", label: "تاریخ ثبت" },
  { key: "package_count", label: "تعداد بسته" },
  { key: "is_temporary_irc", label: "IRC موقت" },
  { key: "license_owner", label: "صاحب پروانه" },
  { key: "license_owner_national_id", label: "شناسه ملی صاحب پروانه" },
  { key: "brand_owner", label: "مالک برند" },
  { key: "brand_owner_country", label: "کشور مالک برند" },
  { key: "producer", label: "تولیدکننده" },
  { key: "producer_country", label: "کشور تولیدکننده" },
];

type Product = QueryRow;

function textValue(value: unknown): string {
  return value == null || value === "" ? "—" : String(value);
}

function likePattern(term: string): string {
  const escaped = term.trim().replace(/آ/g, "ا").replace(/[\\%_]/g, "\\$&");
  return `%${escaped}%`;
}

export function ProductsPage() {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Product | null>(null);
  const requestSequence = useRef(0);
  const inFlight = useRef<Promise<QueryRow[]> | null>(null);

  const trimmedSearch = search.trim();
  const searchLength = Array.from(trimmedSearch).length;

  const changeSearch = (event: ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value;
    requestSequence.current++;
    setSearch(value);
    setResults([]);
    setError(null);
    setLoading(Array.from(value.trim()).length >= MIN_SEARCH_LENGTH);
  };

  useEffect(() => {
    if (searchLength < MIN_SEARCH_LENGTH) {
      setLoading(false);
      return;
    }

    const requestId = ++requestSequence.current;
    const pattern = likePattern(trimmedSearch);
    const timer = window.setTimeout(() => {
      const runSearch = async () => {
        // Keep SQLite work serialized in its single Worker; only the newest waiting term proceeds.
        const previous = inFlight.current;
        if (previous) {
          try { await previous; } catch { /* a failed obsolete query must not block the next term */ }
        }
        if (requestId !== requestSequence.current) return;

        const current = executeQuery(SEARCH_SQL, [pattern, pattern, pattern]);
        inFlight.current = current;
        try {
          const rows = await current;
          if (requestId === requestSequence.current) {
            setResults(rows as Product[]);
            setError(null);
          }
        } catch (cause) {
          if (requestId === requestSequence.current) {
            setResults([]);
            setError(cause instanceof Error ? cause.message : "دریافت اطلاعات کالاها ناموفق بود.");
          }
        } finally {
          if (inFlight.current === current) inFlight.current = null;
          if (requestId === requestSequence.current) setLoading(false);
        }
      };
      void runSearch();
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      if (requestSequence.current === requestId) requestSequence.current++;
    };
  }, [search, searchLength, trimmedSearch]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="کالاها" />
      <div className="flex-none border-b border-slate-200 bg-white p-3">
        <label htmlFor="product-search" className="sr-only">جست‌وجوی کالا</label>
        <div className="relative">
          <input
            id="product-search"
            type="search"
            className={`${inputCls} pe-11 ${search ? "ps-11" : "ps-3"}`}
            value={search}
            onChange={changeSearch}
            placeholder="جست‌وجوی نام کالا"
            autoComplete="off"
            spellCheck={false}
            dir="auto"
          />
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-slate-400" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </span>
          {search && (
            <button
              type="button"
              aria-label="پاک‌کردن جست‌وجو"
              onClick={() => {
                requestSequence.current++;
                setSearch("");
                setResults([]);
                setError(null);
                setLoading(false);
              }}
              className="absolute inset-y-0 end-1 flex w-10 items-center justify-center rounded-lg text-slate-500 active:bg-slate-100"
            >
              <Icons.x width={18} height={18} />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-slate-100 p-3" aria-live="polite">
        {searchLength < MIN_SEARCH_LENGTH ? (
          <p className="py-10 text-center text-sm text-slate-500">برای جست‌وجو حداقل ۳ حرف وارد کنید</p>
        ) : loading ? (
          <p className="py-10 text-center text-sm text-slate-500" role="status">در حال جست‌وجو…</p>
        ) : error ? (
          <p className="py-10 text-center text-sm text-red-700" role="alert">خطای دریافت اطلاعات: {error}</p>
        ) : results.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">نتیجه‌ای پیدا نشد</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {results.map((product, index) => {
              const irc = textValue(product.irc_no);
              return (
                <li key={`${irc}-${index}`}>
                  <button
                    type="button"
                    onClick={() => setSelected(product)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-start shadow-sm transition-colors hover:border-teal-300 active:bg-teal-50"
                    aria-label={`جزئیات ${textValue(product.fa_brand_name)}، IRC ${irc}`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-slate-900">{textValue(product.fa_brand_name)}</p>
                        {product.en_brand_name != null && product.en_brand_name !== "" && <p dir="auto" className="mt-0.5 break-words text-sm text-slate-600">{String(product.en_brand_name)}</p>}
                        {product.index_name != null && product.index_name !== "" && <p className="mt-1 break-words text-xs text-slate-500">شاخص: {String(product.index_name)}</p>}
                      </div>
                      <span className="flex-none rounded-md bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800">IRC <bdi dir="auto">{irc}</bdi></span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && <ProductDetailsModal product={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function ProductDetailsModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const titleId = useId();
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto bg-slate-950/45 p-3 sm:items-center"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="modal-surface my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl"
        dir="rtl"
      >
        <header className="mb-3 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="min-w-0">
            <h2 id={titleId} className="break-words text-base font-bold">{textValue(product.fa_brand_name)}</h2>
            <p className="mt-1 text-xs text-slate-500">جزئیات کامل محصول · IRC {textValue(product.irc_no)}</p>
          </div>
          <button type="button" aria-label="بستن جزئیات" onClick={onClose} className="flex h-10 w-10 flex-none items-center justify-center rounded-lg text-slate-600 active:bg-slate-100">
            <Icons.x width={19} height={19} />
          </button>
        </header>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {PRODUCT_FIELDS.map(({ key, label }) => (
            <div key={key} className="min-w-0 rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-medium text-slate-500">{label}</dt>
              <dd dir="auto" className="mt-1 break-words text-sm leading-6 text-slate-900">{textValue(product[key])}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
