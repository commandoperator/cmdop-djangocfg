import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { fill, useChatCopy } from "../../../i18n";
import { useDismiss } from "../../primitives";
import { ComposerButton } from "./button";
import { LanguageMenu, languageLabel } from "./language-menu";

export interface DictationLanguage {
  readonly value: string;
  readonly onChange: (tag: string) => void;
  /** The choice "Auto", when the host finds the language by itself. `known`: the one it has settled on. */
  readonly auto?: { readonly on: boolean; readonly known?: string; readonly onSelect: () => void };
  /**
   * A text was just dictated. The button says the language it was written in (`tag`), and opens on the ways to put a wrong
   * one right: find it again, the likely ones, then all. `attention`: something seems wrong, so the button is lit once.
   */
  readonly written?: { readonly tag?: string; readonly attention: boolean; readonly likely: readonly string[]; readonly onAgain: () => void };
}

/** The options button beside the microphone and its one panel. */
export function LanguagePicker({ language }: { readonly language: DictationLanguage }) {
  const copy = useChatCopy().voice;
  const [pickerOpen, setPickerOpen] = useState(false);
  // Which view the ONE panel is showing. A view switch rather than a second
  // popover: nesting one floating surface inside another makes both fight over
  // the same outside-press, and the inner search box loses keys to the outer.
  const [view, setView] = useState<"main" | "language">("main");

  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    setPickerOpen(false);
    // Reset on the way out, so reopening always starts at the top rather than
    // wherever the last visit ended.
    setView("main");
  }, []);
  // A choice ends the visit: the focus goes back, or it would be lost with the panel.
  const choose = (act: () => void) => () => {
    close();
    triggerRef.current?.focus();
    act();
  };

  // The trigger is `inside` too — otherwise its own press dismisses and
  // reopens in one gesture, and the panel can never be closed by its button.
  useDismiss({ open: pickerOpen, onDismiss: close, refs: [panelRef, triggerRef] });

  const { auto, written } = language;
  const autoLabel = auto?.known === undefined ? copy.languageAuto : fill(copy.languageAutoIs, { language: languageLabel(auto.known) });
  const writtenIn = written?.tag === undefined ? undefined : languageLabel(written.tag);
  const name = writtenIn === undefined ? copy.language : `${copy.language}: ${writtenIn}`;

  const back = (
    <div className="border-border flex items-center gap-1 border-b px-1 py-1">
      <button
        type="button"
        aria-label={copy.languageBack}
        onClick={() => setView("main")}
        className="text-muted-foreground hover:bg-accent hover:text-foreground inline-flex h-6 w-6 items-center justify-center rounded-sm"
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <span className="text-sm font-medium">{copy.languageMenu}</span>
    </div>
  );
  const again = written && (
    <button type="button" onClick={choose(written.onAgain)} className="border-border hover:bg-accent flex w-full border-b px-3 py-2 text-start text-sm">
      {copy.languageAgain}
    </button>
  );

  const panel =
    written !== undefined || view === "language" ? (
      <LanguageMenu
        current={written ? (written.tag ?? "") : auto?.on ? "" : language.value}
        first={written?.likely}
        auto={auto === undefined || written ? undefined : { on: auto.on, label: auto.on ? autoLabel : copy.languageAuto, onSelect: choose(auto.onSelect) }}
        onSelect={(tag) => choose(() => language.onChange(tag))()}
        label={copy.languageMenu}
        searchLabel={copy.languageSearch}
        emptyLabel={copy.languageEmpty}
        header={again ?? back}
      />
    ) : (
      <div className="flex flex-col gap-0.5 p-1">
        {/*
          The current value is on the ROW, not only behind it. A user whose
          dictation returns nonsense has to be able to read what it is listening
          for at the point where it fails — otherwise the state that broke the
          feature is invisible from the feature.
        */}
        <button
          type="button"
          onClick={() => setView("language")}
          className="hover:bg-accent hover:text-accent-foreground flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span>{copy.languageMenu}</span>
            <span className="text-muted-foreground truncate text-xs">
              {auto?.on ? autoLabel : languageLabel(language.value)}
            </span>
          </span>
          <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
        </button>
      </div>
    );

  return (
    <>
      {/* The shared control, like every other button in this row. Hand-rolled it
          tinted with `--accent` — the theme's highlight, blue here — so this one
          answered a hover with a coloured plate while its neighbours answered
          with a grey one, and the row read as four unrelated controls. */}
      <ComposerButton
        tooltip={name}
        ref={triggerRef}
        wide={writtenIn !== undefined}
        className="composer-language"
        // The one control in the row that gives way when the row is narrow.
        style={writtenIn === undefined ? undefined : { flexShrink: 1, minWidth: 0, maxWidth: "9rem" }}
        data-attention={written?.attention || undefined}
        aria-label={name}
        aria-expanded={pickerOpen}
        aria-haspopup="dialog"
        onClick={() => {
          setPickerOpen((open) => !open);
          setView("main");
        }}
      >
        {writtenIn === undefined ? null : <span className="min-w-0 truncate text-xs">{writtenIn}</span>}
        <ChevronDown className="size-4" aria-hidden />
      </ComposerButton>
      {pickerOpen ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={copy.language}
          /*
            Anchored to the trigger's RIGHT edge, not its left. The panel is
            wider than the control that opens it, so `left-0` sends 256px of it
            off past the composer's right edge — measured as a menu floating
            detached in the middle of the transcript. `right-0` grows it back
            over the composer, which is the only direction with room.
          */
          className="border-border bg-popover text-popover-foreground absolute bottom-full right-0 z-20 mb-2 w-64 max-w-[calc(100vw-6rem)] overflow-hidden rounded-lg border shadow-lg"
        >
          {panel}
        </div>
      ) : null}
    </>
  );
}
