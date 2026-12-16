// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { InvoiceGalleryPage } from "./InvoiceGalleryPage";
import App from "../App";
import { getRepos } from "../core/services";
import { createInvoice } from "../core/invoice/invoiceOps";

const rotateMock = vi.hoisted(() => vi.fn());
vi.mock("../core/images/rotateImage", () => ({
  rotateImageBlob: rotateMock,
  ROTATED_IMAGE_MIME_TYPE: "image/jpeg",
}));

const createUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
const revokeUrlDescriptor = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
const navigatorShareDescriptor = Object.getOwnPropertyDescriptor(navigator, "share");
const navigatorCanShareDescriptor = Object.getOwnPropertyDescriptor(navigator, "canShare");
const initialUrl = window.location.href;
const pointerEvent = (type: string, pointerId: number, clientX: number, clientY: number) => {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(event, { pointerId, pointerType: "touch", button: 0, clientX, clientY });
  return event;
};

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", initialUrl);
  rotateMock.mockReset();
  if (createUrlDescriptor) Object.defineProperty(URL, "createObjectURL", createUrlDescriptor);
  else Reflect.deleteProperty(URL, "createObjectURL");
  if (revokeUrlDescriptor) Object.defineProperty(URL, "revokeObjectURL", revokeUrlDescriptor);
  else Reflect.deleteProperty(URL, "revokeObjectURL");
  if (navigatorShareDescriptor) Object.defineProperty(navigator, "share", navigatorShareDescriptor);
  else Reflect.deleteProperty(navigator, "share");
  if (navigatorCanShareDescriptor) Object.defineProperty(navigator, "canShare", navigatorCanShareDescriptor);
  else Reflect.deleteProperty(navigator, "canShare");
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
    await repos.invoiceImages.add({ ...original, id: "gallery-edit-image-next", file_name: "next.jpg", created_at: 2 });
    const output = new Blob(["jpeg after rotation"], { type: "image/jpeg" });
    rotateMock.mockResolvedValue(output);

    render(<InvoiceGalleryPage id={invoice.id} />);
    const cards = await screen.findAllByRole("listitem");
    const card = cards[0];
    expect(within(card).queryByRole("button", { name: /حذف تصویر/ })).toBeNull();
    expect(within(card).queryByRole("button", { name: /دانلود تصویر/ })).toBeNull();
    const infoToggle = within(card).getByRole("button", { name: /ابزارهای تصویر invoice.jpg/ });
    fireEvent.click(infoToggle);
    expect(infoToggle.getAttribute("aria-expanded")).toBe("true");
    expect(within(card).getByRole("toolbar", { name: "ابزارهای تصویر invoice.jpg" })).toBeTruthy();
    const nextCard = cards[1];
    fireEvent.click(within(nextCard).getByRole("button", { name: /ابزارهای تصویر next.jpg/ }));
    expect(infoToggle.getAttribute("aria-expanded")).toBe("false");
    expect(within(nextCard).getByRole("button", { name: /دانلود تصویر/ })).toBeTruthy();
    expect(screen.getAllByRole("toolbar", { name: /ابزارهای تصویر/ })).toHaveLength(1);
    fireEvent.click(within(nextCard).getByRole("button", { name: /ابزارهای تصویر next.jpg/ }));
    expect(within(nextCard).queryByRole("toolbar", { name: /ابزارهای تصویر/ })).toBeNull();

    fireEvent.click(within(card).getByRole("button", { name: /نمایش تصویر/ }));
    const toolbar = screen.getByRole("toolbar", { name: "ابزارهای ویرایش تصویر" });
    const counterclockwise = within(toolbar).getByRole("button", { name: "چرخش پادساعت‌گرد" });
    const clockwise = within(toolbar).getByRole("button", { name: "چرخش ساعت‌گرد" });
    const previous = screen.getByRole("button", { name: "تصویر قبلی" });
    expect(toolbar.compareDocumentPosition(previous) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "تصویر بعدی" })).toBeTruthy();

    const viewport = screen.getByRole("dialog").querySelector(".touch-none") as HTMLDivElement;
    Object.defineProperty(viewport, "clientWidth", { configurable: true, value: 400 });
    Object.defineProperty(viewport, "clientHeight", { configurable: true, value: 300 });
    viewport.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 400, bottom: 300, width: 400, height: 300, toJSON: () => ({}) });
    const viewerImage = screen.getByRole("dialog").querySelector("img")!;
    Object.defineProperty(viewerImage, "offsetWidth", { configurable: true, value: 400 });
    Object.defineProperty(viewerImage, "offsetHeight", { configurable: true, value: 300 });
    fireEvent(viewport, pointerEvent("pointerdown", 11, 150, 150));
    fireEvent(viewport, pointerEvent("pointerdown", 12, 250, 150));
    fireEvent(viewport, pointerEvent("pointermove", 12, 300, 150));
    expect(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 150٪" }).textContent).toBe("150%");
    fireEvent(viewport, pointerEvent("pointerup", 12, 300, 150));
    fireEvent(viewport, pointerEvent("pointermove", 11, 180, 150));
    expect(viewerImage.style.transform).toContain("translate3d(55px, 0px, 0) scale(1.5)");
    fireEvent.click(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 150٪" }));
    expect(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 100٪" }).textContent).toBe("100%");
    fireEvent.click(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 100٪" }));
    expect(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 200٪" }).textContent).toBe("200%");

    for (let turn = 0; turn < 100; turn++) fireEvent.click(clockwise);
    fireEvent.click(clockwise);
    expect((clockwise as HTMLButtonElement).disabled).toBe(false);
    expect(rotateMock).not.toHaveBeenCalled();
    expect(await repos.invoiceImages.get(original.id)).toMatchObject({ blob: original.blob, mime_type: "image/jpeg", size: original.size });
    fireEvent.click(screen.getByRole("button", { name: "تأیید چرخش" }));
    await waitFor(async () => expect(await repos.invoiceImages.get(original.id)).toMatchObject({
      id: original.id,
      invoice_id: invoice.id,
      blob: output,
      mime_type: "image/jpeg",
      size: output.size,
      file_name: original.file_name,
      created_at: original.created_at,
    }));
    expect(rotateMock).toHaveBeenCalledTimes(1);
    expect(rotateMock.mock.calls[0][1]).toBe(1);
    expect(await repos.invoiceImages.countByInvoice(invoice.id)).toBe(2);
    const viewer = screen.getByRole("dialog", { name: "نمایش تصویر فاکتور" });
    expect(await within(viewer).findByText("جهت تصویر ذخیره شد")).toBeTruthy();
    expect((counterclockwise as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "تصویر بعدی" }));
    expect(screen.getByRole("button", { name: "بزرگ‌نمایی تصویر 100٪" }).textContent).toBe("100%");
    expect(within(viewer).getByText("next.jpg")).toBeTruthy();
  });
});

describe("Invoice gallery direct add controls", () => {
  it("opens camera and file pickers directly and refreshes image count and total size", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:add-image") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const repos = getRepos();
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "gallery-add-controls", invoice_number: "ADD-CONTROLS" });
    await repos.invoices.put(invoice);
    render(<InvoiceGalleryPage id={invoice.id} />);
    await screen.findByRole("button", { name: "گرفتن عکس با دوربین" });

    const cameraInput = screen.getByLabelText("عکس گرفتن با دوربین") as HTMLInputElement;
    const fileInput = screen.getByLabelText("انتخاب تصاویر از دستگاه") as HTMLInputElement;
    expect(cameraInput.getAttribute("capture")).toBe("environment");
    expect(fileInput.multiple).toBe(true);
    expect(screen.queryByRole("region", { name: "روش افزودن تصویر" })).toBeNull();

    const cameraClick = vi.spyOn(cameraInput, "click");
    fireEvent.click(screen.getByRole("button", { name: "گرفتن عکس با دوربین" }));
    expect(cameraClick).toHaveBeenCalledOnce();
    const cameraFile = new File([new Uint8Array(2048)], "camera.jpg", { type: "image/jpeg" });
    fireEvent.change(cameraInput, { target: { files: [cameraFile] } });
    await screen.findByText("1 تصویر");
    expect(screen.getByText("حجم فایل‌ها: 2 KB")).toBeTruthy();

    const fileClick = vi.spyOn(fileInput, "click");
    fireEvent.click(screen.getByRole("button", { name: "انتخاب تصویر از دستگاه" }));
    expect(fileClick).toHaveBeenCalledOnce();
    const files = [
      new File([new Uint8Array(1024)], "page-a.jpg", { type: "image/jpeg" }),
      new File([new Uint8Array(1024)], "page-b.jpg", { type: "image/jpeg" }),
    ];
    fireEvent.change(fileInput, { target: { files } });
    await screen.findByText("3 تصویر");
    expect(screen.getByText("حجم فایل‌ها: 4 KB")).toBeTruthy();
    expect(await repos.invoiceImages.countByInvoice(invoice.id)).toBe(3);

    const stored = await repos.invoiceImages.listByInvoice(invoice.id);
    const cameraStored = stored.find((image) => image.file_name === "camera.jpg")!;
    const firstCard = screen.getAllByRole("listitem")[0];
    fireEvent.click(within(firstCard).getByRole("button", { name: /ابزارهای تصویر camera.jpg/ }));
    let downloadedName = "";
    const downloadClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { downloadedName = this.download; });
    vi.mocked(URL.createObjectURL).mockClear();
    fireEvent.click(within(firstCard).getByRole("button", { name: /دانلود تصویر/ }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(cameraStored.blob);
    expect(downloadClick).toHaveBeenCalledOnce();
    expect(downloadedName).toBe("camera.jpg");

    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, value: share });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: vi.fn(() => true) });
    fireEvent.click(within(firstCard).getByRole("button", { name: /اشتراک‌گذاری تصویر/ }));
    await waitFor(() => expect(share).toHaveBeenCalledOnce());
    const sharePayload = share.mock.calls[0][0] as ShareData;
    expect(sharePayload.files?.[0]?.name).toBe("camera.jpg");
    expect(sharePayload.files?.[0]?.type).toBe("image/jpeg");
    expect(sharePayload.files?.[0]?.size).toBeGreaterThan(0);

    Object.defineProperty(navigator, "canShare", { configurable: true, value: vi.fn(() => false) });
    vi.mocked(URL.createObjectURL).mockClear();
    fireEvent.click(within(firstCard).getByRole("button", { name: /اشتراک‌گذاری تصویر/ }));
    expect(URL.createObjectURL).toHaveBeenCalledWith(cameraStored.blob);
    expect(downloadedName).toBe("camera.jpg");

    fireEvent.click(within(firstCard).getByRole("button", { name: /حذف تصویر/ }));
    expect(screen.getByRole("dialog", { name: "حذف تصویر؟" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "انصراف" }));
    expect(await repos.invoiceImages.countByInvoice(invoice.id)).toBe(3);
  });
});

describe("Invoice gallery viewer browser history", () => {
  it("closes only the viewer on Back, then returns from the gallery on the next Back", async () => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:history-image") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const repos = getRepos();
    const invoice = createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "back-company", invoice_number: "BACK-GALLERY" });
    await repos.invoices.put(invoice);
    await repos.invoiceImages.add({
      id: "back-gallery-image",
      invoice_id: invoice.id,
      blob: new Blob(["image"], { type: "image/png" }),
      created_at: 1,
      mime_type: "image/png",
      size: 5,
      file_name: "back.png",
    });

    const root = new URL(initialUrl);
    root.hash = "#/";
    window.history.replaceState(null, "", root.href);
    const galleryUrl = new URL(root.href);
    galleryUrl.hash = `#/invoice/${invoice.id}/gallery`;
    window.history.pushState(null, "", galleryUrl.href);
    render(<App />);

    const openButton = await screen.findByRole("button", { name: /نمایش تصویر/ });
    fireEvent.click(openButton);
    expect(screen.getByRole("dialog", { name: "نمایش تصویر فاکتور" })).toBeTruthy();
    expect(window.location.hash).toBe(galleryUrl.hash);

    fireEvent.click(screen.getByRole("button", { name: "بستن نمایشگر" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "نمایش تصویر فاکتور" })).toBeNull());
    await waitFor(() => expect((window.history.state as Record<string, unknown> | null)?.__openpharmaInvoiceGalleryViewer).toBeUndefined());
    expect(window.location.hash).toBe(galleryUrl.hash);

    fireEvent.click(screen.getByRole("button", { name: /نمایش تصویر/ }));
    expect(screen.getByRole("dialog", { name: "نمایش تصویر فاکتور" })).toBeTruthy();
    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "نمایش تصویر فاکتور" })).toBeNull());
    expect(window.location.hash).toBe(galleryUrl.hash);

    window.history.back();
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(await screen.findByText("BACK-GALLERY")).toBeTruthy();
  });
});
