/** Converts accumulated vertical pointer movement into whole rotary steps. Down is positive. */
export function consumeRotaryDistance(distance: number, remainder: number, stepSize = 12): { steps: number; remainder: number } {
  const total = distance + remainder;
  const steps = total < 0 ? Math.ceil(total / stepSize) : Math.floor(total / stepSize);
  return { steps, remainder: total - steps * stepSize };
}

export function quantityAfterRotary(value: number, steps: number): number {
  return Math.max(0, Math.floor(value + steps));
}
