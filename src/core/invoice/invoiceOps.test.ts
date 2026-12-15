import { describe, expect, it } from "vitest";
import { addItem, createInvoice, removeItem, setItemQuantity, updateItem } from "./invoiceOps";

const invoice = () => createInvoice({ invoice_date: "2026-12-14", received_date: "2026-12-14", company_id: "co", invoice_number: "1" });
describe("received quantity", () => {
  it("defaults to zero for new rows and survives edits; supports increment and floor at zero", () => {
    let inv = invoice();
    const first = addItem(inv, { gtin: "1", exp: "", lot: "A" }); const item = first.item; inv = first.invoice; inv = addItem(inv, { gtin: "2", exp: "", lot: "B" }).invoice;
    expect(item.quantity).toBe(0);
    inv = setItemQuantity(inv, item.id, 1);
    inv = setItemQuantity(inv, item.id, 0);
    inv = setItemQuantity(inv, item.id, -1);
    expect(inv.items[0].quantity).toBe(0);
    inv = setItemQuantity(inv, item.id, 8);
    inv = updateItem(inv, item.id, { lot: "C" });
    expect(inv.items[0]).toMatchObject({ quantity: 8, lot: "C" });
    inv = removeItem(inv, item.id);
    expect(inv.items.map((row) => row.position)).toEqual([1]);
  });
  it("reads legacy rows without mutating them and normalizes quantity updates", () => {
    const legacy = { ...invoice(), items: [{ id: "old", gtin: "1", exp: "", lot: "", position: 1 }] };
    expect(legacy.items[0]).not.toHaveProperty("quantity");
    expect(setItemQuantity(legacy, "old", 4).items[0].quantity).toBe(4);
  });
});
