# مشخصات فنی و معماری نسخه ویندوز سامانه «تأمین نت» (TaminNet Desktop)
**نسخه سند و برنامه:** `1.1` (هماهنگ با نسخه اندروید `1.1` — `versionCode = 11` و اسکیما پایگاه داده `schemaVersion = 7`)  
**واحد هدف:** مسئولین فناوری اطلاعات (IT) شعب سازمان تأمین اجتماعی (استان پیش‌فرض: **یزد**)  
**محیط اجرا:** آفلاین کامل (Offline-First) روی سیستم‌های ویندوز 10 / 11 (64-bit)  
**روش همگام‌سازی با اندروید:** دوطرفه از طریق **کابل USB (ADB Port Forwarding — بدون نیاز به اینترنت یا شبکه مشترک)**

---

## ۱. تغییرات کلیدی نسخه `1.1` (هماهنگ با اندروید `1.1`)

1. **استان پیش‌فرض یزد بدون انتخاب‌گر استان:** فیلد استان به‌صورت پیش‌فرض روی `یزد` تنظیم می‌شود و در فرم تعریف شعبه و هدرها انتخاب‌گر استان نمایش داده نمی‌شود.
2. **هدر یکپارچه و خوانا:** در داشبورد و منوی «بیشتر»، دکمه «تغییر شعبه» در گوشه بالای هدر قرار گرفته و خط مشخصات (`کد شعبه | مسئول IT`) بدون تکرار نام شهر و بدون استان نمایش داده می‌شود.
3. **بازطراحی کامل «انبارداری قطعات مصرفی» (سریال‌محور):**
   - نام بخش به **«انبارداری قطعات مصرفی»** تغییر کرده و در جایگاه اول منوی «بیشتر» قرار گرفته است.
   - دسته‌های پیش‌فرض صرفاً **`ماوس`، `کیبورد`، `کارتریج`** هستند (کاربر در تعاریف پایه می‌تواند دسته‌های جدید اضافه کند).
   - ثبت سریال برای تمام اقلام مصرفی جهت رهگیری الزامی است:
     - **ماوس و کیبورد:** برند، شماره سریال، نوع اتصال (`باسیم` | `بی‌سیم`).
     - **کارتریج:** مدل کارتریج، شماره سریال، و **انتخاب چندگانه (Multi-Select)** چاپگرهای سازگار از میان مدل‌های چاپگر تعریف‌شده در سیستم.
     - **سایر دسته‌های سفارشی:** نام کالا + شماره سریال.
   - **انتخاب همکار تحویل‌گیرنده صرفاً از لیست پرسنل تعریف‌شده شعبه** (ورود دستی نام همکار حذف شده تا فیلتر و جستجو یکپارچه باشد).
   - **تایم‌لاین گرافیکی بازشونده درون‌صفحه‌ای برای هر سریال:** در تب «سوابق تحویل و تایم‌لاین» با جستجو بر اساس نام همکار، نوع کالا، شماره سریال یا کد اموال (و اسکنر بارکد در اندروید / بارکدخوان USB در ویندوز)، گردش کامل هر سریال بین انبار و همکاران (`انبار فناوری اطلاعات ← همکار ۱ ← همکار ۲ ← انبار`) به همراه تاریخ شمسی، واحد و چاپگر مرتبط نمایش داده می‌شود.
   - قابلیت **جابجایی به همکار دیگر** و **عودت به انبار فناوری اطلاعات** برای هر سریال.
4. **واحدهای استاندارد و سمت‌های سازمانی اصلاح‌شده:**
   - در ۱۶ واحد پیش‌فرض شعبه: `امور فنی مستمری‌ها` به **`مستمری‌ها`** و `اجرائیات و مطالبات` به **`اجرائیات`** تغییر یافته است.
   - سمت‌های سازمانی پیش‌فرض (۱۸ سمت دقیق):
     - `رئیس شعبه`، `معاون شعبه`
     - `مسئول فناوری اطلاعات`، `کارشناس فناوری اطلاعات`
     - `مسئول اداری`، `کارشناس اداری`
     - `مسئول مالی`، `کارشناس مالی`
     - `مسئول اجرائیات`، `کارشناس اجرائیات`
     - `مسئول وصول حق بیمه`، `کارشناس وصول حق بیمه`
     - `مسئول نام‌نویسی`، `کارشناس نام‌نویسی`
     - `مسئول بازرسی`، `کارشناس بازرسی`
     - `مسئول مطالبات`، `مسئول تعهدات بیمه‌ای`
   - مدیریت سمت‌ها فقط در بخش «واحدها و سمت‌ها» قرار دارد و از «مدیریت تعاریف پایه» حذف شده است.
5. **تعاریف پایه تجهیزات به‌روزشده و بدون تکرار:**
   - شاخص یکتایی (`UNIQUE (category, itemGroup, optionValue)`) در جدول `config_options` جهت حذف کامل موارد تکراری در رک‌ها، برندها، مدل‌ها، واحدهای شمارش و دسته‌های مصرفی.
   - دسته `پوز / نوبت‌دهی` از دسته‌بندی اموال حذف شده است.
   - **برندها و مدل‌های چاپگر:** سه برند اول به‌ترتیب **`HP`، `G&B`، `Gplus`**:
     - **HP:** `LaserJet P2014`, `LaserJet P2015dn`, `LaserJet P2035`, `LaserJet P2055dn`, `LaserJet Pro 400 M401dn`, `LaserJet Pro M501dn`, `LaserJet M402dn`, `LaserJet M404dn`, `LaserJet M607`, `LaserJet 1320`, `LaserJet M428fdn`
     - **G&B:** `1402DN`
     - **Gplus:** `GP-G123DN`, `GP-L2540`
   - **مانیتور:** چهار برند اول **`Samsung`، `LG`، `MSI`، `Master Tech`** و سایزهای استاندارد صرفاً **`19 اینچ`، `20 اینچ`، `22 اینچ`، `24 اینچ`** (سایز `27 اینچ` حذف شد).
   - **رک‌های شبکه پیش‌فرض:** `رک سوئیچ‌ها`، `رک شعبه اصلی`، `رک شعبه ادغامی`.
6. **تنظیمات و حریم متن‌ها:** حذف توضیحات داخل پرانتز از کنار عناوین و فیلدها، تفکیک کامل «مدیریت شعب» از «تنظیمات اپلیکیشن»، ۵ تم رنگی + حالت شب + ۴ اندازه فونت، خروجی‌های رسمی **XLSX راست‌به‌چپ آماده چاپ A4** با فونت‌های `B Nazanin` / `Tahoma`.

---

## ۲. پشته فناوری پیشنهادی برای نسخه ویندوز

| لایه | فناوری پیشنهادی | دلیل انتخاب |
|---|---|---|
| فریم‌ورک دسکتاپ | **.NET 8 (WPF یا WinUI 3)** با C# | عملکرد سریع، پشتیبانی کامل RTL (`FlowDirection.RightToLeft`)، خروجی تک‌فایل `.exe` |
| پایگاه داده محلی | **SQLite** با **EF Core 8** یا **Dapper** | هم‌ساختار با Room اندروید، ذخیره در `%LocalAppData%\TaminNet\taminnet.db` |
| تقویم شمسی | `System.Globalization.PersianCalendar` | تبدیل دقیق و استاندارد تاریخ‌های شمسی (`YYYY/MM/DD`) |
| خروجی اکسل واقعی | **ClosedXML** (استاندارد OOXML `.xlsx`) | خروجی واقعی `.xlsx` با `RightToLeft = true`، چاپ A4 و فونت فارسی |
| همگام‌سازی USB | **ADB (`adb.exe`)** + `HttpClient` | اتصال مستقیم به سرور داخلی اندروید روی پورت `18475` از طریق کابل USB |
| بارکدخوان سخت‌افزاری | ورودی کیبورد HID (اسکنر لیزری USB) | اسکن سریع سریال کارتریج، ماوس، کیبورد و تجهیزات بدون تایپ دستی |

---

## ۳. ساختار پایگاه داده (Schema `v7` — دقیقاً مطابق اندروید)

### ۳.۱. جدول شعب (`branches`)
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
```

### ۳.۲. جدول واحدها و اتاق‌ها (`locations`)
۱۶ واحد استاندارد پیش‌فرض (طبقه همکف):
`مدیریت / ریاست شعبه`، `معاونت شعبه`، `فناوری اطلاعات`، `انبار فناوری اطلاعات` (انبار)، `اتاق سرور / رک`، `اداری و دبیرخانه`، `مالی و حسابداری`، `وصول حق بیمه`، `نام‌نویسی و حساب‌های انفرادی`، `مستمری‌ها`، `اجرائیات`، `بازرسی و کارفرمایان`، `امور فنی بیمه‌شدگان`، `تعهدات کوتاه‌مدت`، `ارشد / کارشناسی`، `اتاق برق`.

```sql
CREATE TABLE locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    floor TEXT NOT NULL DEFAULT 'همکف',
    building TEXT NOT NULL DEFAULT 'ساختمان مرکزی',
    roomCode TEXT NOT NULL DEFAULT '',
    isStorage INTEGER NOT NULL DEFAULT 0
);
```

### ۳.۳. جدول پرسنل (`employees`)
```sql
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
```

### ۳.۴. جدول اموال و تجهیزات (`assets`)
دسته‌های مجاز: `کامپیوتر`، `مانیتور`، `چاپگر`، `اسکنر`، `تلفن VoIP`، `UPS`، `تجهیزات شبکه`، `تبلت و لپ‌تاپ`، `سایر`.
- برای `کامپیوتر` با زیرنوع `کیس`: برند و مدل مخفی و به‌جای آن `caseName`، `motherboard`، `cpuType`، `cpuSeries`، `ramSize`، `storageDetails` ثبت می‌شوند.

```sql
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
```

### ۳.۵. جدول پورت‌ها و نقشه شبکه (`network_nodes`)
به‌صورت پیش‌فرض هنگام ایجاد شعبه، پچ‌پنل‌های **`A` تا `F`** هرکدام با **۲۴ پورت** (جمعاً **۱۴۴ پورت**: `A01` تا `F24`) ایجاد می‌شوند.

```sql
CREATE TABLE network_nodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    patchPanel TEXT NOT NULL,
    portNumber INTEGER NOT NULL,
    nodeCode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'idle', -- active | idle | faulty
    connectedAssetId INTEGER,
    connectedDeviceTitle TEXT NOT NULL DEFAULT '',
    connectedAssetCode TEXT NOT NULL DEFAULT '',
    locationOrUser TEXT NOT NULL DEFAULT '',
    ipAddress TEXT NOT NULL DEFAULT '',
    rackLocation TEXT NOT NULL DEFAULT 'رک سوئیچ‌ها'
);
```

### ۳.۶. جداول سوابق نقل‌وانتقال و تعمیرات (`transfer_logs`, `maintenance_tickets`, `maintenance_logs`)
عیناً مطابق نسخه قبل با کلید خارجی `branchId` و پشتیبانی کامل از تایم‌لاین تعمیرات و نقل‌وانتقال اموال.

### ۳.۷. جدول انبارداری قطعات مصرفی سریال‌دار (`consumables` — جدید در Schema `v7`)
```sql
CREATE TABLE consumables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    branchId INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,                  -- پیش‌فرض: ماوس | کیبورد | کارتریج
    compatibleModel TEXT NOT NULL DEFAULT '', -- برای کارتریج: مدل‌های چاپگر سازگار با جداکننده " | "
    quantity INTEGER NOT NULL DEFAULT 1,
    minThreshold INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'عدد',
    lastRestockedAt INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    -- فیلدهای رهگیری سریال (v7)
    serialNumber TEXT NOT NULL DEFAULT '',
    brand TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    connectionType TEXT NOT NULL DEFAULT '', -- باسیم | بی‌سیم (برای ماوس و کیبورد)
    status TEXT NOT NULL DEFAULT 'موجود در انبار', -- موجود در انبار | تحویل به همکار | خراب / اسقاط
    currentEmployeeId INTEGER,
    currentEmployeeName TEXT NOT NULL DEFAULT '',
    currentLocationName TEXT NOT NULL DEFAULT '',
    currentAssetCode TEXT NOT NULL DEFAULT '',
    currentAssetTitle TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_consumables_branch ON consumables(branchId);
CREATE INDEX idx_consumables_serial ON consumables(serialNumber);
```

### ۳.۸. جدول سوابق تحویل و تایم‌لاین گردش سریال (`consumable_issues` — جدید در Schema `v7`)
```sql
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
    -- فیلدهای تایم‌لاین گردش سریال (v7)
    serialNumber TEXT NOT NULL DEFAULT '',
    actionType TEXT NOT NULL DEFAULT 'تحویل اولیه', -- تحویل اولیه | جابجایی همکار | عودت به انبار
    fromEmployeeName TEXT NOT NULL DEFAULT ''       -- مبدأ: انبار فناوری اطلاعات یا نام همکار قبلی
);
CREATE INDEX idx_consumable_issues_branch ON consumable_issues(branchId);
CREATE INDEX idx_consumable_issues_serial ON consumable_issues(serialNumber);
```

### ۳.۹. جدول تعاریف پایه یکتا (`config_options`)
```sql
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

## ۴. پروتکل همگام‌سازی دوطرفه از طریق کابل USB (ADB Port Forwarding)

اندروید در صفحه **بیشتر ← همگام‌سازی USB با ویندوز** یک سرور محلی HTTP روی `127.0.0.1:18475` همراه با کد امنیتی ۴ رقمی (`X-Sync-Token`) فعال می‌کند.

### ۴.۱. دستور اتصال USB در ویندوز
```powershell
adb.exe forward tcp:18475 tcp:18475
```

### ۴.۲. نقاط پایانی API (`schemaVersion = 7`)
1. `GET http://127.0.0.1:18475/api/v1/status` (بررسی اتصال، تعداد شعب، تعداد کل اموال و نام دستگاه)
2. `GET http://127.0.0.1:18475/api/v1/export` با هدر `X-Sync-Token: <PIN>` — دریافت بسته کامل JSON شامل `schemaVersion = 7`، تمام شعب، `consumables` (با ۱۰ فیلد سریال‌محور جدید)، `consumableIssues` (با `serialNumber`, `actionType`, `fromEmployeeName`) و `configOptions`.
3. `POST http://127.0.0.1:18475/api/v1/sync?policy=MERGE_LATEST|WINDOWS_WINS|ANDROID_WINS` با هدر `X-Sync-Token: <PIN>` و بدنه JSON یکسان — اجرای ادغام هوشمند دوطرفه و بازگرداندن بسته ادغام‌شده نهایی + آمار دقیق رکوردهای اضافه‌شده و به‌روزرسانی‌شده.

### ۴.۳. قوانین ادغام هوشمند بدون تکرار در نسخه `v7`
- **شعب:** تطبیق بر اساس `branchCode` (یا `branchName`).
- **پرسنل:** تطبیق بر اساس `personnelNumber` یا `fullName`.
- **اموال:** تطبیق بر اساس `assetCode`.
- **قطعات مصرفی (`consumables`):** اگر `serialNumber` غیرخالی باشد تطبیق بر اساس `SN:<serialNumber>` (حساس به سریال)، در غیر این صورت بر اساس `name + category`.
- **سوابق تحویل مصرفی (`consumable_issues`):** جلوگیری از تکرار با کلید ترکیبی `serialNumber + consumableName + employeeName + issuedAt + actionType + quantity`.
- **تعاریف پایه (`config_options`):** درج با `INSERT OR IGNORE` بر اساس ایندکس یکتای `(category, itemGroup, optionValue)`.

---

## ۵. استاندارد خروجی‌های اکسل (XLSX آماده چاپ)

کلیه گزارش‌ها (اموال، صورت‌جلسه تحویل پرسنل با محل امضا، تعمیرات، نقشه شبکه، انبار قطعات مصرفی سریال‌دار، سوابق و تایم‌لاین تحویل مصرفی) باید دارای مشخصات زیر باشند:
- فرمت استاندارد **`.xlsx`** (OpenXML) با `RightToLeft = true`
- فونت فارسی **`B Nazanin`** برای محتوا و **`Tahoma`** برای تیترها و اعداد لاتین
- چاپ **A4** (`PaperSize = 9`)، جهت افقی (`Landscape`)، تنظیم `FitToWidth = 1` و `FitToHeight = 0`
- تکرار خودکار ردیف سرتیتر جدول در تمام صفحات چاپ (`_xlnm.Print_Titles`)
- ستون‌های گزارش انبار مصرفی: `ردیف | شماره سریال | نوع کالا | نام کالا | برند / مدل | نوع اتصال | چاپگرهای سازگار | وضعیت فعلی | تحویل‌گیرنده فعلی | واحد | توضیحات`
- ستون‌های گزارش سوابق تحویل: `ردیف | تاریخ تحویل | نوع عملیات | شماره سریال | نوع کالا | نام کالا | مبدأ / تحویل‌دهنده | تحویل‌گیرنده | واحد | کد اموال دستگاه | دستگاه مرتبط | توضیحات`
