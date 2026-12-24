import React, { useEffect, useRef, useState } from 'react';
import { Check, Maximize2, Minimize2, Pause, Play, Plus, RotateCcw, Timer, X } from 'lucide-react';
import type { PlanItem } from '@/types/models';
import { playSound } from '@/lib/sound';

interface FocusTimerDockProps {
  task: PlanItem | null;
  onClose: () => void;
  onCompleteTask: (item: PlanItem) => Promise<void>;
}

const PRESET_MINUTES = [15, 25, 45];
const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const FocusTimerDock: React.FC<FocusTimerDockProps> = ({
  task,
  onClose,
  onCompleteTask,
}) => {
  const [durationSec, setDurationSec] = useState(25 * 60);
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [minimized, setMinimized] = useState(false);

  const endTimeRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onCompleteTask);
  onCompleteRef.current = onCompleteTask;

  // Reset timer cleanly whenever a new task is selected
  useEffect(() => {
    if (!task) {
      endTimeRef.current = null;
      completedRef.current = false;
      setRunning(false);
      setFinished(false);
      return;
    }
    const baseMinutes = Math.max(5, Math.min(120, task.duration_min || 25));
    const sec = baseMinutes * 60;
    setDurationSec(sec);
    setRemainingSec(sec);
    setFinished(false);
    setMinimized(false);
    completedRef.current = false;
    endTimeRef.current = Date.now() + sec * 1000;
    setRunning(true);
    playSound('click');
  }, [task?.id]);

  // Drift-free interval based on wall-clock target timestamp
  useEffect(() => {
    if (!running || !task) return;
    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + remainingSec * 1000;
    }

    const tick = () => {
      if (endTimeRef.current === null) return;
      const left = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        endTimeRef.current = null;
        setRunning(false);
        setFinished(true);
        if (!completedRef.current) {
          completedRef.current = true;
          playSound('success');
          void onCompleteRef.current(task);
        }
      }
    };

    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [running, task]);

  if (!task) return null;

  const progress = durationSec > 0 ? Math.min(1, Math.max(0, (durationSec - remainingSec) / durationSec)) : 1;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  const handleToggleRun = () => {
    if (finished) return;
    playSound('click');
    if (running) {
      endTimeRef.current = null;
      setRunning(false);
    } else {
      endTimeRef.current = Date.now() + remainingSec * 1000;
      setRunning(true);
    }
  };

  const handleSelectPreset = (minutes: number) => {
    const sec = minutes * 60;
    setDurationSec(sec);
    setRemainingSec(sec);
    setFinished(false);
    completedRef.current = false;
    endTimeRef.current = Date.now() + sec * 1000;
    setRunning(true);
    playSound('click');
  };

  const handleAddFive = () => {
    const extra = 5 * 60;
    setDurationSec((prev) => prev + extra);
    setRemainingSec((prev) => {
      const next = prev + extra;
      if (running) {
        endTimeRef.current = Date.now() + next * 1000;
      }
      return next;
    });
    setFinished(false);
    playSound('click');
  };

  const handleReset = () => {
    setRemainingSec(durationSec);
    setFinished(false);
    completedRef.current = false;
    endTimeRef.current = null;
    setRunning(false);
    playSound('click');
  };

  const handleCompleteNow = async () => {
    if (completedRef.current) return;
    completedRef.current = true;
    endTimeRef.current = null;
    setRunning(false);
    setFinished(true);
    setRemainingSec(0);
    playSound('success');
    await onCompleteTask(task);
  };

  if (minimized) {
    return (
      <div
        className="fixed bottom-20 md:bottom-6 left-4 md:left-[284px] z-40 flex items-center gap-2.5 rounded-full border border-[#6366f1]/50 bg-[#141b2f]/95 pl-3 pr-2 py-1.5 shadow-[0_0_24px_rgba(99,102,241,0.3)] backdrop-blur-xl animate-scale-in max-w-[calc(100vw-6.5rem)]"
        role="region"
        aria-label="Focus timer minimized"
      >
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            finished ? 'bg-emerald-400' : running ? 'bg-[#8ea2ff] animate-pulse' : 'bg-amber-400'
          }`}
        />
        <span className="font-mono text-xs font-bold tabular-nums text-white shrink-0">
          {finished ? 'Done' : formatClock(remainingSec)}
        </span>
        <span className="hidden sm:inline text-xs text-[#a5b4cf] truncate max-w-[160px]">
          {task.title}
        </span>
        {!finished && (
          <button
            type="button"
            onClick={handleToggleRun}
            aria-label={running ? 'Pause focus timer' : 'Resume focus timer'}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[#6366f1]/25 text-[#c7d2fe] hover:bg-[#6366f1] hover:text-white transition-colors cursor-pointer shrink-0"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 ml-0.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label="Expand focus timer"
          className="flex h-7 w-7 items-center justify-center rounded-full text-[#94a3b8] hover:bg-[#232f4c] hover:text-white transition-colors cursor-pointer shrink-0"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-20 md:bottom-6 left-3 right-3 md:left-[284px] md:right-auto md:w-[330px] z-40 rounded-2xl border border-[#6366f1]/45 bg-[#141b2f]/95 p-4 shadow-[0_16px_48px_rgba(0,0,0,0.55),0_0_28px_rgba(99,102,241,0.2)] backdrop-blur-xl animate-scale-in"
      role="dialog"
      aria-label="Focus Timer"
    >
      {/* Top bar */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#6366f1]/20 text-[#8ea2ff] border border-[#6366f1]/30">
            <Timer className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8ea2ff]">
              {finished ? 'Session Complete' : running ? 'Deep Focus' : 'Paused'}
            </p>
            <p className="text-xs font-semibold text-white truncate">{task.title}</p>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize focus timer"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#232f4c] hover:text-white cursor-pointer"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close focus timer"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#232f4c] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Ring countdown */}
      <div className="my-4 flex items-center justify-center">
        <div className="relative h-[132px] w-[132px]">
          <svg className="h-full w-full -rotate-90" viewBox="0 0 124 124" aria-hidden="true">
            <defs>
              <linearGradient id="focus-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor={finished ? '#34d399' : '#8ea2ff'} />
                <stop offset="100%" stopColor={finished ? '#10b981' : '#38bdf8'} />
              </linearGradient>
            </defs>
            <circle
              cx="62"
              cy="62"
              r={RING_RADIUS}
              fill="none"
              stroke="rgba(148,163,184,0.14)"
              strokeWidth="7"
            />
            <circle
              cx="62"
              cy="62"
              r={RING_RADIUS}
              fill="none"
              stroke="url(#focus-ring-grad)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-300"
              style={{
                filter: finished
                  ? 'drop-shadow(0 0 8px rgba(52,211,153,0.55))'
                  : 'drop-shadow(0 0 8px rgba(99,102,241,0.55))',
              }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            {finished ? (
              <>
                <Check className="h-7 w-7 text-emerald-400" />
                <span className="mt-1 text-xs font-semibold text-emerald-300">Logged done</span>
              </>
            ) : (
              <>
                <span className="font-mono text-2xl font-bold tabular-nums text-white tracking-tight">
                  {formatClock(remainingSec)}
                </span>
                <span className="text-[11px] text-[#8d9cb8]">
                  of {Math.round(durationSec / 60)} min
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Presets */}
      {!finished && (
        <div className="mb-3 flex items-center justify-center gap-1.5">
          {PRESET_MINUTES.map((mins) => {
            const active = Math.round(durationSec / 60) === mins;
            return (
              <button
                key={mins}
                type="button"
                onClick={() => handleSelectPreset(mins)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium font-mono transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#6366f1]/30 text-white border border-[#8ea2ff]/50'
                    : 'bg-[#0e1424] text-[#94a3b8] border border-[#26314c] hover:text-white'
                }`}
              >
                {mins}m
              </button>
            );
          })}
          <button
            type="button"
            onClick={handleAddFive}
            className="inline-flex items-center gap-0.5 rounded-lg bg-[#0e1424] border border-[#26314c] px-2 py-1 text-[11px] font-medium font-mono text-[#94a3b8] hover:text-white cursor-pointer"
            title="Add 5 minutes"
          >
            <Plus className="h-3 w-3" />
            5m
          </button>
        </div>
      )}

      {/* Controls */}
      <div className="flex items-center gap-2">
        {finished ? (
          <button
            type="button"
            onClick={onClose}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 transition-colors cursor-pointer"
          >
            <Check className="h-4 w-4" />
            <span>Close</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={handleToggleRun}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#6366f1] py-2.5 text-xs font-semibold text-white ascend-glow-btn hover:bg-[#585cf0] transition-colors cursor-pointer"
            >
              {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{running ? 'Pause' : 'Resume'}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              aria-label="Reset timer"
              title="Reset"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#2d3955] bg-[#0e1424] text-[#cbd5e1] hover:border-[#6366f1]/60 hover:text-white cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void handleCompleteNow()}
              aria-label="Mark task done now"
              title="Finish & mark done"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
            >
              <Check className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
