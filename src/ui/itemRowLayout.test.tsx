// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ItemRow } from "./ItemRow";
import type { InvoiceItem } from "../core/models";

const makeItem = (gtin: string, lot: string, exp: string): InvoiceItem => ({ id: "layout-row", gtin, lot, exp, position: 1 });
afterEach(cleanup);

describe("چیدمان سه‌طبقه کارت ردیف", () => {
  it.each([
    ["06260154601124", "BATCH-007", "280606"],
    ["000000000000000000001234", "LOT-" + "A".repeat(80), "EXP-" + "2".repeat(45)],
  ])("مقادیر GTIN و LOT/EXP را کامل و در بخش‌های مستقل نگه می‌دارد", (gtin, lot, exp) => {
    render(<ItemRow item={makeItem(gtin, lot, exp)} index={0} itemCount={1} name="استامینوفن" highlight={false} onUpdate={() => {}} onRemove={() => {}} onMove={() => {}} />);
    const row = document.querySelector("[data-row-id='layout-row']")!;
    const gtinCell = row.querySelector('[data-field="gtin"]')!;
    const lotCell = row.querySelector('[data-field="lot"]')!;
    const expCell = row.querySelector('[data-field="exp"]')!;
    expect(gtinCell.textContent).toBe(gtin);
    expect(lotCell.textContent).toBe(lot);
    expect(expCell.textContent).toBe(exp);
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
    expect(withinRowButton(row, "انتقال ردیف 1 به بالا").disabled).toBe(true);
    expect(withinRowButton(row, "انتقال ردیف 1 به پایین").disabled).toBe(true);
  });

  it("نام بلند زیر جداکنندهٔ دوم می‌ماند و اطلاعات ردیف‌ها را نمی‌پوشاند", () => {
    const longName = "نام کالای بسیار طولانی ".repeat(12);
    render(<ItemRow item={makeItem("06260154601124", "LOT001", "280606")} index={0} itemCount={1} name={longName} highlight={false} onUpdate={() => {}} onRemove={() => {}} onMove={() => {}} />);
    const row = document.querySelector("[data-row-id='layout-row']")!;
    const nameArea = row.querySelector(".border-t.border-slate-200:last-child")!;
    expect(nameArea.className).toContain("text-center");
    expect(nameArea.textContent).toBe(longName);
  });
});

function withinRowButton(row: Element, name: string): HTMLButtonElement {
  return [...row.querySelectorAll("button")].find((button) => button.getAttribute("aria-label") === name) as HTMLButtonElement;
}
