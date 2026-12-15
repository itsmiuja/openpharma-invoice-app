import { useEffect, useRef, useState } from "react";
import { CameraScanner } from "../core/reader/cameraScanner";
import { primeAudio } from "../core/feedback";
import { cn } from "../utils/cn";
import { Btn, Icons } from "./kit";

export interface ScanStatus {
  tone: "ok" | "error";
  text: string;
}

type Phase = "off" | "starting" | "on" | "error";

/**
 * پنل دوربین. فقط «متن خام» بارکد را از Reader می‌گیرد و به والد می‌دهد (onRaw).
 * این کامپوننت هرگز به‌خاطر تغییر ردیف‌ها یا فرم دستی دوباره ساخته نمی‌شود.
 */
export function ScannerPanel({
  onRaw,
  autoStart,
  compact,
  status,
}: {
  onRaw: (raw: string) => void;
  autoStart: boolean;
  compact: boolean;
  status: ScanStatus | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<CameraScanner | null>(null);
  const onRawRef = useRef(onRaw);
  useEffect(() => {
    onRawRef.current = onRaw;
  });

  const [wanted, setWanted] = useState(autoStart);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>(autoStart ? "starting" : "off");
  const [error, setError] = useState("");
  const [torch, setTorch] = useState<{ supported: boolean; on: boolean }>({ supported: false, on: false });
  const [engine, setEngine] = useState("");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(() => {
    try { return localStorage.getItem("openpharma.scanner.deviceId"); } catch { return null; }
  });
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraMenuOpen, setCameraMenuOpen] = useState(false);
  const [cameraListError, setCameraListError] = useState("");

  useEffect(() => {
    if (!wanted) {
      setPhase("off");
      return;
    }
    const video = videoRef.current;
    if (!video) return;
    let cancelled = false;

    const start = async () => {
      setPhase("starting");
      try {
        await scanner.start();
        if (cancelled) return;
        setEngine(scanner.engineName);
        setTorch({ supported: scanner.torchSupported, on: false });
        setPhase("on");
      } catch (e) {
        if (cancelled) return;
        const message = (e as Error).message || "خطا در راه‌اندازی دوربین";
        if (selectedDeviceId) {
          try { localStorage.removeItem("openpharma.scanner.deviceId"); } catch { /* storage may be disabled */ }
          setSelectedDeviceId(null);
          setError(`دوربین ذخیره‌شده در دسترس نبود؛ انتخاب خودکار فعال شد. ${message}`);
          setAttempt((a) => a + 1);
          return;
        }
        setError(message);
        setPhase("error");
      }
    };

    const scanner = new CameraScanner(video, {
      onRaw: (r) => onRawRef.current(r),
      onStreamEnded: () => {
        if (cancelled || document.hidden) return;
        console.warn("[camera] stream ended; restarting scanner");
        scanner.stop();
        void start();
      },
    }, 110, selectedDeviceId || undefined);
    scannerRef.current = scanner;

    primeAudio();
    void start();

    // وقتی مرورگر به پس‌زمینه می‌رود، دوربین آزاد و هنگام بازگشت دوباره روشن می‌شود
    const onVisibility = () => {
      if (document.hidden) {
        scanner.stop();
      } else if (!cancelled) {
        void start();
      }
    };
    const onDeviceChange = () => {
      if (cancelled || document.hidden) return;
      console.info("[camera] devicechange detected; restarting scanner");
      scanner.stop();
      void start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
      scanner.stop();
      scannerRef.current = null;
    };
  }, [wanted, attempt, selectedDeviceId]);

  const toggleTorch = async () => {
    try {
      await scannerRef.current?.setTorch(!torch.on);
      setTorch((t) => ({ ...t, on: !t.on }));
    } catch {
      setTorch({ supported: false, on: false });
    }
  };

  const active = phase !== "off";
  const loadCameras = async () => {
    setCameraListError("");
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setCameras(devices.filter((device) => device.kind === "videoinput"));
      setCameraMenuOpen(true);
    } catch {
      setCameraListError("فهرست دوربین‌ها در دسترس نیست.");
    }
  };
  const chooseCamera = (deviceId: string) => {
    const next = deviceId || null;
    try {
      if (next) localStorage.setItem("openpharma.scanner.deviceId", next);
      else localStorage.removeItem("openpharma.scanner.deviceId");
    } catch { /* storage may be disabled */ }
    setSelectedDeviceId(next);
    setCameraMenuOpen(false);
    setError("");
  };

  return (
    <section
      aria-label="دوربین اسکن"
      className={cn(
        "relative flex-none overflow-hidden bg-slate-900",
        !active ? "h-14" : compact ? "h-[22dvh] min-h-[130px]" : "h-[32dvh] min-h-[170px] max-h-[300px]",
      )}
    >
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={cn("absolute inset-0 h-full w-full object-cover", phase !== "on" && "opacity-0")}
      />

      {phase === "on" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-[62%] w-[72%] rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.25)]" />
        </div>
      )}

      {/* وضعیت اسکن */}
      <div className="absolute inset-x-0 bottom-0 z-10 px-3 py-1.5 text-sm">
        {status ? (
          <p
            className={cn(
              "rounded-md px-2 py-1 font-medium",
              status.tone === "ok" ? "bg-emerald-600 text-white" : "bg-red-600 text-white",
            )}
            role="status"
          >
            {status.text}
          </p>
        ) : phase === "on" ? (
          <p className="inline-block rounded-md bg-black/50 px-2 py-1 text-white" role="status">
            در حال اسکن… بارکد را در کادر نگه دارید
          </p>
        ) : null}
      </div>

      {phase === "starting" && (
        <div className="absolute inset-0 flex items-center justify-center text-white">در حال روشن شدن دوربین…</div>
      )}

      {phase === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900 p-3 text-center text-sm text-white">
          <p>{error}</p>
          <Btn variant="secondary" className="h-9" onClick={() => setAttempt((a) => a + 1)}>
            تلاش مجدد
          </Btn>
        </div>
      )}

      {phase === "off" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            aria-label="روشن کردن دوربین"
            onClick={() => setWanted(true)}
            className="flex h-12 w-12 items-center justify-center rounded-full text-white transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900 active:opacity-70"
          >
            <Icons.camera width={24} height={24} />
          </button>
        </div>
      )}

      {active && (
        <div className="absolute start-2 top-2 z-10 flex gap-2">
          <button
            type="button"
            onClick={() => setWanted(false)}
            className="flex h-10 items-center gap-1 rounded-full bg-black/55 px-3 text-sm text-white active:bg-black/75"
          >
            <Icons.x width={16} height={16} />
            توقف دوربین
          </button>
          <button
            type="button"
            onClick={() => cameraMenuOpen ? setCameraMenuOpen(false) : void loadCameras()}
            className="flex h-10 items-center rounded-full bg-black/55 px-3 text-sm text-white active:bg-black/75"
          >
            تغییر دوربین
          </button>
          {phase === "on" && torch.supported && (
            <button
              type="button"
              aria-pressed={torch.on}
              onClick={toggleTorch}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-full text-white",
                torch.on ? "bg-amber-500" : "bg-black/55",
              )}
              aria-label="چراغ قوه"
            >
              <Icons.bolt width={18} height={18} />
            </button>
          )}
        </div>
      )}
      {cameraListError && (
        <p className="absolute start-2 top-14 z-20 rounded bg-red-700 px-3 py-2 text-sm text-white" role="alert">{cameraListError}</p>
      )}
      {cameraMenuOpen && (
        <div className="absolute start-2 top-14 z-20 min-w-52 rounded-lg bg-white p-2 text-slate-900 shadow-lg">
          <label className="mb-1 block text-xs text-slate-500" htmlFor="scanner-camera-select">دوربین</label>
          <select
            id="scanner-camera-select"
            value={selectedDeviceId || ""}
            onChange={(event) => chooseCamera(event.target.value)}
            className="h-10 w-full rounded border border-slate-300 bg-white px-2 text-sm"
          >
            <option value="">انتخاب خودکار</option>
            {cameras.map((camera, index) => (
              <option key={camera.deviceId} value={camera.deviceId}>
                {camera.label.trim() || `دوربین ${index + 1}`}
              </option>
            ))}
          </select>
        </div>
      )}
      {phase === "on" && engine && (
        <span className="absolute end-2 top-2 z-10 rounded bg-black/40 px-1.5 text-[10px] text-white/70" dir="ltr">
          {engine}
        </span>
      )}
    </section>
  );
}
