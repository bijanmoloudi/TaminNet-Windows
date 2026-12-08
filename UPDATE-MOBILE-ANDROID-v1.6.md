# راهنمای دقیق و کامل به‌روزرسانی نسخه موبایل اندروید (TaminNet Android) — هم‌ترازی ۱۰۰٪ با نسخه ویندوز ۱.۶

> **مبنای این راهنما:** بررسی مستقیم و خط‌به‌خط سورس‌کد فعلی مخزن `bijanmoloudi/Tamin-Net` (`app/build.gradle.kts` با `versionCode = 16`، `versionName = "1.6"` و `schemaVersion = 9`) در مقایسه با کد نهایی **تأمین نت ویندوز نسخه ۱.۶**.
>
> **قانون کلیدی نسخه:** کلیه تغییرات زیر باید روی **همین نسخه ۱.۶** اعمال شوند. **`versionName = "1.6"`، `versionCode = 16` و `schemaVersion = 9` را تغییر ندهید** و هیچ Migration جدیدی به Room اضافه نکنید.

---

## فهرست اولویت‌بندی‌شده تغییرات مورد نیاز در پروژه اندروید

1. **افزودن ۶ پیش‌فرض جدید سخت‌افزاری و اسکنر + Backfill یک‌باره برای نصب‌های موجود** (الزامی — با تفکیک دقیق سرور از سیستم کاربری)
2. **ارتقای فایل نمونه اکسل و CSV ورود گروهی پرسنل به ساختار ۸ ستونه + منوی کشویی (Dropdown) زنده برای واحدها و سمت‌های شعبه** (الزامی)
3. **اصلاح تطبیق نام شعبه در همگام‌سازی USB برای جلوگیری از ساخت شعبه تکراری (`شعبه `)** (مهم)
4. **یکسان‌سازی‌های جزئی داده‌ها و رابط کاربری** (`JOB_ROLE`، حذف نمایش `MAC` در دیالوگ جزئیات، ذخیره برند `مینی‌کیس`/`آل‌این‌وان`)
5. **بخش پایانی:** موارد تأییدشده که هم‌اکنون در پروژه اندروید به درستی پیاده‌سازی شده‌اند (دست نزنید / رگرسیون ایجاد نکنید).

---

## ۱. پیش‌فرض‌های جدید سخت‌افزاری و اسکنر (با تفکیک دقیق سرور و کاربری)

### الف) ویرایش `app/src/main/java/com/example/utils/BranchPresets.kt`

این ۶ مورد در نسخه ویندوز ۱.۶ وجود دارند اما در فایل فعلی اندروید غایب هستند. **دقت ویژه:** `Intel Xeon E5-2650` و `Intel 440BX Desktop Reference Platform` **مطلقاً متعلق به سرور هستند** و نباید به لیست‌های کاربری اضافه شوند.

1. **پردازنده‌های سیستم کاربری (`cpuTypes` — حدود خط ۲۳۸):**
   مقدار `"Intel Core i5-7400"` را بین `"Intel Core i3-5005U"` و `"Intel Core i3-9100"` اضافه کنید (`"Intel Core i5-14400"` از قبل موجود است):
   ```kotlin
   val cpuTypes = listOf(
       "Intel Celeron J1900",
       "Intel Celeron J3160",
       "Intel Pentium G645",
       "Intel Pentium G2030",
       "Intel Core i3-3210",
       "Intel Core i3-5005U",
       "Intel Core i5-7400",
       "Intel Core i3-9100",
       "Intel Core i3-12100",
       "Intel Core i5-12400",
       "Intel Core i5-1335U",
       "Intel Core i5-13400",
       "Intel Core i5-14400"
   )
   ```

2. **نسل پردازنده کاربری (`cpuSeriesList` — حدود خط ۲۵۲):**
   مقدار `"Gen 7"` را بین `"Gen 5"` و `"Gen 9"` اضافه کنید:
   ```kotlin
   val cpuSeriesList = listOf(
       "J-Series (Thin Client)", "Gen 2", "Gen 3", "Gen 5", "Gen 7", "Gen 9", "Gen 12", "Gen 13", "Gen 14"
   )
   ```

3. **مادربوردهای سیستم کاربری (`motherboardPresets` — حدود خط ۲۶۰):**
   مقادیر `"ASUS PRIME B760M-A"` و `"ASUS PRIME Z270-A"` را اضافه کنید:
   ```kotlin
   val motherboardPresets = listOf(
       "ASUS PRIME H610T2-CSM D4",
       "ASUS PRIME H610T5-CSM D4",
       "ASUS PRIME H310T2 R2.0",
       "ASUS PRIME B760M-A",
       "ASUS PRIME B760M-K",
       "ASUS PRIME Z270-A",
       "ASUS H61-PLUS",
       "ASUS P8H61/USB3 R2.0",
       "ASUS J1900I-C",
       "Gigabyte H610M H V2 DDR4",
       "JETWAY NLBT-I Series",
       "ECS BSWI-D",
       "sharevdi HK-BDW01",
       "AMI Aptio CRB"
   )
   ```

4. **پردازنده‌های سرور (`serverCpuTypes` — حدود خط ۲۷۹ — فقط سرور، هرگز در کاربری قرار نگیرد):**
   مقدار `"Intel Xeon E5-2650"` را قبل از `"Intel Xeon E5-2650 v2"` اضافه کنید:
   ```kotlin
   val serverCpuTypes = listOf(
       "Intel Xeon E5420",
       "Intel Xeon E5450",
       "Intel Xeon X5460",
       "Intel Xeon E5-2620",
       "Intel Xeon E5-2620 v2",
       "Intel Xeon E5-2640 v2",
       "Intel Xeon E5-2650",
       "Intel Xeon E5-2650 v2",
       "Intel Xeon E5-2670 v2"
   )
   ```

5. **مادربوردهای سرور (`serverMotherboardPresets` — حدود خط ۲۹۹ — فقط سرور، هرگز در کاربری قرار نگیرد):**
   مقدار `"Intel 440BX Desktop Reference Platform"` را اضافه کنید:
   ```kotlin
   val serverMotherboardPresets = listOf(
       "HP ProLiant G5 System Board",
       "HP ProLiant G8 System Board",
       "Intel 440BX Desktop Reference Platform"
   )
   ```

6. **مدل‌های اسکنر `Avision` (`defaultBrandModels["اسکنر"]["Avision"]` — حدود خط ۴۳۳):**
   مقدار `"AV332U"` را به انتهای لیست اضافه کنید:
   ```kotlin
   "Avision" to listOf("AD230", "AD240", "AD250", "AD340", "AD345", "AD545", "AD570", "AV332U")
   ```

---

### ب) Backfill یک‌باره برای دستگاه‌هایی که نسخه ۱.۶ را قبلاً نصب کرده‌اند

**علت مشکل فعلی:** متد `AppDatabase.ensureUnifiedPresetCategoriesSeededUnlocked` فقط زمانی یک گروه را seed می‌کند که آن گروه در دیتابیس کاملاً خالی باشد، و متد فعلی `AssetRepository.applyPresetsV16ParityPatchIfNeeded` با کلید `presets_v1_6_parity_patch_applied` قبلاً روی گوشی‌های کاربران اجرا شده است. بنابراین بدون Backfill جدید، هیچ‌یک از ۶ مورد بالا در دیتابیس کاربران فعلی ظاهر نمی‌شود!

1. **در `app/src/main/java/com/example/data/repository/AssetRepository.kt`** (بلافاصله بعد از `applyPresetsV16ParityPatchIfNeeded` حدود خط ۱۱۳۴) این متد را اضافه کنید:
   ```kotlin
   /**
    * One-time v1.6 backfill for newly added client/server hardware & Avision AV332U scanner presets
    * without overwriting user customizations. Also ensures Xeon E5-2650 / 440BX never exist under client presets.
    */
   suspend fun applyPresetsV16HwScannerBackfillIfNeeded(
       isApplied: () -> Boolean,
       markApplied: () -> Unit
   ) {
       if (isApplied()) return
       val existing = db.configOptionDao().getAllOptionsOnce()
       // Defensive cleanup: ensure server-only items never sit under client hardware groups
       existing.filter {
           it.category == BranchPresets.OPT_HARDWARE && (
               (it.itemGroup == BranchPresets.HW_CPU_TYPE && it.optionValue.equals("Intel Xeon E5-2650", ignoreCase = true)) ||
                   (it.itemGroup == BranchPresets.HW_MOTHERBOARD && it.optionValue.equals("Intel 440BX Desktop Reference Platform", ignoreCase = true))
               )
       }.forEach { db.configOptionDao().deleteOption(it) }

       val additions = listOf(
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_CPU_TYPE, optionValue = "Intel Core i5-7400"),
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_CPU_SERIES, optionValue = "Gen 7"),
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_MOTHERBOARD, optionValue = "ASUS PRIME B760M-A"),
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_MOTHERBOARD, optionValue = "ASUS PRIME Z270-A"),
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_SERVER_CPU_TYPE, optionValue = "Intel Xeon E5-2650"),
           ConfigOptionEntity(category = BranchPresets.OPT_HARDWARE, itemGroup = BranchPresets.HW_SERVER_MOTHERBOARD, optionValue = "Intel 440BX Desktop Reference Platform"),
           ConfigOptionEntity(category = BranchPresets.OPT_MODEL, itemGroup = "اسکنر | Avision", optionValue = "AV332U")
       )
       db.configOptionDao().insertOptions(additions)
       markApplied()
   }
   ```

2. **در `app/src/main/java/com/example/viewmodel/AppViewModel.kt`** (بلافاصله پس از فراخوانی `applyPresetsV16ParityPatchIfNeeded` حدود خط ۱۴۳) این فراخوانی را اضافه کنید:
   ```kotlin
   repository.applyPresetsV16HwScannerBackfillIfNeeded(
       isApplied = { prefs.getBoolean("presets_v1_6_hw_scanner_backfill_applied", false) },
       markApplied = { prefs.edit().putBoolean("presets_v1_6_hw_scanner_backfill_applied", true).apply() }
   )
   ```

---

## ۲. ارتقای فایل نمونه ورود گروهی پرسنل (۸ ستون + منوی کشویی واحدها و سمت‌ها)

**وضعیت فعلی اندروید:** `EmployeeImportHelper.generateEmployeeTemplateFile` (خط ۲۷–۷۳) و `generateEmployeeCsvTemplateFile` (خط ۷۵–۹۱) هنوز قالب قدیمی ۷ ستونه با ستون تکی `نام و نام خانوادگی` و بدون هیچ منوی کشویی تولید می‌کنند.

**رفتار مطلوب (مطابق نسخه ویندوز ۱.۶):**
- فایل اکسل نمونه دارای **۸ ستون** باشد:
  `نام` | `نام خانوادگی` | `شماره پرسنلی` | `کد ملی` | `شماره موبایل` | `واحد سازمانی` | `سمت سازمانی` | `داخلی تلفن`
- در برنامه اندروید هنگام ورود (Import)، ستون‌های `نام` و `نام خانوادگی` مجدداً کنار هم ترکیب شده و به صورت یک فیلد `fullName` (مانند قبل) ذخیره می‌شوند، و فایل‌های قدیمی ۷ ستونه (`نام و نام خانوادگی`) همچنان به طور کامل پشتیبانی شوند.
- شیت مخفی **`Lists`** در همان فایل `.xlsx` شامل:
  - ستون `A` (`A2:A<N>`): فهرست واقعی **واحدهای سازمانی تعریف‌شده در شعبه فعال** (از جدول `locations`؛ در صورت خالی بودن، ۱۶ واحد استاندارد شعبه)
  - ستون `B` (`B2:B<M>`): فهرست واقعی **سمت‌های سازمانی تعریف‌شده در تعاریف سیستم** (از جدول `config_options` با `category = JOB_ROLE`؛ در صورت خالی بودن، ۲۰ سمت استاندارد)
- روی ستون `F` (`F2:F500`) و ستون `G` (`G2:G500`) شیت اصلی، **Data Validation از نوع `list`** متصل به `Lists!$A$2:$A$<N>` و `Lists!$B$2:$B$<M>` تعریف شود (با `allowBlank="1"` و `showErrorMessage="0"` تا کاربر هم بتواند از لیست انتخاب کند و هم مقدار دلخواه تایپ نماید).
- ستون‌های عددی/کدی (`C`, `D`, `E`, `H`) با فرمت متنی اکسل (`numFmtId="49"`, `@`) استایل‌دهی شوند تا صفرهای ابتدای شماره موبایل (`0913...`) و کد ملی (`0012...`) حذف نشوند.

### گام ۲.۱ — افزودن پشتیبانی Hidden Sheet، فرمت Text و `<dataValidations>` در `app/src/main/java/com/example/utils/XlsxWorkbookBuilder.kt`

1. پارامتر `private val hidden: Boolean = false` را به سازنده کلاس `XlsxWorkbookBuilder` اضافه کنید.
2. ثابت استایل جدید `const val STYLE_TEXT_CODE = 14` را در `companion object` اضافه کنید و در `buildStylesXml()` در `<cellXfs count="15">`:
   - `count` را از `14` به `15` تغییر دهید.
   - یک `<xf>` جدید (ایندکس `14`) با `numFmtId="49" applyNumberFormat="1"` (مشابه `STYLE_CODE_EVEN` ولی با فرمت متنی `@`) اضافه کنید.
3. مدل و متد افزودن DataValidation را به کلاس `XlsxWorkbookBuilder` اضافه کنید:
   ```kotlin
   data class DataValidationSpec(
       val sqref: String,
       val formula1: String,
       val allowBlank: Boolean = true,
       val showErrorMessage: Boolean = false,
       val promptTitle: String = "",
       val prompt: String = ""
   )

   private val dataValidations = mutableListOf<DataValidationSpec>()

   fun addListValidation(
       sqref: String,
       formula1: String,
       promptTitle: String = "",
       prompt: String = ""
   ) {
       dataValidations.add(
           DataValidationSpec(
               sqref = sqref,
               formula1 = formula1,
               allowBlank = true,
               showErrorMessage = false,
               promptTitle = promptTitle,
               prompt = prompt
           )
       )
   }
   ```
4. در `buildWorkbookXml(...)` هنگام نوشتن تگ `<sheet .../>`:
   ```kotlin
   val stateAttr = if (sheet.hidden) """ state="hidden"""" else ""
   appendLine("""    <sheet name="${xmlEscape(name)}" sheetId="$sheetId"$stateAttr r:id="rId$sheetId"/>""")
   ```
5. در `buildSheetXml(...)` **دقیقاً بعد از بلوک `</mergeCells>` و قبل از `<printOptions .../>`** (رعایت ترتیب استاندارد OOXML برای جلوگیری از خطای Repair در Excel) این بلوک را اضافه کنید:
   ```kotlin
   if (dataValidations.isNotEmpty()) {
       appendLine("""  <dataValidations count="${dataValidations.size}">""")
       dataValidations.forEach { dv ->
           val promptAttrs = buildString {
               if (dv.promptTitle.isNotBlank() || dv.prompt.isNotBlank()) {
                   append(""" showInputMessage="1"""")
                   if (dv.promptTitle.isNotBlank()) append(""" promptTitle="${xmlEscape(dv.promptTitle)}"""")
                   if (dv.prompt.isNotBlank()) append(""" prompt="${xmlEscape(dv.prompt)}"""")
               }
           }
           appendLine(
               """    <dataValidation type="list" allowBlank="${if (dv.allowBlank) 1 else 0}" showDropDown="0" showErrorMessage="${if (dv.showErrorMessage) 1 else 0}"$promptAttrs sqref="${xmlEscape(dv.sqref)}">"""
           )
           appendLine("""      <formula1>${xmlEscape(dv.formula1)}</formula1>""")
           appendLine("""    </dataValidation>""")
       }
       appendLine("""  </dataValidations>""")
   }
   ```
   *(نکته کلیدی OOXML: در Excel ویژگی `showDropDown="0"` یا حذف آن باعث **نمایش** فلش منوی کشویی می‌شود! هرگز `showDropDown="1"` نگذارید چون فلش را مخفی می‌کند.)*

### گام ۲.۲ — بازنویسی قالب و اصلاح ستون‌یاب در `app/src/main/java/com/example/utils/EmployeeImportHelper.kt`

1. امضای `generateEmployeeTemplateFile` را به این شکل ارتقا دهید (با مقادیر پیش‌فرض برای سازگاری کامل):
   ```kotlin
   fun generateEmployeeTemplateFile(
       context: Context,
       branchLocations: List<String> = emptyList(),
       jobRoles: List<String> = emptyList()
   ): File?
   ```
   - `unitList`: `branchLocations.map { it.trim() }.filter { it.isNotBlank() }.distinct().ifEmpty { BranchPresets.defaultStandardLocations(0L).map { it.name } }`
   - `roleList`: `jobRoles.map { it.trim() }.filter { it.isNotBlank() }.distinct().ifEmpty { BranchPresets.jobRoleGroups.flatMap { it.second }.distinct() }`
   - شیت اول (`لیست پرسنل`) با ۸ ستون و `freezeTopRows = 1`:
     - هدر ردیف ۱: `listOf("نام", "نام خانوادگی", "شماره پرسنلی", "کد ملی", "شماره موبایل", "واحد سازمانی", "سمت سازمانی", "داخلی تلفن")`
     - ردیف ۲ (نمونه راهنما): `listOf("علی", "رضایی", "1001", "4430000001", "09131510000", unitList.firstOrNull().orEmpty(), roleList.firstOrNull().orEmpty(), "101")`
     - ۲۰ ردیف خالی آماده تایپ (یا حداقل ردیف‌های ۳ تا ۲۲ با استایل متنی `STYLE_TEXT_CODE` روی ستون‌های ۲، ۳، ۴، ۷ و استایل `STYLE_DATA_EVEN`/`ODD` روی بقیه ستون‌ها) تا پیش‌فرمت متن روی سلول‌ها بنشیند.
     - افزودن دو Validation:
       ```kotlin
       mainSheet.addListValidation(
           sqref = "F2:F500",
           formula1 = "Lists!\$A\$2:\$A\$${unitList.size + 1}",
           promptTitle = "واحد سازمانی",
           prompt = "از فهرست واحدهای شعبه انتخاب کنید یا نام واحد جدید را وارد نمایید."
       )
       mainSheet.addListValidation(
           sqref = "G2:G500",
           formula1 = "Lists!\$B\$2:\$B\$${roleList.size + 1}",
           promptTitle = "سمت سازمانی",
           prompt = "از فهرست سمت‌های تعریف‌شده انتخاب کنید یا سمت دلخواه وارد نمایید."
       )
       ```
   - شیت دوم مخفی (`sheetName = "Lists"`, `hidden = true`):
     - ردیف ۱: `listOf("واحدهای شعبه", "سمت‌های سازمانی")`
     - ردیف‌های `2..(max(unitList.size, roleList.size) + 1)`: ستون `A` از `unitList` و ستون `B` از `roleList`.
   - ذخیره از طریق `XlsxWorkbookBuilder.writeMultiSheetWorkbook(file, listOf(mainSheet, listsSheet))`.

2. `generateEmployeeCsvTemplateFile` (خط ۷۵–۹۱) را هم به همان **۸ ستون** (`نام,نام خانوادگی,شماره پرسنلی,کد ملی,شماره موبایل,واحد سازمانی,سمت سازمانی,داخلی تلفن`) به‌روزرسانی کنید.

3. **اصلاح باگ مهم در `detectColumns` (خط ۴۵۰–۴۹۹):**
   - ترتیب شرط‌ها را اصلاح کنید تا ستون‌های تخصصی (`پرسنل`, `ملی`, `موبایل`, `همراه`, `واحد`, `بخش`, `سمت`, `شغل`, `داخلی`) **قبل از** بررسی `نام` چک شوند.
   - برای تشخیص `firstNameIdx` از تطابق دقیق استفاده کنید تا هدرهایی مثل `نام واحد` یا `نام سمت` اشتباهاً به عنوان `نام` تشخیص داده نشوند:
     ```kotlin
     h == "نام" || h == "نام کوچک" || h == "first name" || h == "firstname" || h == "name"
     ```
   - برای تشخیص `lastNameIdx`:
     ```kotlin
     h.contains("نام خانوادگی") || h.contains("فامیل") || h.contains("last name") || h.contains("lastname")
     ```
   - برای تشخیص `fullNameIdx` (فایل‌های قدیمی ۷ ستونه):
     ```kotlin
     h.contains("نام و نام خانوادگی") || h.contains("نام کامل") || h.contains("full name") || h.contains("fullname")
     ```
   - در `parseEmployeesFromBytes` (خط ۱۳۰–۱۴۵): در حالت بدون هدر (headerless)، اگر ردیف اول ۸ ستون داشت، نگاشت ۸ ستونه (`first=0, last=1, personnel=2, national=3, phone=4, loc=5, role=6, ext=7`) و در غیر این صورت نگاشت ۷ ستونه قدیمی را اعمال کنید.
   - در فیلتر ردیف نمونه (خط ۱۸۲): علاوه بر `rawName.startsWith("نمونه:")`، ردیف نمونه جدید (`fullName == "علی رضایی" && personnelNumber == "1001" && nationalCode == "4430000001"`) را نیز رد کنید تا اگر کاربر فراموش کرد ردیف نمونه را پاک کند، به لیست پرسنل واقعی اضافه نشود!

### گام ۲.۳ — ارسال لیست واقعی واحدها و سمت‌ها از `AssetRepository.kt` و `AppViewModel.kt`

1. در `app/src/main/java/com/example/data/repository/AssetRepository.kt` متد کمکی زیر را اضافه کنید:
   ```kotlin
   suspend fun getLocationsByBranchOnce(branchId: Long): List<LocationEntity> =
       db.locationDao().getLocationsByBranchOnce(branchId)
   ```
2. در `app/src/main/java/com/example/viewmodel/AppViewModel.kt` متدهای `exportEmployeeImportTemplate()` (خط ۹۸۹) و `exportEmployeeCsvTemplate()` (خط ۱۰۰۲) را به‌روز کنید:
   ```kotlin
   fun exportEmployeeImportTemplate() {
       val branchId = activeBranch.value?.id
       viewModelScope.launch {
           val file = withContext(Dispatchers.IO) {
               val branchUnits = if (branchId != null) {
                   repository.getLocationsByBranchOnce(branchId).map { it.name }
               } else {
                   emptyList()
               }
               val jobRoles = repository.getAllOptionsOnce()
                   .filter { it.category == BranchPresets.OPT_JOB_ROLE }
                   .map { it.optionValue }
                   .distinct()
               EmployeeImportHelper.generateEmployeeTemplateFile(
                   context = getApplication(),
                   branchLocations = branchUnits,
                   jobRoles = jobRoles
               )
           }
           if (file != null) {
               ExcelExportHelper.shareExportedFile(getApplication(), file, "فایل نمونه ورود گروهی پرسنل تأمین نت")
           } else {
               showToast("خطا در ساخت فایل نمونه")
           }
       }
   }
   ```
3. در `app/src/main/java/com/example/ui/screens/EmployeesScreen.kt` (خط ۲۶۸) متن راهنمای حالت خالی را به این صورت شفاف‌تر کنید:
   `"برای ثبت سریع همکاران، فایل نمونه اکسل (شامل ستون‌های مجزای نام و نام خانوادگی و منوی انتخاب واحدها و سمت‌های شعبه) یا CSV را دریافت و یکجا وارد کنید."`

---

## ۳. اصلاح تطبیق نام شعبه در همگام‌سازی دوطرفه USB (رفع ریسک شعبه تکراری)

### الف) افزودن تابع نرمال‌سازی نام شعبه در `app/src/main/java/com/example/utils/BranchPresets.kt` (کنار `formatBranchTitle`، حدود خط ۵۰)

```kotlin
/**
 * Strips leading "شعبه" prefix so "اردکان" and "شعبه اردکان" always match the same branch during sync.
 */
fun normalizeBranchBaseName(branchName: String?): String {
    return (branchName ?: "")
        .trim()
        .replace(Regex("""^شعبه\s*"""), "")
        .trim()
}
```

### ب) اصلاح `mergeBranchPayload` در `app/src/main/java/com/example/data/repository/AssetRepository.kt` (خط ۱۲۴۳–۱۲۴۶)

**کد فعلی (باگ‌دار وقتی یک طرف «اردکان» و طرف دیگر «شعبه اردکان» باشد):**
```kotlin
val matchedBranch = existingBranches.firstOrNull {
    (incoming.branch.branchCode.isNotBlank() && it.branchCode.equals(incoming.branch.branchCode, ignoreCase = true)) ||
        it.branchName.equals(incoming.branch.branchName, ignoreCase = true)
}
```
**کد اصلاح‌شده (هماهنگ با `server/syncEngine.ts` ویندوز):**
```kotlin
val incomingBaseName = BranchPresets.normalizeBranchBaseName(incoming.branch.branchName)
val matchedBranch = existingBranches.firstOrNull {
    (incoming.branch.branchCode.isNotBlank() && it.branchCode.equals(incoming.branch.branchCode, ignoreCase = true)) ||
        it.branchName.equals(incoming.branch.branchName, ignoreCase = true) ||
        (incomingBaseName.isNotBlank() &&
            BranchPresets.normalizeBranchBaseName(it.branchName).equals(incomingBaseName, ignoreCase = true))
}
```

---

## ۴. یکسان‌سازی‌های جزئی داده‌ها و رابط کاربری (Parity Polish)

1. **گروه سمت `"مسئول مطالبات"` در `BranchPresets.kt` (خط ۱۵۲–۱۵۳):**
   در نسخه ویندوز (`server/database.ts` خط ۲۵۳)، `"مسئول مطالبات"` زیرمجموعه گروه `"وصول حق بیمه"` است، ولی در اندروید زیرمجموعه `"اجرائیات"` قرار گرفته است. برای هم‌ترازی ۱۰۰٪، `"مسئول مطالبات"` را از `"اجرائیات"` به `"وصول حق بیمه"` منتقل کنید.

2. **حذف کامل نمایش `آدرس MAC` در دیالوگ جزئیات تجهیز (`app/src/main/java/com/example/ui/dialogs/AssetDetailAndTimelineDialog.kt`، خط ۱۶۱):**
   نسخه ویندوز ۱.۶ فیلد MAC را به طور کامل از رابط کاربری حذف کرده و دو IP + نود را جایگزین کرده است. فرم ویرایش (`AssetEditDialog.kt`) و اکسل اندروید قبلاً تمیز شده‌اند؛ فقط خط ۱۶۱ در `AssetDetailAndTimelineDialog.kt`:
   ```kotlin
   if (asset.macAddress.isNotBlank()) DetailPair("آدرس MAC", asset.macAddress, mono = true)
   ```
   را حذف کنید. *(ستون `macAddress` در Entity دیتابیس و JSON سینک را دست نزنید تا سازگاری Schema v9 کاملاً حفظ شود.)*

3. **ذخیره خودکار برند برای `مینی‌کیس` و `آل‌این‌وان` در `AssetRepository.ensureBrandAndModelSaved` (`AssetRepository.kt` خط ۹۸۳–۹۹۱):**
   در حال حاضر فقط `سرور` و `کیس` و زیرنوع‌های `تجهیزات شبکه` زیرگروه مخصوص می‌گیرند. برای هماهنگی کامل با `resolveBrandItemGroup` در ویندوز و تب‌های `PresetsManagerScreen.kt`، `مینی‌کیس`، `آل‌این‌وان` و `تین‌کلاینت` را نیز پوشش دهید:
   ```kotlin
   val brandGroup = when {
       isServer -> "کامپیوتر | سرور"
       isCase -> "کامپیوتر | کیس"
       assetCategory == "کامپیوتر" && cleanSubType in listOf("مینی‌کیس", "آل‌این‌وان", "تین‌کلاینت") -> "کامپیوتر | $cleanSubType"
       assetCategory == "تجهیزات شبکه" && cleanSubType.isNotBlank() -> "$assetCategory | $cleanSubType"
       else -> assetCategory
   }
   ```

---

## ۵. موارد بررسی‌شده که هم‌اکنون در پروژه اندروید صحیح و کامل هستند (تغییر ندهید!)

در بررسی کامل سورس‌کد مخزن تأیید شد که موارد زیر از قبل با نسخه ویندوز ۱.۶ هم‌تراز و بدون مشکل هستند و **نیازی به دستکاری ندارند**:
- **فونت‌های کاملاً آفلاین:** `Vazirmatn` (۴ وزن) و `JetBrains Mono` به صورت فایل `.ttf` محلی داخل `app/src/main/res/font/` باندل شده و در `Type.kt` بدون وابستگی به اینترنت تنظیم شده‌اند.
- **دسته‌بندی‌ها و رک‌ها:** `تبلت و لپ‌تاپ` بعد از `تلفن VoIP` قرار دارد؛ `رک سرور` حذف شده و دقیقاً ۴ رک استاندارد باقی مانده است؛ `60GB SSD` در لیست ذخیره‌ساز وجود دارد؛ `17"` و `کیس | Green -> Ava Plus` موجود هستند.
- **سرور در تجهیزات شبکه:** `AssetEditDialog.kt` و `ExcelExportHelper.kt` و `BranchPresets.supportsDualIp` هر دو `کامپیوتر -> سرور` و `تجهیزات شبکه -> سرور` را تشخیص داده و مشخصات سخت‌افزاری سرور (`SERVER_*`) و مادربورد را بارگذاری می‌کنند.
- **برچسب اموال و IP دوم:** چک‌باکس تمیز «فاقد برچسب اموال» بدون متن اختیاری/الزامی، حذف رنگ بنفش از IP دوم، لیبل‌های استاندارد `آدرس IP شعبه اصلی` و `آدرس IP شعبه ادغامی`، و عدم نمایش `x.` در ابتدای رنج IP.
- **منوها و تنظیمات:** در `MoreMenuScreen.kt` ترتیب بخش‌ها صحیح است (`مدیریت شعبات` بالای `تنظیمات اپلیکیشن`) و در `SettingsScreen.kt` هیچ فیلد تکراری برای IP یا شعبه ادغامی وجود ندارد.
- **حذف پرسنل در DAOها (`AppDaos.kt`):** `detachEmployeeFromAssets` و `detachEmployeeFromConsumables` وضعیت اقلام را به `'موجود در انبار'` برگردانده و `updatedAt` را به‌روز می‌کنند.
- **پالت رنگی رسمی:** رنگ‌های سرمه‌ای تأمین (`#053D70`) و فیروزه‌ای (`#008B9E`) در `Color.kt` کاملاً هم‌خوان با نسخه ویندوز هستند.

---

## چک‌لیست تست و تأیید نهایی پس از اعمال تغییرات

1. `./gradlew assembleDebug` (یا `assembleRelease`) بدون خطا کامپایل شود و نسخه خروجی همچنان **`1.6`** (`versionCode = 16`, `schemaVersion = 9`) بماند.
2. روی یک نصب موجود (با دیتابیس قبلی)، برنامه را باز کرده و در **تعاریف و گزینه‌های سریع** تأیید کنید:
   - در **پردازنده کاربری**: `Intel Core i5-7400` و `Intel Core i5-14400` وجود دارند و `Intel Xeon E5-2650` **وجود ندارد**.
   - در **نسل پردازنده کاربری**: `Gen 7` وجود دارد.
   - در **مادربورد کاربری**: `ASUS PRIME B760M-A` و `ASUS PRIME Z270-A` وجود دارند و `Intel 440BX Desktop Reference Platform` **وجود ندارد**.
   - در **پردازنده سرور**: `Intel Xeon E5-2650` وجود دارد.
   - در **مادربورد سرور**: `Intel 440BX Desktop Reference Platform` وجود دارد.
   - در **اسکنر -> Avision**: مدل `AV332U` وجود دارد.
3. در صفحه **پرسنل -> نمونه Excel**:
   - فایل `.xlsx` را در Microsoft Excel باز کنید و مطمئن شوید هیچ پیام خطا/Repair نمایش نمی‌دهد.
   - ۸ ستون (`نام`، `نام خانوادگی`، ...) به درستی نمایش داده می‌شوند، ستون `واحد سازمانی` (`F2:F500`) و `سمت سازمانی` (`G2:G500`) دارای منوی کشویی حاوی واحدها و سمت‌های فعلی شعبه هستند، و با ورود مجدد همان فایل در برنامه، `نام` + `نام خانوادگی` به یک فیلد `fullName` ترکیب می‌شوند.
4. یک فایل قدیمی ۷ ستونه (`نام و نام خانوادگی`) نیز وارد کنید و از سازگاری کامل آن مطمئن شوید.
5. همگام‌سازی USB دوطرفه با نسخه ویندوز ۱.۶ را روی شعبه‌ای که در یک طرف `اردکان` و در طرف دیگر `شعبه اردکان` نام‌گذاری شده تست کنید تا بدون ایجاد شعبه تکراری ادغام شود.
