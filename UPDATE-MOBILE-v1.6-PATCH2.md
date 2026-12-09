# بسته اصلاحات تکمیلی نسخه اندروید «تأمین نت» (v1.6 — Patch 2)

> **پیش‌نیاز:** فایل قبلی `UPDATE-MOBILE-v1.6.md` روی نسخه اندروید اعمال شده است. این فایل **صرفاً ۴ اصلاح جدید و سبک** را روی همان نسخه **`1.6`** اعمال می‌کند.
>
> **نسخه ثابت بدون تغییر:** `versionCode = 16` · `versionName = "1.6"` · `schemaVersion = 9` (بدون نیاز به تغییر نسخه دیتابیس Room)

---

## ۱. محافظت از ۳ دسته پیش‌فرض کالاهای مصرفی (`کارتریج`، `ماوس`، `کیبورد`)

کاربر نباید بتواند نام این ۳ دسته پایه را تغییر دهد یا آن‌ها را حذف کند؛ اما مدیریت زیرمجموعه‌ها (مدل‌های کارتریج، برندهای ماوس و کیبورد) و همچنین افزودن/ویرایش/حذف دسته‌های جدیدی که خودش می‌سازد (مثل «کابل شبکه» یا «هدست») کاملاً آزاد است.

### فایل `app/src/main/java/com/example/utils/BranchPresets.kt`
ثابت زیر را اضافه کنید:
```kotlin
val protectedConsumableCategories = setOf("کارتریج", "ماوس", "کیبورد")

fun isProtectedConsumableCategory(name: String): Boolean =
    name.trim() in protectedConsumableCategories
```

### فایل `app/src/main/java/com/example/viewmodel/AppViewModel.kt` (یا `AssetRepository.kt`)
در متدهای ویرایش و حذف `ConfigOptionEntity`:
- اگر `option.category == BranchPresets.OPT_CONSUMABLE_CAT && BranchPresets.isProtectedConsumableCategory(option.optionValue)` بود، اجازه ویرایش یا حذف ندهید (پیام خطا: *«دسته پیش‌فرض قابل ویرایش یا حذف نیست»*).
- اگر کاربر یک دسته مصرفی **سفارشی** را تغییر نام داد، هم‌زمان `itemGroup` مربوط به برندهای آن (`category == OPT_BRAND`) و `consumables.category` مرتبط را به نام جدید به‌روزرسانی کنید.

---

## ۲. بازطراحی تب «کالاهای مصرفی سریال‌دار» در `PresetsManagerScreen.kt` (مدل انتخاب دسته ← مدیریت مدل/برند)

به‌جای نمایش کنار هم «انواع کالاهای مصرفی»، «مدل کارتریج»، «برند ماوس» و «برند کیبورد» به صورت تب‌های تکراری در یک ردیف، ساختار این بخش را دقیقاً هم‌الگو با تب **«برند و مدل تجهیزات»** کنید:

1. **بخش اول (لیست انواع کالاهای مصرفی):**
   - ابتدا ۳ دسته پایه `کارتریج`، `ماوس` و `کیبورد` با برچسب **`استاندارد`** (بدون آیکون ویرایش و حذف) نمایش داده شوند و پس از آن‌ها دسته‌های جدید تعریف‌شده توسط کاربر (با آیکون ویرایش و حذف).
   - کنار هر دسته تعداد اقلام آن نمایش داده شود (مثلاً `۱۳ مدل` برای کارتریج و `۱۱ برند` برای ماوس/کیبورد/دسته‌های جدید).
   - یک کادر `+ افزودن دسته جدید` در بالای این بخش باشد تا کاربر بتواند دسته مصرفی جدید بسازد و بلافاصله انتخابش کند.
2. **بخش دوم (لیست مدل‌ها یا برندهای دسته انتخاب‌شده):**
   - با انتخاب هر دسته از بخش اول، بلافاصله زیرمجموعه همان دسته در بخش دوم نمایش داده شود:
     - اگر دسته انتخاب‌شده **`کارتریج`** است ← مدیریت `OPT_MODEL` با `itemGroup = "کارتریج"` (عنوان: `مدل‌های کارتریج`، دکمه `+ افزودن مدل`).
     - اگر **`ماوس`**، **`کیبورد`** یا هر **دسته جدید** است ← مدیریت `OPT_BRAND` با `itemGroup = selectedCategory` (عنوان: `برندهای <نام دسته>`، دکمه `+ افزودن برند`).
   - تمام اقلام داخل هر دسته (حتی داخل کارتریج، ماوس و کیبورد) کاملاً قابل افزودن، ویرایش و حذف باشند.

---

## ۳. اصلاح زیرگروه‌های «مانیتور»، «اسکنر» و «فکس» (`BranchPresets.kt` & `AppDatabase.kt`)

### در `BranchPresets.kt`
در تابع `subTypesForCategory(category: String)`:
```kotlin
"مانیتور" -> listOf("تخت", "خمیده")
"اسکنر" -> listOf("فیدردار پرسرعت", "تخت", "اسکنر اثر انگشت") // حذف «پاسپورت و کارت»
"فکس" -> listOf("لیزری", "حرارتی", "جوهرافشان")
```
- همچنین اگر کلید برند `اسکنر | پاسپورت و کارت` در `BranchPresets.kt` تعریف شده است، آن را حذف کنید.
- برندهای مانیتور (`Samsung`, `LG`, `MSI`, `Univo`) و فکس (`Canon` و سایر برندهای ثبت‌شده) میان زیرگروه‌های خودشان مشترک باقی بمانند (`brandItemGroup = "مانیتور"` و `"فکس"`).

### پاکسازی سبک دیتابیس هنگام اجرا (در `ensureUnifiedPresetCategoriesSeededUnlocked` داخل `AppDatabase.kt`)
بدون نیاز به بالا بردن نسخه Room، این چند کوئری سبک را اجرا کنید تا روی گوشی‌های قبلی نیز تمیز شود:
```kotlin
db.openHelper.writableDatabase.apply {
    execSQL("DELETE FROM config_options WHERE category = 'ASSET_SUBTYPE' AND itemGroup = 'اسکنر' AND optionValue = 'پاسپورت و کارت'")
    execSQL("DELETE FROM config_options WHERE category = 'BRAND' AND itemGroup = 'اسکنر | پاسپورت و کارت'")
    execSQL("INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('CONSUMABLE_CAT', 'ALL', 'کارتریج')")
    execSQL("INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('CONSUMABLE_CAT', 'ALL', 'ماوس')")
    execSQL("INSERT OR IGNORE INTO config_options (category, itemGroup, optionValue) VALUES ('CONSUMABLE_CAT', 'ALL', 'کیبورد')")
}
```

---

## ۴. حذف تکرار دکمه «ثبت تجهیز جدید» در پیشخوان (`DashboardScreen.kt`)

وقتی شعبه تازه ایجاد شده (`totalAssets == 0 && totalEmployees == 0`) و کارت «شروع سریع راه‌اندازی شعبه» نمایش داده می‌شود:
- دکمه تکراری **`+ ثبت تجهیز جدید`** را از نوار بالای پیشخوان مخفی کنید (فقط وقتی `!isFreshBranch` باشد نمایش داده شود)، تا در صفحه پیشخوان دو دکمه «ثبت تجهیز» زیر هم قرار نگیرند.
