import type { ConfigOption } from '../types/taminnet';

export interface JobRoleUnitGroup {
  unitName: string;
  roles: ConfigOption[];
}

export const JOB_ROLE_CATEGORIES: readonly string[] = [
  'مدیریت شعبه',
  'فناوری اطلاعات',
  'اداری',
  'مالی',
  'اجرائیات',
  'وصول حق بیمه',
  'فنی بیمه‌شدگان',
  'مستمری‌ها',
  'نام‌نویسی',
  'بازرسی',
  'سایر سمت‌ها',
] as const;

const UNIT_ALIAS_MAP: Record<string, { parentUnit: string; subRank: number }> = {
  'مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'وصول مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'درآمد': { parentUnit: 'وصول حق بیمه', subRank: 0 },
  'تعهدات بیمه‌ای': { parentUnit: 'فنی بیمه‌شدگان', subRank: 1 },
  'تعهدات بیمه ای': { parentUnit: 'فنی بیمه‌شدگان', subRank: 1 },
  'فنی بیمه شدگان': { parentUnit: 'فنی بیمه‌شدگان', subRank: 0 },
  'فنی بیمه‌شدگان': { parentUnit: 'فنی بیمه‌شدگان', subRank: 0 },
  'مستمری': { parentUnit: 'مستمری‌ها', subRank: 0 },
  'مستمری‌ها': { parentUnit: 'مستمری‌ها', subRank: 0 },
  'نام نویسی': { parentUnit: 'نام‌نویسی', subRank: 0 },
  'اجراییات': { parentUnit: 'اجرائیات', subRank: 0 },
  'حسابداری': { parentUnit: 'مالی', subRank: 0 },
  'مالی و حسابداری': { parentUnit: 'مالی', subRank: 0 },
  'اداری و دبیرخانه': { parentUnit: 'اداری', subRank: 0 },
  'بایگانی': { parentUnit: 'اداری', subRank: 1 },
  'بایگانی و اسناد': { parentUnit: 'اداری', subRank: 1 },
  'بازرسی کارگاه‌ها': { parentUnit: 'بازرسی', subRank: 0 },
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
  if (clean === 'رئیس شعبه' || clean === 'معاون شعبه') {
    return 'مدیریت شعبه';
  }
  for (const { prefix } of ROLE_PREFIXES) {
    if (clean.startsWith(prefix)) {
      const rawUnit = clean.slice(prefix.length).trim();
      if (!rawUnit) return 'سایر سمت‌ها';
      const alias = UNIT_ALIAS_MAP[rawUnit];
      return alias ? alias.parentUnit : rawUnit;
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
  const explicit = (opt.itemGroup || '').trim();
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
  if (loc.includes('ریاست') || loc.includes('معاونت')) return 'مدیریت شعبه';
  if (loc.includes('فناوری') || loc.includes('سرور') || loc.includes('IT')) return 'فناوری اطلاعات';
  if (loc.includes('اداری') || loc.includes('دبیرخانه') || loc.includes('بایگانی')) return 'اداری';
  if (loc.includes('مالی') || loc.includes('حسابداری')) return 'مالی';
  if (loc.includes('اجرائیات') || loc.includes('اجراییات')) return 'اجرائیات';
  if (loc.includes('وصول') || loc.includes('درآمد') || loc.includes('مطالبات')) return 'وصول حق بیمه';
  if (loc.includes('فنی') || loc.includes('بیمه‌شدگان') || loc.includes('بیمه شدگان')) return 'فنی بیمه‌شدگان';
  if (loc.includes('مستمری')) return 'مستمری‌ها';
  if (loc.includes('نام‌نویسی') || loc.includes('نام نویسی') || loc.includes('انفرادی')) return 'نام‌نویسی';
  if (loc.includes('بازرسی')) return 'بازرسی';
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
