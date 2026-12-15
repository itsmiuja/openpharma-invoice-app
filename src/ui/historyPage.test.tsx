// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { HistoryPage } from "../pages/HistoryPage";
import { getRepos } from "../core/services";
import { createInvoice } from "../core/invoice/invoiceOps";

const apiMock = vi.hoisted(() => ({ sendInvoice: vi.fn() }));
vi.mock("../core/api/serverApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../core/api/serverApi")>();
  return { ...actual, createServerApi: () => ({ sendInvoice: apiMock.sendInvoice }) };
});

afterEach(() => { cleanup(); apiMock.sendInvoice.mockReset(); });

describe("ارسال فاکتور از فهرست", () => {
  it("کارت‌ها ابتدا بسته‌اند و فقط کارت انتخاب‌شده ابزارهایش را نشان می‌دهد", async () => {
    const repos = getRepos();
    const company = { id: "accordion-company", code: "AC1", name: "شرکت آکاردئون" };
    await repos.companies.update(company);
    const first = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "ACC-1" });
    const second = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "ACC-2" });
    await repos.invoices.put(first);
    await repos.invoices.put(second);
    render(<HistoryPage />);
    const firstCard = (await screen.findByText("ACC-1")).closest("li")!;
    const secondCard = (await screen.findByText("ACC-2")).closest("li")!;
    const firstToggle = within(firstCard).getByRole("button", { name: /بازکردن ابزارهای فاکتور ACC-1/ });
    const secondToggle = within(secondCard).getByRole("button", { name: /بازکردن ابزارهای فاکتور ACC-2/ });
    expect(firstToggle.getAttribute("aria-expanded")).toBe("false");
    expect(secondToggle.getAttribute("aria-expanded")).toBe("false");
    expect(within(firstCard).queryByRole("button", { name: "گالری تصاویر" })).toBeNull();
    fireEvent.click(firstToggle);
    expect(firstToggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(secondToggle);
    expect(firstToggle.getAttribute("aria-expanded")).toBe("false");
    expect(secondToggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(secondToggle);
    expect(secondToggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("گالری و اسکن از ابزارهای کارت، همان شناسهٔ فاکتور را در مسیر نگه می‌دارند", async () => {
    const repos = getRepos();
    const company = { id: "route-company", code: "RT1", name: "شرکت مسیر" };
    await repos.companies.update(company);
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "ROUTE-1" });
    await repos.invoices.put(invoice);
    render(<HistoryPage />);
    const card = (await screen.findByText("ROUTE-1")).closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /بازکردن ابزارهای فاکتور ROUTE-1/ }));
    fireEvent.click(within(card).getByRole("button", { name: "گالری تصاویر" }));
    expect(window.location.hash).toBe(`#/invoice/${invoice.id}/gallery`);
    expect(within(card).getByRole("button", { name: /بستن ابزارهای فاکتور ROUTE-1/ }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(card).getByRole("button", { name: "اسکن بارکدها" }));
    expect(window.location.hash).toBe(`#/invoice/${invoice.id}`);
  });
  it("فقط همان فاکتور را با تمام ردیف‌هایش می‌فرستد و عملیات مستقل است", async () => {
    const repos = getRepos();
    const company = { id: "company-send", code: "C1", name: "Company" };
    await repos.companies.update(company);
    await repos.settings.setLan({ protocol: "http", host: "192.168.1.10", port: "8080" });
    const first = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "INV-1" });
    first.items = [
      { id: "row-1", gtin: "100", exp: "", lot: "A", position: 1 },
      { id: "row-2", gtin: "200", exp: "260101", lot: "B", position: 2 },
    ];
    const second = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "INV-2" });
    second.items = [{ id: "row-3", gtin: "300", exp: "", lot: "C", position: 1 }];
    await repos.invoices.put(first);
    await repos.invoices.put(second);
    apiMock.sendInvoice.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ status: 200, message: "Sent" }), 10)));

    render(<HistoryPage />);
    await screen.findByText("INV-1", { exact: true });
    expect(screen.queryByRole("button", { name: "ارسال به LAN" })).toBeNull();
    expect(screen.queryByText("پایان و ذخیره")).toBeNull();
    const targetCard = (await screen.findByText("INV-1", { exact: true })).closest("li")!;
    fireEvent.click(within(targetCard).getByRole("button", { name: /بازکردن ابزارهای فاکتور INV-1/ }));
    const targetButton = within(targetCard).getByRole("button", { name: "ارسال به LAN" });
    fireEvent.click(targetButton);
    fireEvent.click(targetButton);
    await waitFor(() => expect(apiMock.sendInvoice).toHaveBeenCalledTimes(1));
    const payload = apiMock.sendInvoice.mock.calls[0][0];
    expect(payload.id).toBe(first.id);
    expect(payload.items.map((item: { gtin: string }) => item.gtin)).toEqual(["100", "200"]);
    expect(payload.items.some((item: { gtin: string }) => item.gtin === "300")).toBe(false);
    await screen.findByText(/Sent \(2 ردیف\)/);
    expect(targetButton.isConnected).toBe(true);
  });

  it("ویرایش را لغو می‌کند یا فقط همان فاکتور را ذخیره و پس از بارگذاری مجدد حفظ می‌کند", async () => {
    const repos = getRepos();
    const company = { id: "manage-company", code: "M1", name: "شرکت مدیریت" };
    await repos.companies.update(company);
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "MANAGE-OLD" });
    await repos.invoices.put(invoice);
    const other = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "MANAGE-OTHER" });
    await repos.invoices.put(other);
    render(<HistoryPage />);
    const card = (await screen.findByText("MANAGE-OLD")).closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /بازکردن ابزارهای فاکتور MANAGE-OLD/ }));
    fireEvent.click(within(card).getByRole("button", { name: "مدیریت فاکتور" }));
    const edit = await screen.findByRole("dialog", { name: /مدیریت فاکتور/ });
    fireEvent.change(within(edit).getByRole("textbox", { name: "شماره فاکتور" }), { target: { value: "MANAGE-CANCELLED" } });
    fireEvent.click(within(edit).getByRole("button", { name: "لغو" }));
    expect((await repos.invoices.get(invoice.id))?.invoice_number).toBe("MANAGE-OLD");

    fireEvent.click(within(card).getByRole("button", { name: "مدیریت فاکتور" }));
    const reopened = await screen.findByRole("dialog", { name: /مدیریت فاکتور/ });
    fireEvent.change(within(reopened).getByRole("textbox", { name: "شماره فاکتور" }), { target: { value: "MANAGE-NEW" } });
    fireEvent.click(within(reopened).getByRole("button", { name: "ذخیره" }));
    await waitFor(async () => expect((await repos.invoices.get(invoice.id))?.invoice_number).toBe("MANAGE-NEW"));
    expect((await repos.invoices.get(other.id))?.invoice_number).toBe("MANAGE-OTHER");
    expect(await screen.findByText("MANAGE-NEW")).toBeTruthy();
  });

  it("حذف از نوار ابزار فقط همان فاکتور را پس از تأیید حذف می‌کند و کارت باز می‌ماند", async () => {
    const repos = getRepos();
    const company = { id: "delete-company", code: "D1", name: "شرکت حذف" };
    await repos.companies.update(company);
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "DELETE-ME" });
    invoice.items = [{ id: "delete-row", gtin: "123", exp: "", lot: "LOT", position: 1 }];
    const other = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "KEEP-ME" });
    await repos.invoices.put(invoice);
    await repos.invoices.put(other);
    render(<HistoryPage />);
    const card = (await screen.findByText("DELETE-ME")).closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /بازکردن ابزارهای فاکتور DELETE-ME/ }));
    const toggle = within(card).getByRole("button", { name: /بستن ابزارهای فاکتور DELETE-ME/ });
    expect(within(card).getByRole("button", { name: "حذف فاکتور" })).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "مدیریت فاکتور" }));
    const edit = await screen.findByRole("dialog", { name: /مدیریت فاکتور/ });
    expect(within(edit).queryByRole("button", { name: "حذف فاکتور" })).toBeNull();
    fireEvent.click(within(edit).getByRole("button", { name: "لغو" }));

    fireEvent.click(within(card).getByRole("button", { name: "حذف فاکتور" }));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("dialog", { name: "تأیید حذف فاکتور" })).toBeTruthy();
    expect(screen.getAllByText(/DELETE-ME/)).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "انصراف" }));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(await repos.invoices.get(invoice.id)).toBeTruthy();

    fireEvent.click(within(card).getByRole("button", { name: "حذف فاکتور" }));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "حذف فاکتور و ردیف‌ها" }));
    await waitFor(async () => expect(await repos.invoices.get(invoice.id)).toBeUndefined());
    await waitFor(() => expect(screen.queryByText("DELETE-ME")).toBeNull());
    expect(await repos.invoices.get(other.id)).toBeTruthy();
    expect(screen.getByText("KEEP-ME")).toBeTruthy();
  });

  it("خطای LAN را روی همان کارت نشان می‌دهد", async () => {
    const repos = getRepos();
    const company = { id: "company-error", code: "C2", name: "Company 2" };
    await repos.companies.update(company);
    await repos.settings.setLan({ protocol: "http", host: "192.168.1.10", port: "8080" });
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: company.id, invoice_number: "INV-ERR" });
    await repos.invoices.put(invoice);
    apiMock.sendInvoice.mockRejectedValue(new Error("LAN unavailable"));
    render(<HistoryPage />);
    const card = (await screen.findByText("INV-ERR")).closest("li")!;
    fireEvent.click(within(card).getByRole("button", { name: /بازکردن ابزارهای فاکتور INV-ERR/ }));
    fireEvent.click(within(card).getByRole("button", { name: "ارسال به LAN" }));
    await screen.findByText("LAN unavailable");
  });
});
