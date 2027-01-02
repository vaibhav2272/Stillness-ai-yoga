import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";

export type LiveSessionState =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export interface UnityToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface UnityLiveCallbacks {
  onStateChange: (state: LiveSessionState) => void;
  onAudioLevel: (level: number) => void;
  onUserTranscript: (text: string) => void;
  onUnityTranscript: (text: string) => void;
  onToolCall: (call: UnityToolCall) => Promise<Record<string, unknown>>;
  onSetupComplete?: () => void;
  onError: (reason: string) => void;
}

const INPUT_TARGET_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
// Tuned so room noise / soft speaker bleed doesn't cut Unity off mid-sentence.
const BARGE_IN_RMS_THRESHOLD = 0.62;
const BARGE_IN_CONSECUTIVE_FRAMES = 3;

function downsampleFloat32(
  input: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outLength);
  for (let i = 0; i < outLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j] ?? 0;
      count += 1;
    }
    output[i] = count > 0 ? sum / count : 0;
  }
  return output;
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, float32[i] ?? 0));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const sampleCount = Math.floor(byteLength / 2);
  const out = new Float32Array(sampleCount);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < sampleCount; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

function computeRms(samples: Float32Array): number {
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i] ?? 0;
    sumSq += v * v;
  }
  return Math.min(1, Math.sqrt(sumSq / Math.max(1, samples.length)) * 3.8);
}

function getAudioContextCtor(): typeof AudioContext {
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext
  );
}

type LiveSessionHandle = Awaited<ReturnType<GoogleGenAI["live"]["connect"]>>;

export class UnityGeminiLiveClient {
  private session: LiveSessionHandle | null = null;
  private micStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentGainNode: GainNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private muted = false;
  private closed = false;
  private setupComplete = false;
  private speaking = false;
  private bargeInFrames = 0;
  private userTranscriptBuffer = "";
  private unityTranscriptBuffer = "";
  private callbacks: UnityLiveCallbacks;

  constructor(callbacks: UnityLiveCallbacks) {
    this.callbacks = callbacks;
  }

  /**
   * Call synchronously inside the user's click/tap gesture BEFORE any await
   * so browsers unlock both microphone capture and HD audio playback immediately.
   */
  prepareAudioContexts(): void {
    const AudioCtx = getAudioContextCtor();
    if (!this.inputCtx || this.inputCtx.state === "closed") {
      this.inputCtx = new AudioCtx();
    }
    if (!this.outputCtx || this.outputCtx.state === "closed") {
      this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
    }
    void this.inputCtx.resume().catch(() => undefined);
    void this.outputCtx.resume().catch(() => undefined);
    this.nextPlayTime = this.outputCtx.currentTime;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
  }

  sendTextTurn(text: string): void {
    if (!this.session || !this.setupComplete || this.closed) return;
    try {
      this.session.sendClientContent({
        turns: text,
        turnComplete: true,
      });
    } catch {
      // Safe no-op if session is closing
    }
  }

  private stopPlaybackQueue() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources.clear();
    if (this.outputCtx && this.outputCtx.state !== "closed") {
      this.nextPlayTime = this.outputCtx.currentTime;
    }
    this.bargeInFrames = 0;
    if (this.speaking) {
      this.speaking = false;
      this.callbacks.onStateChange("listening");
    }
  }

  private queueAudioChunk(base64Pcm: string) {
    if (!this.outputCtx || this.outputCtx.state === "closed" || this.closed) return;
    if (this.outputCtx.state === "suspended") {
      void this.outputCtx.resume().catch(() => undefined);
    }

    const floats = base64Pcm16ToFloat32(base64Pcm);
    if (floats.length === 0) return;

    const rms = computeRms(floats);
    this.callbacks.onAudioLevel(rms);

    const buffer = this.outputCtx.createBuffer(1, floats.length, OUTPUT_SAMPLE_RATE);
    buffer.copyToChannel(floats as Float32Array<ArrayBuffer>, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextPlayTime);
    this.nextPlayTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (!this.speaking) {
      this.speaking = true;
      this.callbacks.onStateChange("speaking");
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && !this.closed) {
        this.speaking = false;
        this.bargeInFrames = 0;
        this.callbacks.onStateChange("listening");
      }
    };

    source.start(startAt);
  }

  async connect(token: string, model: string): Promise<void> {
    this.closed = false;
    this.setupComplete = false;
    this.bargeInFrames = 0;
    this.callbacks.onStateChange("connecting");

    try {
      // Reuse gesture-unlocked AudioContexts (or create now if caller skipped prepare).
      this.prepareAudioContexts();

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Microphone API is unavailable in this browser.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
        video: false,
      });

      if (this.closed) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      this.micStream = stream;

      const ai = new GoogleGenAI({
        apiKey: token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      let fatalErrorReported = false;
      const reportError = (message: string) => {
        if (this.closed || fatalErrorReported) return;
        fatalErrorReported = true;
        console.error("[unity/live-client]", message);
        this.disconnect();
        this.callbacks.onError(message);
      };

      const session = await ai.live.connect({
        model,
        config: {
          responseModalities: [Modality.AUDIO],
        },
        callbacks: {
          onopen: () => {
            console.info("[unity/live-client] WebSocket opened for model:", model);
          },
          onmessage: (message: LiveServerMessage) => {
            void this.handleServerMessage(message);
          },
          onerror: (event) => {
            const detail =
              event instanceof ErrorEvent
                ? event.message || "WebSocket error"
                : "WebSocket connection interrupted";
            reportError(`Live WebSocket error: ${detail}`);
          },
          onclose: (event) => {
            const closeEvent = event as CloseEvent | undefined;
            const code = closeEvent?.code ?? 0;
            const reason = closeEvent?.reason?.trim() || "";
            console.info(
              `[unity/live-client] WebSocket closed (code=${code}, reason="${reason}")`,
            );
            if (!this.closed) {
              if (code && code !== 1000) {
                reportError(
                  `WebSocket closed (code ${code}${reason ? `: ${reason}` : ""})`,
                );
              } else {
                this.disconnect();
              }
            }
          },
        },
      });

      if (this.closed || !this.inputCtx) {
        session.close();
        return;
      }
      this.session = session;

      // Resume again right before attaching the mic graph
      if (this.inputCtx.state === "suspended") {
        await this.inputCtx.resume().catch(() => undefined);
      }

      // Stream PCM16 mic frames into Gemini Live AFTER setupComplete arrives
      const source = this.inputCtx.createMediaStreamSource(stream);
      const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
      this.sourceNode = source;
      this.processor = processor;

      processor.onaudioprocess = (event) => {
        if (this.closed || !this.session || !this.setupComplete || this.muted) {
          return;
        }
        const inputData = event.inputBuffer.getChannelData(0);
        const rms = computeRms(inputData);

        if (!this.speaking) {
          this.bargeInFrames = 0;
          this.callbacks.onAudioLevel(rms);
        } else if (rms > BARGE_IN_RMS_THRESHOLD) {
          this.bargeInFrames += 1;
          if (this.bargeInFrames >= BARGE_IN_CONSECUTIVE_FRAMES) {
            this.stopPlaybackQueue();
          }
        } else {
          this.bargeInFrames = 0;
        }

        const downsampled = downsampleFloat32(
          inputData,
          this.inputCtx?.sampleRate ?? 48000,
          INPUT_TARGET_SAMPLE_RATE,
        );
        const base64 = float32ToBase64Pcm16(downsampled);

        try {
          this.session.sendRealtimeInput({
            audio: {
              data: base64,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch {
          // Ignore transient send errors while closing.
        }
      };

      const silentGain = this.inputCtx.createGain();
      silentGain.gain.value = 0;
      this.silentGainNode = silentGain;

      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(this.inputCtx.destination);
    } catch (err) {
      const reason =
        err instanceof Error
          ? err.message
          : "Could not start Gemini Live audio session.";
      console.error("[unity/live-client] connect failed:", reason);
      this.disconnect();
      this.callbacks.onError(reason);
    }
  }

  private async handleServerMessage(message: LiveServerMessage) {
    if (this.closed) return;

    if (message.setupComplete && !this.setupComplete) {
      this.setupComplete = true;
      console.info("[unity/live-client] setupComplete received — mic streaming live.");
      this.callbacks.onStateChange("listening");
      this.callbacks.onSetupComplete?.();
    }

    const serverContent = message.serverContent;
    if (serverContent) {
      // Server-side barge-in interruption
      if (serverContent.interrupted) {
        this.stopPlaybackQueue();
      }

      if (serverContent.inputTranscription?.text) {
        this.userTranscriptBuffer += serverContent.inputTranscription.text;
        this.callbacks.onUserTranscript(this.userTranscriptBuffer.trim());
      }

      if (serverContent.outputTranscription?.text) {
        this.unityTranscriptBuffer += serverContent.outputTranscription.text;
        this.callbacks.onUnityTranscript(this.unityTranscriptBuffer.trim());
      }

      const parts = serverContent.modelTurn?.parts;
      if (parts) {
        for (const part of parts) {
          if (part.inlineData?.data && part.inlineData.mimeType?.startsWith("audio/")) {
            this.queueAudioChunk(part.inlineData.data);
          }
        }
      }

      if (serverContent.turnComplete) {
        this.userTranscriptBuffer = "";
        this.unityTranscriptBuffer = "";
      }
    }

    const calls = message.toolCall?.functionCalls;
    if (calls && calls.length > 0 && this.session) {
      const responses = [];
      for (const call of calls) {
        if (!call.name) continue;
        let result: Record<string, unknown>;
        try {
          result = await this.callbacks.onToolCall({
            id: call.id ?? `${call.name}-${Date.now()}`,
            name: call.name,
            args: (call.args as Record<string, unknown>) ?? {},
          });
        } catch (err) {
          result = {
            ok: false,
            error: err instanceof Error ? err.message : "Tool execution failed.",
          };
        }
        console.info("[unity/live-client] toolResponse:", call.name, result);
        responses.push({
          id: call.id,
          name: call.name,
          response: result,
        });
      }

      if (responses.length > 0 && this.session && !this.closed) {
        try {
          this.session.sendToolResponse({ functionResponses: responses });
        } catch (err) {
          console.error("[unity/live-client] sendToolResponse failed:", err);
        }
      }
    }
  }

  disconnect() {
    this.closed = true;
    this.setupComplete = false;
    this.stopPlaybackQueue();

    if (this.processor) {
      try {
        this.processor.onaudioprocess = null;
        this.processor.disconnect();
      } catch {
        // Ignore
      }
      this.processor = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // Ignore
      }
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // Ignore
      }
      this.silentGainNode = null;
    }

    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }

    if (this.inputCtx) {
      void this.inputCtx.close().catch(() => undefined);
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      void this.outputCtx.close().catch(() => undefined);
      this.outputCtx = null;
    }

    if (this.session) {
      try {
        this.session.close();
      } catch {
        // Ignore
      }
      this.session = null;
    }

    this.callbacks.onAudioLevel(0);
    this.callbacks.onStateChange("idle");
  }
}
