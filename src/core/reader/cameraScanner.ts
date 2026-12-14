/**
 * Barcode Reader: فقط تصویر دوربین را می‌گیرد و «متن خام» بارکد را تحویل می‌دهد.
 * هیچ دانشی از GS1، فاکتور یا UI ندارد. تمام پردازش روی دستگاه انجام می‌شود و
 * هیچ تصویری به جایی ارسال نمی‌شود.
 *
 * موتور تشخیص:
 *  - ZXing موتور اصلی و پیش‌فرض است و در تمام اسکن‌ها مستقیماً استفاده می‌شود.
 *  - کد BarcodeDetector بومی نگه داشته شده اما در مسیر اجرای عادی فراخوانی/انتخاب نمی‌شود
 *    (برای مقایسه و بازگرداندن در آینده).
 */
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from "@zxing/library";

export interface Detector {
  readonly name: string;
  detect(video: HTMLVideoElement): Promise<string[]>;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
class NativeDetector implements Detector {
  readonly name = "BarcodeDetector";
  constructor(private det: any) {}
  async detect(video: HTMLVideoElement): Promise<string[]> {
    const found = await this.det.detect(video);
    return found.map((b: any) => String(b.rawValue ?? "")).filter(Boolean);
  }
}

class ZXingDetector implements Detector {
  readonly name = "ZXing";
  private reader = new MultiFormatReader();
  private canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d", { willReadFrequently: true });

  constructor() {
    const hints = new Map<DecodeHintType, unknown>();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.ITF,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    this.reader.setHints(hints);
  }

  async detect(video: HTMLVideoElement): Promise<string[]> {
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h || !this.ctx) return [];
    const scale = Math.min(1, 1280 / w);
    this.canvas.width = Math.round(w * scale);
    this.canvas.height = Math.round(h * scale);
    this.ctx.drawImage(video, 0, 0, this.canvas.width, this.canvas.height);
    try {
      const bitmap = new BinaryBitmap(new HybridBinarizer(new HTMLCanvasElementLuminanceSource(this.canvas)));
      return [this.reader.decodeWithState(bitmap).getText()];
    } catch (e) {
      const n = (e as Error)?.name ?? "";
      if (/NotFound|Checksum|Format/i.test(n)) return [];
      throw e;
    }
  }
}

export async function createDetector(): Promise<Detector> {
  return new ZXingDetector();
}

/**
 * مسیر قدیمی انتخاب موتور (BarcodeDetector بومی در صورت پشتیبانی از Data Matrix).
 * فعلاً خارج از مسیر اجرای عادی نگه داشته شده تا امکان مقایسه/بازگرداندن وجود داشته باشد.
 */
export async function createNativeDetector(): Promise<Detector | null> {
  const BD = (globalThis as any).BarcodeDetector;
  if (BD) {
    try {
      const supported: string[] = await BD.getSupportedFormats();
      if (supported.includes("data_matrix")) {
        const wanted = ["data_matrix", "qr_code", "code_128", "code_39", "ean_13", "ean_8", "itf"].filter((f) =>
          supported.includes(f),
        );
        return new NativeDetector(new BD({ formats: wanted }));
      }
    } catch {
      /* به ZXing برمی‌گردیم */
    }
  }
  return null;
}

export type ScannerErrorCode =
  | "INSECURE_CONTEXT"
  | "UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "NO_CAMERA"
  | "CAMERA_BUSY"
  | "UNKNOWN";

export class ScannerError extends Error {
  constructor(
    public code: ScannerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ScannerError";
  }
}

function mapCameraError(e: unknown): ScannerError {
  const name = (e as Error)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return new ScannerError("PERMISSION_DENIED", "دسترسی به دوربین داده نشد. در تنظیمات مرورگر اجازه‌ی دوربین را فعال کنید.");
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return new ScannerError("NO_CAMERA", "دوربینی روی این دستگاه پیدا نشد.");
  if (name === "NotReadableError" || name === "AbortError")
    return new ScannerError("CAMERA_BUSY", "دوربین توسط برنامه‌ی دیگری در حال استفاده است.");
  return new ScannerError("UNKNOWN", "راه‌اندازی دوربین ناموفق بود.");
}

export interface ScannerCallbacks {
  onRaw(raw: string): void;
  /** خطای تشخیص تصویر (غیر بحرانی؛ حلقه ادامه می‌یابد) */
  onDetectError?(e: unknown): void;
}

export class CameraScanner {
  private stream: MediaStream | null = null;
  private timer: number | null = null;
  private running = false;
  private detector: Detector | null = null;
  engineName = "";

  constructor(
    private video: HTMLVideoElement,
    private cb: ScannerCallbacks,
    private intervalMs = 110,
  ) {}

  get torchSupported(): boolean {
    const track = this.stream?.getVideoTracks()[0];
    const caps = (track as any)?.getCapabilities?.();
    return !!caps && "torch" in caps;
  }

  async setTorch(on: boolean): Promise<void> {
    const track = this.stream?.getVideoTracks()[0];
    await (track as any)?.applyConstraints({ advanced: [{ torch: on }] });
  }

  async start(): Promise<void> {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new ScannerError(
        window.isSecureContext ? "UNSUPPORTED" : "INSECURE_CONTEXT",
        window.isSecureContext
          ? "این مرورگر از دوربین پشتیبانی نمی‌کند."
          : "دسترسی به دوربین فقط در صفحات HTTPS (یا localhost) ممکن است.",
      );
    }
    this.running = true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (!this.running) {
        this.releaseStream();
        return;
      }
      // فوکوس پیوسته (در صورت پشتیبانی)
      try {
        await (this.stream.getVideoTracks()[0] as any).applyConstraints({ advanced: [{ focusMode: "continuous" }] });
      } catch {
        /* اختیاری */
      }
      this.video.srcObject = this.stream;
      this.video.muted = true;
      this.video.setAttribute("playsinline", "true");
      await this.video.play();
      this.detector ??= await createDetector();
      this.engineName = this.detector.name;
      this.schedule(0);
    } catch (e) {
      this.running = false;
      this.releaseStream();
      throw e instanceof ScannerError ? e : mapCameraError(e);
    }
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.releaseStream();
  }

  private releaseStream() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  private schedule(delay: number) {
    if (!this.running) return;
    this.timer = window.setTimeout(() => void this.tick(), delay);
  }

  private async tick() {
    if (!this.running || !this.detector) return;
    const t0 = performance.now();
    try {
      if (this.video.readyState >= 2 && !this.video.paused) {
        const raws = await this.detector.detect(this.video);
        if (!this.running) return;
        for (const raw of raws) this.cb.onRaw(raw);
      }
    } catch (e) {
      this.cb.onDetectError?.(e);
    }
    this.schedule(Math.max(10, this.intervalMs - (performance.now() - t0)));
  }
}
