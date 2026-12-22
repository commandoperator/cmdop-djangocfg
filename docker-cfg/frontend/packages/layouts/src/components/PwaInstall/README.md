# PwaInstall: offer to install the site as an app

```tsx
<BaseApp project="Acme" pwaInstall>                                        // the defaults
<BaseApp project="Acme" pwaInstall={{ hideOn: ['/checkout'] }}>            // tuned
```

Off until a project sets it. It needs `app/manifest.ts` and icons, and no API. Without a manifest nothing is shown.

> Not tried on a real iPhone or Android phone yet (2026-12-22). Try it on one before you switch it on.

## What the visitor sees

| Where | What |
|---|---|
| Android, and Chrome or Edge on a computer | Install, which opens the browser's own dialog |
| iPhone, iPad | "How to", which opens the three steps (Apple gives a page no way to do it) |
| Inside Telegram, Instagram and other apps | "How to": open the page in Safari or Chrome |
| Other browsers, or already installed | nothing |

On a phone it is a **bar** at the bottom edge, from 768px a **card** in the start corner.

## When

From the second visit, after 8 seconds on the page. Closed means silence for 14 days, the third time for good; "Don't
show again" at once for good. It returns after an uninstall, when the browser says that the app is gone. Nothing for
crawlers. It waits while the language card or Google's prompt is on screen (the prompt that the browser itself draws,
FedCM, cannot be seen by a page).

`?install-prompt=1` shows it at once, whatever was answered before.

## Settings

`variant` (`auto`, `bar`, `card`), `name`, `icon`, `minVisits` 2, `delayMs` 8000, `cooldownDays` 14, `desktop` true,
`allowNever` true, `offsetBottom`, `hideOn`, `messages`, `onEvent`. The types say what each does.

- **The site has a bottom bar of its own:** `offsetBottom: '3.5rem'`.
- **A fixed button of yours at the bottom:** add `var(--pwa-install-h, 0px)` to its distance. The assistant's button and
  the toasts do.
- **Not now:** `useEffect(() => (inCall ? pausePwaInstall() : undefined), [inCall])`. It comes afterwards.
- **Events:** `shown`, `accepted`, `declined`, `dismissed`, `never`, `installed` go to the analytics of `BaseApp` as
  `pwa_install_<event>`, or to your `onEvent`.

## In a menu

`<PwaInstallButton />` shows only where an install is possible and waits for nothing. `usePwaInstall()` gives the decision
for your own look: `{ route, canInstall, install, pause }`.

## Files

`decide.ts` the rules (pure), `store.ts` the browser's event and the answers (`cfg.ui.pwa_install`), `PwaInstall.tsx` when,
`PwaInstallView.tsx` the looks, `i18n/` 17 languages. `PwaInstallCapture` is an inline script: the browser fires its event
once, often before React.
