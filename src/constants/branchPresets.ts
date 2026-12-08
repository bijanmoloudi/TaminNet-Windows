/**
 * Single Source of Truth for TaminNet v1.6 Quick-Select Presets
 * Aligned across Windows Desktop & Android Mobile v1.6
 */

export const IP_PREFIX_PRESETS = [
  '172.31.11.',
  '172.31.12.',
  '172.31.13.',
  '172.31.14.',
  '172.31.15.',
  '172.31.16.',
  '172.31.17.',
  '172.31.18.',
  '172.31.19.',
  '172.31.20.',
  '172.31.',
] as const;

export const FLOOR_PRESETS = [
  'همکف',
  'طبقه اول',
  'طبقه دوم',
  'طبقه سوم',
  'طبقه چهارم',
  'منفی یک',
  'ساختمان الحاقی',
] as const;

export const BUILDING_PRESETS = [
  'ساختمان مرکزی',
  'ساختمان الحاقی',
  'ساختمان بایگانی',
  'واحد کارگزاری',
] as const;

export const DEFAULT_RACK_PRESETS = [
  'رک شعبه اصلی',
  'رک سوئیچ‌ها',
  'رک شعبه ادغامی',
  'رک دوربین نظارتی',
] as const;

export const SUBTYPES_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': ['کیس', 'مینی‌کیس', 'آل‌این‌وان', 'تین‌کلاینت', 'سرور'],
  'چاپگر': ['لیزری تک‌کاره', 'چندکاره', 'سوزنی', 'لیبل/فیش‌پرینتر'],
  'اسکنر': ['فیدردار پرسرعت', 'تخت', 'پاسپورت/کارت'],
  'تجهیزات شبکه': [
    'سوئیچ',
    'روتر',
    'سرور',
    'مودم',
    'ذخیره‌ساز NAS',
    'ویپ Gateway',
    'KVM سوییچ',
    'رک',
  ],
  'UPS': ['آنلاین', 'لاین‌اینترکتیو', 'کابینت باتری'],
  'تبلت و لپ‌تاپ': ['لپ‌تاپ', 'تبلت'],
};

export function getSubTypesForCategory(category: string): readonly string[] {
  if (category === 'یو‌پی‌اس') return SUBTYPES_BY_CATEGORY['UPS'];
  return SUBTYPES_BY_CATEGORY[category] || [];
}

/**
 * Curated brand lists per category (v1.6).
 */
export const BRANDS_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'مانیتور': ['Samsung', 'LG', 'MSI', 'Univo'],
  'چاپگر': ['HP', 'G&B', 'Gplus'],
  'اسکنر': ['Kodak', 'Avision'],
  'تلفن VoIP': ['Yealink', 'Fanvil'],
  'فکس': ['Canon'],
  'UPS': ['Faratel', 'APC', 'Pernik', 'Hazhir Sanat', 'Alef-Ba', 'Master'],
  'تجهیزات شبکه': [
    'Cisco',
    'HP Aruba',
    'MikroTik',
    'D-Link',
    'TP-Link',
    'Ubiquiti',
    'HP',
    'HPE',
    'Dell',
    'Lenovo',
    'Supermicro',
    'Huawei',
    'UTel',
    'Zyxel',
    'QNAP',
    'Synology',
    'WD',
    'Asustor',
    'Grandstream',
    'NewRock',
    'Dinstar',
    'Yeastar',
    'Sangoma',
    'ATEN',
    'TRENDnet',
    'UGREEN',
    'HPix',
    'Kaveh',
    'Nexans',
  ],
  'تبلت و لپ‌تاپ': ['Lenovo', 'HP', 'Asus', 'Dell', 'Samsung', 'Acer', 'Apple', 'Microsoft'],
  'سایر': ['HP', 'Samsung', 'LG', 'Sony', 'Hikvision', 'Dahua'],
  'ماوس': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech'],
  'کیبورد': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech'],
};

/**
 * Subtype-specific brand lists (ThinClient/Case/Server + 8 Network subtypes).
 */
export const BRANDS_BY_SUBTYPE: Record<string, readonly string[]> = {
  'کامپیوتر | تین‌کلاینت': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | مینی‌کیس': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | آل‌این‌وان': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | کیس': ['Green', 'Awest'],
  'کامپیوتر | سرور': ['HP'],
  'تجهیزات شبکه | سوئیچ': ['Cisco', 'HP Aruba', 'MikroTik', 'D-Link', 'TP-Link', 'Ubiquiti'],
  'تجهیزات شبکه | روتر': ['MikroTik', 'Cisco', 'Ubiquiti', 'TP-Link', 'D-Link'],
  'تجهیزات شبکه | سرور': ['HP'],
  'تجهیزات شبکه | مودم': ['D-Link', 'TP-Link', 'Huawei', 'UTel', 'Cisco', 'Zyxel'],
  'تجهیزات شبکه | ذخیره‌ساز NAS': ['QNAP', 'Synology', 'WD', 'Asustor'],
  'تجهیزات شبکه | ویپ Gateway': ['Grandstream', 'NewRock', 'Dinstar', 'Yeastar', 'Cisco', 'Sangoma'],
  'تجهیزات شبکه | KVM سوییچ': ['ATEN', 'D-Link', 'TP-Link', 'TRENDnet', 'UGREEN'],
  'تجهیزات شبکه | رک': ['HPix', 'Kaveh', 'Nexans'],
};

/**
 * Curated models keyed by "<category> | <brand>" or "<subType> | <brand>" (v1.6).
 */
export const MODELS_BY_GROUP: Record<string, readonly string[]> = {
  // Thin Clients / Computers
  'کامپیوتر | Master Tech': ['MP500', 'MP600'],
  'کامپیوتر | SimAva': ['E850', 'F810', 'M810'],
  'کامپیوتر | ThinAva': ['J1900'],
  'کامپیوتر | Hatron': ['Compact', 'Spark'],
  'کامپیوتر | HST': [],
  'کامپیوتر | Univo': ['U3160', 'UR1H610', 'UR1K3500S'],

  // Cases
  'کیس | Green': ['Ava Plus'],
  'کیس | Awest': [],

  // Servers (isolated from Thin Clients)
  'سرور | HP': ['ProLiant G5', 'ProLiant G8'],

  // Monitors (sorted cleanly)
  'مانیتور | Samsung': [
    'N1750',
    'E1945 NX Plus',
    'S20B315B Plus',
    'S20C325B Plus',
    'S20H315B Plus',
  ],
  'مانیتور | LG': [
    '1750',
    '1752',
    '1752S',
    '1755S',
    '20MP38HB',
    '20MP48A',
    '22MK400H',
  ],
  'مانیتور | MSI': [
    'G244F (3BB4)',
    'MD2412P (3PA5)',
    'PRO MP251 (3PC2)',
    'PRO MP252 (3PC4)',
  ],
  'مانیتور | Univo': ['UM2421'],

  // Printers (sorted cleanly)
  'چاپگر | HP': [
    'LaserJet P2014',
    'LaserJet P2015',
    'LaserJet P2015d',
    'LaserJet P2035',
    'LaserJet P2055',
    'LaserJet P2055d',
    'LaserJet Pro 400 (M401dn)',
    'LaserJet Pro M402dn',
    'LaserJet Pro M501',
  ],
  'چاپگر | G&B': ['1402DN'],
  'چاپگر | Gplus': ['G123DN'],

  // Scanners (sorted cleanly)
  'اسکنر | Kodak': ['i2600', 'i2620'],
  'اسکنر | Avision': ['AD230', 'AD240', 'AD250', 'AD340', 'AD345', 'AD545', 'AD570', 'AV332U'],

  // VoIP Phones (sorted cleanly)
  'تلفن VoIP | Yealink': ['T19', 'T21E2', 'T21P E2', 'T30', 'T31'],
  'تلفن VoIP | Fanvil': ['X3SG Lite'],

  // Fax
  'فکس | Canon': ['MF4870dn'],

  // UPS
  'UPS | Faratel': ['SDC1000', 'SDC1500', 'SDC2000', 'DSS3000', 'SST1000', 'SP650'],
  'UPS | APC': ['Back-UPS 1100VA', 'Back-UPS 1400VA', 'Smart-UPS 1500VA', 'Smart-UPS 3000VA'],
  'UPS | Pernik': ['PR1000', 'PR1500', 'PR2000', 'PR3000 Online'],
  'UPS | Hazhir Sanat': ['HS-1000', 'HS-2000', 'HS-3000 Online'],
  'UPS | Alef-Ba': ['AB-1000', 'AB-2000', 'AB-3000'],

  // Network Equipment by SubType + Brand
  'سوئیچ | Cisco': ['Catalyst 2960-X 24P', 'Catalyst 2960-X 48P', 'Catalyst 9200L-24P', 'SG350-28'],
  'سوئیچ | HP Aruba': ['Aruba 2530-24G', 'Aruba 2930F-24G', 'Instant On 1930 24G'],
  'سوئیچ | MikroTik': ['CRS326-24G-2S+', 'CRS328-24P-4S+'],
  'سوئیچ | D-Link': ['DGS-1210-28', 'DGS-1024D', 'DES-1024D'],
  'سوئیچ | TP-Link': ['TL-SG1024D', 'TL-SG1016D', 'TL-SG2428P'],
  'سوئیچ | Ubiquiti': ['UniFi Switch 24'],

  'روتر | MikroTik': ['RB2011UiAS-RM', 'RB3011UiAS-RM', 'hEX RB750Gr3', 'CCR1009', 'CCR2004-16G-2S+'],
  'روتر | Cisco': ['ISR 4321', 'ISR 1100', 'RV340'],
  'روتر | Ubiquiti': ['EdgeRouter X', 'EdgeRouter 4'],
  'روتر | TP-Link': ['ER605', 'ER7206'],
  'روتر | D-Link': ['DSR-250N', 'DSR-500'],

  'مودم | D-Link': ['DSL-2740U', 'DSL-2750U', 'DSL-224', 'DWR-921 4G'],
  'مودم | TP-Link': ['TD-W8961N', 'TD-W9960 VDSL', 'Archer VR300', 'TL-MR6400 4G'],
  'مودم | Huawei': ['B315s 4G', 'B535 4G', 'HG8245H', 'E5577'],
  'مودم | UTel': ['V304F VDSL', 'A304', 'L443 4G'],
  'مودم | Cisco': ['887VA', '897VA'],
  'مودم | Zyxel': ['VMG1312-T20B', 'AMG1202', 'LTE3301'],

  'ذخیره‌ساز NAS | QNAP': ['TS-233', 'TS-431P3', 'TS-453D', 'TS-464', 'TS-664', 'TS-873A'],
  'ذخیره‌ساز NAS | Synology': ['DS220+', 'DS224+', 'DS423+', 'DS920+', 'DS923+', 'RS822+'],
  'ذخیره‌ساز NAS | WD': ['My Cloud EX2 Ultra', 'My Cloud PR4100', 'My Cloud EX4100'],
  'ذخیره‌ساز NAS | Asustor': ['Drivestor 2 AS1102T', 'Lockerstor 4 AS6604T', 'Nimbustor 4 AS5304T'],

  'ویپ Gateway | Grandstream': ['GXW4104 4-FXO', 'GXW4108 8-FXO', 'GXW4216 16-FXS', 'HT814', 'HT818'],
  'ویپ Gateway | NewRock': ['MX8G', 'MX60E', 'OM20G', 'HX4G'],
  'ویپ Gateway | Dinstar': ['DAG1000-4O', 'DAG1000-8O', 'DAG2000-16S', 'DAG2000-24S'],
  'ویپ Gateway | Yeastar': ['TA410 4-FXO', 'TA810 8-FXO', 'TA800 8-FXS', 'TG400'],
  'ویپ Gateway | Cisco': ['VG204XM', 'VG224', 'SPA8000'],
  'ویپ Gateway | Sangoma': ['Vega 60G 4-FXO', 'Vega 60G 8-FXO', 'Vega 100G'],

  'KVM سوییچ | ATEN': ['CS1308 8-Port', 'CS1316 16-Port', 'CS1708A', 'CL1008M Rack LCD', 'CS62US'],
  'KVM سوییچ | D-Link': ['KVM-440 8-Port', 'KVM-450 16-Port', 'KVM-221'],
  'KVM سوییچ | TP-Link': ['TL-KVM202', 'TL-KVM402'],
  'KVM سوییچ | TRENDnet': ['TK-803R 8-Port', 'TK-1603R 16-Port', 'TK-207K'],
  'KVM سوییچ | UGREEN': ['CM206', 'CM194', 'CM293'],

  'رک | HPix': ['Rack 42U', 'Rack 27U', 'Rack 12U Wall', 'Rack 9U Wall'],
  'رک | Kaveh': ['Rack 42U', 'Rack 27U', 'Rack 12U'],
  'رک | Nexans': ['Rack 42U', 'Rack 24U', 'Rack 9U'],

  // Tablet & Laptop
  'تبلت و لپ‌تاپ | Lenovo': ['ThinkPad E14', 'ThinkPad E15', 'ThinkPad T14', 'IdeaPad 3', 'V15 G3'],
  'تبلت و لپ‌تاپ | HP': ['ProBook 450 G8', 'ProBook 450 G9', 'EliteBook 840 G8', '250 G8'],
  'تبلت و لپ‌تاپ | Asus': ['ExpertBook B1', 'VivoBook 15', 'ZenBook 14'],
  'تبلت و لپ‌تاپ | Dell': ['Latitude 3520', 'Latitude 5420', 'Vostro 3510'],
  'تبلت و لپ‌تاپ | Samsung': ['Galaxy Tab A8', 'Galaxy Tab S9 FE', 'Galaxy Tab Active4 Pro'],
  'تبلت و لپ‌تاپ | Acer': ['Aspire 5', 'TravelMate P2', 'Extensa 15'],

  // Cartridges matched directly to the branch's exact printers & Canon MF4870dn fax (v1.6)
  'کارتریج': [
    'HP 05A (CE505A)',
    'HP 05X (CE505X)',
    'HP 26A (CF226A)',
    'HP 26X (CF226X)',
    'HP 53A (Q7553A)',
    'HP 53X (Q7553X)',
    'HP 80A (CF280A)',
    'HP 80X (CF280X)',
    'HP 87A (CF287A)',
    'HP 87X (CF287X)',
    'G&B T402',
    'Gplus G23',
    'Canon 728',
  ],
};

/**
 * Maps each standard cartridge model to its exact compatible branch printers/fax.
 */
export const CARTRIDGE_COMPATIBLE_PRINTERS: Record<string, readonly string[]> = {
  'HP 05A (CE505A)': ['HP LaserJet P2035', 'HP LaserJet P2055', 'HP LaserJet P2055d'],
  'HP 05X (CE505X)': ['HP LaserJet P2055', 'HP LaserJet P2055d'],
  'HP 26A (CF226A)': ['HP LaserJet Pro M402dn'],
  'HP 26X (CF226X)': ['HP LaserJet Pro M402dn'],
  'HP 53A (Q7553A)': ['HP LaserJet P2014', 'HP LaserJet P2015', 'HP LaserJet P2015d'],
  'HP 53X (Q7553X)': ['HP LaserJet P2015', 'HP LaserJet P2015d'],
  'HP 80A (CF280A)': ['HP LaserJet Pro 400 (M401dn)'],
  'HP 80X (CF280X)': ['HP LaserJet Pro 400 (M401dn)'],
  'HP 87A (CF287A)': ['HP LaserJet Pro M501'],
  'HP 87X (CF287X)': ['HP LaserJet Pro M501'],
  'G&B T402': ['G&B 1402DN'],
  'Gplus G23': ['Gplus G123DN'],
  'Canon 728': ['Canon MF4870dn'],
};

export const HARDWARE_PRESETS: Record<string, readonly string[]> = {
  // User / Client Systems (based on Yazd branch fleet)
  CPU_TYPE: [
    'Intel Celeron J1900',
    'Intel Celeron J3160',
    'Intel Pentium G645',
    'Intel Pentium G2030',
    'Intel Core i3-3210',
    'Intel Core i3-5005U',
    'Intel Core i5-7400',
    'Intel Core i3-9100',
    'Intel Core i3-12100',
    'Intel Core i5-12400',
    'Intel Core i5-1335U',
    'Intel Core i5-13400',
    'Intel Core i5-14400',
  ],
  CPU_SERIES: [
    'J-Series (Thin Client)',
    'Gen 2',
    'Gen 3',
    'Gen 5',
    'Gen 7',
    'Gen 9',
    'Gen 12',
    'Gen 13',
    'Gen 14',
  ],
  RAM_SIZE: ['2 GB', '4 GB', '8 GB', '16 GB', '32 GB'],
  STORAGE: [
    '60GB SSD',
    '120GB SSD',
    '128GB SSD',
    '256GB SSD',
    '512GB SSD',
    '1TB SSD',
    '500GB HDD',
    '1TB HDD',
    '256GB SSD + 1TB HDD',
    '512GB SSD + 1TB HDD',
  ],
  MOTHERBOARD: [
    'ASUS PRIME H610T2-CSM D4',
    'ASUS PRIME H610T5-CSM D4',
    'ASUS PRIME H310T2 R2.0',
    'ASUS PRIME B760M-A',
    'ASUS PRIME B760M-K',
    'ASUS PRIME Z270-A',
    'ASUS H61-PLUS',
    'ASUS P8H61/USB3 R2.0',
    'ASUS J1900I-C',
    'Gigabyte H610M H V2 DDR4',
    'JETWAY NLBT-I Series',
    'ECS BSWI-D',
    'sharevdi HK-BDW01',
    'AMI Aptio CRB',
  ],

  // Server Systems (HP ProLiant G5 & HP ProLiant G8 & Virtual Servers)
  SERVER_CPU_TYPE: [
    'Intel Xeon E5420',
    'Intel Xeon E5450',
    'Intel Xeon X5460',
    'Intel Xeon E5-2620',
    'Intel Xeon E5-2620 v2',
    'Intel Xeon E5-2640 v2',
    'Intel Xeon E5-2650',
    'Intel Xeon E5-2650 v2',
    'Intel Xeon E5-2670 v2',
  ],
  SERVER_CPU_SERIES: [
    'Xeon 5400 (G5)',
    'Xeon E5 v1 (G8)',
    'Xeon E5 v2 (G8)',
  ],
  SERVER_RAM_SIZE: [
    '8 GB ECC',
    '16 GB ECC',
    '32 GB ECC',
    '64 GB ECC',
    '128 GB ECC',
  ],
  SERVER_STORAGE: [
    '300GB SAS',
    '600GB SAS',
    '900GB SAS',
    '1.2TB SAS',
    '2TB SAS',
    '256GB SSD',
    '512GB SSD',
    '1TB SSD',
  ],
  SERVER_MOTHERBOARD: [
    'HP ProLiant G5 System Board',
    'HP ProLiant G8 System Board',
    'Intel 440BX Desktop Reference Platform',
  ],

  CASE_NAME: [
    'Green Ava Plus',
    'Awest',
  ],
  MONITOR_SIZE: ['17"', '19"', '20"', '22"', '24"'],
  UPS_RATING: ['650VA', '1000VA', '1500VA', '2000VA', '3000VA', '6KVA', '10KVA'],
};

export const COMMON_FAULTS_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': [
    'روشن نمی‌شود / خرابی پاور',
    'کندی شدید سیستم و نیاز به نصب مجدد ویندوز',
    'صفحه آبی و خطای رم/هارد',
    'عدم نمایش تصویر و خرابی مادربورد/گرافیک',
    'قطعی ارتباط شبکه و سامانه متمرکز',
    'سرویس دوره‌ای، گردگیری و تعویض خمیر سیلیکون',
  ],
  'تبلت و لپ‌تاپ': [
    'روشن نمی‌شود / خرابی پاور',
    'کندی شدید سیستم و نیاز به نصب مجدد ویندوز',
    'صفحه آبی و خطای رم/هارد',
    'عدم نمایش تصویر و خرابی مادربورد/گرافیک',
    'قطعی ارتباط شبکه و سامانه متمرکز',
    'سرویس دوره‌ای، گردگیری و تعویض خمیر سیلیکون',
  ],
  'چاپگر': [
    'گیر کردن مکرر کاغذ',
    'کمرنگ چاپ کردن / نیاز به شارژ کارتریج',
    'خط سیاه عمودی روی برگه و خرابی درام/فیوزر',
    'عدم شناسایی در شبکه شعبه',
    'کشیدن چند برگه همزمان و خرابی پیکاپ رولر',
  ],
  'فکس': [
    'گیر کردن کاغذ در فیدر',
    'کمرنگ چاپ کردن / نیاز به کارتریج Canon 728',
    'قطعی خط تلفن یا عدم ارسال فکس',
  ],
  'اسکنر': [
    'خرابی فیدر و نکشیدن سند',
    'ایجاد خط رنگی روی تصویر اسکن‌شده',
    'عدم اتصال به درایور و سامانه',
    'تمیزکاری لنز و رولرهای فیدر',
  ],
  'مانیتور': [
    'تصویر نمی‌دهد / چراغ پاور چشمک می‌زند',
    'پرش تصویر یا خرابی کابل تصویر',
    'خرابی آداپتور / برد تغذیه',
  ],
  'تلفن VoIP': [
    'قطع شدن داخلی و عدم رجیستر روی سرور',
    'خرابی سیم یا گوشی هندست',
    'عدم دریافت برق PoE از پورت شبکه',
  ],
  'UPS': [
    'عدم نگهداری شارژ و خرابی باتری‌ها',
    'بوق ممتد خطا و هشدار بار اضافی',
    'روشن نشدن در زمان قطع برق',
  ],
  'سایر': [
    'قطع ارتباط و عدم عملکرد صحیح',
    'خرابی تغذیه / آداپتور',
    'نیاز به بررسی و سرویس دوره‌ای',
  ],
};

export function getCommonFaultsForCategory(category?: string): readonly string[] {
  if (!category) return COMMON_FAULTS_BY_CATEGORY['سایر'];
  if (category === 'یو‌پی‌اس') return COMMON_FAULTS_BY_CATEGORY['UPS'];
  return COMMON_FAULTS_BY_CATEGORY[category] || COMMON_FAULTS_BY_CATEGORY['سایر'];
}

export const COMMON_SOLUTIONS = [
  'سرویس، گردگیری و تست کامل انجام شد',
  'قطعه معیوب تعویض و تحویل واحد گردید',
  'نصب مجدد سیستم‌عامل، درایورها و آنتی‌ویروس',
  'شارژ کارتریج و سرویس فیوزر/پیکاپ انجام شد',
  'تنظیم مجدد IP، DNS و پورت شبکه',
  'تعویض باتری و کالیبراسیون انجام شد',
] as const;

export function resolveBrandItemGroup(category: string, subType?: string): string {
  const normCat = category === 'یو‌پی‌اس' ? 'UPS' : category;
  if ((normCat === 'کامپیوتر' || normCat === 'تجهیزات شبکه') && subType === 'سرور') {
    return 'کامپیوتر | سرور';
  }
  if (subType) {
    const subKey = `${normCat} | ${subType}`;
    if (BRANDS_BY_SUBTYPE[subKey]) return subKey;
  }
  return normCat || 'کامپیوتر';
}

export function resolveModelItemGroup(category: string, brand: string, subType?: string): string {
  const normCat = category === 'یو‌پی‌اس' ? 'UPS' : category;
  if ((normCat === 'کامپیوتر' || normCat === 'تجهیزات شبکه') && subType === 'سرور') {
    return `سرور | ${brand}`;
  }
  if (normCat === 'کامپیوتر' && subType === 'کیس') {
    return `کیس | ${brand}`;
  }
  if (normCat === 'تجهیزات شبکه' && subType) {
    return `${subType} | ${brand}`;
  }
  if (normCat && brand) {
    return `${normCat} | ${brand}`;
  }
  return brand;
}
