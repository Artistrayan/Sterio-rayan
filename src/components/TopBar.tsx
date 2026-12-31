import type { StudioTab } from '../types/studio';
import { Download } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  onOpenExport: () => void;
  userEmail?: string | null;
  onSignIn?: () => void;
  onSignOut?: () => void;
}

const TABS: { id: StudioTab; label: string }[] = [
  { id: 'record', label: 'استودیو ضبط' },
  { id: 'lyrics', label: 'شعر' },
  { id: 'music', label: 'موسیقی' },
  { id: 'vocal', label: 'صدا و هارمونی' },
  { id: 'singing', label: 'آزمایشگاه آواز' },
  { id: 'rvc', label: 'تبدیل صدای RVC' },
  { id: 'master', label: 'میکس و مستر' },
];

export function TopBar({ activeTab, onChangeTab, onOpenExport, userEmail, onSignIn, onSignOut }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#0E0F12]/95 backdrop-blur-md pt-safe">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-3 sm:h-16 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('record')}
          className="text-base font-bold tracking-tight text-[#F2F3F5] transition-colors hover:text-[#E8A33D] whitespace-nowrap shrink-0 sm:text-lg cursor-pointer"
        >
          رایان استریو
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav
          aria-label="بخش‌های استودیو"
          className="hidden items-center gap-6 md:flex"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-[#F2F3F5]'
                    : 'text-[#A4AAB6] hover:text-[#F2F3F5]'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-[#E8A33D]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: In-app Android/Web install trigger + Primary export action */}
        <div className="flex items-center gap-2 shrink-0">
          {userEmail ? (
            <button type="button" onClick={onSignOut} title={userEmail} className="h-9 max-w-32 truncate rounded-lg border border-white/10 px-2.5 text-[11px] text-[#D8DCE4] hover:border-[#E8A33D]/50">
              خروج از حساب
            </button>
          ) : (
            <button type="button" onClick={onSignIn} className="h-9 whitespace-nowrap rounded-lg border border-[#E8A33D]/50 px-2.5 text-[11px] font-semibold text-[#F2B963] hover:bg-[#E8A33D]/10">
              ورود با گوگل
            </button>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onOpenExport}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-[#E8A33D] px-3 text-xs font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] whitespace-nowrap shrink-0 sm:px-4 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">خروجی نهایی</span>
            <span className="sm:hidden">خروجی</span>
          </button>
        </div>
      </div>

      {/* Compact horizontal touch tab strip for Android / mobile screens */}
      <nav
        aria-label="منوی موبایل"
        className="flex items-center gap-1 overflow-x-auto border-t border-white/[0.06] bg-[#0E0F12] px-2 py-1.5 md:hidden"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`min-h-[38px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-[#1C1F26] text-[#E8A33D]'
                  : 'text-[#A4AAB6] hover:text-[#F2F3F5]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
