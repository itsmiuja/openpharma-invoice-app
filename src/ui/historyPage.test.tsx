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
    const buttons = await screen.findAllByRole("button", { name: "ارسال به LAN" });
    expect(screen.queryByText("پایان و ذخیره")).toBeNull();
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(apiMock.sendInvoice).toHaveBeenCalledTimes(1));
    const payload = apiMock.sendInvoice.mock.calls[0][0];
    expect(payload.id).toBe(first.id);
    expect(payload.items.map((item: { gtin: string }) => item.gtin)).toEqual(["100", "200"]);
    expect(payload.items.some((item: { gtin: string }) => item.gtin === "300")).toBe(false);
    await screen.findByText(/Sent \(2 ردیف\)/);
    expect(buttons[0].isConnected).toBe(true);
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
    fireEvent.click(within(card).getByRole("button", { name: "ارسال به LAN" }));
    await screen.findByText("LAN unavailable");
  });
});
