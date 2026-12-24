# Ascend master prompt for Google AI Studio

Copy everything below into Google AI Studio Build mode. This specification describes the complete Ascend experience. Build a working application with persistent data and interactive screens. Execute the phases in order, keeping the preview usable after each phase. If you reach an output limit, continue from the next unfinished phase without dropping requirements.

## Product brief

Build **Ascend**, a privacy-first personal growth companion for students and self-learners. Its core rhythm is plan tomorrow in the evening, execute today's tasks and habits, and reflect at bedtime. Keep the interface focused and encouraging. Show one actionable lesson per active learning track, not a huge backlog on Today.

Use React, TypeScript, Vite, React Router, Tailwind CSS, Lucide icons, date-fns and Dexie over IndexedDB. Use a PWA manifest and service worker for installability and offline app assets. Keep the web preview runnable immediately in AI Studio. Use client-side routing with a fallback to index.html for deployment. Provide a Vercel configuration and concise setup instructions. No account or cloud database is required. AI is optional and requires the user's own Gemini API key. Never embed a real key in source or expose one in logs.

## Phase 1 — Foundation and visual system

1. Create the app shell, routes `/today`, `/habits`, `/tracks`, `/analytics`, `/settings`. Redirect `/` and unknown routes to Today. Add a desktop sidebar with the Ascend icon, wordmark and five navigation entries. On mobile use a fixed bottom navigation with icons and short labels, safe-area padding and space below content so controls stay visible.
2. Use a dark slate background `#0f172a`, panels `#1e293b`, borders `#334155`, muted text `#94a3b8`, primary text `#e2e8f0`, indigo `#6366f1` and light indigo `#818cf8`. Use emerald for success, amber for overdue and orange for streaks. Use a modern sans serif font, large bold page titles, readable secondary text, rounded 12–16px cards, subtle translucent panels, restrained shadows, thin borders and gentle slide/fade transitions. Match the app icon to the indigo Ascend identity.
3. Constrain main content to roughly 680–760px on desktop. Use responsive spacing, visible focus rings, labeled controls, sufficient contrast and keyboard-friendly dialogs with Escape, focus management and accessible names. Respect reduced motion. Use responsive layouts without horizontal scrolling.
4. Implement reusable buttons, inputs, cards, dialogs, toasts, empty states and status badges. Use short synthesized UI sounds for click, success and reminders where supported, with an option to mute. Avoid autoplay before user interaction.

## Phase 2 — Local data and persistence

1. Create typed IndexedDB tables for users, items, habits, tracks, track_items, settings and deletion tombstones. Generate UUIDs. Use local calendar dates in `yyyy-MM-dd`, times in `HH:mm`, ISO timestamps for creation and edits. Seed only default preferences, never fake user activity.
2. Items contain id, user_id, title, category, type (`task`, `routine`, `goal`), status (`pending`, `done`, `skipped`), scheduled_time, duration_min, planned_date, completed_date, goal_id and order_index as applicable. Habits contain title, category, optional time, active/paused status, current and longest streak and last completion date. Tracks contain title, description, status and creation time. Lessons contain track_id, title, order_index and completion state.
3. Store local user timezone, wake time, sleep time, planning time, bedtime summary time and optional Gemini key. Default wake 07:00 and sleep 23:00. Derive planning two hours before sleep and review one hour before sleep, wrapping across midnight. Update derived values when sleep changes.
4. Use reactive database queries to refresh screens after changes. Record updated_at on edits and deletion tombstones with table, record ID and deleted_at. Preserve metadata during import. Use transactions for multi-table operations and prevent duplicate generated entries.
5. Automatically create one routine instance per active habit for today and tomorrow. Check at startup and periodically. Paused habits do not generate new instances. Tomorrow's instances become actionable on their date. Handle local midnight and time-zone changes.

## Phase 3 — Today and quick add

1. Display a friendly greeting and formatted current date with AI Review and Plan buttons. Add a quick-add text field with examples such as `Workout 7am` and `Read chapter 2 at 9am (Study)`.
2. Parse 12-hour and 24-hour times, remove time and trailing parenthesized category from the title, and infer Study, Workout, Personal Branding or General from keywords. Default Study to 09:00 for 45 minutes, Workout to 07:00 for 45 minutes, Personal Branding to 18:00 for 30 minutes and Custom to 12:00 for 30 minutes. For General choose a free time after existing scheduled tasks with a 15-minute buffer, or 10:00 if none exist.
3. Use a two-step Preview then Add task flow. Preview shows parsed title, category and whether the time came from input or a suggestion. Clicking the time opens a small dialog with a time input, Save time and Cancel. After saving show a brief success toast that disappears. Editing the text invalidates the preview.
4. Show Today's Plan with pending items first and completed items after them. Each card has a completion circle, title, category, time and a menu to delete. Completed items have a check, muted text and strike-through. Pending items from earlier dates have an amber Overdue badge. Give the first three pending items subtle indigo priority treatment and stars where appropriate. Allow drag reordering of today's pending items and persist order.
5. Show Tomorrow's Plan separately when it has entries, including active habits. Mark tomorrow's entries clearly, disable completion and dragging until the date arrives, and keep deletion available. Display helpful empty states when there is no plan.
6. Completing a routine updates its streak using yesterday's date and tracks its personal best. Undo completion consistently. Completing a linked lesson marks it complete and updates track completion. Offer a dialog showing the next unfinished lesson with Not Yet and Send to Today. Prevent duplicate linked tasks. Undo linked completion appropriately.

## Phase 4 — Habits

1. Build Daily Habits with a title field, optional time and add button. Create today's routine instance immediately and tomorrow's instance through the scheduler. Show habit name, scheduled time, current streak with flame icon and best streak.
2. Add Mark done / Done today controls that share the same completion logic as Today. Support pause/resume and confirmed deletion. Remove future generated instances when appropriate. Show an encouraging empty state. Make controls wrap cleanly on narrow phones.

## Phase 5 — Learning tracks

1. Build Tracks with New Track, empty state, expandable cards, title, description, status badge, edit and pause/resume. Show completed/total lessons and a progress bar on each card.
2. New Track opens a dialog with title, optional description, curriculum inputs, add another step, Cancel and Create Track. Include Generate Syllabus when a Gemini key is configured. Show loading and actionable errors. Request 8–15 sequential actionable lesson titles as structured JSON, validate the response and allow editing before saving.
3. Expand a track to show ordered lessons with completion indicators. Allow sending an unfinished lesson to Today with duplicate protection. Edit Track supports title, description, lesson editing, add/remove and drag reordering. Save changes transactionally. Mark a track completed when all lessons finish.

## Phase 6 — Plan Tomorrow and Daily Review

1. Plan Tomorrow opens a focused modal with category chips Study, Workout, Personal Branding and Custom, a quick input, and suggestions for the next unfinished lesson of each active track. Adding a suggestion creates a draft with a suggested time. Avoid duplicate drafts and existing scheduled lessons.
2. Show draft title, category and editable time for every entry. Allow removal. Preserve drafts locally by target date when the modal closes or the app reloads. Confirm with Looks Good to write tasks dated tomorrow in order and clear the saved draft. Cancel closes the modal while retaining the draft. Include a clear-draft option with confirmation.
3. Daily Review opens a dialog with loading, summary and Goodnight close button. Gather today's completed and pending tasks and routines. Send relevant titles and counts to Gemini only when configured and requested. Ask for a warm, concise summary under four short paragraphs with one practical next step. Ground statements in actual records. Display Generated with Gemini when successful.
4. If no key, network failure, invalid response or API error occurs, produce a local rule-based summary from completion counts. Label it Local summary and explain the reason without exposing credentials. Keep review useful offline. Provide friendly cases for no tasks, partial completion and full completion.

## Phase 7 — Analytics

1. Show weekly completion rate, all-time tasks done and mastered lessons. Calculate from real local records. Define the last seven days consistently and handle empty data without division by zero.
2. Add expandable Completed Tasks Breakdown with recent and older groups, titles and dates. Add Track Lessons Breakdown grouped by track.
3. Draw a seven-day bar chart with weekday labels and completed/total fractions beneath each bar. Use indigo for partial completion and emerald for 100 percent. Provide accessible labels and details without requiring hover. Highlight today. Keep charts responsive.

## Phase 8 — Settings and data portability

1. Add Daily Routine Schedule with wake and sleep time inputs and calculated trigger times. Add Gemini API configuration with a password field, Google AI Studio link and saved indicator. Explain that IndexedDB is local storage and is not encrypted by the app. Never claim perfect security. Direct Gemini requests transmit relevant prompt data to Google.
2. Add Export JSON Backup, Restore JSON Backup and Merge JSON Backup. Export a versioned object containing items, habits, tracks, track_items, users, settings and tombstones. Exclude the Gemini key by default with an explicit Include Gemini API key checkbox and warning if selected.
3. Validate structure and records before import. Support earlier backups with `items`, `tracks`, `trackItems` and version 1 backups. Restore confirms replacement and uses one transaction. Merge deduplicates by ID, resolves updates using timestamps, applies newer deletion tombstones and preserves local API keys when the incoming backup omits them. Explain that older backups cannot establish historical deletions or edits. Show clear success and failure messages and leave data unchanged on failure.
4. Add Danger Zone with confirmed wipe. Clearly describe which data is erased and make a backup available first. Avoid silently clearing unrelated data.

## Phase 9 — Notifications, PWA and Android

1. Schedule task reminders 15 and 5 minutes before scheduled start, plus daily Plan and Review reminders at configured times. Request permission through a user action. While the app is visible, open the relevant Plan or Review dialog once per day. Notification taps should route to Today with an appropriate query parameter and open the correct dialog. Deduplicate triggers across refreshes.
2. For the browser version, explain that background timers may be throttled and closed browser delivery is not guaranteed. Cache the app shell for offline use with a manifest, icons, standalone display and service worker. Keep AI requests online only. Surface install guidance where supported.
3. Include an optional Capacitor Android target with `@capacitor/core`, `@capacitor/android`, CLI and `@capacitor/local-notifications`. Add Android notification and exact alarm permissions as appropriate, schedule local notifications from current records, cancel obsolete ones after edits and handle taps. Show permission status and a setup button in Android Settings. Fall back to inexact alarms if necessary. Native scheduling requires an installed Android build and device permissions. Document Android Studio and SDK setup, `npm run android:sync` and `npm run android:open`. Keep web preview functional without native plugins.

## Phase 10 — Finish and deploy

1. Walk through task creation, time editing, completion and undo, habit recurrence, track generation and lesson progression, planning draft recovery, review fallback, analytics, backup restore and merge. Verify mobile and desktop navigation, empty states, loading states, error messages and keyboard use.
2. Run TypeScript and production build. Resolve build errors and check service worker compatibility. Ensure no real API keys, private data, local database dumps or secrets enter source control. Add `.gitignore`, README and environment guidance. Keep any example data clearly optional and removable.
3. Deliver the full working app. Prioritize a polished, functional Today screen and complete core flows first, then implement every remaining phase. Keep a checklist of completed and pending requirements and continue until all are implemented. Do not leave decorative buttons without behavior.
