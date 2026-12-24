export type ItemType = 'task' | 'routine' | 'goal';
export type ItemStatus = 'pending' | 'done' | 'skipped';
export type TaskCategory = 'Study' | 'Workout' | 'Personal Branding' | 'General' | 'Custom';
export type HabitStatus = 'active' | 'paused';
export type TrackStatus = 'active' | 'paused' | 'completed';

export interface UserProfile {
  id: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface PlanItem {
  id: string;
  user_id: string;
  title: string;
  category: TaskCategory | string;
  type: ItemType;
  status: ItemStatus;
  scheduled_time: string; // HH:mm
  duration_min: number;
  planned_date: string; // yyyy-MM-dd
  completed_date?: string | null; // yyyy-MM-dd
  goal_id?: string | null; // links to track_items.id or habits.id
  track_id?: string | null; // optional helper for track lookup
  habit_id?: string | null; // links routine instance to habit
  is_core?: boolean; // hard-coded daily habit that cannot be paused or deleted
  order_index: number;
  created_at: string;
  updated_at: string;
}

export interface Habit {
  id: string;
  user_id: string;
  title: string;
  category: TaskCategory | string;
  scheduled_time?: string | null; // optional HH:mm
  status: HabitStatus;
  current_streak: number;
  longest_streak: number;
  last_completed_date?: string | null; // yyyy-MM-dd
  previous_last_completed_date?: string | null; // for consistent undo
  previous_current_streak?: number | null;
  previous_longest_streak?: number | null;
  is_core?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Track {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status: TrackStatus;
  created_at: string;
  updated_at: string;
}

export interface TrackItem {
  id: string;
  track_id: string;
  title: string;
  order_index: number;
  is_completed: boolean;
  completed_date?: string | null; // yyyy-MM-dd
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  id: string; // singleton 'default'
  user_id: string;
  timezone: string;
  wake_time: string; // HH:mm
  sleep_time: string; // HH:mm
  planning_time: string; // HH:mm derived (sleep - 2h)
  bedtime_summary_time: string; // HH:mm derived (sleep - 1h)
  gemini_api_key: string;
  sound_muted: boolean;
  notifications_enabled: boolean;
  last_scheduler_date?: string | null;
  last_scheduler_tz?: string | null;
  updated_at: string;
}

export type TombstoneTable = 'users' | 'items' | 'habits' | 'tracks' | 'track_items' | 'settings';

export interface DeletionTombstone {
  id: string;
  table: TombstoneTable;
  record_id: string;
  deleted_at: string;
}

export interface PlanningDraftEntry {
  id: string;
  title: string;
  category: TaskCategory;
  scheduled_time: string; // HH:mm
  duration_min: number;
  goal_id?: string | null;
  track_id?: string | null;
}

export interface PlanningDraft {
  target_date: string; // yyyy-MM-dd
  entries: PlanningDraftEntry[];
  updated_at: string;
}

export interface BackupPayload {
  version: number;
  exported_at: string;
  app: 'Ascend';
  includes_api_key: boolean;
  data: {
    users: UserProfile[];
    items: PlanItem[];
    habits: Habit[];
    tracks: Track[];
    track_items: TrackItem[];
    settings: AppSettings[];
    tombstones: DeletionTombstone[];
  };
}
