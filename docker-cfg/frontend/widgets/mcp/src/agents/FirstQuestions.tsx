'use client';

import { useId } from 'react';

import { CopyButton } from '@djangocfg/ui-core';

const AT_MOST = 3;

export interface FirstQuestionsProps {
  title: string;
  questions: readonly string[];
  /** There is an agent to paste into, and nothing in the clipboard that a copy would destroy. */
  copyable: boolean;
}

/** The host's own examples of what to ask the agent. More than three is a manual. */
export function FirstQuestions({ title, questions, copyable }: FirstQuestionsProps) {
  const id = useId();
  const shown = questions.filter((one) => one.trim()).slice(0, AT_MOST);
  if (!shown.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-muted-foreground">
        {title}
      </span>
      <ul aria-labelledby={id} className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {shown.map((question, i) => (
          <li key={question} className="flex min-h-12 items-center gap-2 py-1 ps-3 pe-1">
            <bdi id={`${id}-${i}`} className="min-w-0 flex-1 break-words">
              {question}
            </bdi>
            {copyable ? <CopyButton value={question} aria-describedby={`${id}-${i}`} className="size-10" /> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
