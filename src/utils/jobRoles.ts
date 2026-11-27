import type { ConfigOption } from '../types/taminnet';

export interface JobRoleUnitGroup {
  unitName: string;
  roles: ConfigOption[];
}

const STANDARD_UNIT_ORDER: string[] = [
  'مدیریت شعبه',
  'فناوری اطلاعات',
  'اداری',
  'مالی',
  'اجرائیات',
  'وصول حق بیمه',
  'فنی بیمه‌شدگان',
  'نام‌نویسی',
  'بازرسی',
];

/**
 * Maps sub-unit role suffixes to their parent organizational unit in Tamin branches:
 * - «مطالبات» is a sub-unit of «وصول حق بیمه»
 * - «تعهدات بیمه‌ای» is a sub-unit of «فنی بیمه‌شدگان»
 */
const UNIT_ALIAS_MAP: Record<string, { parentUnit: string; subRank: number }> = {
  'مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'وصول مطالبات': { parentUnit: 'وصول حق بیمه', subRank: 1 },
  'تعهدات بیمه‌ای': { parentUnit: 'فنی بیمه‌شدگان', subRank: 1 },
  'تعهدات بیمه ای': { parentUnit: 'فنی بیمه‌شدگان', subRank: 1 },
  'فنی بیمه شدگان': { parentUnit: 'فنی بیمه‌شدگان', subRank: 0 },
  'فنی بیمه‌شدگان': { parentUnit: 'فنی بیمه‌شدگان', subRank: 0 },
  'نام نویسی': { parentUnit: 'نام‌نویسی', subRank: 0 },
  'اجراییات': { parentUnit: 'اجرائیات', subRank: 0 },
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

function classifyJobRole(title: string): { unitName: string; subRank: number; rank: number; unitOrder: number } {
  const clean = title.trim();
  if (clean === 'رئیس شعبه') {
    return { unitName: 'مدیریت شعبه', subRank: 0, rank: 1, unitOrder: 0 };
  }
  if (clean === 'معاون شعبه') {
    return { unitName: 'مدیریت شعبه', subRank: 0, rank: 2, unitOrder: 0 };
  }

  for (const { prefix, rank } of ROLE_PREFIXES) {
    if (clean.startsWith(prefix)) {
      const rawUnit = clean.slice(prefix.length).trim() || 'سایر سمت‌ها';
      const alias = UNIT_ALIAS_MAP[rawUnit];
      const unitName = alias ? alias.parentUnit : rawUnit;
      const subRank = alias ? alias.subRank : 0;
      const idx = STANDARD_UNIT_ORDER.indexOf(unitName);
      return {
        unitName,
        subRank,
        rank,
        unitOrder: idx >= 0 ? idx : STANDARD_UNIT_ORDER.length + 1,
      };
    }
  }

  return { unitName: 'سایر سمت‌ها', subRank: 0, rank: 99, unitOrder: STANDARD_UNIT_ORDER.length + 10 };
}

/**
 * Groups organizational job roles by their parent unit so that e.g.
 * «مسئول وصول حق بیمه»، «کارشناس وصول حق بیمه» و «مسئول مطالبات» appear together under «وصول حق بیمه»,
 * and «مسئول تعهدات بیمه‌ای» appears under «فنی بیمه‌شدگان».
 */
export function groupJobRolesByUnit(options: ConfigOption[]): JobRoleUnitGroup[] {
  const buckets = new Map<
    string,
    { unitOrder: number; items: Array<{ opt: ConfigOption; subRank: number; rank: number }> }
  >();

  for (const opt of options) {
    const { unitName, subRank, rank, unitOrder } = classifyJobRole(opt.optionValue);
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
 * Returns a flat list of job role strings sorted by parent unit so roles of the same unit
 * appear right next to each other in dropdowns.
 */
export function sortJobRoleNamesByUnit(options: ConfigOption[]): string[] {
  return groupJobRolesByUnit(options).flatMap((g) => g.roles.map((r) => r.optionValue));
}
