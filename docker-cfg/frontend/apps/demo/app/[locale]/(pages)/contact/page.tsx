'use client';

import { EARLY_PRESS_SEND, readVisit } from '@djangocfg/layouts';
import { Button, Input, Label, Textarea } from '@djangocfg/ui-core';

import { useContactRequestsCreate } from '@/api/generated/endpoints/contact/contact';
import { useAppTranslations } from '@i18n';
import { PublicLayout } from '@layouts/PublicLayout';

import type { FormEvent } from 'react';

/**
 * The reference for a checked form: Django stores the request, a worker mails it (`apps/contact`), and
 * `django_form_check` proves the whole way. The browser half fills this page in by its labels
 * (`apps/contact/browser-check.json`), so a renamed label is a change there too.
 */
export default function ContactPage() {
  const { app } = useAppTranslations();
  const sending = useContactRequestsCreate();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const field = new FormData(event.currentTarget);
    sending.mutate({
      data: { name: String(field.get('name')), email: String(field.get('email')), message: String(field.get('message')), visit: readVisit() },
    });
  };

  return (
    <PublicLayout>
      <section className="mx-auto flex max-w-xl flex-col gap-6 px-4 py-12 sm:px-6">
        <header className="space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">{app('contact.title')}</h1>
          <p className="text-sm text-muted-foreground">{app('contact.subtitle')}</p>
        </header>
        {sending.isSuccess ? (
          <p role="status">{app('contact.sent')}</p>
        ) : (
          <form {...EARLY_PRESS_SEND} className="flex flex-col gap-4" onSubmit={submit}>
            <div className="space-y-2">
              <Label htmlFor="contact-name">{app('contact.name')}</Label>
              <Input id="contact-name" name="name" autoComplete="name" maxLength={120} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-email">{app('contact.email')}</Label>
              <Input id="contact-email" name="email" type="email" autoComplete="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contact-message">{app('contact.message')}</Label>
              <Textarea id="contact-message" name="message" rows={6} maxLength={4000} required />
            </div>
            {sending.isError && (
              <p role="alert" className="text-sm text-destructive">
                {app('contact.failed')}
              </p>
            )}
            <Button type="submit" disabled={sending.isPending}>
              {sending.isPending ? app('contact.sending') : app('contact.send')}
            </Button>
          </form>
        )}
      </section>
    </PublicLayout>
  );
}
