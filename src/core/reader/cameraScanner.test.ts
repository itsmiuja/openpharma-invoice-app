// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { CameraScanner, createDetector, createNativeDetector } from "./cameraScanner";

beforeEach(() => {
  // suppress jsdom "Not implemented: HTMLCanvasElement.getContext" noise
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => null);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (globalThis as any).BarcodeDetector;
});

describe("engine selection", () => {
  it("returns ZXing as the main/default detector", async () => {
    const det = await createDetector();
    expect(det.name).toBe("ZXing");
  });

  it("does not call or select BarcodeDetector in the normal path even when it supports data_matrix", async () => {
    const getSupportedFormats = vi.fn().mockResolvedValue(["data_matrix", "qr_code", "code_128"]);
    const detect = vi.fn().mockResolvedValue([]);
    const BD = vi.fn().mockImplementation(function (this: any) {
      this.detect = detect;
    });
    (BD as any).getSupportedFormats = getSupportedFormats;
    (globalThis as any).BarcodeDetector = BD;

    const det = await createDetector();

    expect(det.name).toBe("ZXing");
    expect(getSupportedFormats).not.toHaveBeenCalled();
    expect(BD).not.toHaveBeenCalled();
  });

  it("keeps ZXing DATA_MATRIX/TRY_HARDER and other format settings unchanged", async () => {
    const det: any = await createDetector();
    const hints: Map<unknown, unknown> = det.reader.hints;
    expect(hints.get(DecodeHintType.TRY_HARDER)).toBe(true);
    expect(hints.get(DecodeHintType.POSSIBLE_FORMATS)).toEqual([
      BarcodeFormat.DATA_MATRIX,
      BarcodeFormat.QR_CODE,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.ITF,
    ]);
  });
});

describe("ZXing detector scanning", () => {
  function mockCanvasContext() {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (type: string) {
      if (type === "2d") {
        return {
          drawImage: vi.fn(),
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            data: new Uint8ClampedArray(w * h * 4),
            width: w,
            height: h,
          }),
        } as unknown as RenderingContext;
      }
      return null;
    } as any);
  }

  it("uses ZXing to scan and returns [] for an empty frame (NotFound handled)", async () => {
    mockCanvasContext();
    const det = await createDetector();
    expect(det.name).toBe("ZXing");
    const video = { videoWidth: 100, videoHeight: 100 } as unknown as HTMLVideoElement;
    const result = await det.detect(video);
    expect(result).toEqual([]);
  });

  it("returns decoded text when ZXing finds a barcode", async () => {
    mockCanvasContext();
    const det: any = await createDetector();
    det.reader.decodeWithState = vi.fn().mockReturnValue({ getText: () => "0106260154601124" });
    const video = { videoWidth: 100, videoHeight: 100 } as unknown as HTMLVideoElement;
    const result = await det.detect(video);
    expect(result).toEqual(["0106260154601124"]);
  });
});

describe("CameraScanner normal execution path", () => {
  it("uses ZXing engine and never consults BarcodeDetector during start", async () => {
    vi.useFakeTimers();

    const getSupportedFormats = vi.fn().mockResolvedValue(["data_matrix"]);
    const nativeDetect = vi.fn().mockResolvedValue([]);
    const BD = vi.fn().mockImplementation(function (this: any) {
      this.detect = nativeDetect;
    });
    (BD as any).getSupportedFormats = getSupportedFormats;
    (globalThis as any).BarcodeDetector = BD;

    const track = {
      stop: vi.fn(),
      getCapabilities: vi.fn(() => ({})),
      applyConstraints: vi.fn().mockResolvedValue(undefined),
    };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const originalMediaDevices = navigator.mediaDevices;
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia },
      configurable: true,
      writable: true,
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const onRaw = vi.fn();
    const scanner = new CameraScanner(video, { onRaw }, 100000);
    try {
      await scanner.start();

      expect(scanner.engineName).toBe("ZXing");
      expect(getSupportedFormats).not.toHaveBeenCalled();
      expect(BD).not.toHaveBeenCalled();
      expect(getUserMedia).toHaveBeenCalledTimes(1);
    } finally {
      scanner.stop();
      Object.defineProperty(navigator, "mediaDevices", {
        value: originalMediaDevices,
        configurable: true,
        writable: true,
      });
    }
  });
});

describe("native detector code is kept out of main path (for comparison/restore)", () => {
  it("createNativeDetector can still build a native detector when BarcodeDetector is available", async () => {
    const getSupportedFormats = vi.fn().mockResolvedValue(["data_matrix", "qr_code"]);
    const detect = vi.fn().mockResolvedValue([{ rawValue: "abc" }]);
    const BD = vi.fn().mockImplementation(function (this: any) {
      this.detect = detect;
    });
    (BD as any).getSupportedFormats = getSupportedFormats;
    (globalThis as any).BarcodeDetector = BD;

    const det = await createNativeDetector();
    expect(det?.name).toBe("BarcodeDetector");
    expect(getSupportedFormats).toHaveBeenCalledTimes(1);
    expect(BD).toHaveBeenCalledWith({ formats: ["data_matrix", "qr_code"] });

    // also confirm it can detect
    const video = { videoWidth: 100, videoHeight: 100 } as unknown as HTMLVideoElement;
    const result = await det!.detect(video);
    expect(detect).toHaveBeenCalledWith(video);
    expect(result).toEqual(["abc"]);
  });

  it("createNativeDetector returns null when BarcodeDetector is unavailable", async () => {
    delete (globalThis as any).BarcodeDetector;
    const det = await createNativeDetector();
    expect(det).toBeNull();
  });
});

describe("camera selection", () => {
  function makeTrack(overrides: {
    label?: string;
    deviceId?: string;
    facingMode?: string;
    width?: number;
    height?: number;
    frameRate?: number;
    capabilities?: Record<string, unknown>;
    settings?: Record<string, unknown>;
  } = {}) {
    const settings = {
      deviceId: overrides.deviceId ?? "",
      facingMode: overrides.facingMode,
      width: overrides.width ?? 1920,
      height: overrides.height ?? 1080,
      frameRate: overrides.frameRate ?? 30,
      ...(overrides.settings ?? {}),
    };
    const capabilities = overrides.capabilities ?? {};
    return {
      label: overrides.label ?? "",
      stop: vi.fn(),
      getCapabilities: vi.fn(() => capabilities),
      getSettings: vi.fn(() => settings),
      applyConstraints: vi.fn().mockResolvedValue(undefined),
    };
  }

  function makeStream(track: ReturnType<typeof makeTrack>) {
    return {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream;
  }

  function setupMediaDevices(config: {
    devices: MediaDeviceInfo[];
    streamsByDeviceId: Record<string, ReturnType<typeof makeTrack>>;
    bootstrapTrack: ReturnType<typeof makeTrack>;
  }) {
    const getUserMedia = vi.fn().mockImplementation(async (req: any) => {
      const exact = req?.video?.deviceId?.exact;
      if (exact) {
        const track = config.streamsByDeviceId[exact];
        if (!track) throw Object.assign(new Error("not found"), { name: "NotFoundError" });
        return makeStream(track);
      }
      return makeStream(config.bootstrapTrack);
    });
    const enumerateDevices = vi.fn().mockResolvedValue(config.devices);
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
      writable: true,
    });
    return { getUserMedia, enumerateDevices };
  }

  it("selects the rear camera with better close-focus capability for small barcodes", async () => {
    vi.useFakeTimers();
    const bootstrapTrack = makeTrack({
      label: "camera2 0, facing back",
      deviceId: "back-main",
      facingMode: "environment",
      capabilities: {
        facingMode: ["environment"],
        focusMode: ["continuous", "auto"],
        focusDistance: { min: 0.1, max: 1, step: 0.01 },
        width: { min: 640, max: 1920 },
        height: { min: 480, max: 1080 },
      },
    });
    const macroTrack = makeTrack({
      label: "camera2 2, facing back",
      deviceId: "back-macro",
      facingMode: "environment",
      capabilities: {
        facingMode: ["environment"],
        focusMode: ["continuous", "manual"],
        focusDistance: { min: 0.02, max: 0.2, step: 0.01 },
        width: { min: 640, max: 1920 },
        height: { min: 480, max: 1080 },
      },
    });
    const frontTrack = makeTrack({
      label: "camera2 1, facing front",
      deviceId: "front-1",
      facingMode: "user",
      capabilities: {
        facingMode: ["user"],
        focusMode: ["continuous"],
        focusDistance: { min: 0.01, max: 0.1, step: 0.01 },
      },
    });

    // probe/open calls for macro will create fresh tracks; bootstrap is reused
    const macroProbeTrack = makeTrack({
      label: "camera2 2, facing back",
      deviceId: "back-macro",
      facingMode: "environment",
      capabilities: macroTrack.getCapabilities(),
      settings: macroTrack.getSettings(),
    });
    const macroOpenTrack = makeTrack({
      label: "camera2 2, facing back",
      deviceId: "back-macro",
      facingMode: "environment",
      capabilities: macroTrack.getCapabilities(),
      settings: macroTrack.getSettings(),
    });

    const { getUserMedia, enumerateDevices } = setupMediaDevices({
      devices: [
        { deviceId: "back-main", kind: "videoinput", label: "camera2 0, facing back", groupId: "g1", toJSON() { return this; } },
        { deviceId: "front-1", kind: "videoinput", label: "camera2 1, facing front", groupId: "g2", toJSON() { return this; } },
        { deviceId: "back-macro", kind: "videoinput", label: "camera2 2, facing back", groupId: "g3", toJSON() { return this; } },
      ] as unknown as MediaDeviceInfo[],
      streamsByDeviceId: {},
      bootstrapTrack,
    });

    // Return different streams for probe and final open of the macro camera.
    let macroCallCount = 0;
    getUserMedia.mockImplementation(async (req: any) => {
      const exact = req?.video?.deviceId?.exact;
      if (exact === "back-macro") {
        macroCallCount++;
        return makeStream(macroCallCount === 1 ? macroProbeTrack : macroOpenTrack);
      }
      if (exact === "front-1") {
        return makeStream(frontTrack);
      }
      if (exact === "back-main") {
        return makeStream(bootstrapTrack);
      }
      // bootstrap (no exact deviceId)
      return makeStream(bootstrapTrack);
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();

    expect(scanner.engineName).toBe("ZXing");
    expect(enumerateDevices).toHaveBeenCalledTimes(1);
    expect(scanner.diagnostics?.selectedDeviceId).toBe("back-macro");
    expect(scanner.diagnostics?.selectionReason).toContain("selected-best-rear");
    // Front camera must never be probed/opened.
    const requestedDeviceIds = getUserMedia.mock.calls
      .map((c: any[]) => c[0]?.video?.deviceId?.exact)
      .filter(Boolean);
    expect(requestedDeviceIds).not.toContain("front-1");
    // Bootstrap was stopped when switching.
    expect(bootstrapTrack.stop).toHaveBeenCalled();

    scanner.stop();
  });

  it("keeps bootstrap when it is the only rear camera (no extra probing)", async () => {
    vi.useFakeTimers();
    const bootstrapTrack = makeTrack({
      label: "camera2 0, facing back",
      deviceId: "back-main",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"], width: { max: 1920 }, height: { max: 1080 } },
    });
    const { getUserMedia, enumerateDevices } = setupMediaDevices({
      devices: [
        { deviceId: "back-main", kind: "videoinput", label: "camera2 0, facing back", groupId: "g1", toJSON() { return this; } },
        { deviceId: "front-1", kind: "videoinput", label: "camera2 1, facing front", groupId: "g2", toJSON() { return this; } },
      ] as unknown as MediaDeviceInfo[],
      streamsByDeviceId: {},
      bootstrapTrack,
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();

    expect(enumerateDevices).toHaveBeenCalledTimes(1);
    // only bootstrap getUserMedia (no probe, no switch)
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(scanner.diagnostics?.selectedDeviceId).toBe("back-main");
    expect(scanner.diagnostics?.selectionReason).toContain("only-rear-candidate");

    scanner.stop();
  });

  it("falls back to bootstrap when enumerateDevices fails", async () => {
    vi.useFakeTimers();
    const bootstrapTrack = makeTrack({
      label: "camera2 0, facing back",
      deviceId: "back-main",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"] },
    });
    const getUserMedia = vi.fn().mockResolvedValue(makeStream(bootstrapTrack));
    const enumerateDevices = vi.fn().mockRejectedValue(new Error("nope"));
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
      writable: true,
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();

    expect(scanner.engineName).toBe("ZXing");
    expect(scanner.diagnostics?.selectionReason).toContain("enumerateDevices-failed");
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    scanner.stop();
  });

  it("falls back to bootstrap when device labels are unavailable", async () => {
    vi.useFakeTimers();
    const bootstrapTrack = makeTrack({
      label: "",
      deviceId: "id1",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"] },
    });
    const getUserMedia = vi.fn().mockResolvedValue(makeStream(bootstrapTrack));
    const enumerateDevices = vi.fn().mockResolvedValue([
      { deviceId: "id1", kind: "videoinput", label: "", groupId: "g1", toJSON() { return this; } },
      { deviceId: "id2", kind: "videoinput", label: "", groupId: "g2", toJSON() { return this; } },
    ] as unknown as MediaDeviceInfo[]);
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
      writable: true,
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();

    // Blank labels do not prevent evaluating both devices; track settings/capabilities
    // are available after opening each candidate and the bootstrap wins an equal-score tie.
    expect(scanner.diagnostics?.selectionReason).toContain("kept-bootstrap");
    expect(scanner.diagnostics?.candidates).toHaveLength(2);
    expect(getUserMedia).toHaveBeenCalledTimes(3);
    scanner.stop();
  });

  it("falls back when the best camera fails to open after probing", async () => {
    vi.useFakeTimers();
    const bootstrapTrack = makeTrack({
      label: "camera2 0, facing back",
      deviceId: "back-main",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"], focusDistance: { min: 0.15, max: 1 } },
    });
    const macroProbeTrack = makeTrack({
      label: "camera2 2, facing back",
      deviceId: "back-macro",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"], focusDistance: { min: 0.02, max: 0.2 } },
    });
    const bootstrapReopenTrack = makeTrack({
      label: "camera2 0, facing back",
      deviceId: "back-main",
      facingMode: "environment",
      capabilities: { facingMode: ["environment"], focusMode: ["continuous"] },
    });

    let macroOpenAttempts = 0;
    const getUserMedia = vi.fn().mockImplementation(async (req: any) => {
      const exact = req?.video?.deviceId?.exact;
      if (!exact) return makeStream(bootstrapTrack); // bootstrap
      if (exact === "back-macro") {
        macroOpenAttempts++;
        if (macroOpenAttempts === 1) return makeStream(macroProbeTrack); // probe ok
        throw Object.assign(new Error("busy"), { name: "NotReadableError" }); // final open fails
      }
      if (exact === "back-main") return makeStream(bootstrapReopenTrack); // fallback reopen
      throw Object.assign(new Error("not found"), { name: "NotFoundError" });
    });
    const enumerateDevices = vi.fn().mockResolvedValue([
      { deviceId: "back-main", kind: "videoinput", label: "camera2 0, facing back", groupId: "g1", toJSON() { return this; } },
      { deviceId: "back-macro", kind: "videoinput", label: "camera2 2, facing back", groupId: "g2", toJSON() { return this; } },
    ] as unknown as MediaDeviceInfo[]);
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
      writable: true,
    });

    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });

    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();

    // Should fall back to bootstrap device, not crash.
    expect(scanner.engineName).toBe("ZXing");
    expect(scanner.diagnostics?.selectedDeviceId).toBe("back-main");
    expect(scanner.diagnostics?.selectionReason).toContain("bootstrap-fallback");

    scanner.stop();
  });
});

describe("focus and resolution", () => {
  function makeTrack(overrides: any = {}) {
    const settings = {
      deviceId: overrides.deviceId ?? "back-main",
      facingMode: overrides.facingMode ?? "environment",
      width: overrides.width ?? 1920,
      height: overrides.height ?? 1080,
      frameRate: overrides.frameRate ?? 30,
      focusMode: overrides.focusModeSetting,
      focusDistance: overrides.focusDistanceSetting,
      ...(overrides.settings ?? {}),
    };
    const capabilities = overrides.capabilities ?? {};
    return {
      label: overrides.label ?? "camera2 0, facing back",
      stop: vi.fn(),
      getCapabilities: vi.fn(() => capabilities),
      getSettings: vi.fn(() => settings),
      applyConstraints: vi.fn().mockResolvedValue(undefined),
    };
  }
  function makeStream(track: any) {
    return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
  }
  async function startScanner(track: any) {
    const getUserMedia = vi.fn().mockResolvedValue(makeStream(track));
    const enumerateDevices = vi.fn().mockResolvedValue([
      { deviceId: "back-main", kind: "videoinput", label: track.label || "camera2 0, facing back", groupId: "g1", toJSON() { return this; } },
    ] as unknown as MediaDeviceInfo[]);
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices },
      configurable: true,
      writable: true,
    });
    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });
    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000);
    await scanner.start();
    return { scanner, getUserMedia, track, video };
  }

  it("applies continuous focus when supported and reports actual applied settings", async () => {
    vi.useFakeTimers();
    const track = makeTrack({
      capabilities: { focusMode: ["manual", "continuous"], focusDistance: { min: 0.05, max: 1, step: 0.01 } },
      focusModeSetting: "continuous",
      focusDistanceSetting: 0.2,
    });
    const { scanner, track: t } = await startScanner(track);

    expect(t.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "continuous" }] });
    expect(scanner.diagnostics?.focus.applied.join(" ")).toContain("focusMode:continuous");
    expect(scanner.diagnostics?.focus.supported.join(" ")).toContain("focusMode:[manual,continuous]");
    scanner.stop();
  });

  it("falls back to manual close focusDistance when continuous is not supported", async () => {
    vi.useFakeTimers();
    const track = makeTrack({
      capabilities: { focusMode: ["manual"], focusDistance: { min: 0.03, max: 0.5, step: 0.01 } },
      focusModeSetting: "manual",
      focusDistanceSetting: 0.03,
    });
    const { scanner, track: t } = await startScanner(track);

    expect(t.applyConstraints).toHaveBeenCalledWith({ advanced: [{ focusMode: "manual", focusDistance: 0.03 }] });
    expect(scanner.diagnostics?.focus.applied.join(" ")).toContain("focusMode:manual");
    expect(scanner.diagnostics?.focus.applied.join(" ")).toContain("focusDistance:0.03");
    scanner.stop();
  });

  it("does not fail startup when focus applyConstraints throws (reports diagnostic)", async () => {
    vi.useFakeTimers();
    const track = makeTrack({
      capabilities: { focusMode: ["continuous"] },
    });
    track.applyConstraints = vi.fn().mockRejectedValue(new Error("not supported"));
    const { scanner } = await startScanner(track);

    expect(scanner.engineName).toBe("ZXing");
    expect(scanner.diagnostics?.focus.errors.join(" ")).toContain("focusMode:continuous");
    scanner.stop();
  });

  it("does not request unsupported focus settings", async () => {
    vi.useFakeTimers();
    const track = makeTrack({
      capabilities: { focusMode: ["auto"] }, // no continuous/manual/single-shot
    });
    const { scanner, track: t } = await startScanner(track);

    expect(t.applyConstraints).not.toHaveBeenCalled();
    expect(scanner.diagnostics?.focus.skipped.join(" ")).toContain("no supported focus mode");
    scanner.stop();
  });

  it("opens an explicitly selected camera by deviceId without starting the automatic bootstrap", async () => {
    vi.useFakeTimers();
    const selectedTrack = makeTrack({ deviceId: "chosen-device", capabilities: { focusMode: ["continuous"] } });
    const selectedStream = makeStream(selectedTrack);
    const getUserMedia = vi.fn().mockResolvedValue(selectedStream);
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia, enumerateDevices: vi.fn() }, configurable: true, writable: true,
    });
    const video = document.createElement("video");
    Object.defineProperty(video, "play", { value: vi.fn().mockResolvedValue(undefined), configurable: true });
    Object.defineProperty(video, "srcObject", { value: null, configurable: true, writable: true });
    const scanner = new CameraScanner(video, { onRaw: vi.fn() }, 100000, "chosen-device");
    await scanner.start();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(getUserMedia.mock.calls[0][0].video.deviceId).toEqual({ exact: "chosen-device" });
    expect(scanner.diagnostics?.selectionReason).toBe("manual-device-selection");
    scanner.stop();
  });

  it("requests preferred 1920x1080 environment resolution and records actual settings", async () => {
    vi.useFakeTimers();
    const track = makeTrack({
      capabilities: { focusMode: ["continuous"] },
      width: 1920,
      height: 1080,
    });
    const { scanner, getUserMedia } = await startScanner(track);

    const firstCall = getUserMedia.mock.calls[0][0];
    expect(firstCall.video.width).toEqual({ ideal: 1920 });
    expect(firstCall.video.height).toEqual({ ideal: 1080 });
    expect(firstCall.video.facingMode).toEqual({ ideal: "environment" });
    expect(scanner.diagnostics?.actualSettings.width).toBe(1920);
    expect(scanner.diagnostics?.actualSettings.height).toBe(1080);
    scanner.stop();
  });
});
