import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Invoice, InvoiceImage } from "../core/models";
import { newId } from "../core/models";
import { getRepos } from "../core/services";
import { formatJalali } from "../core/dates";
import { toLatinDigits } from "../core/gtin";
import { rotateImageBlob, ROTATED_IMAGE_MIME_TYPE, type QuarterTurn } from "../core/images/rotateImage";
import { clampImageTransform, distanceBetween, midpoint, transformForPinch, type ImageTransform, type Point } from "./imageViewerGesture";
import { navigate } from "../app/router";
import { Btn, ConfirmModal, Icons, PageHeader } from "../ui/kit";

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
function formatImageSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${numberFormat.format(bytes / 1024)} KB`;
  return `${numberFormat.format(bytes / (1024 * 1024))} MB`;
}

const VIEWER_HISTORY_KEY = "__openpharmaInvoiceGalleryViewer";
type ViewerHistoryEntry = { invoiceId: string; imageId: string };

export function InvoiceGalleryPage({ id }: { id: string }) {
  const repos = getRepos();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [images, setImages] = useState<InvoiceImage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [rotatingIds, setRotatingIds] = useState<Set<string>>(() => new Set());
  const rotatingLock = useRef(new Set<string>());
  const [rotationMessage, setRotationMessage] = useState<string | null>(null);
  const [rotationFailed, setRotationFailed] = useState(false);
  const [pendingTurns, setPendingTurns] = useState<Map<string, number>>(() => new Map());
  const [deleteTarget, setDeleteTarget] = useState<InvoiceImage | null>(null);
  const [expandedImageId, setExpandedImageId] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerScale, setViewerScale] = useState(1);
  const [imagePan, setImagePan] = useState<Point>({ x: 0, y: 0 });
  const transformRef = useRef<ImageTransform>({ scale: 1, x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<
    | { kind: "pan"; pointerId: number; startPoint: Point; start: ImageTransform }
    | { kind: "pinch"; pointerIds: [number, number]; startCenter: Point; startDistance: number; start: ImageTransform }
    | null
  >(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const current = await repos.invoices.get(id);
      if (!current) {
        setInvoice(null);
        setImages([]);
        return;
      }
      let attachedImages = await repos.invoiceImages.listByInvoice(id);
      // Upgrade legacy PNGs opportunistically from their stored source; failures leave the old row untouched.
      for (const image of attachedImages) {
        if (image.mime_type.toLowerCase() !== "image/png") continue;
        try {
          const blob = await rotateImageBlob(image.blob, 0);
          const normalized = { ...image, blob, mime_type: ROTATED_IMAGE_MIME_TYPE, size: blob.size };
          await repos.invoiceImages.update(normalized);
          attachedImages = attachedImages.map((item) => item.id === image.id ? normalized : item);
        } catch { /* preserve source PNG if browser decoding/encoding is unavailable */ }
      }
      setInvoice(current);
      setImages(attachedImages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "خواندن گالری ناموفق بود");
    } finally {
      setLoading(false);
    }
  }, [id, repos]);
  useEffect(() => { void refresh(); }, [refresh]);

  const [objectUrls, setObjectUrls] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    const urls = new Map(images.map((image) => [image.id, URL.createObjectURL(image.blob)]));
    setObjectUrls(urls);
    return () => { urls.forEach((url) => URL.revokeObjectURL(url)); };
  }, [images]);

  const currentImageBounds = () => ({
    viewport: { width: viewportRef.current?.clientWidth ?? 0, height: viewportRef.current?.clientHeight ?? 0 },
    image: { width: imageRef.current?.offsetWidth ?? 0, height: imageRef.current?.offsetHeight ?? 0 },
  });

  const applyImageTransform = (next: ImageTransform) => {
    const bounds = currentImageBounds();
    const clamped = clampImageTransform(next, bounds.viewport, bounds.image);
    transformRef.current = clamped;
    setViewerScale(clamped.scale);
    setImagePan({ x: clamped.x, y: clamped.y });
  };

  const resetImageTransform = () => {
    for (const pointerId of pointersRef.current.keys()) {
      try {
        if (viewportRef.current?.hasPointerCapture(pointerId)) viewportRef.current.releasePointerCapture(pointerId);
      } catch { /* capture may already have been released */ }
    }
    pointersRef.current.clear();
    gestureRef.current = null;
    transformRef.current = { scale: 1, x: 0, y: 0 };
    setViewerScale(1);
    setImagePan({ x: 0, y: 0 });
  };

  const openViewer = (index: number) => {
    const image = images[index];
    if (!image) return;
    const state = window.history.state;
    const stateRecord = state && typeof state === "object" ? state as Record<string, unknown> : {};
    const entry: ViewerHistoryEntry = { invoiceId: id, imageId: image.id };
    window.history.pushState({ ...stateRecord, [VIEWER_HISTORY_KEY]: entry }, "", window.location.href);
    setViewerIndex(index);
    resetImageTransform();
    setRotationMessage(null);
  };

  const closeViewer = () => {
    const active = viewerIndex == null ? null : images[viewerIndex];
    if (active) cancelRotation(active);
    const state = window.history.state as Record<string, unknown> | null;
    const entry = state?.[VIEWER_HISTORY_KEY] as ViewerHistoryEntry | undefined;
    if (entry?.invoiceId === id) window.history.back();
    setViewerIndex(null);
    resetImageTransform();
    setRotationMessage(null);
  };

  useEffect(() => {
    const onPopState = () => {
      const currentIndex = viewerIndex;
      const currentImage = currentIndex == null ? null : images[currentIndex];
      if (currentImage) setPendingTurns((current) => { const next = new Map(current); next.delete(currentImage.id); return next; });
      const state = window.history.state as Record<string, unknown> | null;
      const entry = state?.[VIEWER_HISTORY_KEY] as ViewerHistoryEntry | undefined;
      const nextIndex = entry?.invoiceId === id
        ? images.findIndex((image) => image.id === entry.imageId)
        : -1;
      setViewerIndex(nextIndex >= 0 ? nextIndex : null);
      setRotationMessage(null);
      resetImageTransform();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [id, images, viewerIndex]);

  const pointerPoint = (event: ReactPointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const startGesture = () => {
    const entries = [...pointersRef.current.entries()];
    const transform = transformRef.current;
    if (entries.length >= 2) {
      const first = entries[0];
      const second = entries[1];
      gestureRef.current = {
        kind: "pinch",
        pointerIds: [first[0], second[0]],
        startCenter: midpoint(first[1], second[1]),
        startDistance: distanceBetween(first[1], second[1]),
        start: transform,
      };
    } else if (entries.length === 1) {
      gestureRef.current = { kind: "pan", pointerId: entries[0][0], startPoint: entries[0][1], start: transform };
    } else {
      gestureRef.current = null;
    }
  };

  const onImagePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.pointerType !== "mouse") event.preventDefault();
    const point = pointerPoint(event);
    pointersRef.current.set(event.pointerId, point);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture may be unavailable in a browser */ }
    startGesture();
  };

  const onImagePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    if (event.pointerType !== "mouse") event.preventDefault();
    pointersRef.current.set(event.pointerId, pointerPoint(event));
    const gesture = gestureRef.current;
    const bounds = currentImageBounds();
    if (gesture?.kind === "pan" && gesture.pointerId === event.pointerId) {
      const point = pointersRef.current.get(event.pointerId)!;
      applyImageTransform({
        ...gesture.start,
        x: gesture.start.x + point.x - gesture.startPoint.x,
        y: gesture.start.y + point.y - gesture.startPoint.y,
      });
    } else if (gesture?.kind === "pinch") {
      const first = pointersRef.current.get(gesture.pointerIds[0]);
      const second = pointersRef.current.get(gesture.pointerIds[1]);
      if (!first || !second) return;
      applyImageTransform(transformForPinch(
        gesture.start,
        gesture.startCenter,
        midpoint(first, second),
        gesture.startDistance,
        distanceBetween(first, second),
        bounds.viewport,
        bounds.image,
      ));
    }
  };

  const onImagePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, pointerPoint(event));
    pointersRef.current.delete(event.pointerId);
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    } catch { /* capture may already have been released */ }
    startGesture();
  };

  const toggleImageZoom = () => {
    applyImageTransform(viewerScale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2, x: 0, y: 0 });
  };

  useEffect(() => {
    if (viewerIndex == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeViewer();
      else if (event.key === "ArrowRight") {
        setViewerIndex((index) => index == null ? null : Math.max(0, index - 1));
        resetImageTransform();
      } else if (event.key === "ArrowLeft") {
        setViewerIndex((index) => index == null ? null : Math.min(images.length - 1, index + 1));
        resetImageTransform();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length, viewerIndex]);

  const addFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    setAdding(true);
    setMessage(null);
    let saved = 0;
    const issues: string[] = [];
    for (const file of files) {
      if (!file.type.startsWith("image/") || file.size === 0) {
        issues.push(`${file.name || "فایل انتخاب‌شده"}: فایل تصویر معتبر نیست`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        issues.push(`${file.name || "تصویر"}: حجم بیشتر از 20 MB است`);
        continue;
      }
      try {
        const jpeg = file.type.toLowerCase() === "image/jpeg" ? file : await rotateImageBlob(file, 0);
        const record: InvoiceImage = {
          id: newId("image"),
          invoice_id: id,
          blob: jpeg,
          created_at: Date.now(),
          mime_type: ROTATED_IMAGE_MIME_TYPE,
          size: jpeg.size,
          file_name: file.name || null,
        };
        await repos.invoiceImages.add(record);
        saved++;
      } catch (cause) {
        const name = cause instanceof DOMException && cause.name === "QuotaExceededError"
          ? "فضای ذخیره‌سازی مرورگر کافی نیست؛ تصویر ذخیره نشد"
          : "ذخیرهٔ تصویر در حافظهٔ محلی ناموفق بود";
        issues.push(name);
      }
    }
    if (saved) await refresh();
    setMessage(issues.length ? `${saved ? `${toLatinDigits(saved)} تصویر ذخیره شد. ` : ""}${issues.join("؛ ")}` : `${toLatinDigits(saved)} تصویر به گالری اضافه شد`);
    setAdding(false);
  };

  const stageRotation = (image: InvoiceImage, turn: QuarterTurn) => {
    const delta = turn === "clockwise" ? 1 : -1;
    setPendingTurns((current) => {
      const next = new Map(current);
      const turns = ((next.get(image.id) ?? 0) + delta + 4) % 4;
      if (turns) next.set(image.id, turns);
      else next.delete(image.id);
      return next;
    });
    setRotationMessage(null);
    setRotationFailed(false);
  };

  const cancelRotation = (image: InvoiceImage) => {
    setPendingTurns((current) => { const next = new Map(current); next.delete(image.id); return next; });
    setRotationMessage(null);
    resetImageTransform();
  };

  const applyRotation = async (image: InvoiceImage) => {
    const turns = pendingTurns.get(image.id) ?? 0;
    if (!turns || rotatingLock.current.has(image.id)) return;
    rotatingLock.current.add(image.id);
    setRotatingIds((current) => new Set(current).add(image.id));
    setRotationMessage(null);
    setRotationFailed(false);
    try {
      // Always encode from the untouched source blob, once, after explicit confirmation.
      const blob = await rotateImageBlob(image.blob, turns);
      const updated: InvoiceImage = { ...image, blob, mime_type: ROTATED_IMAGE_MIME_TYPE, size: blob.size };
      await repos.invoiceImages.update(updated);
      setImages((current) => current.map((item) => item.id === image.id ? updated : item));
      setPendingTurns((current) => { const next = new Map(current); next.delete(image.id); return next; });
      resetImageTransform();
      setRotationMessage("جهت تصویر ذخیره شد");
      setMessage("جهت تصویر ذخیره شد");
    } catch (cause) {
      const reason = cause instanceof DOMException && cause.name === "QuotaExceededError" ? "فضای ذخیره‌سازی مرورگر کافی نیست" : cause instanceof Error ? cause.message : "چرخاندن تصویر ناموفق بود";
      const errorMessage = `${reason}؛ تصویر قبلی حفظ شد`;
      setRotationMessage(errorMessage);
      setRotationFailed(true);
      setMessage(errorMessage);
    } finally {
      rotatingLock.current.delete(image.id);
      setRotatingIds((current) => { const next = new Set(current); next.delete(image.id); return next; });
    }
  };

  const imageExtension = (image: InvoiceImage) => {
    const extensions: Record<string, string> = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "image/bmp": ".bmp", "image/avif": ".avif", "image/tiff": ".tif", "image/svg+xml": ".svg", "image/heic": ".heic", "image/heif": ".heif" };
    const mime = (image.mime_type || image.blob.type).toLowerCase();
    return extensions[mime] ?? `.${mime.split("/")[1]?.split("+")[0]?.replace(/^x-/, "") || "img"}`;
  };

  const imageFileName = (image: InvoiceImage) => {
    const originalName = image.file_name?.trim() || `invoice-image-${image.id}`;
    const dot = originalName.lastIndexOf(".");
    const base = dot > 0 ? originalName.slice(0, dot) : originalName;
    return `${base}${imageExtension(image)}`;
  };

  const downloadImage = (image: InvoiceImage) => {
    const url = URL.createObjectURL(image.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = imageFileName(image);
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const shareImage = async (image: InvoiceImage) => {
    if (typeof File === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") {
      downloadImage(image);
      setMessage("اشتراک‌گذاری فایل پشتیبانی نمی‌شود؛ تصویر دریافت شد");
      return;
    }
    const file = new File([image.blob], imageFileName(image), { type: image.mime_type || image.blob.type });
    let supportsFileSharing = false;
    try { supportsFileSharing = navigator.canShare({ files: [file] }); } catch { /* unsupported Web Share implementation */ }
    if (!supportsFileSharing) {
      downloadImage(image);
      setMessage("اشتراک‌گذاری فایل پشتیبانی نمی‌شود؛ تصویر دریافت شد");
      return;
    }
    try {
      await navigator.share({ files: [file], title: file.name });
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setMessage("اشتراک‌گذاری انجام نشد؛ تصویر بدون تغییر باقی ماند");
    }
  };

  const removeImage = async () => {
    if (!deleteTarget) return;
    const removedIndex = images.findIndex((image) => image.id === deleteTarget.id);
    try {
      await repos.invoiceImages.remove(deleteTarget.id);
      setImages((current) => current.filter((image) => image.id !== deleteTarget.id));
      setViewerIndex((current) => {
        if (current == null) return null;
        if (current === removedIndex) return images.length <= 1 ? null : Math.min(removedIndex, images.length - 2);
        return current > removedIndex ? current - 1 : current;
      });
      setMessage("تصویر حذف شد");
    } catch {
      setMessage("حذف تصویر ناموفق بود؛ اطلاعات دیگر تغییر نکردند");
    } finally {
      setDeleteTarget(null);
    }
  };

  if (loading && !invoice) return <div className="flex h-dvh items-center justify-center text-slate-500">در حال بارگذاری گالری…</div>;
  if (!invoice) return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <PageHeader title="گالری فاکتور" actions={<button type="button" aria-label="بازگشت به فهرست فاکتورها" onClick={() => navigate("/")} className="flex h-11 w-11 items-center justify-center rounded-lg"><Icons.back /></button>} />
      <p className="p-6 text-center text-slate-600">فاکتور پیدا نشد یا حذف شده است.</p>
    </div>
  );

  const totalBytes = images.reduce((sum, image) => sum + image.size, 0);
  const activeImage = viewerIndex == null ? null : images[viewerIndex] ?? null;

  return (
    <div className="flex h-dvh flex-col bg-slate-50">
      <header className="flex min-h-14 flex-none items-center gap-2 border-b border-slate-200 bg-white px-2 sm:px-4">
        <button type="button" aria-label="بازگشت به فهرست فاکتورها" onClick={() => navigate("/")} className="flex h-11 w-11 flex-none items-center justify-center rounded-lg text-slate-700 active:bg-slate-100"><Icons.back /></button>
        <div className="min-w-0 flex-1 leading-tight">
          <h1 className="font-bold">گالری فاکتور</h1>
          <p className="truncate text-xs text-slate-500">فاکتور {toLatinDigits(invoice.invoice_number) || invoice.id}</p>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
        <input ref={cameraInput} className="hidden" type="file" accept="image/*" capture="environment" aria-label="عکس گرفتن با دوربین" onChange={(event) => { void addFiles(event.currentTarget.files); event.currentTarget.value = ""; }} />
        <input ref={fileInput} className="hidden" type="file" accept="image/*" multiple aria-label="انتخاب تصاویر از دستگاه" onChange={(event) => { void addFiles(event.currentTarget.files); event.currentTarget.value = ""; }} />
        {adding && <p role="status" className="mb-3 text-sm text-slate-600">در حال ذخیرهٔ تصویر…</p>}
        {message && <p role="status" className="mb-3 rounded-lg bg-teal-50 p-3 text-sm text-teal-800">{message}</p>}
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}<button className="ms-2 underline" onClick={() => void refresh()}>تلاش دوباره</button></p>}
        {loading && <p role="status" className="py-8 text-center text-slate-500">در حال بارگذاری تصاویر…</p>}
        {!loading && <>
          <div className="mb-3 flex flex-wrap justify-between gap-2 text-sm text-slate-600"><span>{toLatinDigits(images.length)} تصویر</span><span dir="ltr">حجم فایل‌ها: {formatImageSize(totalBytes)}</span></div>
          <div className="mb-4 flex items-center justify-center gap-3" role="toolbar" aria-label="افزودن تصویر به گالری">
            <button type="button" aria-label="گرفتن عکس با دوربین" title="گرفتن عکس با دوربین" disabled={adding} onClick={() => cameraInput.current?.click()} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/70 bg-white/55 text-slate-700 shadow-sm backdrop-blur-md transition hover:bg-white/75 active:scale-95 disabled:opacity-40">
              <Icons.camera width={21} height={21} />
            </button>
            <button type="button" aria-label="انتخاب تصویر از دستگاه" title="انتخاب تصویر از دستگاه" disabled={adding} onClick={() => fileInput.current?.click()} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/70 bg-white/55 text-slate-700 shadow-sm backdrop-blur-md transition hover:bg-white/75 active:scale-95 disabled:opacity-40">
              <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/></svg>
            </button>
          </div>
        </>}
        {!loading && images.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
          <Icons.camera width={34} height={34} className="mx-auto mb-3 text-slate-400" />
          <h2 className="font-semibold text-slate-800">این فاکتور هنوز تصویری ندارد</h2>
          <p className="mt-1 text-sm text-slate-500">برای عکس‌گرفتن یا انتخاب فایل، یکی از دکمه‌های بالای گالری را بزنید.</p>
        </div>}
        {images.length > 0 && <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {images.map((image, index) => {
              const isExpanded = expandedImageId === image.id;
              return <li key={image.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                <button type="button" aria-label={`نمایش تصویر ${toLatinDigits(index + 1)}`} onClick={() => openViewer(index)} className="block aspect-[3/4] w-full overflow-hidden bg-slate-100">
                  <img src={objectUrls.get(image.id)} alt={image.file_name ?? `تصویر ${toLatinDigits(index + 1)} از فاکتور`} loading="lazy" className="h-full w-full object-contain" />
                </button>
                <button type="button" aria-expanded={isExpanded} aria-controls={`image-tools-${image.id}`} aria-label={`${isExpanded ? "بستن" : "بازکردن"} ابزارهای تصویر ${image.file_name || toLatinDigits(index + 1)}`} onClick={() => setExpandedImageId((current) => current === image.id ? null : image.id)} className="block w-full p-3 text-right transition-colors hover:bg-slate-50" dir="rtl">
                  <span className="block truncate text-xs font-medium text-slate-800">{image.file_name || `تصویر ${toLatinDigits(index + 1)}`}</span>
                  <span className="mt-1 block truncate text-[10px] text-slate-500">{formatJalali(new Date(image.created_at).toISOString().slice(0, 10))} · {formatImageSize(image.size)}</span>
                </button>
                <div id={`image-tools-${image.id}`} aria-hidden={!isExpanded} className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <div className="min-h-0 overflow-hidden">
                    <div role="toolbar" aria-label={`ابزارهای تصویر ${image.file_name || toLatinDigits(index + 1)}`} className="flex items-center justify-around border-t border-slate-100 px-2 py-2" inert={!isExpanded}>
                      <button type="button" aria-label={`حذف تصویر ${toLatinDigits(index + 1)}`} title="حذف تصویر" onClick={() => setDeleteTarget(image)} className="flex h-10 w-10 items-center justify-center rounded-full text-red-600 transition hover:bg-red-50 active:bg-red-100"><Icons.trash width={18} height={18} /></button>
                      <button type="button" aria-label={`دانلود تصویر ${toLatinDigits(index + 1)}`} title="دانلود تصویر" onClick={() => downloadImage(image)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 active:bg-slate-200">
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/></svg>
                      </button>
                      <button type="button" aria-label={`اشتراک‌گذاری تصویر ${toLatinDigits(index + 1)}`} title="اشتراک‌گذاری تصویر" onClick={() => void shareImage(image)} className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 active:bg-slate-200">
                        <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/></svg>
                      </button>
                    </div>
                  </div>
                </div>
              </li>;
            })}
          </ul>
        </>}
      </main>

      {deleteTarget && <ConfirmModal title="حذف تصویر؟" message={`تصویر «${deleteTarget.file_name || "بدون نام"}» از گالری همین فاکتور حذف می‌شود. سایر تصاویر باقی می‌مانند.`} confirmText="حذف تصویر" onConfirm={() => void removeImage()} onCancel={() => setDeleteTarget(null)} />}
      {activeImage && <div className="fixed inset-0 z-[110] flex flex-col bg-black/95 p-3 text-white sm:p-5" role="dialog" aria-modal="true" aria-label="نمایش تصویر فاکتور">
        <div className="flex flex-none items-center justify-between gap-2"><span className="truncate text-sm">{activeImage.file_name || `تصویر ${toLatinDigits((viewerIndex ?? 0) + 1)}`}</span><div className="flex items-center gap-1">
          <button type="button" aria-label={`بزرگ‌نمایی تصویر ${Math.round(viewerScale * 100)}٪`} title="تغییر بین زوم ۲۰۰٪ و اندازهٔ واقعی" onClick={toggleImageZoom} className="flex h-10 min-w-10 items-center justify-center rounded-lg px-2 tabular-nums active:bg-white/15">{Math.round(viewerScale * 100)}%</button>
          <button type="button" aria-label="بستن نمایشگر" onClick={closeViewer} className="flex h-10 w-10 items-center justify-center rounded-lg active:bg-white/15"><Icons.x /></button>
        </div></div>
        <div
          ref={viewportRef}
          className="flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden py-2"
          onDoubleClick={toggleImageZoom}
          onPointerDown={onImagePointerDown}
          onPointerMove={onImagePointerMove}
          onPointerUp={onImagePointerEnd}
          onPointerCancel={onImagePointerEnd}
        >
          <img
            ref={imageRef}
            src={objectUrls.get(activeImage.id)}
            alt={activeImage.file_name ?? "تصویر فاکتور"}
            draggable={false}
            onLoad={() => applyImageTransform(transformRef.current)}
            className="pointer-events-none max-h-full max-w-full select-none object-contain"
            style={{ transform: `translate3d(${imagePan.x}px, ${imagePan.y}px, 0) scale(${viewerScale}) rotate(${(pendingTurns.get(activeImage.id) ?? 0) * 90}deg)`, transformOrigin: "center center", willChange: "transform" }}
          />
        </div>
        <div className="flex flex-none flex-col items-center gap-1.5" aria-label="ابزارهای ویرایش تصویر">
          <div role="toolbar" aria-label="ابزارهای ویرایش تصویر" className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 p-1 shadow-sm backdrop-blur-md">
            <button type="button" aria-label="چرخش پادساعت‌گرد" title="چرخش موقت ۹۰ درجه پادساعت‌گرد" disabled={rotatingIds.has(activeImage.id)} onClick={() => stageRotation(activeImage, "counterclockwise")} className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/15 active:bg-white/20 disabled:opacity-40"><Icons.rotateLeft width={19} height={19} /></button>
            <button type="button" aria-label="چرخش ساعت‌گرد" title="چرخش موقت ۹۰ درجه ساعت‌گرد" disabled={rotatingIds.has(activeImage.id)} onClick={() => stageRotation(activeImage, "clockwise")} className="flex h-10 w-10 items-center justify-center rounded-lg text-white transition-colors hover:bg-white/15 active:bg-white/20 disabled:opacity-40"><Icons.rotateRight width={19} height={19} /></button>
            {(pendingTurns.get(activeImage.id) ?? 0) !== 0 && <>
              <button type="button" aria-label="لغو چرخش" disabled={rotatingIds.has(activeImage.id)} onClick={() => cancelRotation(activeImage)} className="rounded-lg px-3 py-2 text-sm text-white hover:bg-white/15 disabled:opacity-40">لغو</button>
              <button type="button" aria-label="تأیید چرخش" disabled={rotatingIds.has(activeImage.id)} onClick={() => void applyRotation(activeImage)} className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-slate-900 disabled:opacity-40">تأیید</button>
            </> }
          </div>
          {rotatingIds.has(activeImage.id) && <p role="status" className="text-xs text-white/80">در حال چرخاندن و ذخیره…</p>}
          {rotationMessage && <p role={rotationFailed ? "alert" : "status"} className={rotationFailed ? "max-w-full text-center text-xs text-red-200" : "max-w-full text-center text-xs text-white/80"}>{rotationMessage}</p>}
        </div>
        <div className="flex flex-none items-center justify-center gap-4 pt-2"><button type="button" aria-label="تصویر قبلی" disabled={viewerIndex === 0} onClick={() => { cancelRotation(activeImage); setViewerIndex((index) => index == null ? null : Math.max(0, index - 1)); resetImageTransform(); setRotationMessage(null); }} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 disabled:opacity-30"><span aria-hidden="true">→</span></button><span className="text-sm tabular-nums" dir="ltr">{toLatinDigits((viewerIndex ?? 0) + 1)} / {toLatinDigits(images.length)}</span><button type="button" aria-label="تصویر بعدی" disabled={viewerIndex === images.length - 1} onClick={() => { cancelRotation(activeImage); setViewerIndex((index) => index == null ? null : Math.min(images.length - 1, index + 1)); resetImageTransform(); setRotationMessage(null); }} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10 disabled:opacity-30"><span aria-hidden="true">←</span></button></div>
      </div>}
    </div>
  );
}
