import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const MODEL = 'gemini-helium';

function getServerApiKey(req?: Request): string {
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') {
    return envKey;
  }
  const headerKey = req?.headers['x-user-gemini-key'];
  if (typeof headerKey === 'string' && headerKey.trim().length > 10) {
    return headerKey.trim();
  }
  return '';
}

function createGeminiClient(apiKey: string) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function clipStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeArray<T>(val: unknown, max: number): T[] {
  if (!Array.isArray(val)) return [];
  return val.slice(0, max) as T[];
}

const app = express();
app.use(express.json({ limit: '256kb' }));

// Health / capability check (never returns key contents)
app.get('/api/health', (_req: Request, res: Response) => {
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  const configured = Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY');
  res.json({ ok: true, serverKeyConfigured: configured });
});

// Server-side Agent intent & response endpoint
app.post('/api/agent', async (req: Request, res: Response) => {
  const apiKey = getServerApiKey(req);
  if (!apiKey) {
    res.json({ fallback: true, reason: 'No server Gemini key configured.' });
    return;
  }

  const message = clipStr(req.body?.message, 600);
  if (!message) {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const ctx = req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};
  const todayItems = sanitizeArray<{
    id?: string;
    title?: string;
    status?: string;
    type?: string;
    category?: string;
    scheduled_time?: string;
    is_core?: boolean;
  }>(ctx.todayItems, 40).map((i) => ({
    id: clipStr(i.id, 64),
    title: clipStr(i.title, 100),
    status: clipStr(i.status, 20),
    type: clipStr(i.type, 20),
    category: clipStr(i.category, 40),
    scheduled_time: clipStr(i.scheduled_time, 10),
    is_core: Boolean(i.is_core),
  }));

  const habits = sanitizeArray<{ title?: string; current_streak?: number; status?: string }>(
    ctx.habits,
    30
  ).map((h) => ({
    title: clipStr(h.title, 80),
    current_streak: Number(h.current_streak) || 0,
    status: clipStr(h.status, 20),
  }));

  const tracks = sanitizeArray<{ title?: string; status?: string; done?: number; total?: number }>(
    ctx.tracks,
    20
  ).map((t) => ({
    title: clipStr(t.title, 80),
    status: clipStr(t.status, 20),
    done: Number(t.done) || 0,
    total: Number(t.total) || 0,
  }));

  const activeRoute = clipStr(ctx.activeRoute, 40);

  const systemInstruction = `You are Ascend Agent, a friendly, concise in-app personal growth assistant for Ascend.
Your job is to convert the user's request into safe, structured JSON actions that the app executes immediately, plus a short encouraging reply (1-2 sentences).

Allowed action types:
- {"type":"create_task","title":"string","category":"Study|Workout|Personal Branding|General|Custom","date":"today|tomorrow","time":"HH:mm or empty"}
- {"type":"toggle_item","query":"title snippet to match","done":true}
- {"type":"delete_item","query":"title snippet to match"}
- {"type":"create_habit","title":"string","time":"HH:mm or empty"}
- {"type":"create_track","title":"string","description":"optional short goal"}
- {"type":"send_next_lesson","trackQuery":"optional track title snippet"}
- {"type":"navigate","route":"/today|/habits|/tracks|/analytics|/settings"}
- {"type":"open_modal","modal":"plan|review"}
- {"type":"none"}

Rules:
- Never invent items that aren't in the provided context when reporting status.
- If the user asks to mark a habit or task complete/done/finished, emit toggle_item with done: true (or done: false for undo/unmark).
- Core habits (is_core: true) cannot be deleted; explain gently if asked.
- Keep "reply" concise, warm, and natural.
- Always return valid JSON matching the schema.`;

  const prompt = JSON.stringify({
    userMessage: message,
    activeRoute,
    todayItems,
    habits,
    tracks,
  });

  try {
    const ai = createGeminiClient(apiKey);
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction: systemInstruction,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: { type: 'string' },
            actions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: [
                      'create_task',
                      'toggle_item',
                      'delete_item',
                      'create_habit',
                      'create_track',
                      'send_next_lesson',
                      'navigate',
                      'open_modal',
                      'none',
                    ],
                  },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  category: { type: 'string' },
                  date: { type: 'string' },
                  time: { type: 'string' },
                  query: { type: 'string' },
                  trackQuery: { type: 'string' },
                  done: { type: 'boolean' },
                  route: { type: 'string' },
                  modal: { type: 'string' },
                },
                required: ['type'],
              },
            },
          },
          required: ['reply', 'actions'],
        },
      },
    });

    const raw = (interaction.output_text || '').trim();
    if (!raw) {
      res.json({ fallback: true, reason: 'Empty model output.' });
      return;
    }

    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = JSON.parse(cleaned);
    res.json({ fallback: false, source: 'gemini', data: parsed });
  } catch (err) {
    const messageText = err instanceof Error ? err.message : 'Gemini call failed';
    res.json({ fallback: true, reason: messageText.slice(0, 120) });
  }
});

// Server-side Daily Review proxy
app.post('/api/review', async (req: Request, res: Response) => {
  const apiKey = getServerApiKey(req);
  if (!apiKey) {
    res.json({ fallback: true, reason: 'No Gemini API key configured.' });
    return;
  }

  const completed = sanitizeArray<{ type?: string; title?: string; category?: string }>(
    req.body?.completed,
    30
  );
  const pending = sanitizeArray<{ type?: string; title?: string; category?: string }>(
    req.body?.pending,
    30
  );
  const total = completed.length + pending.length;

  const completedList = completed.map(
    (i) => `- [${clipStr(i.type, 20)}] ${clipStr(i.title, 100)} (${clipStr(i.category, 40)})`
  );
  const pendingList = pending.map(
    (i) => `- [${clipStr(i.type, 20)}] ${clipStr(i.title, 100)} (${clipStr(i.category, 40)})`
  );

  const prompt = [
    'Write a warm, grounded bedtime reflection summary for a student / self-learner based ONLY on these records from today:',
    `Completed count: ${completed.length} of ${total}`,
    `Pending count: ${pending.length}`,
    completedList.length ? `Completed items:\n${completedList.join('\n')}` : 'Completed items: none',
    pendingList.length ? `Still pending items:\n${pendingList.join('\n')}` : 'Still pending items: none',
    '',
    'Rules:',
    '- Under 4 short paragraphs (no markdown headings, no bullet lists).',
    '- Mention specific completed or pending titles accurately; never invent activities.',
    '- Encouraging and calm tone, never guilt-inducing.',
    '- End with one concrete, practical next step for tomorrow.',
  ].join('\n');

  try {
    const ai = createGeminiClient(apiKey);
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are Ascend, a calm, privacy-respecting bedtime reflection companion. Keep responses concise, grounded strictly in provided data, and warm.',
      store: false,
    });
    const text = (interaction.output_text || '').trim();
    if (!text) {
      res.json({ fallback: true, reason: 'Empty Gemini response.' });
      return;
    }
    res.json({ fallback: false, source: 'gemini', summary: text });
  } catch {
    res.json({ fallback: true, reason: 'Could not reach Gemini right now.' });
  }
});

// Server-side Syllabus generator proxy
app.post('/api/syllabus', async (req: Request, res: Response) => {
  const apiKey = getServerApiKey(req);
  if (!apiKey) {
    res.status(400).json({
      error: 'Add GEMINI_API_KEY in server Secrets or enter your key in Settings to generate a syllabus.',
    });
    return;
  }

  const title = clipStr(req.body?.title, 120);
  const description = clipStr(req.body?.description, 400);
  if (!title) {
    res.status(400).json({ error: 'Track title is required.' });
    return;
  }

  const prompt = [
    `Create a practical, sequential learning syllabus for the track: "${title}".`,
    description ? `Goal / context: ${description}` : '',
    'Return between 8 and 15 concise, actionable lesson titles in logical progression.',
    'Each title should start with a concrete action verb when natural and be under 70 characters.',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const ai = createGeminiClient(apiKey);
    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are a structured curriculum designer for self-learners. Always return valid JSON matching the requested schema.',
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            lessons: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['lessons'],
        },
      },
    });
    const raw = (interaction.output_text || '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const parsed = JSON.parse(cleaned) as { lessons?: unknown };
    if (!Array.isArray(parsed.lessons)) {
      res.status(502).json({ error: 'Syllabus response was missing the lessons array.' });
      return;
    }
    const lessons = parsed.lessons
      .map((l) => (typeof l === 'string' ? l.trim() : ''))
      .filter(Boolean)
      .slice(0, 15);
    res.json({ lessons });
  } catch {
    res.status(502).json({ error: 'Gemini failed to generate the syllabus. Please try again.' });
  }
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(import.meta.dirname, 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ascend server running on http://localhost:${PORT}`);
  });
}

void start();
