import { useChatLanguage } from "../../i18n";

/** The language of the page, for texts that a tool sent in several: the chat's own, or the document's where the chat has no words in it. */
export function usePageLanguage(): string {
  const bundled = useChatLanguage();
  return bundled === "en" && typeof document !== "undefined" ? document.documentElement.lang || bundled : bundled;
}
