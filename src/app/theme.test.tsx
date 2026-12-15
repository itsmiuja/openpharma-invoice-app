// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createIndexedDbRepositories } from "../core/storage/repositories";
import { createInvoice } from "../core/invoice/invoiceOps";
import { THEME_STORAGE_KEY, ThemeProvider, useTheme } from "./theme";
import { SettingsPage } from "../pages/SettingsPage";

function ThemeProbe() {
  const { theme, setTheme } = useTheme();
  return <div><span>{theme}</span><button type="button" onClick={() => setTheme("dark")}>Switch dark</button><button type="button" onClick={() => setTheme("light")}>Switch light</button></div>;
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.dataset.theme = "light";
  document.documentElement.style.colorScheme = "light";
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.dataset.theme = "light";
  document.documentElement.style.colorScheme = "light";
});

describe("global theme", () => {
  it("defaults to Light, changes immediately across the root, and persists through a remount", () => {
    const view = render(<ThemeProvider><ThemeProbe /></ThemeProvider>);
    expect(screen.getByText("light")).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.click(screen.getByRole("button", { name: "Switch dark" }));
    expect(screen.getByText("dark")).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    view.unmount();
    render(<ThemeProvider><ThemeProbe /></ThemeProvider>);
    expect(screen.getByText("dark")).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("falls back to Light for invalid stored values", () => {
    localStorage.setItem(THEME_STORAGE_KEY, "ultraviolet");
    render(<ThemeProvider><ThemeProbe /></ThemeProvider>);
    expect(screen.getByText("light")).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe("light");
  });

  it("does not modify IndexedDB invoice data when the theme changes", async () => {
    const repos = createIndexedDbRepositories(`theme-${Math.random()}`);
    const company = { id: "theme-company", code: "THEME1", name: "Theme test" };
    await repos.companies.add(company);
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "THEME-INVOICE" });
    await repos.invoices.put(invoice);
    render(<ThemeProvider><ThemeProbe /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Switch dark" }));
    expect((await repos.invoices.get(invoice.id))?.invoice_number).toBe("THEME-INVOICE");
    expect(await repos.companies.get(company.id)).toEqual(company);
  });

  it("exposes the selected theme accurately in the settings controls", () => {
    render(<ThemeProvider><SettingsPage /></ThemeProvider>);
    fireEvent.click(screen.getByRole("button", { name: /رابط کاربری/ }));
    const themeGroup = within(screen.getByRole("group", { name: "انتخاب تم" }));
    const light = themeGroup.getByRole("button", { name: /روشن/ });
    const dark = themeGroup.getByRole("button", { name: /تاریک/ });
    expect(light.getAttribute("aria-pressed")).toBe("true");
    expect(dark.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(dark);
    expect(dark.getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
