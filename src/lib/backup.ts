import { db, ensureDefaults } from '@/db';
import { nowIso } from '@/lib/dates';
import type {
  AppSettings,
  BackupPayload,
  DeletionTombstone,
  Habit,
  PlanItem,
  Track,
  TrackItem,
  UserProfile,
} from '@/types/models';

export const BACKUP_VERSION = 2;

export async function exportBackup(includeApiKey: boolean): Promise<BackupPayload> {
  const [users, items, habits, tracks, track_items, settings, tombstones] = await Promise.all([
    db.users.toArray(),
    db.items.toArray(),
    db.habits.toArray(),
    db.tracks.toArray(),
    db.track_items.toArray(),
    db.settings.toArray(),
    db.tombstones.toArray(),
  ]);

  const sanitizedSettings = settings.map((s) =>
    includeApiKey ? { ...s } : { ...s, gemini_api_key: '' }
  );

  return {
    version: BACKUP_VERSION,
    exported_at: nowIso(),
    app: 'Ascend',
    includes_api_key: includeApiKey,
    data: {
      users,
      items,
      habits,
      tracks,
      track_items,
      settings: sanitizedSettings,
      tombstones,
    },
  };
}

export function triggerJsonDownload(payload: BackupPayload) {
  const dateTag = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ascend-backup-${dateTag}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface NormalizedBackup {
  isLegacy: boolean;
  version: number;
  users: UserProfile[];
  items: PlanItem[];
  habits: Habit[];
  tracks: Track[];
  track_items: TrackItem[];
  settings: AppSettings[];
  tombstones: DeletionTombstone[];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function validateArray(val: unknown, name: string): unknown[] {
  if (val === undefined || val === null) return [];
  if (!Array.isArray(val)) {
    throw new Error(`Invalid backup: "${name}" must be an array.`);
  }
  return val;
}

function hasStringId(arr: unknown[], label: string) {
  for (let i = 0; i < arr.length; i++) {
    const rec = arr[i];
    if (!isObject(rec) || typeof rec.id !== 'string' || !rec.id.trim()) {
      throw new Error(`Invalid backup: ${label}[${i}] is missing a valid string "id".`);
    }
  }
}

export function parseAndValidateBackup(rawJson: string): NormalizedBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!isObject(parsed)) {
    throw new Error('Invalid backup format: root value must be a JSON object.');
  }

  // Support v2 { version, data: { ... } }, v1 { version: 1, items, tracks, track_items/trackItems }, or legacy flat exports
  const version = typeof parsed.version === 'number' ? parsed.version : 1;
  const source = isObject(parsed.data) ? parsed.data : parsed;
  const isLegacy = version < 2 || !isObject(parsed.data);

  const users = validateArray(source.users, 'users');
  const items = validateArray(source.items, 'items');
  const habits = validateArray(source.habits, 'habits');
  const tracks = validateArray(source.tracks, 'tracks');
  const rawTrackItems =
    source.track_items !== undefined ? source.track_items : source.trackItems;
  const track_items = validateArray(rawTrackItems, 'track_items');
  const settings = validateArray(source.settings, 'settings');
  const tombstones = validateArray(source.tombstones, 'tombstones');

  if (
    users.length === 0 &&
    items.length === 0 &&
    habits.length === 0 &&
    tracks.length === 0 &&
    track_items.length === 0 &&
    settings.length === 0 &&
    tombstones.length === 0
  ) {
    throw new Error('Backup contains no recognizable Ascend tables or records.');
  }

  hasStringId(users, 'users');
  hasStringId(items, 'items');
  hasStringId(habits, 'habits');
  hasStringId(tracks, 'tracks');
  hasStringId(track_items, 'track_items');
  hasStringId(settings, 'settings');
  hasStringId(tombstones, 'tombstones');

  const ts = nowIso();

  return {
    isLegacy,
    version,
    users: (users as UserProfile[]).map((u) => ({
      ...u,
      created_at: u.created_at || ts,
      updated_at: u.updated_at || ts,
    })),
    items: (items as PlanItem[]).map((i) => ({
      ...i,
      type: i.type || 'task',
      status: i.status || 'pending',
      category: i.category || 'General',
      scheduled_time: i.scheduled_time || '09:00',
      duration_min: typeof i.duration_min === 'number' ? i.duration_min : 30,
      planned_date: i.planned_date || ts.slice(0, 10),
      order_index: typeof i.order_index === 'number' ? i.order_index : 0,
      created_at: i.created_at || ts,
      updated_at: i.updated_at || i.created_at || ts,
    })),
    habits: (habits as Habit[]).map((h) => ({
      ...h,
      category: h.category || 'General',
      status: h.status || 'active',
      current_streak: typeof h.current_streak === 'number' ? h.current_streak : 0,
      longest_streak: typeof h.longest_streak === 'number' ? h.longest_streak : 0,
      created_at: h.created_at || ts,
      updated_at: h.updated_at || h.created_at || ts,
    })),
    tracks: (tracks as Track[]).map((t) => ({
      ...t,
      description: t.description || '',
      status: t.status || 'active',
      created_at: t.created_at || ts,
      updated_at: t.updated_at || t.created_at || ts,
    })),
    track_items: (track_items as TrackItem[]).map((ti) => ({
      ...ti,
      order_index: typeof ti.order_index === 'number' ? ti.order_index : 0,
      is_completed: Boolean(ti.is_completed),
      created_at: ti.created_at || ts,
      updated_at: ti.updated_at || ti.created_at || ts,
    })),
    settings: (settings as AppSettings[]).map((s) => ({
      ...s,
      updated_at: s.updated_at || ts,
    })),
    tombstones: tombstones as DeletionTombstone[],
  };
}

export async function restoreBackup(backup: NormalizedBackup): Promise<void> {
  const existingSettings = await db.settings.get('default');
  const preservedKey = existingSettings?.gemini_api_key || '';

  await db.transaction(
    'rw',
    [db.users, db.items, db.habits, db.tracks, db.track_items, db.settings, db.tombstones],
    async () => {
      await Promise.all([
        db.users.clear(),
        db.items.clear(),
        db.habits.clear(),
        db.tracks.clear(),
        db.track_items.clear(),
        db.settings.clear(),
        db.tombstones.clear(),
      ]);

      if (backup.users.length) await db.users.bulkPut(backup.users);
      if (backup.items.length) await db.items.bulkPut(backup.items);
      if (backup.habits.length) await db.habits.bulkPut(backup.habits);
      if (backup.tracks.length) await db.tracks.bulkPut(backup.tracks);
      if (backup.track_items.length) await db.track_items.bulkPut(backup.track_items);
      if (backup.tombstones.length) await db.tombstones.bulkPut(backup.tombstones);

      if (backup.settings.length) {
        const nextSettings = backup.settings.map((s) =>
          s.id === 'default' && !s.gemini_api_key && preservedKey
            ? { ...s, gemini_api_key: preservedKey }
            : s
        );
        await db.settings.bulkPut(nextSettings);
      }
    }
  );

  await ensureDefaults();
}

export interface MergeStats {
  itemsMerged: number;
  habitsMerged: number;
  tracksMerged: number;
  lessonsMerged: number;
  tombstonesApplied: number;
}

function getTime(iso?: string | null): number {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
}

export async function mergeBackup(backup: NormalizedBackup): Promise<MergeStats> {
  const stats: MergeStats = {
    itemsMerged: 0,
    habitsMerged: 0,
    tracksMerged: 0,
    lessonsMerged: 0,
    tombstonesApplied: 0,
  };

  await db.transaction(
    'rw',
    [db.users, db.items, db.habits, db.tracks, db.track_items, db.settings, db.tombstones],
    async () => {
      // Combine tombstones
      const localTombstones = await db.tombstones.toArray();
      const tombstoneMap = new Map<string, DeletionTombstone>();
      for (const t of [...localTombstones, ...backup.tombstones]) {
        const key = `${t.table}:${t.record_id}`;
        const existing = tombstoneMap.get(key);
        if (!existing || getTime(t.deleted_at) > getTime(existing.deleted_at)) {
          tombstoneMap.set(key, t);
        }
      }
      if (backup.tombstones.length) {
        await db.tombstones.bulkPut(backup.tombstones);
      }

      const mergeTable = async <T extends { id: string; updated_at?: string }>(
        tableName: DeletionTombstone['table'],
        incoming: T[],
        getExisting: (id: string) => Promise<T | undefined>,
        putRecord: (rec: T) => Promise<unknown>,
        delRecord: (id: string) => Promise<void>
      ): Promise<number> => {
        let count = 0;
        for (const rec of incoming) {
          const tomb = tombstoneMap.get(`${tableName}:${rec.id}`);
          const recTime = getTime(rec.updated_at);
          if (tomb && getTime(tomb.deleted_at) >= recTime) {
            const existing = await getExisting(rec.id);
            if (existing) {
              await delRecord(rec.id);
              stats.tombstonesApplied += 1;
            }
            continue;
          }
          const existing = await getExisting(rec.id);
          if (!existing || recTime > getTime(existing.updated_at)) {
            await putRecord(rec);
            count += 1;
          }
        }
        return count;
      };

      await mergeTable(
        'users',
        backup.users,
        (id) => db.users.get(id),
        (r) => db.users.put(r),
        (id) => db.users.delete(id)
      );

      stats.itemsMerged = await mergeTable(
        'items',
        backup.items,
        (id) => db.items.get(id),
        (r) => db.items.put(r),
        (id) => db.items.delete(id)
      );

      stats.habitsMerged = await mergeTable(
        'habits',
        backup.habits,
        (id) => db.habits.get(id),
        (r) => db.habits.put(r),
        (id) => db.habits.delete(id)
      );

      stats.tracksMerged = await mergeTable(
        'tracks',
        backup.tracks,
        (id) => db.tracks.get(id),
        (r) => db.tracks.put(r),
        (id) => db.tracks.delete(id)
      );

      stats.lessonsMerged = await mergeTable(
        'track_items',
        backup.track_items,
        (id) => db.track_items.get(id),
        (r) => db.track_items.put(r),
        (id) => db.track_items.delete(id)
      );

      // Apply incoming tombstones to existing local records not present in incoming arrays
      for (const tomb of backup.tombstones) {
        const tombTime = getTime(tomb.deleted_at);
        if (tomb.table === 'items') {
          const ex = await db.items.get(tomb.record_id);
          if (ex && tombTime >= getTime(ex.updated_at)) {
            await db.items.delete(tomb.record_id);
            stats.tombstonesApplied += 1;
          }
        } else if (tomb.table === 'habits') {
          const ex = await db.habits.get(tomb.record_id);
          if (ex && tombTime >= getTime(ex.updated_at)) {
            await db.habits.delete(tomb.record_id);
            stats.tombstonesApplied += 1;
          }
        } else if (tomb.table === 'tracks') {
          const ex = await db.tracks.get(tomb.record_id);
          if (ex && tombTime >= getTime(ex.updated_at)) {
            await db.tracks.delete(tomb.record_id);
            stats.tombstonesApplied += 1;
          }
        } else if (tomb.table === 'track_items') {
          const ex = await db.track_items.get(tomb.record_id);
          if (ex && tombTime >= getTime(ex.updated_at)) {
            await db.track_items.delete(tomb.record_id);
            stats.tombstonesApplied += 1;
          }
        }
      }

      // Settings merge preserving local API key if incoming omits it
      const localSettings = await db.settings.get('default');
      for (const inc of backup.settings) {
        if (inc.id === 'default') {
          if (!localSettings || getTime(inc.updated_at) > getTime(localSettings.updated_at)) {
            await db.settings.put({
              ...inc,
              gemini_api_key: inc.gemini_api_key || localSettings?.gemini_api_key || '',
            });
          }
        } else {
          await db.settings.put(inc);
        }
      }
    }
  );

  await ensureDefaults();
  return stats;
}
