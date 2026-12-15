// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(cleanup);
import { QuantityControl } from "./QuantityControl";

describe("QuantityControl", () => {
  it("increments/decrements by one and wheel prevents page scrolling", () => {
    const change = vi.fn(); render(<QuantityControl value={1} onChange={change} label="Received" />);
    fireEvent.click(screen.getByRole("button", { name: /افزایش/ })); expect(change).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: /کاهش/ })); expect(change).toHaveBeenLastCalledWith(0);
    const control = screen.getByRole("spinbutton");
    const wheel = new WheelEvent("wheel", { deltaY: -100, cancelable: true, bubbles: true });
    control.parentElement!.dispatchEvent(wheel);
    expect(wheel.defaultPrevented).toBe(true); expect(change).toHaveBeenLastCalledWith(2);
  });
  it("rotates by touch distance with upward increasing and downward decreasing", () => {
    const change = vi.fn(); render(<QuantityControl value={3} onChange={change} label="Received" />);
    const control = screen.getByRole("spinbutton");
    fireEvent.touchStart(control, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(control, { touches: [{ clientY: 50 }] }); expect(change).toHaveBeenLastCalledWith(5);
    fireEvent.touchEnd(control);
    fireEvent.touchStart(control, { touches: [{ clientY: 50 }] });
    fireEvent.touchMove(control, { touches: [{ clientY: 100 }] }); expect(change).toHaveBeenLastCalledWith(1);
  });
});
