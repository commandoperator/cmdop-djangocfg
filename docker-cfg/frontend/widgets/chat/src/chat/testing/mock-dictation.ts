import type { DictationAnswer, DictationRecording, ServerDictation } from "../core";

/**
 * A microphone and a recorder that hear nothing and need no permission: they take the place of `getUserMedia` and
 * `MediaRecorder` until `restore`. `open()` counts the tracks that nobody has stopped, which is the browser's red dot.
 */
export function mockMicrophone({ refuse = false, waitMs = 0, types = ["audio/webm;codecs=opus"] }: { readonly refuse?: boolean; readonly waitMs?: number; readonly types?: readonly string[] } = {}) {
  const live = new Set<object>();
  const recorders: { stop(): void; readonly mimeType: string }[] = [];

  class MockRecorder {
    static isTypeSupported = (type: string): boolean => types.includes(type);
    state: "inactive" | "recording" = "inactive";
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readonly mimeType: string;
    constructor(_stream: unknown, options: { mimeType?: string } = {}) {
      this.mimeType = options.mimeType ?? "audio/webm";
      recorders.push(this);
    }
    start(): void {
      this.state = "recording";
    }
    stop(): void {
      if (this.state === "inactive") return;
      this.state = "inactive";
      // Later, like a real one: a cancel in the same breath must still win.
      setTimeout(() => {
        this.ondataavailable?.({ data: new Blob(["sound"], { type: this.mimeType }) });
        this.onstop?.();
      }, 0);
    }
  }

  const getUserMedia = async (): Promise<unknown> => {
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    if (refuse) throw new DOMException("denied", "NotAllowedError");
    const track = { stop: () => void live.delete(track) };
    live.add(track);
    return { getTracks: () => [track] };
  };

  const recorderBefore = Object.getOwnPropertyDescriptor(globalThis, "MediaRecorder");
  const devicesBefore = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(globalThis, "MediaRecorder", { configurable: true, writable: true, value: MockRecorder });
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });

  return {
    open: (): number => live.size,
    recorders,
    restore(): void {
      if (recorderBefore) Object.defineProperty(globalThis, "MediaRecorder", recorderBefore);
      else Reflect.deleteProperty(globalThis, "MediaRecorder");
      if (devicesBefore) Object.defineProperty(navigator, "mediaDevices", devicesBefore);
      else Reflect.deleteProperty(navigator, "mediaDevices");
    },
  };
}

export interface MockServerDictation extends ServerDictation {
  /** What it was given to write down, oldest first. */
  readonly heard: DictationRecording[];
  readonly setOffered: (offered: boolean) => void;
}

/** The server's half without a server: gives the answers in turn, and the last one again and again. */
export function mockServerDictation(answers: readonly DictationAnswer[], { offered = true, delayMs = 0 }: { readonly offered?: boolean; readonly delayMs?: number } = {}): MockServerDictation {
  let now = offered;
  const listeners = new Set<() => void>();
  const heard: DictationRecording[] = [];
  return {
    heard,
    setOffered(next) {
      now = next;
      listeners.forEach((listener) => listener());
    },
    offered: () => now,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async write(recording) {
      const answer = answers[Math.min(heard.length, answers.length - 1)];
      heard.push(recording);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      return answer ?? { ok: false, why: "network" };
    },
  };
}
