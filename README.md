# سامانه ثبت فاکتور و اسکن بارکد داروخانه (PWA)

وب‌اپلیکیشن موبایل‌محور، فارسی/RTL و آفلاین برای ثبت فاکتور خرید با اسکن متوالی بارکد GS1.
تمام داده‌ها در IndexedDB گوشی ذخیره می‌شود و تصویر دوربین هرگز از گوشی خارج نمی‌شود.

## Documentation

English technical documentation: [Data Storage Architecture](docs/data-storage/overview.md), including the [database schema](docs/data-storage/database-schema.md), [entities and relationships](docs/data-storage/entities-and-relationships.md), [attachments and files](docs/data-storage/attachments-and-files.md), [data lifecycle](docs/data-storage/data-lifecycle.md), and [migrations](docs/data-storage/migrations.md).

## اجرا

```bash
npm install
npm run dev          # توسعه
npm run build        # خروجی در dist/ (یک فایل index.html خودکفا + manifest + sw.js + icons)
npx vitest run       # تست‌ها (پارسر، ذخیره‌سازی، اسکن متوالی، هم‌زمانی اسکن و ورود دستی)
```

## معماری (پوشه‌ی `src/core`)

| بخش | مسیر | مسئولیت |
|---|---|---|
| Barcode Reader | `core/reader/cameraScanner.ts` | دوربین + تشخیص تصویر → فقط **متن خام**. ZXing موتور اصلی و پیش‌فرض در تمام اسکن‌ها؛ کد `BarcodeDetector` بومی برای مقایسه/بازگرداندن نگه داشته شده اما در مسیر اجرای عادی استفاده نمی‌شود |
| Barcode Parser Engine | `core/parser/*` | `BarcodeParserEngine` + `BarcodeParser` (ثبت موتورها). موتور GS1 در `gs1.ts`. مستقل از UI/فاکتور |
| Scan pipeline | `core/scan/scanProcessor.ts` | Reader → Parser → `addItem` (فقط gtin/exp/lot؛ UID منتقل نمی‌شود) |
| Invoice Engine | `core/invoice/*` | عملیات خالص روی فاکتور + `InvoiceSession` (ذخیره‌ی مداوم و به‌ترتیب) |
| ذخیره‌سازی | `core/storage/*` | رابط مخزن‌ها + پیاده‌سازی IndexedDB (companies با index یکتا روی `code`, products, invoices, settings) |
| ارتباط LAN | `core/api/serverApi.ts` | رابط `ServerApi` (`getCompanies/getProducts/sendInvoice`) + `HttpServerApi` |

افزودن فرمت جدید بارکد: پیاده‌سازی `BarcodeParserEngine` و `defaultParser.register(...)` — بدون تغییر در UI یا فاکتور.

### پردازش GS1
- جدول AI (طول ثابت/متغیر)، نه تقسیم با موقعیت ثابت. GS (ASCII 29)، پیشوند `]d2`، قالب `(01)…(21)…` پشتیبانی می‌شود.
- نمونه‌های واقعی شما **بدون GS** هستند (سریال ۲۱ بدون جداکننده). در این حالت همه‌ی تقسیم‌های ممکن با backtracking آزموده
  و فقط تقسیمی پذیرفته می‌شود که کل رشته را با AIهای معتبر (تاریخ معتبر، GTIN با رقم کنترل درست) مصرف کند.
  در ابهام، طول ترجیحی سریال (۲۰ کاراکتر، قابل تنظیم در `Gs1Engine`) و AIهای رایج دارویی ملاک‌اند؛
  اگر باز هم یکتا نبود، خطای `AMBIGUOUS` برمی‌گردد و ردیفی ساخته نمی‌شود (حدس زده نمی‌شود).
- هر ۶ نمونه‌ی مستند در `parser.test.ts` با خروجی دقیق تست شده‌اند.

### اسکن متوالی
هر بسته در ده‌ها فریم دیده می‌شود؛ هر مقدار خام تا وقتی در دید دوربین است (یا کمتر از ۲٫۵ ثانیه از آخرین دیدنش گذشته) فقط یک‌بار ثبت می‌شود.
با دور کردن و نشان دادن مجدد همان بسته، ردیف جدید و مستقل ثبت می‌شود (هیچ تجمیعی انجام نمی‌شود).

### اسکن هم‌زمان با ورود دستی
فرم دستی state محلی خودش را دارد و ردیف‌ها با `key=item.id` رندر می‌شوند؛ ردیف اسکن‌شده فقط به انتهای فهرست اضافه می‌شود
و فرم/فوکوس بازسازی نمی‌شود (تست یکپارچه در `src/ui/invoiceScreen.test.tsx`).

### تاریخ‌ها
تاریخ‌ها با ISO میلادی ذخیره و در UI به‌صورت شمسی نمایش/ورود داده می‌شوند. **EXP هرگز تبدیل نمی‌شود** و مقدار خام (مثل `280606`) ذخیره می‌شود.
GTIN واردشده دستی (۸/۱۲/۱۳/۱۴ رقم) پس از اعتبارسنجی رقم کنترل، با صفر ابتدایی به ۱۴ رقم نرمال می‌شود تا با ردیف اسکن‌شده یکسان باشد.

## ارتباط با سرور LAN و محدودیت HTTPS/HTTP
- دوربین فقط در HTTPS (یا localhost) کار می‌کند، پس برنامه باید با HTTPS میزبانی شود.
- صفحه‌ی HTTPS اجازه‌ی `fetch` به `http://192.168.x.x` را ندارد (Mixed Content). برنامه این حالت را **قبل از ارسال** تشخیص می‌دهد و پیام راهنما می‌دهد؛ هیچ راه‌ حل ناامنی به‌کار نرفته است.
  راه‌حل درست: سرور LAN هم با HTTPS و گواهی مورد اعتماد گوشی‌ها (مثلاً CA داخلی) اجرا شود، یا برنامه و API پشت یک reverse proxy هم‌مبدأ باشند.
- در تنظیمات علاوه بر IP و Port، گزینه‌ی پروتکل (HTTP/HTTPS) اضافه شده است.
- مسیرهای نمونه: `GET /api/companies`, `GET /api/products`, `POST /api/invoices` (در `API_PATHS`).
- Payload ارسال: `{ id, invoice_number, invoice_date, received_date, company:{code,name}, items:[{position,gtin,exp,lot}], sent_at }` — UID در هیچ مرحله‌ای وجود ندارد.
- سرور باید CORS را برای origin برنامه مجاز کند.

## میزبانی روی .NET 10 (ASP.NET Core)
خروجی `dist/` فایل‌های ایستاست؛ می‌توان آن را در `wwwroot` یک پروژه‌ی ASP.NET Core 10 گذاشت و همان پروژه را به سرور LAN آینده تبدیل کرد (هم‌مبدأ ⇒ بدون مشکل CORS/Mixed Content):

```csharp
// Program.cs (نمونه)
var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();
app.UseHttpsRedirection();
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions {
    OnPrepareResponse = ctx => {
        // sw.js و index.html نباید برای مدت طولانی کش شوند
        if (ctx.File.Name is "sw.js" or "index.html")
            ctx.Context.Response.Headers.CacheControl = "no-cache";
    }
});
app.MapGet("/api/companies", () => Results.Ok(new[] { new { code = "0100", name = "نمونه" } }));
app.MapGet("/api/products",  () => Results.Ok(new[] { new { gtin = "06260154601124", name_fa = "نمونه" } }));
app.MapPost("/api/invoices", (System.Text.Json.JsonElement invoice) => Results.Ok());
app.Run();
```
گواهی HTTPS برای شبکه‌ی داخلی باید روی گوشی‌ها مورد اعتماد باشد، وگرنه دوربین/PWA فعال نمی‌شود.

## محدودیت‌ها و نکات مستند
- تست خودکار با jsdom و دوربین شبیه‌سازی‌شده انجام شده است؛ **عملکرد واقعی دوربین، کیفیت خواندن Data Matrix و فوکوس باید روی گوشی‌های هدف (Chrome Android / Safari iOS) آزموده شود.**
- موتور پیش‌فرض اسکن ZXing است (در همه‌ی مرورگرها). کد `BarcodeDetector` بومی برای مقایسه/بازگرداندن در کد نگه داشته شده اما در مسیر اجرای عادی استفاده نمی‌شود. اگر در آینده موتور بومی فعال شود و کاراکتر GS را حذف کند، پارسر با backtracking آن را جبران می‌کند.
- ذخیره‌سازی IndexedDB در حالت Private/Incognito ممکن است پایدار نباشد. برنامه `navigator.storage.persist()` را درخواست می‌کند.
- سرویس‌ورکر فقط روی HTTPS ثبت می‌شود. برای انتشار نسخه‌ی جدید مقدار `CACHE` در `public/sw.js` را تغییر دهید.
- خارج از محدوده‌ی نسخه‌ی اول: سرور LAN، همگام‌سازی خودکار، ورود دستی محصول، قیمت/تعداد/موجودی، UID، احراز هویت، ارسال خودکار.
