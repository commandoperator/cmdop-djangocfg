# Changelog

## [0.1.118] - 2027-01-01

- A question now opens one assistant and shares its subject only with that conversation. When a page mounts several assistants, give each `AssistantHostProvider` a distinct `name`. Use `to` on `AskAssistantButton` or in `askAssistant({ to, prompt })`. Duplicate names block delivery.
- A button with a prompt to send waits for a fresh press once the page is ready. Opening a topic and suggesting a draft still work on an early press.

## [0.1.115] - 2026-12-30

- `AskAssistantButton` pressed before the page is awake opens the assistant once it is, where the page has `EarlyPress` (`BaseApp` of `@djangocfg/layouts`). With `send` it is left to the person: no question goes out by a script. Nothing to do.

## [0.1.114] - 2026-12-30

- **The assistant's own words come in the page's language and not in sixteen**, about 16 KB of compressed scripts less on a page that has the assistant in its shell, closed or not. `AssistantFrame` and `AssistantFab` put them into the page as a JSON block; without them (an `AskAssistantButton` on a card) the server's text stays until its file is here. Nothing to do. `ASSISTANT_DICTIONARIES` is still exported and brings all languages to whoever imports it into a page.
- Needs `@djangocfg/i18n` of the same release (`createWords`).

## [0.1.113] - 2026-12-29

- **The chat shows what the agent does and where it goes**, in one line in the place of "Thinking": "Reading example.com…", then "Read example.com +2 · 8s", which opens into the list. On by default in `AssistantChat`; it needs a server that sends steps (django-cfg, coming), and without one the chat is as before.
  - `steps={false}` switches it off, `steps={{ labels: { find_order: 'Looking up your order' } }}` gives your tools your words.
  - A chat with its own `tool`, `reasoning` or `run` renderer keeps it and gets nothing new, unless it sets `steps`.
  - "Read" stands only over a page whose text came. A page that did not open is named ("not read: shop.example"); if nothing opened, a sentence under the answer says so. A change that failed is named ("Not done: ...").
  - The same line after a reload: the thread kit and the visitor's chat keep `trace`.
- **Changed for a chat where the server already sends steps** (a `trace_level`): the line takes the place of the tool cards and of the words of a thought. `steps={{ showReasoningText: true }}` shows those words in the list, `steps={false}` brings the cards back.
- Run block (`createRunRenderer`): the live line counts no tools; the list leaves out model requests and usage unless `usage: true`; a stopped run no longer opens itself; a verb is not guessed from a tool's name any more, so give the tool a `role` or a label.
- A model request or a usage line no longer ends "Thinking" or opens an empty "Worked" block under the answer, and "Thinking" is in the reader's language.
- **An answer that may repeat a web page is drawn as with `untrustedContent`**, by itself, when the server says so (the frame `untrusted_content`, live and after a reload, for visitors too): no titles are looked up for its links, a labelled link names its site. Only that answer; the prop still covers all of them.
- **No gap behind a link any more** ("Services      ."): the copy button kept its room, 44 px in many projects, while it was invisible. It comes over the next words when the link is hovered or reached by Tab. A long labelled link now breaks over lines like the text around it. On touch the button stands beside the link, smaller.
- Stop closes the step it stopped. It read as running for as long as the transcript lived.
- "Thinking" stands a little higher and no longer moves down (by up to 44 px) when the answer opens.
- New: `StepMeta.place`, `TransportConfig.steps`, `SendInput.steps`, `UnopenedNote`, `askForSteps`, `NOT_OPENED`, the token `--chat-warning`.

## [0.1.112] - 2026-12-29

- **Pictures come from the page's own origin only, unless the host names others**: `<AssistantChat pictureOrigins={['https://cdn.example.com']}>`. This is the default now, for every chat, and one rule for pictures in the text, cards, comparisons, media blocks with their posters, and link previews.
  - In the text a picture of another site is a link that says where it leads. A card or a media block leaves it out. In development the console names the origin that was refused.
  - **To do: if your cards or answers show pictures from a CDN, name its origin**, or they stay empty. Cards that your own `objects.resolve` returns, and files that people attach, need nothing.
  - `untrustedContent` stays the switch for a chat that reads what strangers wrote: it also shows where labelled links lead and looks up no link title.
- New: `<AssistantChat composer={{ placeholder: 'Ask about this order' }}>`, the hint in the empty field.
- A question block without a question no longer leaves a gap above its choices.
- `capabilities={{ voice: true }}` on `AssistantChat` is the chat's own dictation, the same as leaving it out. Forced through the types it was taken for an engine of the host's own: the microphone did nothing, and the server's dictation was off.

## [0.1.111] - 2026-12-29

- **Dictation finds the language by itself**, where the server writes recordings down (`status/` answers `dictation: true`, `ChatConfig(dictation=True)`). Nothing to do in a host that uses the thread kit or the visitor transport; without the server, or when it answers 404 or 503, the browser listens as before, in the new row (below).
  - The server hears a person until the same language is confirmed three times: a sure answer is one confirmation, speech of 10 s or more two, what was typed in this chat one at most. From then on the browser listens in that language, with live words. Another sure language begins the count again.
  - **One row for all of it.** While somebody dictates, also with live words, the composer's bottom row holds Cancel, the level and the time, and Done exactly where Send stands; then the same button waits while the text is written down. Only a failure takes a line above the field, with Retry (the recording is kept) and close.
  - **Enter is Done and Escape is Cancel, and neither sends.** Before, Enter stopped a dictation and sent it, and Escape kept the text. For 400 ms after a dictation Send does not answer, so a double tap sends nothing unread.
  - A recording is at most a minute. Its text goes to the caret.
  - The language menu has "Auto" ("Auto: Русский" once known). After a dictation its button says the language, and opens on "Find the language again" and the likely ones: another language, and the recording is written down again. After two texts that were thrown away the button is lit.
  - A `voice` of the host's own gets the same row.
  - The microphone is there in a browser without speech recognition, and on a touch device, whose keyboard dictates only in its own language.
- New: `ChatTransport.dictation`, `TransportConfig.dictationUrl` and `beforeDictation`, `VoiceCapability.recorded`, `writing` and `touch`, `ChatComposer listening`, `nextDictation` in `./core`, `mockMicrophone` and `mockServerDictation` in `./testing`.

## [0.1.110] - 2026-12-29

- When the conversation does not load and `status/` says that the chat cannot answer, the notice is `closed` with the contact button, whichever comes first. It was `notLoaded`, with Retry and no way to a person.
- No Arabic any more: 16 languages. An `ar` page gets English words; the layout still mirrors with `dir="rtl"`.

## [0.1.109] - 2026-12-29

- **`<AssistantChat untrustedContent>`** for a chat whose tools read what strangers wrote (letters, reviews, web pages): a picture of another site in an answer is a link and is not fetched, a labelled link says where it leads, no link title is looked up. Off by default.
- Buttons under an answer take words and addresses per language (`labels`, `hrefs`, `notes`; django-cfg 2.4.290) and show the page's.
- `useSession` gives `conversationId`, the conversation on the server from the first send on. `thread.session` stays the one the transcript was loaded from. Drop a wrapper around `storage` that caught it.
- The chip with the page's name comes back when Suspense hides the page and shows it again.

## [0.1.108] - 2026-12-29

- **A chat that cannot answer says so when it opens**: sorry, and the button to the site's contact page (`AssistantChat contact`), before anybody writes a question. New notice `closed`, asked from the server (`GET <mount>/status/`, django-cfg 2.4.289; an older one reads as working). The field stays open: a question asked all the same is tried, and an answer takes the line away.
- Plainer words when the chat is unavailable, in 17 languages, with "write to us" beside the contact button.
- **A conversation that does not load is no dead end.** It is read again quietly, twice; then the chat opens empty with a line and Retry (notice `notLoaded`). `thread.kind: 'error'` is not given any more. The remembered conversation is kept for the next visit.
- A 404 that a generated client throws (`statusCode`, `status`, `response.status`) means "gone", like a returned one. Drop your own mapping around `load`.

## [0.1.107] - 2026-12-29

- **A card stays where it stood after a reload.** `StoredPart.text_offset` (django-cfg 2.4.287) says how much of the text came before the card, and `fromStored` cuts the text there. Without it the cards follow the text, as before. A host with its own history mapping passes `text_offset` on.

## [0.1.106] - 2026-12-28

- **Buttons under an answer**: a tool sends `actions` (django-cfg 2.4.286, `actions_payload`), one to three links with the site's own words, and the chat draws them as real buttons when the answer is complete. On a phone the chat steps aside when the page opens. For a site whose assistant leads somewhere: an order, a request, a page of the docs.

## [0.1.105] - 2026-12-28

- **Code stays as it is in a page that the browser translates.** What stands in `<code>`, `<pre>` and `<kbd>` says `translate="no"`: names of fields, commands, paths.

## [0.1.101] - 2026-12-25

- **The site's analytics hears of the assistant**: `assistant_opened`, `assistant_started` (the first message of a conversation), `generate_lead` (a new contact) and `assistant_request_sent`, all with `source: 'assistant'` and never a word of what was written. Needs `@djangocfg/analytics` on the page, which `BaseApp` brings. If your project already sends `generate_lead` for this form, remove yours.

## [0.1.100] - 2026-12-24

- **A diagram in an answer no longer asks Google for a font** (`@djangocfg/widget-media` 0.1.59). Its text now has the font of the page.

## [0.1.99] - 2026-12-24

- **The assistant links only to pages that exist.** `useSession({ sitePages: ['/pricing', { path: '/catalog/*', title: 'Catalog' }, '/help/**'] })`: the model is told the list (django-cfg 2.4.247), and a link in an answer to any other path of the app is drawn as its words, so nobody clicks into a 404. Without the list nothing changes.
- **A page tells the assistant its facts.** `<main data-ai-context={JSON.stringify({ price: '12 900 EUR', status: 'for sale' })}>` goes with the page: a flat object of words, numbers and yes/no, ids and keys left out. Public text only.

## [0.1.98] - 2026-12-24

- **An account that may not write here is told so.** django-cfg 2.4.246 answers such a send with 403 `forbidden`; the chat says "This account can't use this chat." in 17 languages. It used to ask a signed-in person to sign in. `RejectCode` has the new word `forbidden`: a map of your own over every code needs it too.

## [0.1.97] - 2026-12-23

- **An answer whose action failed says so.** A model sometimes writes "your request is sent" when it was not. django-cfg 2.4.244 adds a `not_done` payload to such an answer, and the chat draws "Not done: Viewing request" under it, or "Not certain whether it was done" after a timeout, live and after a reload, in 17 languages. Nothing to declare; `dataRenderers={{ not_done }}` draws it your way.

## [0.1.96] - 2026-12-23

- **Lists in an answer show their numbers and bullets.** They were indented and bare in every app whose Tailwind does not scan `streamdown`. Only lists of an answer are concerned, not a `<ul>` of a card.
- `AssistantChat contact` without `notice` is said in the console in development: the link stands in the notice line, so it needs `notice={session.notice}`.

## [0.1.95] - 2026-12-23

- **A guest is invited to sign in, quietly.** `<AssistantChat guestInvite />` for a public chat: after three answers one line stands above the field, "Sign in to keep this conversation.", with a "Sign in" button and ×. In 17 languages, or your own `text`; `after` and `onSignIn` to taste. Off by default. Never shown to a signed-in reader, never in place of an answer, quiet for 30 days after ×. Use it with `useVisitorClaim`, which moves the conversation to the account.

## [0.1.94] - 2026-12-23

- **A spent day is not "Try again".** An answer that ends in `error {code: "unavailable", retryable: false}` (django-cfg 2.4.242: the daily budget is spent, the provider's account is refused) says "The assistant is resting. Try again later.", as a refused send does. `SessionCopy.messages.streamError` gets `retryable` as its third argument; your own two-argument function keeps working.
- **A way to a person meanwhile.** `<AssistantChat contact={{ href: '/contact' }} />` puts a "Contact us" link above the field while the assistant cannot answer, in 17 languages. Give it wherever the site has such a page. `Session.notice` can now be `unavailable` too: a host that draws notices itself should know the word.

## [0.1.93] - 2026-12-23

- **"Ask about this" for cards and product pages.** `<AskAssistantButton subject={{ label, kind, context }} prompt send />` opens the assistant on a thing: it stands above the field, goes to the model with every turn and ends with ×, with another subject or on another page. In 17 languages. For a button of your own: `askAssistant({ subject, prompt, send })`.
- `askAssistant` opens the assistant by itself where `AssistantFrame` has `onOpenChange`. A host that opened it beside the call may drop that line; doing both does no harm.
- A question sent from outside no longer throws away what the person had written and not sent.

## [0.1.92] - 2026-12-23

- `useVisitorClaim`, `claimVisitorThread`, `submitLead` and `sendRequest`: `getToken` may answer with a promise. Pass `auth.freshToken` (`@djangocfg/api` 2.1.768), so a token that has run out is renewed. When the renewal cannot reach the API, the visitor's conversation stays for the next load.

## [0.1.91] - 2026-12-23

- **An answer survives a page reload.** A thread opened while its last answer is still being written (a reload, a language switch, another session) goes on with it: the text grows from where it was stored, the composer waits, Stop stops it on the server. Before, it was drawn as interrupted and never grew, and a new question met 409 `busy`. A transport without `attach` reads the thread until the answer is there.
  - It needs the server to keep writing: `ChatKind(detach=True)`. With `detach=False` a reload still cancels the answer.
  - Own adapters: `ChatAdapter.followMessage` is optional; without it nothing changes. `sendFeedbackTurn` and `createStreamAdapter` are exported as before.

## [0.1.90] - 2026-12-22

- **A request the assistant writes and the person sends** (django-cfg after 2.4.231, `offer_request`). The card `request_confirm` shows the exact text, who gets it, the masked contact of the account and Send; it asks for an email or a phone only when the account has none. Wire it like the form, 17 languages:
  `dataRenderers={{ request_confirm: requestConfirmRenderer((requestId, body) => sendRequest({ ...api, threadId, requestId, body })) }}`

## [0.1.89] - 2026-12-22

- **The assistant's round button stays above the install bar** (`BaseApp pwaInstall`): it adds `--pwa-install-h` to its distance from the bottom. Without the bar nothing changes.

## [0.1.88] - 2026-12-22

- **`tablet="sheet"`: the full-screen sheet no longer comes back by itself after a reload.** `AssistantFrame` closes it, so no host has to pass `restoreFrom: 1280`. The column and the floating window come back as before.
- **`request_human`: the consent in the page's language.** The card reads `consent.texts` (django-cfg after 2.4.228) and sends back `consent_language` and `page`, the path without its query. Without `texts` nothing changes.

## [0.1.87] - 2026-12-22

- **The assistant panel stays open across a reload, by default.** `createAssistantUi()` without `storage` now remembers in the browser: `open` for the tab (sessionStorage; a new tab starts closed), `width` for good (localStorage). `name` separates two assistants of one origin, `storage: false` turns it off, a host's own `storage` works as before.
  - A host that keeps `docked` in its own `useState` has to change once: `const ui = createAssistantUi()` at module level, `ui.useRestore()` in the shell, `docked={open}` from `ui.useUi()`.
  - The floating window (768 to 1280 px) comes back after a reload too, also in hosts that already used `createAssistantUi`: `restoreFrom` is 768 by default (was 1280). A phone's full-screen sheet still starts closed. A host with `tablet="sheet"` passes `restoreFrom: 1280`. `defaultOpen` still waits for 1280.
  - The restored panel stands there at once, without the opening animation, and does not take the caret from the page.

## [0.1.86] - 2026-12-19

- **Stop stops the answer on the server; a lost stream picks up where it broke.** With `createChatTransport` (the django-cfg kit) nothing changes for a host:
  - Stop (and sending a queued prompt now) also posts `.../messages/<id>/cancel/`, so the answer is stored `cancelled` with what it had said, instead of running on unseen and costing tokens. Leaving the chat or unmounting still only closes the connection: that answer finishes and is there on return.
  - A stream lost after the answer began (silence past 45 s, a dropped connection) is followed again from storage: `GET .../messages/<id>/stream/?after=&text_offset=` with `Last-Event-ID`, after 1, 2 and 4 s, into the same message. Only when that fails, or the answer was cancelled, is the turn `interrupted` and the thread reconciled as before.
  - Server: the kit's `.../messages/<id>/stream/` and `.../messages/<id>/cancel/` routes (django-cfg has served them since before 2.4.223). An older server answers 404: the stream is reconciled as before, and Stop only closes the connection.
  - Transport: `ChatTransport` gains optional `attach` and `cancel`; `createTransport` gains `attachUrl` and `cancelUrl`; `SendInput.onEventId` hears the SSE `id:`. A custom transport without them behaves as before. Adapter option `resumeDelaysMs` (`[]` never resumes). Core: `stoppedByUser()` / `isStoppedByUser()`, the abort reason the store gives a user's stop.

## [0.1.85] - 2026-12-15

- **`AssistantFrame` takes `placement`.** `'column' | 'window' | 'sheet'` decides where the open assistant lives instead of the window width (`dockFrom` is then ignored; a phone under 768 px still gets the sheet). Made for a layout arbiter: `placement={placementForPanelMode(usePanel('chat').mode)}` with `docked={chat.wanted}`, so a host no longer fakes it with `dockFrom={0}` / a huge `dockFrom`. New exports `placementForPanelMode`, `frameSurface`, `AssistantPlacement`. Without `placement` nothing changes.

## [0.1.84] - 2026-12-09

- **A public chat asks for sign-in as soon as guests are out.** `AssistantFrame` / `ChatDock` take `guestAccess={{ baseUrl, mount, store }}` (the visitor connection). For a guest the frame asks `GET <mount>/visitor/` when it opens (django-cfg 2.4.203+); when the visitors' budget of the day is spent it shows the sign-in view at once (the `lock` options: your words, your `onSignIn`, or your `content` block), new copy `guestClosedTitle` / `guestClosedBody` in 17 locales. A `sign_in_required` refusal mid-chat closes it too: `signInOnRefusal` now calls `closeGuestChat`, and its default opener uses the layouts `AuthDialog` only when one is mounted (before, with none mounted it did nothing and its promise never settled). Signed-in readers are never gated; an older server reads as open. New exports: `GuestGate`, `closeGuestChat`, `reopenGuestChat`, `useGuestAccess`, `useGuestAccessCheck`, `fetchGuestAccess`, `readGuestAccess`.

## [0.1.83] - 2026-12-09

- **`./core` and `./wire` ship built JS, so plain Node can import them.** Node never strips types under `node_modules`, so `node --test` (or any script without a bundler) failed with `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` on `@djangocfg/widget-chat/core`. Both entries now have an `import`/`default` condition pointing at `dist/core.mjs` / `dist/wire.mjs` (ESM, built with tsup at publish); `types` still points at the sources. Both are framework-free; `@djangocfg/*` stays external. Every other entry is unchanged TypeScript source for bundlers.

## [0.1.82] - 2026-12-09

- **`breakdown`: a calculation as lines and a total (an order total, a quote, a mortgage).** A tool sends `ui_payload` kind `breakdown`: `{ title, currency, total, lines: { label, amount, note? }[], note?, more? }`. The chat draws one card with no host code:
  - the lines, label on the left and amount on the right in tabular figures, with an optional note under the label;
  - a rule, then the total in bold. The total is drawn as the tool sent it; the widget never re-adds the lines;
  - a negative amount (a discount) with a real minus sign;
  - a footnote, and `more` opening the full calculator in place. `href` is accepted as `more.href`.

  Amounts go through `capabilities.objects.formatPrice`, like object prices. `readBreakdown` and `amountText` are in `@djangocfg/widget-chat/core`. Python: `breakdown_payload` and `BreakdownLine` in django-cfg `django_llm.agent.chat.objects`. `OBJECT_KINDS` now includes `breakdown`. 17 locales.

## [0.1.81] - 2026-12-09

- **`compare`: two to four objects side by side.** A tool sends `ui_payload` kind `compare`: `{ title?, items | ids (2-4), rows: { label, values, better?, numbers? }[], more? }`. The chat draws a table with no host code:
  - the heads are the objects (photo, name, price) and are links, like the rows of `objects`;
  - the label column stays in place while a narrow chat column scrolls sideways (RTL too);
  - `better: "low" | "high"` with `numbers` marks the best value of a row in bold with a check mark and a hidden "best". A `null` value is drawn "—" and never wins, and neither does an object no longer available;
  - `ids` resolve through `capabilities.objects.resolve(ids, "compare")` with the same cache. An id the host leaves out keeps its column, muted, as "No longer available". A failed resolve draws one line.

  `readCompare` and `bestColumns` are in `@djangocfg/widget-chat/core`. Python: `compare_payload` and `CompareRow` in django-cfg `django_llm.agent.chat.objects`, checked against the same fixture. `OBJECT_KINDS` now includes `compare`, so `useSession` lets it through. 17 locales.

## [0.1.80] - 2026-12-09

- **An object the host no longer returns keeps its place.** With `ids`, an id that `capabilities.objects.resolve` leaves out (sold, unpublished, revoked) draws one muted "No longer available" line where its row was. Before, it was dropped silently. A rejected `resolve` draws one "Couldn't load this list" line for the block, not nothing. 17 locales. To show a delisted object with its data instead, return the card with a `badge` (`{ label: "Delisted", tone: "warn" }`).
- **Resolved lists are reused.** Redrawing a thread or reopening the panel no longer calls `resolve` again for the same ids. Results are kept per resolve function for `capabilities.objects.cacheMs` (default 5 minutes, `0` asks every time), and the same request in flight is shared. A failure is not kept. Memoize `resolve` (and `formatPrice`) with `useCallback`; a new function, for example for another signed-in user, starts an empty cache. `resolveCached` and `OBJECTS_CACHE_MS` are exported from `@djangocfg/widget-chat/core` (asked by CarAPIS).

## [0.1.79] - 2026-12-08

- **Object rows in a reply, with no host code.** A tool sends `ui_payload` kind `object` (one `ObjectCard`) or `objects` (`{ title?, items | ids, more? }`), and the chat draws compact rows (72-88 px):
  - a square thumbnail, or a plain tile without a usable photo;
  - the title with a badge, the subtitle, up to three facts joined with " · ", and the price;
  - at most five rows, then "Show all" (`more.href`).

  The whole row is one link: a path of the site opens in place through the router, another site in a new tab. Thumbnails pass the media source gate (https, `data:image/`, or the media capability's same-origin prefixes). A host can still draw the kinds itself through `dataRenderers`.
- **`ids` instead of frozen items.** A stored thread drawn again shows today's data: `capabilities.objects.resolve(ids, kind)` runs at draw time, and an id it does not return is not drawn. Rows show a skeleton while it loads. Without a resolver, `ids` draw nothing.
- **Prices in the site's currency.** The order is `capabilities.objects.formatPrice(price)`, then `price.text`, then `Intl` in the reader's language. `usd` is shown small beside another currency. `period` adds "/mo" or "/yr". A missing or zero price draws no price; say "Price on request" with a `badge`.
- The parsers drop malformed cards. They are `readObjects` and `readObjectCard` in `@djangocfg/widget-chat/core`; the Python models in django-cfg (`django_llm.agent.chat.objects`) are checked against the same fixture. `useSession` lets `object` and `objects` through with the package's other kinds.
- Docs: a host that wraps `session.adapter` carries the page share over with `attachPageShare`, or the page chip does not draw (found by CarAPIS).

## [0.1.78] - 2026-12-08

- **A hidden `h1` is no longer the page's heading.** `_page.heading` (and the chip) skipped only headings inside the chat. A hidden one (a framework placeholder such as Storybook's "No Preview", a mobile-only or sr-only title) was taken first.
- **The user sees which page the assistant sees, and can stop it.** A chip above the composer shows the page's icon and name: the `data-ai-subject-label` it declares, else its main heading, else its title. Its × ("Don't share this page") stops `_page` for that path. The chip then reads "This page is not shared" with Share.
  - The mute is kept for the tab (sessionStorage, the newest 50 paths), so going back or reloading does not share the page again. Other paths are shared as before.
  - The chip uses the same rule the adapter sends with (`pageToAdd`). It shows nothing when `sendPage` is `false`, when the host's function drops the page, when the host puts its own `_page` in `getContext`, or after an older server refused `_page`.
  - It follows client-side navigation, and draws nothing on the server or on the first client render.
  - **A host's own page data must follow the ×.** `isPageShared()` (read in `getContext`, at send time) and `usePageShared()` (for rendering) (from `@djangocfg/widget-chat/assistant`, like `useSession`) say whether the open page is shared. While it is `false`, send a neutral scope instead of the page's id and filters, or the assistant still answers about "this car". Asked by CarAPIS.
  - On by default with a `useSession` adapter. A host that draws its own subject line passes `<AssistantChat pagePlaque={false}>`. Tokens `--chat-page-chip-bg`, `--chat-page-chip-fg`.

## [0.1.77] - 2026-12-08

- **No stray lines around the panel in a host's shell.** With `header="host"`:
  - the column draws no left border. A transparent 1px one showed the page's ground through a dark header, as a light line down the full height;
  - the divider is drawn above the column (it was hidden under it) and starts under the band. Its colour is `--panel-divider`, then `--panel-header-border`, then `--border`;
  - the header has no bottom line unless the host sets `--panel-header-border` (was `--border`, a light seam under a dark band).

  Story `Host shells / Dark Site Header` checks all three.
- **The notice slot has no bottom line.** Set `--chat-notice-border` (a `border-bottom` value) to bring one back.
- **A link to a page of the app no longer carries `target="_blank"`.** The markdown renderer set it on every link; a root-relative or same-origin link now drops it, so a middle or Cmd click is the browser's own choice. Reported by GitPromo.
- **A host with its own `transport.buildBody` must pass `context` through.** `_page` (0.1.75) and `_client` (0.1.76) travel in `context`; a `buildBody` that rebuilds the body without it drops both. Reported by GitPromo.
- **A failed turn is a quiet line, not a red box.** A 2px rule at the start edge, with the reason under the text and no fill.

## [0.1.76] - 2026-12-08

- **Hidden client context.** `useSession({ clientContext: () => ({ currency: 'RUB', destination: 'RU' }) })` sends `context._client` with every turn, read at send time. The browser's `timezone` and `locale` go under the host's values. The server kind declares `client_schema` (django-cfg 2.4.195+); its tools read the values, and the model sees them as data. Absent `clientContext`, nothing is sent. An older server that refuses `_client` gets the turn again without it, and only for that session; the same now holds for `_page`, each key on its own.

## [0.1.75] - 2026-12-08

- **The assistant knows the page the user has open, with no host code.** `useSession` sends `context._page` with every turn, read at send time. It holds:
  - the address without query and hash, with ids and keys in the path as `:id`;
  - the title, the main heading and `<html lang>`;
  - the subject a page declares with `data-ai-subject` / `data-ai-subject-label`.

  A path that carries a secret (reset, confirm, magic link, OAuth, consent) sends its title only. `sendPage: false` turns it off; a function shapes the page or drops it. Needs django-cfg 2.4.194 or newer. An older server refuses `_page`; the turn is then sent again without it, and the session stops sending it (one console line).
- **Links to pages of the app open in place.** A root-relative link (`/en/pricing`) is now a link, not text, and a link on the page's own origin opens in the same tab. A plain click goes through the mounted ui-core router (`BaseApp` mounts the Next.js one), so there is no reload. Cmd, Ctrl, Shift, Alt and middle clicks keep their browser meaning. Other sites still open in a new tab.

## [0.1.74] - 2026-12-08

- **Error text keeps AA contrast in the light theme.** The failed turn's line, a failed tool or Run step, the "talk to a person" form's errors, a refused attachment and a failed copilot action read `--chat-error` (class `.chat-error-text`), by default `--destructive` mixed 70/30 with `--foreground`. Plain `--destructive` on the failed turn's tint was 3.35:1 under the ios preset and 3.4:1 under windows (axe `color-contrast`, serious). A host may set `--chat-error`. Stories `Widgets/Chat/Assistant/States` `Light Theme *` run the blocking axe gate in the light theme (default, ios, windows, macos).
- **A plain notice longer than two lines no longer shows its third line in the padding.** `noticeNode` wraps the notice in `.assistant-notice-line`; the slot keeps the padding, the line takes the clamp. `AssistantNotice` is unchanged. Story `Host shells / Plain Notice Clamped`.
- **A refused message says why only when the server says why.** `ChatHttpError` carries the problem body's `field` and `detail` (new optional 4th constructor argument). New copy key `errTooLong` (the old "too long" sentence, 17 languages) for `field: "text"`, `detail: "too_long"`; `errInvalid` is now neutral ("That message can’t be sent.") for a context refusal, an empty text or a host check.
- **A failed answer no longer says "Search failed".** `failed` is "Couldn’t get an answer. Try again." in 17 languages.

## [0.1.72] - 2026-12-04

- First-party assistant streaming honors the isolated browser session's credential policy, including requests with a host-supplied token. Pair with the synchronized core release that adds isolated authentication cookies.

## [0.1.71] - 2026-12-04

- A closed phone sheet no longer sends a delayed Back that cancels the next link. Sheet dismissal and controlled unmount release immediately, including when the browser refuses history writes.

## [0.1.69] - 2026-12-04

- **Native assistant streams stay with their admitted session.** The default SSE fetch checks the API's `sessionVersion` around refresh, response and retry cancellation, so a message is never retried under a replacement account and a late 401 cannot expire it. Same-principal token rotation and explicit custom credentials retain their behavior. Requires the coordinated API release exposing `sessionVersion`.

- **New chat works after the first live exchange.** `useSession` tracks live turns separately from its stored history seed, preserving the first message while it streams. Repeated New chat on a blank session still creates nothing. New chat and switching refuse during a response, even from a retained callback; a read superseded by a new turn cannot replace its transcript. Covers signed-in, restored-empty and anonymous sessions.

## [0.1.67] - 2026-12-02

- **The assistant panel fits any host shell** (`AssistantFrame`, `ChatDock`; type `PanelLook`). New props `header="own" | "host"`, `tone="inherit" | "light" | "dark"`, `density="comfortable" | "compact"` and `notice` (a node or the new `AssistantNotice` with `onDismiss`), on the column, the floating window and the sheet. `host` takes the header band from `--panel-header-h`, `--panel-header-bg`, `--panel-header-fg`, `--panel-header-border`; `tone` scopes ui-core's `.light` / `.dark` tokens to the panel (needs the ui-core with the `.light` scope); `compact` is 14px / 1.5 with a 2rem composer control. **Look change for every host:** the panel title (`PANEL_TITLE_CLASS`, now `.chat-panel-title` in `styles/assistant/panel.css`) takes the body family (`--chat-font`, default inherit) at `--panel-title-size` (0.875rem) instead of `font-display`, and a host's global `h2` rules no longer style it. In the assistant the jump-to-latest button sits in its own gutter above the composer instead of over the last lines. A chat code block picks its palette from the nearest `.dark` / `.light` scope. Stories `Widgets/Chat/Assistant/Host shells`. [Host setup](README.md#fit-the-assistant-panel-to-a-host).

## [0.1.73] - 2026-12-08

- **Anonymous visitors** (`createVisitorChatTransport`, `createVisitorStore`, `ensureVisitorToken`, `claimVisitorThread`, `useVisitorClaim`, `signInOnRefusal`). Pairs with django-cfg's `public_mount`: a visitor token in the `X-Visitor-Token` header, one thread per tab, the new refusal `sign_in_required` (copy `errSignIn`, 17 languages) and a one-time claim after sign-in. See `@docs/assistant-server.md#anonymous-visitors`.

- **Talk to a person** (`RequestHumanBlock`, `requestHumanRenderer`, `readRequestHuman`, `submitLead`). Draws django-cfg's `request_human` card: the model's summary, a contact form (name, email, phone, note, as the server asks), the site's consent text and version from the server, Send. The form goes to `POST threads/<id>/handoff/`, never into the chat; a stored request reloads as sent. New words `blocks.human` in 17 languages. See `@docs/assistant-server.md#talk-to-a-person`.

- **Fix assistant HTTP 401 for signed-in users.** Header assembly now uses case-insensitive Headers.set, so an explicit bearer and the shared context cannot produce a comma-separated duplicate. The signed-in kit uses the shared session refresh by default, refreshes expired access before sending and retries a refused pre-stream 401 at most once with the same client_id. Custom host getToken/streamFetch remain supported; no retry after an accepted stream.

- **Fix: the phone sheet's "Sign in" (or any navigation from inside the sheet) went to the new page and straight back.** An open layer pushes one history entry so Back closes it; closing it from inside (or unmounting it) popped that entry with `history.go(-1)` after 60 ms. When the page had navigated in between (`router.push('/auth')`), the entry on top was the new page, so the pop undid the navigation. `settleLayers(entries, current)` now pops only while the page is still on the layer's own entry, otherwise it forgets the dead entry and leaves the history alone (`primitives/layer/layer-registry.ts`, `core/screen/back-stack.ts`, tested). Found in gptkino ("Войти" in the assistant on a phone).

- **On a phone the assistant sheet closes when the pathname changes** (`ChatDock`, `AssistantFrame`; prop `closeOnNavigate`, default true). A query or hash change does not close it. Uses the new `usePathnameChange` of `@djangocfg/ui-core/hooks`, so it works with any router the host bridged; the widget imports nothing from Next.

- **`useSession` derives `payloadKinds` from `dataRenderers`.** New optional dep `dataRenderers` (the map the host already gives `AssistantChat`; only its keys are read). When `payloadKinds` is omitted, the kinds drawn are those keys plus the package's own blocks (`ask`, `approval`, `changes`; `BLOCK_KINDS` moved to `core`, still re-exported by `blocks`); an explicit `payloadKinds` wins; with neither, nothing is filtered, as before. A host deletes its second list (docman `PAYLOAD_KINDS`, reforms `kinds` memo).

- **`assertChatClient(openapi)` in `@djangocfg/widget-chat/testing`** (also `chatClientProblems`, `ChatClientDriftError`). A host calls it once in a test with its checked-in `openapi.json`; it throws one error listing every way the generated client is behind the server: a missing threads, messages, `stream`, `cancel`, part `ack` or attachments route, `ChatMessage` without `trace` or still with `tool_calls`, no `trace_step` frame schema. Paths are matched below the mount, so any mount and any operation ids pass, with or without a trailing slash. A host whose kinds take no files passes `assertChatClient(openapi, { attachments: false })` and is not asked for the upload route (gptkino). See `@docs/testing.md`.

- **A fenced block in an answer is the kit's `PrettyCode`.** `Response` mounts `@djangocfg/widget-kit/pretty-code` through a Streamdown `components.code` override (`content/code-block.tsx`, `ChatCode`) instead of the `@streamdown/code` shiki plugin, so the chat, widget-code and chat-dev share one highlighter, header, copy button and theme. Inline code and mermaid still go to Streamdown's default; the math and diagram plugins stay. A half-arrived fence renders the text so far, an open fence with no body keeps its header (`pending`). **Look changes:** lines wrap instead of scrolling sideways; the label reads "TypeScript" / "bash"; the copy button is always in the header (it says the chat's own `message.copy`); the surface is the `--code` token. **Removed:** the dependency `@streamdown/code` (about 14.8 MB of shiki grammars in the install; the `Response` entry is 587 KB to 493 KB minified, 397 lazy chunks gone). The chat already depended on `@djangocfg/widget-kit`; its new `./pretty-code` adds prism-react-renderer and prismjs (3.0 MB). Decision: `widgets/@dev/decisions/chat-code-block-is-the-kit-pretty-code.md`.

- **The Run block is lighter (Notion-style).** No card, border or coloured box; the header is "Worked for 10s" (a failed run: "Worked for 10s · 1 failed", destructive colour), the list is flat one-line steps. A step's words are the host's `labels`, the server's `label`, then a template by kind of work (`run.verb`: read, search, write, think, other) in 17 languages. **Removed, no alias:** the compact density (`RunOptions.density`, `remember`, `RunDensity`, the `data-density` attribute, `run.density`), the JSON export (`RunOptions.onExport`, `runToJson`, `run.export`), the visible toolbar row, per-step status and duration columns, the "N tools used" chip in the Run block. New words `run.worked`, `run.done`, `run.verb`; `run.thinking` is `run.verb.think.live`. Plan: `widgets/@dev/completed/chat-reasoning-trace/PLAN.md`, "R3: lighter look".

- **The Run block** (`createRunRenderer`, `RunBlock`; opt-in through `renderers={{ run: ... }}`). Adjacent thoughts, tool calls and trace steps of a turn become one block: a quiet header ("Reading 3 emails… · 2 tools" while it works, then "Worked for 10s"), a flat list of one-line steps under a thin rule (icon, verb phrase, the object as an underlined chip when the server named it; no status column, no durations), a disclosure per step that has detail (why, query, arguments, result, sources, duration, tokens, cost, error), a thought in a bounded box faded at the top that follows the stream while live, failed or stopped steps that open the block and stay open with a red icon and the reason, one copy button (Markdown, built from what the screen shows) at the end of the opened list, pages of 25 with "Show N more" and a counted fold of the oldest settled steps past 200, and the note for steps a stored record dropped. Privacy fails closed: `argsMode`, `resultMode`, `maskPatterns`, `maxPreviewChars`, `labelsOnly` (public chats), `showReasoningText`; the client only narrows the server's redaction. The model is headless in `core/run/` (`selectRun`, `stepTitle`, `resolvePrivacy`, `detailOf`, `windowSteps`, `planRuns`, `runToMarkdown`, `stepPhrase`); `PartRenderProps.part` widens to `MessagePart | RunPart`; with no `run` renderer registered `MessageContent` is unchanged. New `run` section in the dictionary (17 languages), `styles/run.css`, `@docs/run-block.md`, stories `Widgets/Chat/Run`. Plan: slice R1.

- **The `trace_step` frame and the stored `trace` reach the transcript.** `wire/trace.ts` decodes TraceStep v1 and fails closed (unknown `status` is `skipped`; unknown or absent `redaction` is `omitted`, and an omitted step keeps no arguments, result, purpose, query or sources). A step becomes a `ToolPart`, a hidden `ReasoningPart`, or a `data` part of kind `trace` (`core/run/trace.ts`), all with `meta`; a new `step` chunk upserts it by id (an older `meta.eventSeq`, or a `running` frame after a settled one, is ignored). The stream adapter turns the frame into that chunk and seals the open thought and text at a new step. `fromStored` restores the stored `trace` ordered by `seq` before the words, with running steps settled to cancelled and a `note` for steps the document dropped. `StoredMessage.trace` is new and optional; `StepMeta` gains `model`, `tokens` and `costUsd`. The Python fixture is copied to `src/wire/fixtures/events-trace.json` (it includes the resume `run` frame), so the Python contract test no longer skips. Docs: `@docs/assistant-wire-contract.md`. Plan: slice R2.

- **Reasoning and tool calls are drawn by default in the assistant, and the reducer no longer leaves them open.** `AssistantChat` registers `reasoning` and `tool` next to `text`, `data` and `attachment` (before, a thought or a call that reached the transcript drew nothing unless the host passed `renderers`). The reducer (`core/transcript.ts`, `core/settle.ts`): a repeated `text-start` / `reasoning-start` / `tool-input-start` is idempotent by id; tool chunks that arrive before their start are buffered (16 calls x 16 chunks) and applied on it; the first answer a call gets is final; `finish`, `error` and `interrupted` seal an open thought and turn an open call into `output-error` with `meta.status: "cancelled"` (a Stopped call, not a failed one, and never running forever). Rendering: `groupParts` now has a consumer. `planFold` (`core/group-parts.ts`) and the `ToolFold` primitive fold two or more settled successful calls into one closed counter, "N tools used"; nothing folds while a call runs, and a call that failed, timed out or was stopped stays visible. New optional `ToolPart.meta` and `ReasoningPart.meta` (`StepMeta`, `StepStatus`, `StepRedaction`, `StepRef`) and the render-only `RunPart`; absent for every existing producer. New words `tool.cancelled` and `tool.used` in 17 locales. Stories `Widgets/Chat/Tool Call/Folded` and `Stopped`. Plan: `widgets/@dev/completed/chat-reasoning-trace/PLAN.md`, slice R0.

- **The assistant folded in from `@djangocfg/widget-assistant`** (that package is deleted and no longer published; this is the 0.2.0 minor of `widget-chat`). Four new subpaths, moved by `git mv` with their tests: `./wire` (frames, transport, fixtures), `./session` (stream adapter, `useSession`, threads, the chat API kit), `./shell` (frame, dock, floating button, host, chat body, dictation; the old `./host` is merged into it) and `./assistant` (what the old root exported: the shell joined to a session, the history UI and the examples). The root barrel stays chat-only. Breaking, no alias: `@djangocfg/widget-assistant` becomes `@djangocfg/widget-chat/assistant`; `@djangocfg/widget-assistant/shell` and `/host` become `@djangocfg/widget-chat/shell`; `@djangocfg/widget-assistant/styles` becomes `@djangocfg/widget-chat/styles`, which now carries the assistant's rules and the Tailwind `@source` lines too. Per app: drop the assistant dependency and add `@djangocfg/widget-chat`, remove the assistant from `transpilePackages`, and never mix assistant 0.3.x with chat 0.2.x. New dependency `zustand`. `layers.test.ts` gains `wire`, `session`, `shell`, `assistant` (the shell never imports session or wire) and the host-import check that was `boundary.test.ts`; `shell/composer/focus/composer-dom.test.ts` pins the composer's DOM classes the shell reads. Stories moved from `Widgets/Assistant/...` to `Widgets/Chat/Assistant/...`. See `@docs/assistant.md`.

- **A message with pictures hugs them.** A user bubble that carries a picture drops to 4px padding (as in Telegram) and its text parts take their own inset, so media sits flush with the bubble edge; the grid is a fixed `22rem` (`max-w-full`) so a `w-fit` bubble no longer leaves dead space beside it. A single picture is an `overflow-hidden rounded-xl` button; an image attachment accepts the same safe `data:image` URLs as the grid. New story `Widgets/Chat/Attachment layout` (1, tall, 2, 3, 4, 6 with +N, file between, long text) for the visual check.
- **Page tooling folded in from `@djangocfg/widget-agent`** (that package is deleted and no longer published). Three new subpaths, moved by `git mv` with their 31 test suites: `./page-snapshot` (capture the page as a redacted tree with `@eN` refs), `./browser-bridge` (point at, focus, scroll to and act on a live element) and `./copilot` (was `widget-agent/page-copilot`: `usePageCopilot`, `useProposals`, `createActionRenderer`, `ActionCard`). Update imports: `@djangocfg/widget-agent/page-snapshot` becomes `@djangocfg/widget-chat/page-snapshot`, `/browser-bridge` likewise, `/page-copilot` becomes `/copilot`. No alias. The structural adapter copy is gone: `PageAwareAdapter.sendMessage` takes the chat's `SendRequest` and returns `ReadableStream<StreamChunk>`, `usePageCopilot` returns a `ChatAdapter`, and the `Chunk` generic and the types `CopilotAdapter` and `CopilotSendRequest` are removed. The root barrel is unchanged. New dependency `consola`; `layers.test.ts` and `subpaths.test.ts` cover the three folders; the jsdom tests run in their own vitest project. See `@docs/page-tooling.md`.
- The viewers of `widget-agent` (OpenAPI, request, log, env, API reference table) are now `@djangocfg/widget-chat-dev`.

- **Pictures sent together are one grid, like a messenger** (`ImageGrid`, `groupMedia`): 2 side by side, 3 as one large and two stacked, 4 as 2x2, more as 2x2 with "+N"; each tile opens the lightbox on its own picture and swipes through the rest. A lone picture is `rounded-xl`, `max-h-80`, cropped to fill. A file between two pictures splits the run; an expired picture (no link) stays a muted chip and never joins a grid. `ZoomableImage` takes `buttonClassName`.

- **A turn with a picture or a video is never folded under "Show more".** The height clamp measured the whole body, so a message with an image was cut and offered a fold that hid what the person sent. `carriesWidget` (now in `collapsible-body.tsx`, tested) also counts image and video attachments. Layout by count (grid, spacing, states) is planned: reforms `frontend/@dev/planned/chat-draws-pictures`.

- **An attachment with no link renders as a muted file chip** (icon, name, size) instead of a bare name: the server deletes a sent file's bytes after the kind's retention and then returns an empty `url`. No new words.

- **Every picture opens in the lightbox, whoever sent it.** `ZoomableImage` (`@djangocfg/widget-chat/content`, with `safeImageUrl`) is the one clickable picture: a user's attachment, an `image` / `gallery` media block when the host passes no `media.renderImage` (a gallery swipes through its pictures), and a markdown `![](…)` in an answer. Before, only `attachment` parts were clickable; the rest were bare `<img>`. A host's `renderImage` still wins for media blocks.
- **Attachment tray moved above the composer's box** (`Composer before`) and became a list of full-width rows (scrolls past four; refused files fold into one row). Image rows show the stored picture as a thumbnail, uploading chips get a progress bar (pulsing when the host reports none), and `ComposerAttachmentsView` draws the tray from plain data (used by the `Widgets/Assistant/Complete/Attachments` story).

- Header icon buttons (`PanelIconButton`: help, new chat, history, close) are the stock UI Core icon `Button`, no longer forced to `rounded-full`.

- `BLOCK_REPLY` (`Apply` / `Dismiss` / `Undo`): what an approval or undo block says to the agent is fixed English, no longer the UI language; the buttons and confirmations on screen stay translated.

- **Interactive blocks.** `data` parts of kind `ask`, `approval` and `changes` are drawn by the package (`blocks/`, exported `AskBlock`, `ApprovalBlock`, `ChangesBlock`, `BlockRenderer`, `useBlockReply`, the `read*` parsers): an answer is the user's next message, a block with a later user message draws settled. New words `copy.blocks` in 17 locales. See `@docs/blocks.md`.
- **Picture lightbox.** An image attachment opens in `LazyImageLightbox` (`@djangocfg/widget-media`) instead of a new tab.
- **`capabilities.models`** (`ModelsCapability`, `ModelOption`): a model chip in the composer (`ComposerModel`, `copy.composer.model`) and `SendRequest.model`, set by the chat's own store.

- `ChatSheet` (the phone sheet) slides up from the bottom edge on open and down on close (plain CSS in `sheet.css`, 320 / 220 ms, the iOS curve; a plain fade under `prefers-reduced-motion`), instead of an abrupt fade. No animation plugin needed.

- **Attachments.** New optional capability `attachments` (`AttachmentsCapability`: host `upload`, `kinds` image/audio/video/text/document, `accept`, `maxFileSize` default 10 MB, `maxFiles` default 5), a paperclip (`ComposerAttach`), chips with progress and refusal reasons (`ComposerAttachments`), drop and file paste on `Composer`, a new `attachment` message part with `AttachmentRenderer`, `Draft.attachments` and `SendRequest.attachments` (**required** on `SendRequest` — an adapter that builds one by hand adds `attachments: []`). Seven new `composer` words in all 17 locales. See `@docs/attachments.md`.

- **One dictation language for every chat, field and tab, guessed from the browser.** The catalogue, the search, the rule and the hook moved to `@djangocfg/ui-core/lib/speech-language` (shared with `@djangocfg/widget-forms`, which had a second copy and a second storage). Removed from this package, no alias: `useSpeechLanguage` (`widget-chat/store`) and `resolveLanguage`, `toSpeechTag`, `WEB_SPEECH_LANGUAGES`, `matchesLanguageQuery`, `expandQueryLayouts` (`widget-chat/core`); import them from `@djangocfg/ui-core/lib/speech-language`. The pick is read through `useLocalStorage` (key unchanged, `cfg.chat.speech_language`), so it follows across every chat on the page and across tabs. With no pick, the language is the first one in `navigator.languages` that dictation supports, then `navigator.language`, then `Intl`; the host locale only breaks a tie the browser allows. New `useBrowserLanguages()` in ui-core (`languagechange`-aware). The dictation button shows its shortcut (⌘⇧D) instead of the word "Dictate".
- `widget-forms`: `useSpeechPrefs` has no `language` any more; the language is the shared one. A language picked there before this release moves to the shared key once, at the first load (unless a chat already set one), so nobody picks again.
- Room features, ported back from the Reforms fork (`@reforms/chat`, from 0.1.35); additive, a chat that supplies none of it is unchanged (minor bump, see `@docs/migration.md`):
  - `store.receive(message)` (a remote message appended or replaced in place, never calling the adapter, the streaming id left alone) and `SendRequest.messageId` (the optimistic id, reusable as a client id). `SendRequest` also gains `recipient` and `mentions`, always set by the store.
  - Recipient model: `Recipient`, `Person`, `Draft.to` (sticky across sends), `Draft.mentions`, `pickablePeople`, `stillPickable`, `mentionSpans`, `mentionedSeats`, `mentionsAssistant` (`core/recipient`). `ChatRecipientChip` opens a UI Core `DropdownMenu` (portalled, flips on collision, Esc, arrows, radio group, lock on private rows) instead of an inline block that pushed the field down.
  - The `@` menu and detector (`core/mentions`, `composer/field/{mention-menu,use-mention-menu}`), the author header and the other participant's bubble (`ChatMessage.from`, `private`, `highlight`, `reply`; `MessageAuthor`), and four capabilities: `mentions`, `recipients`, `authors`, `links`.
  - Words: a `room` section in `ChatCopy` (mention menu, recipient chip, `you`, link copy, `opensInNewTab`), written for all 17 locales; `useRoomCopy`, `roomMentionItems`.
  - Links in messages: pure `findLinks` / `safeHref` / `linkLabel` (`core/links/linkify`), `ChatLink` (short chip or the author's label, copy control), `ChatAnchor` as the default `a` of `Response` (a host's `components.a` still wins), `LinkifiedText`, overflow rules for long addresses in both bubbles.
  - Link previews: `links.preview` (`ResolveLinkPreview`) gives a bare chip the site's icon and title. The widget never fetches the linked site: the host asks its own server. https only, lazy, once per address, three at a time; an icon only as an inline image data URI. Absent: no request.
  - `ChatComposer compact` (phone-sized: one row, no ring, 44px send target, Enter is a newline on touch), `ChatSheet heading`.
  - Fix: the recall ghost (arrow-up) is drawn with the textarea's own class in its grid cell, so it sits on the caret's baseline whatever `--chat-text` / `--chat-leading` the host sets.
  - `store/send-request.ts` (the request and the abort race moved out of `store.ts`, which stays under its 400-line budget).
  - Tests: `core/recipient.test.ts`, `core/mentions/detect.test.ts`, `core/links/{linkify,preview}.test.ts`, `content/chat-link.test.tsx`, `ui/{chat-recipient-chip,linkified-text,message-other}.test`, `composer/field/{mention-menu.test.tsx,recall-ghost.test.ts}`, `i18n/room.test.ts`, `store/store.test.ts`, `core/transcript.test.ts`.

- Dictation language: `zh` (and `zh-CN`, `zh-TW`, ...) resolves to the Mandarin entries, `no`/`nn` to Norwegian Bokmal, and Arabic (`ar`, 11 dialects) joins the catalogue. Before, a Chinese, Norwegian or Arabic page or browser fell back to English dictation.

## Carried over from `@djangocfg/widget-assistant` (its unpublished notes, as they stood on 2026-11-10)

Paths in these notes are the old ones: `stream/`, `sessions/`, `composer/` and `messages/` are now under `session/`, `shell/` and `assistant/history/`, and `@djangocfg/widget-assistant` is `@djangocfg/widget-chat/assistant`. Story titles `Widgets/Assistant/...` are `Widgets/Chat/Assistant/...`.

- **Chat attachments from the server (django-cfg `chat.attachments`).** `loadChatAttachments({ calls, kind?, messages? })` builds the composer's `attachments` capability from `GET attachments/limits/` and the generated multipart upload (resolves `undefined` when the kind takes no files); `ChatUploadError` carries the status and problem code. The default send body now sends `attachments: [{id}]` only (was the full objects: **breaking for a custom server that read `url` or `name` from it**). Stored messages with files become `attachment` parts (`StoredMessage.attachments`, `ChatMessageShape.attachments`); a file alone is not a hidden feedback turn. New reject codes `too_large` (413) and `unsupported_type` (415) with two words in all 17 dictionaries (`errTooLarge`, `errUnsupportedFile`). Fixture `src/wire/fixtures/attachments.json`. `StoredAttachment.expired`: a file whose bytes the server deleted (retention) comes back with an empty `url` and is drawn as a muted chip.

- **One complete assistant in Storybook, and the model aliases are localized (breaking).** `Widgets/Assistant/Complete` (Default, Empty, Dock, Sheet) is the single fixture with everything on; `Widgets/Assistant/States` keeps only failure and edge states; `Layouts/Notion shell` reuses the same fixture through `useDemoAssistant`. The duplicate demo stories are gone. `DEFAULT_MODEL_ALIASES` is replaced by `useModelAliases(locale?)` (six new words, `modelAuto`..`modelSmartHint`, in all 17 dictionaries); ids stay `auto` / `fast` / `smart`. Approval and undo replies to the agent are fixed English in the chat (`BLOCK_REPLY`), so the agent's prompt does not depend on the reader's language.

- **Blocks, picture lightbox and model switch from the chat** (see its `@docs/blocks.md`): `ask` / `approval` / `changes` data parts are drawn with no registration; the demo's own `approval` and `choices` widgets are removed (`choices` payloads become `ask`; `approval` keeps its shape). An attached picture opens in the lightbox. New `AssistantChat models`, `DEFAULT_MODEL_ALIASES`, `DEFAULT_MODEL`, `SendInput.model` (sent as `model` in the default body only when set), and the block components re-exported. **Breaking for a host that registered `approval` or `choices` under `dataRenderers`:** a host entry still wins for its kind, but the chat now draws the same kinds by default.

- **`AssistantMenu` removed (breaking).** The widget draws no menu of its own: `SessionsMenu` has a free `children` slot after its buttons, and a host builds its "..." menu from UI Core's `MenuBuilder` (`MenuItem[]`) there or in `actions`. `AssistantMenuItem` / `AssistantMenuProps` are gone. `SessionsMenu` buttons are plain UI Core `Button`s (`ghost`, `icon`), not the round `PanelIconButton`.

- **History is a screen, not a dropdown.** `SessionsPanel` is drawn over the conversation (the chat stays mounted, so a run keeps streaming): a New chat row, chats grouped Today / Yesterday / by month (headings from `Intl`), a search field from seven chats, the open chat marked. New: `AssistantHistory`, `useAssistantHistory`, `SessionsPanel`, `groupSessions`, `filterSessions`; `AssistantSlot` draws the screen. **Breaking:** `SessionsMenu` no longer has the dropdown list; its second button toggles the screen and needs `AssistantHostProvider` (without it only "New chat" shows). Hosts with their own `ChatMenu` replace the list of chats with one "History" row (`setOpen(true)`). Three new words in all 17 locales (`sessionsSearch`, `sessionsNoMatch`, `sessionsBack`).

- **Attachments passed through.** `AssistantChat attachments` (merged into `capabilities.attachments`), the `attachment` part drawn by `AttachmentRenderer`, `SendInput.attachments` forwarded by the default body as `attachments`, and the chat's attachment types re-exported (`AttachmentsCapability`, `AttachmentKind`, `Attachment`, defaults) so an embedder configures it from this package. The widget sets no default capability: attaching needs the host's `upload`.

- Shell and chat props a host with its own transport needs, ported back from the Reforms fork (`@reforms/assistant`, from 0.3.19); additive, defaults keep the old behaviour (see `@docs/migration.md`):
  - `AssistantFrame`: `heading` (replaces the title in the header: a segment control, a count), `help` (`false` leaves the `?` out, a node replaces it), `tablet` (`window` | `sheet` from 768 px), `windowBottom` (the floating window starts above a host's bottom bar), `stageMin` (the page keeps at least that many px; the column's limit is `min(maxWidth, viewport - stageMin)`, the remembered width is not rewritten), `className`, `fill` (the frame fills a box the host sized). `ChatDock` takes `heading`, `help`, `tablet`, `windowBottom`.
  - `AssistantChat`: `store` (a host-fed transcript, fed with `store.receive`), `capabilities`, `renderers`, `footer` (a row under each message), `composer: { compact }`, `readOnly` (replaces the composer for a viewer who cannot post); `suggestions` is optional. `MessageFooter` takes `children`; another participant's line is left-aligned.
  - `AssistantHelp rows` / `useHelpRows` (the Help list as data), `useViewportWidth`, `columnLimit`, and the exports `DOCK_FROM`, `DICTATION_TOGGLE`, `MessageFooter`.
  - New entry `@djangocfg/widget-assistant/shell`: the frame, dock, host trio, menu, chat body and panel state without the SSE wire, the sessions and the demo, for a host whose transport is its own.
  - Tests: `shell/shell.test.tsx` (`columnLimit`, the heading and Help slots). Needs `@djangocfg/widget-chat` with `store.receive`, `ChatComposer compact` and `ChatSheet heading` (the same release).

- `session.sendFeedback(messageId, payload)` (`useSession`) and `sendFeedbackTurn` (`stream/adapter.ts`): a hidden "system feedback" turn. Posts empty text with
  `context.feedback = {message_id, payload}`, adds no user bubble, drains the run and reloads the session from the server. A stored user row with no text and
  no parts is left out of a reloaded transcript. New reject code `already_given` (409) on `ChatHttpError.code`. Needs django-cfg's `ChatKind.empty_text_with`.

- `createChatTransport` options for what hosts wrapped by hand: `buildBody(input)` (the stream request body), `getCreateContext()` (the create body's
  `context`, read per "New chat"), `hideEmpty` (list only `message_count > 0`). `ChatThreadCalls.create` accepts `body.context`. All optional; behaviour unchanged without them.
- Sessions kit for hosts on the chat API kit: `createChatTransport({ client, baseUrl, mount, ... })` returns `{ transport, api }` from the generated client's three thread
  calls (stream at `<mount>/threads/<id>/messages/`; 404 is `ThreadNotFoundError`; typed `Chat*Shape` inputs), and `createSessionStorage(key)` / `useRememberedSession(key)`
  remember the last session id without throwing. A host deletes its own `ThreadApi`, transport wiring and session storage; list and New chat stay `SessionsMenu`.
- Optional reasoning stream. New wire frames `reasoning_delta {delta}` and `reasoning_end {elapsed_ms?, tokens?}` (`wire/frames.ts`, `events.json`);
  the adapter maps them to the widget's `reasoning-start/delta/end` chunks, so the built-in Reasoning block renders. A thought with no
  `reasoning_end` is sealed by the next text, payload, `done`, error or lost stream. Hosts that do not emit the frames are unaffected;
  stored messages carry no reasoning. New `Frame` members: handle them in an exhaustive `switch` over `Frame`.
- The server copies of `events.json` (django-cfg `agent/bus/tests/fixtures/`, docman, reforms) must be updated with the new frames.
- Dictation language: the always-on picker (0.3.3) now has a test pinning that all 17 bundled locales resolve to a listed language. Needs
  `@djangocfg/widget-chat` with the `zh`/`no` mapping and the Arabic entries (see its changelog note): before it, a Chinese, Norwegian or Arabic page
  defaulted dictation to English.
