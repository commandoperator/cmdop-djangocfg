import { useCallback, useEffect, useRef, type ReactNode } from "react";

import { useHotkey, useIsTouch } from "@djangocfg/ui-core/hooks";

import { useChatCopy } from "../../../i18n";
import { useCapabilities, useVoice } from "../../store";
import { ComposerButton } from "./button";
import { useComposer } from "../context";
import { LanguagePicker, type DictationLanguage } from "./language-picker";

/** Starts and stops dictation; shown in the mic's tooltip as ⌘⇧D / Ctrl+Shift+D. */
const DICTATE_HOTKEY = "mod+shift+d";

export interface ComposerVoiceProps {
  readonly className?: string;
  /**
   * Icon or glyph. The accessible name comes from the labels, never from this.
   *
   * A FUNCTION of `recording`, matching `ComposerSend` and `ToolCallHeader`: the
   * glyph must change with the role, and a static node cannot express that.
   *
   * Optional, but every assembly we ship passes one — an omitted `children` is
   * how `ComposerSend` renders a blank blue pill. The default in
   * `ui/chat/chat.tsx` exists so a host never has to think about it.
   */
  readonly children?: (recording: boolean) => ReactNode;
  /**
   * The dictation language and how to change it.
   *
   * Absent ⇒ the mic alone, no options button. A host that has no opinion still
   * gets working dictation, because `useSpeechLanguage` resolves a default;
   * passing this is what makes the resolved value VISIBLE and overridable.
   */
  readonly language?: DictationLanguage;
}

/**
 * Dictation, or nothing at all.
 *
 * **No engine ⇒ absent button**, never a disabled one — a greyed-out mic is a
 * promise the product cannot keep. Note the threshold is the ENGINE, not the
 * capability: an absent capability falls back to the package's Web Speech
 * default, so only a browser without one yields no button. A host supplying its
 * own capability overrides that default outright.
 *
 * The ANCHOR lives here, not in `VoiceSession`. The session knows only what was
 * dictated; what the user had already typed before pressing the mic is composer
 * state. Without anchoring, dictating into a half-written message replaces it.
 */
export function ComposerVoice({ className, children, language }: ComposerVoiceProps) {
  const { voice: capability, voiceSounds } = useCapabilities();
  const copy = useChatCopy().voice;
  const { draft, setText, onSend } = useComposer();
  const { available, recording, text, start, stop, cancel } = useVoice(
    capability,
    language?.value,
    voiceSounds?.play,
  );
  // A touch device has its own keyboard dictation: a second microphone (and its language picker) is a duplicate tile,
  // unless the engine says that it does more than the keyboard (`touch`). A desktop keeps both.
  const engine = capability === false ? undefined : capability;
  const touch = useIsTouch() && engine?.touch !== true;
  // Through a ref: a host rebuilds the capability on any render, and the effects below must not run for that.
  const recorded = useRef(engine?.recorded);
  recorded.current = engine?.recorded;
  // Text present when dictation began. A ref, not state: it is read in a
  // handler and an effect, never rendered.
  const anchor = useRef("");
  // Whether THIS session's transcript may write to the draft. Set on press,
  // cleared on the commit, so a settled session cannot keep re-anchoring — see
  // the effect below for the duplication that caused.
  const armed = useRef(false);
  // The draft, readable without depending on it. The click handler needs the
  // CURRENT text, but this button has no reason to re-render on every keystroke.
  const draftText = useRef(draft.text);
  draftText.current = draft.text;

  // A send ends dictation and discards what it heard.
  //
  // `cancel`, never `stop`: stop commits the in-flight interim into a draft the
  // send just cleared, so the sent words reappear in the empty field.
  //
  // `armed` is disarmed here because it lives in this component, not the
  // session: cancel emits one last empty snapshot that an armed effect would
  // write into the new draft.
  //
  // Registered unconditionally — gating on `recording` would re-subscribe once
  // per interim result, and cancel on an idle session is a no-op.
  useEffect(() => {
    return onSend(() => {
      // A recording has put nothing in this draft, and its text is still to come.
      if (recorded.current?.()) return;
      armed.current = false;
      anchor.current = "";
      cancel();
    });
  }, [onSend, cancel]);

  const writing = useRef(engine?.writing);
  writing.current = engine?.writing;
  const onClick = useCallback(() => {
    if (writing.current?.()) return;
    if (recording) {
      stop();
      return;
    }
    // Captured on the way IN, before the session emits anything, so the anchor
    // is the user's typed text and never a previous transcript.
    anchor.current = draftText.current;
    armed.current = true;
    start();
  }, [recording, start, stop]);

  // Push the transcript into the draft as it arrives. Depends on `text`, so an
  // interim REPLACING its predecessor replaces it in the field too — the
  // duplicate-sentence bug `VoiceSession` exists to prevent, preserved across
  // the React boundary rather than re-solved here.
  //
  // Gated on `armed`, NOT on `text !== ""`. The empty-text guard looks
  // equivalent and is not: `start()` emits an empty snapshot, so a settled
  // session's transcript could be re-applied by a later unrelated render, on top
  // of whatever the user had typed since.
  //
  // What this does NOT do is stop a second dictation appending to the first —
  // that is correct behaviour, not duplication. A user who presses the mic twice
  // dictated twice, and the anchor is the draft as it stands, first transcript
  // included.
  useEffect(() => {
    if (!armed.current) return;
    // A recording writes into the draft itself, when it is written down.
    if (recorded.current?.()) {
      armed.current = false;
      return;
    }
    // Nothing heard, or all of it taken back: exactly what was there before.
    setText(anchor.current === "" || text === "" ? `${anchor.current}${text}` : `${anchor.current} ${text}`);
    // Disarm once the session has settled and delivered its final text. Leaving
    // it armed would let a later unrelated render re-apply the same transcript
    // on top of whatever the user has typed since.
    if (!recording && text !== "") armed.current = false;
  }, [recording, text, setText]);

  // The icon already says "dictate", so the hover hint is the shortcut alone.
  // Modifier-bearing, so it works while the caret is in the composer field.
  useHotkey(DICTATE_HOTKEY, onClick, { enabled: available && !touch, preventDefault: true });

  if (!available || touch) return null;

  const micLabel = recording ? copy.stop : copy.start;
  const mic = (
    <ComposerButton
        tooltip={{ content: null, hotkey: DICTATE_HOTKEY }}
        className={className}
        aria-label={micLabel}
        // A toggle, so the state is announced rather than inferred from the icon.
        aria-pressed={recording}
        // The state as DATA, so `styles/composer.css` owns the halo and its
        // reduced-motion fallback. A Tailwind arbitrary variant would need the
        // keyframes declared somewhere anyway, and then the rule and its
        // animation would live in two files.
        data-recording={recording || undefined}
        onClick={onClick}
      >
        {children?.(recording)}
      </ComposerButton>
  );

  if (language === undefined) return mic;

  // Trigger LEFT of the mic, mic last. The mic is the control the user aims for
  // and the one that must stay adjacent to Send; an options button between them
  // makes the action bar read as two competing primary buttons.
  return (
    <span className="relative inline-flex min-w-0 items-center gap-1">
      <LanguagePicker language={language} />
      {mic}
    </span>
  );
}
