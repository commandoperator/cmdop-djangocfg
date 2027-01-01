# @djangocfg/widget-chat

A chat surface for React: transcript, composer, tool calls, streaming markdown. It also carries the site assistant (`./assistant`) and the page tooling that lets a chat see and act on the page. Transport-agnostic: the host supplies an adapter, the package supplies everything a chat looks like.

```bash
pnpm add @djangocfg/widget-chat @djangocfg/ui-core
```

```css
@import "@djangocfg/widget-chat/styles";
```

```tsx
import { Chat } from '@djangocfg/widget-chat';

<Chat adapter={myAdapter} renderers={myRenderers} capabilities={{ tools, voice }} body={{ kind: 'packaged' }} />
```

A chat needs an adapter and a renderer per part type it draws: [getting started](@docs/getting-started.md) has the smallest working one.

Every capability is optional and absent means absent, never stubbed. `<Chat>` has seven props, and a new feature is a capability, a part type or a slot, never a prop ([concepts](@docs/concepts.md)). A file belongs in this package when a second product would have to write it again, unchanged.

The chat owns the store it creates: unmounting stops its active turn and drops queued prompts. A store supplied to `ChatProvider` remains caller-owned. The assistant session also cancels its reads and fences late callbacks; keep its subtree mounted for close/reopen and use a separate account/session lifetime key for sign-out or account replacement. See [session lifetime](@docs/assistant-session.md#lifetime-and-account-identity).

## Load the conversation when it is opened

Import the button and the frame as usual, and the conversation lazily: a page that nobody chats on then does not load it (since 0.1.102).

```tsx
import { AssistantFab, AssistantFrame } from '@djangocfg/widget-chat/assistant';

const Conversation = lazy(() => import('./conversation')); // the module of yours that renders AssistantChat

const [opened, setOpened] = useState(false); // becomes true at the first opening and stays true
{opened && <Suspense fallback={null}><Conversation /></Suspense>}
```

Keep it mounted after the first opening. A question from `askAssistant` before that is kept and sent once when the conversation is there.

With two assistants on a page, give each `AssistantHostProvider` a distinct `name`.
Keep its session and frame inside the provider. A button inherits that name, or you can choose the recipient with `to`.
For example, `askAssistant({ to: 'help', prompt: 'How can I change my plan?' })` opens only the help assistant.

## Fit the assistant panel to a host

Pass the panel look to the `AssistantFrame` that already owns the open state, labels and width. The same props reach the desktop column, floating window and phone sheet.

```tsx
import { AssistantFrame, type PanelLook } from '@djangocfg/widget-chat/assistant';

const panelLook = { header: 'host', tone: 'dark', density: 'compact' } satisfies PanelLook;

<AssistantFrame {...frameProps} {...panelLook}>{children}</AssistantFrame>
```

With `header="host"`, use the same height, background, text and border tokens as the site header. Define them on the document root for a single site-wide theme. A phone sheet renders under `body`. To theme one assistant separately, put the tokens on its actual panel using a host-specific heading or another hook that also reaches the sheet.

```css
:root {
  --panel-header-h: var(--site-header-height);
  --panel-header-bg: var(--site-header-background);
  --panel-header-fg: var(--site-header-foreground);
  --panel-header-border: var(--site-header-border);
}
```

The host supplies the four `--site-header-*` values above. `tone` accepts `inherit`, `light` or `dark`. The compact density uses 14 px transcript text with 21 px line height. The defaults are `header="own"`, `tone="inherit"` and `density="comfortable"`. [Panel look options](src/assistant/shell/panel/panel-look.ts)

## Docs

[`@docs/`](@docs/README.md) is organised by the reader's question:

| I want to | Start at |
|---|---|
| mount a chat | [getting started](@docs/getting-started.md), [concepts](@docs/concepts.md), [capabilities](@docs/capabilities.md), [subpaths](@docs/subpaths.md) |
| change how it behaves | [composer](@docs/composer.md), [attachments](@docs/attachments.md), [blocks](@docs/blocks.md), [media](@docs/media.md), [run block](@docs/run-block.md), [room](@docs/room.md), [phones](@docs/phones.md) |
| add a site assistant | [assistant](@docs/assistant.md) |
| put "Ask about this" on a card or a product page | [assistant shell](@docs/assistant-shell.md#a-button-that-asks-about-a-thing-on-the-page) |
| let the chat see the page | [page tooling](@docs/page-tooling.md) |
| fit the assistant to a host | [Header, tone and density](#fit-the-assistant-panel-to-a-host) |
| restyle, translate, test | [styling](@docs/styling.md), [i18n](@docs/i18n.md), [testing](@docs/testing.md) |

[`AGENTS.md`](AGENTS.md) answers a different question: what is easy to break.

## Verify

```bash
pnpm --filter @djangocfg/widget-chat check-types test
```
