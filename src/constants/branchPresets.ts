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

/**
 * Official executive unit codes of Yazd Social Security Organization (اداره کل و ۱۶ شعبه استان یزد)
 */
export const YAZD_ORG_BRANCH_CODES: ReadonlyArray<{ code: string; label: string }> = [
  { code: '8670', label: 'اداره کل' },
  { code: '6770', label: 'شعبه ۱ یزد' },
  { code: '6870', label: 'شعبه ۲ یزد' },
  { code: '6480', label: 'شعبه ۳ یزد' },
  { code: '6790', label: 'شعبه ۴ یزد' },
  { code: '6440', label: 'شعبه ۵ یزد' },
  { code: '4810', label: 'شعبه ابرکوه' },
  { code: '6810', label: 'شعبه ۱ اردکان' },
  { code: '6460', label: 'شعبه ۲ اردکان' },
  { code: '6820', label: 'شعبه اشکذر' },
  { code: '6860', label: 'شعبه بافق' },
  { code: '6450', label: 'شعبه بهاباد' },
  { code: '6840', label: 'شعبه تفت' },
  { code: '6540', label: 'شعبه خاتم' },
  { code: '6490', label: 'شعبه زارچ' },
  { code: '6850', label: 'شعبه مهریز' },
  { code: '6780', label: 'شعبه میبد' },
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

export const PROTECTED_CONSUMABLE_CATEGORIES = ['کارتریج', 'ماوس', 'کیبورد'] as const;

export const SUBTYPES_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': ['کیس', 'مینی‌کیس', 'آل‌این‌وان', 'تین‌کلاینت', 'لپ‌تاپ', 'سرور'],
  'مانیتور': ['تخت', 'خمیده'],
  'چاپگر': ['لیزری تک‌کاره', 'چندکاره', 'سوزنی', 'لیبل و فیش‌پرینتر'],
  'اسکنر': ['فیدردار پرسرعت', 'تخت', 'اسکنر اثر انگشت'],
  'فکس': ['لیزری', 'حرارتی', 'جوهرافشان'],
  'تلفن': ['VoIP', 'آنالوگ باسیم', 'آنالوگ بی‌سیم'],
  'موبایل و تبلت': ['تبلت', 'گوشی موبایل'],
  'ذخیره‌ساز': ['هارد اکسترنال', 'فلش مموری', 'دی‌وی‌دی رایتر اکسترنال', 'NAS'],
  'نظارتی': ['دوربین مداربسته', 'NVR', 'تلویزیون', 'وب‌کم', 'میکروفن بی‌سیم'],
  'شبکه': [
    'سوئیچ',
    'روتر',
    'مودم',
    'VoIP Gateway',
    'KVM Switch',
    'رک',
  ],
  'یو‌پی‌اس': ['آنلاین', 'لاین‌اینترکتیو', 'آفلاین', 'کابینت باتری'],
  // Backward compatibility for legacy records imported from older backups
  'تجهیزات شبکه': ['سوئیچ', 'روتر', 'مودم', 'VoIP Gateway', 'KVM Switch', 'رک'],
  'تبلت و لپ‌تاپ': ['لپ‌تاپ', 'تبلت'],
  'UPS': ['آنلاین', 'لاین‌اینترکتیو', 'آفلاین', 'کابینت باتری'],
};

export function getSubTypesForCategory(category: string): readonly string[] {
  if (category === 'UPS' || category === 'یو‌پی‌اس') return SUBTYPES_BY_CATEGORY['یو‌پی‌اس'];
  if (category === 'ذخیره‌سازی و درایو اکسترنال') return SUBTYPES_BY_CATEGORY['ذخیره‌ساز'];
  if (category === 'صوتی، تصویری و نظارتی') return SUBTYPES_BY_CATEGORY['نظارتی'];
  if (category === 'تلفن آنالوگ (رومیزی)' || category === 'تلفن VoIP') return SUBTYPES_BY_CATEGORY['تلفن'];
  if (category === 'تجهیزات شبکه') return SUBTYPES_BY_CATEGORY['شبکه'];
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
  'فکس': ['Canon'],
  'تلفن': ['Yealink', 'Fanvil', 'Panasonic', 'Gigaset', 'Alcatel', 'VTech', 'Siemens'],
  'موبایل و تبلت': ['Samsung', 'Apple', 'Xiaomi', 'Lenovo', 'Huawei', 'Nokia'],
  'ذخیره‌ساز': [
    'Western Digital',
    'Seagate',
    'ADATA',
    'Toshiba',
    'Silicon Power',
    'Samsung',
    'SanDisk',
    'Kingston',
    'Lexar',
    'Transcend',
    'ASUS',
    'LG',
    'Lite-On',
    'HP',
    'QNAP',
    'Synology',
    'Asustor',
  ],
  'نظارتی': [
    'Hikvision',
    'Dahua',
    'Uniview',
    'Tiandy',
    'Axis',
    'LG',
    'Samsung',
    'GPlus',
    'Snowa',
    'TCL',
    'Sony',
    'Logitech',
    'A4Tech',
    'Rapoo',
    'Genius',
    'Microsoft',
    'Boya',
    'Rode',
    'Saramonic',
    'Shure',
    'DJI',
  ],
  'شبکه': [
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
  'یو‌پی‌اس': ['Faratel', 'APC', 'Pernik', 'Hazhir Sanat', 'Alef-Ba', 'Master'],
  'ماوس': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech'],
  'کیبورد': ['Logitech', 'Rapoo', 'TSCO', 'Farassoo', 'Green', 'A4Tech', 'Genius', 'HP', 'Lenovo', 'Microsoft', 'Master Tech'],
};

/**
 * Subtype-specific brand lists (pure Persian or pure English labels).
 */
export const BRANDS_BY_SUBTYPE: Record<string, readonly string[]> = {
  'کامپیوتر | تین‌کلاینت': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | مینی‌کیس': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | آل‌این‌وان': ['Master Tech', 'SimAva', 'ThinAva', 'Hatron', 'HST', 'Univo'],
  'کامپیوتر | لپ‌تاپ': ['Lenovo', 'HP', 'Asus', 'Dell', 'Acer', 'MSI', 'Apple', 'Microsoft'],
  'کامپیوتر | کیس': ['Green', 'Awest'],
  'کامپیوتر | سرور': ['HP'],
  'اسکنر | فیدردار پرسرعت': ['Kodak', 'Avision'],
  'اسکنر | تخت': ['Kodak', 'Avision', 'HP', 'Canon', 'Epson'],
  'اسکنر | اسکنر اثر انگشت': ['Suprema', 'Futronic', 'ZKTeco', 'DigitalPersona', 'SecuGen'],
  'تلفن | VoIP': ['Yealink', 'Fanvil'],
  'تلفن | آنالوگ باسیم': ['Panasonic', 'Gigaset', 'Alcatel', 'Siemens'],
  'تلفن | آنالوگ بی‌سیم': ['Panasonic', 'Gigaset', 'VTech', 'Alcatel'],
  'موبایل و تبلت | تبلت': ['Samsung', 'Apple', 'Lenovo', 'Xiaomi', 'Huawei', 'Microsoft'],
  'موبایل و تبلت | گوشی موبایل': ['Samsung', 'Xiaomi', 'Apple', 'Nokia', 'Huawei'],
  'ذخیره‌ساز | هارد اکسترنال': ['Western Digital', 'Seagate', 'ADATA', 'Toshiba', 'Silicon Power', 'Samsung'],
  'ذخیره‌ساز | فلش مموری': ['SanDisk', 'Kingston', 'Silicon Power', 'ADATA', 'Lexar', 'Transcend', 'HP'],
  'ذخیره‌ساز | دی‌وی‌دی رایتر اکسترنال': ['ASUS', 'LG', 'Lite-On', 'Transcend', 'HP'],
  'ذخیره‌ساز | NAS': ['QNAP', 'Synology', 'Western Digital', 'Asustor'],
  'نظارتی | دوربین مداربسته': ['Hikvision', 'Dahua', 'Uniview', 'Tiandy', 'Axis'],
  'نظارتی | NVR': ['Hikvision', 'Dahua', 'Uniview', 'Tiandy'],
  'نظارتی | تلویزیون': ['LG', 'Samsung', 'GPlus', 'Snowa', 'TCL', 'Sony'],
  'نظارتی | وب‌کم': ['Logitech', 'A4Tech', 'Rapoo', 'Genius', 'Microsoft'],
  'نظارتی | میکروفن بی‌سیم': ['Boya', 'Rode', 'Saramonic', 'Shure', 'DJI'],
  'شبکه | سوئیچ': ['Cisco', 'HP Aruba', 'MikroTik', 'D-Link', 'TP-Link', 'Ubiquiti'],
  'شبکه | روتر': ['MikroTik', 'Cisco', 'Ubiquiti', 'TP-Link', 'D-Link'],
  'شبکه | مودم': ['D-Link', 'TP-Link', 'Huawei', 'UTel', 'Cisco', 'Zyxel'],
  'شبکه | VoIP Gateway': ['Grandstream', 'NewRock', 'Dinstar', 'Yeastar', 'Cisco', 'Sangoma'],
  'شبکه | KVM Switch': ['ATEN', 'D-Link', 'TP-Link', 'TRENDnet', 'UGREEN'],
  'شبکه | رک': ['HPix', 'Kaveh', 'Nexans'],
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

  // Servers
  'سرور | HP': ['ProLiant G5', 'ProLiant G8'],

  // Monitors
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

  // Printers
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

  // Scanners
  'اسکنر | Kodak': ['i2600', 'i2620'],
  'اسکنر | Avision': ['AD230', 'AD240', 'AD250', 'AD340', 'AD345', 'AD545', 'AD570', 'AV332U'],
  'اسکنر اثر انگشت | Suprema': ['BioMini Plus 2', 'BioMini Slim 2', 'BioMini Slim 3'],
  'اسکنر اثر انگشت | Futronic': ['FS80H', 'FS88H', 'FS82H'],
  'اسکنر اثر انگشت | ZKTeco': ['SLK20R', 'ZK9500', 'ZK4500'],
  'اسکنر اثر انگشت | DigitalPersona': ['U.are.U 4500', 'U.are.U 5300'],
  'اسکنر اثر انگشت | SecuGen': ['Hamster Pro 20', 'Hamster Plus'],

  // Fax
  'فکس | Canon': ['MF4870dn'],

  // Phones (unified category: VoIP, Analog Wired, Analog Cordless)
  'VoIP | Yealink': ['T19', 'T21E2', 'T21P E2', 'T30', 'T31'],
  'VoIP | Fanvil': ['X3SG Lite'],
  'آنالوگ باسیم | Panasonic': ['KX-TS500', 'KX-TSC11', 'KX-T7703', 'KX-T7730'],
  'آنالوگ باسیم | Gigaset': ['DA610', 'DA710'],
  'آنالوگ باسیم | Alcatel': ['T26', 'T56', 'T76'],
  'آنالوگ باسیم | Siemens': ['Euroset 5020'],
  'آنالوگ بی‌سیم | Panasonic': ['KX-TG3711', 'KX-TG6811', 'KX-TG1611'],
  'آنالوگ بی‌سیم | Gigaset': ['A170', 'A270', 'A120'],
  'آنالوگ بی‌سیم | VTech': ['LS1000', 'ES2310'],
  'آنالوگ بی‌سیم | Alcatel': ['S250', 'E260'],

  // Laptops (under Computer category)
  'لپ‌تاپ | Lenovo': ['ThinkPad E14', 'ThinkPad E15', 'ThinkPad T14', 'IdeaPad 3', 'V15 G3'],
  'لپ‌تاپ | HP': ['ProBook 450 G8', 'ProBook 450 G9', 'EliteBook 840 G8', '250 G8'],
  'لپ‌تاپ | Asus': ['ExpertBook B1', 'VivoBook 15', 'ZenBook 14'],
  'لپ‌تاپ | Dell': ['Latitude 3520', 'Latitude 5420', 'Vostro 3510'],
  'لپ‌تاپ | Acer': ['Aspire 5', 'TravelMate P2', 'Extensa 15'],
  'لپ‌تاپ | MSI': ['Modern 14', 'Modern 15', 'Summit E14'],
  'لپ‌تاپ | Apple': ['MacBook Air M2', 'MacBook Pro 14'],

  // Mobile & Tablet
  'تبلت | Samsung': ['Galaxy Tab A8', 'Galaxy Tab A9+', 'Galaxy Tab S9 FE', 'Galaxy Tab Active4 Pro'],
  'تبلت | Apple': ['iPad 10th Gen', 'iPad Air', 'iPad Pro 11'],
  'تبلت | Lenovo': ['Tab M10 Plus', 'Tab P11'],
  'تبلت | Xiaomi': ['Redmi Pad SE', 'Xiaomi Pad 6'],
  'تبلت | Huawei': ['MatePad 11', 'MatePad SE'],
  'گوشی موبایل | Samsung': ['Galaxy A15', 'Galaxy A25', 'Galaxy A35', 'Galaxy A55', 'Galaxy S24'],
  'گوشی موبایل | Xiaomi': ['Redmi Note 13', 'Redmi 13C', 'Poco X6'],
  'گوشی موبایل | Apple': ['iPhone 13', 'iPhone 14', 'iPhone 15'],
  'گوشی موبایل | Nokia': ['Nokia 105', 'Nokia 106', 'Nokia G21'],

  // Storage (External HDD, Flash, External DVD, NAS)
  'هارد اکسترنال | Western Digital': ['My Passport', 'Elements Portable', 'My Book Desktop'],
  'هارد اکسترنال | Seagate': ['Expansion Portable', 'Backup Plus Slim', 'One Touch'],
  'هارد اکسترنال | ADATA': ['HD710 Pro', 'HD720', 'HV300', 'HD680'],
  'هارد اکسترنال | Toshiba': ['Canvio Basics', 'Canvio Ready', 'Canvio Advance'],
  'هارد اکسترنال | Silicon Power': ['Armor A60', 'Armor A80', 'Stream S03'],
  'هارد اکسترنال | Samsung': ['T7 Portable SSD', 'T7 Shield'],

  'فلش مموری | SanDisk': ['Ultra Flair USB 3.0', 'Cruzer Blade', 'Ultra Dual Drive'],
  'فلش مموری | Kingston': ['DataTraveler Exodia', 'DataTraveler Kyson', 'DataTraveler Max'],
  'فلش مموری | Silicon Power': ['Blaze B02', 'Marvel M01', 'Ultima U05'],
  'فلش مموری | ADATA': ['UV128', 'UV150', 'C008'],
  'فلش مموری | Lexar': ['JumpDrive V40', 'JumpDrive S80'],
  'فلش مموری | Transcend': ['JetFlash 790', 'JetFlash 700'],

  'دی‌وی‌دی رایتر اکسترنال | ASUS': ['ZenDrive U7M', 'ZenDrive U9M', 'SDRW-08D2S-U Lite'],
  'دی‌وی‌دی رایتر اکسترنال | LG': ['GP65NB60', 'GP57EB40'],
  'دی‌وی‌دی رایتر اکسترنال | Lite-On': ['eBAU108', 'eTAU108'],
  'دی‌وی‌دی رایتر اکسترنال | Transcend': ['TS8XDVDS-K'],

  'NAS | QNAP': ['TS-233', 'TS-431P3', 'TS-453D', 'TS-464', 'TS-664', 'TS-873A'],
  'NAS | Synology': ['DS220+', 'DS224+', 'DS423+', 'DS920+', 'DS923+', 'RS822+'],
  'NAS | Western Digital': ['My Cloud EX2 Ultra', 'My Cloud PR4100', 'My Cloud EX4100'],
  'NAS | Asustor': ['Drivestor 2 AS1102T', 'Lockerstor 4 AS6604T', 'Nimbustor 4 AS5304T'],

  // Surveillance & AV (CCTV, NVR, TV, Webcam, Wireless Mic)
  'دوربین مداربسته | Hikvision': ['DS-2CD1023G0E-I', 'DS-2CD1123G0E-I', 'DS-2CD1043G2-I', 'DS-2CE16D0T-EXIPF'],
  'دوربین مداربسته | Dahua': ['IPC-HFW1230S', 'IPC-HDW1230S', 'IPC-HFW2431S', 'HAC-B1A21P'],
  'دوربین مداربسته | Uniview': ['IPC2122LR3', 'IPC3612LR3', 'IPC2124LR3'],
  'دوربین مداربسته | Tiandy': ['TC-C321N', 'TC-C34QN'],
  'دوربین مداربسته | Axis': ['M1065-LW', 'P3245-LV'],

  'NVR | Hikvision': ['DS-7608NI-K2', 'DS-7616NI-K2', 'DS-7616NXI-K2', 'DS-7732NI-K4'],
  'NVR | Dahua': ['NVR2108HS-4KS2', 'NVR4116HS-4KS2/L', 'NVR4216-4KS2/L', 'NVR5232-4KS2'],
  'NVR | Uniview': ['NVR301-08S3', 'NVR302-16S2', 'NVR304-32E2'],
  'NVR | Tiandy': ['TC-R3108', 'TC-R3216', 'TC-R3432'],

  'تلویزیون | LG': ['43UQ75', '50UQ75', '55UQ75', '43LM6300'],
  'تلویزیون | Samsung': ['43CU7000', '50CU7000', '55CU7000', '43T5300'],
  'تلویزیون | GPlus': ['GTV-43LU722N', 'GTV-50LU722N', 'GTV-55LU722N'],
  'تلویزیون | Snowa': ['SSD-43SA620U', 'SSD-50SA620U', 'SSD-55SA620U'],
  'تلویزیون | TCL': ['43P635', '50P635', '55P635'],
  'تلویزیون | Sony': ['KD-43X75K', 'KD-55X75K'],

  'وب‌کم | Logitech': ['C270 HD', 'C505 HD', 'C920 Pro HD', 'C922 Pro', 'Brio 4K'],
  'وب‌کم | A4Tech': ['PK-910H', 'PK-925H', 'PK-635G'],
  'وب‌کم | Rapoo': ['C200', 'C260', 'C280'],
  'وب‌کم | Genius': ['FaceCam 1000X', 'QCam 6000'],
  'وب‌کم | Microsoft': ['LifeCam HD-3000', 'LifeCam Studio'],

  'میکروفن بی‌سیم | Boya': ['BY-WM4 Pro', 'BY-XM6-S2', 'BY-V20', 'BOYALINK'],
  'میکروفن بی‌سیم | Rode': ['Wireless GO II', 'Wireless ME', 'Wireless PRO'],
  'میکروفن بی‌سیم | Saramonic': ['Blink 500 Pro B2', 'Blink 500 B2+', 'UwMic9S'],
  'میکروفن بی‌سیم | Shure': ['BLX24/SM58', 'SLXD24/SM58'],
  'میکروفن بی‌سیم | DJI': ['DJI Mic 2', 'DJI Mic Mini'],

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

  'VoIP Gateway | Grandstream': ['GXW4104 4-FXO', 'GXW4108 8-FXO', 'GXW4216 16-FXS', 'HT814', 'HT818'],
  'VoIP Gateway | NewRock': ['MX8G', 'MX60E', 'OM20G', 'HX4G'],
  'VoIP Gateway | Dinstar': ['DAG1000-4O', 'DAG1000-8O', 'DAG2000-16S', 'DAG2000-24S'],
  'VoIP Gateway | Yeastar': ['TA410 4-FXO', 'TA810 8-FXO', 'TA800 8-FXS', 'TG400'],
  'VoIP Gateway | Cisco': ['VG204XM', 'VG224', 'SPA8000'],
  'VoIP Gateway | Sangoma': ['Vega 60G 4-FXO', 'Vega 60G 8-FXO', 'Vega 100G'],

  'KVM Switch | ATEN': ['CS1308 8-Port', 'CS1316 16-Port', 'CS1708A', 'CL1008M Rack LCD', 'CS62US'],
  'KVM Switch | D-Link': ['KVM-440 8-Port', 'KVM-450 16-Port', 'KVM-221'],
  'KVM Switch | TP-Link': ['TL-KVM202', 'TL-KVM402'],
  'KVM Switch | TRENDnet': ['TK-803R 8-Port', 'TK-1603R 16-Port', 'TK-207K'],
  'KVM Switch | UGREEN': ['CM206', 'CM194', 'CM293'],

  'رک | HPix': ['Rack 42U', 'Rack 27U', 'Rack 12U Wall', 'Rack 9U Wall'],
  'رک | Kaveh': ['Rack 42U', 'Rack 27U', 'Rack 12U'],
  'رک | Nexans': ['Rack 42U', 'Rack 24U', 'Rack 9U'],

  // UPS (یو‌پی‌اس)
  'یو‌پی‌اس | Faratel': ['SDC1000', 'SDC1500', 'SDC2000', 'DSS3000', 'SST1000', 'SP650'],
  'یو‌پی‌اس | APC': ['Back-UPS 1100VA', 'Back-UPS 1400VA', 'Smart-UPS 1500VA', 'Smart-UPS 3000VA'],
  'یو‌پی‌اس | Pernik': ['PR1000', 'PR1500', 'PR2000', 'PR3000 Online'],
  'یو‌پی‌اس | Hazhir Sanat': ['HS-1000', 'HS-2000', 'HS-3000 Online'],
  'یو‌پی‌اس | Alef-Ba': ['AB-1000', 'AB-2000', 'AB-3000'],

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

/**
 * Unified Hardware Presets (Client + Server combined into single clean lists in v1.6).
 */
export const HARDWARE_PRESETS: Record<string, readonly string[]> = {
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
    'Xeon 5400 (G5)',
    'Xeon E5 v1 (G8)',
    'Xeon E5 v2 (G8)',
  ],
  RAM_SIZE: [
    '2 GB',
    '4 GB',
    '8 GB',
    '16 GB',
    '32 GB',
    '8 GB ECC',
    '16 GB ECC',
    '32 GB ECC',
    '64 GB ECC',
    '128 GB ECC',
  ],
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
    '300GB SAS',
    '600GB SAS',
    '900GB SAS',
    '1.2TB SAS',
    '2TB SAS',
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
    'HP ProLiant G5 System Board',
    'HP ProLiant G8 System Board',
  ],
  CASE_NAME: [
    'Green Ava Plus',
    'Awest',
  ],
  MONITOR_SIZE: ['17"', '19"', '20"', '22"', '24"'],
  TV_SIZE: ['32"', '40"', '43"', '50"', '55"', '65"', '75"'],
  EXTERNAL_CAPACITY: ['32 GB', '64 GB', '128 GB', '256 GB', '512 GB', '1 TB', '2 TB', '4 TB', '5 TB', '8 TB', '12 TB', '16 TB'],
  UPS_RATING: ['2 kVA', '3 kVA', '20 kVA'],
};

export const COMMON_FAULTS_BY_CATEGORY: Record<string, readonly string[]> = {
  'کامپیوتر': [
    'روشن نمی‌شود / خرابی پاور',
    'کندی شدید سیستم و نیاز به نصب مجدد ویندوز',
    'صفحه آبی و خطای رم/هارد',
    'عدم نمایش تصویر و خرابی مادربورد/گرافیک',
    'قطعی ارتباط شبکه و سامانه متمرکز',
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
    'خرابی کشنده کاغذ (فیدر) یا اسکن ناقص',
  ],
  'مانیتور': [
    'تصویر نمی‌دهد / چراغ پاور چشمک می‌زند',
    'پرش تصویر یا خرابی کابل تصویر',
    'خرابی آداپتور / برد تغذیه',
  ],
  'تلفن': [
    'قطع شدن داخلی و عدم رجیستر روی سرور',
    'قطع بوق خط تلفن یا نویز شدید',
    'خرابی سیم گوشی، هندست یا کلیدهای شماره‌گیری',
    'عدم دریافت برق PoE یا خرابی باتری پایه بی‌سیم',
  ],
  'تلفن VoIP': [
    'قطع شدن داخلی و عدم رجیستر روی سرور',
    'خرابی سیم یا گوشی هندست',
    'عدم دریافت برق PoE از پورت شبکه',
  ],
  'موبایل و تبلت': [
    'خرابی باتری یا سوکت شارژ',
    'شکستگی یا عدم عملکرد تاچ و نمایشگر',
    'کندی سیستم و نیاز به به‌روزرسانی نرم‌افزاری',
  ],
  'ذخیره‌ساز': [
    'عدم شناسایی درایو توسط کامپیوتر یا شبکه',
    'خرابی کابل اتصال یا آداپتور تغذیه',
    'بدسکتور، خطای هارد یا کاهش سرعت خواندن و نوشتن',
  ],
  'نظارتی': [
    'قطع تصویر دوربین یا عدم ضبط روی دستگاه NVR',
    'خرابی آداپتور، کابل تصویر یا پورت HDMI',
    'عدم شناسایی وب‌کم یا قطعی صدای میکروفن بی‌سیم',
  ],
  'یو‌پی‌اس': [
    'عدم نگهداری شارژ و خرابی باتری‌ها',
    'بوق ممتد خطا و هشدار بار اضافی',
    'روشن نشدن در زمان قطع برق',
  ],
  'سایر': [
    'قطع ارتباط و عدم عملکرد صحیح',
    'خرابی تغذیه / آداپتور',
    'خرابی قطعه یا از کار افتادن کامل دستگاه',
  ],
};

export function getCommonFaultsForCategory(category?: string): readonly string[] {
  if (!category) return COMMON_FAULTS_BY_CATEGORY['سایر'];
  if (category === 'UPS' || category === 'یو‌پی‌اس') return COMMON_FAULTS_BY_CATEGORY['یو‌پی‌اس'];
  if (category === 'ذخیره‌سازی و درایو اکسترنال') return COMMON_FAULTS_BY_CATEGORY['ذخیره‌ساز'];
  if (category === 'صوتی، تصویری و نظارتی') return COMMON_FAULTS_BY_CATEGORY['نظارتی'];
  if (category === 'تلفن آنالوگ (رومیزی)') return COMMON_FAULTS_BY_CATEGORY['تلفن'];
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

export function normalizeCategoryKey(category: string): string {
  if (category === 'UPS') return 'یو‌پی‌اس';
  if (category === 'ذخیره‌سازی و درایو اکسترنال') return 'ذخیره‌ساز';
  if (category === 'صوتی، تصویری و نظارتی') return 'نظارتی';
  if (category === 'تلفن VoIP' || category === 'تلفن آنالوگ (رومیزی)') return 'تلفن';
  if (category === 'تجهیزات شبکه') return 'شبکه';
  return category;
}

export function resolveBrandItemGroup(category: string, subType?: string): string {
  const normCat = normalizeCategoryKey(category);
  const effectiveSub =
    category === 'تلفن VoIP' && !subType
      ? 'VoIP'
      : subType;
  if ((normCat === 'کامپیوتر' || normCat === 'شبکه') && effectiveSub === 'سرور') {
    return 'کامپیوتر | سرور';
  }
  if (effectiveSub) {
    const subKey = `${normCat} | ${effectiveSub}`;
    if (BRANDS_BY_SUBTYPE[subKey]) return subKey;
  }
  return normCat || 'کامپیوتر';
}

export function resolveModelItemGroup(category: string, brand: string, subType?: string): string {
  const normCat = normalizeCategoryKey(category);
  const effectiveSub =
    category === 'تلفن VoIP' && !subType
      ? 'VoIP'
      : subType;
  if ((normCat === 'کامپیوتر' || normCat === 'شبکه') && effectiveSub === 'سرور') {
    return `سرور | ${brand}`;
  }
  if (normCat === 'کامپیوتر' && (effectiveSub === 'کیس' || effectiveSub === 'لپ‌تاپ')) {
    return `${effectiveSub} | ${brand}`;
  }
  if (normCat === 'اسکنر' && effectiveSub === 'اسکنر اثر انگشت') {
    return `اسکنر اثر انگشت | ${brand}`;
  }
  if (
    effectiveSub &&
    (normCat === 'شبکه' ||
      normCat === 'تلفن' ||
      normCat === 'موبایل و تبلت' ||
      normCat === 'ذخیره‌ساز' ||
      normCat === 'نظارتی')
  ) {
    return `${effectiveSub} | ${brand}`;
  }
  if (normCat && brand) {
    return `${normCat} | ${brand}`;
  }
  return brand;
}
