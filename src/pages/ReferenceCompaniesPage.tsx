import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { executeQuery, type QueryRow } from "../core/referenceDb/referenceDb";
import { Icons, inputCls, PageHeader } from "../ui/kit";

const MIN_SEARCH_LENGTH = 3;
const SEARCH_DEBOUNCE_MS = 200;
const COMPANY_SEARCH_SQL = `
  SELECT
    companies.id,
    companies.name,
    companies.name_norm,
    companies.national_id,
    companies.country_id,
    countries.name_fa AS country_name,
    (
      SELECT group_concat(role_name, ',')
      FROM (
        SELECT DISTINCT company_roles.role AS role_name
        FROM company_roles
        WHERE company_roles.company_id = companies.id
        ORDER BY role_name COLLATE BINARY
      )
    ) AS role_list
  FROM companies
  LEFT JOIN countries ON countries.id = companies.country_id
  WHERE COALESCE(companies.name, '') LIKE ? ESCAPE '\\'
     OR COALESCE(companies.name_norm, '') LIKE ? ESCAPE '\\'
  ORDER BY companies.name COLLATE NOCASE ASC, companies.id COLLATE BINARY ASC
  LIMIT 50
`;

const ROLE_LABELS: Record<string, string> = {
  license_owner: "صاحب پروانه",
  brand_owner: "مالک برند",
  producer: "تولیدکننده",
};

type ReferenceCompany = QueryRow;

function displayValue(value: unknown): string {
  return value == null || value === "" ? "—" : String(value);
}

function likePattern(term: string): string {
  return `%${term.trim().replace(/[\\%_]/g, "\\$&")}%`;
}

function companyRoles(company: ReferenceCompany): string[] {
  const raw = company.role_list;
  return raw == null || raw === "" ? [] : String(raw).split(",").filter(Boolean);
}

export function ReferenceCompaniesPage() {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<ReferenceCompany[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ReferenceCompany | null>(null);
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
        const previous = inFlight.current;
        if (previous) {
          try { await previous; } catch { /* an obsolete request must not block the latest search */ }
        }
        if (requestId !== requestSequence.current) return;

        const current = executeQuery(COMPANY_SEARCH_SQL, [pattern, pattern]);
        inFlight.current = current;
        try {
          const rows = await current;
          if (requestId === requestSequence.current) {
            setResults(rows as ReferenceCompany[]);
            setError(null);
          }
        } catch (cause) {
          if (requestId === requestSequence.current) {
            setResults([]);
            setError(cause instanceof Error ? cause.message : "دریافت اطلاعات شرکت‌ها ناموفق بود.");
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
      <PageHeader title="شرکت‌ها" />
      <div className="flex-none border-b border-slate-200 bg-white p-3">
        <label htmlFor="company-search" className="sr-only">جست‌وجوی شرکت</label>
        <div className="relative">
          <input
            id="company-search"
            type="search"
            className={`${inputCls} pe-11 ${search ? "ps-11" : "ps-3"}`}
            value={search}
            onChange={changeSearch}
            placeholder="جست‌وجوی نام شرکت"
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
            {results.map((company, index) => {
              const roles = companyRoles(company);
              return (
                <li key={`${displayValue(company.id)}-${index}`}>
                  <button
                    type="button"
                    onClick={() => setSelected(company)}
                    className="w-full rounded-xl border border-slate-200 bg-white p-3 text-start shadow-sm transition-colors hover:border-teal-300 active:bg-teal-50"
                    aria-label={`جزئیات ${displayValue(company.name)}`}
                  >
                    <p className="break-words font-semibold text-slate-900">{displayValue(company.name)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      {company.national_id != null && company.national_id !== "" && <span>شناسه ملی: <bdi dir="auto">{String(company.national_id)}</bdi></span>}
                      {company.country_name != null && company.country_name !== "" && <span>کشور: {String(company.country_name)}</span>}
                    </div>
                    {roles.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5" aria-label="نقش‌های ثبت‌شده">
                        {roles.map((role) => <span key={role} className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{ROLE_LABELS[role] ?? role}</span>)}
                      </div>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && <CompanyDetailsModal company={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function CompanyDetailsModal({ company, onClose }: { company: ReferenceCompany; onClose: () => void }) {
  const titleId = useId();
  const roles = companyRoles(company);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const fields = [
    { label: "نام شرکت", value: company.name },
    { label: "شناسه ملی", value: company.national_id },
    { label: "کشور", value: company.country_name },
    { label: "شناسه داخلی شرکت", value: company.id },
  ];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center overflow-y-auto bg-slate-950/45 p-3 sm:items-center"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby={titleId} className="modal-surface my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-4 shadow-xl" dir="rtl">
        <header className="mb-3 flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <h2 id={titleId} className="min-w-0 break-words text-base font-bold">{displayValue(company.name)}</h2>
          <button type="button" aria-label="بستن جزئیات" onClick={onClose} className="flex h-10 w-10 flex-none items-center justify-center rounded-lg text-slate-600 active:bg-slate-100">
            <Icons.x width={19} height={19} />
          </button>
        </header>
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {fields.map(({ label, value }) => (
            <div key={label} className="min-w-0 rounded-lg bg-slate-50 p-2.5">
              <dt className="text-xs font-medium text-slate-500">{label}</dt>
              <dd dir="auto" className="mt-1 break-words text-sm leading-6 text-slate-900">{displayValue(value)}</dd>
            </div>
          ))}
          <div className="min-w-0 rounded-lg bg-slate-50 p-2.5 sm:col-span-2">
            <dt className="text-xs font-medium text-slate-500">نقش‌های ثبت‌شده</dt>
            <dd className="mt-1 flex flex-wrap gap-1.5 text-sm leading-6 text-slate-900">
              {roles.length > 0 ? roles.map((role) => <span key={role} className="rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">{ROLE_LABELS[role] ?? role}</span>) : "—"}
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
