// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { QuantityControl } from "./QuantityControl";
import { consumeRotaryDistance, quantityAfterRotary } from "./quantityRotary";

afterEach(cleanup);

function pointer(type: string, pointerId: number, clientY: number, target: Element) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerId, clientY, isPrimary: true, button: 0 });
  fireEvent(target, event);
}
function ControlHarness({ initial = 4 }: { initial?: number }) {
  const [value, setValue] = useState(initial);
  return <QuantityControl value={value} onChange={setValue} label="Received" />;
}

describe("QuantityControl rotary behavior", () => {
  it("uses small smooth distance increments, correct direction and clamps at zero", () => {
    expect(consumeRotaryDistance(5, 0)).toEqual({ steps: 0, remainder: 5 });
    expect(consumeRotaryDistance(7, 5)).toEqual({ steps: 1, remainder: 0 });
    expect(consumeRotaryDistance(-13, 0)).toEqual({ steps: -1, remainder: -1 });
    expect(quantityAfterRotary(4, 3)).toBe(7);
    expect(quantityAfterRotary(1, -4)).toBe(0);
  });

  it("increases on downward drag and decreases on upward drag from the number", () => {
    render(<ControlHarness />);
    const number = screen.getByRole("spinbutton");
    pointer("pointerdown", 1, 100, number);
    pointer("pointermove", 1, 124, number);
    expect(number.getAttribute("aria-valuenow")).toBe("6");
    pointer("pointerup", 1, 124, number);
    pointer("pointerdown", 2, 124, number);
    pointer("pointermove", 2, 100, number);
    expect(number.getAttribute("aria-valuenow")).toBe("4");
  });

  it("drags from the empty body between buttons; arrow areas do not initiate drag", () => {
    render(<ControlHarness />);
    const up = screen.getByRole("button", { name: /افزایش/ });
    const down = screen.getByRole("button", { name: /کاهش/ });
    const body = up.parentElement!;
    pointer("pointerdown", 3, 50, body);
    pointer("pointermove", 3, 62, body);
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("5");
    pointer("pointerup", 3, 62, body);
    pointer("pointerdown", 4, 60, up);
    pointer("pointermove", 4, 120, up);
    pointer("pointerup", 4, 120, up);
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("5");
    fireEvent.click(up);
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("6");
    fireEvent.click(down);
    expect(screen.getByRole("spinbutton").getAttribute("aria-valuenow")).toBe("5");
  });

  it("keeps rapid drag movement cumulative without losing steps; zero never goes negative", () => {
    const change = vi.fn();
    render(<QuantityControl value={2} onChange={change} label="Received" />);
    const number = screen.getByRole("spinbutton");
    pointer("pointerdown", 5, 10, number);
    pointer("pointermove", 5, 22, number);
    pointer("pointermove", 5, 34, number);
    pointer("pointermove", 5, 46, number);
    expect(change.mock.calls.map(([v]) => v)).toEqual([3, 4, 5]);
    pointer("pointerup", 5, 46, number);
    const zeroChange = vi.fn();
    cleanup(); render(<QuantityControl value={0} onChange={zeroChange} label="Received" />);
    fireEvent.click(screen.getByRole("button", { name: /کاهش/ }));
    expect(zeroChange).not.toHaveBeenCalled();
  });

  it("animates an increment upward and a decrement downward with both values in the rolling viewport", async () => {
    const change = vi.fn();
    function AnimationHarness() {
      const [value, setValue] = useState(9);
      return <><button onClick={() => setValue(10)}>next</button><button onClick={() => setValue(9)}>previous</button><QuantityControl value={value} onChange={change} label="Received" /></>;
    }
    render(<AnimationHarness />);
    const number = screen.getByRole("spinbutton");
    fireEvent.click(screen.getByText("next"));
    await waitFor(() => expect(number.querySelectorAll("span[aria-hidden='true']")[0].getAttribute("style")).toContain("translateY(-100%)"));
    const visibleRollers = number.querySelectorAll("span[aria-hidden='true']");
    expect(visibleRollers[0].textContent).toBe("9");
    expect(visibleRollers[0].getAttribute("style")).toContain("translateY(-100%)");
    expect(visibleRollers[1].textContent).toBe("10");
    expect(visibleRollers[1].getAttribute("style")).toContain("translateY(0%)");
    await waitFor(() => expect(number.getAttribute("aria-valuenow")).toBe("10"));
    fireEvent.click(screen.getByText("previous"));
    await waitFor(() => expect(number.querySelectorAll("span[aria-hidden='true']")[0].getAttribute("style")).toContain("translateY(100%)"));
    expect(number.querySelectorAll("span[aria-hidden='true']")[1].textContent).toBe("9");
  });

  it("wheel down increments and wheel up decrements while preventing page scroll", () => {
    const change = vi.fn();
    const { container } = render(<QuantityControl value={4} onChange={change} label="Received" />);
    const wheelDown = new WheelEvent("wheel", { deltaY: 50, bubbles: true, cancelable: true });
    container.firstElementChild!.dispatchEvent(wheelDown);
    expect(wheelDown.defaultPrevented).toBe(true);
    expect(change).toHaveBeenLastCalledWith(5);
    const wheelUp = new WheelEvent("wheel", { deltaY: -50, bubbles: true, cancelable: true });
    container.firstElementChild!.dispatchEvent(wheelUp);
    expect(change).toHaveBeenLastCalledWith(3);
  });
});
