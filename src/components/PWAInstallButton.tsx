import { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Hide completely when already launched as an installed Android/iOS/Desktop app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1C1F26] font-medium text-[#F2F3F5] transition-colors hover:border-[#E8A33D]/60 hover:text-[#E8A33D] whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'h-9 px-2.5 text-xs' : 'px-3.5 py-2 text-xs'
        }`}
        title="نصب برنامه رایان استریو روی اندروید یا کامپیوتر"
      >
        <Smartphone className="h-3.5 w-3.5 text-[#E8A33D]" />
        <span className={compact ? 'hidden sm:inline' : ''}>
          {isInstallable ? 'نصب اپلیکیشن' : 'نصب روی گوشی'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#15171C] p-6 text-right shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#F2F3F5]">
                  نصب رایان استریو به‌عنوان اپلیکیشن
                </h2>
                <p className="mt-1 text-xs text-[#A4AAB6]">
                  بدون نیاز به دانلود فایل حجیم، آیکون برنامه مستقیم به صفحه اصلی گوشی اضافه می‌شود.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="بستن راهنما"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1C1F26] text-[#A4AAB6] hover:text-[#F2F3F5] shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm leading-relaxed text-[#F2F3F5]/90">
              {isIOS ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0E0F12] p-4 space-y-2 text-xs">
                  <div className="font-semibold text-[#E8A33D]">راهنمای آیفون و آیپد (Safari)</div>
                  <p>۱. روی دکمه <strong>Share</strong> در پایین مرورگر Safari بزنید.</p>
                  <p>۲. گزینه <strong>Add to Home Screen</strong> را انتخاب کنید.</p>
                  <p>۳. روی <strong>Add</strong> بزنید تا رایان استریو روی صفحه اصلی قرار گیرد.</p>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E0F12] p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#E8A33D]">
                      {isAndroid ? 'راهنمای گوشی اندروید (Chrome)' : 'راهنمای اندروید (Chrome)'}
                    </div>
                    <p>۱. روی آیکون سه‌نقطه (⋮) گوشه بالای مرورگر Chrome بزنید.</p>
                    <p>۲. گزینه <strong>نصب برنامه (Install app)</strong> یا <strong>افزودن به صفحه اصلی</strong> را بزنید.</p>
                    <p>۳. روی <strong>نصب</strong> تأیید کنید تا رایان استریو تمام‌صفحه مانند یک اپ اندرویدی باز شود.</p>
                  </div>

                  {!isAndroid && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E0F12] p-4 space-y-1.5 text-xs text-[#A4AAB6]">
                      <div className="font-semibold text-[#F2F3F5]">کامپیوتر (Chrome / Edge)</div>
                      <p>روی آیکون نصب در انتهای نوار آدرس مرورگر کلیک کنید تا برنامه روی دسکتاپ نصب شود.</p>
                    </div>
                  )}
                </>
              )}

              <p className="text-[11px] text-[#6F7685] pt-1">
                پس از نصب، ضبط صدا، شنود زنده افکت‌ها، هارمونی، ریتم‌ساز، میکس و دانلود WAV حتی بدون اینترنت هم کار می‌کنند.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-lg bg-[#E8A33D] py-2.5 text-sm font-semibold text-[#0E0F12] hover:bg-[#F2B963] cursor-pointer"
            >
              متوجه شدم
            </button>
          </div>
        </div>
      )}
    </>
  );
}
