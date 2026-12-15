// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SettingsPage } from "../SettingsPage";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("دسته‌بندی تنظیمات و داشبورد حافظه", () => {
  it("ارتباطات و حافظه از پوستهٔ دسته‌بندی‌شده قابل دسترسی هستند؛ refresh دوباره estimate می‌گیرد", async () => {
    const estimate = vi.fn().mockResolvedValue({ usage: 2 * 1024 * 1024, quota: 8 * 1024 * 1024 });
    const persisted = vi.fn().mockResolvedValue(false);
    Object.defineProperty(navigator, "storage", { configurable: true, value: { estimate, persisted } });
    render(<SettingsPage />);
    expect(screen.getByRole("button", { name: /ارتباطات/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /حافظه/ }));
    expect(await screen.findByText("مصرف فضای ذخیره‌سازی")).toBeTruthy();
    expect((await screen.findAllByText("2 MB")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("8 MB").length).toBeGreaterThan(0);
    expect(persisted).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "به‌روزرسانی" }));
    await waitFor(() => expect(estimate).toHaveBeenCalledTimes(2));
  });

  it("Persistent Storage فقط پس از اقدام کاربر درخواست می‌شود و نتیجهٔ تاییدشده نمایش می‌یابد", async () => {
    let isPersistent = false;
    const persist = vi.fn(async () => { isPersistent = true; return true; });
    const storage = { estimate: vi.fn().mockResolvedValue({ usage: 100, quota: 1000 }), persisted: vi.fn(async () => isPersistent), persist };
    Object.defineProperty(navigator, "storage", { configurable: true, value: storage });
    render(<SettingsPage />);
    fireEvent.click(screen.getByRole("button", { name: /حافظه/ }));
    const request = await screen.findByRole("button", { name: "درخواست ذخیره‌سازی پایدار" });
    expect(persist).not.toHaveBeenCalled();
    fireEvent.click(request);
    await screen.findByText("فعال است؛ مرورگر Persistent Storage را تأیید کرده است.");
    expect(persist).toHaveBeenCalledTimes(1);
  });
});
