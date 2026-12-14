import React, { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Compass, X } from 'lucide-react';
import type { AppEdition } from '../types/taminnet';
import { toPersianDigits } from '../utils/jalali';

export interface TourStep {
  selector?: string;
  title: string;
  description: string;
  placement?: 'bottom' | 'top' | 'left' | 'right' | 'center';
}

function buildToursByTab(edition: AppEdition = 'BRANCH'): Record<string, TourStep[]> {
  const isHq = edition === 'HQ';
  const unitNoun = isHq ? 'اداره کل' : 'شعبه';

  return {
    provincial: [
      {
        selector: '[data-tour="provincial-controls"]',
        title: 'کنترل‌های بروزرسانی و خروجی تجمیعی استان',
        description:
          'از این نوار ابزار می‌توانید گزارش تجمیعی کل استان یا شعب انتخاب‌شده را به‌صورت فایل اکسل استاندارد و آماده چاپ دانلود کنید و لیست داده‌های دریافتی را بازخوانی نمایید.',
      },
      {
        selector: '[data-tour="provincial-kpis"]',
        title: 'شاخص‌های کلیدی وضعیت استان',
        description:
          'خلاصه آمار تجمیعی شامل تعداد کل تجهیزات، اموال فعال، اقلام انبار، تیکت‌های تعمیراتی باز و پرسنل ثبت‌شده در اداره کل و شعب تابعه در این کارت‌ها نمایش داده می‌شود.',
      },
      {
        selector: '[data-tour="provincial-table"]',
        title: 'جدول مقایسه‌ای اداره کل و شعب استان',
        description:
          'در این جدول وضعیت به‌روزرسانی، آمار اموال و آخرین زمان همگام‌سازی هر واحد مشخص است. با تیک زدن هر ردیف می‌توانید خروجی اکسل ترکیبی بگیرید و با دکمه «مشاهده» وارد صفحه همان واحد شوید.',
      },
      {
        selector: '[data-tour="provincial-workbench"]',
        title: 'میز کار و دریافت خودکار از شعب (FTP)',
        description:
          'آخرین وضعیت دریافت فایل‌های شبانه شعب از سرور FTP و دسترسی سریع به تنظیمات جمع‌آوری استانی در این بخش نمایش داده می‌شود.',
      },
    ],
    dashboard: [
      {
        selector: '[data-tour="app-sidebar"]',
        title: `منوی اصلی سامانه تأمین نت (${isHq ? 'نسخه اداره کل' : 'نسخه شعبه'})`,
        description: isHq
          ? 'از این نوار کناری می‌توانید به گزارش تجمیعی استان، پیشخوان اداره کل، تجهیزات، انبار مصرفی، پچ‌پنل شبکه، تعمیرات، پرسنل، تعاریف پایه، همگام‌سازی و تنظیمات دسترسی داشته باشید.'
          : 'از این نوار کناری می‌توانید به تمامی بخش‌های شعبه شامل تجهیزات، انبار مصرفی، پچ‌پنل شبکه، تعمیرات، پرسنل، تعاریف پایه، همگام‌سازی و تنظیمات دسترسی داشته باشید.',
      },
      {
        selector: '[data-tour="header-search"]',
        title: 'جستجوی سریع سراسری (Ctrl+K)',
        description:
          'با کلیک روی این دکمه یا فشردن Ctrl+K می‌توانید کد اموال، نام همکار، کد نود، آدرس IP، سریال قطعه یا شماره تیکت را جستجو کنید. با کلیک روی هر نتیجه، مستقیماً به همان بخش منتقل شده و فیلتر روی همان مورد اعمال می‌شود.',
      },
      {
        selector: '[data-tour="header-alerts"]',
        title: 'مرکز هشدارهای هوشمند',
        description:
          'تداخل‌های IP، تیکت‌های باز تعمیرات، قطعات مصرفی خراب و تجهیزات فاقد برچسب اموال به صورت لحظه‌ای در این زنگوله نمایش داده می‌شوند.',
      },
      {
        selector: '[data-tour="header-excel"]',
        title: `خروجی جامع اکسل ${unitNoun}`,
        description: `با یک کلیک می‌توانید گزارش کامل ${unitNoun} (شامل اموال، شبکه، تعمیرات، مصرفی و پرسنل) را با صفحه‌بندی استاندارد A4 و آماده چاپ دریافت کنید.`,
      },
      {
        selector: '[data-tour="dashboard-kpis"]',
        title: 'کارت‌های شاخص کلیدی پیشخوان',
        description: `این کارت‌ها خلاصه وضعیت تجهیزات، پورت‌های فعال پچ‌پنل، تیکت‌های تعمیراتی و پرسنل ${unitNoun} را نشان می‌دهند و هر کارت با کلیک، شما را به بخش مرتبط هدایت می‌کند.`,
      },
    ],
    assets: [
      {
        selector: '[data-tour="assets-actions"]',
        title: 'ثبت تجهیز جدید و گزارش اکسل',
        description:
          'از اینجا تجهیز جدید ثبت کنید یا خروجی اکسل اموال بگیرید. هنگام ثبت تجهیز می‌توانید پیشوندهای کد اموال را شخصی‌سازی کنید و وضعیت اشغال نودهای شبکه را به‌صورت دقیق ببینید.',
      },
      {
        selector: '[data-tour="assets-filters"]',
        title: 'فیلترهای پیشرفته و دسته‌بندی‌های استاندارد',
        description:
          'در ردیف اول بر اساس نام، کد اموال، IP، نود، وضعیت، واحد و وضعیت برچسب اموال فیلتر کنید. ردیف دوم نیز ۱۱ دسته استاندارد تجهیزات را در دسترس قرار می‌دهد.',
      },
      {
        selector: '[data-tour="assets-table"]',
        title: 'جدول تجهیزات و منوی عملیات',
        description:
          'هر ردیف با آیکون اختصاصی نوع تجهیز، کد اموال، مشخصات سخت‌افزاری، شبکه و تحویل‌گیرنده نمایش داده می‌شود. از منوی سه‌نقطه سمت چپ هر ردیف می‌توانید جزئیات، ویرایش، تحویل/انتقال، ثبت خرابی یا حذف را انجام دهید.',
      },
    ],
    consumables: [
      {
        selector: '[data-tour="consumables-actions"]',
        title: 'ثبت کالای سریال‌دار و گزارش انبار',
        description:
          'کارتریج، درام، ماوس، کیبورد و سایر کالاهای مصرفی را با شماره سریال یکتا ثبت کنید. در پنجره ثبت کالا می‌توانید مستقیماً «نوع کالای جدید» (مانند کابل شبکه یا باتری) نیز تعریف کنید.',
      },
      {
        selector: '[data-tour="consumables-tabs"]',
        title: 'موجودی انبار و تایم‌لاین تحویل',
        description:
          'در تب «فهرست کل اقلام» وضعیت هر کالا (موجود در انبار، تحویل به همکار، خراب) را مدیریت کنید و در تب «سوابق تحویل و تایم‌لاین» تاریخچه کامل تحویل، بازگشت و تعویض را مشاهده و اکسل بگیرید.',
      },
    ],
    network: [
      {
        selector: '[data-tour="network-actions"]',
        title: 'مدیریت پچ‌پنل‌ها و گزارش شبکه',
        description: `پچ‌پنل‌های ۲۴ یا ۴۸ پورته تعریف کنید، نام پنل را تغییر دهید یا گزارش اکسل کامل (یا فیلترشده) از پورت‌ها و آدرس‌های IP ${unitNoun} تهیه کنید.`,
      },
      {
        selector: '[data-tour="network-filters"]',
        title: 'جستجوی سراسری نودها و فیلتر وضعیت',
        description:
          'با جستجوی کد نود (مثلاً A01)، آدرس IP، نام دستگاه در شبکه (Hostname) یا نام همکار، پورت مرتبط پیدا می‌شود. هر نود حداکثر یک کامپیوتر و یک تلفن VoIP عبوری را پشتیبانی می‌کند و سایر تجهیزات به‌صورت انحصاری متصل می‌شوند.',
      },
    ],
    maintenance: [
      {
        selector: '[data-tour="maintenance-actions"]',
        title: 'ثبت تیکت خرابی و سرویس دوره‌ای',
        description:
          'برای هر تجهیز می‌توانید تیکت تعمیر ۳ مرحله‌ای (در انتظار تعمیر ← در حال تعمیر ← تکمیل شده) ثبت کنید یا سرویس‌های دوره‌ای پیشگیرانه (گردگیری، تعویض خمیر سیلیکون و...) را مستند نمایید.',
      },
      {
        selector: '[data-tour="maintenance-tabs"]',
        title: 'پیگیری تیکت‌ها و سوابق سرویس',
        description:
          'بین فهرست تیکت‌های فعال و گزارش کامل سوابق سرویس جابه‌جا شوید. فیلترهای وضعیت و اولویت نیز مستقیماً در خروجی اکسل تعمیرات اعمال می‌شوند.',
      },
    ],
    people: [
      {
        selector: '[data-tour="people-actions"]',
        title: 'مدیریت پرسنل و ورود گروهی اکسل',
        description: `همکاران را به صورت تکی اضافه کنید یا با دانلود «قالب اکسل پویا» (که آخرین واحدها و سمت‌های تعریف‌شده ${unitNoun} شما را در خود دارد)، کل پرسنل را یک‌جا وارد سامانه کنید.`,
      },
      {
        selector: '[data-tour="people-tabs"]',
        title: 'پرسنل، واحدها و سمت‌های سازمانی',
        description:
          'در تب «پرسنل» با کلیک روی هر همکار، پروفایل کامل اموال و اقلام مصرفی و صدور صورتجلسه تحویل را ببینید. در تب‌های دیگر واحدهای پرسنلی/اتاق‌های فنی/انبارها و سمت‌های سازمانی را شخصی‌سازی کنید.',
      },
    ],
    presets: [
      {
        selector: '[data-tour="presets-tabs"]',
        title: 'تب‌های تعاریف پایه',
        description: `در این صفحه می‌توانید دسته‌بندی تجهیزات، کالاهای مصرفی سریال‌دار، برند و مدل تجهیزات، مشخصات سخت‌افزاری (پردازنده، رم، حافظه، مادربورد و رک) و گزینه‌های تعمیرات و انتقال را مطابق نیاز ${unitNoun} مدیریت کنید.`,
      },
      {
        selector: '[data-tour="presets-reset"]',
        title: 'بازنشانی پیش‌فرض‌های استاندارد',
        description:
          'در صورت نیاز، هر زمان می‌توانید لیست‌های پیش‌فرض استاندارد سامانه را مجدداً بازیابی کنید بدون آنکه اطلاعات ثبت‌شده تجهیزات یا پرسنل شما پاک شود.',
      },
    ],
    sync: [
      {
        selector: '[data-tour="sync-ftp"]',
        title: isHq ? 'دریافت شبانه از شعب و سرور FTP استان' : 'ارسال شبانه و همگام‌سازی خودکار با استان (FTP)',
        description: isHq
          ? 'در این کارت وضعیت سرویس دریافت خودکار از سرور FTP اداره کل و زمان آخرین همگام‌سازی شعب نمایش داده می‌شود. از دکمه تنظیمات می‌توانید آدرس سرور FTP و سرویس ویندوز را پیکربندی کنید.'
          : 'در این کارت وضعیت ارسال خودکار نسخه پشتیبان شعبه به سرور FTP استان نمایش داده می‌شود. همچنین می‌توانید هر زمان به‌صورت دستی ارسال را اجرا کنید.',
      },
      {
        selector: '[data-tour="sync-storage"]',
        title: 'محل ذخیره دیتابیس تیمی روی سرور ۱۶',
        description: `وضعیت فعلی فایل دیتابیس (محلی یا مشترک روی سرور ۱۶ ${unitNoun}) اینجا نمایش داده می‌شود و با دکمه «تغییر مسیر پوشه دیتابیس» می‌توانید به تنظیمات مسیر ذخیره‌سازی بروید.`,
      },
      {
        selector: '[data-tour="sync-policy"]',
        title: 'سیاست رفع تعارض در ادغام هوشمند',
        description:
          'قبل از همگام‌سازی USB یا فایل JSON تعیین کنید در صورت ویرایش هم‌زمان یک رکورد در موبایل و دسکتاپ، جدیدترین تغییر حفظ شود یا نسخه ویندوز / موبایل اولویت داشته باشد.',
      },
      {
        selector: '[data-tour="sync-methods"]',
        title: 'اتصال کابلی USB با اندروید و تبادل فایل آفلاین',
        description:
          'می‌توانید گوشی اندروید را با کابل USB وصل کرده و با کد امنیتی ۴ رقمی، همگام‌سازی دوطرفه انجام دهید؛ یا بسته JSON را برای انتقال آفلاین و بایگانی دریافت و ادغام نمایید.',
      },
    ],
    branches: [
      {
        selector: '[data-tour="branches-actions"]',
        title: 'تعریف و مدیریت چند شعبه',
        description:
          'اگر چند شعبه یا کارگزاری را روی یک سیستم مدیریت می‌کنید، می‌توانید شعب جدید تعریف کرده و از نوار بالای برنامه به سادگی میان آن‌ها جابه‌جا شوید.',
      },
      {
        selector: '[data-tour="branches-active-form"]',
        title: 'تنظیمات شعبه فعال و رنج شبکه',
        description:
          'کد ۴ رقمی شعبه، نام شعبه، مسئول فناوری اطلاعات و رنج‌های IP اصلی و ادغامی شعبه در این بخش تنظیم می‌شوند.',
      },
    ],
    settings: [
      {
        selector: '[data-tour="settings-appearance"]',
        title: 'شخصی‌سازی ظاهر، تم رنگی و اندازه فونت',
        description:
          'حالت روشن یا تاریک، یکی از ۵ تم رنگی استاندارد (پیش‌فرض: آبی تأمین) و اندازه فونت رابط کاربری را متناسب با مانیتور خود تنظیم کنید.',
      },
      {
        selector: '[data-tour="settings-storage"]',
        title: 'محل ذخیره دیتابیس و دسترسی پوشه شبکه (AD)',
        description: `از این بخش می‌توانید مسیر ذخیره‌سازی دیتابیس (محلی یا پوشه مشترک روی سرور ۱۶ ${unitNoun}) را تغییر دهید و در صورت نیاز به احراز هویت شبکه، پنجره تنظیم دسترسی Active Directory را باز کنید.`,
      },
      {
        selector: '[data-tour="settings-updates"]',
        title: 'بروزرسانی برنامه و مدیریت پیشوند کد اموال',
        description:
          'مسیر پوشه انتشار نسخه‌های جدید سامانه را تنظیم کنید، بروزرسانی‌های تازه را بررسی نمایید و فهرست پیشوندهای کد اموال پیشنهادی را مدیریت کنید.',
      },
      {
        selector: '[data-tour="settings-backup"]',
        title: 'پشتیبان‌گیری و بازیابی کامل دیتابیس',
        description:
          'قبل از تعویض ویندوز یا تغییرات مهم می‌توانید نسخه کامل فایل دیتابیس SQLite (taminnet.db) را ذخیره کرده یا فایل پشتیبان قبلی را با اطمینان بازیابی کنید.',
      },
      {
        selector: '[data-tour="settings-maintenance"]',
        title: 'ابزارهای نگهداری و بازیابی ایمن',
        description:
          'برای پاکسازی داده‌های آزمایشی یا شروع مجدد از صفر، ابزارهای نگهداری ایمن با تأیید دو مرحله‌ای در پایین این صفحه در دسترس شما هستند.',
      },
    ],
  };
}

interface DesktopTourProps {
  open: boolean;
  tabKey: string;
  tabLabel: string;
  edition?: AppEdition;
  onClose: () => void;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

function isSelectorMountedAndVisible(selector?: string): boolean {
  if (!selector) return true;
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

export function DesktopTour({ open, tabKey, tabLabel, edition = 'BRANCH', onClose }: DesktopTourProps) {
  const rawSteps = useMemo<TourStep[]>(() => {
    const tours = buildToursByTab(edition);
    const list = tours[tabKey] || [];
    if (list.length > 0) return list;
    return [
      {
        title: `راهنمای بخش ${tabLabel}`,
        description:
          'از نوار کناری میان بخش‌های مختلف سامانه جابه‌جا شوید و برای جستجوی سریع در کل داده‌ها از کلید ترکیبی Ctrl+K استفاده کنید.',
        placement: 'center',
      },
    ];
  }, [tabKey, tabLabel, edition]);

  const [steps, setSteps] = useState<TourStep[]>(rawSteps);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  useEffect(() => {
    if (!open) return;
    // Filter out steps whose DOM targets are currently hidden or unmounted (e.g., edition-conditional sections)
    const visibleSteps = rawSteps.filter((step) => isSelectorMountedAndVisible(step.selector));
    setSteps(visibleSteps.length > 0 ? visibleSteps : rawSteps);
    setStepIndex(0);
  }, [open, rawSteps]);

  const activeStep = steps[Math.min(stepIndex, steps.length - 1)] || steps[0];

  const measureTarget = useCallback(() => {
    if (!open || !activeStep) return;
    if (!activeStep.selector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector(activeStep.selector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTargetRect(null);
      return;
    }
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [open, activeStep]);

  useLayoutEffect(() => {
    if (!open || !activeStep) return;
    if (activeStep.selector) {
      const el = document.querySelector(activeStep.selector) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      }
    }
    measureTarget();
    const timer = window.setTimeout(measureTarget, 260);
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, activeStep, measureTarget]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  const handleNext = useCallback(() => {
    if (stepIndex >= steps.length - 1) {
      onClose();
      return;
    }
    setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }, [stepIndex, steps.length, onClose]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        // In RTL, left arrow moves forward to the next step
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, handleNext, handlePrev]);

  if (!open || !activeStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= steps.length - 1;
  const pad = 8;

  // Compute safe popover coordinates clamped to viewport
  const cardWidth = Math.min(380, window.innerWidth - 32);
  const estimatedHeight = 235;
  const margin = 16;

  let popoverStyle: React.CSSProperties;
  if (!targetRect) {
    popoverStyle = {
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: cardWidth,
    };
  } else {
    const spaceBelow = window.innerHeight - (targetRect.top + targetRect.height + pad);
    const spaceAbove = targetRect.top - pad;
    const spaceLeft = targetRect.left - pad;
    const spaceRight = window.innerWidth - (targetRect.left + targetRect.width + pad);

    let top = targetRect.top + targetRect.height + pad + 12;
    let left = targetRect.left + targetRect.width / 2 - cardWidth / 2;

    if (targetRect.height > window.innerHeight * 0.65) {
      // Tall element (e.g., sidebar): place beside it
      top = Math.max(margin + 48, Math.min(targetRect.top + 80, window.innerHeight - estimatedHeight - margin));
      if (spaceLeft >= cardWidth + 20) {
        left = targetRect.left - pad - cardWidth - 14;
      } else if (spaceRight >= cardWidth + 20) {
        left = targetRect.left + targetRect.width + pad + 14;
      }
    } else if (spaceBelow >= estimatedHeight + 16) {
      top = targetRect.top + targetRect.height + pad + 12;
    } else if (spaceAbove >= estimatedHeight + 16) {
      top = targetRect.top - pad - estimatedHeight - 12;
    } else if (spaceLeft >= cardWidth + 20) {
      left = targetRect.left - pad - cardWidth - 14;
      top = Math.max(margin, targetRect.top);
    } else if (spaceRight >= cardWidth + 20) {
      left = targetRect.left + targetRect.width + pad + 14;
      top = Math.max(margin, targetRect.top);
    } else {
      top = Math.max(margin, window.innerHeight - estimatedHeight - margin);
    }

    // Clamp to viewport
    left = Math.max(margin, Math.min(left, window.innerWidth - cardWidth - margin));
    top = Math.max(margin, Math.min(top, window.innerHeight - estimatedHeight - margin));

    popoverStyle = {
      top,
      left,
      width: cardWidth,
    };
  }

  return (
    <div className="fixed inset-0 z-[100]" role="dialog" aria-modal="true" aria-label={`راهنمای ${tabLabel}`}>
      {/* Clickable transparent scrim to dismiss */}
      <div
        className="fixed inset-0"
        style={!targetRect ? { backgroundColor: 'rgba(15, 23, 42, 0.56)' } : undefined}
        onClick={onClose}
      />

      {/* Spotlight Cutout Frame */}
      {targetRect && (
        <div
          className="pointer-events-none fixed rounded-xl transition-all duration-200 ease-out"
          style={{
            top: Math.max(4, targetRect.top - pad),
            left: Math.max(4, targetRect.left - pad),
            width: Math.min(window.innerWidth - 8, targetRect.width + pad * 2),
            height: Math.min(window.innerHeight - 8, targetRect.height + pad * 2),
            boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.56), 0 0 0 2px var(--tamin-primary)',
          }}
        />
      )}

      {/* RTL Guided Popover Card */}
      <div
        dir="rtl"
        style={popoverStyle}
        onClick={(e) => e.stopPropagation()}
        className="fixed z-[101] rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xl transition-all duration-200 dark:border-slate-700 dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--tamin-primary-soft)] text-[var(--tamin-primary)]">
              <Compass className="h-4 w-4" />
            </span>
            <div>
              <div className="text-[11px] font-semibold text-[var(--tamin-primary)]">
                راهنمای {tabLabel} · مرحله {toPersianDigits(stepIndex + 1)} از {toPersianDigits(steps.length)}
              </div>
              <h4 className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">{activeStep.title}</h4>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="بستن راهنما"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-6 text-slate-600 dark:text-slate-300">{activeStep.description}</p>

        {/* Progress Dots & Actions */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`مرحله ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-5 bg-[var(--tamin-primary)]'
                    : 'w-1.5 bg-slate-300 hover:bg-slate-400 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isLast && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                بستن
              </button>
            )}
            {!isFirst && (
              <button
                type="button"
                onClick={handlePrev}
                className="btn-secondary inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold"
              >
                <ChevronRight className="h-3.5 w-3.5" />
                قبلی
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="btn-primary inline-flex h-8 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold"
            >
              <span>{isLast ? 'پایان راهنما' : 'بعدی'}</span>
              {!isLast && <ChevronLeft className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
