# دستورالعمل کامل مهندسی، دیباگ و هم‌ترازی نسخه ویندوز / دسکتاپ سامانه «تأمین نت» (`desktop/TaminNet-Windows`)

> **هدف این سند:** این فایل به‌عنوان **پرامپت و نقشه راه دقیق اجرایی** برای پروژه `desktop/TaminNet-Windows` (پشته Electron + Node/Express + `sql.js` + React/TypeScript + Tailwind) طراحی شده است تا تمامی باگ‌های کشف‌شده رفع شوند و این نسخه از نظر **ساختار داده، تعاریف پایه، همگام‌سازی USB/JSON، منطق کسب‌وکار، امکانات صفحات و خروجی‌های اکسل** کاملاً هم‌تراز و سازگار با نسخه موبایل (`mobile/Tamin-Net`) شود.
>
> **قواعد اجرایی برای هوش مصنوعی / توسعه‌دهنده:**
> 1. تمام تغییرات باید با حفظ کامل **Schema Version 8** و سازگاری با داده‌های موجود کاربران (بدون پاک شدن دیتای فعلی در مهاجرت SQLite) انجام شوند.
> 2. تمام متون UI، خطاها و گزارش‌ها باید **کاملاً فارسی، راست‌به‌چپ (`RTL`)** و با استاندارد فنی **چپ‌به‌راست (`LTR`)** برای کد اموال، سریال، IP، MAC و نود باشند.
> 3. پس از اعمال هر بخش، `npm run build` / تست‌های مربوطه و بررسی TypeScript (`tsc --noEmit`) انجام شود.

---

## اولویت ۱ (حیاتی): رفع باگ‌های بحرانی دسکتاپ و ناسازگاری کامل همگام‌سازی USB / JSON با موبایل

### ۱.۱. باگ بحرانی پاک‌شدن مشخصات سخت‌افزاری «تبلت و لپ‌تاپ» هنگام ذخیره (`sanitizeAssetByCategory`)
- **محل باگ:**
  - `src/utils/format.ts` (تابع `sanitizeAssetByCategory`، خطوط ۱۶۵ تا ۱۷۵، و تابع `buildAssetSpecSummary`، خطوط ۱۰۷ تا ۱۲۰)
  - `server.ts` (مسیرهای `POST /api/assets` و `PUT /api/assets/:id` و `server/syncEngine.ts` خطوط ۴۳۲ و ۴۹۳)
- **شرح باگ:** در `AssetsView.tsx` (حدود خط ۸۵۳) فیلدهای `cpuType`، `cpuSeries`، `ramSize` و `storageDetails` هم برای `کامپیوتر` و هم برای `تبلت و لپ‌تاپ` نمایش داده می‌شوند و `autoLearnAssetOptions` در `server.ts` (خط ۵۹۵) نیز این مقادیر را برای هر دو دسته یاد می‌گیرد؛ **اما** در `format.ts` خط ۱۶۵ شرط `if (!isComputer)` تنها `category === 'کامپیوتر'` را چک می‌کند و هنگام ذخیره یا Sync، تمام فیلدهای `cpuType`، `cpuSeries`، `ramSize` و `storageDetails` لپ‌تاپ‌ها و تبلت‌ها را با رشته خالی `''` پاک می‌کند! همچنین `buildAssetSpecSummary` برای `تبلت و لپ‌تاپ` مشخصات CPU/RAM/Storage را نمایش نمی‌دهد.
- **راه‌حل دقیق:**
  1. در `sanitizeAssetByCategory` (`src/utils/format.ts`):
     ```ts
     const isComputer = category === 'کامپیوتر';
     const isComputerFamily = isComputer || category === 'تبلت و لپ‌تاپ';
     const isCase = isComputer && out.computerType === 'کیس';

     if (!isComputerFamily) {
       out.cpuType = '';
       out.cpuSeries = '';
       out.ramSize = '';
       out.storageDetails = '';
       out.motherboard = '';
       out.caseName = '';
     } else if (!isCase) {
       out.motherboard = '';
       out.caseName = '';
     }
     if (isCase) {
       out.brand = '';
       out.model = '';
     }
     ```
  2. در `buildAssetSpecSummary` (`src/utils/format.ts`): شرط خط ۱۰۹ را از `if (asset.category === 'کامپیوتر')` به `if (asset.category === 'کامپیوتر' || asset.category === 'تبلت و لپ‌تاپ')` تغییر دهید (با حفظ نمایش برند/مدل برای لپ‌تاپ و کیس/مادربورد صرفاً برای کیس کامپیوتر).

### ۱.۲. ناسازگاری کامل پروتکل همگام‌سازی USB (ADB Bridge) و بسته JSON با موبایل
در حال حاضر ویندوز و اندروید اصلاً نمی‌توانند از طریق کابل USB با هم همگام‌سازی کنند و حتی در روش فایل MTP/JSON نیز باهم اختلاف ساختاری دارند:
- **محل‌های درگیر:**
  - `server.ts` (خطوط ۵۸-۷۳ و ۱۸۸۴-۱۹۹۸)
  - `server/syncEngine.ts` (خطوط ۴۷-۹۷۹)
  - `src/types/taminnet.ts`
- **تضادهای فعلی:**
  1. **پورت، هدر و آدرس‌های ADB:** دسکتاپ به پورت `18475` با هدر `X-Sync-Token` و مسیرهای `/api/v1/status`، `/api/v1/export` و `/api/v1/sync` وصل می‌شود؛ در حالی که نسخه فعلی موبایل روی پورت `8765` با هدر `x-taminnet-pin` و مسیرهای `/api/ping`، `/api/sync/export`، `/api/sync/merge` گوش می‌دهد.
  2. **کلیدهای JSON در بسته همگام‌سازی:** دسکتاپ کلیدهای `packageType: 'TAMIN_NET_USB_SYNC'`، `sourcePlatform: 'WINDOWS'`، `sourceDevice` می‌فرستد؛ موبایل کلیدهای `packageType: "taminnet_sync"`، `platform`، `deviceName` می‌خواند/می‌فرستد.
  3. **گم‌شدن `connectedAssetId` در `network_nodes` پس از Sync:** در `exportBranchSnapshot` (`syncEngine.ts` خطوط ۹۶-۱۰۲)، نه `connectedAssetId` و نه `connectedAssetCode` خروجی گرفته نمی‌شود؛ و در `mergeSyncPayload` (`syncEngine.ts` خطوط ۶۱۷ و ۶۴۹)، هنگام INSERT همیشه `connectedAssetId = null` گذاشته می‌شود و هنگام UPDATE اصلاً `connectedAssetId` با `assets.id` لینک نمی‌شود!
  4. **مقدار پیش‌فرض نامعتبر وضعیت تجهیز (`'فعال'`) در Sync:** در `syncEngine.ts` خطوط ۴۷۴ و ۵۷۴ اگر وضعیت ورودی خالی باشد `'فعال'` می‌گذارد در حالی که وضعیت استاندارد `'فعال - تحویل'` یا `'موجود در انبار'` است.
  5. **مقایسه تاریخ نادرست یا تفاوت سیاست‌ها:** موبایل `createdAt` شعبه/پرسنل را صادر نمی‌کند و `id`ها بین دو دیتابیس متفاوت است.

- **تغییرات الزامی در دسکتاپ:**
  1. **پشتیبانی دوطرفه در خواندن و ارسال بسته JSON (`syncEngine.ts`):**
     - در `exportFullSyncPackage`: جهت سازگاری کامل با هر دو نسخه، علاوه بر `packageType: 'TAMIN_NET_USB_SYNC'`, `sourcePlatform: 'WINDOWS'`, `sourceDevice`, دو فیلد کمکی `platform: 'windows'` و `deviceName: os.hostname() || 'Windows-PC'` را نیز در ریشه JSON قرار دهید.
     - در `mergeSyncPayload`: هنگام خواندن متادیتای بسته ورودی، هر دو کلید `(sourcePlatform || platform)` و `(sourceDevice || deviceName)` را بپذیرید.
  2. **لینک دقیق نود شبکه به اموال (`connectedAssetCode`):**
     - در `exportBranchSnapshot` (`syncEngine.ts` خطوط ۹۶-۱۰۲): ستون `connectedAssetCode` را با `LEFT JOIN assets` (یا کوئری مستقیم اگر در `network_nodes` اضافه شود یا از `assets` خوانده شود) روی هر آیتم `nodes[]` خروجی دهید:
       ```sql
       SELECT n.patchPanel, n.portNumber, n.nodeCode, n.status, n.connectedAssetId,
              COALESCE(a.assetCode, '') AS connectedAssetCode,
              n.connectedDeviceTitle, n.ipAddress, n.secondaryIpAddress,
              n.vlan, n.switchPort, n.locationOrUser, n.rackLocation
       FROM network_nodes n
       LEFT JOIN assets a ON a.id = n.connectedAssetId
       WHERE n.branchId = ?
       ORDER BY n.patchPanel, n.portNumber
       ```
     - در `mergeSyncPayload`: هنگام ادغام `nodes[]`، `connectedAssetId` را با استفاده از `incNode.connectedAssetCode` (جستجو در `assetByCode`) یا تطابق معکوس `assets` که `asset.networkNode === node.nodeCode` دارند، پیدا و ثبت کنید تا نود در دسکتاپ دوباره به تجهیز متصل شود.
  3. **کلاینت ADB در `server.ts`:**
     - پورت استاندارد را مطابق `TaminNet-Windows-Spec.md` روی `18475` نگه دارید (و در موبایل نیز پورت به `18475` اصلاح می‌شود)، **اما** برای تاب‌آوری بیشتر هنگام اتصال به موبایل:
       - همزمان هر دو هدر `'X-Sync-Token': pin` و `'X-TaminNet-Pin': pin` را بفرستید.
       - در `/api/sync/adb/ping` ابتدا `/api/v1/status` و در صورت `404`، `/api/ping` را نیز به‌عنوان fallback چک کنید.
       - در `/api/sync/adb/full-sync` اگر `/api/v1/export` یا `/api/v1/sync` پاسخ `404` داد، به‌ترتیب به `/api/sync/export` و `/api/sync/merge` fallback کنید و گزارش پاسخ را هم از `androidPushResult?.report` بخوانید.
     - در سرور محلی ویندوز (`POST /api/v1/sync` و `/api/sync/merge`): هر دو کلید `data` و `mergedPackage` را در صورت نیاز برگردانید یا سازگاری کامل با `SyncMergeReport` را حفظ کنید.
  4. **یکسان‌سازی منطق پاک‌سازی وضعیت و کلیدهای یکتا در `syncEngine.ts`:**
     - وضعیت پیش‌فرض در خطوط ۴۷۴ و ۵۷۴: به‌جای `'فعال'`، از `(incAsset.currentEmployeeName ? 'فعال - تحویل' : 'موجود در انبار')` استفاده کنید.
     - مقدار پیش‌فرض `rackLocation` در خط ۶۲۲: به‌جای `'رک شعبه اصلی'` از `'رک سوئیچ‌ها'` (مطابق اولویت اول `DEFAULT_CONFIG_OPTIONS`) استفاده کنید.
     - کلید ضدتکرار `asset_transfers` (خط ۹۰۲): با موبایل یکسان شود: `${normalizeAssetCode(t.assetCode)}|${t.transferDate}|${collapseSpaces(t.toLocation)}|${collapseSpaces(t.transferReason)}`.
     - نرمال‌سازی مقادیر `repairLocation` و `consumables.status` ورودی هنگام Merge:
       - `'ارسال به بیرون'` در `repairLocation` (اگر از دیتای قدیمی موبایل آمد) به `'برون‌سپاری'` یا استاندارد واحد نگاشت شود (بخش ۲.۲ را ببینید).
       - `'مصرف‌شده / اسقاط'` در `consumables.status` هنگام Merge به `'خراب / اسقاط'` نرمال شود.

### ۱.۳. یکسان‌سازی `itemGroup` در جدول `config_options`
- **محل باگ:** `server/database.ts` (خطوط ۲۶۱-۳۰۳) و `server/syncEngine.ts` (خط ۲۳۱) و `src/constants/branchPresets.ts`
- **شرح تضاد:**
  - دسکتاپ برای گزینه‌های عمومی (`JOB_ROLE`, `RACK`, `REPAIR_TYPE`, `REPAIR_VENDOR`, `TRANSFER_REASON`, `CONSUMABLE_CAT`, `CONSUMABLE_UNIT`) از `itemGroup = 'ALL'` استفاده می‌کند، در حالی که موبایل از `'GENERAL'` (و در یک جا به اشتباه `'عمومی'`) استفاده می‌کند!
  - دسکتاپ برای `OPT_MODEL` از فرمت با فاصله `'کامپیوتر | HP'` و زیرگروه شبکه `'سوئیچ | Cisco'` استفاده می‌کند، اما موبایل از بدون فاصله `'کامپیوتر|HP'` استفاده می‌کند!
- **راه‌حل در دسکتاپ (و هماهنگ با موبایل):**
  - **کلید استاندارد سراسری واحد:** `'ALL'` را به‌عنوان کلید رسمی کل پروژه حفظ کنید، **اما** در `syncEngine.ts` (خطوط ۲۲۹-۲۳۵) و هنگام خواندن/بازنشانی در `database.ts`:
    1. هنگام Merge در `syncEngine.ts`: اگر `opt.itemGroup` برابر `'GENERAL'` یا `'عمومی'` یا `''` بود (برای دسته‌های عمومی `JOB_ROLE`, `RACK`, `REPAIR_TYPE`, `REPAIR_VENDOR`, `TRANSFER_REASON`, `CONSUMABLE_CAT`, `CONSUMABLE_UNIT`)، قبل از `ensureConfigOption` آن را به `'ALL'` تبدیل کنید تا گزینه تکراری وارد دیتابیس نشود!
    2. برای `OPT_MODEL` هنگام Merge در `syncEngine.ts`: فرمت‌های بدون فاصله مثل `'کامپیوتر|HP'` را به `'کامپیوتر | HP'` نرمال کنید (اگر شامل `|` بود، اطراف `|` یک فاصله بگذارید: `g.split('|').map(s => s.trim()).join(' | ')`) و برای `'تجهیزات شبکه | <Brand>'` بررسی کنید اگر متعلق به زیرگروه خاص است یا به‌عنوان دسته نگه دارید تا مدل‌های سفارشی کاربر هنگام Sync گم نشوند.
    3. در `migrate` (`database.ts`): رکوردهای قدیمی با `itemGroup IN ('GENERAL', 'عمومی')` را به `'ALL'` تبدیل و موارد تکراری را پاک کنید (`DELETE OR IGNORE`).

---

## اولویت ۲: یکسان‌سازی کامل مدل داده، ثابت‌ها و منطق کسب‌وکار

### ۲.۱. یکسان‌سازی سمت‌های سازمانی (`JOB_ROLE`) و رفع تناقض متن UI
- **محل‌های درگیر:** `server/database.ts` (خطوط ۲۳۹-۲۶۰)، `src/utils/jobRoles.ts`، `src/views/PeopleUnitsView.tsx` (خطوط ۳۷۸، ۴۵۸، ۱۰۲۸)
- **مشکل:** در `database.ts` تعداد **۲۰ سمت استاندارد** seed می‌شود (`مسئول واحد فناوری اطلاعات`، `کارشناس فنی بیمه‌شدگان` و...)، ولی در `PeopleUnitsView.tsx` سه بار در متون UI عبارت **`«۱۸ سمت استاندارد»`** نوشته شده است! در مقابل، موبایل ۱۸ سمت بدون کلمه «واحد» دارد.
- **تصمیم واحد (استاندارد کامل‌تر دسکتاپ به عنوان مرجع):**
  - لیست ۲۰ سمت استاندارد دسکتاپ (`database.ts:239-260`) به‌عنوان لیست مرجع هر دو نسخه تثبیت شود (در دستورالعمل موبایل نیز همین ۲۰ سمت + گروه‌بندی واحدی اعمال می‌شود).
  - در `PeopleUnitsView.tsx` خطوط ۳۷۸، ۴۵۸ و ۱۰۲۸، عدد نادرست `۱۸ سمت استاندارد` به **`۲۰ سمت استاندارد`** (یا عدد داینامیک `${DEFAULT_JOB_ROLE_COUNT}`) اصلاح شود.

### ۲.۲. یکسان‌سازی واژگان، برچسب‌ها و وضعیت‌ها در دو نسخه
مقادیر زیر باید در دیتابیس، API، Sync و UI هر دو نسخه دقیقاً یکسان باشند:

| مفهوم | مقدار واحد مصوب (Canonical) | وضعیت فعلی دسکتاپ | اقدام دسکتاپ |
|---|---|---|---|
| **وضعیت کالای مصرفی (اسقاط)** | `'خراب / اسقاط'` | `'خراب / اسقاط'` ✅ | در `syncEngine.ts` مقدار `'مصرف‌شده / اسقاط'` از بک‌آپ قدیمی را نیز هنگام ورود به `'خراب / اسقاط'` تبدیل کنید. |
| **نام مبدأ/مقصد انبار در تاریخچه مصرفی** | `'انبار فناوری اطلاعات'` | `'انبار فناوری اطلاعات'` ✅ | حفظ شود؛ هنگام Sync اگر `'انبار IT'` آمد در نمایش/مقایسه هماهنگ باشد. |
| **محل تعمیر (`repairLocation`)** | `['درون‌سازمانی', 'برون‌سپاری']` | `['درون‌سازمانی', 'برون‌سپاری']` ✅ | در `syncEngine.ts` مقادیر `'ارسال به بیرون'` یا `'در شعبه'` از فایل قدیمی به `'درون‌سازمانی'`/`'برون‌سپاری'` نگاشت شوند. |
| **وضعیت تیکت تعمیراتی** | `['در انتظار تعمیر', 'در حال تعمیر', 'تکمیل شده']` | ۳ وضعیت ✅ | حفظ شود (`database.ts` از قبل `'ارسال به بیرون'` را مهاجرت می‌دهد). |
| **وضعیت نود شبکه (`network_nodes.status`)** | `idle`, `active`, `reserved`, `faulty` | ۴ وضعیت ✅ | حفظ شود (موبایل به این ۴ وضعیت ارتقا می‌یابد). |
| **رک پیش‌فرض شبکه** | `'رک سوئیچ‌ها'` | `'رک سوئیچ‌ها'` (به جز `syncEngine.ts:622`) | خط ۶۲۲ در `syncEngine.ts` را به `'رک سوئیچ‌ها'` اصلاح کنید. |
| **نام‌گذاری خودکار ماوس و کیبورد** | `[category, brand, model, connectionType]` یا `[category, connectionType, brand]` یکسان | `server.ts:1129` شامل `model` است، اما `ConsumablesView.tsx:478` مدل را جا می‌اندازد! | **رفع باگ دسکتاپ:** در `ConsumablesView.tsx` (خط ۴۷۶-۴۸۴) `itemForm.model` را هم به پیش‌نمایش `computedName` اضافه کنید تا با `server.ts` و موبایل یکی باشد. |

### ۲.۳. رفع باگ‌های حذف و ویرایش زنجیره‌ای در `server.ts` و `ConsumablesView.tsx`
1. **حذف همکار (`DELETE /api/employees/:id` — `server.ts` خط ۴۰۱):**
   - هنگام حذف یک همکار، علاوه بر `assets`، `asset_transfers` و `network_nodes`، حتماً ستون `consumables.currentEmployeeId = NULL` را نیز برای قطعات مصرفی در اختیار آن همکار پاک کنید (و در `PUT /api/employees/:id` علاوه بر `assets.currentEmployeeName`، اگر `fullName` تغییر کرد، `consumables.currentEmployeeName` و `consumable_issues` یا نمایش نام در نودهای مرتبط را هم هماهنگ نگه دارید).
2. **ویرایش قطعه مصرفی (`PUT /api/consumables/:id` — `server.ts` خط ۱۲۷۸):**
   - مانند `POST /api/consumables` (خط ۱۲۰۱)، هنگام ویرایش نیز `if (category) ensureConfigOption('CONSUMABLE_CAT', 'ALL', category);` را اجرا کنید تا دسته‌های سفارشی هنگام ویرایش هم خودآموز شوند.
3. **باگ برچسب اشتباه در داشبورد (`DashboardView.tsx` خط ۲۳۵ و `server.ts` KPI):**
   - در `server.ts` متغیر `lowStockConsumables` عملاً تعداد اقلام مصرفی `'موجود در انبار'` را می‌شمارد (در حالی که UI آن را «موجود در انبار مصرفی» نمایش می‌دهد).
   - برای تطابق دقیق با موبایل: فیلد `inStockConsumables` را صریحاً برای «موجود در انبار مصرفی» برگردانید (یا `lowStockConsumables` را مطابق واقعیت موجودی صفر/کم یا اقلام خراب/نیازمند تأمین تعریف کنید تا نام فیلد و UI هر دو دقیق و بدون تناقض باشند).
4. **پشتیبان‌گیری یک‌کلیک همگام (`SyncView.tsx` و `TopBar`):**
   - دسکتاپ امکان دانلود فایل Sync کل شعب (`TaminNet-Sync.json`) و خروجی تک‌شعبه دارد؛ مطمئن شوید دکمه خروجی JSON تک‌شعبه در کنار همگام‌سازی کامل در `SyncView.tsx` و `BranchesView.tsx` به‌وضوح در دسترس است و ساختار JSON آن دقیقاً منطبق بر بخش ۱.۲ باشد.

---

## اولویت ۳: افزودن قابلیت‌های موجود در موبایل به دسکتاپ (Feature Parity)

موارد زیر در نسخه موبایل وجود دارند و باید به نسخه دسکتاپ اضافه شوند:

### ۳.۱. دکمه «تکثیر سریع تجهیز» (Duplicate / Quick Clone) در صفحه اموال (`AssetsView.tsx`)
- **معادل موبایل:** `AssetCatalogScreen.kt` (خطوط ۳۴۷-۳۶۰)
- **نیازمندی دقیق:**
  - در جدول/کارت‌های صفحه `AssetsView.tsx`، در ستون عملیات هر ردیف (کنار انتقال، صورتجلسه، تاریخچه، ویرایش، حذف)، یک دکمه آیکون جدید با عنوان **`«تکثیر سریع تجهیز»`** (مثلاً آیکون `Copy` از `lucide-react`) اضافه کنید.
  - با کلیک روی این دکمه، مودال «ثبت تجهیز جدید» (`editingId = null`) باز شود به‌طوری که:
    - تمام مشخصات فنی و دسته‌بندی (`category`, `computerType`, `brand`, `model`, `cpuType`, `cpuSeries`, `ramSize`, `storageDetails`, `motherboard`, `caseName`, `screenSize`, `powerRating`, `notes`) از تجهیز مبدا کپی شوند.
    - **فیلدهای یکتا و انتسابی حتماً پاک شوند:**
      - `assetCode`: پیش‌فرض `${branch.branchCode}/`
      - `serialNumber = ''`
      - `networkNode = ''`
      - `ipAddress = ''`
      - `secondaryIpAddress = ''`
      - `macAddress = ''`
      - `voipExtension = ''`
      - `isNetworkEnabled = 0` (یا مطابق پیش‌فرض شبکه دسته ولی با IP و نود خالی)
      - `status = 'موجود در انبار'`
      - `currentEmployeeId = null`, `currentEmployeeName = ''`

### ۳.۲. دکمه‌های تغییر وضعیت سریع ۱-کلیکی روی تیکت‌های تعمیراتی (`MaintenanceView.tsx`)
- **معادل موبایل:** `MaintenanceScreen.kt` (کارت تیکت)
- **نیازمندی دقیق:**
  - روی کارت/ردیف هر تیکت باز در `MaintenanceView.tsx` (علاوه بر دکمه ویرایش)، دکمه‌های عملیات سریع متناسب با وضعیت فعلی قرار دهید:
    - اگر وضعیت `'در انتظار تعمیر'` است: دکمه سریع **`«شروع تعمیر»`** (تغییر فوری به `'در حال تعمیر'`).
    - اگر وضعیت `'در انتظار تعمیر'` یا `'در حال تعمیر'` است: دکمه سریع **`«تکمیل و تحویل»`** (تغییر به `'تکمیل شده'`، ثبت `returnDate = Date.now()` و بازگرداندن خودکار وضعیت تجهیز متصل به `'فعال - تحویل'` یا `'موجود در انبار'`).

### ۳.۳. خروجی اکسل «سوابق قطعات مصرفی همکار» مستقیم از پروفایل همکار (`PeopleUnitsView.tsx`)
- **معادل موبایل:** `EmployeesScreen.kt`
- **نیازمندی دقیق:**
  - در پنجره جزئیات / پروفایل همکار در `PeopleUnitsView.tsx` (جایی که فهرست اموال همکار و دکمه «صدور صورتجلسه تحویل اموال» نمایش داده می‌شود):
    1. بخش **«قطعات مصرفی تحویل‌شده به همکار»** را نیز (از `consumables` و `consumable_issues` مرتبط با `employeeId`) نمایش دهید.
    2. دکمه **`«خروجی اکسل اقلام مصرفی همکار»`** را در کنار دکمه صورتجلسه اموال اضافه کنید (متصل به `/api/reports/consumable-issues-excel` فیلترشده برای آن همکار).

### ۳.۴. کنترل «ایجاد ۱۶ واحد استاندارد» در فرم ساخت شعبه جدید (`BranchesView.tsx` و `InitialSetupView.tsx`)
- **معادل موبایل:** `BranchOnboardingScreen.kt` و `BranchSwitcherDialog.kt`
- **نیازمندی دقیق:**
  - در فرم ایجاد شعبه جدید (`BranchesView.tsx`) یک کلید/چک‌باکس اختیاری **`«ایجاد ۱۶ واحد استاندارد شعبه»`** (پیش‌فرض روشن / `true`) اضافه کنید و در `POST /api/branches` مقدار `seedStandardLocations` را دریافت و رعایت نمایید (و ۶ پچ‌پنل A..F همیشه ایجاد شوند).

### ۳.۵. تاریخچه نقل‌وانتقال‌های اخیر در داشبورد (`DashboardView.tsx`) و تایم‌لاین یکپارچه در جزئیات تجهیز
- **نیازمندی دقیق:**
  1. در `DashboardView.tsx` (علاوه بر تیکت‌های اخیر)، بخش مختصر **`«آخرین نقل‌وانتقال‌های اموال»`** (۵ مورد آخر از `asset_transfers`) اضافه شود تا مدیر IT در یک نگاه آخرین جابجایی‌ها را نیز مانند موبایل ببیند.
  2. در مودال جزئیات/تاریخچه تجهیز در `AssetsView.tsx`، علاوه بر تایم‌لاین `asset_transfers`، **تایم‌لاین تیکت‌ها و لاگ‌های سرویس و نگهداری (`maintenance_tickets` و `maintenance_logs`)** آن تجهیز + امکان ثبت سریع یک **`لاگ سرویس دوره‌ای`** مستقیم از همان پنجره (مانند `AssetDetailAndTimelineDialog.kt` در موبایل) اضافه شود.
  3. امکان **دریافت فایل نمونه CSV علاوه بر XLSX** یا سازگاری ورود CSV در بخش پرسنل (در کنار XLSX عالی فعلی) اضافه شود تا اگر فایلی از موبایل یا اتوماسیون با فرمت CSV خروجی گرفته شد، دسکتاپ هم بتواند ایمپورت کند.

### ۳.۶. رفع سایر موارد ریز در UI و تجربه کاربری دسکتاپ
- **جستجوی فوری با بارکدخوان USB (HID):** در بالای صفحه `AssetsView.tsx` و `ConsumablesView.tsx` یک میانبر کیبورد یا دکمه «اسکن بارکد» (فوکوس فوری روی کادر جستجو و پاک‌سازی/آماده‌سازی برای خوانش بارکدخوان تفنگی USB و بازکردن نتیجه یکتا با Enter) اضافه کنید تا معادل اسکنر بالای صفحه در موبایل کامل باشد.
- **اصلاح کارت هشدارها در داشبورد (`DashboardView.tsx`):** نمایش خلاصه عملیاتی در یک بنر واضح بالای داشبورد شامل تعداد تیکت‌های باز، تداخل‌های IP (با لینک مستقیم به صفحه شبکه) و وضعیت قطعات خراب/انبار.

---

## اولویت ۴: هم‌ترازی خروجی‌های اکسل (`.xlsx`) بین دسکتاپ و موبایل

در حال حاضر ستون‌های گزارش‌های اکسل دسکتاپ (`server/excelService.ts`) و موبایل (`utils/ExcelExportHelper.kt`) تفاوت‌هایی دارند:
1. **گزارش فهرست اموال:** مطمئن شوید هر دو نسخه دقیقاً این ستون‌ها را با فونت `B Nazanin` / `Tahoma`، تنظیم چاپ A4 و `RTL` تولید کنند:
   - در حالت عادی: ردیف، کد اموال، دسته، زیرگروه، برند / نام کیس، مدل / مادربورد، شماره سریال، مشخصات فنی، واحد استقرار، تحویل‌گیرنده، نود شبکه، آدرس IP، MAC، داخلی VoIP، وضعیت فعلی، تاریخ تحویل/ثبت، توضیحات (در دسکتاپ اگر ستون‌ها ادغام شده بودند، با فرمت توافقی و خوانا — ترجیحاً تک‌ستونی یا هم‌راستا با جدول موبایل هماهنگ شود تا در هر دو نسخه خروجی یکسان داشته باشید).
   - در حالت `hasDualIp`: دو ستون تفکیکی **`آدرس IP اول`** و **`آدرس IP دوم`**.
2. **گزارش قطعات مصرفی (`Consumables`):** ستون‌های برند، مدل، نوع اتصال، سریال، چاپگرهای سازگار، وضعیت فعلی، تحویل‌گیرنده، **واحد استقرار**، تجهیز مرتبط و **تاریخ آخرین تغییر** هم در دسکتاپ و هم در موبایل حضور داشته باشند.
3. **صورت‌جلسه تحویل اموال:** نمایش هر دو IP با جداکننده ` / ` در صورت وجود IP دوم + کادر سه‌امضایی رسمی در پایین فرم (`تحویل‌گیرنده`، `مسئول فناوری اطلاعات شعبه`، `تأیید ریاست / معاونت شعبه`).

---

## چک‌لیست تست و راستی‌آزمایی پایانی دسکتاپ (`QA Checklist`)
پس از اعمال تغییرات بالا، موارد زیر را تست کنید:
1. **تست تبلت و لپ‌تاپ:** یک لپ‌تاپ با CPU `Core i5`، `RAM 16 GB` و `512GB SSD` ثبت و ویرایش کنید؛ صفحه را Refresh کنید و مطمئن شوید مقادیر سخت‌افزاری پاک نشده‌اند و در خلاصه جدول هم نمایش داده می‌شوند.
2. **تست Sync واقعی با موبایل (USB ADB و فایل JSON):**
   - از موبایل نسخه اصلاح‌شده یک بسته Sync بگیرید و در دسکتاپ Merge کنید (و بالعکس از طریق کابل USB روی پورت `18475` و PIN).
   - بررسی کنید هیچ `ConfigOption` تکراری تحت `'GENERAL'` و `'ALL'` ایجاد نشده باشد.
   - بررسی کنید `network_nodes.connectedAssetId` و `connectedDeviceTitle` بعد از Sync همچنان به تجهیز متناظر لینک باشد و IP دوم برای تجهیزات ویندوزی بدون حذف منتقل شود.
   - بررسی کنید قطعه‌های مصرفی سریال‌دار و تایم‌لاین گردش آن‌ها عیناً بین هر دو دستگاه منتقل شوند.
3. **تست حذف همکار:** همکاری را که یک ماوس یا کارتریج تحویل گرفته حذف کنید و مطمئن شوید `consumables.currentEmployeeId` یتیم باقی نمی‌ماند.
4. **تست کلون و تیکت سریع:** دکمه تکثیر سریع تجهیز (بدون کپی‌شدن IP/MAC/نود/سریال/کد اموال) و دکمه‌های ۱-کلیکی تغییر وضعیت تیکت را آزمایش کنید.
5. **تست بیلد:** اجرای `npm run build` بدون خطای TypeScript و Vite.
