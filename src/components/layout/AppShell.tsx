import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutGrid,
  Flame,
  BookOpen,
  BarChart2,
  Settings,
  Volume2,
  VolumeX,
  WifiOff,
  Download,
  Info,
} from 'lucide-react';
import { AscendLogo } from '@/components/ui/AscendLogo';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { updateSettings } from '@/db';
import { playSound } from '@/lib/sound';
import { useToast } from '@/components/ui/ToastProvider';

interface AppShellProps {
  children: React.ReactNode;
  soundMuted: boolean;
  onReplayIntro?: () => void;
}

const NAV_ITEMS = [
  { to: '/today', label: 'Today', icon: LayoutGrid },
  { to: '/habits', label: 'Habits', icon: Flame },
  { to: '/tracks', label: 'Tracks', icon: BookOpen },
  { to: '/analytics', label: 'Analytics', icon: BarChart2 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({ children, soundMuted, onReplayIntro }) => {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { showToast } = useToast();
  const location = useLocation();

  const handleToggleSound = async () => {
    const next = !soundMuted;
    await updateSettings({ sound_muted: next });
    if (!next) {
      playSound('click');
    }
    showToast(next ? 'UI sounds muted' : 'UI sounds enabled', 'info', 2000);
  };

  const handleInstall = async () => {
    const ok = await install();
    if (ok) {
      showToast('Ascend installed to your device', 'success');
    }
  };

  return (
    <div className="min-h-screen text-[#e2e8f0] flex flex-col md:flex-row overflow-x-hidden">
      {/* Desktop Floating Rounded Sidebar */}
      <aside className="hidden md:flex md:w-[252px] md:shrink-0 md:flex-col md:fixed md:inset-y-4 md:left-4 rounded-2xl border border-[#252f49] bg-[#151b2b]/95 shadow-2xl shadow-black/35 px-4 py-6 backdrop-blur-sm">
        <div className="px-2 mb-8 space-y-2.5">
          <div className="flex items-center gap-3">
            <AscendLogo size={38} />
            <span className="text-[22px] font-bold tracking-tight leading-none">
              <span className="text-white">Asc</span>
              <span className="text-[#8d9cb8]">end</span>
            </span>
          </div>
          <p className="text-[11px] font-medium leading-relaxed ascend-tagline-glow">
            Focus on what matters, not remembering what to do.
          </p>
        </div>

        <nav className="flex-1 space-y-1.5" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex items-center gap-3.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#252c4a]/90 text-[#8ea2ff]'
                    : 'text-[#8d9cb8] hover:bg-[#1e263b]/80 hover:text-[#e2e8f0]'
                }`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-1.5 pt-4 border-t border-[#232d45]">
          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={handleInstall}
              className="flex w-full items-center gap-2.5 rounded-xl bg-[#6366f1]/15 px-3 py-2 text-xs font-medium text-[#8ea2ff] hover:bg-[#6366f1]/25 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Install Ascend</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleSound}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#7b8aa5] hover:bg-[#1e263b]/80 hover:text-[#e2e8f0] transition-colors cursor-pointer"
            aria-label={soundMuted ? 'Unmute UI sounds' : 'Mute UI sounds'}
          >
            {soundMuted ? (
              <VolumeX className="h-4 w-4 shrink-0" />
            ) : (
              <Volume2 className="h-4 w-4 shrink-0" />
            )}
            <span>{soundMuted ? 'Sounds muted' : 'Sounds on'}</span>
          </button>
          {onReplayIntro && (
            <button
              type="button"
              onClick={onReplayIntro}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-[#8d9cb8] hover:bg-[#1e263b]/80 hover:text-[#8ea2ff] transition-colors cursor-pointer"
            >
              <Info className="h-4 w-4 shrink-0" />
              <span>What&apos;s Ascend</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-[284px] min-w-0">
        {!isOnline && (
          <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-300 flex items-center justify-center gap-2">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline — all local tasks and habits work normally. AI features require internet.</span>
          </div>
        )}

        {/* Mobile Compact Brand Row */}
        <div className="md:hidden flex items-center justify-between px-4 pt-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <AscendLogo size={30} />
            <div className="min-w-0">
              <span className="block text-lg font-bold tracking-tight leading-tight">
                <span className="text-white">Asc</span>
                <span className="text-[#8d9cb8]">end</span>
              </span>
              <span className="block text-[10px] font-medium leading-tight ascend-tagline-glow truncate">
                Focus on what matters, not remembering what to do.
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {onReplayIntro && (
              <button
                type="button"
                onClick={onReplayIntro}
                aria-label="What's Ascend"
                title="What's Ascend"
                className="flex h-9 w-9 items-center justify-center rounded-xl text-[#8d9cb8] hover:bg-[#1e263b] hover:text-[#8ea2ff] cursor-pointer"
              >
                <Info className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundMuted ? 'Unmute UI sounds' : 'Mute UI sounds'}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-[#8d9cb8] hover:bg-[#1e263b] hover:text-white cursor-pointer"
            >
              {soundMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div
          key={location.pathname}
          className="mx-auto w-full max-w-[740px] px-4 sm:px-6 pt-5 md:pt-10 pb-24 md:pb-12 animate-fade-up"
        >
          {children}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[#252f49] bg-[#0d1323]/95 backdrop-blur-md pb-safe"
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors min-h-[44px] ${
                  isActive ? 'text-[#8ea2ff]' : 'text-[#8d9cb8] hover:text-white'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              <span className="leading-none">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
};
