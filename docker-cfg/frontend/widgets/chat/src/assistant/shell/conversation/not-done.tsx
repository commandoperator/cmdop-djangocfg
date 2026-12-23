'use client';

import { CircleAlert } from 'lucide-react';

import { useAssistantCopy } from '../../../i18n/assistant';

type Key = 'actions' | 'uncertain';

/** null: nothing of this sort; an empty list: there is, and it has no name. */
const labelsOf = (data: unknown, key: Key): string[] | null => {
  const given = (data as Partial<Record<Key, unknown>> | null)?.[key];
  if (!Array.isArray(given) || given.length === 0) return null;
  return given.filter((label): label is string => typeof label === 'string' && label.trim() !== '');
};

/** "Not done: Viewing request", and "Not certain whether it was done: ..." for what broke off: a person must not send twice because of us. */
export function NotDone({ data }: { data: unknown }) {
  const copy = useAssistantCopy();
  const rows = ([['actions', copy.notDone, 'text-destructive'], ['uncertain', copy.notCertain, 'text-foreground']] as const).flatMap(([key, words, ink]) => {
    const labels = labelsOf(data, key);
    return labels ? [{ key, ink, text: labels.length ? `${words}: ${labels.join(', ')}` : words }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <div role="note" className="flex flex-col gap-1 text-sm font-medium">
      {rows.map((row) => (
        <div key={row.key} className={`flex items-start gap-2 ${row.ink}`}>
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{row.text}</span>
        </div>
      ))}
    </div>
  );
}
