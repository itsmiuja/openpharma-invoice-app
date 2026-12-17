export const REFERENCE_DB_SLOT_A = "openpharma-reference-a.sqlite";
export const REFERENCE_DB_SLOT_B = "openpharma-reference-b.sqlite";
export const DEFAULT_REFERENCE_DB_SLOT = REFERENCE_DB_SLOT_A;

/** Write only to the inactive slot; the current active file remains untouched until validation succeeds. */
export function inactiveReferenceDbSlot(activeSlot: string): string {
  return activeSlot === REFERENCE_DB_SLOT_A ? REFERENCE_DB_SLOT_B : REFERENCE_DB_SLOT_A;
}
