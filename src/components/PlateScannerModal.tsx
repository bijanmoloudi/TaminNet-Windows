import React, { useEffect, useRef, useState } from 'react';
import { Barcode, Image as ImageIcon, Check, X } from 'lucide-react';
import { normalizeAssetCode } from '../utils/format';

interface PlateScannerModalProps {
  open: boolean;
  branchCode: string;
  onDetected: (assetCode: string) => void;
  onClose: () => void;
}

/**
 * Supports:
 * 1) USB / Wireless Barcode Scanner direct rapid input
 * 2) Offline Green-Ink Asset Plate Image Preprocessor (isolates green ink channel
 *    of Social Security asset plates on canvas for crisp reading & direct entry)
 */
export function PlateScannerModal({ open, branchCode, onDetected, onClose }: PlateScannerModalProps) {
  const [mode, setMode] = useState<'barcode' | 'plate'>('barcode');
  const [codeInput, setCodeInput] = useState('');
  const [greenThreshold, setGreenThreshold] = useState(28);
  const [hasImage, setHasImage] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sourceImageRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (open) {
      setCodeInput(branchCode ? `${branchCode}/` : '');
      setHasImage(false);
    }
  }, [open, branchCode]);

  const applyGreenInkFilter = (img: HTMLImageElement, threshold: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const maxW = 540;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = imageData.data;

    // Extract green ink channel characteristic of Tamin Social Security asset plates
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const greenExcess = g - Math.max(r, b) * 0.85;
      const darkGreen = g > 45 && greenExcess > threshold;
      const val = darkGreen ? 15 : 248;
      d[i] = val;
      d[i + 1] = val;
      d[i + 2] = val;
      d[i + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sourceImageRef.current = img;
        setHasImage(true);
        applyGreenInkFilter(img, greenThreshold);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (hasImage && sourceImageRef.current) {
      applyGreenInkFilter(sourceImageRef.current, greenThreshold);
    }
  }, [greenThreshold, hasImage]);

  if (!open) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeAssetCode(codeInput);
    if (!cleaned) return;
    onDetected(cleaned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="surface-panel w-full max-w-xl rounded-xl p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <h3 className="text-[1.14rem] font-semibold">اسکن بارکدخوان USB و پلاک اموال</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setMode('barcode')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'barcode'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Barcode className="h-4 w-4" />
            بارکدخوان USB
          </button>
          <button
            type="button"
            onClick={() => setMode('plate')}
            className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              mode === 'plate'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ImageIcon className="h-4 w-4" />
            استخراج جوهر سبز پلاک از عکس
          </button>
        </div>

        <form onSubmit={handleApply} className="mt-4 space-y-4">
          {mode === 'barcode' ? (
            <div className="surface-subtle rounded-lg p-4 text-sm text-slate-600 dark:text-slate-300">
              نشانگر در کادر زیر فعال است. بارکد پلاک اموال را با بارکدخوان USB یا بی‌سیم اسکن کنید تا کد به‌صورت خودکار با ارقام انگلیسی ثبت شود.
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800/50">
                <ImageIcon className="h-4 w-4" />
                <span>انتخاب تصویر پلاک اموال جهت پیش‌پردازش جوهر سبز</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>

              {hasImage && (
                <div className="space-y-2">
                  <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800">
                    <canvas ref={canvasRef} className="mx-auto max-h-52 w-auto" />
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                    <span className="whitespace-nowrap">حساسیت استخراج جوهر سبز</span>
                    <input
                      type="range"
                      min={5}
                      max={70}
                      value={greenThreshold}
                      onChange={(e) => setGreenThreshold(Number(e.target.value))}
                      className="flex-1"
                    />
                    <span className="font-code">{greenThreshold}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-medium">
              کد اموال <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              autoFocus
              dir="ltr"
              value={codeInput}
              onChange={(e) => setCodeInput(normalizeAssetCode(e.target.value))}
              placeholder={`${branchCode || '6810'}/1234`}
              className="input-field font-code w-full rounded-lg px-3.5 py-2.5 text-left text-base font-semibold"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
            >
              <Check className="h-4 w-4" />
              تأیید کد اموال
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
