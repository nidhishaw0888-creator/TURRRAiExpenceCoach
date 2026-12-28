import { useEffect, useRef, useState } from "react";
import {
  Globe,
  Loader2,
  MessageSquarePlus,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "../lib/api";
import { cleanChatText } from "../lib/format";
import { playFrogVocalCue } from "../lib/frogSounds";
import { FrogMascotSvg } from "./FrogMascotSvg";

const WELCOME_MESSAGE = {
  role: "assistant",
  content:
    "Hey! I'm TURRR, your personal expense coach. Ask me anything about your spending, budget, savings, or bank charges by typing or using the microphone.",
  provider: "TURRR",
  language: "en",
};

const QUICK_PROMPTS = [
  "How much did I spend on food this month?",
  "Where am I spending too much?",
  "How can I save money?",
  "How much did my bank deduct this month?",
  "Am I on track for my savings goal?",
];

const DEFAULT_LANGUAGES = [
  { code: "auto", label: "Auto-detect" },
  { code: "en", label: "English" },
  { code: "te", label: "తెలుగు (Telugu)" },
  { code: "hi", label: "हिन्दी (Hindi)" },
  { code: "ta", label: "தமிழ் (Tamil)" },
  { code: "kn", label: "ಕನ್ನಡ (Kannada)" },
  { code: "ml", label: "മലയാളം (Malayalam)" },
  { code: "bn", label: "বাংলা (Bengali)" },
  { code: "mr", label: "मराठी (Marathi)" },
  { code: "gu", label: "ગુજરાતી (Gujarati)" },
];

const SPEECH_LOCALE_MAP = {
  en: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
  ta: "ta-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  bn: "bn-IN",
  mr: "mr-IN",
  gu: "gu-IN",
};

export function AICoach() {
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [insights, setInsights] = useState(null);

  // Multilingual & Voice state
  const [languages, setLanguages] = useState(DEFAULT_LANGUAGES);
  const [selectedLang, setSelectedLang] = useState(() => {
    try {
      return localStorage.getItem("turrr_preferred_language") || "auto";
    } catch {
      return "auto";
    }
  });
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem("turrr_voice_muted") === "true";
    } catch {
      return false;
    }
  });
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [playingIdx, setPlayingIdx] = useState(null);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState(null);
  const [activeMood, setActiveMood] = useState("happy");
  const [mouthTalkingOpen, setMouthTalkingOpen] = useState(false);

  const lipSyncTimerRef = useRef(null);

  const bottomRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const cancelRecordingRef = useRef(false);
  const audioElRef = useRef(null);
  const audioUrlRef = useRef(null);
  const audioCtxRef = useRef(null);
  const lfoOscRef = useRef(null);

  const loadConversations = async () => {
    try {
      const list = await api.listConversations();
      setConversations(list);
    } catch {
      // ignore if empty
    }
  };

  useEffect(() => {
    loadConversations();
    api
      .getMonthlyInsights()
      .then((res) => setInsights(res))
      .catch(() => {});
    api
      .getAiLanguages()
      .then((res) => {
        if (Array.isArray(res?.languages) && res.languages.length > 0) {
          setLanguages(res.languages);
        }
      })
      .catch(() => {});

    return () => {
      stopAllPlayback();
      cleanupRecording();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, transcribing]);

  useEffect(() => {
    try {
      localStorage.setItem("turrr_preferred_language", selectedLang);
    } catch {
      // ignore
    }
  }, [selectedLang]);

  useEffect(() => {
    try {
      localStorage.setItem("turrr_voice_muted", String(muted));
    } catch {
      // ignore
    }
    if (muted) stopAllPlayback();
  }, [muted]);

  const stopAllPlayback = () => {
    if (lipSyncTimerRef.current) {
      clearInterval(lipSyncTimerRef.current);
      lipSyncTimerRef.current = null;
    }
    setMouthTalkingOpen(false);
    if (lfoOscRef.current) {
      try {
        lfoOscRef.current.stop();
      } catch {
        // ignore if already stopped
      }
      lfoOscRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = "";
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingIdx(null);
    setLoadingAudioIdx(null);
  };

  /**
   * Light Web Audio API cartoon frog character shaping for built-in Edge TTS fallback.
   * Adds warm bubbly throat resonance + subtle soft croaky wobble without sacrificing clarity.
   * Skipped when using a real custom ElevenLabs frog voice.
   */
  const attachFrogCharacterFilter = (audioEl, mood) => {
    if (typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);

      // Slightly deeper bubbly throat resonance
      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = "lowshelf";
      lowShelf.frequency.value = 220;
      lowShelf.gain.value = mood === "exceeded" ? 4.5 : 3.2;

      // Playful hollow cartoon mid formant
      const midPeak = ctx.createBiquadFilter();
      midPeak.type = "peaking";
      midPeak.frequency.value = mood === "celebrating" ? 780 : 620;
      midPeak.Q.value = 2.0;
      midPeak.gain.value = mood === "exceeded" ? 4.0 : 2.8;

      // Keep speech super crisp for intelligibility
      const clarity = ctx.createBiquadFilter();
      clarity.type = "highshelf";
      clarity.frequency.value = 2800;
      clarity.gain.value = 1.5;

      // Very subtle croaky amplitude texture (soft LFO)
      const gainNode = ctx.createGain();
      gainNode.gain.value = 0.94;
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = "triangle";
      lfo.frequency.value = mood === "exceeded" ? 30 : mood === "warning" ? 24 : 20;
      lfoGain.gain.value = mood === "exceeded" ? 0.08 : 0.045;
      lfo.connect(lfoGain);
      lfoGain.connect(gainNode.gain);
      lfo.start();

      source.connect(lowShelf);
      lowShelf.connect(midPeak);
      midPeak.connect(clarity);
      clarity.connect(gainNode);
      gainNode.connect(ctx.destination);

      audioCtxRef.current = ctx;
      lfoOscRef.current = lfo;
    } catch {
      // If Web Audio isn't permitted, plain audio still plays cleanly
    }
  };

  const playBrowserFallback = (text, langCode, idx, mood = "happy") => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setVoiceError("Audio playback is not available in this browser.");
      setPlayingIdx(null);
      setLoadingAudioIdx(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanChatText(text));
      utterance.lang = SPEECH_LOCALE_MAP[langCode] || "en-IN";
      utterance.pitch = mood === "exceeded" ? 0.68 : mood === "celebrating" ? 0.9 : 0.78;
      utterance.rate = mood === "exceeded" ? 1.08 : mood === "advice" ? 0.96 : 1.02;
      utterance.onend = () => setPlayingIdx(null);
      utterance.onerror = () => {
        setPlayingIdx(null);
        setVoiceError("Voice reply could not be played. You can still read the message above.");
      };
      setLoadingAudioIdx(null);
      setPlayingIdx(idx);
      window.speechSynthesis.speak(utterance);
    } catch {
      setLoadingAudioIdx(null);
      setPlayingIdx(null);
    }
  };

  const playAssistantMessage = async (text, langCode, idx, mood = "auto", forceReplay = false) => {
    if (playingIdx === idx && !forceReplay) {
      stopAllPlayback();
      return;
    }

    stopAllPlayback();
    setVoiceError("");
    setLoadingAudioIdx(idx);

    const effectiveLang =
      langCode && langCode !== "auto"
        ? langCode
        : selectedLang !== "auto"
        ? selectedLang
        : "auto";

    try {
      const { blob: audioBlob, provider: ttsProvider, mood: resolvedMood } =
        await api.speakText(cleanChatText(text), effectiveLang, mood || "auto");
      const url = URL.createObjectURL(audioBlob);
      const audio = new Audio(url);
      audioUrlRef.current = url;
      audioElRef.current = audio;

      // Apply light playful frog DSP + gentle natural frog cue only for built-in Edge TTS
      if (!String(ttsProvider).startsWith("elevenlabs")) {
        attachFrogCharacterFilter(audio, resolvedMood);
        playFrogVocalCue(resolvedMood);
      }
      setActiveMood(resolvedMood || "happy");

      // Synchronize frog mouth open/close naturally while speaking
      if (lipSyncTimerRef.current) clearInterval(lipSyncTimerRef.current);
      lipSyncTimerRef.current = setInterval(() => {
        setMouthTalkingOpen((v) => !v);
      }, 190);

      audio.onended = () => {
        stopAllPlayback();
      };
      audio.onerror = () => {
        stopAllPlayback();
        playBrowserFallback(text, effectiveLang, idx, resolvedMood);
      };

      setLoadingAudioIdx(null);
      setPlayingIdx(idx);
      await audio.play();
    } catch {
      playBrowserFallback(text, effectiveLang, idx, mood || "happy");
    }
  };

  const cleanupRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const startVoiceRecording = async () => {
    if (loading || transcribing) return;
    stopAllPlayback();
    setVoiceError("");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError(
        "Voice recording is not supported in this browser. Try Chrome/Edge or type your message."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ];
      const supportedMime = mimeCandidates.find((m) =>
        MediaRecorder.isTypeSupported ? MediaRecorder.isTypeSupported(m) : false
      );
      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          audioChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        const wasCancelled = cancelRecordingRef.current;
        cancelRecordingRef.current = false;
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mime });
        audioChunksRef.current = [];
        cleanupRecording();
        if (wasCancelled) {
          return;
        }
        if (blob.size < 250) {
          setVoiceError("Recording was too short. Please hold/speak a bit longer.");
          return;
        }
        setTranscribing(true);
        try {
          const result = await api.transcribeAudio(blob, selectedLang);
          if (result?.text) {
            await sendMessage(result.text, result.detected_language);
          }
        } catch (err) {
          setVoiceError(
            err.message || "Could not understand the recording. Please try again."
          );
        } finally {
          setTranscribing(false);
        }
      };

      cancelRecordingRef.current = false;
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      cleanupRecording();
      if (err?.name === "NotAllowedError") {
        setVoiceError(
          "Microphone permission was denied. Please allow mic access in your browser settings to speak with TURRR."
        );
      } else {
        setVoiceError("Unable to access your microphone. You can still chat by typing.");
      }
    }
  };

  const stopVoiceRecording = () => {
    cancelRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecording();
    }
  };

  const cancelVoiceRecording = () => {
    cancelRecordingRef.current = true;
    audioChunksRef.current = [];
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cancelRecordingRef.current = false;
      cleanupRecording();
    }
    setVoiceError("");
  };

  const startNewChat = () => {
    stopAllPlayback();
    setActiveConvId(null);
    setMessages([WELCOME_MESSAGE]);
    setError("");
    setVoiceError("");
  };

  const openConversation = async (convId) => {
    stopAllPlayback();
    try {
      const detail = await api.getConversation(convId);
      setActiveConvId(detail.conversation_id);
      if (detail.preferred_language) {
        setSelectedLang(detail.preferred_language);
      }
      setMessages(
        detail.messages && detail.messages.length > 0
          ? detail.messages
          : [WELCOME_MESSAGE]
      );
      setError("");
      setVoiceError("");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleClearChat = async () => {
    stopAllPlayback();
    if (!activeConvId) {
      startNewChat();
      return;
    }
    try {
      await api.deleteConversation(activeConvId);
      startNewChat();
      await loadConversations();
    } catch (err) {
      setError(err.message);
    }
  };

  const sendMessage = async (textToSend, overrideLang) => {
    const query = (textToSend ?? input).trim();
    if (!query || loading) return;

    stopAllPlayback();
    setInput("");
    setError("");
    setVoiceError("");

    const langToSend =
      selectedLang !== "auto" ? selectedLang : overrideLang || "auto";

    setMessages((prev) => [
      ...prev,
      {
        role: "user",
        content: query,
        timestamp: new Date().toISOString(),
        language: langToSend,
      },
    ]);
    setLoading(true);

    try {
      const res = await api.aiChat({
        message: query,
        conversation_id: activeConvId,
        language: selectedLang !== "auto" ? selectedLang : "auto",
      });
      setActiveConvId(res.conversation_id);
      const updatedMsgs = res.messages || [];
      setMessages(updatedMsgs);
      await loadConversations();

      // Sync avatar expression immediately to backend-detected mood
      if (res.voice_mood) setActiveMood(res.voice_mood);

      // Auto-play the new assistant reply if voice responses aren't muted
      if (!muted && res.reply) {
        const lastIdx = updatedMsgs.length - 1;
        playAssistantMessage(
          res.reply,
          res.detected_language || langToSend,
          lastIdx,
          res.voice_mood || "auto"
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-4">
      {/* Left sidebar: History + Insights */}
      <aside className="space-y-4 lg:col-span-1">
        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-card">
          <button
            type="button"
            onClick={startNewChat}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-frog-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-frog-700"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat with TURRR
          </button>

          <p className="mt-4 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Saved Chats
          </p>
          {conversations.length === 0 ? (
            <p className="text-xs text-slate-400">No previous chats yet.</p>
          ) : (
            <ul className="max-h-56 space-y-1.5 overflow-y-auto">
              {conversations.map((c) => (
                <li key={c.conversation_id}>
                  <button
                    type="button"
                    onClick={() => openConversation(c.conversation_id)}
                    className={`w-full truncate rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                      activeConvId === c.conversation_id
                        ? "bg-frog-50 text-frog-800 ring-1 ring-frog-200"
                        : "text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    {c.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-card">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900">
            <Sparkles className="h-4 w-4 text-frog-600" />
            Live Financial Snapshot
          </h3>
          {!insights ? (
            <p className="mt-2 text-xs text-slate-400">Loading snapshot...</p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {insights.highlights.map((h, i) => (
                <li
                  key={i}
                  className="rounded-xl bg-emerald-50/60 px-3 py-2 text-xs font-medium text-slate-700"
                >
                  {h}
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Main TURRR Chat Window */}
      <section className="flex h-[640px] flex-col rounded-3xl border border-emerald-200/80 bg-white shadow-card lg:col-span-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div
              data-testid="turrr-chat-avatar"
              data-voice-mood={loading ? "thinking" : activeMood}
              className={`transition-transform duration-300 ${
                playingIdx !== null && activeMood === "celebrating"
                  ? "animate-bounce"
                  : loading
                  ? "rotate-6"
                  : ""
              }`}
            >
              <FrogMascotSvg
                stage={
                  activeMood === "exceeded"
                    ? "exceeded"
                    : activeMood === "warning"
                    ? "worried"
                    : activeMood === "unusual" || activeMood === "bank_charges"
                    ? "concerned"
                    : "happy"
                }
                angryRed={activeMood === "exceeded"}
                mouthOpen={playingIdx !== null && mouthTalkingOpen}
                showSmoke={activeMood === "exceeded"}
                reducedMotion={false}
                size={48}
              />
            </div>
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900">
                TURRR
              </h2>
              <p className="text-xs text-slate-500">
                {playingIdx !== null
                  ? `Speaking (${activeMood})...`
                  : loading
                  ? "Thinking..."
                  : "Talking cartoon frog coach • multilingual voice & text"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language switcher */}
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-frog-600" />
              <select
                aria-label="Conversation language"
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-800 outline-none"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </label>

            {/* Mute/Unmute voice responses */}
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? "Unmute TURRR voice replies" : "Mute TURRR voice replies"}
              aria-label={muted ? "Unmute voice replies" : "Mute voice replies"}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                muted
                  ? "border-slate-200 bg-slate-100 text-slate-600"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
              }`}
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{muted ? "Muted" : "Voice On"}</span>
            </button>

            <button
              type="button"
              onClick={handleClearChat}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear Chat</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {messages.map((m, idx) => {
            const isAssistant = m.role === "assistant";
            const displayText = isAssistant ? cleanChatText(m.content) : m.content;
            const isPlaying = playingIdx === idx;
            const isLoadingAudio = loadingAudioIdx === idx;

            return (
              <div
                key={idx}
                className={`flex items-start gap-2.5 ${
                  m.role === "user" ? "flex-row-reverse" : ""
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-sm ${
                    m.role === "user"
                      ? "bg-slate-800 text-white"
                      : "bg-frog-100 text-frog-700"
                  }`}
                >
                  {m.role === "user" ? <User className="h-4 w-4" /> : "🐸"}
                </span>
                <div
                  className={`max-w-[84%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-frog-600 text-white"
                      : "border border-slate-200 bg-slate-50 text-slate-800"
                  }`}
                >
                  <p className="whitespace-pre-line">{displayText}</p>
                  {isAssistant && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            playAssistantMessage(displayText, m.language, idx, m.voice_mood || "auto")
                          }
                          aria-label={isPlaying ? "Pause voice reply" : "Play voice reply"}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-frog-700 ring-1 ring-slate-200 transition hover:bg-frog-50"
                        >
                          {isLoadingAudio ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isPlaying ? (
                            <Pause className="h-3 w-3" />
                          ) : (
                            <Play className="h-3 w-3" />
                          )}
                          {isLoadingAudio
                            ? "Loading..."
                            : isPlaying
                            ? "Pause"
                            : "Listen"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            playAssistantMessage(
                              displayText,
                              m.language,
                              idx,
                              m.voice_mood || "auto",
                              true
                            )
                          }
                          aria-label="Replay voice reply"
                          title="Replay TURRR's voice"
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200 transition hover:bg-slate-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                        {isPlaying && (
                          <button
                            type="button"
                            onClick={stopAllPlayback}
                            aria-label="Stop voice reply"
                            title="Stop playback"
                            className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 ring-1 ring-red-200 transition hover:bg-red-100"
                          >
                            <Square className="h-2.5 w-2.5 fill-current" />
                            Stop
                          </button>
                        )}
                      </div>

                      {m.provider && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                          {m.provider}
                          {m.voice_mood ? ` • ${m.voice_mood}` : ""}
                          {m.language && m.language !== "en"
                            ? ` • ${m.language.toUpperCase()}`
                            : ""}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {transcribing && (
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              Listening and converting your voice to text...
            </div>
          )}

          {loading && (
            <div className="flex items-center gap-2 text-xs font-semibold text-frog-700">
              <span className="inline-flex h-2 w-2 animate-bounce rounded-full bg-frog-500" />
              <span className="inline-flex h-2 w-2 animate-bounce rounded-full bg-frog-500 [animation-delay:0.15s]" />
              <span className="inline-flex h-2 w-2 animate-bounce rounded-full bg-frog-500 [animation-delay:0.3s]" />
              TURRR is checking your finances...
            </div>
          )}

          {voiceError && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
              {voiceError}
            </div>
          )}

          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Suggested prompts */}
        <div className="border-t border-slate-100 px-5 py-2">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendMessage(q)}
                className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Input bar with Microphone voice button */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-center gap-2 border-t border-slate-100 px-4 py-3.5 sm:px-5"
        >
          <button
            type="button"
            onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
            disabled={loading || transcribing}
            title={
              isRecording
                ? "Stop recording and send"
                : "Speak to TURRR (English, Telugu, Hindi & more)"
            }
            aria-label={isRecording ? "Stop voice recording" : "Start voice recording"}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-bold transition disabled:opacity-50 ${
              isRecording
                ? "animate-pulse bg-red-600 text-white shadow-md shadow-red-600/30 hover:bg-red-700"
                : "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            }`}
          >
            {isRecording ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>{recordingSeconds}s</span>
              </>
            ) : (
              <Mic className="h-4 w-4" />
            )}
          </button>

          {isRecording && (
            <button
              type="button"
              onClick={cancelVoiceRecording}
              aria-label="Cancel voice recording"
              title="Cancel recording"
              className="inline-flex shrink-0 items-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              Cancel
            </button>
          )}

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isRecording
                ? "Listening... click stop when you finish speaking"
                : "Ask in English, Telugu, Hindi, or any language..."
            }
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-100 sm:px-4"
          />

          <button
            type="submit"
            disabled={loading || transcribing || isRecording || !input.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-frog-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-frog-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </div>
  );
}
