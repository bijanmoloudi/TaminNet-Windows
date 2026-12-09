import type { ConfigOption } from '../types/taminnet';

export interface JobRoleUnitGroup {
  unitName: string;
  roles: ConfigOption[];
}

/**
 * Official 13 organizational job role categories (aligned 1:1 with Android mobile v1.6).
 */
export const JOB_ROLE_CATEGORIES: readonly string[] = [
  'مدیریت و سرپرستی',
  'فناوری اطلاعات',
  'مالی و حسابداری',
  'اداری و دبیرخانه',
  'امور فنی بیمه‌شدگان',
  'مستمری ها',
  'وصول حق بیمه',
  'بازرسی کارگاهی',
  'نام‌نویسی و حساب‌های انفرادی',
  'اجرائیات',
  'حراست و نگهبانی',
  'دبیرخانه و بایگانی',
  'سایر سمت‌ها',
] as const;

export const LEGACY_JOB_ROLE_CATEGORY_MAP: Record<string, string> = {
  'مدیریت شعبه': 'مدیریت و سرپرستی',
  'اداری': 'اداری و دبیرخانه',
  'اداری و پشتیبانی': 'اداری و دبیرخانه',
  'مالی': 'مالی و حسابداری',
  'فنی بیمه‌شدگان': 'امور فنی بیمه‌شدگان',
  'فنی بیمه شدگان': 'امور فنی بیمه‌شدگان',
  'مستمری‌ها': 'مستمری ها',
  'امور فنی مستمری‌ها': 'مستمری ها',
  'درآمد و حق بیمه': 'وصول حق بیمه',
  'نام‌نویسی': 'نام‌نویسی و حساب‌های انفرادی',
  'نام نویسی': 'نام‌نویسی و حساب‌های انفرادی',
  'بازرسی': 'بازرسی کارگاهی',
};

export function normalizeJobRoleCategory(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  return LEGACY_JOB_ROLE_CATEGORY_MAP[clean] || clean;
}

const UNIT_ALIAS_MAP: Record<string, { parentUnit: string; subRank: number }> = {
  'مدیریت شعبه': { parentUnit: 'مدیریت و سرپرستی', subRank: 0 },
  'ریاست شعبه': { parentUnit: 'مدیریت و سرپرستی', subRank: 0 },
  'معاونت شعبه': { parentUnit: 'مدیریت و سرپرستی', subRank: 0 },
  'فناوری اطلاعات': { parentUnit: 'فناوری اطلاعات', subRank: 0 },
  'حسابداری': { parentUnit: 'مالی و حسابداری', subRank: 0 },
  'مالی': { parentUnit: 'مالی و حسابداری', subRank: 0 },
  'مالی و حسابداری': { parentUnit: 'مالی و حسابداری', subRank: 0 },
  'اداری': { parentUnit: 'اداری و دبیرخانه', subRank: 0 },
  'اداری و دبیرخانه': { parentUnit: 'اداری و دبیرخانه', subRank: 0 },
  'اداری و پشتیبانی': { parentUnit: 'اداری و دبیرخانه', subRank: 0 },
  'پشتیبانی': { parentUnit: 'اداری و دبیرخانه', subRank: 1 },
  'تعهدات بیمه‌ای': { parentUnit: 'امور فنی بیمه‌شدگان', subRank: 1 },
  'تعهدات بیمه ای': { parentUnit: 'امور فنی بیمه‌شدگان', subRank: 1 },
  'فنی بیمه شدگان': { parentUnit: 'امور فنی بیمه‌شدگان', subRank: 0 },
  'فنی بیمه‌شدگان': { parentUnit: 'امور فنی بیمه‌شدگان', subRank: 0 },
  'امور فنی بیمه‌شدگان': { parentUnit: 'امور فنی بیمه‌شدگان', subRank: 0 },
  'مستمری': { parentUnit: 'مستمری ها', subRank: 0 },
  'مستمری‌ها': { parentUnit: 'مستمری ها', subRank: 0 },
  'مستمری ها': { parentUnit: 'مستمری ها', subRank: 0 },
  'مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'وصول مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'درآمد': { parentUnit: 'وصول حق بیمه', subRank: 0 },
  'درآمد و حق بیمه': { parentUnit: 'وصول حق بیمه', subRank: 0 },
  'وصول حق بیمه': { parentUnit: 'وصول حق بیمه', subRank: 0 },
  'بازرسی': { parentUnit: 'بازرسی کارگاهی', subRank: 0 },
  'بازرسی کارگاه‌ها': { parentUnit: 'بازرسی کارگاهی', subRank: 0 },
  'بازرسی کارگاهی': { parentUnit: 'بازرسی کارگاهی', subRank: 0 },
  'نام‌نویسی': { parentUnit: 'نام‌نویسی و حساب‌های انفرادی', subRank: 0 },
  'نام نویسی': { parentUnit: 'نام‌نویسی و حساب‌های انفرادی', subRank: 0 },
  'نام‌نویسی و حساب‌های انفرادی': { parentUnit: 'نام‌نویسی و حساب‌های انفرادی', subRank: 0 },
  'اجراییات': { parentUnit: 'اجرائیات', subRank: 0 },
  'اجرائیات': { parentUnit: 'اجرائیات', subRank: 0 },
  'حراست': { parentUnit: 'حراست و نگهبانی', subRank: 0 },
  'نگهبانی': { parentUnit: 'حراست و نگهبانی', subRank: 1 },
  'حراست و نگهبانی': { parentUnit: 'حراست و نگهبانی', subRank: 0 },
  'دبیرخانه': { parentUnit: 'دبیرخانه و بایگانی', subRank: 0 },
  'بایگانی': { parentUnit: 'دبیرخانه و بایگانی', subRank: 1 },
  'بایگانی و اسناد': { parentUnit: 'دبیرخانه و بایگانی', subRank: 1 },
  'دبیرخانه و بایگانی': { parentUnit: 'دبیرخانه و بایگانی', subRank: 0 },
};

const ROLE_PREFIXES: Array<{ prefix: string; rank: number }> = [
  { prefix: 'رئیس واحد ', rank: 1 },
  { prefix: 'رئیس ', rank: 1 },
  { prefix: 'معاون ', rank: 2 },
  { prefix: 'سرپرست واحد ', rank: 3 },
  { prefix: 'سرپرست ', rank: 3 },
  { prefix: 'مسئول واحد ', rank: 4 },
  { prefix: 'مسوول واحد ', rank: 4 },
  { prefix: 'مسئول ', rank: 4 },
  { prefix: 'مسوول ', rank: 4 },
  { prefix: 'کارشناس ارشد ', rank: 5 },
  { prefix: 'کارشناس واحد ', rank: 6 },
  { prefix: 'کارشناس ', rank: 6 },
  { prefix: 'متصدی ', rank: 7 },
  { prefix: 'اپراتور ', rank: 8 },
];

export function inferJobRoleCategory(title: string): string {
  const clean = title.trim();
  if (clean === 'رئیس شعبه' || clean === 'معاون شعبه' || clean.includes('ریاست') || clean.includes('سرپرست')) {
    return 'مدیریت و سرپرستی';
  }
  if (clean.includes('حراست') || clean.includes('نگهبان')) return 'حراست و نگهبانی';
  if (clean.includes('دبیرخانه') || clean.includes('بایگانی')) return 'دبیرخانه و بایگانی';
  for (const { prefix } of ROLE_PREFIXES) {
    if (clean.startsWith(prefix)) {
      const rawUnit = clean.slice(prefix.length).trim();
      if (!rawUnit) return 'سایر سمت‌ها';
      const alias = UNIT_ALIAS_MAP[rawUnit];
      return alias ? alias.parentUnit : normalizeJobRoleCategory(rawUnit);
    }
  }
  return 'سایر سمت‌ها';
}

function classifyJobRole(opt: ConfigOption): { unitName: string; subRank: number; rank: number; unitOrder: number } {
  const clean = opt.optionValue.trim();
  let rank = 99;
  let subRank = 0;

  if (clean === 'رئیس شعبه') rank = 1;
  else if (clean === 'معاون شعبه') rank = 2;
  else {
    for (const p of ROLE_PREFIXES) {
      if (clean.startsWith(p.prefix)) {
        rank = p.rank;
        const rawUnit = clean.slice(p.prefix.length).trim();
        const alias = UNIT_ALIAS_MAP[rawUnit];
        if (alias) subRank = alias.subRank;
        break;
      }
    }
  }

  // Prefer explicit itemGroup saved by the user (v1.6+), falling back to auto-classification for legacy 'ALL' rows
  const explicit = normalizeJobRoleCategory(opt.itemGroup);
  const unitName =
    explicit && explicit !== 'ALL' && explicit !== 'GENERAL' && explicit !== 'عمومی'
      ? explicit
      : inferJobRoleCategory(clean);

  const idx = JOB_ROLE_CATEGORIES.indexOf(unitName);
  const unitOrder = idx >= 0 ? idx : JOB_ROLE_CATEGORIES.length + 1;

  return { unitName, subRank, rank, unitOrder };
}

/**
 * Groups organizational job roles by explicit category (itemGroup) or inferred unit name.
 */
export function groupJobRolesByUnit(options: ConfigOption[]): JobRoleUnitGroup[] {
  const buckets = new Map<
    string,
    { unitOrder: number; items: Array<{ opt: ConfigOption; subRank: number; rank: number }> }
  >();

  for (const opt of options) {
    const { unitName, subRank, rank, unitOrder } = classifyJobRole(opt);
    const existing = buckets.get(unitName);
    if (existing) {
      existing.items.push({ opt, subRank, rank });
    } else {
      buckets.set(unitName, { unitOrder, items: [{ opt, subRank, rank }] });
    }
  }

  return Array.from(buckets.entries())
    .sort((a, b) => {
      if (a[1].unitOrder !== b[1].unitOrder) return a[1].unitOrder - b[1].unitOrder;
      return a[0].localeCompare(b[0], 'fa');
    })
    .map(([unitName, bucket]) => ({
      unitName,
      roles: bucket.items
        .sort((a, b) => {
          if (a.subRank !== b.subRank) return a.subRank - b.subRank;
          if (a.rank !== b.rank) return a.rank - b.rank;
          return a.opt.optionValue.localeCompare(b.opt.optionValue, 'fa');
        })
        .map((x) => x.opt),
    }));
}

/**
 * Maps a branch location name (e.g., «وصول حق بیمه», «مالی و حسابداری», «ریاست شعبه»)
 * to its matching JOB_ROLE_CATEGORIES key so Employee creation suggests relevant roles immediately.
 */
export function matchLocationToRoleCategory(locationName?: string | null): string | null {
  const loc = (locationName || '').trim();
  if (!loc) return null;
  if (loc.includes('ریاست') || loc.includes('معاونت') || loc.includes('مدیریت')) return 'مدیریت و سرپرستی';
  if (loc.includes('فناوری') || loc.includes('سرور') || loc.includes('IT')) return 'فناوری اطلاعات';
  if (loc.includes('مالی') || loc.includes('حسابداری')) return 'مالی و حسابداری';
  if (loc.includes('اداری') || loc.includes('پشتیبانی')) return 'اداری و دبیرخانه';
  if (loc.includes('دبیرخانه') || loc.includes('بایگانی') || loc.includes('اسناد')) return 'دبیرخانه و بایگانی';
  if (loc.includes('حراست') || loc.includes('نگهبانی')) return 'حراست و نگهبانی';
  if (loc.includes('اجرائیات') || loc.includes('اجراییات')) return 'اجرائیات';
  if (loc.includes('وصول') || loc.includes('درآمد') || loc.includes('مطالبات')) return 'وصول حق بیمه';
  if (loc.includes('فنی') || loc.includes('بیمه‌شدگان') || loc.includes('بیمه شدگان')) return 'امور فنی بیمه‌شدگان';
  if (loc.includes('مستمری')) return 'مستمری ها';
  if (loc.includes('نام‌نویسی') || loc.includes('نام نویسی') || loc.includes('انفرادی')) {
    return 'نام‌نویسی و حساب‌های انفرادی';
  }
  if (loc.includes('بازرسی')) return 'بازرسی کارگاهی';
  return null;
}

/**
 * Returns suggested job roles for a given location first, or all roles sorted by unit.
 */
export function getSuggestedRolesForLocation(options: ConfigOption[], locationName?: string | null): string[] {
  const targetCat = matchLocationToRoleCategory(locationName);
  if (!targetCat) return [];
  const groups = groupJobRolesByUnit(options);
  const matched = groups.find((g) => g.unitName === targetCat);
  return matched ? matched.roles.map((r) => r.optionValue) : [];
}

/**
 * Returns a flat list of job role strings sorted by parent unit.
 */
export function sortJobRoleNamesByUnit(options: ConfigOption[]): string[] {
  return groupJobRolesByUnit(options).flatMap((g) => g.roles.map((r) => r.optionValue));
}
