import { Asset } from '../types/taminnet';
import { toEnglishDigits, toPersianDigits } from './jalali';

export function normalizeAssetCode(raw: string): string {
  return toEnglishDigits(raw).trim().replace(/\s+/g, '');
}

export function normalizeBranchCode(raw: string): string {
  return toEnglishDigits(raw).replace(/[^0-9]/g, '').slice(0, 4);
}

/**
 * Ensures branch titles never duplicate the word «شعبه» (e.g. «شعبه شعبه اردکان»).
 */
export function formatBranchTitle(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return '';
  if (/^(شعبه|اداره\s*کل|اداره‌کل|ستاد)(\s|$)/.test(clean)) return clean;
  return `شعبه ${clean}`;
}

export function formatSubnetDisplay(prefix?: string | null): string {
  const clean = normalizeSubnetPrefix(prefix || '');
  return clean ? clean.replace(/\.$/, '') : '';
}

export function generateNextUnlabeledAssetCode(
  branchCode: string,
  existingBranchAssetCodes: string[]
): string {
  const digits = toEnglishDigits(branchCode || '').replace(/[^0-9]/g, '') || '0000';
  const prefix = `NT-${digits}-`;
  let maxSeq = 0;

  for (const raw of existingBranchAssetCodes) {
    const code = toEnglishDigits(raw || '').trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const seq = Number.parseInt(code.slice(prefix.length), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function isUnlabeledAsset(asset: { assetCode?: string | null; hasAssetTag?: boolean | number | null }): boolean {
  if (asset.hasAssetTag === false || asset.hasAssetTag === 0) return true;
  if (asset.hasAssetTag === true || asset.hasAssetTag === 1) return false;
  return toEnglishDigits(asset.assetCode || '').trim().toUpperCase().startsWith('NT-');
}

export function normalizeSubnetPrefix(raw: string): string {
  const cleaned = toEnglishDigits(raw).trim().replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  return cleaned.endsWith('.') ? cleaned : `${cleaned}.`;
}

export function normalizeLastOctet(raw: string): string {
  const digits = toEnglishDigits(raw).replace(/[^0-9]/g, '');
  if (!digits) return '';
  const n = Math.min(254, Math.max(0, Number(digits)));
  return n === 0 ? '' : String(n);
}

export function extractLastOctet(ipAddress: string, subnetPrefix: string): string {
  const unwrapped = extractDhcpOptionalIp(ipAddress);
  if (!unwrapped) return '';
  const normIp = toEnglishDigits(unwrapped).trim();
  const normPrefix = normalizeSubnetPrefix(subnetPrefix);
  if (normPrefix && normIp.startsWith(normPrefix)) {
    return normIp.slice(normPrefix.length);
  }
  const parts = normIp.split('.');
  return parts.length === 4 ? parts[3] : '';
}

export function composeIpAddress(subnetPrefix: string, lastOctet: string): string {
  const cleanOctet = normalizeLastOctet(lastOctet);
  if (!cleanOctet) return '';
  const cleanPrefix = normalizeSubnetPrefix(subnetPrefix);
  if (!cleanPrefix) return cleanOctet;
  return `${cleanPrefix}${cleanOctet}`;
}

export const DHCP_IP_VALUE = 'DHCP';

export function isDhcpIp(ip?: string | null): boolean {
  const clean = toEnglishDigits(ip || '').trim().toUpperCase();
  if (!clean) return false;
  return (
    clean === DHCP_IP_VALUE ||
    clean.startsWith(`${DHCP_IP_VALUE}:`) ||
    clean.startsWith(`${DHCP_IP_VALUE} `) ||
    clean.startsWith(`${DHCP_IP_VALUE}·`)
  );
}

/**
 * Extracts the optional known/reserved IP from a DHCP value (e.g. "DHCP:172.31.10.45" -> "172.31.10.45").
 * Returns "" for plain "DHCP", and returns the trimmed static IP for non-DHCP strings.
 */
export function extractDhcpOptionalIp(ip?: string | null): string {
  const clean = toEnglishDigits(ip || '').trim();
  if (!clean) return '';
  if (!isDhcpIp(clean)) return clean;
  const rest = clean.replace(/^dhcp\s*[:·\-]?\s*/i, '').trim();
  if (!rest || /^dhcp$/i.test(rest)) return '';
  return rest;
}

export function composeDhcpIp(optionalIp?: string | null): string {
  const cleanOptional = extractDhcpOptionalIp(optionalIp);
  return cleanOptional ? `${DHCP_IP_VALUE}:${cleanOptional}` : DHCP_IP_VALUE;
}

export function normalizeIpValue(raw?: string | null): string {
  const clean = toEnglishDigits(raw || '').trim();
  if (!clean) return '';
  if (isDhcpIp(clean)) {
    return composeDhcpIp(clean);
  }
  return clean;
}

export function formatIpDisplay(ip?: string | null): string {
  const clean = toEnglishDigits(ip || '').trim();
  if (!clean) return '';
  if (isDhcpIp(clean)) {
    const opt = extractDhcpOptionalIp(clean);
    return opt ? `${DHCP_IP_VALUE} · ${opt}` : DHCP_IP_VALUE;
  }
  return clean;
}

export function isVoipPhoneCategory(category?: string | null, subType?: string | null): boolean {
  const cat = (category || '').trim();
  const sub = (subType || '').trim().toLowerCase();
  return cat === 'تلفن VoIP' || (cat === 'تلفن' && sub === 'voip');
}

/**
 * Computes whether a device can share a wall/patch-panel node via a VoIP phone's built-in PC pass-through port.
 * Printers, switches, routers, etc. connect directly to their own exclusive node.
 */
export function supportsVoipPassThrough(category?: string | null): boolean {
  return category === 'کامپیوتر' || category === 'تبلت و لپ‌تاپ';
}

export function supportsHostName(category: string, subType = ''): boolean {
  return (
    category === 'کامپیوتر' ||
    category === 'تبلت و لپ‌تاپ' ||
    ((category === 'شبکه' || category === 'تجهیزات شبکه') && subType === 'سرور')
  );
}

export function normalizeHostName(raw?: string | null): string {
  return toEnglishDigits(raw || '')
    .trim()
    .replace(/\s+/g, '-')
    .toUpperCase();
}

/**
 * Resolves the explicit or inferred room classification ('PERSONNEL' | 'TECHNICAL' | 'STORAGE').
 * Explicit `locationType` always wins; legacy records fall back to `isStorage` and room name patterns.
 */
export function resolveLocationType(
  loc: { name?: string | null; isStorage?: number | boolean | null; locationType?: string | null } | string
): 'PERSONNEL' | 'TECHNICAL' | 'STORAGE' {
  if (typeof loc !== 'string') {
    const explicit = (loc.locationType || '').trim().toUpperCase();
    if (explicit === 'STORAGE' || explicit === 'TECHNICAL' || explicit === 'PERSONNEL') {
      return explicit;
    }
    if (loc.isStorage) return 'STORAGE';
  }
  const name = (typeof loc === 'string' ? loc : loc.name || '').trim();
  if (!name) return 'PERSONNEL';
  if (/^انبار/i.test(name) || name.includes('انبار ')) return 'STORAGE';
  if (
    /^(اتاق\s*(برق|سرور|تأسیسات|تاسیسات|مخابرات|رک|یو\s*پی\s*اس|ups)|موتورخانه|بایگانی\s*راکد|آبدارخانه)/i.test(name) ||
    name.includes('اتاق برق') ||
    name.includes('اتاق سرور')
  ) {
    return 'TECHNICAL';
  }
  return 'PERSONNEL';
}

/**
 * Identifies technical or storage rooms (e.g. اتاق برق، اتاق سرور، انبارها) that do not house personnel.
 * Used to keep employee unit filters and personnel Excel templates clean while keeping all rooms available for assets.
 */
export function isNonPersonnelLocation(
  loc: { name?: string | null; isStorage?: number | boolean | null; locationType?: string | null } | string
): boolean {
  return resolveLocationType(loc) !== 'PERSONNEL';
}

/**
 * Resolves the IT Officer display name for reports/headers: uses branch setting if set,
 * otherwise falls back to the registered employee whose role is IT Officer.
 */
export function resolveBranchItOfficer(
  branchItOfficerName: string | null | undefined,
  employees?: Array<{ fullName: string; roleTitle?: string; defaultLocation?: string }>
): string {
  const direct = (branchItOfficerName || '').trim();
  if (direct) return direct;
  if (!employees || employees.length === 0) return '';
  const lead = employees.find((e) => {
    const r = (e.roleTitle || '').trim();
    return r.includes('مسئول') && (r.includes('فناوری اطلاعات') || r.toLowerCase().includes('it'));
  });
  if (lead?.fullName) return lead.fullName.trim();
  const expert = employees.find((e) => {
    const r = (e.roleTitle || '').trim();
    const u = (e.defaultLocation || '').trim();
    return r.includes('فناوری اطلاعات') || u.includes('فناوری اطلاعات');
  });
  return expert?.fullName?.trim() || '';
}

export function defaultIpModeForAsset(
  category: string,
  hasSecondarySubnet: boolean,
  computerType = ''
): 'DHCP' | 'STATIC' {
  if (isVoipPhoneCategory(category, computerType)) return 'DHCP';
  if (supportsDualIp(category, computerType)) {
    return hasSecondarySubnet ? 'STATIC' : 'DHCP';
  }
  return 'STATIC';
}

export function supportsDualIp(category: string, subType = ''): boolean {
  return (
    category === 'کامپیوتر' ||
    category === 'تبلت و لپ‌تاپ' ||
    ((category === 'شبکه' || category === 'تجهیزات شبکه') && subType === 'سرور')
  );
}

export function isNetworkDefaultCategory(category: string, subType = ''): boolean {
  return (
    category === 'کامپیوتر' ||
    category === 'تبلت و لپ‌تاپ' ||
    category === 'چاپگر' ||
    isVoipPhoneCategory(category, subType) ||
    category === 'شبکه' ||
    category === 'تجهیزات شبکه' ||
    (category === 'ذخیره‌ساز' && subType === 'NAS') ||
    ((category === 'نظارتی' || category === 'صوتی، تصویری و نظارتی') &&
      (subType === 'دوربین مداربسته' || subType === 'NVR'))
  );
}

export function formatDualIpPair(ip1?: string | null, ip2?: string | null): string {
  if (isDhcpIp(ip1)) return formatIpDisplay(ip1);
  return [(ip1 || '').trim(), (ip2 || '').trim()].filter(Boolean).join(' / ');
}

export function formatBranchRanges(subnetPrefix?: string | null, secondarySubnetPrefix?: string | null): string {
  const p1 = formatSubnetDisplay(subnetPrefix);
  const p2 = formatSubnetDisplay(secondarySubnetPrefix);
  if (p1 && p2) return `\u2066${p1}\u2069 و \u2066${p2}\u2069`;
  if (p1) return `\u2066${p1}\u2069`;
  if (p2) return `\u2066${p2}\u2069`;
  return '';
}

export function formatCurrencyRial(amount: number | null | undefined): string {
  if (!amount || amount <= 0) return '۰ تومان';
  return `${toPersianDigits(Math.round(amount).toLocaleString('en-US'))} تومان`;
}

/**
 * Wraps an LTR technical token (e.g. `20"`, `Samsung S20H315B Plus`, `1 TB`, `RAM 16 GB`)
 * with Unicode Left-to-Right Isolate (U+2066..U+2069) so trailing punctuation such as `"`
 * stays glued to the number/text inside RTL Persian tables and cards.
 */
export function isolateLtr(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  return `\u2066${clean}\u2069`;
}

const PERSIAN_SCRIPT_RE = /[\u0600-\u06FF]/;
const LATIN_OR_DIGIT_RE = /[A-Za-z0-9]/;

/**
 * Returns true when text contains no Persian/Arabic script and has Latin letters or digits
 * (e.g. `16 GB`, `24"`, `2 kVA`, `Intel Core i5`, `Samsung`, `Rack 1`).
 */
export function isLtrText(raw?: string | null): boolean {
  const clean = (raw || '').trim();
  if (!clean) return false;
  if (PERSIAN_SCRIPT_RE.test(clean)) return false;
  return LATIN_OR_DIGIT_RE.test(clean);
}

/**
 * Ensures LTR tokens inside native RTL `<select>` elements never reverse character order
 * (e.g. prevents `16 GB` from rendering as `GB 16` or `24"` as `"24`).
 */
export function formatBidiLabel(raw?: string | null): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (isLtrText(clean)) return `\u200E${clean}\u200E`;
  return clean;
}

export function buildAssetDisplayTitle(asset: Pick<
  Asset,
  | 'category'
  | 'computerType'
  | 'brand'
  | 'model'
  | 'caseName'
  | 'motherboard'
  | 'cpuType'
  | 'screenSize'
  | 'powerRating'
> & { storageDetails?: string }): string {
  const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
  if (isCase) {
    const parts = [
      'کیس کامپیوتر',
      asset.caseName ? isolateLtr(asset.caseName) : '',
      asset.cpuType ? isolateLtr(asset.cpuType) : '',
    ].filter(Boolean);
    return parts.join(' | ');
  }
  const isServer =
    (asset.category === 'کامپیوتر' || asset.category === 'شبکه' || asset.category === 'تجهیزات شبکه') &&
    asset.computerType === 'سرور';
  const selfDescriptiveSubTypes = new Set([
    'هارد اکسترنال',
    'فلش مموری',
    'دی‌وی‌دی رایتر اکسترنال',
    'NAS',
    'دوربین مداربسته',
    'NVR',
    'تلویزیون',
    'وب‌کم',
    'میکروفن بی‌سیم',
    'تبلت',
    'گوشی موبایل',
    'اسکنر اثر انگشت',
  ]);
  const typeLabel = asset.computerType
    ? asset.category === 'کامپیوتر' || selfDescriptiveSubTypes.has(asset.computerType)
      ? asset.computerType
      : `${asset.category} (${asset.computerType})`
    : asset.category;
  const brandModel = [asset.brand, asset.model].filter(Boolean).join(' ');
  const isTv =
    (asset.category === 'نظارتی' || asset.category === 'صوتی، تصویری و نظارتی') &&
    asset.computerType === 'تلویزیون';
  const isExternalStorage =
    asset.category === 'ذخیره‌ساز' ||
    asset.category === 'ذخیره‌سازی و درایو اکسترنال' ||
    ((asset.category === 'نظارتی' || asset.category === 'صوتی، تصویری و نظارتی') && asset.computerType === 'NVR');
  const parts = [
    typeLabel,
    brandModel ? isolateLtr(brandModel) : '',
    isServer && !brandModel && asset.cpuType ? isolateLtr(asset.cpuType) : '',
    (asset.category === 'مانیتور' || isTv) && asset.screenSize ? isolateLtr(asset.screenSize) : '',
    isExternalStorage && asset.storageDetails ? isolateLtr(asset.storageDetails) : '',
    (asset.category === 'UPS' || asset.category === 'یو‌پی‌اس') && asset.powerRating ? isolateLtr(asset.powerRating) : '',
  ].filter(Boolean);
  return parts.join(' | ');
}

/**
 * Concise model/hardware title WITHOUT repeating the category or subtype prefix
 * (e.g. `Yealink T21P E2`, `Samsung S20H315B Plus | 20"`, `Green | Intel Core i5`).
 * Use wherever the category/role is already displayed in an adjacent column or card header.
 */
export function buildAssetShortModelTitle(asset: Pick<
  Asset,
  | 'category'
  | 'computerType'
  | 'brand'
  | 'model'
  | 'caseName'
  | 'motherboard'
  | 'cpuType'
  | 'screenSize'
  | 'powerRating'
> & { storageDetails?: string }): string {
  const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
  if (isCase) {
    const parts = [
      asset.caseName ? isolateLtr(asset.caseName) : '',
      asset.cpuType ? isolateLtr(asset.cpuType) : '',
      !asset.caseName && !asset.cpuType && asset.motherboard ? isolateLtr(asset.motherboard) : '',
    ].filter(Boolean);
    return parts.length > 0 ? parts.join(' | ') : 'کیس کامپیوتر';
  }
  const isServer =
    (asset.category === 'کامپیوتر' || asset.category === 'شبکه' || asset.category === 'تجهیزات شبکه') &&
    asset.computerType === 'سرور';
  const brandModel = [asset.brand, asset.model].filter(Boolean).join(' ').trim();
  const isTv =
    (asset.category === 'نظارتی' || asset.category === 'صوتی، تصویری و نظارتی') &&
    asset.computerType === 'تلویزیون';
  const isExternalStorage =
    asset.category === 'ذخیره‌ساز' ||
    asset.category === 'ذخیره‌سازی و درایو اکسترنال' ||
    ((asset.category === 'نظارتی' || asset.category === 'صوتی، تصویری و نظارتی') && asset.computerType === 'NVR');
  const parts = [
    brandModel ? isolateLtr(brandModel) : '',
    isServer && !brandModel && asset.cpuType ? isolateLtr(asset.cpuType) : '',
    (asset.category === 'مانیتور' || isTv) && asset.screenSize ? isolateLtr(asset.screenSize) : '',
    isExternalStorage && asset.storageDetails ? isolateLtr(asset.storageDetails) : '',
    (asset.category === 'UPS' || asset.category === 'یو‌پی‌اس') && asset.powerRating ? isolateLtr(asset.powerRating) : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' | ') : buildAssetDisplayTitle(asset);
}

/**
 * Returns ONLY non-redundant technical specifications not already shown in `buildAssetDisplayTitle`.
 * Returns an empty string when there are no extra technical details beyond the main title.
 */
export function buildAssetSpecSummary(asset: Asset): string {
  const isComputer = asset.category === 'کامپیوتر';
  const isCase = isComputer && asset.computerType === 'کیس';
  const isServer = (isComputer || asset.category === 'شبکه' || asset.category === 'تجهیزات شبکه') && asset.computerType === 'سرور';
  if (isComputer || asset.category === 'تبلت و لپ‌تاپ' || isServer) {
    // For Case, title already contains caseName + cpuType; for others, title already contains brand + model.
    const cpuPart = isCase
      ? (asset.cpuSeries || '').trim()
      : [asset.cpuType, asset.cpuSeries].filter(Boolean).join(' ').trim();
    const parts = [
      cpuPart ? isolateLtr(cpuPart) : '',
      asset.ramSize ? isolateLtr(`RAM ${asset.ramSize}`) : '',
      asset.storageDetails ? isolateLtr(asset.storageDetails) : '',
      asset.motherboard ? `مادربورد ${isolateLtr(asset.motherboard)}` : '',
      asset.serialNumber ? `سریال ${isolateLtr(asset.serialNumber)}` : '',
    ].filter(Boolean);
    return parts.join(' | ');
  }
  if (asset.serialNumber) {
    return `سریال ${isolateLtr(asset.serialNumber)}`;
  }
  return '';
}

export function sanitizeAssetByCategory<T extends Partial<Asset>>(input: T): T {
  const out = { ...input };
  if (out.category === 'تجهیزات شبکه') {
    out.category = 'شبکه';
  }
  const category = out.category || '';
  const isComputer = category === 'کامپیوتر';
  const isCase = isComputer && out.computerType === 'کیس';
  const isServer = (isComputer || category === 'شبکه') && out.computerType === 'سرور';
  const isUps = category === 'UPS' || category === 'یو‌پی‌اس';

  if (out.assetCode !== undefined) {
    out.assetCode = normalizeAssetCode(out.assetCode);
  }
  if (out.serialNumber !== undefined) {
    out.serialNumber = toEnglishDigits(out.serialNumber).trim();
  }
  if (out.ipAddress !== undefined) {
    out.ipAddress = normalizeIpValue(out.ipAddress);
  }
  if (out.secondaryIpAddress !== undefined) {
    const cleanSec = toEnglishDigits(out.secondaryIpAddress).trim();
    out.secondaryIpAddress = isDhcpIp(cleanSec) ? '' : cleanSec;
  }
  if (out.hostName !== undefined) {
    out.hostName = normalizeHostName(out.hostName);
  }
  if (out.macAddress !== undefined) {
    out.macAddress = toEnglishDigits(out.macAddress).trim().toUpperCase();
  }
  if (out.voipExtension !== undefined) {
    out.voipExtension = toEnglishDigits(out.voipExtension).trim();
  }

  // Only Windows-capable categories with Static IP support secondary static IP
  if (
    !supportsDualIp(category, out.computerType || '') ||
    out.isNetworkEnabled === 0 ||
    isDhcpIp(out.ipAddress)
  ) {
    out.secondaryIpAddress = '';
  }

  if (!supportsHostName(category, out.computerType || '')) {
    out.hostName = '';
  }

  // NOTE: computerType stores universal Equipment SubType (زیرگروه) across all categories!
  const isComputerFamily = isComputer || category === 'تبلت و لپ‌تاپ' || isServer;
  const isExternalStorage =
    category === 'ذخیره‌ساز' ||
    category === 'ذخیره‌سازی و درایو اکسترنال' ||
    ((category === 'نظارتی' || category === 'صوتی، تصویری و نظارتی') && out.computerType === 'NVR');
  const isTv =
    (category === 'نظارتی' || category === 'صوتی، تصویری و نظارتی') && out.computerType === 'تلویزیون';
  if (!isComputerFamily) {
    out.cpuType = '';
    out.cpuSeries = '';
    out.ramSize = '';
    if (!isExternalStorage) {
      out.storageDetails = '';
    }
    out.motherboard = '';
    out.caseName = '';
  } else {
    if (!isCase) {
      out.caseName = '';
    }
    if (!(isComputer || isServer)) {
      out.motherboard = '';
    }
  }
  if (isCase) {
    out.brand = '';
    out.model = '';
  }

  if (category !== 'مانیتور' && !isTv) {
    out.screenSize = '';
  }
  if (!isUps) {
    out.powerRating = '';
  }
  if (!isVoipPhoneCategory(category, out.computerType)) {
    out.voipExtension = '';
  }

  return out;
}

/**
 * Strips invisible Unicode BiDi isolate/override/mark control characters (LRI/RLI/PDI/LRM/RLM/LRE/RLE/PDF)
 * so Microsoft Excel never renders visible dotted [LRI]/[PDI] boxes in cells.
 */
export function stripBidiControls(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .trim();
}

/**
 * Strict network node occupancy role:
 * - 'COMPUTER': Workstation/Laptop/MiniPC/AIO/ThinClient (supports max 1 pass-through VoIP phone)
 * - 'VOIP': VoIP Phone (supports max 1 pass-through Computer)
 * - 'EXCLUSIVE': Any other device (Scanner, Printer, Fax, Switch, Router, Server, CCTV, UPS, etc.)
 *   requires an EXCLUSIVE patch-panel node and CANNOT share with any other device.
 */
export type NodeDeviceRole = 'COMPUTER' | 'VOIP' | 'EXCLUSIVE';

export function classifyNodeRole(category?: string | null, subType?: string | null): NodeDeviceRole {
  const cat = (category || '').trim();
  const sub = (subType || '').trim();
  if (isVoipPhoneCategory(cat, sub)) {
    return 'VOIP';
  }
  if (cat === 'کامپیوتر') {
    if (sub === 'سرور') return 'EXCLUSIVE';
    return 'COMPUTER';
  }
  if (cat === 'تبلت و لپ‌تاپ' && (!sub || sub === 'لپ‌تاپ')) {
    return 'COMPUTER';
  }
  return 'EXCLUSIVE';
}

export function canShareNetworkNode(roleA: NodeDeviceRole, roleB: NodeDeviceRole): boolean {
  return (roleA === 'COMPUTER' && roleB === 'VOIP') || (roleA === 'VOIP' && roleB === 'COMPUTER');
}

export interface NodeOccupancyEvaluation {
  state: 'FREE' | 'RESERVED' | 'SHAREABLE' | 'CONFLICT' | 'FAULTY';
  conflictingAssets: Asset[];
  companionAsset: Asset | null;
  reason: string;
}

/**
 * Evaluates whether a patch-panel node can accept an incoming asset under strict rules:
 * - Max 1 Computer + 1 VoIP Phone on a single node (Pass-Through)
 * - Any other device requires an exclusive node
 * - Faulty ports cannot be assigned
 */
export function evaluateNodeOccupancy(
  node: { status?: string; nodeCode?: string } | null | undefined,
  assetsOnNode: Asset[],
  incomingCategory?: string | null,
  incomingSubType?: string | null,
  excludeAssetId?: number | null
): NodeOccupancyEvaluation {
  if (node?.status === 'faulty') {
    return {
      state: 'FAULTY',
      conflictingAssets: [],
      companionAsset: null,
      reason: 'این پورت به عنوان معیوب ثبت شده و قابل اتصال نیست.',
    };
  }

  const incomingRole = classifyNodeRole(incomingCategory, incomingSubType);
  const others = assetsOnNode.filter((a) => excludeAssetId == null || a.id !== excludeAssetId);

  if (others.length === 0) {
    if (node?.status === 'reserved') {
      return {
        state: 'RESERVED',
        conflictingAssets: [],
        companionAsset: null,
        reason: 'پورت رزروشده (قابل تخصیص)',
      };
    }
    return {
      state: 'FREE',
      conflictingAssets: [],
      companionAsset: null,
      reason: 'پورت آزاد',
    };
  }

  const conflictingAssets: Asset[] = [];
  let companionAsset: Asset | null = null;

  for (const other of others) {
    const otherRole = classifyNodeRole(other.category, other.computerType);
    if (canShareNetworkNode(incomingRole, otherRole) && !companionAsset) {
      companionAsset = other;
    } else {
      conflictingAssets.push(other);
    }
  }

  if (conflictingAssets.length === 0 && companionAsset) {
    return {
      state: 'SHAREABLE',
      conflictingAssets: [],
      companionAsset,
      reason:
        incomingRole === 'VOIP'
          ? 'قابل اتصال عبوری (Pass-Through) همراه با کامپیوتر'
          : 'قابل اتصال عبوری (Pass-Through) همراه با تلفن VoIP',
    };
  }

  const names = conflictingAssets
    .map((a) => `${buildAssetDisplayTitle(a)} (${a.assetCode})`)
    .join(' و ');
  const ruleHint =
    incomingRole === 'EXCLUSIVE'
      ? 'این تجهیز نیاز به نود اختصاصی دارد و نمی‌تواند با تجهیز دیگری روی یک نود مشترک باشد.'
      : 'هر نود شبکه حداکثر یک کامپیوتر و یک تلفن VoIP را به‌صورت هم‌زمان پشتیبانی می‌کند.';

  return {
    state: 'CONFLICT',
    conflictingAssets,
    companionAsset,
    reason: `نود در اختیار ${names} است. ${ruleHint}`,
  };
}

