import React, { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BarChart2,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Target,
  TrendingUp,
} from 'lucide-react';
import { db } from '@/db';
import {
  formatShortDate,
  formatWeekdayShort,
  getLast7Days,
  getTodayStr,
} from '@/lib/dates';
import { Card, EmptyState } from '@/components/ui/Primitives';

export const AnalyticsPage: React.FC = () => {
  const [tasksExpanded, setTasksExpanded] = useState(false);
  const [tracksExpanded, setTracksExpanded] = useState(false);

  const items = useLiveQuery(() => db.items.toArray(), []);
  const tracks = useLiveQuery(() => db.tracks.toArray(), []);
  const lessons = useLiveQuery(() => db.track_items.toArray(), []);

  const today = getTodayStr();
  const last7Days = useMemo(() => getLast7Days(), []);
  const last7Set = useMemo(() => new Set(last7Days), [last7Days]);

  const metrics = useMemo(() => {
    const allItems = items || [];
    const allLessons = lessons || [];

    const dailyStats = last7Days.map((date) => {
      const forDay = allItems.filter((i) => i.planned_date === date);
      const completed = forDay.filter((i) => i.status === 'done').length;
      const total = forDay.length;
      const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
      return {
        date,
        weekday: formatWeekdayShort(date).toUpperCase(),
        completed,
        total,
        pct,
        isToday: date === today,
      };
    });

    const weekCompleted = dailyStats.reduce((sum, d) => sum + d.completed, 0);
    const weekTotal = dailyStats.reduce((sum, d) => sum + d.total, 0);
    const weeklyRate = weekTotal > 0 ? Math.round((weekCompleted / weekTotal) * 100) : 0;

    const allCompletedItems = allItems
      .filter((i) => i.status === 'done')
      .sort((a, b) =>
        (b.completed_date || b.planned_date).localeCompare(a.completed_date || a.planned_date)
      );

    const recentCompleted = allCompletedItems.filter((i) =>
      last7Set.has(i.completed_date || i.planned_date)
    );
    const olderCompleted = allCompletedItems.filter(
      (i) => !last7Set.has(i.completed_date || i.planned_date)
    );

    const masteredLessons = allLessons.filter((l) => l.is_completed).length;

    const trackGroups = (tracks || []).map((track) => {
      const trackLessons = allLessons
        .filter((l) => l.track_id === track.id)
        .sort((a, b) => a.order_index - b.order_index);
      const completed = trackLessons.filter((l) => l.is_completed).length;
      return {
        track,
        lessons: trackLessons,
        completed,
        total: trackLessons.length,
      };
    });

    return {
      dailyStats,
      weekCompleted,
      weekTotal,
      weeklyRate,
      allTimeDone: allCompletedItems.length,
      masteredLessons,
      recentCompleted,
      olderCompleted,
      trackGroups,
    };
  }, [items, tracks, lessons, last7Days, last7Set, today]);

  const hasAnyData =
    metrics.allTimeDone > 0 ||
    metrics.weekTotal > 0 ||
    metrics.trackGroups.length > 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-4xl font-bold tracking-tight text-white">Analytics</h1>
        <p className="mt-1.5 text-base font-medium text-[#8d9cb8]">
          Your progress over time
        </p>
      </header>

      {/* 3 KPI Cards matching reference */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4" aria-label="Key metrics">
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#8ea2ff]">
            <TrendingUp className="h-4 w-4 shrink-0" />
            <span>Weekly Rate</span>
          </div>
          <p className="text-4xl font-bold tracking-tight text-white tabular-nums">
            {metrics.weeklyRate}%
          </p>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-emerald-400">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>Tasks Done</span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="text-4xl font-bold tracking-tight text-white tabular-nums">
              {metrics.allTimeDone}
            </p>
            <span className="text-sm text-[#8d9cb8]">all time</span>
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-[#818cf8]">
            <Target className="h-4 w-4 shrink-0" />
            <span>Lessons</span>
          </div>
          <div className="flex items-baseline gap-2.5">
            <p className="text-4xl font-bold tracking-tight text-white tabular-nums">
              {metrics.masteredLessons}
            </p>
            <span className="text-sm text-[#8d9cb8]">mastered</span>
          </div>
        </Card>
      </section>

      {/* Expandable Breakdown Accordions */}
      <div className="space-y-3.5">
        {/* Completed Tasks Breakdown */}
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setTasksExpanded(!tasksExpanded)}
            aria-expanded={tasksExpanded}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-[#1e263c]/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                <ListChecks className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-white">
                  Completed Tasks Breakdown
                </h2>
              </div>
            </div>
            {tasksExpanded ? (
              <ChevronUp className="h-4 w-4 text-[#8d9cb8]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#8d9cb8]" />
            )}
          </button>

          {tasksExpanded && (
            <div className="border-t border-[#26314c] px-5 py-4 space-y-5 bg-[#0e1424]/60">
              {metrics.allTimeDone === 0 ? (
                <p className="text-sm text-[#94a3b8]">No completed tasks yet.</p>
              ) : (
                <>
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-[#cbd5e1]">
                      Last 7 days ({metrics.recentCompleted.length})
                    </h3>
                    {metrics.recentCompleted.length === 0 ? (
                      <p className="text-xs text-[#64748b]">No completions in the past week.</p>
                    ) : (
                      <ul className="divide-y divide-[#222d46]">
                        {metrics.recentCompleted.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 py-2 text-sm"
                          >
                            <span className="flex items-center gap-2 min-w-0 text-[#e2e8f0]">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                              <span className="truncate">{item.title}</span>
                            </span>
                            <span className="text-xs font-mono tabular-nums text-[#7b8aa5] shrink-0">
                              {formatShortDate(item.completed_date || item.planned_date)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {metrics.olderCompleted.length > 0 && (
                    <div className="space-y-2">
                      <h3 className="text-xs font-semibold text-[#cbd5e1]">
                        Earlier ({metrics.olderCompleted.length})
                      </h3>
                      <ul className="divide-y divide-[#222d46]">
                        {metrics.olderCompleted.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-3 py-2 text-sm"
                          >
                            <span className="flex items-center gap-2 min-w-0 text-[#cbd5e1]">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500/70 shrink-0" />
                              <span className="truncate">{item.title}</span>
                            </span>
                            <span className="text-xs font-mono tabular-nums text-[#7b8aa5] shrink-0">
                              {formatShortDate(item.completed_date || item.planned_date)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </Card>

        {/* Track Lessons Breakdown */}
        <Card className="overflow-hidden">
          <button
            type="button"
            onClick={() => setTracksExpanded(!tracksExpanded)}
            aria-expanded={tracksExpanded}
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-[#1e263c]/50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6366f1]/18 text-[#8ea2ff]">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[15px] font-semibold text-white">
                  Track Lessons Breakdown
                </h2>
              </div>
            </div>
            {tracksExpanded ? (
              <ChevronUp className="h-4 w-4 text-[#8d9cb8]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#8d9cb8]" />
            )}
          </button>

          {tracksExpanded && (
            <div className="border-t border-[#26314c] px-5 py-4 space-y-5 bg-[#0e1424]/60">
              {metrics.trackGroups.length === 0 ? (
                <p className="text-sm text-[#94a3b8]">No learning tracks created yet.</p>
              ) : (
                metrics.trackGroups.map(({ track, lessons: tLessons, completed, total }) => (
                  <div key={track.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <BookOpen className="h-4 w-4 text-[#8ea2ff]" />
                        <span>{track.title}</span>
                      </h3>
                      <span className="text-xs font-mono tabular-nums text-[#8d9cb8]">
                        {completed}/{total}
                      </span>
                    </div>
                    <ul className="space-y-1 pl-6">
                      {tLessons.map((l) => (
                        <li
                          key={l.id}
                          className={`text-xs flex items-center justify-between gap-2 ${
                            l.is_completed ? 'text-emerald-300/90' : 'text-[#64748b]'
                          }`}
                        >
                          <span className="truncate">{l.title}</span>
                          <span className="shrink-0 font-mono tabular-nums">
                            {l.is_completed
                              ? l.completed_date
                                ? formatShortDate(l.completed_date)
                                : 'Done'
                              : 'Pending'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Last 7 Days Bar Chart matching reference */}
      <Card className="p-5 sm:p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Last 7 Days</h2>
          <BarChart2 className="h-4 w-4 text-[#7b8aa5]" aria-hidden="true" />
        </div>

        <div
          className="grid grid-cols-7 gap-2 sm:gap-3.5 items-end"
          role="img"
          aria-label={`Seven day completion chart: ${metrics.dailyStats
            .map((d) => `${d.weekday} ${d.completed} of ${d.total}`)
            .join(', ')}`}
        >
          {metrics.dailyStats.map((day) => {
            const isPerfect = day.total > 0 && day.completed === day.total;
            const fillPct = day.total === 0 ? 0 : Math.max(8, day.pct);

            return (
              <div key={day.date} className="flex flex-col items-center gap-2.5 min-w-0">
                <div className="flex h-44 w-full items-end rounded-xl bg-[#0e1424]/90 border border-[#222c44] overflow-hidden">
                  {fillPct > 0 && (
                    <div
                      className={`w-full rounded-t-lg transition-all duration-300 ${
                        isPerfect ? 'bg-[#10d484]' : 'bg-[#6366f1]'
                      }`}
                      style={{ height: `${fillPct}%` }}
                    />
                  )}
                </div>
                <div className="text-center leading-tight space-y-0.5">
                  <p
                    className={`text-[11px] font-semibold tracking-wider ${
                      day.isToday ? 'text-[#8ea2ff]' : 'text-[#8d9cb8]'
                    }`}
                  >
                    {day.weekday}
                  </p>
                  <p className="text-[10px] sm:text-xs font-mono tabular-nums text-[#64748b]">
                    {day.completed}/{day.total}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {!hasAnyData && (
        <EmptyState
          icon={<BarChart2 className="h-5 w-5" />}
          title="Ready when you are"
          description="Complete your first task, habit, or track lesson and your weekly chart will fill in automatically."
        />
      )}
    </div>
  );
};
