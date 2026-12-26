import type { StudioTab } from '../types/studio';
import { Download } from 'lucide-react';

interface TopBarProps {
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  onOpenExport: () => void;
}

const TABS: { id: StudioTab; label: string }[] = [
  { id: 'record', label: 'استودیو ضبط' },
  { id: 'lyrics', label: 'شعر' },
  { id: 'music', label: 'موسیقی' },
  { id: 'vocal', label: 'صدا و هارمونی' },
  { id: 'master', label: 'میکس و مستر' },
];

export function TopBar({ activeTab, onChangeTab, onOpenExport }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-white/[0.08] bg-[#0E0F12]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => onChangeTab('record')}
          className="text-lg font-bold tracking-tight text-[#F2F3F5] transition-colors hover:text-[#E8A33D] whitespace-nowrap shrink-0 cursor-pointer"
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

        {/* Zone 3: Single primary action */}
        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-2 rounded-lg bg-[#E8A33D] px-4 py-2 text-xs font-semibold text-[#0E0F12] transition-colors hover:bg-[#F2B963] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span>خروجی نهایی</span>
        </button>
      </div>

      {/* Compact horizontal tab strip for small screens */}
      <nav
        aria-label="منوی موبایل"
        className="flex items-center gap-1 overflow-x-auto border-b border-white/[0.08] bg-[#0E0F12] px-3 py-1.5 md:hidden"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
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
