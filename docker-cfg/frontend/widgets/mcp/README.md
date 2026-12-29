# @djangocfg/widget-mcp

Connect a person's own AI agent to the project's MCP server: one button, the block around it for a settings page, the list of
connected programs, and the OAuth consent page. Copying a line does not prove a connection; test a safe read from the agent.

- **One press copies one line.** The person pastes it into their agent, which reads the server's setup instructions and connects.
- **Signed in, the line carries a one-time code** (ten minutes, one use), so the agent arrives connected. Signed out, the agent
  signs in with OAuth.
- **No key is shown or copied.**
- **16 locales.** The widget follows the active `@djangocfg/i18n` locale; `locale` overrides it.

Source-shipped, no build step.

## Install

```bash
pnpm add @djangocfg/widget-mcp
```

The host needs `BaseApp` with `auth` enabled (for `useAuth`) and the Tailwind `@source` over `widgets/*/src/**`, which every
django-cfg host already has.

## `McpAgents`: for a settings page

```tsx
import { McpAgents } from '@djangocfg/widget-mcp';

<h1>Your agent</h1>
<McpAgents
  questions={['What is due this week?', 'Write a short report on yesterday.']}
  describe={({ value }) => projectWords(value)}
/>;
```

From top to bottom: a sentence that says what this is and whose, the button, the host's own part, the first questions, the
connected programs. With at least one program connected the list stands above the questions. There is no heading: that is the page's.
The questions have copy buttons only once a program is connected, and not while a line made here waits to be pasted (ten minutes, or
until a new program connects): copying a question would throw the line out of the clipboard. The list shows a program that connected while the page was open: it is
asked for again when the window gets the focus back, and every 15 seconds for ten minutes after a press. A guest gets no list.

| Prop | What |
|---|---|
| `server` | Optional. `url` defaults to the API host + `/mcp/`. The name shown is the server's own (`resource_name`); `name` overrides it. |
| `about` | The host's own sentence in place of ours. |
| `questions` | What to ask the agent first, in the host's words. The first three are shown; copy buttons come once a program is connected. |
| `children` | The host's own part, between the button and the questions. |
| `describe` | The project's words for a connection's `value`. |
| `choice`, `onCopied`, `promptUrl` | As on `McpSetupButton`. |
| `locale`, `className` | |

The list needs django-cfg 2.4.282.

## `McpSetupButton`: the button alone

```tsx
<McpSetupButton />
```

It says "Connect your agent" at every width and shows as many of the clients' marks as fit its own box: one in a menu 200 px wide,
all four from 260 px. In a row that gives it no width it asks for 18rem. It centres itself; `className="items-start text-start"`
puts it at the start.

What came of the press stands under it. While the copied line carries a live code, that says that the line connects an agent to the
person's account, works once and for ten minutes, and goes only into their own agent; after the ten minutes, that it no longer works. The other cases: copied with no code (the agent
will ask to sign in), the project said no (its reason), the browser refused to copy (the line, to copy by hand).

| Prop | What |
|---|---|
| `server`, `promptUrl` | The MCP server, and where the agent reads the setup instructions (default: `<MCP origin>/agent-setup/prompt.md`). |
| `choice` | What the connection is for, for the project's `oauth_grant_terms`. |
| `onCopied` | After a line reached the clipboard, with `{ code }`. |
| `onLine` | A line is ready, copied or not: from now on an agent may connect. |
| `used` | An agent has connected with the line: the words about its code go. `McpAgents` sets it by itself. |
| `onDismiss` | Shows a close button; the host decides what hiding means. |
| `size` | Deprecated, does nothing. |

## `McpConnections`: the list alone

The programs that a person connected, with Disconnect for each, for a security page. Takes `server`, `describe`, `locale`,
`className`. Headless: `useMcpConnections` (`state`, `reload`, `refresh`, `disconnect`).

## `McpConsentPage`: approving an agent

```tsx
// app/[locale]/(pages)/connect/mcp/authorize/page.tsx
export default function Page() { return <McpConsentPage />; }
```

django-cfg sends the person to `<site_url>/connect/mcp/authorize#request=…`. The page sends a guest to sign in and back, and asks
Allow or Cancel; nothing is decided without a press. A project puts its own fields in as `children`, hands over what was chosen as
`choice` and keeps Allow shut with `canAllow={false}`.

## Exports

| Path | What |
|---|---|
| `.` | The four components above and their hooks, `useMcpCopy`, `MCP_DICTIONARIES`, the marks, the server helpers |
| `./install` | `MCP_KEY_HEADER`, `normalizeMcpEndpoint`, the type `McpServer`; no React |
| `./marks` | The marks only: `ClaudeIcon`, `ClaudeColorIcon`, `OpenAIIcon`, `CodexIcon`, `CursorIcon`, `VSCodeIcon`. Plain SVG, server-safe. |

## Docs

- [`@docs/`](@docs/README.md); mounting is in [`04-mounting-it.md`](@docs/04-mounting-it.md).
- Storybook: `Widgets/Mcp/Agents`, `Widgets/Mcp/Setup`, `Widgets/Mcp/Connections` and the consent stories.
- The server side, and what each assistant does after Allow:
  [`connect-assistants`](../../../../django-cfg/src/django_cfg/modules/django_mcp/@docs/connect-assistants.md).
- [`AGENTS.md`](AGENTS.md) lists what is easy to break.
