// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const cameraMock = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn(), setTorch: vi.fn() }));
vi.mock("../core/reader/cameraScanner", () => ({
  CameraScanner: class {
    engineName = "Test camera";
    torchSupported = false;
    constructor() {}
    start() { return cameraMock.start(); }
    stop() { cameraMock.stop(); }
    setTorch() { return cameraMock.setTorch(); }
  },
}));
import { ScannerPanel } from "./ScannerPanel";

afterEach(cleanup);
beforeEach(() => {
  cameraMock.start.mockReset();
  cameraMock.stop.mockReset();
  cameraMock.setTorch.mockReset();
});

const props = { onRaw: vi.fn(), autoStart: false, compact: false, status: null };

describe("ScannerPanel stopped-camera affordance", () => {
  it("renders only a centered, accessible camera icon when off and starts on tap", async () => {
    let resolveStart!: () => void;
    cameraMock.start.mockImplementation(() => new Promise<void>((resolve) => { resolveStart = resolve; }));
    const { container } = render(<ScannerPanel {...props} />);
    const button = screen.getByRole("button", { name: "روشن کردن دوربین" });
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.textContent).toBe("");
    expect(screen.queryByText("دوربین خاموش است")).toBeNull();
    expect(screen.queryByText("ادامه اسکن")).toBeNull();
    expect(button.parentElement?.className).toContain("items-center");
    expect(button.parentElement?.className).toContain("justify-center");

    fireEvent.click(button);
    await waitFor(() => expect(cameraMock.start).toHaveBeenCalledTimes(1));
    expect(screen.getByText("در حال روشن شدن دوربین…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "روشن کردن دوربین" })).toBeNull();
    resolveStart();
    await waitFor(() => expect(screen.getByText("در حال اسکن… بارکد را در کادر نگه دارید")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "روشن کردن دوربین" })).toBeNull();
    expect(container.querySelector("video")?.className).not.toContain("opacity-0");
  });

  it("keeps startup errors and retry behavior, without showing the off icon while retrying", async () => {
    cameraMock.start.mockRejectedValueOnce(new Error("camera permission denied")).mockResolvedValueOnce(undefined);
    render(<ScannerPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "روشن کردن دوربین" }));
    expect(await screen.findByText("camera permission denied")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "روشن کردن دوربین" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تلاش مجدد" }));
    await waitFor(() => expect(cameraMock.start).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: "روشن کردن دوربین" })).toBeNull();
    await waitFor(() => expect(screen.getByText("در حال اسکن… بارکد را در کادر نگه دارید")).toBeTruthy());
  });
});
