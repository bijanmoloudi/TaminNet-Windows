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
  return /^شعبه(\s|$)/.test(clean) ? clean : `شعبه ${clean}`;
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
  if (!ipAddress) return '';
  const normIp = toEnglishDigits(ipAddress).trim();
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

export function supportsDualIp(category: string, subType = ''): boolean {
  return (
    category === 'کامپیوتر' ||
    category === 'تبلت و لپ‌تاپ' ||
    (category === 'تجهیزات شبکه' && subType === 'سرور')
  );
}

export function isNetworkDefaultCategory(category: string): boolean {
  return (
    category === 'کامپیوتر' ||
    category === 'تبلت و لپ‌تاپ' ||
    category === 'چاپگر' ||
    category === 'تلفن VoIP' ||
    category === 'تجهیزات شبکه'
  );
}

export function formatDualIpPair(ip1?: string | null, ip2?: string | null): string {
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

export function buildAssetDisplayTitle(asset: Pick<
  Asset,
  'category' | 'computerType' | 'brand' | 'model' | 'caseName' | 'motherboard' | 'cpuType' | 'screenSize' | 'powerRating'
>): string {
  const isCase = asset.category === 'کامپیوتر' && asset.computerType === 'کیس';
  if (isCase) {
    const parts = [
      'کیس کامپیوتر',
      asset.caseName || '',
      asset.cpuType || '',
    ].filter(Boolean);
    return parts.join(' | ');
  }
  const isServer =
    (asset.category === 'کامپیوتر' || asset.category === 'تجهیزات شبکه') && asset.computerType === 'سرور';
  const typeLabel = asset.computerType
    ? asset.category === 'کامپیوتر'
      ? asset.computerType
      : `${asset.category} (${asset.computerType})`
    : asset.category;
  const brandModel = [asset.brand, asset.model].filter(Boolean).join(' ');
  const parts = [
    typeLabel,
    brandModel,
    isServer && !brandModel && asset.cpuType ? asset.cpuType : '',
    asset.category === 'مانیتور' && asset.screenSize ? asset.screenSize : '',
    (asset.category === 'UPS' || asset.category === 'یو‌پی‌اس') && asset.powerRating ? asset.powerRating : '',
  ].filter(Boolean);
  return parts.join(' | ');
}

export function buildAssetSpecSummary(asset: Asset): string {
  const isComputer = asset.category === 'کامپیوتر';
  const isCase = isComputer && asset.computerType === 'کیس';
  const isServer = (isComputer || asset.category === 'تجهیزات شبکه') && asset.computerType === 'سرور';
  if (isComputer || asset.category === 'تبلت و لپ‌تاپ' || isServer) {
    const parts = [
      isCase && asset.caseName ? `کیس ${asset.caseName}` : '',
      !isCase && (asset.brand || asset.model) ? [asset.brand, asset.model].filter(Boolean).join(' ') : '',
      asset.motherboard ? `مادربورد ${asset.motherboard}` : '',
      asset.cpuType ? [asset.cpuType, asset.cpuSeries].filter(Boolean).join(' ') : '',
      asset.ramSize ? `RAM ${asset.ramSize}` : '',
      asset.storageDetails ? asset.storageDetails : '',
    ].filter(Boolean);
    return parts.join(' | ') || '—';
  }
  if (asset.category === 'مانیتور') {
    return [asset.brand, asset.model, asset.screenSize].filter(Boolean).join(' | ') || '—';
  }
  if (asset.category === 'UPS' || asset.category === 'یو‌پی‌اس') {
    return [asset.computerType, asset.brand, asset.model, asset.powerRating].filter(Boolean).join(' | ') || '—';
  }
  if (asset.category === 'تلفن VoIP') {
    return [asset.brand, asset.model, asset.voipExtension ? `داخلی ${asset.voipExtension}` : ''].filter(Boolean).join(' | ') || '—';
  }
  return [asset.computerType, asset.brand, asset.model, asset.serialNumber ? `سریال ${asset.serialNumber}` : '']
    .filter(Boolean)
    .join(' | ') || '—';
}

export function sanitizeAssetByCategory<T extends Partial<Asset>>(input: T): T {
  const out = { ...input };
  const category = out.category || '';
  const isComputer = category === 'کامپیوتر';
  const isCase = isComputer && out.computerType === 'کیس';
  const isServer = (isComputer || category === 'تجهیزات شبکه') && out.computerType === 'سرور';
  const isUps = category === 'UPS' || category === 'یو‌پی‌اس';

  if (out.assetCode !== undefined) {
    out.assetCode = normalizeAssetCode(out.assetCode);
  }
  if (out.serialNumber !== undefined) {
    out.serialNumber = toEnglishDigits(out.serialNumber).trim();
  }
  if (out.ipAddress !== undefined) {
    out.ipAddress = toEnglishDigits(out.ipAddress).trim();
  }
  if (out.secondaryIpAddress !== undefined) {
    out.secondaryIpAddress = toEnglishDigits(out.secondaryIpAddress).trim();
  }
  if (out.macAddress !== undefined) {
    out.macAddress = toEnglishDigits(out.macAddress).trim().toUpperCase();
  }
  if (out.voipExtension !== undefined) {
    out.voipExtension = toEnglishDigits(out.voipExtension).trim();
  }

  // Only Windows-capable categories support secondary static IP
  if (!supportsDualIp(category, out.computerType || '') || out.isNetworkEnabled === 0) {
    out.secondaryIpAddress = '';
  }

  // NOTE: computerType stores universal Equipment SubType (زیرگروه) across all categories!
  const isComputerFamily = isComputer || category === 'تبلت و لپ‌تاپ' || isServer;
  if (!isComputerFamily) {
    out.cpuType = '';
    out.cpuSeries = '';
    out.ramSize = '';
    out.storageDetails = '';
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

  if (category !== 'مانیتور') {
    out.screenSize = '';
  }
  if (!isUps) {
    out.powerRating = '';
  }
  if (category !== 'تلفن VoIP') {
    out.voipExtension = '';
  }

  return out;
}
