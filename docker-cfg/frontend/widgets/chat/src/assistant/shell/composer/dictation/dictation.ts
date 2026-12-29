import { nextDictation, type DictationAnswer, type DictationFacts, type DictationPlan, type DictationRefusal, type ServerDictation, type VoiceCapability } from '../../../../chat/core';
import { thrownAway } from './draft-text';
import { canRecord, openRecording, type Recording } from './recorder';

/** What the composer's row shows while it is `listening` or `writing`, and the line above the field when it `failed`. */
export type DictationView =
  | { kind: 'idle' }
  /** `since`: when the microphone opened; `null` while the browser asks for permission. `live`: words appear in the field as they are said, and there is no level to show. */
  | { kind: 'listening'; since: number | null; live: boolean }
  | { kind: 'writing' }
  | { kind: 'failed'; why: DictationRefusal | 'microphone' | 'say_again'; retry: boolean };

/** What the language button says after a dictation. `tag`: the language it was written in, when it is known. `attention`: two in a row were thrown away. */
export interface Written {
  tag?: string;
  attention: boolean;
}

/** What the owner of the settings lends: read at each use, so a change in the menu applies to the next dictation. */
export interface DictationSettings {
  facts: () => Pick<DictationFacts, 'kept' | 'guessed'>;
  /** The ISO 639-1 code of a tag, for the server, and back. */
  isoOf: (tag: string) => string;
  tagOf: (iso: string) => string | undefined;
  /** A picked language is an order of the person; a found one gives way to it. */
  onPick: (tag: string) => void;
  /** A sure answer of the server, with the length of the speech. */
  onHeard: (iso: string, seconds: number) => void;
  onForget: () => void;
  /** The host owns the language (`speech`): nothing is found or offered. */
  owned: boolean;
}

/** The composer's field, while there is one. */
export interface DraftPort {
  /** Puts the text at the caret, or in the place of `instead` when the draft still has it. */
  insert: (text: string, instead?: string) => void;
}

const IDLE: DictationView = { kind: 'idle' };
/** Refusals after which the same sound may still be written down. */
const MAY_PASS: readonly DictationRefusal[] = ['network', 'failed', 'unavailable', 'rate_limited'];
/** A pause after 429 without `Retry-After`. */
const REST_MS = 60_000;
/** The composer commits the last live words one render after the recogniser ended. */
const COMMIT_MS = 100;
const REMEMBERED = 20;

/** The recogniser's own words for "no microphone". */
const NO_MICROPHONE: readonly string[] = ['not-allowed', 'audio-capture'];

interface Run {
  /** Done was pressed: an abort after it is no cancel. */
  done: boolean;
  cancel: AbortController;
  /** A recording for the server, once the microphone is open. */
  recording?: Recording;
  /** Live words: takes back what was heard. */
  wipe?: () => void;
}
interface Sound { audio: Blob; seconds: number; language?: string; instead?: string }

/**
 * One chat's dictation: decides who listens (`nextDictation`), records and has it written down, keeps the language that came back, and knows
 * what the language button says afterwards. No React: the hooks beside it lend it the settings and the field.
 *
 * `capability` is what the composer's microphone starts and stops. A recording gives it no words: they come later, through the `DraftPort`,
 * because the person may type on or send something else meanwhile.
 */
export class Dictation {
  settings: DictationSettings | null = null;
  draft: DraftPort | null = null;
  /** Done, as the composer does it: live words are waited for first. */
  finish: () => void = () => this.stop();
  /** Clearly the language of what was typed in this chat. */
  private typedTag: string | undefined;
  private shown: DictationView = IDLE;
  private after: Written | null = null;
  private readonly listeners = new Set<() => void>();
  private listening = 'en-US';
  private recorded = false;
  /** The count was set to zero, and what was typed must not begin it again. */
  private typedIsSpent = false;
  private restUntil = 0;
  private run: Run | null = null;
  private upload: AbortController | null = null;
  /** The last sound, in memory only: for Retry, and for "write it down again in ...". */
  private sound: Sound | null = null;
  private watched: string | null = null;
  private thrown = 0;
  private commit: ReturnType<typeof setTimeout> | undefined;
  private text = '';
  private readonly dictated: string[] = [];
  private readonly browser: VoiceCapability | undefined;

  /** `browser` makes the recogniser's capability over the language it is given, or `undefined` where there is none. */
  constructor(browser: (language: () => string) => VoiceCapability | undefined, private readonly server?: ServerDictation) {
    this.browser = browser(() => this.listening);
  }

  readonly capability: VoiceCapability = {
    start: (onText, signal) => this.start(onText, signal),
    stop: () => this.stop(),
    recorded: () => this.recorded,
    writing: () => this.shown.kind === 'writing',
  };

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly view = (): DictationView => this.shown;
  readonly written = (): Written | null => this.after;
  readonly typed = (): string | undefined => (this.typedIsSpent ? undefined : this.typedTag);

  get hasBrowser(): boolean {
    return this.browser !== undefined;
  }
  /** The server can take a recording from this browser. */
  readonly onOffered = (listener: () => void): (() => void) => this.server?.subscribe(listener) ?? (() => undefined);
  readonly offered = (): boolean => this.server !== undefined && this.server.offered() && canRecord();
  readonly isListening = (): boolean => this.shown.kind === 'listening';
  /** The microphone is open, or being asked for, for a recording that the server writes down. */
  readonly isRecording = (): boolean => this.shown.kind === 'listening' && !this.shown.live;
  readonly level = (): number => this.run?.recording?.level() ?? 0;

  setTyped(tag: string | undefined): void {
    if (tag === this.typedTag) return;
    this.typedTag = tag;
    this.tell();
  }

  /** Whether a text of this chat was dictated: its language says what was heard, not what the person types. */
  wasDictated(text: string): boolean {
    return this.dictated.some((said) => said !== '' && text.includes(said));
  }

  /** Done: the recording ends and is written down. */
  stop(): void {
    this.browser?.stop();
    const { run } = this;
    if (!run || run.done || run.wipe) return;
    // Nothing was said yet: the browser is still asking for the microphone.
    if (!run.recording) return this.cancel();
    run.done = true;
    run.recording.stop();
  }

  /** Drops the recording, or the upload of one; live words leave the field. */
  cancel(): void {
    this.run?.wipe?.();
    this.run?.cancel.abort();
    this.run = null;
    this.upload?.abort();
    this.upload = null;
    this.sound = null;
    this.show(IDLE);
  }

  retry(): void {
    if (this.sound && this.shown.kind === 'failed') void this.write(this.sound);
  }

  /** Puts away whatever the last dictation left on the screen and in memory. */
  dismiss(): void {
    this.sound = null;
    this.watched = null;
    this.say(null);
    this.show(IDLE);
  }

  /** Another language, from the menu. A recording still in memory is written down again in it; words of the browser's own cannot be. */
  pick(tag: string): void {
    const { settings, sound } = this;
    if (!settings) return;
    settings.onPick(tag);
    this.thrown = 0;
    if (sound && this.after) void this.write({ ...sound, language: settings.isoOf(tag) });
    else this.dismiss();
  }

  /** "Find the language again": the count is zero, and the server hears the next one. */
  findAgain(): void {
    this.startOver();
    this.thrown = 0;
    this.dismiss();
  }

  private startOver(): void {
    this.typedIsSpent = true;
    this.settings?.onForget();
  }

  /** The draft as it stands after each change: notices that a dictated text was thrown away. */
  draftChanged(text: string): void {
    this.text = text;
    if (this.watched === null || !thrownAway(this.watched, text)) return;
    this.watched = null;
    this.sound = null;
    this.thrown += 1;
    // One may be a slip of the tongue; two in a row are a sign. A picked language is the person's, and stays.
    if (this.thrown === 2 && this.settings?.facts().kept?.by === 'found') this.startOver();
    this.say(this.thrown >= 2 && this.after ? { ...this.after, attention: true } : null);
  }

  /** The draft was sent: its text was right. */
  sent(): void {
    clearTimeout(this.commit);
    this.thrown = 0;
    // A recording may still be on its way: its sound is not this message's.
    if (!this.after) return;
    this.watched = null;
    this.sound = null;
    this.say(null);
  }

  /** The chat is gone: nothing may stay open, on its way or in memory. */
  dispose(): void {
    clearTimeout(this.commit);
    this.browser?.stop();
    this.cancel();
    this.watched = null;
    this.say(null);
  }

  private plan(): DictationPlan | null {
    const { settings } = this;
    if (!settings) return null;
    return nextDictation({ ...settings.facts(), browser: this.hasBrowser, server: this.offered(), resting: Date.now() < this.restUntil, typed: this.typed() });
  }

  private start(onText: (text: string, final: boolean) => void, signal: AbortSignal): Promise<void> {
    // The words of the last one are still being written down; a second recording would drop them.
    if (this.shown.kind === 'writing') return Promise.resolve();
    clearTimeout(this.commit);
    this.cancel();
    this.dismiss();
    const plan = this.plan();
    this.recorded = plan?.way === 'server';
    if (plan === null) return Promise.resolve();
    if (plan.way === 'server') return this.record(plan.language, signal);
    return this.listen(plan.language, onText, signal);
  }

  private async listen(language: string, onText: (text: string, final: boolean) => void, signal: AbortSignal): Promise<void> {
    this.listening = language;
    // Written down word by word: a message may be sent in the middle, and is a dictated one all the same.
    const at = this.remember('');
    let settled = '';
    let heard = '';
    // Always the whole text and never final, whatever the engine does: then Cancel can take all of it back.
    const take = (text: string) => {
      this.dictated[at] = heard = text.trim();
      onText(heard, false);
    };
    const cancel = new AbortController();
    const run: Run = { done: false, cancel, wipe: () => take('') };
    this.run = run;
    this.show({ kind: 'listening', since: Date.now(), live: true });
    try {
      await this.browser!.start((text, final) => {
        if (cancel.signal.aborted) return;
        const whole = [settled, text.trim()].filter(Boolean).join(' ');
        if (final) settled = whole;
        take(whole);
      }, AbortSignal.any([signal, cancel.signal]));
      this.ended(run, IDLE);
    } catch (error) {
      this.ended(run, error instanceof Error && NO_MICROPHONE.includes(error.message) ? { kind: 'failed', why: 'microphone', retry: false } : IDLE);
      throw error;
    } finally {
      clearTimeout(this.commit);
      // A send ends the dictation as well, and leaves no text to say anything about.
      this.commit = setTimeout(() => { if (heard && !thrownAway(heard, this.text)) this.keepWatch(heard, language); }, COMMIT_MS);
    }
  }

  private ended(run: Run, view: DictationView): void {
    if (this.run !== run) return;
    this.run = null;
    this.show(view);
  }

  private async record(language: string | undefined, signal: AbortSignal): Promise<void> {
    const run: Run = { done: false, cancel: new AbortController() };
    this.run = run;
    // The session aborts right after its `stop`, too: that one is Done, not a cancel.
    const onAbort = () => { if (!run.done && this.run === run) this.cancel(); };
    signal.addEventListener('abort', onAbort, { once: true });
    this.show({ kind: 'listening', since: null, live: false });
    try {
      run.recording = await openRecording(run.cancel.signal);
      const since = Date.now();
      if (this.run === run) this.show({ kind: 'listening', since, live: false });
      const audio = await run.recording.sound;
      if (audio === null || this.run !== run) return;
      this.run = null;
      if (audio.size === 0) return this.show({ kind: 'failed', why: 'no_speech', retry: false });
      // Not awaited: for the microphone's button the dictation is over when the microphone is closed.
      void this.write({ audio, seconds: (Date.now() - since) / 1000, ...(language && this.settings ? { language: this.settings.isoOf(language) } : {}) });
    } catch {
      this.ended(run, { kind: 'failed', why: 'microphone', retry: false });
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
  }

  private async write(sound: Sound): Promise<void> {
    const { server, settings } = this;
    if (!server || !settings) return this.show(IDLE);
    this.sound = sound;
    this.watched = null;
    this.say(null);
    const upload = new AbortController();
    this.upload = upload;
    this.show({ kind: 'writing' });
    const answer = await server.write({ audio: sound.audio, ...(sound.language ? { language: sound.language } : {}), signal: upload.signal });
    if (upload.signal.aborted) return;
    this.upload = null;
    if (!answer.ok) return this.refused(answer);
    this.draft?.insert(answer.text, sound.instead);
    this.sound = { audio: sound.audio, seconds: sound.seconds, instead: answer.text };
    // A language that the person ordered is kept already.
    if (answer.sure && answer.language && !sound.language && !settings.owned) settings.onHeard(answer.language, sound.seconds);
    this.show(IDLE);
    this.remember(answer.text);
    const iso = answer.language ?? sound.language;
    this.keepWatch(answer.text, iso && (settings.tagOf(iso) ?? iso));
  }

  private refused(answer: Extract<DictationAnswer, { ok: false }>): void {
    if (answer.why === 'rate_limited') {
      this.restUntil = Date.now() + (answer.retryAfter ? answer.retryAfter * 1000 : REST_MS);
      // The browser listens meanwhile. It cannot take a recording, so these words have to be said once more: that much must be told.
      if (this.hasBrowser) {
        this.sound = null;
        return this.show({ kind: 'failed', why: 'say_again', retry: false });
      }
    }
    const retry = MAY_PASS.includes(answer.why);
    if (!retry) this.sound = null;
    this.show({ kind: 'failed', why: answer.why, retry });
  }

  /** A dictated text is in the draft: the language button says what it was written in, and the text is watched until it is sent. */
  private keepWatch(text: string, tag: string | undefined): void {
    if (!this.offered() || this.settings?.owned !== false) {
      this.sound = null;
      return;
    }
    this.watched = text;
    this.say({ ...(tag ? { tag } : {}), attention: false });
  }

  private remember(text: string): number {
    if (this.dictated.length >= REMEMBERED) this.dictated.shift();
    return this.dictated.push(text) - 1;
  }

  private say(written: Written | null): void {
    if (written === this.after) return;
    this.after = written;
    this.tell();
  }

  private show(view: DictationView): void {
    if (view.kind === 'idle' && this.shown.kind === 'idle') return;
    this.shown = view;
    this.tell();
  }

  private tell(): void {
    this.listeners.forEach((listener) => listener());
  }
}
