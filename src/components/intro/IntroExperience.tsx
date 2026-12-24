import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Flame,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { AscendLogo } from '@/components/ui/AscendLogo';
import { playSound } from '@/lib/sound';

interface IntroExperienceProps {
  onEnterApp: () => void;
}

const TOTAL_DURATION_MS = 10500;
const SCENE_STARTS = [0, 2800, 5600, 8200];

const CLUTTER_ITEMS = [
  { text: 'What should I study?', x: '-36%', y: '-34%', rot: '-7deg', delay: '0ms' },
  { text: 'Forgot my workout', x: '29%', y: '-30%', rot: '6deg', delay: '120ms' },
  { text: 'Did I drink water?', x: '-42%', y: '4%', rot: '-4deg', delay: '220ms' },
  { text: 'Too many open tabs', x: '34%', y: '10%', rot: '5deg', delay: '320ms' },
  { text: 'Plan tomorrow?', x: '-26%', y: '34%', rot: '-6deg', delay: '420ms' },
  { text: 'Missed yesterday’s habit', x: '22%', y: '36%', rot: '4deg', delay: '500ms' },
];

export const IntroExperience: React.FC<IntroExperienceProps> = ({ onEnterApp }) => {
  const [elapsed, setElapsed] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [runId, setRunId] = useState(0);

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = reducedMotion
    ? 3
    : elapsed >= SCENE_STARTS[3]
    ? 3
    : elapsed >= SCENE_STARTS[2]
    ? 2
    : elapsed >= SCENE_STARTS[1]
    ? 1
    : 0;

  const progressPct = reducedMotion ? 100 : Math.min(100, (elapsed / TOTAL_DURATION_MS) * 100);
  const isFinished = reducedMotion || elapsed >= TOTAL_DURATION_MS;

  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const diff = now - start;
      setElapsed(Math.min(TOTAL_DURATION_MS, diff));
      if (diff < TOTAL_DURATION_MS) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [runId, reducedMotion]);

  const handleEnter = () => {
    if (exiting) return;
    playSound('success');
    setExiting(true);
    window.setTimeout(() => {
      onEnterApp();
    }, 320);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        handleEnter();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleJump = (sceneIndex: number) => {
    playSound('click');
    setElapsed(SCENE_STARTS[sceneIndex] + 100);
  };

  const handleReplay = () => {
    playSound('click');
    setElapsed(0);
    setRunId((n) => n + 1);
  };

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col justify-between bg-[#070b16] text-white overflow-hidden transition-all duration-300 ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Ascend"
    >
      {/* Ambient cinematic background */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className={`absolute -top-32 left-1/2 -translate-x-1/2 h-[540px] w-[820px] rounded-full blur-[120px] transition-all duration-1000 ${
            scene === 0
              ? 'bg-amber-500/12 scale-90'
              : scene === 1
              ? 'bg-[#6366f1]/22 scale-105'
              : scene === 2
              ? 'bg-emerald-500/16 scale-100'
              : 'bg-[#6366f1]/28 scale-110'
          }`}
        />
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(148,163,184,0.35) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />
      </div>

      {/* Top minimal bar */}
      <div className="relative z-10 flex items-center justify-between px-5 sm:px-8 pt-5 sm:pt-6">
        <div className="flex items-center gap-2.5">
          <AscendLogo size={28} />
          <span className="text-base font-bold tracking-tight">
            <span className="text-white">Asc</span>
            <span className="text-[#8d9cb8]">end</span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleEnter}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2d3a56] bg-[#151c2f]/80 px-3.5 py-2 text-xs font-medium text-[#cbd5e1] hover:border-[#8ea2ff] hover:text-white transition-colors cursor-pointer"
        >
          <span>Skip</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-4">
        <div className="w-full max-w-2xl flex flex-col items-center text-center">
          {/* Dynamic Graphic Stage */}
          <div className="relative w-full h-[230px] sm:h-[260px] flex items-center justify-center mb-6 sm:mb-8">
            {/* SCENE 1: Mental clutter orbiting a tired brain/ring */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-all duration-700 ${
                scene === 0
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-75 pointer-events-none'
              }`}
            >
              <div className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border border-amber-400/30 bg-amber-500/5">
                <div className="absolute inset-2 rounded-full border border-dashed border-amber-400/25 intro-spin-slow" />
                <div className="text-center">
                  <p className="text-2xl sm:text-3xl font-bold text-amber-300 font-mono tabular-nums">
                    ?
                  </p>
                  <p className="text-[10px] font-medium text-amber-200/70">Overloaded</p>
                </div>
              </div>

              {CLUTTER_ITEMS.map((item) => (
                <div
                  key={item.text}
                  style={{
                    transform: `translate(${item.x}, ${item.y}) rotate(${item.rot})`,
                    animationDelay: item.delay,
                  }}
                  className="intro-float absolute rounded-xl border border-[#334155]/90 bg-[#151c2f]/90 px-3 py-1.5 text-[11px] sm:text-xs font-medium text-[#cbd5e1] shadow-lg shadow-black/40 whitespace-nowrap"
                >
                  {item.text}
                </div>
              ))}
            </div>

            {/* SCENE 2: Clutter aligns into Ascend's 3-step daily rhythm */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-all duration-700 ${
                scene === 1
                  ? 'opacity-100 scale-100 translate-y-0'
                  : scene < 1
                  ? 'opacity-0 scale-90 translate-y-6 pointer-events-none'
                  : 'opacity-0 scale-105 -translate-y-4 pointer-events-none'
              }`}
            >
              <div className="relative w-full max-w-lg px-2">
                {/* Connecting SVG arc */}
                <svg
                  className="hidden sm:block absolute left-10 right-10 top-7 h-10 w-[calc(100%-5rem)] pointer-events-none"
                  viewBox="0 0 400 40"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M 10 26 Q 100 2, 200 20 T 390 16"
                    stroke="url(#rhythm-grad)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    className="intro-draw-path"
                  />
                  <defs>
                    <linearGradient id="rhythm-grad" x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#818cf8" />
                      <stop offset="0.5" stopColor="#6366f1" />
                      <stop offset="1" stopColor="#10d484" />
                    </linearGradient>
                  </defs>
                </svg>

                <div className="relative grid grid-cols-3 gap-2.5 sm:gap-5">
                  {[
                    {
                      icon: Moon,
                      label: 'Plan',
                      sub: '2 min at night',
                      tone: 'bg-[#6366f1]/20 text-[#8ea2ff] border-[#6366f1]/40',
                      delay: '0ms',
                    },
                    {
                      icon: Target,
                      label: 'Focus',
                      sub: 'Top 3 priorities',
                      tone: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
                      delay: '180ms',
                    },
                    {
                      icon: Sparkles,
                      label: 'Reflect',
                      sub: 'Bedtime review',
                      tone: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
                      delay: '360ms',
                    },
                  ].map(({ icon: Icon, label, sub, tone, delay }) => (
                    <div
                      key={label}
                      style={{ animationDelay: delay }}
                      className="intro-pop flex flex-col items-center rounded-2xl border border-[#283350] bg-[#141b2e]/95 px-2.5 sm:px-4 py-4 sm:py-5 shadow-xl shadow-black/35"
                    >
                      <div
                        className={`mb-2.5 flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl border ${tone}`}
                      >
                        <Icon className="h-5 w-5 sm:h-6 sm:w-6" />
                      </div>
                      <p className="text-sm sm:text-base font-bold text-white">{label}</p>
                      <p className="mt-0.5 text-[11px] sm:text-xs text-[#8d9cb8]">{sub}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* SCENE 3: Live animated Ascend dashboard snapshot */}
            <div
              className={`absolute inset-0 flex items-center justify-center transition-all duration-700 ${
                scene === 2
                  ? 'opacity-100 scale-100 translate-y-0'
                  : scene < 2
                  ? 'opacity-0 scale-95 translate-y-6 pointer-events-none'
                  : 'opacity-0 scale-105 -translate-y-4 pointer-events-none'
              }`}
            >
              <div className="w-full max-w-md rounded-2xl border border-[#324066] bg-[#141b2e]/95 p-4 sm:p-5 text-left shadow-2xl shadow-black/50 space-y-3">
                {/* Priority checked task */}
                <div className="flex items-center gap-3 rounded-xl border border-[#6366f1]/45 bg-[#1b2442] px-3.5 py-2.5">
                  <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shrink-0 intro-pop">
                    <Check className="h-3.5 w-3.5 stroke-[3]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-white truncate">Read 10 Pages</p>
                    <p className="text-[11px] text-[#8ea2ff]">Core habit · Auto-scheduled</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-orange-400 shrink-0">
                    <Flame className="h-3.5 w-3.5" />
                    14d
                  </span>
                </div>

                {/* Progress track bar */}
                <div className="rounded-xl border border-[#26314c] bg-[#0e1424] px-3.5 py-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[#e2e8f0]">Next Learning Track Lesson</span>
                    <span className="font-mono text-emerald-400">72%</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#1e2940] overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r from-[#6366f1] to-[#10d484] transition-all duration-[1800ms] ease-out ${
                        scene === 2 ? 'w-[72%]' : 'w-0'
                      }`}
                    />
                  </div>
                </div>

                {/* Trust badges */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-[#94a3b8]">
                  <span className="inline-flex items-center gap-1">
                    <Zap className="h-3.5 w-3.5 text-[#8ea2ff]" />
                    Built-in Agent (Free)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                    100% Local &amp; Private
                  </span>
                </div>
              </div>
            </div>

            {/* SCENE 4: Hero Ascend Logo Reveal */}
            <div
              className={`absolute inset-0 flex flex-col items-center justify-center transition-all duration-700 ${
                scene === 3
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <div className="relative flex items-center justify-center mb-4">
                <div className="absolute -inset-6 rounded-full bg-[#6366f1]/25 blur-2xl" />
                <div className="relative rounded-3xl ring-1 ring-[#8ea2ff]/40 shadow-[0_0_50px_rgba(99,102,241,0.45)] overflow-hidden">
                  <AscendLogo size={96} className="rounded-3xl" />
                </div>
              </div>
              <p className="text-4xl sm:text-5xl font-bold tracking-tight leading-none">
                <span className="text-white">Asc</span>
                <span className="text-[#8d9cb8]">end</span>
              </p>
              <p className="mt-3 text-xs sm:text-sm font-medium tracking-[0.22em] text-[#94a3b8] uppercase">
                <span className="text-sky-300">Plan</span>
                <span className="mx-2 text-[#475569]">•</span>
                <span className="text-[#a5b4fc]">Focus</span>
                <span className="mx-2 text-[#475569]">•</span>
                <span className="text-fuchsia-300">Grow</span>
                <span className="mx-2 text-[#475569]">•</span>
                <span className="text-amber-300">Become</span>
              </p>
            </div>
          </div>

          {/* Animated Copy */}
          <div className="min-h-[100px] sm:min-h-[112px] flex flex-col items-center justify-start">
            {scene === 0 && (
              <div key="copy-0" className="animate-fade-up space-y-2.5 max-w-xl">
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                  Stop carrying your day in your head.
                </h1>
                <p className="text-sm sm:text-base text-[#94a3b8] leading-relaxed">
                  You shouldn&apos;t waste energy deciding what to do next or remembering daily habits.
                </p>
              </div>
            )}
            {scene === 1 && (
              <div key="copy-1" className="animate-fade-up space-y-2.5 max-w-xl">
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                  We handle the remembering.
                </h1>
                <p className="text-sm sm:text-base text-[#94a3b8] leading-relaxed">
                  One calm rhythm: plan tomorrow in the evening, execute today, and reflect at bedtime.
                </p>
              </div>
            )}
            {scene === 2 && (
              <div key="copy-2" className="animate-fade-up space-y-2.5 max-w-xl">
                <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.12] [text-wrap:balance]">
                  Spend time on what actually matters.
                </h1>
                <p className="text-sm sm:text-base text-[#94a3b8] leading-relaxed">
                  Core habits stay automatic. Tracks give you one lesson at a time. Your data stays yours.
                </p>
              </div>
            )}
            {scene === 3 && (
              <div key="copy-3" className="animate-fade-up space-y-2 max-w-xl">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
                  Ready to take back your focus?
                </h1>
                <p className="text-sm sm:text-base text-[#94a3b8]">
                  No sign-up. Works offline. Built to run at the speed of thought.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Controls: Progress, Chapter Dots, Go to Ascend CTA */}
      <div className="relative z-10 w-full max-w-md mx-auto px-5 pb-8 sm:pb-10 space-y-4 flex flex-col items-center">
        {/* Progress bar */}
        <div className="w-full h-1 rounded-full bg-[#1e2940] overflow-hidden" aria-hidden="true">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#6366f1] via-[#8ea2ff] to-[#10d484]"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Scene dots */}
        <div className="flex items-center gap-2" role="tablist" aria-label="Intro slides">
          {['The problem', 'The rhythm', 'How it works', 'Ascend'].map((label, idx) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={scene === idx}
              aria-label={label}
              onClick={() => handleJump(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                scene === idx ? 'w-7 bg-[#8ea2ff]' : 'w-2 bg-[#334155] hover:bg-[#475569]'
              }`}
            />
          ))}
        </div>

        {/* Primary CTA */}
        <div className="flex items-center gap-3 w-full justify-center">
          <button
            type="button"
            onClick={handleEnter}
            className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#6366f1] px-7 py-3.5 text-sm sm:text-base font-semibold text-white ascend-glow-btn hover:bg-[#585cf0] active:scale-[0.98] transition-all cursor-pointer min-h-[48px]"
          >
            <span>Go to Ascend</span>
            <ArrowRight className="h-4 w-4" />
          </button>

          {isFinished && !reducedMotion && (
            <button
              type="button"
              onClick={handleReplay}
              aria-label="Replay intro"
              title="Replay intro"
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2d3a56] bg-[#151c2f] text-[#cbd5e1] hover:border-[#8ea2ff] hover:text-white transition-colors cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
