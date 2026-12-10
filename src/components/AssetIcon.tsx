import React from 'react';
import {
  BatteryCharging,
  Camera,
  Cpu,
  Disc3,
  Droplet,
  Fingerprint,
  HardDrive,
  Keyboard,
  Laptop,
  Mic,
  Monitor,
  Mouse,
  Package,
  PcCase,
  Phone,
  PhoneCall,
  Printer,
  Router,
  ScanLine,
  Server,
  Smartphone,
  Tablet,
  Tv,
  Usb,
  Video,
} from 'lucide-react';

interface AssetIconProps {
  category?: string | null;
  computerType?: string | null;
  className?: string;
  colored?: boolean;
}

export function getAssetCategoryColor(category?: string | null, computerType?: string | null): string {
  const cat = (category || '').trim();
  const sub = (computerType || '').trim();
  if (cat === 'کامپیوتر') {
    if (sub === 'سرور') return 'text-violet-600 dark:text-violet-400';
    if (sub === 'لپ‌تاپ') return 'text-indigo-600 dark:text-indigo-400';
    return 'text-sky-600 dark:text-sky-400';
  }
  if (cat === 'مانیتور') {
    return 'text-blue-600 dark:text-blue-400';
  }
  if (cat === 'چاپگر' || cat.includes('چاپگر') || cat.includes('پرینتر') || cat === 'فکس') {
    return 'text-emerald-600 dark:text-emerald-400';
  }
  if (cat === 'اسکنر' || cat.includes('اسکنر')) {
    if (sub.includes('اثر انگشت')) return 'text-fuchsia-600 dark:text-fuchsia-400';
    return 'text-cyan-600 dark:text-cyan-400';
  }
  if (cat === 'تلفن VoIP' || (cat === 'تلفن' && sub.toLowerCase() === 'voip') || cat.toLowerCase().includes('voip')) {
    return 'text-teal-600 dark:text-teal-400';
  }
  if (cat === 'تلفن' || cat === 'تلفن آنالوگ (رومیزی)' || cat.includes('تلفن')) {
    return 'text-emerald-700 dark:text-emerald-400';
  }
  if (cat === 'موبایل و تبلت' || cat === 'تبلت و لپ‌تاپ') {
    return 'text-indigo-600 dark:text-indigo-400';
  }
  if (cat === 'ذخیره‌ساز' || cat === 'ذخیره‌سازی و درایو اکسترنال') {
    if (sub === 'NAS') return 'text-blue-600 dark:text-blue-400';
    return 'text-amber-600 dark:text-amber-400';
  }
  if (cat === 'نظارتی' || cat === 'صوتی، تصویری و نظارتی') {
    if (sub.includes('دوربین') || sub === 'NVR') return 'text-rose-600 dark:text-rose-400';
    if (sub.includes('تلویزیون')) return 'text-purple-600 dark:text-purple-400';
    if (sub.includes('میکروفن')) return 'text-orange-600 dark:text-orange-400';
    return 'text-violet-600 dark:text-violet-400';
  }
  if (cat === 'شبکه' || cat === 'تجهیزات شبکه' || cat.includes('شبکه') || cat.includes('سوئیچ') || cat.includes('روتر')) {
    return 'text-blue-600 dark:text-blue-400';
  }
  if (cat === 'یو‌پی‌اس' || cat === 'UPS' || cat === 'UPS و برق' || cat.toUpperCase().includes('UPS') || cat.includes('برق')) {
    return 'text-amber-600 dark:text-amber-400';
  }
  return 'text-slate-500 dark:text-slate-400';
}

export const AssetIcon: React.FC<AssetIconProps> = ({
  category,
  computerType,
  className = 'h-4 w-4',
  colored = true,
}) => {
  const cat = (category || '').trim();
  const sub = (computerType || '').trim();
  const colorClass = colored ? getAssetCategoryColor(cat, sub) : '';
  const combined = `${className} shrink-0 ${colorClass}`.trim();

  if (cat === 'کامپیوتر') {
    if (sub === 'لپ‌تاپ') return <Laptop className={combined} />;
    if (sub === 'مانیتور' || sub === 'آل‌این‌وان' || sub.toLowerCase().includes('all-in-one')) {
      return <Monitor className={combined} />;
    }
    if (sub === 'سرور') return <Server className={combined} />;
    if (sub === 'تین‌کلاینت' || sub === 'مینی‌کیس') return <Cpu className={combined} />;
    return <PcCase className={combined} />;
  }
  if (cat === 'مانیتور') {
    return <Monitor className={combined} />;
  }
  if (cat === 'چاپگر' || cat.includes('چاپگر') || cat.includes('پرینتر') || cat === 'فکس') {
    return <Printer className={combined} />;
  }
  if (cat === 'اسکنر' || cat.includes('اسکنر')) {
    if (sub.includes('اثر انگشت')) return <Fingerprint className={combined} />;
    return <ScanLine className={combined} />;
  }
  if (cat === 'تلفن VoIP' || (cat === 'تلفن' && sub.toLowerCase() === 'voip') || cat.toLowerCase().includes('voip')) {
    return <Phone className={combined} />;
  }
  if (cat === 'تلفن' || cat === 'تلفن آنالوگ (رومیزی)' || cat.includes('تلفن')) {
    return <PhoneCall className={combined} />;
  }
  if (cat === 'موبایل و تبلت' || cat === 'تبلت و لپ‌تاپ') {
    if (sub === 'لپ‌تاپ') return <Laptop className={combined} />;
    if (sub.includes('موبایل') || sub.includes('گوشی')) return <Smartphone className={combined} />;
    return <Tablet className={combined} />;
  }
  if (cat === 'ذخیره‌ساز' || cat === 'ذخیره‌سازی و درایو اکسترنال') {
    if (sub === 'NAS') return <Server className={combined} />;
    if (sub.includes('فلش')) return <Usb className={combined} />;
    if (sub.includes('دی‌وی‌دی') || sub.includes('DVD')) return <Disc3 className={combined} />;
    return <HardDrive className={combined} />;
  }
  if (cat === 'نظارتی' || cat === 'صوتی، تصویری و نظارتی') {
    if (sub === 'NVR') return <HardDrive className={combined} />;
    if (sub.includes('تلویزیون')) return <Tv className={combined} />;
    if (sub.includes('وب‌کم')) return <Video className={combined} />;
    if (sub.includes('میکروفن')) return <Mic className={combined} />;
    return <Camera className={combined} />;
  }
  if (cat === 'شبکه' || cat === 'تجهیزات شبکه' || cat.includes('شبکه') || cat.includes('سوئیچ') || cat.includes('روتر')) {
    if (sub === 'سرور') return <Server className={combined} />;
    return <Router className={combined} />;
  }
  if (cat === 'یو‌پی‌اس' || cat === 'UPS' || cat === 'UPS و برق' || cat.toUpperCase().includes('UPS') || cat.includes('برق')) {
    return <BatteryCharging className={combined} />;
  }
  return <Package className={combined} />;
};

interface ConsumableIconProps {
  category?: string | null;
  className?: string;
  colored?: boolean;
}

export const ConsumableIcon: React.FC<ConsumableIconProps> = ({
  category,
  className = 'h-3.5 w-3.5',
  colored = true,
}) => {
  const cat = (category || '').trim();
  if (cat === 'ماوس' || cat.includes('ماوس')) {
    return <Mouse className={`${className} shrink-0 ${colored ? 'text-sky-600 dark:text-sky-400' : ''}`.trim()} />;
  }
  if (cat === 'کیبورد' || cat.includes('کیبورد') || cat.includes('صفحه‌کلید')) {
    return <Keyboard className={`${className} shrink-0 ${colored ? 'text-indigo-600 dark:text-indigo-400' : ''}`.trim()} />;
  }
  if (cat === 'کارتریج' || cat.includes('کارتریج') || cat.includes('تونر')) {
    return <Droplet className={`${className} shrink-0 ${colored ? 'text-amber-600 dark:text-amber-400' : ''}`.trim()} />;
  }
  return <Package className={`${className} shrink-0 ${colored ? 'text-slate-500 dark:text-slate-400' : ''}`.trim()} />;
};
