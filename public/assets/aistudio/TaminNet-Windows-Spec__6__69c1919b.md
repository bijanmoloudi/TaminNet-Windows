# مشخصات جامع طراحی و پیاده‌سازی نسخه ویندوز سامانه «تأمین نت» (TaminNet Desktop)
**نسخه برنامه و سند:** `1.2` (هماهنگ کامل با نسخه اندروید `1.2` — `versionCode = 12` و اسکیما پایگاه داده `schemaVersion = 7`)  
**واحد هدف:** مسئولین فناوری اطلاعات (IT) شعب سازمان تأمین اجتماعی (استان پیش‌فرض: **یزد**)  
**محیط اجرا:** آفلاین کامل (Offline-First) روی ویندوز 10 / 11 (64-bit) — بدون نیاز به اینترنت  
**همگام‌سازی با موبایل:** همگام‌سازی دوطرفه مستقیم از طریق **کابل USB (ADB Port Forwarding)** روی پورت محلی `18475`

> **اصل کلیدی این سند:** نسخه ویندوزی باید از نظر **ساختار داده، تمامی صفحات و امکانات، تمامی گزینه‌های سریع (Quick-Select Presets)، منطق کسب‌وکار، خروجی‌های اکسل آماده چاپ و فایل پشتیبان** دقیقاً آینه‌ی نسخه اندروید باشد تا کاربر بتواند بدون هیچ اختلافی بین موبایل و کامپیوتر جابه‌جا شود و داده‌ها را دوطرفه همگام‌سازی کند.

---

## ۱. پشته فناوری و معماری پیشنهادی ویندوز

| لایه | فناوری پیشنهادی | دلیل انتخاب و تطابق با اندروید |
|---|---|---|
| فریم‌ورک رابط کاربری | **.NET 8 (WPF یا WinUI 3)** با C# | پشتیبانی کامل راست‌به‌چپ (`FlowDirection="RightToLeft"`)، اجرای بومی و سریع، خروجی تک‌فایل `.exe` |
| پایگاه داده محلی | **SQLite** (با EF Core 8 یا Dapper) | هم‌ساختار ۱۰۰٪ با Room اندروید؛ ذخیره در `%LocalAppData%\TaminNet\taminnet.db` |
| تقویم و تاریخ شمسی | `System.Globalization.PersianCalendar` | نمایش دقیق تاریخ‌های شمسی (`۱۴۰۴/۰۱/۰۱`) و تبدیل دوطرفه ارقام فارسی/لاتین |
| خروجی اکسل رسمی | **ClosedXML** (فرمت واقعی OpenXML `.xlsx`) | خروجی `.xlsx` راست‌به‌چپ، فونت `B Nazanin` / `Tahoma`، تنظیم چاپ A4 افقی و تکرار هدر |
| همگام‌سازی USB | `adb.exe` + `HttpClient` | اتصال امن به سرور HTTP داخلی موبایل روی `127.0.0.1:18475` با کد ۴ رقمی |
| بارکدخوان سخت‌افزاری | پشتیبانی ورودی HID (اسکنر بارکد USB) | جایگزین مستقیم دوربین بارکدخوان موبایل برای اسکن سریال تجهیزات و اقلام مصرفی |

---

## ۲. راهنمای ظاهری، تم‌ها، فونت و استاندارد رابط کاربری (مطابق نسخه موبایل)

### ۲.۱. قواعد چیدمان و نگارش
- **جهت کلی:** تمام صفحات، فرم‌ها، جداول و پنجره‌های محاوره‌ای کاملاً راست‌به‌چپ (`RTL`).
- **فیلدهای فنی چپ‌به‌راست (`LTR` + فونت Monospace):** کد اموال (`6810/3533`)، شماره سریال (`SN`)، آدرس `IP`، آدرس `MAC`، کد پورت شبکه (`A01`) و کد شعبه (`6810`) همیشه با جهت `LTR` و فونت `JetBrains Mono` یا `Consolas` نمایش و ویرایش شوند.
- **قانون متن‌های تمیز:** از نوشتن توضیحات اضافی در پرانتز کنار عناوین و برچسب فیلدها (مانند `(اختیاری)` یا `(قابل ویرایش در...)`) خودداری شود.
- **فونت فارسی:** `Vazirmatn` (هم‌سان با موبایل) با ۴ سطح اندازه فونت قابل تنظیم در «تنظیمات اپلیکیشن»:
  - `کوچک (0.9x)` | `استاندارد (1.0x — پیش‌فرض)` | `بزرگ (1.12x)` | `خیلی بزرگ (1.24x)`

### ۲.۲. پنج تم رنگی و حالت شب (دقیقاً مطابق اندروید)
| کلید (`key`) | نام فارسی | رنگ اصلی (`Primary`) | رنگ مکمل (`Secondary`) | گرادیان هدر (`Start -> Mid -> End`) |
|---|---|---|---|---|
| `tamin_blue` | **آبی تأمین** (پیش‌فرض) | `#053D70` | `#008B9E` | `#053D70` ← `#0B4F8A` ← `#022647` |
| `emerald_green` | **سبز زمردی** | `#065F46` | `#0D9488` | `#065F46` ← `#047857` ← `#022C22` |
| `royal_indigo` | **نیلی مدرن** | `#312E81` | `#6366F1` | `#312E81` ← `#4338CA` ← `#1E1B4B` |
| `warm_amber` | **کهربایی گرم** | `#92400E` | `#D97706` | `#78350F` ← `#B45309` ← `#451A03` |
| `graphite_slate` | **گرافیتی رسمی** | `#1E293B` | `#0284C7` | `#1E293B` ← `#334155` ← `#0F172A` |

- **حالت نمایش (`DarkMode`):** `روز (light)` | `شب (dark)` | `سیستم (system)`

---

## ۳. ناوبری و فهرست کامل صفحات و امکانات (تطابق ۱۰۰٪ با موبایل)

در نسخه ویندوز از **نوار ناوبری کناری سمت راست (Navigation Rail / Sidebar)** شامل بخش‌های اصلی و منوی ابزارها استفاده می‌شود:

### ۳.۱. صفحه راه‌اندازی اولیه و مدیریت چندشعبه (`Onboarding` و `مدیریت شعب`)
- **استان پیش‌فرض:** به‌صورت خودکار **`یزد`** (بدون انتخاب‌گر استان در فرم‌ها و هدرها).
- **فیلدهای شعبه:** نام شعبه (الزامی)، کد ۴ رقمی شعبه (مثلاً `6810`)، شهر، عنوان سازمانی (پیش‌فرض: `سازمان تأمین اجتماعی`)، نام مسئول فناوری اطلاعات، پیشوند IP شعبه (گزینه‌های سریع: `172.31.`، `172.16.`، `10.10.`، `192.168.1.`).
- **مقداردهی خودکار هنگام ایجاد شعبه جدید:**
  1. ایجاد خودکار **۶ پچ‌پنل (`A` تا `F`) هرکدام ۲۴ پورت** (جمعاً **۱۴۴ پورت شبکه**: `A01` تا `F24`) با امکان افزودن، ویرایش و حذف بعدی توسط کاربر (بدون نیاز به چک‌باکس انتخابی).
  2. ایجاد خودکار **۱۶ واحد استاندارد شعبه** (گزینه قابل فعال/غیرفعال‌سازی).
- **ایزوله‌سازی کامل شعب:** تمامی جداول دارای `branchId` هستند و با تغییر شعبه فعال از هدر، کل برنامه فوراً داده‌های شعبه انتخاب‌شده را نمایش می‌دهد.
- **تفکیک کامل:** بخش **«مدیریت شعب»** به‌طور مستقل از **«تنظیمات اپلیکیشن»** قرار دارد.

### ۳.۲. داشبورد مدیریتی (`Dashboard`)
- **هدر شعبه فعال:** عنوان سازمانی، نام شعبه، دکمه «تغییر شعبه» در گوشه بالا-چپ، و خط اطلاعات (`کد شعبه: ... | مسئول IT: ...`) **بدون نمایش استان** و بدون تکرار نام شهر.
- **کارت‌های KPI:** کل اموال، تعداد پرسنل، واحدها، پورت‌های شبکه فعال/کل، اموال تحویل‌شده، موجود در انبار، در تعمیر، و قطعات مصرفی.
- **هشدارهای هوشمند لحظه‌ای:**
  - تعداد تیکت‌های تعمیراتی باز
  - تشخیص خودکار **تداخل آدرس IP** (IP تکراری بین تجهیزات یا پورت‌های شبکه شعبه)
- **شروع سریع (در شعب خالی):** دو دکمه واضح و کوتاه **«ثبت تجهیز»** و **«ثبت پرسنل»**.
- **دسترسی سریع:** ثبت تجهیز، جستجو/اسکن، نقشه شبکه، انبارداری مصرفی، ثبت تیکت تعمیر، همگام‌سازی USB.

### ۳.۳. مدیریت اموال و تجهیزات (`Assets`)
- **جستجوی فوری و فیلترهای چندگانه:**
  - جستجو هم‌زمان روی کد اموال، شماره سریال، برند، مدل، نام همکار، واحد، IP، نود شبکه و نام کیس/مادربورد.
  - فیلتر بر اساس **وضعیت** (`همه`، `تحویل‌شده`، `در انبار`، `در تعمیر`، `اسقاط`)، **دسته‌بندی** (۹ دسته)، **واحد استقرار** و **مرتب‌سازی** (جدیدترین، کد اموال، نوع تجهیز، واحد، وضعیت).
- **فرم ثبت / ویرایش تجهیز (با گزینه‌های سریع کامل):**
  - پیش‌تکمیل خودکار کد اموال با پیشوند `<کد شعبه>/` (مثلاً `6810/`) و قابل ویرایش کامل (ورود دستی کد اموال؛ بدون OCR پلاک فارسی).
  - خوانش سریع شماره سریال با بارکدخوان USB (در موبایل با دوربین بارکد/اسکن هوشمند برچسب).
  - انتخاب **دسته** و **زیرگروه (SubType)** از چیپ‌های سریع؛ فیلتر هوشمند **برندها** و **مدل‌ها** بر اساس دسته و زیرگروه انتخاب‌شده (به‌ویژه در `تجهیزات شبکه` که برای هر زیرگروه مثل سرور، مودم، NAS، ویپ Gateway و KVM سوییچ، برندها و مدل‌های مختص همان زیرگروه نمایش داده می‌شود).
  - **حالت ویژه کیس کامپیوتر (`کامپیوتر ← کیس`):** فیلدهای برند و مدل پنهان شده و به‌جای آن گزینه‌های سریع **نام کیس**، **مادربورد**، **پردازنده (CPU)**، **نسل پردازنده**، **حافظه رم (RAM)** و **ذخیره‌ساز (SSD/HDD)** نمایش داده می‌شوند.
  - **فیلدهای اختصاصی دسته‌ها:**
    - `مانیتور`: انتخاب سریع سایز صفحه (`19"`، `20"`، `22"`، `24"`).
    - `UPS`: انتخاب سریع توان (`650VA` تا `10KVA`).
    - `تلفن VoIP`: شماره داخلی VoIP.
  - **بخش شبکه هوشمند:**
    - ورودی **پیشوند IP شعبه + کادر عدد آخر IP** (مثلاً `[ 172.31.11. ] [ 45 ]`) با دکمه تغییر به حالت ورود IP کامل.
    - انتخاب پورت شبکه آزاد از پچ‌پنل‌های شعبه (همگام‌سازی خودکار وضعیت پورت بین `idle` و `active` هنگام ثبت/ویرایش/جابجایی).
    - آدرس MAC.
  - **تحویل‌گیرنده و واحد:** انتخاب همکار با **جستجوگر پرسنل (`SearchableEmployeePicker`)** مناسب ۲۰۰+ نفر + انتخاب واحد از لیست واحدهای شعبه.
- **صفحه جزئیات تجهیز (`Asset Detail`):**
  - نمایش کامل مشخصات فنی، شبکه و تحویل‌گیرنده فعلی.
  - دکمه‌های عملیاتی: **تحویل / جابجایی به همکار دیگر** (با انتخاب علت از گزینه‌های سریع، شماره سند، نود و IP جدید و ثبت در تایم‌لاین)، **عودت به انبار IT** (آزادسازی خودکار نود شبکه)، **ثبت خرابی / تعمیر جدید**، **ویرایش** و **حذف**.
  - **تایم‌لاین گرافیکی یکپارچه:** نمایش تاریخچه کامل نقل‌وانتقال‌ها (`transfer_logs`) و سوابق تعمیرات (`maintenance_logs`).

### ۳.۴. نقشه شبکه و پچ‌پنل‌ها (`Network & Nodes`)
- نمایش پورت‌های شبکه به تفکیک پچ‌پنل (`A` تا `F` و هر پنل جدید کاربر) به‌صورت گرید رنگی (`سبز = فعال`، `خاکستری = آزاد`، `قرمز = معیوب`).
- **تنظیم پورت بدون تایپ مجدد:** اتصال مستقیم به تجهیز موجود در اموال، همکار (با جستجوگر پرسنل)، واحد، ورودی آخرین عدد IP با پیشوند شعبه، و انتخاب رک از لیست رک‌های تعریف‌شده (بدون فیلدهای اضافی VLAN و Switch Port در فرم و گزارش).
- مدیریت پچ‌پنل‌ها (افزودن پنل جدید با تعداد پورت دلخواه یا حذف پنل) + تشخیص خودکار تداخل IP.

### ۳.۵. تعمیرات و سرویس دوره‌ای (`Maintenance`)
- لیست تیکت‌ها با فیلتر وضعیت (`همه`، `در انتظار تعمیر`، `در حال تعمیر`، `تکمیل شده`).
- فرم ثبت تیکت با انتخاب تجهیز، **چیپ‌های سریع شرح ایرادهای رایج متناسب با نوع دستگاه**، **نوع تعمیر**، **اولویت**، **محل/مرکز سرویس**، **هزینه تعمیر (تومان)** و **شرح اقدام/راه‌حل‌های رایج**.
- تغییر خودکار وضعیت دستگاه به `در انتظار تعمیر` / `در حال تعمیر` هنگام ثبت تیکت و بازگردانی خودکار به `فعال - تحویل` یا `موجود در انبار` پس از تکمیل تیکت.
- ثبت مراحل اقدام و قطعات مصرفی تعمیر در جدول `maintenance_logs` با نمایش تایم‌لاین.

### ۳.۶. انبارداری قطعات مصرفی سریال‌محور (`Consumables` — جایگاه اول منوی ابزارها)
این بخش کاملاً **سریال‌محور** بوده و شامل دو تب اصلی است:
1. **تب اول — «انبار سریال‌دار»:**
   - جستجو بر اساس نام، برند، مدل یا شماره سریال (+ پشتیبانی اسکنر بارکد USB).
   - فیلتر دسته‌بندی (پیش‌فرض صرفاً **`ماوس`، `کیبورد`، `کارتریج`** + دسته‌های اضافه‌شده توسط کاربر).
   - نوار آمار: `کل قطعات` | `موجود در انبار` | `در اختیار پرسنل`.
   - **فرم ثبت/ویرایش قطعه مصرفی:**
     - **شماره سریال (الزامی)** + پشتیبانی اسکن بارکد.
     - برای **`ماوس` و `کیبورد`:** انتخاب سریع برند + ورودی برند، انتخاب نوع اتصال (`باسیم` | `بی‌سیم`)، توضیحات (نام کالا خودکار ساخته می‌شود، مثلاً `ماوس بی‌سیم Logitech`).
     - برای **`کارتریج`:** مدل کارتریج + **انتخاب چندگانه (Multi-Select)** چاپگرهای سازگار از میان مدل‌های چاپگر تعریف‌شده در سیستم و چاپگرهای ثبت‌شده در اموال شعبه (ذخیره با جداکننده `" | "`).
     - برای سایر دسته‌های سفارشی کاربر: نام کالا + شماره سریال + توضیحات.
   - دکمه‌های عملیاتی روی هر کارت: **«تحویل به همکار»** (برای موجود در انبار)، **«جابجایی همکار»** و **«عودت»** (برای در اختیار پرسنل)، **«تایم‌لاین»**، ویرایش و حذف.
   - **فرم تحویل / جابجایی قطعه:**
     - **انتخاب همکار صرفاً از لیست پرسنل شعبه (ورود دستی نام همکار ممنوع است)** جهت دقت کامل فیلترها و گزارش‌ها.
     - نمایش خودکار **هشدار سابقه قبلی همکار** (مثلاً: «آخرین دریافت کارتریج این همکار در تاریخ ۱۴۰۴/۰۲/۱۰ بوده است»).
     - انتخاب دستگاه/چاپگر مرتبط از اموال شعبه (برای کارتریج، چاپگرهای شعبه در اولویت نمایش قرار می‌گیرند).
     - انتخاب سریع تاریخ شمسی (`امروز`، `دیروز`، `۲ روز پیش`، `۳ روز پیش`، `۱ هفته پیش` یا تقویم شمسی) + توضیحات.
2. **تب دوم — «سوابق تحویل و تایم‌لاین»:**
   - نوار جستجو روی **نام همکار، نوع کالا، شماره سریال یا کد اموال** (+ ورودی بارکدخوان USB) + دکمه خروجی اکسل از نتایج فیلترشده.
   - **تایم‌لاین بازشونده درون‌صفحه‌ای (بدون باز کردن پنجره تودرتو):**
     - گروه‌بندی گردش‌ها بر اساس `serialNumber` با نمایش عنوان کالا، سریال، وضعیت و تحویل‌گیرنده فعلی و تعداد دفعات جابجایی.
     - با کلیک روی هر ردیف (یا خودکار هنگام جستجوی یک سریال)، تایم‌لاین کامل گردش آن سریال به شکل گرافیکی باز می‌شود (`انبار IT ← همکار ۱ [تاریخ]`، `همکار ۱ ← همکار ۲ [تاریخ]`، `همکار ۲ ← انبار IT [تاریخ]`) همراه با نوع عملیات، واحد، دستگاه مرتبط و توضیحات.

### ۳.۷. مدیریت پرسنل و ورود گروهی از اکسل (`Personnel`)
- ثبت/ویرایش همکار: نام و نام خانوادگی (الزامی)، کد پرسنلی، داخلی تلفن، انتخاب سریع **سمت سازمانی** (از ۱۸ سمت تعریف‌شده)، انتخاب سریع **واحد محل خدمت**، تلفن همراه و کد ملی.
- نمایش تعداد تجهیزات تحویلی هر همکار و صفحه پروفایل همکار شامل لیست کامل اموال در اختیار او + دکمه چاپ/خروجی **صورت‌جلسه رسمی تحویل اموال با محل امضای تحویل‌گیرنده و مسئول IT**.
- **ورود گروهی پرسنل از فایل اکسل/CSV:** شناسایی هوشمند ستون‌های فارسی (`نام و نام خانوادگی`، `شماره پرسنلی`، `کد ملی`، `شماره موبایل`، `داخلی`، `واحد`، `سمت`)، تبدیل خودکار ارقام فارسی به لاتین و رد کردن خودکار رکوردهای تکراری.

### ۳.۸. واحدها و سمت‌های سازمانی (`Locations & Job Roles`)
- دو تب مستقل:
  1. **واحدها و اتاق‌ها:** مدیریت ۱۶ واحد استاندارد و افزودن واحد جدید با انتخاب سریع طبقه، ساختمان، شماره اتاق و کلید «کاربری انبار» + دکمه بارگذاری واحدهای استاندارد با تأییدیه.
  2. **سمت‌های سازمانی:** افزودن، ویرایش، حذف و بازنشانی ۱۸ سمت استاندارد (سمت‌ها صرفاً اینجا مدیریت می‌شوند و در تعاریف پایه تکرار نمی‌شوند).

### ۳.۹. مدیریت تعاریف پایه (`Presets Manager`)
- مدیریت یکپارچه و **کاملاً بدون تکرار** برای تمامی گزینه‌های سریع سیستم (با امکان افزودن، ویرایش، حذف و بازنشانی هر بخش به پیش‌فرض استاندارد):
  - برندها به تفکیک ۹ دسته تجهیز
  - مدل‌ها به تفکیک هر `(دسته | برند)`
  - مشخصات سخت‌افزاری (`CPU`، `نسل CPU`، `RAM`، `ذخیره‌ساز`، `مادربورد`، `نام کیس`، `سایز مانیتور`، `توان UPS`)
  - محل‌های رک شبکه
  - انواع خرابی/تعمیر، مراکز سرویس، علل نقل‌وانتقال
  - دسته‌ها و واحدهای شمارش انبار مصرفی

### ۳.۱۰. مرکز گزارش‌های اکسل و پشتیبان‌گیری (`Reports & Backup`)
- ۶ خروجی اکسل رسمی (`.xlsx` واقعی):
  1. فهرست کامل اموال و تجهیزات (و خروجی تفکیکی بر اساس واحد استقرار)
  2. صورت‌جلسه رسمی تحویل اموال به همکار (با باکس امضای تحویل‌گیرنده و مسئول IT)
  3. گزارش تعمیرات، خرابی‌ها و جمع هزینه‌ها
  4. نقشه شبکه، پچ‌پنل و پورت‌ها (بدون ستون‌های VLAN و Switch Port)
  5. گزارش انبارداری قطعات مصرفی و سریال‌ها
  6. گزارش سوابق تحویل و جابجایی قطعات مصرفی (کل شعبه یا تفکیکی برای هر همکار)
- ذخیره و بازیابی **فایل پشتیبان کامل شعبه (JSON — Schema v7)** و در «تنظیمات اپلیکیشن» نیز دسترسی مستقیم به پشتیبان‌گیری/بازیابی و بازنشانی تنظیمات وجود دارد.

---

## ۴. فهرست کامل و دقیق تمامی گزینه‌های سریع پیش‌فرض (Quick-Select Presets — تطابق ۱۰۰٪ با `BranchPresets.kt`)

> این بخش منبع دقیق داده‌های پیش‌فرض اولیه (`Seed Data`) برای نسخه ویندوز است. هیچ موردی نباید تکراری درج شود (ایندکس `UNIQUE(category, itemGroup, optionValue)` الزامی است).

### ۴.۱. تنظیمات پایه شعبه، طبقات، ساختمان‌ها و رک‌ها
- **استان پیش‌فرض:** `یزد`
- **پیشوندهای سریع IP شعبه:** `172.31.` | `172.16.` | `10.10.` | `192.168.1.`
- **پچ‌پنل‌های پیش‌فرض هر شعبه جدید:** `A`, `B`, `C`, `D`, `E`, `F` — هر پنل `۲۴` پورت (`A01..F24` = ۱۴۴ پورت)
- **طبقات:** `همکف` (پیش‌فرض) | `طبقه اول` | `طبقه دوم` | `طبقه سوم` | `طبقه چهارم` | `منفی یک` | `ساختمان الحاقی`
- **ساختمان‌ها:** `ساختمان مرکزی` (پیش‌فرض) | `ساختمان الحاقی` | `ساختمان بایگانی` | `واحد کارگزاری`
- **رک‌های شبکه پیش‌فرض (`OPT_RACK`):** `رک سوئیچ‌ها` | `رک شعبه اصلی` | `رک شعبه ادغامی`

### ۴.۲. ۱۶ واحد استاندارد شعبه (همگی پیش‌فرض طبقه همکف، ساختمان مرکزی)
1. `ریاست شعبه`
2. `معاونت شعبه`
3. `فناوری اطلاعات`
4. `اتاق سرور`
5. `وصول حق بیمه`
6. `نام‌نویسی و حساب‌های انفرادی`
7. `امور فنی بیمه‌شدگان`
8. `مستمری‌ها`
9. `اجرائیات`
10. `بازرسی کارگاه‌ها`
11. `مالی و حسابداری`
12. `اداری و دبیرخانه`
13. `بایگانی و اسناد`
14. `اتاق برق`
15. `انبار فناوری اطلاعات` (`isStorage = 1`)
16. `انبار راکد و اسقاط` (`isStorage = 1`)

### ۴.۳. ۱۸ سمت سازمانی پیش‌فرض (`OPT_JOB_ROLE`)
1. `رئیس شعبه`
2. `معاون شعبه`
3. `مسئول فناوری اطلاعات`
4. `کارشناس فناوری اطلاعات`
5. `مسئول اداری`
6. `کارشناس اداری`
7. `مسئول مالی`
8. `کارشناس مالی`
9. `مسئول اجرائیات`
10. `کارشناس اجرائیات`
11. `مسئول وصول حق بیمه`
12. `کارشناس وصول حق بیمه`
13. `مسئول نام‌نویسی`
14. `کارشناس نام‌نویسی`
15. `مسئول بازرسی`
16. `کارشناس بازرسی`
17. `مسئول مطالبات`
18. `مسئول تعهدات بیمه‌ای`

### ۴.۴. دسته‌بندی‌ها، زیرگروه‌ها و وضعیت‌های اموال
- **۹ دسته اموال (`assetCategories`):** `کامپیوتر` | `مانیتور` | `چاپگر` | `اسکنر` | `تلفن VoIP` | `UPS` | `تجهیزات شبکه` | `تبلت و لپ‌تاپ` | `سایر` *(توجه: دسته «پوز / نوبت‌دهی» حذف شده است)*
- **وضعیت‌های اموال (`assetStatuses`):** `فعال - تحویل` | `موجود در انبار` | `در انتظار تعمیر` | `در حال تعمیر` | `اسقاطی`
- **زیرگروه‌ها (`subTypesForCategory`):**
  - **کامپیوتر:** `کیس` | `مینی‌کیس` | `آل‌این‌وان` | `تین‌کلاینت` | `سرور`
  - **چاپگر:** `لیزری تک‌کاره` | `چندکاره` | `سوزنی` | `لیبل/فیش‌پرینتر`
  - **اسکنر:** `فیدردار پرسرعت` | `تخت` | `پاسپورت/کارت`
  - **تجهیزات شبکه:** `سوئیچ` | `روتر` | `سرور` | `مودم` | `ذخیره‌ساز NAS` | `ویپ Gateway` | `KVM سوییچ` | `رک` *(توجه: «اکسس‌پوینت» و «مبدل فیبر» حذف شده‌اند)*
  - **UPS:** `آنلاین` | `لاین‌اینترکتیو` | `کابینت باتری`
  - **تبلت و لپ‌تاپ:** `لپ‌تاپ` | `تبلت`

### ۴.۵. مشخصات سخت‌افزاری سریع (`OPT_HARDWARE`)
- **پردازنده (`CPU_TYPE`):** `Celeron` | `Pentium` | `Core i3` | `Core i5` | `Core i7` | `Core i9` | `Ryzen 3` | `Ryzen 5` | `Ryzen 7` | `Xeon`
- **نسل پردازنده (`CPU_SERIES`):** `Gen 4` | `Gen 6` | `Gen 7` | `Gen 8` | `Gen 9` | `Gen 10` | `Gen 11` | `Gen 12` | `Gen 13` | `Gen 14`
- **حافظه رم (`RAM_SIZE`):** `4 GB` | `8 GB` | `16 GB` | `32 GB` | `64 GB`
- **ذخیره‌ساز (`STORAGE`):** `128GB SSD` | `256GB SSD` | `512GB SSD` | `1TB SSD` | `500GB HDD` | `1TB HDD` | `256GB SSD + 1TB HDD` | `512GB SSD + 1TB HDD`
- **مادربورد (`MOTHERBOARD`):** `Asus H610M-K` | `Asus H510M-K` | `Asus H410M-K` | `Asus H310M-K` | `Asus H110M-C` | `Asus H81M-C` | `Gigabyte H610M` | `Gigabyte H510M` | `Gigabyte H310M` | `Gigabyte H81M` | `MSI PRO H610M` | `MSI H510M-A` | `ECS H81H3` | `Biostar H610MH`
- **نام کیس (`CASE_NAME`):** `Green Ava` | `Green Oraman` | `Green Pars Evo` | `Green Aria` | `Green Wee` | `Green Hiwa` | `Master Tech T300` | `TSCO TC 4480` | `Viera` | `Next` | `Perfect` | `Generic ATX`
- **سایز مانیتور (`MONITOR_SIZE`):** `19"` | `20"` | `22"` | `24"` *(سایز `27"` حذف شده است)*
- **توان UPS (`UPS_RATING`):** `650VA` | `1000VA` | `1500VA` | `2000VA` | `3000VA` | `6KVA` | `10KVA`

### ۴.۶. برندها و مدل‌های پیش‌فرض به تفکیک دسته و زیرگروه (به ترتیب اولویت نمایش)

#### الف) کامپیوتر (`کامپیوتر`)
- **برندهای تین‌کلاینت:** `ThinAva`, `SimAva`, `HP`, `Dell Wyse`, `Master Tech`, `Lenovo`, `Other`
- **برندهای آل‌این‌وان:** `Master Tech`, `Univo`, `HP`, `Lenovo`, `Asus`, `MSI`, `Dell`, `Other`
- **سایر زیرگروه‌ها:** `HP`, `Lenovo`, `Dell`, `Asus`, `MSI`, `Master Tech`, `ThinAva`, `SimAva`, `Univo`, `Green`, `Other`
- **مدل‌ها:**
  - `HP`: `ProDesk 400 G7`, `ProDesk 600 G6`, `EliteDesk 800 G6`, `ProOne 440 G9`, `t640 Thin Client`
  - `Lenovo`: `ThinkCentre M70q`, `ThinkCentre M720s`, `IdeaCentre AIO 3`, `V50a AIO`
  - `Dell`: `OptiPlex 3080`, `OptiPlex 5090`, `OptiPlex 7010`, `Wyse 3040`, `Wyse 5070`
  - `Asus`: `ExpertCenter D500`, `Vivo AIO V241`, `PN64 Mini PC`
  - `MSI`: `PRO AP241`, `PRO AP242`, `Cubi 5 12M`
  - `Master Tech`: `MP500`, `MP600`, `MP700`, `AIO 24G`
  - `ThinAva`: `TA-100`, `TA-200`, `TA-400`, `MP500`
  - `SimAva`: `SA-100`, `SA-200`, `SA-300`
  - `Univo`: `U24 AIO`, `U22 AIO`, `Mini M1`

#### ب) مانیتور (`مانیتور`) — ۴ برند اول: `Samsung`, `LG`, `MSI`, `Master Tech`
- **برندها:** `Samsung`, `LG`, `MSI`, `Master Tech`, `Asus`, `HP`, `Dell`, `BenQ`, `AOC`, `Gplus`, `Univo`, `X.Vision`, `Other`
- **مدل‌ها:**
  - `Samsung`: `S22R350`, `S24R350`, `F22T350`, `F24T350`, `LS24C310`, `S19F355`
  - `LG`: `22MK400H`, `24MK430H`, `22MP410`, `24MP400`, `20MK400A`, `19M38A`
  - `MSI`: `PRO MP223`, `PRO MP242`, `PRO MP243X`
  - `Master Tech`: `PA225`, `PA245`, `GC245`
  - `Asus`: `VA229HR`, `VA24EHE`, `VY249HE`, `VP228HE`
  - `HP`: `P22v G4`, `P24v G4`, `M22f`, `M24f`, `E24 G4`
  - `Dell`: `E2222H`, `E2422H`, `P2222H`, `P2422H`, `SE2422H`
  - `BenQ`: `GW2283`, `GW2480`, `BL2480`
  - `AOC`: `22B2H`, `24B2XH`, `E2270SWN`
  - `Gplus`: `GDM-225JN`, `GDM-245JN`, `GDM-245LN`
  - `Univo`: `U22F`, `U24F`
  - `X.Vision`: `XL2220AIH`, `XL2420AIH`

#### ج) چاپگر (`چاپگر`) — ۳ برند اول: `HP`, `G&B`, `Gplus`
- **برندها:** `HP`, `G&B`, `Gplus`, `Canon`, `Brother`, `Epson`, `Samsung`, `Kyocera`, `Lexmark`, `ThinAva`, `Other`
- **مدل‌ها:**
  - `HP`: `LaserJet P2014`, `LaserJet P2015dn`, `LaserJet P2035`, `LaserJet P2055dn`, `LaserJet Pro 400 M401dn`, `LaserJet Pro M501dn`, `LaserJet M402dn`, `LaserJet M404dn`, `LaserJet 4003dn`, `LaserJet M428fdn`, `LaserJet P1102`
  - `G&B`: `1402DN`
  - `Gplus`: `GP-G123DN`, `GP-L2540`
  - `Canon`: `i-SENSYS LBP6030`, `i-SENSYS LBP223dw`, `i-SENSYS LBP2900`, `i-SENSYS MF3010`, `i-SENSYS MF237w`, `i-SENSYS MF445dw`
  - `Brother`: `HL-L2365DW`, `HL-L5100DN`, `DCP-L2540DW`, `MFC-L2700DW`, `MFC-L5700DN`
  - `Epson`: `LQ-350`, `LQ-2190`, `LQ-2090II`, `EcoTank L3250`, `TM-T88V`
  - `Samsung`: `ML-2160`, `M2020`, `M2835DW`, `SCX-4623F`
  - `Kyocera`: `ECOSYS P2040dn`, `ECOSYS M2040dn`, `FS-1040`
  - `Lexmark`: `MS321dn`, `MS431dn`, `MX431adn`
  - `ThinAva`: `MP500`, `TP-300`

#### د) اسکنر (`اسکنر`)
- **برندها:** `Kodak`, `Avision`, `Fujitsu`, `Canon`, `Epson`, `HP`, `Plustek`, `Other`
- **مدل‌ها:**
  - `Kodak`: `i2600`, `i2620`, `i2820`, `S2050`, `S2070`, `E1030`
  - `Avision`: `AD240`, `AD250`, `AD280`, `AD345G`, `AV186+`
  - `Fujitsu`: `fi-7160`, `fi-8170`, `fi-6130`, `ScanSnap iX1600`
  - `Canon`: `DR-C240`, `DR-M260`, `DR-F120`, `LiDE 300`
  - `Epson`: `WorkForce DS-530II`, `WorkForce DS-770II`, `Perfection V39`
  - `HP`: `ScanJet Pro 2600 f1`, `ScanJet Pro 3000 s4`, `ScanJet Enterprise Flow 5000 s5`
  - `Plustek`: `SmartOffice PS286+`, `SmartOffice PS3150U`

#### هـ) تلفن VoIP (`تلفن VoIP`)
- **برندها:** `Yealink`, `Fanvil`, `Cisco`, `Grandstream`, `Avaya`, `Panasonic`, `Other`
- **مدل‌ها:**
  - `Yealink`: `SIP-T21P E2`, `SIP-T27G`, `SIP-T31P`, `SIP-T33G`, `SIP-T42S`, `SIP-T46S`
  - `Fanvil`: `X3S`, `X3SP`, `X4U`, `X5U`, `V62`
  - `Cisco`: `CP-7821`, `CP-7841`, `CP-8841`, `SPA504G`, `SPA303`
  - `Grandstream`: `GXP1625`, `GXP1628`, `GRP2612P`, `GRP2614`
  - `Avaya`: `J139`, `J169`, `9608G`
  - `Panasonic`: `KX-HDV130`, `KX-HDV230`

#### و) UPS (`UPS`)
- **برندها:** `Faratel`, `APC`, `Pernik`, `Hazhir Sanat`, `Alef-Ba`, `Master`, `Other`
- **مدل‌ها:**
  - `Faratel`: `SDC1000`, `SDC1500`, `SDC2000`, `DSS3000`, `SST1000`, `SP650`
  - `APC`: `Back-UPS 1100VA`, `Back-UPS 1400VA`, `Smart-UPS 1500VA`, `Smart-UPS 3000VA`
  - `Pernik`: `PR1000`, `PR1500`, `PR2000`, `PR3000 Online`
  - `Hazhir Sanat`: `HS-1000`, `HS-2000`, `HS-3000 Online`
  - `Alef-Ba`: `AB-1000`, `AB-2000`, `AB-3000`

#### ز) تجهیزات شبکه (`تجهیزات شبکه`) — فیلتر هوشمند برند و مدل بر اساس زیرگروه!
| زیرگروه | برندهای پیشنهادی | مدل‌های پیش‌فرض هر برند |
|---|---|---|
| **سوئیچ** | `Cisco`, `HP Aruba`, `MikroTik`, `D-Link`, `TP-Link`, `Ubiquiti`, `Other` | **Cisco:** `Catalyst 2960-X 24P`, `Catalyst 2960-X 48P`, `Catalyst 9200L-24P`, `SG350-28` \| **HP Aruba:** `Aruba 2530-24G`, `Aruba 2930F-24G`, `Instant On 1930 24G` \| **MikroTik:** `CRS326-24G-2S+`, `CRS328-24P-4S+` \| **D-Link:** `DGS-1210-28`, `DGS-1024D`, `DES-1024D` \| **TP-Link:** `TL-SG1024D`, `TL-SG1016D`, `TL-SG2428P` \| **Ubiquiti:** `UniFi Switch 24` |
| **روتر** | `MikroTik`, `Cisco`, `Ubiquiti`, `TP-Link`, `D-Link`, `Other` | **MikroTik:** `RB2011UiAS-RM`, `RB3011UiAS-RM`, `hEX RB750Gr3`, `CCR1009`, `CCR2004-16G-2S+` \| **Cisco:** `ISR 4321`, `ISR 1100`, `RV340` \| **Ubiquiti:** `EdgeRouter X`, `EdgeRouter 4` \| **TP-Link:** `ER605`, `ER7206` \| **D-Link:** `DSR-250N`, `DSR-500` |
| **سرور** | `HPE`, `Dell`, `Lenovo`, `Supermicro`, `Other` | **HPE:** `ProLiant DL380 Gen10`, `ProLiant DL380 Gen9`, `ProLiant DL360 Gen10`, `ProLiant ML350 Gen10`, `ProLiant ML110 Gen10` \| **Dell:** `PowerEdge R740`, `PowerEdge R730`, `PowerEdge R640`, `PowerEdge T440` \| **Lenovo:** `ThinkSystem SR650`, `ThinkSystem SR550`, `ThinkSystem ST550` \| **Supermicro:** `SuperServer 6029P`, `SuperServer 1029P`, `SuperServer 5019S` |
| **مودم** | `D-Link`, `TP-Link`, `Huawei`, `UTel`, `Cisco`, `Zyxel`, `Other` | **D-Link:** `DSL-2740U`, `DSL-2750U`, `DSL-224`, `DWR-921 4G` \| **TP-Link:** `TD-W8961N`, `TD-W9960 VDSL`, `Archer VR300`, `TL-MR6400 4G` \| **Huawei:** `B315s 4G`, `B535 4G`, `HG8245H`, `E5577` \| **UTel:** `V304F VDSL`, `A304`, `L443 4G` \| **Cisco:** `887VA`, `897VA` \| **Zyxel:** `VMG1312-T20B`, `AMG1202`, `LTE3301` |
| **ذخیره‌ساز NAS** | `QNAP`, `Synology`, `WD`, `Asustor`, `Other` | **QNAP:** `TS-233`, `TS-431P3`, `TS-453D`, `TS-464`, `TS-664`, `TS-873A` \| **Synology:** `DS220+`, `DS224+`, `DS423+`, `DS920+`, `DS923+`, `RS822+` \| **WD:** `My Cloud EX2 Ultra`, `My Cloud PR4100`, `My Cloud EX4100` \| **Asustor:** `Drivestor 2 AS1102T`, `Lockerstor 4 AS6604T`, `Nimbustor 4 AS5304T` |
| **ویپ Gateway** | `Grandstream`, `NewRock`, `Dinstar`, `Yeastar`, `Cisco`, `Sangoma`, `Other` | **Grandstream:** `GXW4104 4-FXO`, `GXW4108 8-FXO`, `GXW4216 16-FXS`, `HT814`, `HT818` \| **NewRock:** `MX8G`, `MX60E`, `OM20G`, `HX4G` \| **Dinstar:** `DAG1000-4O`, `DAG1000-8O`, `DAG2000-16S`, `DAG2000-24S` \| **Yeastar:** `TA410 4-FXO`, `TA810 8-FXO`, `TA800 8-FXS`, `TG400` \| **Cisco:** `VG204XM`, `VG224`, `SPA8000` \| **Sangoma:** `Vega 60G 4-FXO`, `Vega 60G 8-FXO`, `Vega 100G` |
| **KVM سوییچ** | `ATEN`, `D-Link`, `TP-Link`, `TRENDnet`, `UGREEN`, `Other` | **ATEN:** `CS1308 8-Port`, `CS1316 16-Port`, `CS1708A`, `CL1008M Rack LCD`, `CS62US` \| **D-Link:** `KVM-440 8-Port`, `KVM-450 16-Port`, `KVM-221` \| **TP-Link:** `TL-KVM202`, `TL-KVM402` \| **TRENDnet:** `TK-803R 8-Port`, `TK-1603R 16-Port`, `TK-207K` \| **UGREEN:** `CM206`, `CM194`, `CM293` |
| **رک** | `HPix`, `Kaveh`, `Nexans`, `Other` | **HPix:** `Rack 42U`, `Rack 27U`, `Rack 12U Wall`, `Rack 9U Wall` \| **Kaveh:** `Rack 42U`, `Rack 27U`, `Rack 12U` \| **Nexans:** `Rack 42U`, `Rack 24U`, `Rack 9U` |

#### ح) تبلت و لپ‌تاپ (`تبلت و لپ‌تاپ`)
- **برندها:** `Lenovo`, `HP`, `Asus`, `Dell`, `Samsung`, `Acer`, `Apple`, `Microsoft`, `Other`
- **مدل‌ها:**
  - `Lenovo`: `ThinkPad E14`, `ThinkPad E15`, `ThinkPad T14`, `IdeaPad 3`, `V15 G3`
  - `HP`: `ProBook 450 G8`, `ProBook 450 G9`, `EliteBook 840 G8`, `250 G8`
  - `Asus`: `ExpertBook B1`, `VivoBook 15`, `ZenBook 14`
  - `Dell`: `Latitude 3520`, `Latitude 5420`, `Vostro 3510`
  - `Samsung`: `Galaxy Tab A8`, `Galaxy Tab S9 FE`, `Galaxy Tab Active4 Pro`
  - `Acer`: `Aspire 5`, `TravelMate P2`, `Extensa 15`

#### ط) سایر (`سایر`)
- **برندها:** `HP`, `Samsung`, `LG`, `Sony`, `Hikvision`, `Dahua`, `Other`

### ۴.۷. گزینه‌های سریع تعمیرات، نقل‌وانتقال و انبارداری مصرفی
- **انواع تعمیر (`OPT_REPAIR_TYPE`):** `سخت‌افزاری` | `نرم‌افزاری` | `شبکه` | `سرویس دوره‌ای` | `تعویض قطعه / کارتریج`
- **اولویت تعمیر:** `عادی` | `فوری` | `حیاتی`
- **مراکز سرویس (`OPT_REPAIR_VENDOR`):** `واحد IT شعبه` | `واحد IT اداره کل استان` | `پیمانکار سخت‌افزار طرف قرارداد` | `شرکت خدمات ماشین‌های اداری` | `سایر`
- **علل نقل‌وانتقال (`OPT_TRANSFER_REASON`):** `تخصیص به همکار` | `جابجایی بین واحدها` | `عودت به انبار IT` | `جایگزینی تجهیز معیوب` | `ارسال جهت اسقاط`
- **شرح ایرادهای رایج (`commonFaultsForCategory`):**
  - *کامپیوتر / لپ‌تاپ:* `روشن نمی‌شود / خرابی پاور`، `کندی شدید سیستم و نیاز به نصب مجدد ویندوز`، `صفحه آبی و خطای رم/هارد`، `عدم نمایش تصویر و خرابی مادربورد/گرافیک`، `قطعی ارتباط شبکه و سامانه متمرکز`، `سرویس دوره‌ای، گردگیری و تعویض خمیر سیلیکون`
  - *چاپگر:* `گیر کردن مکرر کاغذ`، `کمرنگ چاپ کردن / نیاز به شارژ کارتریج`، `خط سیاه عمودی روی برگه و خرابی درام/فیوزر`، `عدم شناسایی در شبکه شعبه`، `کشیدن چند برگه همزمان و خرابی پیکاپ رولر`
  - *اسکنر:* `خرابی فیدر و نکشیدن سند`، `ایجاد خط رنگی روی تصویر اسکن‌شده`، `عدم اتصال به درایور و سامانه`، `تمیزکاری لنز و رولرهای فیدر`
  - *مانیتور:* `تصویر نمی‌دهد / چراغ پاور چشمک می‌زند`، `پرش تصویر یا خرابی کابل تصویر`، `خرابی آداپتور / برد تغذیه`
  - *تلفن VoIP:* `قطع شدن داخلی و عدم رجیستر روی سرور`، `خرابی سیم یا گوشی هندست`، `عدم دریافت برق PoE از پورت شبکه`
  - *UPS:* `عدم نگهداری شارژ و خرابی باتری‌ها`، `بوق ممتد خطا و هشدار بار اضافی`، `روشن نشدن در زمان قطع برق`
  - *سایر (از جمله تجهیزات شبکه):* `قطع ارتباط و عدم عملکرد صحیح`، `خرابی تغذیه / آداپتور`، `نیاز به بررسی و سرویس دوره‌ای`
- **اقدامات / راه‌حل‌های سریع (`commonSolutions`):**
  - `سرویس، گردگیری و تست کامل انجام شد`
  - `قطعه معیوب تعویض و تحویل واحد گردید`
  - `نصب مجدد سیستم‌عامل، درایورها و آنتی‌ویروس`
  - `شارژ کارتریج و سرویس فیوزر/پیکاپ انجام شد`
  - `تنظیم مجدد IP، DNS و پورت شبکه`
  - `تعویض باتری و کالیبراسیون انجام شد`
- **انبارداری قطعات مصرفی سریال‌محور:**
  - **دسته‌های پیش‌فرض (`OPT_CONSUMABLE_CAT`):** `ماوس` | `کیبورد` | `کارتریج`
  - **واحدهای شمارش (`OPT_CONSUMABLE_UNIT`):** `عدد` | `بسته` | `کارتریج`
  - **برندهای سریع ماوس و کیبورد:** `Logitech`, `Rapoo`, `TSCO`, `Farassoo`, `Green`, `A4Tech`, `Genius`, `HP`, `Lenovo`, `Microsoft`, `Master Tech`, `Other`
  - **نوع اتصال:** `باسیم` | `بی‌سیم`
  - **وضعیت قطعه:** `موجود در انبار` | `تحویل به همکار` | `خراب / اسقاط`
  - **انواع عملیات تایم‌لاین (`actionType`):** `تحویل به همکار` | `جابجایی بین همکاران` | `عودت به انبار`

---

## ۵. ساختار کامل پایگاه داده SQLite (`schemaVersion = 7` — دقیقاً مطابق Room اندروید)

```sql
CREATE TABLE branches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchCode TEXT NOT NULL,
    branchName TEXT NOT NULL,
    province TEXT NOT NULL DEFAULT 'یزد',
    city TEXT NOT NULL DEFAULT '',
    orgTitle TEXT NOT NULL DEFAULT 'سازمان تأمین اجتماعی',
    itOfficerName TEXT NOT NULL DEFAULT '',
    subnetPrefix TEXT NOT NULL DEFAULT '172.31.',
    createdAt INTEGER NOT NULL
);

CREATE TABLE locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    floor TEXT NOT NULL DEFAULT 'همکف',
    building TEXT NOT NULL DEFAULT 'ساختمان مرکزی',
    roomCode TEXT NOT NULL DEFAULT '',
    isStorage INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_locations_branch ON locations(branchId);

CREATE TABLE employees (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    fullName TEXT NOT NULL,
    personnelNumber TEXT NOT NULL DEFAULT '',
    nationalCode TEXT NOT NULL DEFAULT '',
    defaultLocation TEXT NOT NULL DEFAULT '',
    roleTitle TEXT NOT NULL DEFAULT '',
    extensionNumber TEXT NOT NULL DEFAULT '',
    phoneNumber TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_employees_branch ON employees(branchId);

CREATE TABLE assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    assetCode TEXT NOT NULL,
    category TEXT NOT NULL,
    brand TEXT NOT NULL,
    model TEXT NOT NULL DEFAULT '',
    serialNumber TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'موجود در انبار',
    currentEmployeeId INTEGER,
    currentEmployeeName TEXT NOT NULL DEFAULT '',
    currentLocationName TEXT NOT NULL DEFAULT '',
    computerType TEXT NOT NULL DEFAULT '',
    cpuType TEXT NOT NULL DEFAULT '',
    cpuSeries TEXT NOT NULL DEFAULT '',
    ramSize TEXT NOT NULL DEFAULT '',
    storageDetails TEXT NOT NULL DEFAULT '',
    motherboard TEXT NOT NULL DEFAULT '',
    caseName TEXT NOT NULL DEFAULT '',
    screenSize TEXT NOT NULL DEFAULT '',
    powerRating TEXT NOT NULL DEFAULT '',
    voipExtension TEXT NOT NULL DEFAULT '',
    isNetworkEnabled INTEGER NOT NULL DEFAULT 0,
    networkNode TEXT NOT NULL DEFAULT '',
    ipAddress TEXT NOT NULL DEFAULT '',
    macAddress TEXT NOT NULL DEFAULT '',
    assignedDate INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_assets_branch ON assets(branchId);

CREATE TABLE transfer_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    assetId INTEGER NOT NULL,
    assetCode TEXT NOT NULL,
    assetTitle TEXT NOT NULL,
    fromEmployeeName TEXT NOT NULL,
    toEmployeeName TEXT NOT NULL,
    fromLocation TEXT NOT NULL,
    toLocation TEXT NOT NULL,
    transferReason TEXT NOT NULL,
    documentNumber TEXT NOT NULL DEFAULT '',
    transferDate INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_transfer_logs_branch ON transfer_logs(branchId);

CREATE TABLE maintenance_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    ticketNumber TEXT NOT NULL,
    assetId INTEGER NOT NULL,
    assetCode TEXT NOT NULL,
    assetTitle TEXT NOT NULL,
    employeeName TEXT NOT NULL DEFAULT '',
    locationName TEXT NOT NULL DEFAULT '',
    issueDescription TEXT NOT NULL,
    repairType TEXT NOT NULL DEFAULT 'سخت‌افزاری',
    priority TEXT NOT NULL DEFAULT 'عادی',
    repairLocation TEXT NOT NULL DEFAULT 'درون‌سازمانی',
    vendorName TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'در انتظار تعمیر',
    costAmount INTEGER NOT NULL DEFAULT 0,
    reportedAt INTEGER NOT NULL,
    resolvedAt INTEGER,
    solutionNotes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_tickets_branch ON maintenance_tickets(branchId);

CREATE TABLE maintenance_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    assetId INTEGER NOT NULL,
    assetCode TEXT NOT NULL,
    ticketId INTEGER,
    ticketNumber TEXT NOT NULL DEFAULT '',
    actionTitle TEXT NOT NULL,
    statusSnapshot TEXT NOT NULL DEFAULT '',
    technicianName TEXT NOT NULL DEFAULT '',
    partsUsed TEXT NOT NULL DEFAULT '',
    costAmount INTEGER NOT NULL DEFAULT 0,
    loggedAt INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_maint_logs_branch ON maintenance_logs(branchId);

CREATE TABLE network_nodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    patchPanel TEXT NOT NULL,
    portNumber INTEGER NOT NULL,
    nodeCode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'idle',
    connectedAssetId INTEGER,
    connectedDeviceTitle TEXT NOT NULL DEFAULT '',
    connectedAssetCode TEXT NOT NULL DEFAULT '',
    locationOrUser TEXT NOT NULL DEFAULT '',
    ipAddress TEXT NOT NULL DEFAULT '',
    vlan TEXT NOT NULL DEFAULT '',
    switchPort TEXT NOT NULL DEFAULT '',
    rackLocation TEXT NOT NULL DEFAULT 'رک سوئیچ‌ها'
);
CREATE INDEX idx_nodes_branch ON network_nodes(branchId);

CREATE TABLE consumables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    compatibleModel TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL DEFAULT 1,
    minThreshold INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'عدد',
    updatedAt INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    serialNumber TEXT NOT NULL DEFAULT '',
    brand TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    connectionType TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'موجود در انبار',
    currentEmployeeId INTEGER,
    currentEmployeeName TEXT NOT NULL DEFAULT '',
    currentLocationName TEXT NOT NULL DEFAULT '',
    currentAssetCode TEXT NOT NULL DEFAULT '',
    currentAssetTitle TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_consumables_branch ON consumables(branchId);
CREATE INDEX idx_consumables_serial ON consumables(serialNumber);

CREATE TABLE consumable_issues (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    consumableId INTEGER NOT NULL DEFAULT 0,
    consumableName TEXT NOT NULL,
    category TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT 'عدد',
    quantity INTEGER NOT NULL DEFAULT 1,
    employeeId INTEGER,
    employeeName TEXT NOT NULL,
    locationName TEXT NOT NULL DEFAULT '',
    assetId INTEGER,
    assetCode TEXT NOT NULL DEFAULT '',
    assetTitle TEXT NOT NULL DEFAULT '',
    issuedAt INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    serialNumber TEXT NOT NULL DEFAULT '',
    actionType TEXT NOT NULL DEFAULT 'تحویل به همکار',
    fromEmployeeName TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_consumable_issues_branch ON consumable_issues(branchId);
CREATE INDEX idx_consumable_issues_serial ON consumable_issues(serialNumber);

CREATE TABLE config_options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    itemGroup TEXT NOT NULL DEFAULT 'GENERAL',
    optionValue TEXT NOT NULL,
    isDefault INTEGER NOT NULL DEFAULT 0,
    UNIQUE(category, itemGroup, optionValue)
);
```

---

## ۶. پروتکل همگام‌سازی دوطرفه با کابل USB (ADB Port Forwarding — `schemaVersion = 7`)

### ۶.۱. مراحل اتصال در برنامه ویندوزی
1. کاربر در گوشی اندروید وارد صفحه **بیشتر ← همگام‌سازی USB با ویندوز** شده و سرور محلی را روشن می‌کند (پورت `18475` و کد ۴ رقمی امنیتی نمایش داده می‌شود).
2. برنامه ویندوزی به‌صورت خودکار دستور زیر را اجرا می‌کند:
   ```powershell
   adb.exe forward tcp:18475 tcp:18475
   ```
3. کلاینت ویندوزی با ارسال هدر `X-Sync-Token: <PIN>` به `http://127.0.0.1:18475` متصل می‌شود.

### ۶.۲. نقاط پایانی API
- **`GET /api/v1/status`**: دریافت وضعیت گوشی، نسخه اسکیما (`7`)، نام دستگاه، تعداد شعب و تعداد اموال.
- **`GET /api/v1/export`**: دریافت کل بسته JSON شامل `schemaVersion = 7`، `exportedAt`، `platform`، `deviceName`، `branches[]` (هر شعبه شامل `branch`, `locations`, `employees`, `assets`, `transfers`, `tickets`, `maintenanceLogs`, `nodes`, `consumables`, `consumableIssues`) و `configOptions[]`.
- **`POST /api/v1/sync?policy=<POLICY>`**: ارسال بسته کامل ویندوز به گوشی، اجرای ادغام هوشمند در گوشی و دریافت بسته ادغام‌شده نهایی + آمار (`SyncMergeStats`) برای به‌روزرسانی پایگاه داده ویندوز.
  - مقادیر `policy`: `MERGE_LATEST` (ادغام هوشمند — پیش‌فرض) | `WINDOWS_WINS` (اولویت با ویندوز) | `ANDROID_WINS` (اولویت با اندروید).

### ۶.۳. کلیدهای یکتای ضدتکرار در ادغام هوشمند (`Smart Merge`)
- **شعبه:** `branchCode` (در صورت خالی بودن `branchName`).
- **واحد:** `name` درون شعبه.
- **همکار:** `personnelNumber` (یا `fullName` در صورت نبود کد پرسنلی).
- **تجهیز (اموال):** `assetCode` (در تداخل تاریخ `assignedDate` جدیدتر برنده است یا مطابق `policy`).
- **پورت شبکه:** `nodeCode` درون شعبه.
- **قطعه مصرفی (`consumables`):** در صورت وجود سریال بر اساس `SN:<serialNumber>`، در غیر این صورت `name + category`.
- **سابقه تحویل مصرفی (`consumable_issues`):** کلید ترکیبی `serialNumber + consumableName + employeeName + issuedAt + actionType + quantity`.
- **تعاریف پایه (`config_options`):** `INSERT OR IGNORE` روی `(category, itemGroup, optionValue)`.

---

## ۷. استاندارد خروجی‌های رسمی اکسل (`.xlsx` آماده چاپ A4)

کلیه گزارش‌های ویندوز (با ClosedXML) باید دقیقاً هم‌قالب با خروجی اندروید باشند:
- راست‌به‌چپ کامل (`Worksheet.RightToLeft = true`)
- فونت فارسی **`B Nazanin`** (بدنه) و **`Tahoma`** (سرتیترها و فیلدهای فنی)
- تنظیم صفحه چاپ: کاغذ **A4** (`XLPaperSize.A4Paper`)، جهت افقی (`XLPageOrientation.Landscape`)، `FitToPages(1, 0)`، حاشیه‌های استاندارد و تکرار خودکار سرتیتر جدول در تمام صفحات (`SetRowsToRepeatAtTop`).
- ردیف عنوان رسمی بالای هر گزارش شامل نام سازمان، نام شعبه، کد شعبه، مسئول IT و تاریخ شمسی چاپ.
- در صورت‌جلسه اموال پرسنل و گزارش سوابق مصرفی، کادر امضای **تحویل‌گیرنده**، **مسئول فناوری اطلاعات شعبه** و **تأیید ریاست / معاونت شعبه** در انتهای جدول درج شود.
