import type { ButtonHTMLAttributes, ReactNode, SVGProps } from "react";
import { cn } from "../utils/cn";

/* ---------- آیکن‌ها ---------- */
function icon(children: ReactNode) {
  return function Icon(props: SVGProps<SVGSVGElement>) {
    return (
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        {children}
      </svg>
    );
  };
}

export const Icons = {
  back: icon(<path d="M5 12h14M12 5l7 7-7 7" />),
  plus: icon(<path d="M12 5v14M5 12h14" />),
  trash: icon(<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />),
  pencil: icon(<path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />),
  grip: icon(
    <>
      <circle cx="9" cy="6" r="1.3" fill="currentColor" />
      <circle cx="15" cy="6" r="1.3" fill="currentColor" />
      <circle cx="9" cy="12" r="1.3" fill="currentColor" />
      <circle cx="15" cy="12" r="1.3" fill="currentColor" />
      <circle cx="9" cy="18" r="1.3" fill="currentColor" />
      <circle cx="15" cy="18" r="1.3" fill="currentColor" />
    </>,
  ),
  list: icon(<path d="M9 5h11M9 12h11M9 19h11M4.5 5h.01M4.5 12h.01M4.5 19h.01" />),
  building: icon(<path d="M3 21h18M5 21V5l7-2v18M19 21V9l-7-2M9 9h1M9 13h1M9 17h1" />),
  sliders: icon(<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />),
  camera: icon(
    <>
      <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
      <circle cx="12" cy="13" r="4" />
    </>,
  ),
  send: icon(<path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />),
  check: icon(<path d="M20 6L9 17l-5-5" />),
  x: icon(<path d="M18 6L6 18M6 6l12 12" />),
  bolt: icon(<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />),
  info: icon(
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8h.01M11 12h1v5h1" />
    </>,
  ),
};

/* ---------- دکمه ---------- */
type Variant = "primary" | "secondary" | "danger" | "ghost";
const variants: Record<Variant, string> = {
  primary: "bg-teal-700 text-white active:bg-teal-800 disabled:bg-slate-300",
  secondary: "bg-white text-slate-800 border border-slate-300 active:bg-slate-100 disabled:text-slate-400",
  danger: "bg-red-600 text-white active:bg-red-700 disabled:bg-slate-300",
  ghost: "text-slate-700 active:bg-slate-100 disabled:text-slate-400",
};

export function Btn({
  variant = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex h-11 select-none items-center justify-center gap-2 rounded-lg px-4 text-base font-medium disabled:cursor-not-allowed",
        variants[variant],
        className,
      )}
    />
  );
}

/* ---------- فرم ---------- */
export const inputCls =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20";

export function Field({
  label,
  error,
  hint,
  children,
  className,
}: {
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-sm text-slate-600">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-red-600">{error}</span>}
    </label>
  );
}

/* ---------- مودال تأیید ---------- */
export function ConfirmModal({
  title,
  message,
  confirmText = "حذف",
  onConfirm,
  onCancel,
}: {
  title: string;
  message?: string;
  confirmText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true">
      <div className="w-full max-w-sm rounded-xl bg-white p-4 shadow-xl">
        <h2 className="text-lg font-bold">{title}</h2>
        {message && <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>}
        <div className="mt-4 flex gap-2">
          <Btn variant="danger" className="flex-1" onClick={onConfirm}>
            {confirmText}
          </Btn>
          <Btn variant="secondary" className="flex-1" onClick={onCancel}>
            انصراف
          </Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------- نوار بالا ---------- */
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="flex h-14 flex-none items-center justify-between border-b border-slate-200 bg-white px-4">
      <h1 className="text-lg font-bold">{title}</h1>
      <div className="flex items-center gap-2">{actions}</div>
    </header>
  );
}
