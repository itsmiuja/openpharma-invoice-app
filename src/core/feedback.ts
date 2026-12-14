/** بازخورد صوتی/لرزشی اسکن (بهترین تلاش؛ خطاها نادیده گرفته می‌شوند) */
let ctx: AudioContext | null = null;

export function primeAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    /* ignore */
  }
}

export function feedback(kind: "ok" | "error") {
  try {
    if (ctx) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = kind === "ok" ? 1000 : 260;
      osc.type = kind === "ok" ? "sine" : "square";
      gain.gain.value = 0.08;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + (kind === "ok" ? 0.09 : 0.25));
    }
    navigator.vibrate?.(kind === "ok" ? 40 : [80, 40, 80]);
  } catch {
    /* ignore */
  }
}
