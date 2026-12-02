import { I18nProvider, useI18n } from '@djangocfg/i18n';
import { en, ru, ko, de } from '@djangocfg/i18n/locales';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { toast } from 'sonner';
import { expect, screen, waitFor } from 'storybook/test';
import { Button, Toaster } from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Feedback/Toaster',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Re-exported `Toaster` from `sonner`. Mount once at the app root, then call `toast(...)` from anywhere.',
      },
    },
  },
} satisfies Meta;

export default meta;

type Story = StoryObj;

export const Default: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Toaster richColors position="top-right" />
      <Button onClick={() => toast('Note saved')}>Default</Button>
      <Button variant="outline" onClick={() => toast.success('Profile updated')}>
        Success
      </Button>
      <Button
        variant="outline"
        onClick={() => toast.error('Could not reach the server')}
      >
        Error
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.message('New version available', {
            description: 'Reload to apply changes.',
            action: { label: 'Reload', onClick: () => window.location.reload() },
          })
        }
      >
        With action
      </Button>
    </div>
  ),
};

export const WithAction: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Toaster richColors position="top-right" />
      <Button
        onClick={() =>
          toast('Email archived', {
            description: 'The conversation was moved to your archive.',
            action: {
              label: 'Undo',
              onClick: () => toast.success('Archive undone'),
            },
          })
        }
      >
        Undo action
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.success('File uploaded', {
            description: 'report.pdf — 1.2 MB',
            action: {
              label: 'View',
              onClick: () => toast.message('Opening report.pdf…'),
            },
          })
        }
      >
        View action
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error('Build failed', {
            description: 'next-build exited with code 1.',
            action: {
              label: 'Retry',
              onClick: () => toast.loading('Retrying build…'),
            },
          })
        }
      >
        Retry action
      </Button>
    </div>
  ),
};

export const Dismissible: Story = {
  render: () => {
    let lastId: string | number | undefined;
    return (
      <div className="flex flex-wrap gap-2">
        <Toaster richColors position="top-right" closeButton />
        <Button
          onClick={() => {
            lastId = toast('Manual dismiss', {
              description: 'This toast stays until you close it.',
              duration: Infinity,
            });
          }}
        >
          Show sticky toast
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            if (lastId !== undefined) toast.dismiss(lastId);
          }}
        >
          Dismiss last
        </Button>
        <Button variant="outline" onClick={() => toast.dismiss()}>
          Dismiss all
        </Button>
      </div>
    );
  },
};

export const PromiseToast: Story = {
  name: 'Promise',
  render: () => {
    const runPromise = (mode: 'success' | 'error') =>
      new window.Promise<{ name: string }>((resolve, reject) => {
        setTimeout(() => {
          if (mode === 'success') resolve({ name: 'invoice-042.pdf' });
          else reject(new Error('Network unreachable'));
        }, 1500);
      });

    return (
      <div className="flex flex-wrap gap-2">
        <Toaster richColors position="top-right" />
        <Button
          onClick={() =>
            toast.promise(runPromise('success'), {
              loading: 'Uploading file…',
              success: (data) => `Uploaded ${data.name}`,
              error: 'Upload failed',
            })
          }
        >
          Promise (success)
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            toast.promise(runPromise('error'), {
              loading: 'Saving changes…',
              success: 'Changes saved',
              error: (err: Error) => err.message,
            })
          }
        >
          Promise (error)
        </Button>
      </div>
    );
  },
};

export const Custom: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Toaster position="top-right" />
      <Button
        onClick={() =>
          toast.custom((id) => (
            <div className="flex w-[360px] items-start gap-3 rounded-lg border bg-background p-4 shadow-lg">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <span aria-hidden>★</span>
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold">New achievement unlocked</p>
                <p className="text-xs text-muted-foreground">
                  You created your first project. Keep going!
                </p>
                <div className="mt-2 flex gap-2">
                  <Button size="sm" onClick={() => toast.dismiss(id)}>
                    Nice
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toast.dismiss(id)}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            </div>
          ))
        }
      >
        Rich custom toast
      </Button>
    </div>
  ),
};

/** Test the real Sonner surface and text, not the surrounding theme tokens. */
function contrast(foreground: string, background: string): number {
  const luminance = (color: string) => {
    const rgb = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    if (!rgb) throw new Error(`Expected an opaque computed RGB color, got ${color}`);
    const linear = (value: string) => {
      const c = Number(value) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    // The anchored RGB pattern requires exactly these three capture groups.
    return 0.2126 * linear(rgb[1]!) + 0.7152 * linear(rgb[2]!) + 0.0722 * linear(rgb[3]!);
  };
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function contrastStory(theme: 'light' | 'dark'): Story {
  const id = `contrast-${theme}`;
  const titleText = `Could not reach the server (${theme})`;
  const descriptionText = `Please try again in a moment (${theme}).`;
  return {
    tags: ['contract'],
    parameters: { a11y: { test: 'error' } },
    beforeEach: () => () => { toast.dismiss(id); },
    render: () => (
      <div className="flex flex-wrap gap-2">
        <Toaster id={id} theme={theme} richColors position="top-right" />
        <Button onClick={() => toast.error(titleText, {
          id, toasterId: id, description: descriptionText, duration: Infinity,
        })}>Show error</Button>
        <Button variant="outline" onClick={() => toast.dismiss(id)}>Dismiss error</Button>
      </div>
    ),
    play: async ({ canvas, userEvent }) => {
      const show = canvas.getByRole('button', { name: 'Show error' });
      const check = async () => {
        const title = await screen.findByText(titleText);
        const description = await screen.findByText(descriptionText);
        const surface = title.closest('[data-sonner-toast]');
        expect(surface).not.toBeNull();
        if (!surface) throw new Error('Missing rendered toast surface');
        expect(surface.closest('[data-sonner-toaster]')).toHaveAttribute('data-sonner-theme', theme);
        await waitFor(() => {
          expect(surface).toHaveAttribute('data-mounted', 'true');
          expect(getComputedStyle(surface).opacity).toBe('1');
          expect(title).toBeVisible();
          expect(description).toBeVisible();
        });
        const background = getComputedStyle(surface).backgroundColor;
        for (const text of [title, description]) {
          const ratio = contrast(getComputedStyle(text).color, background);
          expect(ratio, `${theme} ${text.textContent}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
          console.info(`Toast ${theme} ${text.hasAttribute('data-title') ? 'title' : 'description'}: ${ratio.toFixed(2)}:1`);
        }
      };
      await userEvent.click(show);
      await check();
      const dismiss = canvas.getByRole('button', { name: 'Dismiss error' });
      dismiss.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(screen.queryByText(titleText)).toBeNull());
      // Leave a real error visible for the Storybook axe gate after play.
      await userEvent.click(show);
      await check();
    },
  };
}

// Keep contract tags statically indexable by the Storybook catalog.
export const ErrorContrastLight: Story = {
  ...contrastStory('light'),
  tags: ['contract'],
};
export const ErrorContrastDark: Story = {
  ...contrastStory('dark'),
  tags: ['contract'],
};


const notificationLocales = { en, ru, ko, de };

function NotificationLocaleDemo() {
  const { setLocale } = useI18n();
  return (
    <div className="flex flex-wrap gap-2">
      <Toaster id="locale-contract" closeButton />
      {Object.keys(notificationLocales).map((locale) => (
        <Button key={locale} onClick={() => setLocale(locale)}>{locale}</Button>
      ))}
      <Button onClick={() => toast('Synthetic notification', {
        id: 'locale-contract', toasterId: 'locale-contract', duration: Infinity,
      })}>Show notification</Button>
    </div>
  );
}

export const LocalizedAccessibility: Story = {
  tags: ['contract'],
  beforeEach: () => () => { toast.dismiss('locale-contract'); },
  render: () => (
    <I18nProvider locale="en" allTranslations={notificationLocales}>
      <NotificationLocaleDemo />
    </I18nProvider>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show notification' }));
    for (const [locale, translations] of Object.entries(notificationLocales)) {
      await userEvent.click(canvas.getByRole('button', { name: locale }));
      const { region, dismiss } = translations.ui.notifications;
      await waitFor(() => expect(canvas.getByRole('region', { name: region + ' alt+T' })).toBeInTheDocument());
      await waitFor(() => expect(screen.getByRole('button', { name: dismiss })).toBeVisible());
    }
    await userEvent.click(screen.getByRole('button', { name: de.ui.notifications.dismiss }));
    await waitFor(() => expect(screen.queryByText('Synthetic notification')).toBeNull());
  },
};
