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
