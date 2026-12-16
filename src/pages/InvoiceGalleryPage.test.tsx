// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { InvoiceGalleryPage } from "./InvoiceGalleryPage";
import { getRepos } from "../core/services";
import { createInvoice } from "../core/invoice/invoiceOps";

const rotateMock = vi.hoisted(() => vi.fn());
vi.mock("../core/images/rotateImage", () => ({
  rotateImageBlob: rotateMock,
  ROTATED_IMAGE_MIME_TYPE: "image/png",
}));

const createUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const revokeUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

afterEach(() => {
  cleanup();
  rotateMock.mockReset();
  if (createUrlDescriptor) Object.defineProperty(URL, "createObjectURL", createUrlDescriptor);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (revokeUrlDescriptor) Object.defineProperty(URL, "revokeObjectURL", revokeUrlDescriptor);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
});

describe("Invoice gallery viewer editing toolbar", () => {
  it("keeps card controls to delete and runs persistent rotation from viewer toolbar above navigation", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:gallery-image") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const repos = getRepos();
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "gallery-test-company", invoice_number: "GALLERY-EDIT" });
    await repos.invoices.put(invoice);
    const original = {
      id: "gallery-edit-image",
      invoice_id: invoice.id,
      blob: new Blob(["jpeg data"], { type: "image/jpeg" }),
      created_at: 1,
      mime_type: "image/jpeg",
      size: 9,
      file_name: "invoice.jpg",
    };
    await repos.invoiceImages.add(original);
    const output = new Blob(["png after rotation"], { type: "image/png" });
    rotateMock.mockResolvedValue(output);

    render(<InvoiceGalleryPage id={invoice.id} />);
    const card = await screen.findByRole("listitem");
    expect(within(card).getByRole("button", { name: /حذف تصویر/ })).toBeTruthy();
    expect(within(card).queryByRole("button", { name: /چرخش/ })).toBeNull();

    fireEvent.click(within(card).getByRole("button", { name: /نمایش تصویر/ }));
    const toolbar = screen.getByRole("toolbar", { name: "ابزارهای ویرایش تصویر" });
    const counterclockwise = within(toolbar).getByRole("button", { name: "چرخش پادساعت‌گرد" });
    const clockwise = within(toolbar).getByRole("button", { name: "چرخش ساعت‌گرد" });
    const previous = screen.getByRole("button", { name: "تصویر قبلی" });
    expect(toolbar.compareDocumentPosition(previous) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "تصویر بعدی" })).toBeTruthy();

    fireEvent.click(clockwise);
    expect((clockwise as HTMLButtonElement).disabled).toBe(true);
    await waitFor(async () => expect(await repos.invoiceImages.get(original.id)).toMatchObject({
      id: original.id,
      invoice_id: invoice.id,
      blob: output,
      mime_type: "image/png",
      size: output.size,
      file_name: original.file_name,
      created_at: original.created_at,
    }));
    expect(rotateMock).toHaveBeenCalledTimes(1);
    expect(rotateMock.mock.calls[0][1]).toBe("clockwise");
    expect(await repos.invoiceImages.countByInvoice(invoice.id)).toBe(1);
    const viewer = screen.getByRole("dialog", { name: "نمایش تصویر فاکتور" });
    expect(await within(viewer).findByText("جهت تصویر ذخیره شد")).toBeTruthy();
    expect((counterclockwise as HTMLButtonElement).disabled).toBe(false);
  });
});
