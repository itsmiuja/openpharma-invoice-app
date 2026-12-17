// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const referenceDb = vi.hoisted(() => ({ executeQuery: vi.fn() }));
vi.mock("../core/referenceDb/referenceDb", () => ({ executeQuery: referenceDb.executeQuery }));

import { ProductsPage } from "./ProductsPage";

const product = (overrides: Record<string, unknown> = {}) => ({
  irc_no: "10001",
  subsystem_id: "1",
  subsystem_title: "دارو",
  fa_brand_name: "آموکسی‌سیلین",
  en_brand_name: "Amoxicillin",
  index_name: "آموکسی‌سیلین 500",
  gtin: "06260154601124",
  issuance_date: "2025-01-01",
  expiration_date: null,
  create_date: "2025-01-02",
  package_count: 1,
  is_temporary_irc: 0,
  license_owner: "شرکت نمونه",
  license_owner_national_id: "0012345678",
  brand_owner: "مالک نمونه",
  brand_owner_country: "ایران",
  producer: "تولیدکننده نمونه",
  producer_country: "ایران",
  ...overrides,
});

beforeEach(() => {
  referenceDb.executeQuery.mockReset();
  referenceDb.executeQuery.mockResolvedValue([]);
});
afterEach(cleanup);

describe("صفحه کالاها", () => {
  it("برای کمتر از سه حرف Query نمی‌فرستد و جست‌وجوی نرمال‌شده را پارامتری و محدود اجرا می‌کند", async () => {
    referenceDb.executeQuery.mockResolvedValue([product()]);
    render(<ProductsPage />);
    const input = screen.getByRole("searchbox", { name: "جست‌وجوی کالا" });

    expect(screen.getByText("برای جست‌وجو حداقل ۳ حرف وارد کنید")).toBeTruthy();
    fireEvent.change(input, { target: { value: "اب" } });
    await new Promise((resolve) => window.setTimeout(resolve, 240));
    expect(referenceDb.executeQuery).not.toHaveBeenCalled();
    expect(screen.getByText("برای جست‌وجو حداقل ۳ حرف وارد کنید")).toBeTruthy();

    input.focus();
    fireEvent.change(input, { target: { value: "آمو" } });
    expect(input).toBe(document.activeElement);
    expect(await screen.findByText("آموکسی‌سیلین")).toBeTruthy();
    expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = referenceDb.executeQuery.mock.calls[0];
    expect(sql).toContain("FROM v_products_full");
    expect(sql).toContain("fa_brand_name");
    expect(sql).toContain("en_brand_name");
    expect(sql).toContain("index_name");
    expect(sql).toContain("ORDER BY irc_no COLLATE BINARY ASC");
    expect(sql).toContain("LIMIT 50");
    expect(params).toEqual(["%امو%", "%امو%", "%امو%"]);
  });

  it("همه ۱۸ فیلد را در مودال نشان می‌دهد و مقادیر NULL را به خط تیره تبدیل می‌کند", async () => {
    referenceDb.executeQuery.mockResolvedValue([product()]);
    render(<ProductsPage />);
    fireEvent.change(screen.getByRole("searchbox", { name: "جست‌وجوی کالا" }), { target: { value: "آمو" } });
    fireEvent.click(await screen.findByRole("button", { name: /جزئیات آموکسی‌سیلین/ }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByRole("term")).toHaveLength(18);
    expect(within(dialog).getByText("شماره IRC")).toBeTruthy();
    expect(within(dialog).getByText("کشور تولیدکننده")).toBeTruthy();
    expect(within(dialog).getAllByText("—").length).toBeGreaterThan(0);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("پاسخ جست‌وجوی قدیمی را پس از عبارت جدید نادیده می‌گیرد و Queryها را سریالی نگه می‌دارد", async () => {
    let resolveOld!: (rows: ReturnType<typeof product>[]) => void;
    let resolveNew!: (rows: ReturnType<typeof product>[]) => void;
    referenceDb.executeQuery
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNew = resolve; }));

    render(<ProductsPage />);
    const input = screen.getByRole("searchbox", { name: "جست‌وجوی کالا" });
    fireEvent.change(input, { target: { value: "قدیمی" } });
    await waitFor(() => expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: "جدید" } });
    await new Promise((resolve) => window.setTimeout(resolve, 230));
    expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1);

    resolveOld([product({ irc_no: "1", fa_brand_name: "نتیجه قدیمی" })]);
    await waitFor(() => expect(referenceDb.executeQuery).toHaveBeenCalledTimes(2));
    resolveNew([product({ irc_no: "2", fa_brand_name: "نتیجه جدید" })]);

    expect(await screen.findByText("نتیجه جدید")).toBeTruthy();
    expect(screen.queryByText("نتیجه قدیمی")).toBeNull();
  });

  it("خطای Query و نتیجه خالی را جداگانه نمایش می‌دهد و دکمه پاک‌کردن را ارائه می‌کند", async () => {
    referenceDb.executeQuery.mockRejectedValueOnce(new Error("OPFS unavailable"));
    render(<ProductsPage />);
    const input = screen.getByRole("searchbox", { name: "جست‌وجوی کالا" });
    fireEvent.change(input, { target: { value: "خرابی" } });
    expect(await screen.findByText(/خطای دریافت اطلاعات: OPFS unavailable/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "پاک‌کردن جست‌وجو" }));
    expect(screen.getByText("برای جست‌وجو حداقل ۳ حرف وارد کنید")).toBeTruthy();
    expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1);
  });
});
