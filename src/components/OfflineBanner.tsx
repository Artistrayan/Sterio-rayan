import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineBanner() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[76px] right-4 left-4 z-40 mx-auto flex max-w-md items-center justify-center gap-2 rounded-lg border border-[#E8A33D]/40 bg-[#15171C]/95 px-3.5 py-2 text-xs text-[#F2F3F5] shadow-lg backdrop-blur-md"
    >
      <WifiOff className="h-3.5 w-3.5 text-[#E8A33D] shrink-0" />
      <span>حالت آفلاین فعال است · ضبط، افکت، هارمونی و خروجی WAV بدون اینترنت کار می‌کنند</span>
    </div>
  );
}
