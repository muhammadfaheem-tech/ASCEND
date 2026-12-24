import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Loader2, Mic, MicOff, Send, X } from 'lucide-react';
import aiAssistantAvatar from '@/assets/images/ai_assistant_avatar_1798116832026.jpg';
import { runAscendAgent } from '@/lib/agent';
import { checkServerGeminiAvailable } from '@/lib/gemini';
import { playSound } from '@/lib/sound';

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface ChatMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'local';
  actions?: string[];
}

interface AscendAgentProps {
  onOpenModal: (modal: 'plan' | 'review') => void;
}

const STARTER_PROMPTS = [
  "What's left today?",
  'Add task study math 4pm',
  'Mark Drink Water done',
  'Open tomorrow plan',
  'Show analytics',
];

let msgCounter = 0;

export const AscendAgent: React.FC<AscendAgentProps> = ({ onOpenModal }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [serverAiReady, setServerAiReady] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const voiceSupported = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const sendMessageRef = useRef<(raw: string) => Promise<void>>(async () => {});

  useEffect(() => {
    void checkServerGeminiAvailable().then(setServerAiReady);
  }, []);

  // Global keyboard shortcut: Ctrl+K / Cmd+K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 40);
    } else if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
      setListening(false);
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.abort();
        recognitionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, busy]);

  const sendMessage = async (raw: string) => {
    const text = raw.trim();
    if (!text || busy) return;

    setMessages((prev) => [...prev, { id: ++msgCounter, role: 'user', text }]);
    setInput('');
    setBusy(true);
    playSound('click');

    try {
      const result = await runAscendAgent(text, {
        navigate: (route) => navigate(route),
        openModal: (modal) => onOpenModal(modal),
        activeRoute: location.pathname,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: ++msgCounter,
          role: 'assistant',
          text: result.reply,
          source: result.source,
          actions: result.executedLabels,
        },
      ]);

      if (result.executedLabels.length > 0) {
        playSound('success');
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: ++msgCounter,
          role: 'assistant',
          text: 'Something went wrong while running that command. Try phrasing it simply, like "add task read 20 min".',
          source: 'local',
        },
      ]);
    } finally {
      setBusy(false);
    }
  };

  sendMessageRef.current = sendMessage;

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    setListening(false);
  };

  const toggleVoice = async () => {
    setVoiceError(null);
    if (listening) {
      stopListening();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    // Explicitly request mic permission first so browsers reliably show the prompt
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setVoiceError('Microphone access was blocked. Allow microphone permission in your browser settings.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setVoiceError('No microphone detected on this device.');
        } else {
          setVoiceError('Could not access the microphone. Try opening the published app directly.');
        }
        return;
      }
    }

    try {
      const recognition = new Ctor();
      recognition.lang = navigator.language || 'en-US';
      recognition.continuous = false;
      recognition.interimResults = true;

      let latestTranscript = '';
      let sentFinal = false;

      recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript || '';
          if (result.isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }
        const combined = (finalText || interim).trim();
        if (combined) {
          latestTranscript = combined;
          setInput(combined);
        }
        if (finalText.trim() && !sentFinal) {
          sentFinal = true;
          setListening(false);
          recognitionRef.current = null;
          void sendMessageRef.current(finalText.trim());
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceError('Microphone permission denied. Enable mic access in your browser.');
        } else if (event.error === 'no-speech') {
          setVoiceError('No speech detected. Tap the mic and try again.');
        } else if (event.error !== 'aborted') {
          setVoiceError('Could not capture voice right now.');
        }
        setListening(false);
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (!sentFinal && latestTranscript.trim()) {
          sentFinal = true;
          void sendMessageRef.current(latestTranscript.trim());
        }
      };

      recognitionRef.current = recognition;
      setListening(true);
      setInput('');
      playSound('click');
      recognition.start();
    } catch {
      setVoiceError('Could not start voice recognition.');
      setListening(false);
      recognitionRef.current = null;
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (listening) stopListening();
    void sendMessage(input);
  };

  return (
    <>
      {/* Floating launcher */}
      {!open && (
        <button
          type="button"
          onClick={() => {
            playSound('click');
            setOpen(true);
          }}
          aria-label="Open AI Assistant (Ctrl+K)"
          title="AI Assistant (Ctrl+K)"
          className="fixed bottom-20 md:bottom-6 right-4 md:right-6 z-40 flex h-12 items-center gap-2.5 rounded-full bg-[#6366f1] pl-1.5 pr-4 text-sm font-semibold text-white border border-[#8ea2ff]/40 ascend-glow-btn hover:bg-[#585cf0] transition-all hover:scale-[1.03] active:scale-95 cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full overflow-hidden bg-[#0b1020] ring-2 ring-[#8ea2ff]/60">
            <img
              src={aiAssistantAvatar}
              alt="AI Assistant"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover scale-[1.08]"
            />
          </span>
          <span>AI Assistant</span>
        </button>
      )}

      {/* Assistant Panel */}
      {open && (
        <div
          className="fixed bottom-20 md:bottom-6 right-3 md:right-6 z-50 w-[calc(100vw-1.5rem)] max-w-[390px] max-h-[70dvh] flex flex-col rounded-2xl border border-[#2d3955] bg-[#161d31]/95 backdrop-blur-xl shadow-2xl shadow-black/60 animate-scale-in overflow-hidden"
          role="dialog"
          aria-label="AI Assistant"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#26314c] bg-[#1b233a]/90 px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full overflow-hidden bg-[#0b1020] ring-2 ring-[#6366f1]/60">
                <img
                  src={aiAssistantAvatar}
                  alt="AI Assistant"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover scale-[1.08]"
                />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-white leading-tight">AI Assistant</h2>
                <p className="text-[11px] font-medium text-[#8ea2ff]">
                  {serverAiReady ? 'Gemini + Instant Local' : 'Free Instant Local Mode'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close AI Assistant"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#2a3652] hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 min-h-[210px]">
            {messages.length === 0 ? (
              <div className="space-y-3.5">
                <p className="text-xs leading-relaxed text-[#94a3b8]">
                  Ask me to create tasks, complete habits, check your progress, open Plan Tomorrow, or jump to any screen.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="rounded-xl border border-[#2a3552] bg-[#0e1424] px-3 py-1.5 text-xs text-[#cbd5e1] hover:border-[#6366f1]/60 hover:text-white transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col gap-1.5 ${
                    m.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#6366f1] text-white'
                        : 'border border-[#26314c] bg-[#0e1424] text-[#e2e8f0]'
                    }`}
                  >
                    {m.text}
                  </div>
                  {m.actions && m.actions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 px-1">
                      {m.actions.map((label, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400"
                        >
                          <Check className="h-3 w-3" />
                          {label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {busy && (
              <div className="flex items-center gap-2 text-xs text-[#94a3b8]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#8ea2ff]" />
                <span>Working on it...</span>
              </div>
            )}
          </div>

          {/* Voice status */}
          {(listening || voiceError) && (
            <div
              className={`flex items-center justify-between gap-2 border-t px-3.5 py-2 text-[11px] font-medium ${
                listening
                  ? 'border-[#6366f1]/40 bg-[#6366f1]/15 text-[#c7d2fe]'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
              }`}
              role="status"
              aria-live="polite"
            >
              <span className="flex items-center gap-2 min-w-0">
                {listening && (
                  <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse shrink-0" />
                )}
                <span className="truncate">
                  {listening ? 'Listening... speak your command' : voiceError}
                </span>
              </span>
              {voiceError && (
                <button
                  type="button"
                  onClick={() => setVoiceError(null)}
                  className="text-rose-200 hover:text-white cursor-pointer shrink-0"
                  aria-label="Dismiss voice message"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#26314c] bg-[#121829] p-2.5"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? 'Speak now...' : 'Tell AI Assistant what to do...'}
              aria-label="Command for AI Assistant"
              className={`flex-1 min-w-0 rounded-xl bg-[#0b1020] border px-3 py-2 text-sm text-white placeholder:text-[#64748b] focus:border-[#8ea2ff] focus:outline-none min-h-[40px] transition-colors ${
                listening ? 'border-[#6366f1]' : 'border-[#26314c]'
              }`}
            />
            {voiceSupported && (
              <button
                type="button"
                onClick={toggleVoice}
                disabled={busy}
                aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                title={listening ? 'Stop listening' : 'Speak command'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all cursor-pointer disabled:opacity-40 ${
                  listening
                    ? 'border-rose-400/70 bg-rose-500/20 text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.35)] animate-pulse'
                    : 'border-[#2d3955] bg-[#1a2236] text-[#cbd5e1] hover:border-[#6366f1]/70 hover:text-white'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            <button
              type="submit"
              disabled={!input.trim() || busy}
              aria-label="Send command"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6366f1] text-white hover:bg-[#585cf0] disabled:opacity-40 cursor-pointer transition-colors"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
