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

const PREFERRED_WIDTH = 1920;
const PREFERRED_HEIGHT = 1080;
const PREFERRED_FRAME_RATE = 30;
const MAX_DECODE_WIDTH = 1920;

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
    const scale = Math.min(1, MAX_DECODE_WIDTH / w);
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

export interface FocusDiagnostic {
  supported: string[];
  applied: string[];
  skipped: string[];
  errors: string[];
}

export interface CameraCandidateDiagnostic {
  deviceId: string;
  label: string;
  score: number;
  reasons: string[];
  probed: boolean;
}

export interface CameraDiagnostics {
  selectedDeviceId: string;
  selectedLabel: string;
  selectionReason: string;
  candidates: CameraCandidateDiagnostic[];
  actualSettings: Record<string, unknown>;
  focus: FocusDiagnostic;
}

function isRearLabel(label: string): boolean | null {
  const l = label.toLowerCase();
  if (/front|user|selfie|face|infrared|\bir\b/.test(l)) return false;
  if (/back|rear|environment|world|traseira|posterior/.test(l)) return true;
  return null;
}

function facingModeFromCaps(caps: MediaTrackCapabilities | null | undefined): string[] {
  if (!caps) return [];
  const fm = (caps as any).facingMode;
  if (Array.isArray(fm)) return fm.filter((v: unknown) => typeof v === "string");
  if (typeof fm === "string") return [fm];
  return [];
}

function trackFacingMode(track: MediaStreamTrack): string | undefined {
  try {
    const settings = track.getSettings?.() as any;
    if (typeof settings?.facingMode === "string") return settings.facingMode;
  } catch {
    /* ignore */
  }
  return undefined;
}

function safeGetCapabilities(track: MediaStreamTrack): MediaTrackCapabilities | null {
  try {
    if (typeof (track as any).getCapabilities === "function") {
      return (track as any).getCapabilities() as MediaTrackCapabilities;
    }
  } catch (e) {
    console.warn("[camera] getCapabilities failed:", e);
  }
  return null;
}

function safeGetSettings(track: MediaStreamTrack): MediaTrackSettings {
  try {
    if (typeof track.getSettings === "function") return track.getSettings();
  } catch (e) {
    console.warn("[camera] getSettings failed:", e);
  }
  return {} as MediaTrackSettings;
}

function scoreCameraCandidate(
  label: string,
  caps: MediaTrackCapabilities | null,
  settings: MediaTrackSettings | null,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];
  const l = (label || "").toLowerCase();

  // Facing mode from real capabilities/settings is the strongest rear/front signal.
  const capFacing = facingModeFromCaps(caps);
  const settingFacing = settings?.facingMode;
  if (capFacing.includes("environment") || settingFacing === "environment") {
    score += 100;
    reasons.push("rear-facing");
  } else if (capFacing.includes("user") || settingFacing === "user") {
    score -= 1000;
    reasons.push("front-facing");
  } else {
    const labelRear = isRearLabel(label);
    if (labelRear === true) {
      score += 60;
      reasons.push("rear-label");
    } else if (labelRear === false) {
      score -= 1000;
      reasons.push("front-label");
    } else {
      reasons.push("facing-unknown");
    }
  }

  // Focus capabilities: critical for close-range small barcode scanning.
  const focusModes: string[] = Array.isArray((caps as any)?.focusMode) ? ((caps as any).focusMode as string[]) : [];
  if (focusModes.includes("continuous")) {
    score += 50;
    reasons.push("continuous-focus");
  } else if (focusModes.includes("single-shot")) {
    score += 15;
    reasons.push("single-shot-focus");
  }
  if (focusModes.includes("manual")) {
    score += 10;
    reasons.push("manual-focus");
  }

  const focusDistance = (caps as any)?.focusDistance as { min?: number; max?: number; step?: number } | undefined;
  if (focusDistance && typeof focusDistance.min === "number") {
    if (focusDistance.min <= 0.05) {
      score += 100;
      reasons.push(`close-focus-min:${focusDistance.min}`);
    } else if (focusDistance.min <= 0.1) {
      score += 60;
      reasons.push(`near-focus-min:${focusDistance.min}`);
    } else if (focusDistance.min <= 0.2) {
      score += 20;
      reasons.push(`mid-focus-min:${focusDistance.min}`);
    } else {
      reasons.push(`far-focus-min:${focusDistance.min}`);
    }
  }

  // Resolution capability: enough detail for small DataMatrix.
  const wMax = caps?.width?.max ?? 0;
  const hMax = caps?.height?.max ?? 0;
  if (wMax >= 1920 || hMax >= 1080) {
    score += 20;
    reasons.push(`hires-cap:${wMax}x${hMax}`);
  } else if (wMax >= 1280 || hMax >= 720) {
    score += 10;
    reasons.push(`hd-cap:${wMax}x${hMax}`);
  }

  // Secondary label hints (never the sole basis for selection).
  if (/macro/.test(l)) {
    score += 30;
    reasons.push("label-hint:macro");
  }
  if (/ultra\s*wide|ultrawide|0[.,]5x?/.test(l)) {
    score += 10;
    reasons.push("label-hint:ultrawide");
  }
  if (/\btele(photo)?\b|\bzoom\b/.test(l)) {
    score -= 40;
    reasons.push("label-hint:telephoto");
  }

  return { score, reasons };
}

async function applyFocusSettings(track: MediaStreamTrack): Promise<FocusDiagnostic> {
  const diag: FocusDiagnostic = { supported: [], applied: [], skipped: [], errors: [] };
  const caps = safeGetCapabilities(track) as any;
  const settingsBefore = safeGetSettings(track) as any;

  const focusModes: string[] = Array.isArray(caps?.focusMode) ? (caps.focusMode as string[]) : [];
  const focusDistance = caps?.focusDistance as { min?: number; max?: number; step?: number } | undefined;

  if (focusModes.length > 0) {
    diag.supported.push(`focusMode:[${focusModes.join(",")}]`);
  } else {
    diag.supported.push("focusMode:not-exposed");
  }

  if (focusDistance && typeof focusDistance.min === "number") {
    diag.supported.push(
      `focusDistance:{min:${focusDistance.min},max:${focusDistance.max ?? "?"},step:${focusDistance.step ?? "?"}}`,
    );
  } else {
    diag.supported.push("focusDistance:not-exposed");
  }

  // Prefer continuous autofocus for close-range scanning: it adapts as the user moves the phone.
  if (focusModes.includes("continuous")) {
    try {
      await (track as any).applyConstraints({ advanced: [{ focusMode: "continuous" }] });
      const after = safeGetSettings(track) as any;
      const reported = after?.focusMode ?? "unknown";
      diag.applied.push(`focusMode:continuous(reported:${reported})`);
      console.info("[camera] focus applied:", { requested: "continuous", reported, before: settingsBefore?.focusMode ?? "unknown" });
    } catch (e) {
      const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      diag.errors.push(`focusMode:continuous -> ${msg}`);
      console.warn("[camera] focusMode:continuous applyConstraints failed:", e);
    }
  } else if (focusModes.includes("manual") && focusDistance && typeof focusDistance.min === "number") {
    // No continuous mode: lock focus to the closest supported distance for near barcode scanning.
    const nearDistance = focusDistance.min;
    try {
      await (track as any).applyConstraints({
        advanced: [{ focusMode: "manual", focusDistance: nearDistance }],
      });
      const after = safeGetSettings(track) as any;
      diag.applied.push(
        `focusMode:manual(reported:${after?.focusMode ?? "unknown"}),focusDistance:${nearDistance}(reported:${after?.focusDistance ?? "unknown"})`,
      );
      console.info("[camera] focus applied (manual close-distance fallback):", {
        requested: { focusMode: "manual", focusDistance: nearDistance },
        reported: { focusMode: after?.focusMode, focusDistance: after?.focusDistance },
      });
    } catch (e) {
      const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      diag.errors.push(`focusMode:manual+focusDistance:${nearDistance} -> ${msg}`);
      console.warn("[camera] manual focusDistance applyConstraints failed:", e);
    }
  } else if (focusModes.includes("single-shot")) {
    // Last-resort focus mode: better than leaving an unsupported mode request.
    try {
      await (track as any).applyConstraints({ advanced: [{ focusMode: "single-shot" }] });
      const after = safeGetSettings(track) as any;
      diag.applied.push(`focusMode:single-shot(reported:${after?.focusMode ?? "unknown"})`);
      console.info("[camera] focus applied (single-shot fallback):", { reported: after?.focusMode ?? "unknown" });
    } catch (e) {
      const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      diag.errors.push(`focusMode:single-shot -> ${msg}`);
      console.warn("[camera] focusMode:single-shot applyConstraints failed:", e);
    }
  } else {
    diag.skipped.push("no supported focus mode exposed; left browser default");
    console.info("[camera] no focusMode capability exposed; using browser default focus behavior");
  }

  // focusDistance is intentionally not forced when continuous mode is active:
  // continuous autofocus is the best match for close-range scanning where hand distance varies.
  // focusDistance.min is still used above for camera selection and as a manual-mode fallback.

  return diag;
}

function buildVideoConstraints(deviceId?: string): MediaTrackConstraints {
  const constraints: MediaTrackConstraints = {
    width: { ideal: PREFERRED_WIDTH },
    height: { ideal: PREFERRED_HEIGHT },
    frameRate: { ideal: PREFERRED_FRAME_RATE, max: 30 },
  };
  if (deviceId) {
    constraints.deviceId = { exact: deviceId };
  } else {
    constraints.facingMode = { ideal: "environment" };
  }
  return constraints;
}

async function requestCameraStream(deviceId?: string): Promise<MediaStream> {
  const constraints = buildVideoConstraints(deviceId);
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: constraints });
  } catch (e) {
    if (deviceId) {
      // Let caller decide fallback (so diagnostics stay accurate).
      console.warn("[camera] getUserMedia failed for specific deviceId:", { deviceId, error: e });
      throw e;
    }
    // Preferred constraints failed on generic request: retry with minimal environment hint.
    console.warn("[camera] getUserMedia failed with preferred constraints, retrying with minimal environment constraints:", e);
    return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
  }
}

function stopStream(stream: MediaStream | null | undefined) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch (e) {
      console.warn("[camera] failed to stop track:", e);
    }
  }
}

function describeTrack(track: MediaStreamTrack): Record<string, unknown> {
  const settings = safeGetSettings(track) as any;
  const caps = safeGetCapabilities(track) as any;
  return {
    label: track.label,
    deviceId: settings?.deviceId ?? "",
    facingMode: settings?.facingMode ?? null,
    width: settings?.width ?? null,
    height: settings?.height ?? null,
    frameRate: settings?.frameRate ?? null,
    focusMode: settings?.focusMode ?? null,
    focusDistance: settings?.focusDistance ?? null,
    hasFocusModeCapability: Array.isArray(caps?.focusMode) ? caps.focusMode : null,
    focusDistanceCapability: caps?.focusDistance ?? null,
  };
}

async function probeCameraDevice(deviceId: string): Promise<{ caps: MediaTrackCapabilities | null; settings: MediaTrackSettings | null } | null> {
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: { exact: deviceId } } });
    const track = stream.getVideoTracks()[0];
    if (!track) return null;
    const caps = safeGetCapabilities(track);
    const settings = safeGetSettings(track);
    return { caps, settings };
  } catch (e) {
    console.warn("[camera] probe failed for device:", { deviceId, error: e });
    return null;
  } finally {
    stopStream(stream);
  }
}

async function selectBestRearCamera(
  bootstrapStream: MediaStream,
  isCancelled: () => boolean,
): Promise<{ stream: MediaStream; diagnostics: CameraDiagnostics }> {
  const bootstrapTrack = bootstrapStream.getVideoTracks()[0];
  const bootstrapSettings = safeGetSettings(bootstrapTrack);
  const bootstrapCaps = safeGetCapabilities(bootstrapTrack);
  const bootstrapDeviceId = ((bootstrapSettings as any).deviceId as string) || "";
  const bootstrapLabel = bootstrapTrack?.label || "";

  const diagnostics: CameraDiagnostics = {
    selectedDeviceId: bootstrapDeviceId,
    selectedLabel: bootstrapLabel,
    selectionReason: "bootstrap-environment-stream",
    candidates: [],
    actualSettings: bootstrapTrack ? describeTrack(bootstrapTrack) : {},
    focus: { supported: [], applied: [], skipped: [], errors: [] },
  };

  let devices: MediaDeviceInfo[] = [];
  try {
    if (typeof navigator.mediaDevices.enumerateDevices === "function") {
      devices = await navigator.mediaDevices.enumerateDevices();
    } else {
      diagnostics.selectionReason = "enumerateDevices-unavailable:bootstrap-environment-stream";
      console.warn("[camera] enumerateDevices not available; using bootstrap environment stream");
      return { stream: bootstrapStream, diagnostics };
    }
  } catch (e) {
    diagnostics.selectionReason = "enumerateDevices-failed:bootstrap-environment-stream";
    console.warn("[camera] enumerateDevices failed; using bootstrap environment stream:", e);
    return { stream: bootstrapStream, diagnostics };
  }

  if (isCancelled()) {
    stopStream(bootstrapStream);
    throw new ScannerError("UNKNOWN", "راه‌اندازی دوربین لغو شد.");
  }

  const videoInputs = devices.filter((d) => d.kind === "videoinput");
  console.info("[camera] cameras discovered:", { count: videoInputs.length });
  // Labels are often blank or generic even after permission. Treat them as unknown,
  // not as evidence that the bootstrap camera is the best one; probe their tracks.
  const rearCandidates = videoInputs.filter((d) => isRearLabel(d.label) !== false);
  const bootstrapIsRear = isRearLabel(bootstrapLabel) === true || trackFacingMode(bootstrapTrack) === "environment";
  const bootstrapInRearList = bootstrapDeviceId !== "" && rearCandidates.some((d) => d.deviceId === bootstrapDeviceId);

  const bootstrapScore = scoreCameraCandidate(bootstrapLabel, bootstrapCaps, bootstrapSettings);
  const candidates: CameraCandidateDiagnostic[] = [];

  if (bootstrapIsRear || bootstrapInRearList || rearCandidates.length === 0) {
    candidates.push({
      deviceId: bootstrapDeviceId,
      label: bootstrapLabel,
      score: bootstrapScore.score,
      reasons: [...bootstrapScore.reasons, "bootstrap"],
      probed: true,
    });
  }

  const otherRear = rearCandidates.filter((d) => d.deviceId !== bootstrapDeviceId);

  // No other rear cameras to compare: keep bootstrap.
  if (otherRear.length === 0) {
    diagnostics.candidates = candidates;
    diagnostics.selectionReason = bootstrapCandidateReason(diagnostics, candidates, "only-rear-candidate");
    console.info("[camera] selected camera (single rear / bootstrap):", {
      selected: { deviceId: bootstrapDeviceId, label: bootstrapLabel },
      reason: diagnostics.selectionReason,
      candidates,
    });
    return { stream: bootstrapStream, diagnostics };
  }

  // Multiple rear cameras: stop bootstrap before probing to avoid concurrent-camera conflicts on Android.
  stopStream(bootstrapStream);

  for (const device of otherRear) {
    if (isCancelled()) {
      throw new ScannerError("UNKNOWN", "راه‌اندازی دوربین لغو شد.");
    }
    const probed = await probeCameraDevice(device.deviceId);
    if (!probed) {
      candidates.push({
        deviceId: device.deviceId,
        label: device.label,
        score: -500,
        reasons: ["probe-failed"],
        probed: true,
      });
      continue;
    }
    const scored = scoreCameraCandidate(device.label, probed.caps, probed.settings);
    candidates.push({
      deviceId: device.deviceId,
      label: device.label,
      score: scored.score,
      reasons: scored.reasons,
      probed: true,
    });
  }

  diagnostics.candidates = candidates;

  // Pick the highest-scoring candidate. On tie, prefer bootstrap (stable default).
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  const bootstrapCandidate = candidates.find((c) => c.deviceId === bootstrapDeviceId);
  const bootstrapScoreValue = bootstrapCandidate?.score ?? -Infinity;
  const shouldSwitch = best.deviceId !== bootstrapDeviceId && best.score > bootstrapScoreValue;
  const chosen = shouldSwitch ? best : (bootstrapCandidate ?? best);

  if (isCancelled()) {
    throw new ScannerError("UNKNOWN", "راه‌اندازی دوربین لغو شد.");
  }

  // Open chosen camera. Fall back to bootstrap device, then to generic environment.
  let selectedStream: MediaStream | null = null;
  let selectionReason = shouldSwitch
    ? `selected-best-rear:${chosen.reasons.join(",")}`
    : `kept-bootstrap:${(bootstrapCandidate ?? chosen).reasons.join(",")}`;

  const tryOpen = async (deviceId: string | undefined, reason: string): Promise<MediaStream | null> => {
    try {
      return await requestCameraStream(deviceId);
    } catch (e) {
      console.warn("[camera] failed to open camera candidate:", { deviceId, reason, error: e });
      return null;
    }
  };

  // Try chosen device first.
  selectedStream = await tryOpen(chosen.deviceId || undefined, "chosen");
  if (!selectedStream && shouldSwitch && bootstrapDeviceId) {
    // Fallback to bootstrap device if chosen failed.
    selectedStream = await tryOpen(bootstrapDeviceId, "bootstrap-fallback");
    if (selectedStream) selectionReason = `chosen-open-failed:bootstrap-fallback:${chosen.reasons.join(",")}`;
  }
  if (!selectedStream) {
    // Final fallback: generic environment.
    selectedStream = await tryOpen(undefined, "generic-environment-fallback");
    if (selectedStream) selectionReason = `device-open-failed:generic-environment-fallback`;
  }
  if (!selectedStream) {
    throw new ScannerError("NO_CAMERA", "دوربین پشتی پیدا نشد یا باز نشد.");
  }

  if (isCancelled()) {
    stopStream(selectedStream);
    throw new ScannerError("UNKNOWN", "راه‌اندازی دوربین لغو شد.");
  }

  const selectedTrack = selectedStream.getVideoTracks()[0];
  const selectedSettings = selectedTrack ? safeGetSettings(selectedTrack) : ({} as MediaTrackSettings);
  diagnostics.selectedDeviceId = ((selectedSettings as any).deviceId as string) || chosen.deviceId || "";
  diagnostics.selectedLabel = selectedTrack?.label || chosen.label || "";
  diagnostics.selectionReason = selectionReason;
  diagnostics.actualSettings = selectedTrack ? describeTrack(selectedTrack) : diagnostics.actualSettings;

  console.info("[camera] selected camera:", {
    selected: { deviceId: diagnostics.selectedDeviceId, label: diagnostics.selectedLabel },
    reason: diagnostics.selectionReason,
    candidates,
  });

  return { stream: selectedStream, diagnostics };
}

function bootstrapCandidateReason(
  diagnostics: CameraDiagnostics,
  candidates: CameraCandidateDiagnostic[],
  fallback: string,
): string {
  const c = candidates.find((x) => x.deviceId === diagnostics.selectedDeviceId);
  return c ? `${fallback}:${c.reasons.join(",")}` : fallback;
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
  /** جریان دوربین به‌طور غیرمنتظره قطع شد (مثلاً قطع/تغییر دستگاه) */
  onStreamEnded?(): void;
}

export class CameraScanner {
  private stream: MediaStream | null = null;
  private timer: number | null = null;
  private running = false;
  private detector: Detector | null = null;
  engineName = "";
  diagnostics: CameraDiagnostics | null = null;

  constructor(
    private video: HTMLVideoElement,
    private cb: ScannerCallbacks,
    private intervalMs = 110,
    private preferredDeviceId?: string,
  ) {}

  get torchSupported(): boolean {
    const track = this.stream?.getVideoTracks()[0];
    const caps = safeGetCapabilities(track as MediaStreamTrack) as any;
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
      // Explicit device selection overrides the automatic rear-camera ranking.
      if (this.preferredDeviceId) {
        const stream = await requestCameraStream(this.preferredDeviceId);
        if (!this.running) {
          stopStream(stream);
          return;
        }
        const track = stream.getVideoTracks()[0];
        const settings = track ? safeGetSettings(track) : ({} as MediaTrackSettings);
        this.stream = stream;
        this.diagnostics = {
          selectedDeviceId: (settings as any).deviceId || this.preferredDeviceId,
          selectedLabel: track?.label || "",
          selectionReason: "manual-device-selection",
          candidates: [],
          actualSettings: track ? describeTrack(track) : {},
          focus: { supported: [], applied: [], skipped: [], errors: [] },
        };
      } else {
        // 1) Open a bootstrap environment camera (permission + labels + default rear stream).
        const bootstrap = await requestCameraStream();
        if (!this.running) {
          stopStream(bootstrap);
          return;
        }
        // 2) Select the best rear camera (close-focus / small-barcode friendly) when evidence exists.
        const selected = await selectBestRearCamera(bootstrap, () => !this.running);
        this.stream = selected.stream;
        this.diagnostics = selected.diagnostics;
      }

      if (!this.running) {
        this.releaseStream();
        return;
      }

      // 3) Apply supported focus settings (continuous preferred, close/manual fallback).
      const track = this.stream.getVideoTracks()[0];
      if (track) {
        try {
          this.diagnostics.focus = await applyFocusSettings(track);
        } catch (e) {
          // Focus setup must never break camera startup.
          const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          this.diagnostics.focus.errors.push(`focus-setup:${msg}`);
          console.warn("[camera] focus setup failed (non-fatal):", e);
        }
      }

      // 4) Attach stream to video and start playback.
      this.video.srcObject = this.stream;
      this.video.muted = true;
      this.video.setAttribute("playsinline", "true");
      await this.video.play();

      // 5) Record actual runtime settings/resolution for diagnostics.
      const activeTrack = this.stream.getVideoTracks()[0];
      if (activeTrack) {
        this.diagnostics.actualSettings = describeTrack(activeTrack);
        activeTrack.addEventListener?.("ended", () => {
          if (!this.running) return;
          console.warn("[camera] video track ended unexpectedly");
          this.running = false;
          if (this.timer !== null) clearTimeout(this.timer);
          this.timer = null;
          this.releaseStream();
          this.cb.onStreamEnded?.();
        });
      }
      console.info("[camera] ready:", {
        engine: "ZXing (default)",
        selected: {
          deviceId: this.diagnostics.selectedDeviceId,
          label: this.diagnostics.selectedLabel,
          reason: this.diagnostics.selectionReason,
        },
        actualVideo: { width: this.video.videoWidth, height: this.video.videoHeight },
        trackSettings: this.diagnostics.actualSettings,
        focus: this.diagnostics.focus,
      });

      // 6) Start decode loop (ZXing is the default engine).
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
    stopStream(this.stream);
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
