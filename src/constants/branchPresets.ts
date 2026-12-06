/**
 * Single Source of Truth for TaminNet v1.2 Quick-Select Presets
 * 100% parity with Android BranchPresets.kt (schemaVersion = 7, version = 1.2)
 */

export const IP_PREFIX_PRESETS = ['172.31.', '172.16.', '10.10.', '192.168.1.'] as const;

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
 * Exact brand lists per category (and subtype where applicable) in Android display priority order.
 */
export const BRANDS_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': ['HP', 'Lenovo', 'Dell', 'Asus', 'MSI', 'Master Tech', 'ThinAva', 'SimAva', 'Univo', 'Green', 'Other'],
  'مانیتور': ['Samsung', 'LG', 'MSI', 'Master Tech', 'Asus', 'HP', 'Dell', 'BenQ', 'AOC', 'Gplus', 'Univo', 'X.Vision', 'Other'],
  'چاپگر': ['HP', 'G&B', 'Gplus', 'Canon', 'Brother', 'Epson', 'Samsung', 'Kyocera', 'Lexmark', 'ThinAva', 'Other'],
  'اسکنر': ['Kodak', 'Avision', 'Fujitsu', 'Canon', 'Epson', 'HP', 'Plustek', 'Other'],
  'تلفن VoIP': ['Yealink', 'Fanvil', 'Cisco', 'Grandstream', 'Avaya', 'Panasonic', 'Other'],
  'UPS': ['Faratel', 'APC', 'Pernik', 'Hazhir Sanat', 'Alef-Ba', 'Master', 'Other'],
  'تجهیزات شبکه': [
    'Cisco',
    'HP Aruba',
    'MikroTik',
    'D-Link',
    'TP-Link',
    'Ubiquiti',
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
    'Other',
  ],
  'تبلت و لپ‌تاپ': ['Lenovo', 'HP', 'Asus', 'Dell', 'Samsung', 'Acer', 'Apple', 'Microsoft', 'Other'],
  'سایر': ['HP', 'Samsung', 'LG', 'Sony', 'Hikvision', 'Dahua', 'Other'],
  'ماوس': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech', 'Other'],
  'کیبورد': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech', 'Other'],
};

/**
 * Subtype-specific brand lists (Computer ThinClient/AIO & all 8 Network subtypes).
 */
export const BRANDS_BY_SUBTYPE: Record<string, readonly string[]> = {
  'کامپیوتر | تین‌کلاینت': ['ThinAva', 'SimAva', 'HP', 'Dell Wyse', 'Master Tech', 'Lenovo', 'Other'],
  'کامپیوتر | آل‌این‌وان': ['Master Tech', 'Univo', 'HP', 'Lenovo', 'Asus', 'MSI', 'Dell', 'Other'],
  'تجهیزات شبکه | سوئیچ': ['Cisco', 'HP Aruba', 'MikroTik', 'D-Link', 'TP-Link', 'Ubiquiti', 'Other'],
  'تجهیزات شبکه | روتر': ['MikroTik', 'Cisco', 'Ubiquiti', 'TP-Link', 'D-Link', 'Other'],
  'تجهیزات شبکه | سرور': ['HPE', 'Dell', 'Lenovo', 'Supermicro', 'Other'],
  'تجهیزات شبکه | مودم': ['D-Link', 'TP-Link', 'Huawei', 'UTel', 'Cisco', 'Zyxel', 'Other'],
  'تجهیزات شبکه | ذخیره‌ساز NAS': ['QNAP', 'Synology', 'WD', 'Asustor', 'Other'],
  'تجهیزات شبکه | ویپ Gateway': ['Grandstream', 'NewRock', 'Dinstar', 'Yeastar', 'Cisco', 'Sangoma', 'Other'],
  'تجهیزات شبکه | KVM سوییچ': ['ATEN', 'D-Link', 'TP-Link', 'TRENDnet', 'UGREEN', 'Other'],
  'تجهیزات شبکه | رک': ['HPix', 'Kaveh', 'Nexans', 'Other'],
};

/**
 * Exact models keyed by "<category> | <brand>" or "<subType> | <brand>" for zero cross-category collision.
 */
export const MODELS_BY_GROUP: Record<string, readonly string[]> = {
  // Computer
  'کامپیوتر | HP': ['ProDesk 400 G7', 'ProDesk 600 G6', 'EliteDesk 800 G6', 'ProOne 440 G9', 't640 Thin Client'],
  'کامپیوتر | Lenovo': ['ThinkCentre M70q', 'ThinkCentre M720s', 'IdeaCentre AIO 3', 'V50a AIO'],
  'کامپیوتر | Dell': ['OptiPlex 3080', 'OptiPlex 5090', 'OptiPlex 7010', 'Wyse 3040', 'Wyse 5070'],
  'کامپیوتر | Dell Wyse': ['Wyse 3040', 'Wyse 5070'],
  'کامپیوتر | Asus': ['ExpertCenter D500', 'Vivo AIO V241', 'PN64 Mini PC'],
  'کامپیوتر | MSI': ['PRO AP241', 'PRO AP242', 'Cubi 5 12M'],
  'کامپیوتر | Master Tech': ['MP500', 'MP600', 'MP700', 'AIO 24G'],
  'کامپیوتر | ThinAva': ['TA-100', 'TA-200', 'TA-400', 'MP500'],
  'کامپیوتر | SimAva': ['SA-100', 'SA-200', 'SA-300'],
  'کامپیوتر | Univo': ['U24 AIO', 'U22 AIO', 'Mini M1'],

  // Monitor
  'مانیتور | Samsung': ['S22R350', 'S24R350', 'F22T350', 'F24T350', 'LS24C310', 'S19F355'],
  'مانیتور | LG': ['22MK400H', '24MK430H', '22MP410', '24MP400', '20MK400A', '19M38A'],
  'مانیتور | MSI': ['PRO MP223', 'PRO MP242', 'PRO MP243X'],
  'مانیتور | Master Tech': ['PA225', 'PA245', 'GC245'],
  'مانیتور | Asus': ['VA229HR', 'VA24EHE', 'VY249HE', 'VP228HE'],
  'مانیتور | HP': ['P22v G4', 'P24v G4', 'M22f', 'M24f', 'E24 G4'],
  'مانیتور | Dell': ['E2222H', 'E2422H', 'P2222H', 'P2422H', 'SE2422H'],
  'مانیتور | BenQ': ['GW2283', 'GW2480', 'BL2480'],
  'مانیتور | AOC': ['22B2H', '24B2XH', 'E2270SWN'],
  'مانیتور | Gplus': ['GDM-225JN', 'GDM-245JN', 'GDM-245LN'],
  'مانیتور | Univo': ['U22F', 'U24F'],
  'مانیتور | X.Vision': ['XL2220AIH', 'XL2420AIH'],

  // Printer
  'چاپگر | HP': [
    'LaserJet P2014',
    'LaserJet P2015dn',
    'LaserJet P2035',
    'LaserJet P2055dn',
    'LaserJet Pro 400 M401dn',
    'LaserJet Pro M501dn',
    'LaserJet M402dn',
    'LaserJet M404dn',
    'LaserJet 4003dn',
    'LaserJet M428fdn',
    'LaserJet P1102',
  ],
  'چاپگر | G&B': ['1402DN'],
  'چاپگر | Gplus': ['GP-G123DN', 'GP-L2540'],
  'چاپگر | Canon': [
    'i-SENSYS LBP6030',
    'i-SENSYS LBP223dw',
    'i-SENSYS LBP2900',
    'i-SENSYS MF3010',
    'i-SENSYS MF237w',
    'i-SENSYS MF445dw',
  ],
  'چاپگر | Brother': ['HL-L2365DW', 'HL-L5100DN', 'DCP-L2540DW', 'MFC-L2700DW', 'MFC-L5700DN'],
  'چاپگر | Epson': ['LQ-350', 'LQ-2190', 'LQ-2090II', 'EcoTank L3250', 'TM-T88V'],
  'چاپگر | Samsung': ['ML-2160', 'M2020', 'M2835DW', 'SCX-4623F'],
  'چاپگر | Kyocera': ['ECOSYS P2040dn', 'ECOSYS M2040dn', 'FS-1040'],
  'چاپگر | Lexmark': ['MS321dn', 'MS431dn', 'MX431adn'],
  'چاپگر | ThinAva': ['MP500', 'TP-300'],

  // Scanner
  'اسکنر | Kodak': ['i2600', 'i2620', 'i2820', 'S2050', 'S2070', 'E1030'],
  'اسکنر | Avision': ['AD240', 'AD250', 'AD280', 'AD345G', 'AV186+'],
  'اسکنر | Fujitsu': ['fi-7160', 'fi-8170', 'fi-6130', 'ScanSnap iX1600'],
  'اسکنر | Canon': ['DR-C240', 'DR-M260', 'DR-F120', 'LiDE 300'],
  'اسکنر | Epson': ['WorkForce DS-530II', 'WorkForce DS-770II', 'Perfection V39'],
  'اسکنر | HP': ['ScanJet Pro 2600 f1', 'ScanJet Pro 3000 s4', 'ScanJet Enterprise Flow 5000 s5'],
  'اسکنر | Plustek': ['SmartOffice PS286+', 'SmartOffice PS3150U'],

  // VoIP Phone
  'تلفن VoIP | Yealink': ['SIP-T21P E2', 'SIP-T27G', 'SIP-T31P', 'SIP-T33G', 'SIP-T42S', 'SIP-T46S'],
  'تلفن VoIP | Fanvil': ['X3S', 'X3SP', 'X4U', 'X5U', 'V62'],
  'تلفن VoIP | Cisco': ['CP-7821', 'CP-7841', 'CP-8841', 'SPA504G', 'SPA303'],
  'تلفن VoIP | Grandstream': ['GXP1625', 'GXP1628', 'GRP2612P', 'GRP2614'],
  'تلفن VoIP | Avaya': ['J139', 'J169', '9608G'],
  'تلفن VoIP | Panasonic': ['KX-HDV130', 'KX-HDV230'],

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

  'سرور | HPE': ['ProLiant DL380 Gen10', 'ProLiant DL380 Gen9', 'ProLiant DL360 Gen10', 'ProLiant ML350 Gen10', 'ProLiant ML110 Gen10'],
  'سرور | Dell': ['PowerEdge R740', 'PowerEdge R730', 'PowerEdge R640', 'PowerEdge T440'],
  'سرور | Lenovo': ['ThinkSystem SR650', 'ThinkSystem SR550', 'ThinkSystem ST550'],
  'سرور | Supermicro': ['SuperServer 6029P', 'SuperServer 1029P', 'SuperServer 5019S'],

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

  // Cartridges (25 shared models synced with Android)
  'کارتریج': [
    'HP 05A',
    'HP 12A',
    'HP 26A',
    'HP 35A',
    'HP 37A',
    'HP 49A',
    'HP 53A',
    'HP 58A',
    'HP 59A',
    'HP 78A',
    'HP 80A',
    'HP 83A',
    'HP 85A',
    'HP 87A',
    'HP 151A',
    'Canon 719',
    'Canon 725',
    'Canon 728',
    'Canon 057',
    'Samsung MLT-D111S',
    'Samsung MLT-D101S',
    'Brother TN-2320',
    'G&B 1402',
    'Gplus G123',
    'Gplus L2540',
  ],
};

export const HARDWARE_PRESETS: Record<string, readonly string[]> = {
  CPU_TYPE: ['Celeron', 'Pentium', 'Core i3', 'Core i5', 'Core i7', 'Core i9', 'Ryzen 3', 'Ryzen 5', 'Ryzen 7', 'Xeon'],
  CPU_SERIES: ['Gen 4', 'Gen 6', 'Gen 7', 'Gen 8', 'Gen 9', 'Gen 10', 'Gen 11', 'Gen 12', 'Gen 13', 'Gen 14'],
  RAM_SIZE: ['4 GB', '8 GB', '16 GB', '32 GB', '64 GB'],
  STORAGE: [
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
    'Asus H610M-K',
    'Asus H510M-K',
    'Asus H410M-K',
    'Asus H310M-K',
    'Asus H110M-C',
    'Asus H81M-C',
    'Gigabyte H610M',
    'Gigabyte H510M',
    'Gigabyte H310M',
    'Gigabyte H81M',
    'MSI PRO H610M',
    'MSI H510M-A',
    'ECS H81H3',
    'Biostar H610MH',
  ],
  CASE_NAME: [
    'Green Ava',
    'Green Oraman',
    'Green Pars Evo',
    'Green Aria',
    'Green Wee',
    'Green Hiwa',
    'Master Tech T300',
    'TSCO TC 4480',
    'Viera',
    'Next',
    'Perfect',
    'Generic ATX',
  ],
  MONITOR_SIZE: ['19"', '20"', '22"', '24"'],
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
  if (subType) {
    const subKey = `${normCat} | ${subType}`;
    if (BRANDS_BY_SUBTYPE[subKey]) return subKey;
  }
  return normCat || 'کامپیوتر';
}

export function resolveModelItemGroup(category: string, brand: string, subType?: string): string {
  const normCat = category === 'یو‌پی‌اس' ? 'UPS' : category;
  if (normCat === 'تجهیزات شبکه' && subType) {
    return `${subType} | ${brand}`;
  }
  if (normCat && brand) {
    return `${normCat} | ${brand}`;
  }
  return brand;
}
