/** What the assistant tells the site's analytics: that a person opened it, asked, left a contact or sent a request. Never what was said. */
export type AssistantEvent = 'assistant_opened' | 'assistant_started' | 'generate_lead' | 'assistant_request_sent';

/** `window.analytics` is there while `@djangocfg/analytics` is mounted (`BaseApp` does it); without it nothing happens. */
export function tellAnalytics(event: AssistantEvent): void {
  if (typeof window === 'undefined') return;
  const page = window as Window & { analytics?: { event: (name: string, props?: Record<string, string>) => void } };
  try {
    page.analytics?.event(event, { source: 'assistant' });
  } catch {
    // The chat goes on, whatever the analytics does.
  }
}
