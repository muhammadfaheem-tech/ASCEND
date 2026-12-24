import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Check,
  Clock,
  Flame,
  Lock,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  createHabit,
  db,
  deleteHabit,
  setHabitStatus,
  toggleHabitDoneToday,
} from '@/db';
import { formatTime12h, getTodayStr } from '@/lib/dates';
import { playSound } from '@/lib/sound';
import type { Habit } from '@/types/models';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  StatusLabel,
} from '@/components/ui/Primitives';
import { useToast } from '@/components/ui/ToastProvider';

export const HabitsPage: React.FC = () => {
  const { showToast } = useToast();
  const today = getTodayStr();

  const [title, setTitle] = useState('');
  const [time, setTime] = useState('');
  const [adding, setAdding] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Habit | null>(null);

  const habits = useLiveQuery(() => db.habits.toArray(), []);
  const todayItems = useLiveQuery(
    () => db.items.where('planned_date').equals(today).toArray(),
    [today]
  );

  const doneTodayMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const item of todayItems || []) {
      if (item.type === 'routine') {
        const hid = item.habit_id || item.goal_id;
        if (hid && item.status === 'done') {
          map.set(hid, true);
        }
      }
    }
    return map;
  }, [todayItems]);

  const sortedHabits = useMemo(() => {
    return [...(habits || [])].sort((a, b) => {
      if (Boolean(a.is_core) !== Boolean(b.is_core)) return a.is_core ? -1 : 1;
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [habits]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setAdding(true);
    try {
      await createHabit({
        title: title.trim(),
        scheduled_time: time || null,
      });
      setTitle('');
      setTime('');
      playSound('success');
      showToast('Habit created and scheduled', 'success');
    } catch {
      showToast('Could not create habit', 'error');
    } finally {
      setAdding(false);
    }
  };

  const handleToggleDone = async (habit: Habit) => {
    if (habit.status === 'paused') {
      showToast('Resume this habit before marking it done', 'info');
      return;
    }
    const done = await toggleHabitDoneToday(habit.id);
    if (done) {
      playSound('success');
      showToast(`Nice — "${habit.title}" done for today`, 'success', 2400);
    } else {
      playSound('click');
      showToast('Unmarked for today', 'info', 2000);
    }
  };

  const handleToggleStatus = async (habit: Habit) => {
    const next = habit.status === 'active' ? 'paused' : 'active';
    await setHabitStatus(habit.id, next);
    playSound('click');
    showToast(
      next === 'paused' ? 'Habit paused (future entries removed)' : 'Habit resumed',
      'info'
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteHabit(deleteTarget.id);
    showToast(`Deleted "${deleteTarget.title}"`, 'info');
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-4xl font-bold tracking-tight text-white">Daily Habits</h1>
        <p className="mt-1.5 text-base font-medium text-[#8d9cb8]">
          Active habits automatically appear on Today and Tomorrow.
        </p>
      </header>

      {/* Add Habit Form */}
      <Card className="p-4 sm:p-5">
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 min-w-0">
            <label htmlFor="habit-title" className="sr-only">
              Habit name
            </label>
            <input
              id="habit-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="New daily habit (e.g., 20-minute walk)"
              className="w-full rounded-xl border border-[#28324b] bg-[#0e1424] px-4 py-2.5 text-sm text-[#f1f5f9] placeholder:text-[#66758f] focus:border-[#8ea2ff] focus:outline-none min-h-[44px]"
            />
          </div>
          <div className="flex gap-2.5">
            <div className="relative flex items-center">
              <label htmlFor="habit-time" className="sr-only">
                Optional time
              </label>
              <Clock className="pointer-events-none h-4 w-4 text-[#7b8aa5] absolute left-3" />
              <input
                id="habit-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                aria-label="Optional scheduled time"
                className="rounded-xl border border-[#28324b] bg-[#0e1424] pl-9 pr-3 py-2.5 text-sm font-mono tabular-nums text-[#f1f5f9] focus:border-[#8ea2ff] focus:outline-none min-h-[44px] w-36"
              />
            </div>
            <Button type="submit" glow disabled={!title.trim() || adding} className="min-h-[44px]">
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </Button>
          </div>
        </form>
      </Card>

      {/* Habits List */}
      <section className="space-y-3" aria-label="Your habits">
        {sortedHabits.length === 0 ? (
          <EmptyState
            icon={<Repeat className="h-5 w-5" />}
            title="Start with one small anchor"
            description="Daily habits keep your momentum steady even on busy days. Add a simple routine like reading 10 pages or stretching."
          />
        ) : (
          sortedHabits.map((habit) => {
            const isDoneToday = doneTodayMap.get(habit.id) || false;
            const isPaused = habit.status === 'paused';

            return (
              <Card
                key={habit.id}
                className={`p-4 sm:p-5 transition-colors ${isPaused ? 'opacity-70' : ''}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-semibold text-[#e2e8f0] break-words">
                        {habit.title}
                      </h2>
                      {habit.is_core && (
                        <StatusLabel tone="indigo" icon={<Lock className="h-3 w-3" />}>
                          Core
                        </StatusLabel>
                      )}
                      {isPaused && <StatusLabel tone="slate">Paused</StatusLabel>}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94a3b8]">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        {habit.scheduled_time ? formatTime12h(habit.scheduled_time) : 'Anytime'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-orange-400 font-medium tabular-nums">
                        <Flame className="h-3.5 w-3.5" />
                        {habit.current_streak} day streak
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-[#cbd5e1] tabular-nums">
                        <Trophy className="h-3.5 w-3.5 text-amber-400" />
                        Best {habit.longest_streak}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant={isDoneToday ? 'secondary' : 'primary'}
                      disabled={isPaused}
                      onClick={() => handleToggleDone(habit)}
                      className={
                        isDoneToday
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                          : ''
                      }
                    >
                      {isDoneToday && <Check className="h-3.5 w-3.5" />}
                      <span>{isDoneToday ? 'Done today' : 'Mark done'}</span>
                    </Button>

                    {!habit.is_core && (
                      <>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleToggleStatus(habit)}
                          aria-label={isPaused ? `Resume ${habit.title}` : `Pause ${habit.title}`}
                          title={isPaused ? 'Resume habit' : 'Pause habit'}
                        >
                          {isPaused ? (
                            <Play className="h-4 w-4" />
                          ) : (
                            <Pause className="h-4 w-4" />
                          )}
                          <span className="sr-only sm:not-sr-only">
                            {isPaused ? 'Resume' : 'Pause'}
                          </span>
                        </Button>

                        <button
                          type="button"
                          onClick={() => setDeleteTarget(habit)}
                          aria-label={`Delete ${habit.title}`}
                          className="flex h-9 w-9 items-center justify-center rounded-xl text-[#94a3b8] hover:bg-rose-500/15 hover:text-rose-300 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete this habit?"
        description={
          deleteTarget
            ? `This deletes "${deleteTarget.title}" and removes its upcoming pending routine instances. Past completed history remains in Analytics.`
            : ''
        }
        confirmLabel="Delete habit"
        destructive
      />
    </div>
  );
};
