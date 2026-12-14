import { describe, expect, it } from "vitest";
import { BarcodeParser, defaultParser, Gs1Engine, GS, type BarcodeParserEngine } from "./index";
import { isValidGtin } from "../gtin";

const SAMPLES: Array<[string, string, string, string, string]> = [
  // raw, gtin, uid, exp, lot
  ["0106260154601124211296003461449744157517280606102600016", "06260154601124", "12960034614497441575", "280606", "2600016"],
  ["01062605743008672115088083077487346768172806301009926004", "06260574300867", "15088083077487346768", "280630", "09926004"],
  ["010626053840138821133400083105320197091729040110405002", "06260538401388", "13340008310532019709", "290401", "405002"],
  ["01062601610018322113860046005975753383172905301005040", "06260161001832", "13860046005975753383", "290530", "05040"],
  ["010626904040017921231780725572573304571727070010195T", "06269040400179", "23178072557257330457", "270700", "195T"],
  ["010626015390906121168340101198918195331728102010046", "06260153909061", "16834010119891819533", "281020", "046"],
];

describe("GS1 parser — نمونه‌های واقعی بدون جداکننده GS", () => {
  it.each(SAMPLES)("%s", (raw, gtin, uid, exp, lot) => {
    expect(isValidGtin(gtin)).toBe(true);
    const r = defaultParser.parse(raw);
    expect(r).toEqual({ success: true, format: "GS1", gtin, uid, exp, lot, raw });
  });
});

describe("GS1 parser — جداکننده GS و ترتیب‌های مختلف", () => {
  it("نمونه‌ی واقعی با GS ابتدایی را دقیقاً با raw اصلی پردازش می‌کند", () => {
    const raw = `${GS}010626053840138821133400083105320197091729040110405002`;
    expect(defaultParser.parse(raw)).toEqual({
      success: true,
      format: "GS1",
      gtin: "06260538401388",
      uid: "13340008310532019709",
      exp: "290401",
      lot: "405002",
      raw,
    });
  });

  it("چند GS ابتدایی را نادیده می‌گیرد، اما raw را بدون تغییر نگه می‌دارد", () => {
    const raw = `${GS}${GS}010626053840138821133400083105320197091729040110405002`;
    expect(defaultParser.parse(raw)).toEqual({
      success: true,
      format: "GS1",
      gtin: "06260538401388",
      uid: "13340008310532019709",
      exp: "290401",
      lot: "405002",
      raw,
    });
  });

  it("GS داخلی بین مقدار متغیرطول و AI بعدی حفظ می‌شود", () => {
    const raw = `01062605384013882113340008310532019709${GS}1729040110405002`;
    expect(defaultParser.parse(raw)).toEqual({
      success: true,
      format: "GS1",
      gtin: "06260538401388",
      uid: "13340008310532019709",
      exp: "290401",
      lot: "405002",
      raw,
    });
  });

  it("با GS بعد از متغیرها (سریال کوتاه)", () => {
    const raw = `0106260154601124` + `21ABC123${GS}` + `17280606` + `10LOT9`;
    const r = defaultParser.parse(raw);
    expect(r).toMatchObject({ success: true, uid: "ABC123", exp: "280606", lot: "LOT9" });
  });

  it("LOT قبل از سریال با GS", () => {
    const raw = `0106260154601124` + `10A1${GS}` + `21XYZ${GS}` + `17280606`;
    expect(defaultParser.parse(raw)).toMatchObject({ success: true, lot: "A1", uid: "XYZ", exp: "280606" });
  });

  it("GS انتهایی و پیشوند ]d2 پذیرفته می‌شود", () => {
    const raw = `]d2` + `0106260154601124` + `10A1${GS}`;
    expect(defaultParser.parse(raw)).toMatchObject({ success: true, lot: "A1", exp: null, uid: null });
  });

  it("قالب پرانتزی", () => {
    const r = defaultParser.parse("(01)06260154601124(17)280606(10)2600016");
    expect(r).toMatchObject({ success: true, gtin: "06260154601124", exp: "280606", lot: "2600016" });
  });

  it("فقط GTIN: EXP و LOT خالی (null)", () => {
    expect(defaultParser.parse("0106260154601124")).toMatchObject({ success: true, exp: null, lot: null, uid: null });
  });

  it("صفرهای ابتدایی LOT و GTIN حفظ می‌شود و همه string هستند", () => {
    const r = defaultParser.parse(`0106260154601124` + `10000123`);
    expect(r).toMatchObject({ success: true, gtin: "06260154601124", lot: "000123" });
  });

  it("بدون GS و با طول ۲۰ برای سریال: LOT همان باقی‌مانده است", () => {
    const r = defaultParser.parse("0106260154601124" + "21" + "1".repeat(20) + "10" + "AB");
    expect(r).toMatchObject({ success: true, uid: "1".repeat(20), lot: "AB" });
  });
});

describe("GS1 parser — خطاها (هیچ مقدار نامعتبری معتبر نمی‌شود)", () => {
  const bad = (raw: string) => defaultParser.parse(raw);

  it("رشته خالی", () => expect(bad("  ")).toMatchObject({ success: false, code: "EMPTY" }));
  it("رقم کنترل اشتباه", () => expect(bad("0106260154601125")).toMatchObject({ success: false, code: "INVALID_GTIN" }));
  it("GTIN ناقص", () => expect(bad("01062601546")).toMatchObject({ success: false, code: "INVALID_GTIN" }));
  it("تاریخ انقضای نامعتبر (ماه ۱۳)", () => {
    expect(bad("0106260154601124" + "17281301")).toMatchObject({ success: false });
  });
  it("AI ناشناخته", () => expect(bad("0106260154601124" + "88123")).toMatchObject({ success: false, code: "INVALID_STRUCTURE" }));
  it("بدون GTIN", () => expect(bad("17280606" + "10ABC")).toMatchObject({ success: false }));
  it("AI تکراری", () => {
    expect(bad(`0106260154601124` + `10A${GS}` + `10B`)).toMatchObject({ success: false });
  });
  it("مقدار نامعتبر با GS ابتدایی همچنان رد می‌شود", () => {
    expect(bad(`${GS}0106260154601125`)).toMatchObject({ success: false, code: "INVALID_GTIN" });
  });
  it("متن دلخواه / فرمت غیر GS1", () => {
    expect(bad("hello world")).toMatchObject({ success: false, code: "UNSUPPORTED_FORMAT" });
  });
  it("ابهام بدون GS و بدون طول ترجیحی → AMBIGUOUS", () => {
    // LOT = "AB21CD" یا LOT = "AB" و سریال = "CD" — هر دو معتبر؛ بدون راهنما حدس زده نمی‌شود
    const raw = "0106260154601124" + "10AB21CD";
    const r = new BarcodeParser([new Gs1Engine({ preferredLengths: {} })]).parse(raw);
    expect(r.success === false ? r.code : "ok").toBe("AMBIGUOUS");
  });
  it("خروجی خطا شامل raw است", () => {
    expect(bad("0106260154601125")).toMatchObject({ raw: "0106260154601125", format: "GS1" });
  });
});

describe("قابلیت توسعه Parser", () => {
  it("موتور جدید بدون تغییر در بقیه‌ی سیستم اضافه می‌شود", () => {
    const eanEngine: BarcodeParserEngine = {
      format: "EAN13",
      canParse: (raw) => /^\d{13}$/.test(raw),
      parse: (raw) => ({ success: true, format: "EAN13", gtin: "0" + raw, uid: null, exp: null, lot: null, raw }),
    };
    const parser = new BarcodeParser().register(eanEngine);
    expect(parser.parse("6260154601124")).toMatchObject({ success: true, format: "EAN13", gtin: "06260154601124" });
  });

  it("خطای پرتاب‌شده‌ی موتور به INTERNAL_ERROR تبدیل می‌شود", () => {
    const broken: BarcodeParserEngine = {
      format: "X",
      canParse: () => true,
      parse: () => {
        throw new Error("boom");
      },
    };
    expect(new BarcodeParser([broken]).parse("abc")).toMatchObject({ success: false, code: "INTERNAL_ERROR" });
  });
});
