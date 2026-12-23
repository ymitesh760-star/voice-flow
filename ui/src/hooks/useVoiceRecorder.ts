import { useCallback, useEffect, useRef, useState } from "react";

const BAR_COUNT = 22;

export interface RecordingResult {
  blob: Blob;
  durationMs: number;
  liveTranscript: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  start: () => void;
  stop: () => void;
}

export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [audioLevels, setAudioLevels] = useState<number[]>(
    () => new Array(BAR_COUNT).fill(0.08)
  );
  const [liveTranscript, setLiveTranscript] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const startTimeRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const transcriptRef = useRef<string>("");

  const cleanupMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevels(new Array(BAR_COUNT).fill(0.08));
  }, []);

  useEffect(() => {
    return () => {
      cleanupMedia();
    };
  }, [cleanupMedia]);

  const startRecording = useCallback(async () => {
    setMicError(null);
    setLiveTranscript("");
    transcriptRef.current = "";
    chunksRef.current = [];
    setElapsedMs(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      // Real-time Web Audio API FFT analyzer
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const bars: number[] = [];
        const usableBins = Math.min(dataArray.length, 44);
        const step = Math.max(1, Math.floor(usableBins / BAR_COUNT));
        for (let i = 0; i < BAR_COUNT; i++) {
          let sum = 0;
          for (let j = 0; j < step; j++) {
            const idx = Math.min(usableBins - 1, i * step + j);
            sum += dataArray[idx];
          }
          const avg = sum / step / 255;
          // Shape the spectrum subtly so middle bars feel alive like Dynamic Island
          const centerBias = 1 - Math.abs(i - (BAR_COUNT - 1) / 2) / (BAR_COUNT * 0.75);
          const shaped = Math.max(0.09, Math.min(1, avg * 1.45 * (0.65 + centerBias * 0.55)));
          bars.push(shaped);
        }
        setAudioLevels(bars);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      // MediaRecorder setup
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };
      recorder.start(100);
      mediaRecorderRef.current = recorder;

      // Optional browser SpeechRecognition for instant live captions alongside audio capture
      const SR =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition;
      if (SR) {
        try {
          const rec: SpeechRecognitionLike = new SR();
          rec.continuous = true;
          rec.interimResults = true;
          rec.lang = "en-US";
          rec.onresult = (event: any) => {
            let finalText = "";
            let interimText = "";
            for (let i = 0; i < event.results.length; i++) {
              const res = event.results[i];
              if (res.isFinal) {
                finalText += res[0].transcript + " ";
              } else {
                interimText += res[0].transcript;
              }
            }
            const combined = (finalText + interimText).trim();
            transcriptRef.current = combined;
            setLiveTranscript(combined);
          };
          rec.onerror = () => {
            // Silently ignore if SpeechRecognition is unavailable in Electron
          };
          rec.start();
          recognitionRef.current = rec;
        } catch {
          // ignore
        }
      }

      startTimeRef.current = Date.now();
      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startTimeRef.current);
      }, 100);

      setIsRecording(true);
      return true;
    } catch (err: any) {
      cleanupMedia();
      const message =
        err?.name === "NotAllowedError"
          ? "Microphone access denied. Enable mic permission in macOS System Settings."
          : err?.message || "Unable to access microphone.";
      setMicError(message);
      setIsRecording(false);
      return false;
    }
  }, [cleanupMedia]);

  const stopRecording = useCallback((): Promise<RecordingResult | null> => {
    return new Promise((resolve) => {
      const recorder = mediaRecorderRef.current;
      const durationMs = startTimeRef.current
        ? Date.now() - startTimeRef.current
        : 0;
      const capturedTranscript = transcriptRef.current;

      if (!recorder || recorder.state === "inactive") {
        cleanupMedia();
        setIsRecording(false);
        resolve(null);
        return;
      }

      recorder.onstop = async () => {
        const mime = (recorder.mimeType || "audio/webm").split(";")[0] || "audio/webm";
        const rawBlob = new Blob(chunksRef.current, { type: mime });
        chunksRef.current = [];
        cleanupMedia();
        setIsRecording(false);
        try {
          if (rawBlob.size === 0) {
            resolve({ blob: rawBlob, durationMs, liveTranscript: capturedTranscript });
            return;
          }
          // Materialize chunks into a flat ArrayBuffer-backed Blob to prevent
          // Electron chunked_data_pipe_upload_data_stream Error: -2
          const buffer = await rawBlob.arrayBuffer();
          const stableBlob = new Blob([buffer], { type: mime });
          console.log("[voice-flow] recorded bytes:", stableBlob.size, "type:", mime, "ms:", durationMs);
          resolve({ blob: stableBlob, durationMs, liveTranscript: capturedTranscript });
        } catch (err) {
          console.error("[voice-flow] failed to finalize audio buffer:", err);
          resolve({ blob: rawBlob, durationMs, liveTranscript: capturedTranscript });
        }
      };

      try {
        if (recorder.state === "recording") {
          try {
            recorder.requestData();
          } catch {
            // ignore if unsupported
          }
        }
        recorder.stop();
      } catch {
        cleanupMedia();
        setIsRecording(false);
        resolve(null);
      }
    });
  }, [cleanupMedia]);

  const cancelRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try {
        recorder.ondataavailable = null;
        recorder.onstop = null;
        recorder.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    transcriptRef.current = "";
    setLiveTranscript("");
    setElapsedMs(0);
    cleanupMedia();
    setIsRecording(false);
  }, [cleanupMedia]);

  return {
    isRecording,
    audioLevels,
    liveTranscript,
    elapsedMs,
    micError,
    setMicError,
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
