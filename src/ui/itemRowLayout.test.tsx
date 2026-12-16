// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { formatExpDisplay, ItemRow } from "./ItemRow";
import type { InvoiceItem } from "../core/models";

const makeItem = (gtin: string, lot: string, exp: string): InvoiceItem => ({ id: "layout-row", gtin, lot, exp, position: 1 });
afterEach(cleanup);

describe("نمایش تاریخ EXP", () => {
  it("renders 310309 as 2031/03/09 in the actual card while retaining the raw value", () => {
    const item = makeItem("06260154601124", "LOT-31", "310309");
    render(<ItemRow item={item} index={0} name="نمونه" highlight={false} onUpdate={() => {}} onRemove={() => {}} onQuantityChange={() => {}} />);
    expect(document.querySelector('[data-field="exp"]')?.textContent).toBe("2031/03/09");
    expect(item.exp).toBe("310309");
  });

  it("formats valid YYMMDD as YYYY/MM/DD without mutating input, and leaves invalid/incomplete values intact", () => {
    expect(formatExpDisplay("310309")).toBe("2031/03/09");
    expect(formatExpDisplay("230309")).toBe("2023/03/09");
    expect(formatExpDisplay("991231")).toBe("2099/12/31");
    expect(formatExpDisplay("310229")).toBe("310229");
    expect(formatExpDisplay("311332")).toBe("311332");
    expect(formatExpDisplay("31030")).toBe("31030");
    expect(formatExpDisplay("")).toBe("");
  });
});

describe("چیدمان سه‌طبقه کارت ردیف", () => {
  it.each([
    ["06260154601124", "BATCH-007", "280606"],
    ["000000000000000000001234", "LOT-" + "A".repeat(80), "EXP-" + "2".repeat(45)],
  ])("مقادیر GTIN و LOT/EXP را کامل و در بخش‌های مستقل نگه می‌دارد", (gtin, lot, exp) => {
    render(<ItemRow item={makeItem(gtin, lot, exp)} index={0} name="استامینوفن" highlight={false} onUpdate={() => {}} onRemove={() => {}} onQuantityChange={() => {}} />);
    const row = document.querySelector("[data-row-id='layout-row']")!;
    const gtinCell = row.querySelector('[data-field="gtin"]')!;
    const lotCell = row.querySelector('[data-field="lot"]')!;
    const expCell = row.querySelector('[data-field="exp"]')!;
    expect(gtinCell.textContent).toBe(gtin);
    expect(lotCell.textContent).toBe(lot);
    expect(expCell.textContent).toBe(/^\d{6}$/.test(exp) ? formatExpDisplay(exp) : exp);
    const metadataGrid = row.querySelector(".grid.grid-cols-2")!;
    expect(metadataGrid.children[0].querySelector('[data-field="exp"]')).toBeTruthy();
    expect(metadataGrid.children[1].querySelector('[data-field="lot"]')).toBeTruthy();
    expect(gtinCell.className).toContain("break-all");
    expect(lotCell.className).toContain("break-all");
    expect(expCell.className).toContain("break-all");
    for (const valueCell of [gtinCell, lotCell, expCell]) {
      expect(valueCell.parentElement?.className).toContain("flex");
      expect(valueCell.parentElement?.textContent).toContain("|");
      expect(valueCell.previousElementSibling?.textContent).toBe("|");
    }
    expect(row.querySelectorAll(".border-t.border-slate-200")).toHaveLength(2);
    expect(screen.getByText("استامینوفن")).toBeTruthy();
    expect(withinRowButton(row, "تعداد دریافتی ردیف 1: کاهش").disabled).toBe(true);
  });

  it("نام بلند زیر جداکنندهٔ دوم می‌ماند و اطلاعات ردیف‌ها را نمی‌پوشاند", () => {
    const longName = "نام کالای بسیار طولانی ".repeat(12);
    render(<ItemRow item={makeItem("06260154601124", "LOT001", "280606")} index={0} name={longName} highlight={false} onUpdate={() => {}} onRemove={() => {}} onQuantityChange={() => {}} />);
    const row = document.querySelector("[data-row-id='layout-row']")!;
    const nameArea = row.querySelector(".border-t.border-slate-200:last-child")!;
    expect(nameArea.className).toContain("text-center");
    expect(nameArea.textContent).toBe(longName);
  });
});

function withinRowButton(row: Element, name: string): HTMLButtonElement {
  return [...row.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === name) as HTMLButtonElement;
}
