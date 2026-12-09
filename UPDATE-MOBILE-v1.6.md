# راهنمای جامع و یکپارچه هم‌ترازی نسخه اندروید «تأمین نت» با دسکتاپ v1.6

> **نسخه هدف (ثابت بدون تغییر):** `versionCode = 16` · `versionName = "1.6"` · `schemaVersion = 9` (پروتکل همگام‌سازی USB و JSON کاملاً سازگار با نسخه ۱.۶ دسکتاپ)
>
> **مبنای مقایسه:** مخزن فعلی گیت‌هاب [`bijanmoloudi/Tamin-Net`](https://github.com/bijanmoloudi/Tamin-Net) (پایگاه‌داده Room نسخه ۱۱، `versionCode = 16`, `versionName = "1.6"`).
>
> **نکته مهم:** این سند **تنها فایل راهنمای کامل و به‌روز** است و تمامی تغییرات نسخه ۱.۶ تا آخرین اصلاحات دسکتاپ را یک‌جا و به صورت آماده اجرا پوشش می‌دهد. (تور تعاملی راهنمای صفحه `DesktopTour` صرفاً مخصوص دسکتاپ است و در اندروید پیاده‌سازی **نمی‌شود**.)

---

## ۱. نسخه برنامه و پایگاه‌داده Room (مهاجرت غیرمخرب `11 → 12`)

### ۱.۱. حفظ نسخه ۱.۶ در `app/build.gradle.kts`
مقادیر زیر باید دقیقاً روی `1.6` باقی بمانند:
```kotlin
versionCode = 16
versionName = "1.6"
```

### ۱.۲. افزودن فیلدهای جدید به Entityها

#### فایل `app/src/main/java/com/example/data/local/entities/Assets.kt`
دو فیلد `ipMode` و `hostName` را اضافه کنید (نام ستون `caseName` جهت سازگاری همگام‌سازی ثابت می‌ماند اما برچسب آن در رابط کاربری به **«برند کیس»** تغییر می‌یابد):
```kotlin
val ipMode: String = "STATIC",         // "STATIC" یا "DHCP"
val hostName: String = "",             // نام سیستم در شبکه / دامنه (مثلاً WS-2980285873)
```

#### فایل `app/src/main/java/com/example/data/local/entities/AppEntities.kt`
در `LocationEntity` فیلد `locationType` را اضافه کنید:
```kotlin
val locationType: String = "personnel" // "personnel" (واحد پرسنلی) | "technical" (اتاق فنی) | "storage" (انبار)
```

#### فایل `app/src/main/java/com/example/data/local/entities/NetworkNodes.kt`
برای پشتیبانی کامل از **VoIP Pass-Through** (اتصال هم‌زمان تلفن VoIP + کامپیوتر به یک پورت دیوار/پچ‌پنل):
```kotlin
val secondaryConnectedAssetId: Long? = null,
val secondaryConnectedDeviceTitle: String = "",
val secondaryAssetIpAddress: String = ""
```

### ۱.۳. مهاجرت غیرمخرب `MIGRATION_11_12` در `AppDatabase.kt`
در `AppDatabase.kt` نسخه Room را از `11` به `12` تغییر دهید (`version = 12`) و مهاجرت زیر را به `.addMigrations(...)` اضافه کنید:

```kotlin
val MIGRATION_11_12 = object : Migration(11, 12) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // 1) Assets: ipMode + hostName
        db.execSQL("ALTER TABLE assets ADD COLUMN ipMode TEXT NOT NULL DEFAULT 'STATIC'")
        db.execSQL("ALTER TABLE assets ADD COLUMN hostName TEXT NOT NULL DEFAULT ''")
        db.execSQL("""
            UPDATE assets SET ipMode = 'DHCP'
            WHERE (category IN ('تلفن VoIP', 'تلفن') AND (computerType = '' OR computerType = 'VoIP'))
              AND TRIM(COALESCE(ipAddress, '')) = ''
        """.trimIndent())

        // 2) Locations: locationType
        db.execSQL("ALTER TABLE locations ADD COLUMN locationType TEXT NOT NULL DEFAULT 'personnel'")
        db.execSQL("UPDATE locations SET locationType = 'storage' WHERE isStorage = 1")
        db.execSQL("""
            UPDATE locations SET locationType = 'technical'
            WHERE isStorage = 0 AND (name LIKE '%اتاق سرور%' OR name LIKE '%اتاق برق%' OR name LIKE '%اتاق فنی%' OR name LIKE '%اتاق رک%')
        """.trimIndent())

        // 3) NetworkNodes: VoIP Pass-Through secondary slot
        db.execSQL("ALTER TABLE network_nodes ADD COLUMN secondaryConnectedAssetId INTEGER DEFAULT NULL")
        db.execSQL("ALTER TABLE network_nodes ADD COLUMN secondaryConnectedDeviceTitle TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE network_nodes ADD COLUMN secondaryAssetIpAddress TEXT NOT NULL DEFAULT ''")

        // 4) Migrate legacy categories & subtypes to v1.6 11-category standard
        db.execSQL("UPDATE assets SET category = 'تلفن', computerType = 'VoIP' WHERE category = 'تلفن VoIP'")
        db.execSQL("UPDATE assets SET category = 'تلفن', computerType = 'آنالوگ باسیم' WHERE category IN ('تلفن آنالوگ', 'تلفن آنالوگ (رومیزی)')")
        db.execSQL("UPDATE assets SET category = 'کامپیوتر', computerType = 'لپ‌تاپ' WHERE category = 'تبلت و لپ‌تاپ' AND computerType LIKE '%لپ%'")
        db.execSQL("UPDATE assets SET category = 'موبایل و تبلت' WHERE category = 'تبلت و لپ‌تاپ'")
        db.execSQL("UPDATE assets SET category = 'ذخیره‌ساز' WHERE category = 'ذخیره‌سازی و درایو اکسترنال'")
        db.execSQL("UPDATE assets SET category = 'ذخیره‌ساز', computerType = 'NAS' WHERE category = 'تجهیزات شبکه' AND (computerType LIKE '%NAS%' OR computerType LIKE '%ذخیره‌ساز%')")
        db.execSQL("UPDATE assets SET category = 'نظارتی' WHERE category = 'صوتی، تصویری و نظارتی'")
        db.execSQL("UPDATE assets SET category = 'یو‌پی‌اس' WHERE category IN ('UPS', 'یوپی‌اس')")
        // 'سرور' belongs exclusively under 'کامپیوتر' (removed from 'تجهیزات شبکه')
        db.execSQL("UPDATE assets SET category = 'کامپیوتر' WHERE category = 'تجهیزات شبکه' AND computerType = 'سرور'")
        db.execSQL("UPDATE assets SET computerType = 'VoIP Gateway' WHERE category = 'تجهیزات شبکه' AND computerType LIKE '%Gateway%'")
        db.execSQL("UPDATE assets SET computerType = 'KVM Switch' WHERE category = 'تجهیزات شبکه' AND computerType LIKE '%KVM%'")

        // 5) Merge SERVER_* hardware presets into unified hardware groups
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'CPU_TYPE' WHERE category = 'HARDWARE' AND itemGroup = 'SERVER_CPU_TYPE'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'CPU_SERIES' WHERE category = 'HARDWARE' AND itemGroup = 'SERVER_CPU_SERIES'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'RAM_SIZE' WHERE category = 'HARDWARE' AND itemGroup = 'SERVER_RAM_SIZE'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'STORAGE' WHERE category = 'HARDWARE' AND itemGroup = 'SERVER_STORAGE'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'MOTHERBOARD' WHERE category = 'HARDWARE' AND itemGroup = 'SERVER_MOTHERBOARD'")
        db.execSQL("DELETE FROM config_options WHERE category = 'HARDWARE' AND itemGroup IN ('SERVER_CPU_TYPE', 'SERVER_CPU_SERIES', 'SERVER_RAM_SIZE', 'SERVER_STORAGE', 'SERVER_MOTHERBOARD')")

        // 6) Clean up deprecated network-server brand/subtype options & migrate brand groups
        db.execSQL("DELETE FROM config_options WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'تجهیزات شبکه' AND optionValue = 'سرور'")
        db.execSQL("DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه | سرور'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'تلفن | VoIP' WHERE category = 'BRAND' AND itemGroup = 'تلفن VoIP'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'یو‌پی‌اس' WHERE category = 'BRAND' AND itemGroup = 'UPS'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'تجهیزات شبکه | VoIP Gateway' WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه | ویپ Gateway'")
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'تجهیزات شبکه | KVM Switch' WHERE category = 'BRAND' AND itemGroup = 'تجهیزات شبکه | KVM سوییچ'")
        db.execSQL("DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup IN ('تلفن VoIP', 'UPS', 'تبلت و لپ‌تاپ', 'سایر', 'تجهیزات شبکه | ویپ Gateway', 'تجهیزات شبکه | KVM سوییچ')")

        // 7) Job roles: unify 'اداری و پشتیبانی' -> 'اداری و دبیرخانه' & ensure pension roles
        db.execSQL("UPDATE OR IGNORE config_options SET itemGroup = 'اداری و دبیرخانه' WHERE category = 'JOB_ROLE' AND itemGroup IN ('اداری و پشتیبانی', 'اداری')")
        db.execSQL("DELETE FROM config_options WHERE category = 'JOB_ROLE' AND itemGroup IN ('اداری و پشتیبانی', 'اداری')")
        db.execSQL("INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('JOB_ROLE', 'مستمری ها', 'مسئول واحد مستمری')")
        db.execSQL("INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('JOB_ROLE', 'مستمری ها', 'کارشناس مستمری')")
    }
}
```
> **هشدار حیاتی:** اگر در `normalizeLegacyRecords` کوئری `UPDATE assets SET category = 'UPS' WHERE category = 'یو‌پی‌اس'` وجود دارد، آن را حتماً حذف یا برعکس (`'UPS' -> 'یو‌پی‌اس'`) کنید تا با دسته‌بندی جدید تداخل نکند.

---

## ۲. دسته‌بندی ۱۱گانه استاندارد، زیرگروه‌ها و پیش‌فرض‌ها (`BranchPresets.kt`)

### ۲.۱. ترتیب دقیق ۱۱ دسته استاندارد
```kotlin
val assetCategories = listOf(
    "کامپیوتر",
    "مانیتور",
    "چاپگر",
    "اسکنر",
    "فکس",
    "تلفن",
    "موبایل و تبلت",
    "ذخیره‌ساز",
    "نظارتی",
    "تجهیزات شبکه",
    "یو‌پی‌اس"
)
```

### ۲.۲. زیرگروه‌های استاندارد (یک‌دست — بدون ترکیب فارسی+انگلیسی و بدون «سرور» زیر تجهیزات شبکه)
```kotlin
fun subTypesForCategory(category: String): List<String> = when (normalizeCategoryKey(category)) {
    "کامپیوتر" -> listOf("کیس", "مینی‌کیس", "آل‌این‌وان", "تین‌کلاینت", "لپ‌تاپ", "سرور")
    "چاپگر" -> listOf("لیزری تک‌کاره", "چندکاره", "سوزنی", "لیبل و فیش‌پرینتر")
    "اسکنر" -> listOf("فیدردار پرسرعت", "تخت", "پاسپورت و کارت", "اسکنر اثر انگشت")
    "تلفن" -> listOf("VoIP", "آنالوگ باسیم", "آنالوگ بی‌سیم")
    "موبایل و تبلت" -> listOf("تبلت", "گوشی موبایل")
    "ذخیره‌ساز" -> listOf("هارد اکسترنال", "فلش مموری", "دی‌وی‌دی رایتر اکسترنال", "NAS")
    "نظارتی" -> listOf("دوربین مداربسته", "NVR", "تلویزیون", "وب‌کم", "میکروفن بی‌سیم")
    "تجهیزات شبکه" -> listOf("سوئیچ", "روتر", "مودم", "VoIP Gateway", "KVM Switch", "رک")
    "یو‌پی‌اس" -> listOf("آنلاین", "لاین‌اینترکتیو", "آفلاین", "کابینت باتری")
    else -> emptyList()
}

fun normalizeCategoryKey(category: String?): String = when (category?.trim()) {
    "تلفن VoIP", "تلفن آنالوگ", "تلفن آنالوگ (رومیزی)" -> "تلفن"
    "تبلت و لپ‌تاپ" -> "موبایل و تبلت"
    "ذخیره‌سازی و درایو اکسترنال" -> "ذخیره‌ساز"
    "صوتی، تصویری و نظارتی" -> "نظارتی"
    "UPS", "یوپی‌اس" -> "یو‌پی‌اس"
    else -> category?.trim().orEmpty()
}

fun isVoipPhone(category: String?, subType: String? = ""): Boolean {
    val cat = category?.trim().orEmpty()
    val sub = subType?.trim().orEmpty()
    if (cat == "تلفن VoIP") return true
    return cat == "تلفن" && (sub.equals("VoIP", ignoreCase = true) || sub.isEmpty())
}

fun defaultIpModeForAsset(category: String?, subType: String? = ""): String =
    if (isVoipPhone(category, subType)) "DHCP" else "STATIC"

fun isNetworkDefaultCategory(category: String?, subType: String? = ""): Boolean {
    val norm = normalizeCategoryKey(category)
    val sub = subType?.trim().orEmpty()
    if (norm in setOf("کامپیوتر", "تجهیزات شبکه")) return true
    if (isVoipPhone(category, sub)) return true
    if (norm == "ذخیره‌ساز" && sub.equals("NAS", ignoreCase = true)) return true
    if (norm == "نظارتی" && sub in setOf("دوربین مداربسته", "NVR")) return true
    return false
}
```
> **توجه:** زیرگروه **`سرور`** فقط در دسته **`کامپیوتر`** وجود دارد و از **`تجهیزات شبکه`** حذف شده است. در `supportsDualIp` و `AssetEditDialog.kt` بررسی سرور روی `(category == "کامپیوتر" && subType == "سرور")` انجام شود.

### ۲.۳. یکپارچه‌سازی سخت‌افزار و حذف کلیدهای `HW_SERVER_*`
در `BranchPresets.kt` مقادیر سخت‌افزاری سرور (مانند `Intel Xeon`, `Xeon E5`, `32 GB ECC`, `64 GB ECC`, `1TB SAS` و ...) را داخل ۵ لیست واحد `HW_CPU_TYPE`, `HW_CPU_SERIES`, `HW_RAM_SIZE`, `HW_STORAGE`, `HW_MOTHERBOARD` ادغام کنید و ۵ ثابت `HW_SERVER_*` را حذف نمایید.
همچنین دو کلید جدید سخت‌افزاری زیر را اضافه کنید:
```kotlin
const val HW_TV_SIZE = "TV_SIZE"                     // 32", 43", 50", 55", 65"
const val HW_EXTERNAL_CAPACITY = "EXTERNAL_CAPACITY" // 16GB, 32GB, 64GB, 128GB, 500GB, 1TB, 2TB, 4TB
```

### ۲.۴. برندها و مدل‌های تکمیلی (v1.6)
برای زیرگروه‌های جدید برند و مدل پیش‌فرض در `BranchPresets.kt` اضافه کنید:
- **`تلفن | VoIP`**: `Yealink`, `Fanvil`
- **`تلفن | آنالوگ باسیم`**: `Panasonic`, `Gigaset`, `Alcatel`, `Siemens`
- **`تلفن | آنالوگ بی‌سیم`**: `Panasonic`, `Gigaset`, `VTech`, `Alcatel`
- **`ذخیره‌ساز | هارد اکسترنال`**: `Western Digital`, `Seagate`, `ADATA`, `Toshiba`, `Silicon Power`, `Samsung`
- **`ذخیره‌ساز | فلش مموری`**: `SanDisk`, `Kingston`, `Silicon Power`, `ADATA`, `Lexar`, `Transcend`, `HP`
- **`ذخیره‌ساز | دی‌وی‌دی رایتر اکسترنال`**: `ASUS`, `LG`, `Lite-On`, `Transcend`, `HP`
- **`ذخیره‌ساز | NAS`**: `QNAP`, `Synology`, `Western Digital`, `Asustor`
- **`نظارتی | دوربین مداربسته` و `NVR`**: `Hikvision`, `Dahua`, `Uniview`, `Tiandy`, `Axis`
- **`نظارتی | تلویزیون`**: `LG`, `Samsung`, `GPlus`, `Snowa`, `TCL`, `Sony`
- **`نظارتی | وب‌کم`**: `Logitech`, `A4Tech`, `Rapoo`, `Genius`, `Microsoft`
- **`نظارتی | میکروفن بی‌سیم`**: `Boya`, `Rode`, `Saramonic`, `Shure`, `DJI`
- **`تجهیزات شبکه | VoIP Gateway`**: `Grandstream`, `NewRock`, `Dinstar`, `Yeastar`, `Cisco`, `Sangoma`
- **`تجهیزات شبکه | KVM Switch`**: `ATEN`, `D-Link`, `TP-Link`, `TRENDnet`, `UGREEN`
- **`یو‌پی‌اس`**: `Faratel`, `APC`, `Pernik`, `Hazhir Sanat`, `Alef-Ba`, `Master`

### ۲.۵. واحدها و سمت‌های استاندارد
- گروه سمت **`اداری و پشتیبانی`** در `BranchPresets.kt` به **`اداری و دبیرخانه`** تغییر یابد (هم‌نام دقیق واحد سازمانی).
- در گروه **`مستمری ها`** دو سمت استاندارد اضافه شود:
  ```kotlin
  "مستمری ها" to listOf("مسئول واحد مستمری", "کارشناس مستمری")
  ```

---

## ۳. همگام‌سازی JSON و USB (`BranchBackupHelper.kt`)

`schemaVersion` روی **`9`** باقی می‌ماند تا دوطرفه با دسکتاپ v1.6 سازگار باشد:
- در **assets**: خواندن و نوشتن `ipMode` (پیش‌فرض بر اساس `defaultIpModeForAsset`) و `hostName`؛ همچنین نرمال‌سازی خودکار دسته‌های قدیمی هنگام Import (`تلفن VoIP` → `تلفن` + `VoIP`، `UPS` → `یو‌پی‌اس`، `تجهیزات شبکه + سرور` → `کامپیوتر + سرور` و...).
- در **locations**: خواندن و نوشتن `locationType` (`personnel` / `technical` / `storage`).
- در **networkNodes**: خواندن و نوشتن `secondaryConnectedAssetId`, `secondaryConnectedDeviceTitle`, `secondaryAssetIpAddress`.

---

## ۴. فرم ثبت و ویرایش تجهیزات (`AssetEditDialog.kt`) و صفحه تجهیزات (`AssetCatalogScreen.kt`)

### ۴.۱. تغییرات فرم تجهیزات (`AssetEditDialog.kt`)
1. **سطر اختصاصی و برجسته برای «کد برچسب اموال» + تیک «فاقد برچسب اموال»:**
   - کادر `کد برچسب اموال` و چک‌باکس `فاقد برچسب اموال` را در یک **سطر اختصاصی مجزا و برجسته** در بالاترین قسمت بخش «۱. شناسایی و دسته‌بندی تجهیز» قرار دهید تا فوراً در دید باشد و فراموش نشود، و انتخابگر «وضعیت تجهیز» را در سطر کامل زیر آن بیاورید.
2. **تغییر برچسب `caseName`:** در تمام برچسب‌ها و نمایش جزئیات، «نام کیس» به **«برند کیس»** تغییر یابد.
3. **چیدمان مرتب `ipMode` و `hostName`:**
   - سوییچ «نحوه دریافت آدرس IP» (`دستی (Static)` / `خودکار (DHCP)`) و فیلد «نام سیستم در شبکه (Hostname)» در چیدمان دو‌ستونه منظم قرار گیرند.
   - متن راهنمای (placeholder) فیلد Hostname فقط **`WS-کدملی`** باشد. در تمام فیلدهای LTR (کد پرسنلی `365123`، داخلی `104`، سریال، MAC، IP) کلمه «مثلاً» حذف شود.
4. **تلفن VoIP:**
   - `ipMode` پیش‌فرض **`DHCP`** باشد (وقتی DHCP انتخاب است و IP خالی است اخطار تداخل نشان ندهد؛ اما در صورت ورود دستی IP ذخیره و بررسی شود).
   - فیلد ورودی مجزای «داخلی VoIP» حذف شود؛ داخلی به صورت خودکار از پروفایل همکار تحویل‌گیرنده (`employee.extensionNumber`) در بنر خواندنی نمایش داده شود.
5. **الزام تحویل‌گیرنده / محل برای تجهیزات شبکه:** تجهیز متصل به نود شبکه بدون انتخاب همکار تحویل‌گیرنده (یا واحد فنی/انبار) اجازه ثبت نداشته باشد.

### ۴.۲. تغییرات صفحه لیست تجهیزات (`AssetCatalogScreen.kt`)
- **هماهنگی ارتفاع فیلترها:** ارتفاع سوییچ سه‌تایی برچسب اموال (`همه برچسب‌ها | دارای برچسب | فاقد برچسب`) دقیقاً هم‌تراز با ارتفاع فیلد جستجو و منوهای فیلتر کنار آن باشد و فیلد جستجو عرض بیشتری بگیرد.
- **ستون آیکون:** آیکون اختصاصی نوع تجهیز کنار کد اموال نمایش داده شود و در توضیحات تکرار نشود.
- **اکسل فیلترشده:** هرگاه جستجو یا فیلتری فعال است، دکمه خروجی اکسل عنوان «اکسل فیلترشده (N)» بگیرد و دقیقاً همان ردیف‌های فیلترشده را صادر کند (همین رفتار در شبکه، تعمیرات، مصرفی و پرسنل نیز اعمال شود).

---

## ۵. پچ‌پنل شبکه و VoIP Pass-Through (`NetworkAndNodesScreen.kt`, `EditNodeDialog.kt`, `AssetRepository.kt`)

1. **پشتیبانی هم‌زمان تلفن VoIP + کامپیوتر روی یک نود:**
   - در `AssetRepository.kt` هنگام همگام‌سازی نود (`syncNodeForAsset`): اگر روی یک `nodeCode` هم کامپیوتر و هم تلفن VoIP ثبت شده باشد، کامپیوتر به عنوان دستگاه اصلی (`connectedAssetId`) و تلفن VoIP به عنوان دستگاه دوم (`secondaryConnectedAssetId`, `secondaryConnectedDeviceTitle`, `secondaryAssetIpAddress`) ثبت شود.
2. **نمایش کامل کارت نود فعال:** روی خود کارت نود (بدون نیاز به کلیک)، آیکون + نوع تجهیز + IP هر دستگاه متصل به همراه نام همکار و واحد نمایش داده شود.
3. **قفل محافظتی پورت فعال (`EditNodeDialog.kt`):**
   - وقتی پورت دارای تجهیز متصل است، امکان آزاد کردن یا رزرو کردن مستقیم آن از دیالوگ پچ‌پنل قفل باشد و توضیح بدهد ابتدا اتصال شبکه تجهیز را از بخش تجهیزات جدا کنید.
   - راهنمای ۴ وضعیت پورت (`فعال`، `رزرو`، `آزاد`، `معیوب`) به شکل کارت ۲×۲ منظم با نقطه رنگی نمایش داده شود.

---

## ۶. انبارداری مصرفی (`ConsumablesScreen.kt` & `ConsumableDialogs.kt`)

- **افزودن نوع کالای جدید در لحظه:** در دیالوگ ثبت کالای سریال‌دار، دکمه **`+ نوع کالای جدید`** کنار لیست نوع کالا اضافه شود تا در `config_options` (`CONSUMABLE_CAT` / `ALL`) ذخیره و فوراً قابل انتخاب باشد.
- **ارتفاع یکسان سوییچ وضعیت:** در نوار فیلتر `ConsumablesScreen.kt` ارتفاع سوییچ وضعیت‌ها (`همه وضعیت‌ها | موجود در انبار | تحویل به همکار | خراب / اسقاط`) دقیقاً هم‌اندازه فیلد جستجو و دکمه پاک‌سازی تنظیم شود.

---

## ۷. صفحه «تعاریف پایه» (`PresetsManagerScreen.kt` & `MoreMenuScreen.kt`)

1. تغییر عنوان از «تعاریف و انتخاب‌های سریع» به **«تعاریف پایه»** در `MoreMenuScreen.kt` و `PresetsManagerScreen.kt`.
2. به‌روزرسانی `PresetsMainTab` به **۶ تب مرتب** (انتقال `واحدهای شمارش` از داخل کالاهای مصرفی به تب مستقل ششم بعد از «تعمیرات و انتقال»):

```kotlin
private enum class PresetsMainTab(val title: String, val tag: String) {
    CATEGORIES("دسته‌بندی و زیرگروه", "presets_tab_categories"),              // تب پیش‌فرض اول
    CONSUMABLES("کالاهای مصرفی سریال‌دار", "presets_tab_consumables"),       // بدون واحدهای شمارش + تب پویا برای برند کالاهای جدید
    BRANDS_AND_MODELS("برند و مدل تجهیزات", "presets_tab_brands_models"),    // ۱۱ دسته جدید (بدون «سرور» زیر شبکه)
    HARDWARE_AND_RACKS("سخت‌افزار و رک‌ها", "presets_tab_hardware_racks"),   // ۱۰ لیست یکپارچه کاملاً فارسی بدون HW_SERVER_*
    REPAIRS_AND_TRANSFER("تعمیرات و انتقال", "presets_tab_repairs_transfer"),
    COUNTING_UNITS("واحدهای شمارش", "presets_tab_counting_units")           // مستقل بعد از تعمیرات و انتقال!
}
```
3. حذف آیتم `consumable_unit` از `consumableSubGroups` و نمایش مستقیم لیست `OPT_CONSUMABLE_UNIT` در تب ششم `COUNTING_UNITS`.
4. حذف ۵ آیتم `srv_*` (`HW_SERVER_*`) از `hardwareAndRackSubGroups` و نمایش ۱۰ لیست یکپارچه با عناوین کاملاً فارسی:
   `پردازنده`، `نسل پردازنده`، `حافظه رم`، `حافظه ذخیره‌سازی`، `مادربورد`، `سایز نمایشگر`، `سایز تلویزیون`، `ظرفیت ذخیره‌ساز`، `توان یو‌پی‌اس`، `رک‌های شبکه`.

---

## ۸. پرسنل، واحدها و قالب اکسل پویا (`EmployeesScreen.kt`, `EmployeeImportHelper.kt`, `BranchOnboardingScreen.kt`)

- **راه‌اندازی اولیه (`BranchOnboardingScreen.kt`):** فیلد نام مسئول فناوری اطلاعات اختیاری/حذف شود و هرجا در برنامه لازم شد (داشبورد، اکسل، صورتجلسه)، در صورت خالی بودن از پرسنل دارای سمت «مسئول واحد فناوری اطلاعات» خوانده شود.
- **پروفایل همکار (`EmployeesScreen.kt`):**
  - ترازبندی یکسان برای برچسب و مقدار فیلدهای هدر پروفایل (کد پرسنلی، کد ملی، موبایل، داخلی).
  - نمایش فقط اقلام مصرفی **فعال فعلی** در بخش اصلی و قرار دادن سوابق تاریخی در بخش باز/بسته‌شونده مجزا (جلوگیری از نمایش دوتایی).
- **قالب اکسل پویا (`EmployeeImportHelper.kt`):** هنگام تولید فایل اکسل نمونه پرسنل، لیست «واحدها» و «سمت‌ها» به صورت زنده از دیتابیس شعبه (`locations` با `locationType == "personnel"` و `config_options` با `JOB_ROLE`) خوانده شود تا شامل آخرین تغییرات کاربر و سمت‌های جدید مستمری باشد.
- **جستجوی سراسری (`AppHeader.kt` / `AppViewModel.kt`):** با کلیک روی هر نتیجه در جستجوی سراسری، کاربر به صفحه مقصد رفته و فیلتر جستجوی آن صفحه به صورت خودکار روی همان رکورد (کد اموال، کد پرسنلی، کد نود، شماره تیکت یا سریال) تنظیم شود.

---

## ۹. موتور اکسل دوزبانه آماده چاپ (`XlsxWorkbookBuilder.kt`)

1. **فونت‌های واقعی در `<fonts>` داخل `styles.xml`:**
   - تیترها و هدر ستون‌ها: **`B Titr`** با `<family val="2"/><charset val="178"/>`
   - متن فارسی جدول: **`B Nazanin`** با `<family val="2"/><charset val="178"/>`
   - متن انگلیسی خالص، کد اموال، IP، Hostname و سریال: **`Calibri`** با `<family val="2"/>` (بدون `charset="178"`)
2. **سلول‌های ترکیبی فارسی + انگلیسی (Inline RichText):**
   - هر سلول دارای هم حروف فارسی (`[\u0600-\u06FF]`) و هم حروف انگلیسی (`[A-Za-z]`) با `t="inlineStr"` و تگ `<is><r><rPr>...</rPr><t xml:space="preserve">...</t></r></is>` نوشته شود تا بخش‌های فارسی با `B Nazanin`/`B Titr` و بخش‌های انگلیسی (مثل `ASUS PRIME H610`, `VoIP`, `IP`, `Hostname`) با `Calibri` نمایش داده شوند.
3. **محاسبه خودکار ارتفاع ردیف (`ht`):**
   - بر اساس طول متن هر سلول و عرض ستون آن (`columnWidths`) تعداد خطوط پیچیده‌شده محاسبه شده و ارتفاع ردیف برابر `maxOf(27.0, maxLines * 17.5 + 10.0)` تنظیم شود تا مشخصات چندخطی در پرینت بریده نشوند.
4. **آماده‌سازی خودکار چاپ:** `fitToWidth="1" fitToHeight="0"`, حاشیه‌های استاندارد (`0.35"` افقی / `0.55"` عمودی), `horizontalCentered="1"`, و تکرار ردیف هدر در همه صفحات.

---

## ۱۰. چک‌لیست نهایی اطمینان از هم‌ترازی (v1.6)

- [ ] `versionCode = 16` · `versionName = "1.6"` · `schemaVersion = 9` بدون تغییر مانده است.
- [ ] مهاجرت `11 → 12` بدون پاک کردن داده‌ها اجرا می‌شود و زیرگروه «سرور» فقط زیر «کامپیوتر» است (از «تجهیزات شبکه» حذف شده است).
- [ ] «کد برچسب اموال + فاقد برچسب اموال» در سطر اختصاصی و برجسته بالای فرم ثبت تجهیز قرار دارد.
- [ ] ارتفاع سوییچ‌های فیلتر در تجهیزات و انبار مصرفی دقیقاً برابر با فیلد جستجو و فیلترهای کنارشان است.
- [ ] در «تعاریف پایه»، تب ششم مستقل «واحدهای شمارش» بعد از «تعمیرات و انتقال» قرار گرفته و از زیرمجموعه کالاهای مصرفی حذف شده است.
- [ ] اتصال هم‌زمان تلفن VoIP + کامپیوتر روی یک نود و قفل محافظتی پورت فعال کار می‌کند.
- [ ] خروجی اکسل با فونت صحیح `B Titr` / `B Nazanin` / `Calibri` و ارتفاع خودکار ردیف بدون برش چاپ می‌شود.
