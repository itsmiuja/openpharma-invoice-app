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
        setError((e as Error).message || "خطا در راه‌اندازی دوربین");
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
    });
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
  }, [wanted, attempt]);

  const toggleTorch = async () => {
    try {
      await scannerRef.current?.setTorch(!torch.on);
      setTorch((t) => ({ ...t, on: !t.on }));
    } catch {
      setTorch({ supported: false, on: false });
    }
  };

  const active = phase !== "off";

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
        <div className="absolute inset-0 flex items-center justify-between px-3 text-white">
          <span className="text-sm text-slate-300">دوربین خاموش است</span>
          <Btn className="h-10" onClick={() => setWanted(true)}>
            <Icons.camera width={18} height={18} />
            ادامه اسکن
          </Btn>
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
      {phase === "on" && engine && (
        <span className="absolute end-2 top-2 z-10 rounded bg-black/40 px-1.5 text-[10px] text-white/70" dir="ltr">
          {engine}
        </span>
      )}
    </section>
  );
}
