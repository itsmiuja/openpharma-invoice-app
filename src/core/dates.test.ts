import { describe, expect, it } from "vitest";
import { formatJalali, isoToJalali, jalaliMonthLength, jalaliToISO, todayISO } from "./dates";

describe("تاریخ شمسی", () => {
  it("تبدیل‌های شناخته‌شده", () => {
    expect(isoToJalali("2025-03-21")).toEqual({ jy: 1404, jm: 1, jd: 1 });
    expect(isoToJalali("2024-03-20")).toEqual({ jy: 1403, jm: 1, jd: 1 });
    expect(isoToJalali("2026-12-14")).toEqual({ jy: 1405, jm: 9, jd: 23 });
    expect(jalaliToISO(1405, 9, 23)).toBe("2026-12-14");
  });
  it("رفت و برگشت برای یک بازه‌ی طولانی", () => {
    const d = new Date(2020, 0, 1);
    for (let i = 0; i < 3000; i++) {
      d.setDate(d.getDate() + 1);
      const iso = todayISO(d);
      const j = isoToJalali(iso);
      expect(jalaliToISO(j.jy, j.jm, j.jd)).toBe(iso);
    }
  });
  it("طول ماه‌ها", () => {
    expect(jalaliMonthLength(1403, 12)).toBe(30); // کبیسه
    expect(jalaliMonthLength(1404, 12)).toBe(29);
    expect(jalaliMonthLength(1404, 1)).toBe(31);
    expect(jalaliMonthLength(1404, 7)).toBe(30);
  });
  it("قالب نمایش", () => {
    expect(formatJalali("2026-12-14")).toBe("۱۴۰۵/۰۹/۲۳");
  });
});
