# Changelog

## 0.4.54 - 2026-12-29

- **`McpAgents`: all that a settings page needs around "Connect your agent".** A sentence with the product's name (or the host's own), the button, a slot for the host's own part, up to three first questions, and the connected programs. The questions get their copy buttons once a program is connected and no line of the last ten minutes waits in the clipboard, which a copy would destroy. With a program connected the list stands above the questions. A program that connects while the page is open appears in the list by itself: asked for again when the window gets the focus back, and every 15 seconds for the ten minutes after a press.
- **`McpSetupButton` is one button.** "Connect your agent" at every width, with as many client marks as its own width takes (one in a menu 200 px wide, all four from 260 px). `size` is deprecated and does nothing. The accessible name is the visible words and then the product's name.
- **The copied line is a key for ten minutes, and the button now says so.** As long as the code lives, the text under it says that the line connects an agent to the person's account, once, and goes only into their own agent. After the ten minutes it says that the line no longer works. `used` takes these words away once an agent has connected; `McpAgents` sets it. What a press came to stands under the button and not in it; the button itself says "Copied" for a moment.
- `onLine` on `McpSetupButton`: a line is ready, copied or shown to copy by hand. The tooltip no longer runs out of the window. `useMcpConnections` has `refresh`, which asks again and keeps what is shown until there is an answer, and it no longer throws on a server that does not know the API's origin.
- Changed for a host that reads the dictionaries: `setup.button` is the short label, `setup.buttonShort` is gone, `setup.buttonLabel` carries `{name}`. New: `setup.codeNote`, `setup.codeEnded`, `agents`. The German setup words say "Sie" throughout.

## 0.4.53 - 2026-12-29

- No Arabic any more: 16 languages. An `ar` page gets English words; the layout still mirrors with `dir="rtl"`.

## 0.4.52 - 2026-12-28

- **`McpConnections`: the programs that a person connected, with Disconnect for each.** For a settings or security page. A program leaves the list only when the server has ended it. `describe` puts the project's words on a connection's `value`. Headless: `useMcpConnections`. Needs django-cfg 2.4.282.
- `McpConsentPage` takes the project's own fields as `children`, sends what was chosen as `choice`, and keeps Allow shut with `canAllow={false}`. A project that says no (`oauth_grant_terms`) is quoted, and the person can choose again.
- `McpSetupButton`: `choice`; `size="compact"` for a narrow menu; `onCopied({ code })`. The full pill wraps on a small screen.
- A signed-in person whose line has no one-time code reads that the agent will ask to sign in. It said "Copied" as if the code were there. When the project refuses the connection, nothing counts as copied and its reason shows.

## 0.4.51 - unreleased

- The consent page and the setup button renew an access token that has run out before they send it. Needs `@djangocfg/api` 2.1.768.

## 0.4.50 - 2026-12-08

- **Breaking: one setup pill and a consent route, no legacy.** `McpSetupButton` (Cloudflare-style pill, one line copied, project name from the server's `resource_name`, 17 locales) and `McpConsentPage` for the host route `/connect/mcp/authorize` (signed request in the fragment, guest → sign-in → back, no auto-approval). Removed: `McpConnect`, Quick connect, key access and renewal, the `/info/` panel, `mcpSettingsSection` and the key-carrying command builders. Needs django-cfg 2.4.186 and @djangocfg/layouts 2.1.696.
- **The setup pill connects a signed-in person at once (owner decision 6).** The press, and nothing before it, asks django-cfg's `POST /agent-setup/code` with the person's bearer; the copied line ends with `— setup code: XXXX-XXXX-XXXX`, which `prompt.md` exchanges for a token, so the agent needs no sign-in step. Signed out, or when the server refuses, the line has no code and the agent signs in with OAuth. The copy keeps the press's clipboard permission across the wait (`ClipboardItem` with a promise) and falls back to writing the finished line. New `tooltipSignedIn` (17 locales) says the press grants access. Headless helpers in `setup/setupCode.ts`: `setupCodeUrl`, `withSetupCode`, `fetchSetupCode`, `copyWhenReady`. Needs the django-cfg release with `/agent-setup/code`.

- Fixed `resolveMcpServer` for the current `@djangocfg/api` auth contract. The
  default endpoint now uses the public API origin (or browser same-origin)
  instead of the removed `auth.getBaseUrl()` method.

- "Quick connect" card on the Other-app screen: a Copy of a one-line request that points an agent at `<endpoint>/SKILL.md` (with a
  View link that opens it in a new tab), a Copy of `curl -fsSL '<endpoint>/install.sh' | sh`, and, once the key is ready, the same
  command with `MCP_API_KEY='<key>'` (key masked on screen, copied whole). The first two need no key and work in every auth state.
- New builders in `install.ts`: `skillUrl`, `installScriptUrl`, `installCommand`, `installCommandWithKey`, `skillPrompt`,
  `shellQuote`, `MCP_KEY_ENV`. Needs the server's `install.sh` and `SKILL.md` (django-cfg release with the skill endpoints).
- 10 new strings in `McpConnectCopy` (`quickTitle`, `quickLede`, `quickAgentTitle`, `quickAgentHint`, `quickAgentPrompt`,
  `quickCommandTitle`, `quickCommandHint`, `quickKeyTitle`, `quickKeyHint`, `view`), translated in all 17 locales.

- The panel asks the server for `<url>/info/` (with the user's key, once it is ready) and shows "This connector can": tool
  names with one-line descriptions, five rows and a fold for the rest (Other app and every app screen). Silent on any failure.
- `McpServer.info` (optional): `{ instructions, tools, resources, prompts }`. When present, `agentSetupPrompt` appends the
  server instructions and resource URIs, and `mcpServersConfig` adds `instructions` and `resources` as top-level keys beside
  `mcpServers`. Unchanged output when absent. Needs django-cfg with the extended `/info/`; older servers just show nothing.
- New exports: `fetchServerInfo`, `parseServerInfo`, `mcpInfoUrl`, types `McpServerInfo`, `McpInfoItem`, `McpInfoResource`.
- 3 new strings in `McpConnectCopy` (`canTitle`, `canMore`, `canLess`), translated in all 17 locales.
- A server on another host already works: `resolveMcpServer({ url })` uses the given URL as is.

## Next (after 0.4.15, not published)

- Grouped by app. Home is one tile per app (Claude, ChatGPT, Codex, Gemini, Notion, Perplexity, Cursor, VS Code, LM Studio,
  Goose) plus "Other app"; the "Code editor or terminal" tile and its list are gone. Opening an app shows each way to connect it,
  so Claude holds both the web/desktop connector and Claude Code, and Codex appears once. No new strings.
- Breaking for `initialView`: the views are now `{ kind: 'home' }`, `{ kind: 'brand', id }` (`claude`, `chatgpt`, `codex`,
  `gemini`, `notion`, `perplexity`, `cursor`, `vscode`, `lm-studio`, `goose`) and `{ kind: 'manual' }`. `group` and `client` are removed.
  `SECTIONS`, `HOME_CLIENT_IDS` and `GROUP_CLIENT_IDS` are replaced by `BRANDS` and `VARIANTS` (internal, not exported from the package).
  `groupCode` stays in `McpConnectCopy` as deprecated and is no longer rendered.

- `McpSettingsSection.id` is the literal `'mcp'` (was `string`), so `defineSettingsSections([mcpSettingsSection()])` in `@djangocfg/layouts` keeps it in the section-id union. No runtime change. Layouts' `mcpSidebarItem`/`mcpSidebarGroup` match the section by this id.
- New rows: Notion and Perplexity (OAuth by URL), Gemini CLI (command), LM Studio (deeplink), Goose (deeplink,
  OAuth). Notion needs django-cfg with the Notion callback allowlisted (the release after 2.3.368).
- "Other client" is now inside a collapsed "Manual setup" block: ordered steps and a Copy button per field (MCP
  server URL, Name, Authentication, API key header name, key), plus the whole `mcpServers` JSON.
- New builders: `geminiCliCommand`, `lmStudioInstallUrl`, `gooseInstallUrl`, `manualFields`, `PERPLEXITY_PLUGINS_URL`.
- 36 new strings in `McpConnectCopy`; `groupApps` and `groupManual` are deprecated and no longer rendered (all 17 locales), `ManualField` type. No new dependencies.

## 0.4.5

- The consent page shows "Sends the result to <host>" and the client name read from the server-signed
  `request` (display only; approve still verifies it). Needs django-cfg 2.3.356+; older servers fall back to
  the query's `client`. New `consent.sendsTo` string in all 17 locales; `readSignedRequest` in `consentTicket`.

## 0.4.0

- The MCP key is the user's django-cfg API key. Without `loadKey`, a signed-in
  user's key is revealed through `@djangocfg/api` (`useApiKey`, over the
  generated `cfg/accounts/api-key` hooks). Base URL and auth are the host's.
- "Renew access" (confirm, then the generated regenerate mutation): the new key
  replaces the shown one; "Last renewed" comes from `reissued_at`. Shown only
  for the django-cfg key (no `loadKey`, no `createKey`).
- Breaking: the `manage` prop and `McpManageOptions` are removed, with
  `src/manage/api.ts` (the hand-written fetch) and `useManage`. `loadKey` is now
  optional. `createKey`, `keysUrl`, `footer` and the consent `ticket` stay.
- `McpCopy.manage` is now `McpCopy.renew` (the Renew access strings) and dropped `loading` and `newKey`; `renewedAnnounce` reworded.
  All 17 locales.

## 0.3.0

- The manage section is now one control, "Renew access": confirm, then
  `POST {url}/access/renew` disconnects every assistant and returns one new key
  (shown once; the panel's commands switch to it). "Last renewed" comes from
  `GET {url}/access`; a 404 hides the section.
- The `manage` prop keeps its shape; `scopeLabels` is ignored.
- Without a `createKey`, the widget now mints keys through `POST access/renew`
  (was `POST keys`).
- Removed: keys list, connections list, usage line, "Revoke all", the exported
  `useManage` and the `ManageKey`, `ManageConnection`, `ManageUsage` types.
- `McpCopy.manage` shrank to 10 strings, translated in all 17 locales.

## 0.2.1

Earlier releases: see git history.
