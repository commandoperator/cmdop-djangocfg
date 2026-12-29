/** The server refuses a recording over 60 s; the containers round up, so ours ends a moment earlier. */
export const LONGEST_MS = 59_500;

export interface Recording {
  /** Ends it. The sound comes from `sound`. */
  stop: () => void;
  /** How loud it is just now, 0 to 1. Always 0 where the browser cannot tell. */
  level: () => number;
  /** The whole recording, once the microphone is closed: by `stop`, by the time limit, or because the device went away. `null`: cancelled. */
  sound: Promise<Blob | null>;
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
}

const FORMATS = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/ogg;codecs=opus'];

/** Asked at run time: Chrome and Firefox write WebM, Safari MP4 (newer ones both). `undefined`: whatever the browser likes. */
function format(): string | undefined {
  return FORMATS.find((type) => MediaRecorder.isTypeSupported?.(type));
}

/** Loudness from the open stream. Only for the eye, so any failure is a flat line. */
function meterOf(stream: MediaStream): { level: () => number; close: () => void } {
  try {
    const context = new AudioContext();
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(stream).connect(analyser);
    const wave = new Uint8Array(analyser.fftSize);
    return {
      level() {
        analyser.getByteTimeDomainData(wave);
        let sum = 0;
        for (const point of wave) sum += ((point - 128) / 128) ** 2;
        // Speech sits near 0.05 to 0.2 RMS; stretched so that it fills the bar.
        return Math.min(1, Math.sqrt(sum / wave.length) * 5);
      },
      close: () => void context.close().catch(() => undefined),
    };
  } catch {
    return { level: () => 0, close: () => undefined };
  }
}

/**
 * Opens the microphone and records. Rejects when there is no microphone or it is refused. `cancel` ends it at any moment, while the browser is
 * still asking for permission too. Whatever the ending, the tracks are stopped: the browser's "recording" sign must never outlive the dictation.
 */
export async function openRecording(cancel: AbortSignal): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  if (cancel.aborted) {
    release();
    cancel.throwIfAborted();
  }
  let recorder: MediaRecorder;
  try {
    const mimeType = format();
    recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64_000 });
  } catch (error) {
    release();
    throw error;
  }
  const meter = meterOf(stream);
  const chunks: Blob[] = [];
  let finish: (sound: Blob | null) => void = () => undefined;
  const sound = new Promise<Blob | null>((resolve) => { finish = resolve; });
  const close = (heard: Blob | null) => {
    clearTimeout(limit);
    cancel.removeEventListener('abort', onCancel);
    meter.close();
    release();
    finish(heard);
  };
  const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
  const onCancel = () => {
    close(null);
    stop();
  };
  const limit = setTimeout(stop, LONGEST_MS);
  cancel.addEventListener('abort', onCancel, { once: true });
  recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
  recorder.onstop = () => close(new Blob(chunks, { type: recorder.mimeType || format() || 'audio/webm' }));
  recorder.onerror = stop;
  try {
    recorder.start();
  } catch (error) {
    close(null);
    throw error;
  }
  return { stop, level: meter.level, sound };
}
