import { describe, expect, it } from "vitest";
import { DEFAULT_REFERENCE_DB_SLOT, inactiveReferenceDbSlot, REFERENCE_DB_SLOT_A, REFERENCE_DB_SLOT_B } from "./slots";

describe("two-slot OPFS rotation", () => {
  it("installs the first snapshot in B and alternates staging slots for replacements", () => {
    expect(DEFAULT_REFERENCE_DB_SLOT).toBe(REFERENCE_DB_SLOT_A);
    expect(inactiveReferenceDbSlot(DEFAULT_REFERENCE_DB_SLOT)).toBe(REFERENCE_DB_SLOT_B);
    expect(inactiveReferenceDbSlot(REFERENCE_DB_SLOT_B)).toBe(REFERENCE_DB_SLOT_A);
    expect(inactiveReferenceDbSlot(REFERENCE_DB_SLOT_A)).toBe(REFERENCE_DB_SLOT_B);
  });
});
