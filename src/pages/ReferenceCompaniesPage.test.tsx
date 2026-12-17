// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const referenceDb = vi.hoisted(() => ({ executeQuery: vi.fn() }));
vi.mock("../core/referenceDb/referenceDb", () => ({ executeQuery: referenceDb.executeQuery }));

import { ReferenceCompaniesPage } from "./ReferenceCompaniesPage";

const company = (overrides: Record<string, unknown> = {}) => ({
  id: "cmp-10",
  name: "شرکت نمونه دارویی",
  name_norm: "شرکت نمونه دارویی",
  national_id: "0012345678",
  country_id: "IR",
  country_name: "ایران",
  role_list: "license_owner,producer",
  ...overrides,
});

beforeEach(() => {
  referenceDb.executeQuery.mockReset();
  referenceDb.executeQuery.mockResolvedValue([]);
});
afterEach(cleanup);

describe("صفحه شرکت‌های مرجع", () => {
  it("کمتر از سه حرف Query نمی‌فرستد و جست‌وجو را با پارامتر برای name و name_norm اجرا می‌کند", async () => {
    referenceDb.executeQuery.mockResolvedValue([company()]);
    render(<ReferenceCompaniesPage />);
    const input = screen.getByRole("searchbox", { name: "جست‌وجوی شرکت" });

    expect(screen.getByText("برای جست‌وجو حداقل ۳ حرف وارد کنید")).toBeTruthy();
    fireEvent.change(input, { target: { value: "شر" } });
    await new Promise((resolve) => window.setTimeout(resolve, 230));
    expect(referenceDb.executeQuery).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "نمونه" } });
    expect(await screen.findByText("شرکت نمونه دارویی")).toBeTruthy();
    expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1);
    const [sql, params] = referenceDb.executeQuery.mock.calls[0];
    expect(sql).toContain("FROM companies");
    expect(sql).toContain("COALESCE(companies.name, '') LIKE ?");
    expect(sql).toContain("COALESCE(companies.name_norm, '') LIKE ?");
    expect(sql).toContain("LEFT JOIN countries");
    expect(sql).toContain("company_roles.company_id = companies.id");
    expect(sql).toContain("SELECT DISTINCT company_roles.role");
    expect(sql).toContain("ORDER BY companies.name COLLATE NOCASE ASC");
    expect(sql).toContain("LIMIT 50");
    expect(params).toEqual(["%نمونه%", "%نمونه%"]);
  });

  it("هر شرکت را یک‌بار نمایش می‌دهد و نقش‌ها را در کارت و جزئیات جمع می‌کند", async () => {
    referenceDb.executeQuery.mockResolvedValue([company()]);
    render(<ReferenceCompaniesPage />);
    fireEvent.change(screen.getByRole("searchbox", { name: "جست‌وجوی شرکت" }), { target: { value: "نمونه" } });

    const card = await screen.findByRole("button", { name: /جزئیات شرکت نمونه دارویی/ });
    expect(screen.getAllByRole("button", { name: /جزئیات شرکت نمونه دارویی/ })).toHaveLength(1);
    expect(within(card).getByText("صاحب پروانه")).toBeTruthy();
    expect(within(card).getByText("تولیدکننده")).toBeTruthy();
    expect(card.textContent).toContain("شناسه ملی: 0012345678");
    expect(card.textContent).toContain("کشور: ایران");

    fireEvent.click(card);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("نام شرکت")).toBeTruthy();
    expect(within(dialog).getByText("شناسه ملی")).toBeTruthy();
    expect(within(dialog).getByText("کشور")).toBeTruthy();
    expect(within(dialog).getByText("شناسه داخلی شرکت")).toBeTruthy();
    expect(within(dialog).getByText("نقش‌های ثبت‌شده")).toBeTruthy();
    expect(within(dialog).getAllByText("تولیدکننده")).toHaveLength(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("نتیجه قدیمی را نادیده می‌گیرد و Query جست‌وجوهای متوالی را سریالی اجرا می‌کند", async () => {
    let resolveOld!: (rows: ReturnType<typeof company>[]) => void;
    let resolveNew!: (rows: ReturnType<typeof company>[]) => void;
    referenceDb.executeQuery
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveNew = resolve; }));

    render(<ReferenceCompaniesPage />);
    const input = screen.getByRole("searchbox", { name: "جست‌وجوی شرکت" });
    fireEvent.change(input, { target: { value: "قدیمی" } });
    await waitFor(() => expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1));
    fireEvent.change(input, { target: { value: "جدید" } });
    await new Promise((resolve) => window.setTimeout(resolve, 230));
    expect(referenceDb.executeQuery).toHaveBeenCalledTimes(1);

    resolveOld([company({ id: "old", name: "شرکت قدیمی" })]);
    await waitFor(() => expect(referenceDb.executeQuery).toHaveBeenCalledTimes(2));
    resolveNew([company({ id: "new", name: "شرکت جدید" })]);
    expect(await screen.findByText("شرکت جدید")).toBeTruthy();
    expect(screen.queryByText("شرکت قدیمی")).toBeNull();
  });
});
