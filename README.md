# Ascend

A privacy-first personal growth companion for students and self-learners. Its rhythm is simple: **plan tomorrow in the evening**, **execute today's tasks and habits**, and **reflect at bedtime**.

## Key Features

- **Local-First Persistence**: All tasks, habits, learning tracks, lessons, drafts, and preferences live in IndexedDB (via Dexie). No account or cloud database required.
- **Today & Smart Quick Add**: Natural language parsing for 12h/24h times, trailing `(Category)` tags, keyword category inference, and automatic free-slot suggestions with a two-step **Preview → Add task** flow.
- **Daily Habits**: Automatic routine generation for today and tomorrow with streak tracking, personal bests, pause/resume, and consistent undo.
- **Learning Tracks**: Sequential curricula with progress bars, duplicate-protected **Send to Today**, drag/keyboard reordering, and optional **Gemini AI syllabus generation**.
- **Plan Tomorrow & Bedtime Review**: Persistent evening planning drafts by date, next-lesson suggestions, and grounded bedtime reflections with offline local fallback.
- **Analytics**: Seven-day completion bar chart, all-time completions, mastered lessons, and expandable breakdowns.
- **Data Portability**: Versioned JSON backup export (Gemini key excluded by default), transactional restore, and timestamp/tombstone-aware merge supporting legacy backups.
- **PWA & Offline**: Installable standalone manifest, custom icons, and offline app-shell caching via `vite-plugin-pwa`.

## Local Development

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Optional Gemini AI

AI features are completely optional and never require embedding keys in source code. To enable **Generate Syllabus** and AI-powered **Daily Review**, open **Settings → Gemini AI (Optional)** inside the app and enter your own key from Google AI Studio.

> Privacy note: IndexedDB is unencrypted local browser storage. Direct Gemini requests send only the relevant prompt data from your browser to Google.

## Deploy to Vercel

This repo includes `vercel.json` configured with a SPA fallback rewrite to `/index.html`. Import the repository in Vercel and deploy with the default Vite build (`npm run build`, output directory `dist`).

## Optional Android Build (Capacitor)

Ascend includes an optional Capacitor configuration (`capacitor.config.ts`) for local Android notifications.

Prerequisites:
- Android Studio with Android SDK and Java 17+

Commands:
```bash
npx cap add android   # first time only
npm run android:sync  # builds web app and syncs Android project
npm run android:open  # opens project in Android Studio
```

In `android/app/src/main/AndroidManifest.xml`, add notification/alarm permissions if desired:
- `android.permission.POST_NOTIFICATIONS`
- `android.permission.SCHEDULE_EXACT_ALARM`

The app gracefully falls back to inexact alarms when exact alarm permission is unavailable.
