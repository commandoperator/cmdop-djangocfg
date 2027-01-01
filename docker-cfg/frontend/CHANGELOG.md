# Django-CFG npm changelog

Release notes for the synchronized `@djangocfg/*` frontend core. Independent widgets retain their own versions. The Python package changelog is separate.

## [Unreleased]

## [2.1.828] - 2027-01-01

### Fixed
- Bundlers can drop unused imports in six Core packages and fourteen widgets. With `@djangocfg/widget-player` 0.1.37, a named import of `parentFolderLabel` no longer pulls the HLS decoder into a page that only displays the folder name. Keep existing style imports and the `transpilePackages` configuration for source widgets.

## [2.1.827] - 2027-01-01

### Fixed
- A single question could reach two open chats. In `@djangocfg/widget-chat` 0.1.118, give each `AssistantHostProvider` a different `name` and use `askAssistant({ to, prompt })` or `<AskAssistantButton to="help" prompt="Where?" />`. Only the chosen assistant opens and receives the message and subject. A press before the page is ready can open a topic or offer a draft. Sending a message requires a press on the ready page.

## [2.1.826] - 2027-01-01

### Added
- `@djangocfg/nextjs` accepts the same `createRouting` result in `makeMetadataFactory({ ...site, routing })` and `useChangeLocale(routing)`. The factory checks for conflicting options. With `localePrefix: 'never'`, switching languages reloads the current URL without changing the path, filters or fragment.

### Fixed
- The dialog service respects the focused button on Enter. Destructive confirmations start on Cancel. Closing one question no longer answers the next one, reuses a typed answer or dismisses the parent side panel. Escape respects `preventClose`. Focus returns to the opener after the last question.
- When a page omits its locale, its canonical and Open Graph URLs use the same default as `x-default`. A site with only Spanish and French no longer gets an English URL.

## [2.1.825] - 2027-01-01

### Added
- **`ChoiceMenu`** (ui-core): one choice out of a short list, a menu on a wide screen and a sheet from below on a phone. A row may have a picture, a second line, a mark at its end, a heading over its group, and an address that makes it a real link. The focus stays on its row while rows change, and a disabled row can still be reached and read.
- `DrawerContent` takes `overlayClassName` for the dimmed ground behind it.
- Request card of the chat (widget-chat 0.1.117): "not now" from the server shows its reason and keeps the button. `requestConfirmRenderer` comes from `@djangocfg/widget-chat/assistant` too.

### Fixed
- **widget-editor 0.1.139**. When a parent renders an earlier edit while you are typing, `MarkdownEditor` keeps the newer text and caret position. Replacing the document from outside still works.
- `checkLanguages` tests an app’s saved language on bare addresses. With `prefix: 'always'` it used to expect a Russian cookie to redirect an explicitly English page. It now also checks that an explicit language survives a different choice in another tab.
- `Flag`, `LanguageFlag`: the drawing always fills its box. A Button, or a site's own rule for every `svg`, could give it another size, and a stripe of the flag was cut off.

### Changed
- The demo uses `defineLanguages` for the proxy, settings, sign-in and return URLs. It keeps explicit language prefixes. For page metadata use `makeMetadataFactory` or `languages.alternates`. The older `generateLocalizedMetadata` still points hreflang at the language root.
- `LocaleSwitcher` with `variant="dropdown"` stands on `ChoiceMenu`: the present language has a check in the menu too, and the phone's sheet (`mobileSheet`) is the same list. Without `hrefFor` its rows are `menuitemradio` and no longer `menuitem`. **To do** only if a test of yours looks for that role.

## [2.1.824] - 2026-12-31

### Added
- **`DataTable` and `DataGrid` show pages that the server cuts** (widget-data 0.1.43): `rowCount` says how many rows there are, and `data` is one page. The table then neither sorts nor filters nor cuts it, and says what was asked for by `onSortChange`, `onFilterChange` and `onPaginationChange`. The rows stay, dimmed, while the next page loads. Before, page 2 from a server came out empty. With `pageHref={(page) => ...}` the pager draws links, so each page has an address that opens in a new tab.

### Changed
- `DataTable`, `DataGrid`: a row with `onRowClick` is reached by Tab and opened by Enter, and a sortable head is a button with `aria-sort`. A press on a button, link or field in a cell no longer opens the row as well. Their words come in all languages of `@djangocfg/i18n`, which the package now names as a peer (every project with `ui-core` has it). `onSortChange`, `onFilterChange` and `onPaginationChange` are called also when the table keeps the state itself, as their description said.

## [2.1.823] - 2026-12-31

### Fixed
- **`SidePanel` really leaves the page in use** (`@djangocfg/ui-core`). The library under it took `modal={false}` and did not pass it on: while a panel was open, Tab stayed inside it, the page was hidden from screen readers, and a panel that was open at the first render (from a link) left the page dead to the mouse. It is built without that library now. The focus goes into the panel when it opens and back to what opened it afterwards; `onOpenAutoFocus` and `onCloseAutoFocus` with `preventDefault()` say otherwise. The props are the same. **To do** if you gave `SidePanelContent` a handler of the old library, such as `onInteractOutside`, `onPointerDownOutside` or `onEscapeKeyDown`: use `closeOnOutsideClick={false}` or `closeOnEsc={false}` on `SidePanel`. And if you style `[data-vaul-*]` of a side panel: it has `data-slot="side-panel-content"` and `data-state` now. `Drawer` is as before.
- `SSRPagination` draws no page list where there is one page.
- `useHotkey` compiles in a project with `verbatimModuleSyntax`.

### Added
- `Table` takes `size`: `sm` 36px, `md` 40px, `lg` 48px rows.
- `whenPerson(callback)` from `@djangocfg/analytics`, for a tag that you load yourself, such as a Tag Manager container: at once in an ordinary browser, after the first touch, key or wheel on a square screen, never in a browser that a program drives. It returns a function that stops waiting.

### Changed
- Your own analytics count a visitor as a person ("human sessions") after a pointer, a key, a touch or the wheel, and no longer after a bare scroll: a script and the browser itself scroll too. Whoever scrolls has done one of the others first. The number may fall a little from this version on.

## [2.1.822] - 2026-12-31

### Changed
- **Google Analytics no longer counts robots with a square screen** (`@djangocfg/analytics`). A wave of them opens pages in a real browser with a made-up screen such as 1366x1366 and leaves; on one site they were 97 % of all "users" in four days, and no list of robots knows them. From such a screen Google hears nothing, and its tag is not loaded, until the page is touched or somebody signs in, so a person with a square monitor is still counted. Your own analytics record visits as before. Nothing to do. Not covered: Google loaded by a Tag Manager container, and the consent-gated mode, which waits for a yes anyway. The next wave may name another screen: `googleSendAfter: 'interaction'` asks the same of every visitor.

### Fixed
- An error of a script that does not parse says where (`@djangocfg/devtools`). The browser gives such an error a stack without a single frame, and the file's name was lost just where it is the whole answer; now the place stands under it, `at <file>:<line>:<column>`.

## [2.1.821] - 2026-12-30

### Changed
- **A browser that a program drives is no visitor.** Where `navigator.webdriver` is true (Playwright, Puppeteer, Selenium) analytics sends nothing, to your own server or to Google. Your own checks of a live site counted as visits before, unless the browser named itself in its user agent. **To do** if a test of yours looks at what is sent: `analytics={{ countAutomated: true }}`. A walk through the live site that has to see the real Analytics load, for example under a new content policy, sets `window.__cfgCountAutomated = true` in the browser's init script; without it such a walk is green because nothing was asked.

### Fixed
- **The content policy refused the chat's sounds without a word** (`@djangocfg/nextjs`), and the workers of maps and editors: it had no `media-src` and no `worker-src`. Now `media-src 'self' data: blob: https:` and `worker-src 'self' blob:`, with `csp.mediaSrc` and `csp.workerSrc` for origins of your own. Nothing to do.
- The chat's column with `header="host"` stays beside the page again when the page scrolls (widget-chat 0.1.116). A style for its divider had taken `sticky` away. Only where the frame is not `fill`.

### Added
- `@djangocfg/api` exports the values of its enums without zod: `OAuthErrorCodeEnumValues`, `OAuthProviderEnumValues` and three more.

## [2.1.820] - 2026-12-30

### Changed
- **A page no longer brings zod to check the server's answers**, about 27 KB of compressed scripts less on every page of ours, and the schemas of your own API on top. With a client generated by the next django-cfg the answer reaches the page at once, as the server sent it, and is checked beside it; an answer that misses the contract is told to the monitor as before. **To do**: run `make gen` with that django-cfg after this update. A client generated earlier works on, unchanged. **What differs then, in the browser alone**: an answer keeps keys that the contract does not name, and a missing key with a default stays missing. On the server, and with `validation: 'strict'`, an answer is checked and cleaned before it is given, as today.
- With such a client a write with `validation: 'strict'` loads its schema before it is sent. If that file cannot be had (a tab older than a deploy), nothing is sent and the call rejects with the new `SchemaUnavailableError`, `sent: false`: safe to repeat. The first such write of a page leaves a little later than before.
- The profile kept in the browser is read without zod, and is dropped after an update that changes the contract.

### Added
- `MarkdownProse` (widget-code 0.1.36) takes `plainText`, as `MarkdownMessage` does: `false` draws a short text without markup as a paragraph too.

### Fixed
- The sign-in page no longer breaks when the server's list of sign-in providers comes in a wrong shape. It counts as a failed request: asked again, then the page shows the email form alone.

## [2.1.819] - 2026-12-30

### Added
- **A press on a button that opens a form is no longer lost on a slow phone**: `<Button {...EARLY_PRESS_OPEN} onClick={open}>` from `@djangocfg/layouts`. Pressed before React is there, it shows that it waits and opens once React has it: the last such press, once, for up to a minute. **To do**, if a form of yours stands in a dialog: put it on the button that opens it. Only on a button that opens something, never on one that sends, buys, deletes or agrees.
- **`MarkdownProse`, a finished text drawn on the server** (`@djangocfg/widget-code/markdown-prose` 0.1.35): `<MarkdownProse content={text} size="base" />` in a server component. It looks like `MarkdownMessage` and is cleaned by the same rules; the browser gets the HTML and not the parser, 404 KB of compressed scripts and not 524 on a page of our reference site. A code fence or a diagram brings its own script only where the text has one. **To do**, for articles and descriptions: change the import, and draw the text in a server component; a page that is a client component takes it as a ready node from its server parent. `MarkdownMessage` stays for what streams, collapses or has `linkRules`.

## [2.1.818] - 2026-12-30

### Added
- `@djangocfg/i18n/copy`: `createWords()`, for a package that carries its own words in 16 languages. The server holds them all and puts those of the page's language into the page; the browser gets these, English, and a file for each other language. `createCopy()` stays as it is.

### Changed
- **A page brings the shell's words in its own language and not in sixteen**, about 11 KB of compressed scripts less on every page. `BaseApp` puts them into the HTML as a JSON block (`<script type="application/json" data-words="shell">`), so nothing is shown in English first. Nothing to do. What the server drew without `BaseApp` above it keeps its text and wakes up once its words are loaded. The words of the settings follow the same way, about 16 KB more on signed-in pages.
- **Private pages no longer load the table of all icon names.** `LucideIcon` brought it, and the list of their files, to every page with the sidebar. It comes now only when an icon is given by its name. **To do**, for a lighter page: give components, `icon: Settings` and not `icon: 'settings'`. A name works as before; its room is kept until the icon is here.
- **The settings dialog brings its panels when it is opened**, no longer to every signed-in page: about 100 KB of compressed scripts, half of them the phone numbers of the whole world. The menu still knows its sections at once. Nothing to do; a test that opens the dialog and reads a panel in the same moment has to wait for it (`waitFor`).

## [2.1.817] - 2026-12-30

### Added
- `@djangocfg/analytics`: `visitorChatHeaders()`. Sent with a form beside `visit: readVisit()`, it lets django-cfg 2.4.299 tell the receiver of a lead what a visitor without an account did in the site's chat (`visit.chats`). **To do**, if you have a public chat and a lead form: `contactRequestsCreate(body, { headers: visitorChatHeaders() })`. Only to your own API. Signed-in people need nothing.

### Fixed
- **The sign-in form is seen with the first paint**, on our reference site on a slow phone about a quarter of a second earlier. Its words were in the HTML, but the step entered with an animation that begins transparent. The step that comes with the page now stands still; the next step, and a sign-in page opened from within the app, enter as before.
- The sign-in form no longer jumps when the provider buttons arrive. Room is kept for exactly the buttons and the line under them, and on a phone the buttons are as high as that room: for two, or for as many as `oauthProviders` names. **To do**, if you offer one provider: `<AuthLayout oauthProviders={['google']}>`.
- **A page no longer answers 500 because its Django was just replaced.** `djangoFetch` asks once more when the server closed the connection under a `GET` or `HEAD`, on the server only and after a tenth of a second. A site keeps connections open between requests, and one that is in use when the old process stops ends with `ECONNRESET` although the new one serves. A write is never sent twice, and nothing is repeated once an answer has begun. It is one half: a repeat that is quick enough can meet the same server that is going, so let that one answer `Connection: close` before it stops, where you can. Nothing to do; a second attempt of your own can go.
- On a phone a link drawn as a button (`<Button asChild><a>`, `ButtonLink`) is as high as the button beside it, 44 px and not 36. `variant="link"` stays as it is. A `max-md:min-h-11` of your own can go.

## [2.1.816] - 2026-12-30

### Changed
- **A page is about 16 KB of scripts lighter** (gzip): the dialog for the second factor, its code field and the QR code came with every page through Google One Tap and are now loaded when somebody needs them. If the file does not come, the person goes to the sign-in page, or that page loads anew. Nothing to do.

### Fixed
- **`EarlyPress`: a press on one choice of several before React is ready is no longer lost.** With `RadioGroup`, or with radio inputs, the form went out with the first choice. The last press of each group is kept and made again before the form is sent; only inside a form. A checkbox is left to the person: nothing is agreed to by a script. Nothing to do but to update.

## [2.1.815] - 2026-12-30

### Fixed
- **`EarlyPress`: a choice made in a list before React was ready is no longer lost.** The page showed what the person had chosen, but React did not know of it: a form with `data-early-press="send"` went out with the first choice of the list, or was refused as empty. Text fields were not affected. **To do** if you use `EARLY_PRESS_SEND` on a form with a `<select>`: update; requests sent since 2.1.812 by people on slow connections may carry a choice that was not theirs.

### Added
- `@djangocfg/layouts/early-press`: `EarlyPress` and `EARLY_PRESS_SEND` by themselves, for a site that uses nothing else of the package.

## [2.1.814] - 2026-12-29

### Fixed
- **`@djangocfg/devtools` lays nothing over a visitor's page any more.** In production an unseen square of 36 px stood in the bottom left corner above everything, or in the top left one where a site's stylesheet does not scan this package, and took the presses meant for what lies there (a "Sign in" icon, a logo, the account's menu at the foot of a sidebar). It was meant for five presses that open the panel, and the panel did not even open. The devtools also took ⌘D, "add a bookmark", from every visitor. `?debug=1` works as before. Until you update: `<BaseApp devtools={{ button: false }}>` takes the square away.

## [2.1.813] - 2026-12-29

### Added
- **widget-chat 0.1.113: the chat shows in one line what the agent does and where it goes** ("Reading example.com…", then "Read example.com +2 · 8s"), and names a page that did not open. On by default in `AssistantChat` once the server sends steps; `steps={false}` switches it off. A chat with its own tool or thought renderer keeps it.
  - An answer that may repeat a web page is drawn as with `untrustedContent`, when the server says so. Nothing to do.
  - No gap behind a link in an answer any more ("Services      .").
  - **To do, only if a chat kind of yours already has a `trace_level`:** the line takes the place of the tool cards there. `steps={false}` keeps the cards.

### Changed
- **widget-chat: the line of steps after a reload is asked for** (`GET threads/<id>/?steps=1`, django-cfg 2.4.297). **To do:** where you write the `retrieve` of `createChatTransport` yourself, pass its new `query` on to the route. Without it all works as before, only the steps are gone after a reload. The visitor's chat needs nothing.

### Fixed
- **widget-editor 0.1.138**: a `MarkdownEditor` that is only opened reports no change. It writes some Markdown its own way (`* one` as `- one`) and called `onChange` for that at once, so a host saved a draft that nobody had touched.

## [2.1.812] - 2026-12-29

### Added
- **A form that is filled in and pressed before the page is ready is no longer lost** (`BaseApp`, on by default, `earlyPress={false}` leaves it out). On a slow phone the page is drawn many seconds before React answers; a press then reloaded the page, the words were gone and no request went out. A small inline script keeps the words and gives them back. Passwords, one-time codes, card fields and files are never kept.
  - **To do on a contact or lead form:** `<form {...EARLY_PRESS_SEND} onSubmit={…}>` (`@djangocfg/layouts`), and the press is sent too, once, as soon as the form is ready and its button is enabled. Other forms keep their words and wait for a new press: nothing is signed in, paid or deleted by a script.
  - A form with an `action` of its own is left alone. A project that enforces a Content-Security-Policy without `'unsafe-inline'` has to allow this inline script, like the other ones of `BaseApp`.
- **widget-editor 0.1.137: a letter.** `<MarkdownEditor format="letter" label="Reply">` holds only what a mail program shows: paragraphs, line breaks, bold, italic, lists, quotes, links. The server renders it with `letter_from_markdown` (django-cfg 2.4.296). `label` names the text box for a screen reader, in every format. The bar shows only buttons of what the editor can hold.
- **widget-forms 0.1.46**: `onFileReject(file, message, reason)` with `too_large`, `type`, `too_many` or `custom`, so that a project can say it in its own words. Fixed: text pasted inside a `FileUploadDropzone` was swallowed; `UploadDropzone` did not take a pasted document and stopped the browser's own paste too late; a finished file had no remove button; a pasted address of a web page was fetched where documents were accepted.
- `pnpm check:page-weight`: what a public page takes from our packages, with a budget that a test of `layouts` holds.

### Changed
- **Pages for visitors are much lighter.** A legal page of our demo app loads 435 KB of scripts instead of 681 (gzip, React and Next included). Nothing to do; import paths, types and checks stay the same.
  - `@djangocfg/api` has one copy of the generated client for all its entries. Before, `@djangocfg/api`, `/auth`, `/clients` and `/hooks` each carried their own, and a page that used two of them loaded it twice. A page now gets the operations and schemas it uses.
  - `@djangocfg/layouts` tells the bundler that its files can be left out one by one. Settings, the sidebar of the cabinet, phone numbers and the list of all icons no longer come with `BaseApp`.
  - **To do for your own client:** generate it again with the next django-cfg, and its unused schemas and field descriptions stay out of the browser too.
- `@djangocfg/api`: `schema.description` of a generated schema is empty; the texts are comments in the package's sources.
- `window.__cfgAuth` is there once a page uses the auth context or sends a request with the client, no longer on a bare import of the package.

### Fixed
- A link to an address that names its language already (`auth.routes.auth: '/ru/auth'` with `i18n.routing`) got it twice: "Log in" led to `/ru/ru/auth`.

## [2.1.811] - 2026-12-29

### Fixed
- `createBaseNextConfig`: a project's own Content-Security-Policy for one address (`/connect/github`) no longer takes our watched policy off all other pages. A policy for the whole app (`/:path*`, `/(.*)`) still stands alone.
- `@djangocfg/api`: the list of connected accounts failed as a whole when one of them had no picture or no e-mail (a sign-in with GitHub). An empty address is taken now.
- **widget-chat 0.1.112: a chat shows pictures of the page's own origin only, unless the project names others.** To do: if cards or answers in your chat show pictures from a CDN, add `<AssistantChat pictureOrigins={['https://cdn.example.com']}>`, or they stay empty. A picture of another site in the text is a link.
- widget-chat 0.1.112: `capabilities={{ voice: true }}` no longer switches the chat's own dictation off.

## [2.1.810] - 2026-12-29

### Added
- **widget-chat 0.1.111: dictation that finds the language by itself**, where the server has it on (`ChatConfig(dictation=True)`, django-cfg 2.4.292). Nobody has to pick a language: the server writes the first dictations down and names it, and once it is certain the browser listens in it with live words. A host has nothing to add.
- **widget-mcp 0.4.54: `McpAgents`**, all that a settings page needs around "Connect your agent": a sentence, the button, first questions, the connected programs.

### Changed
- **widget-chat: one row for dictation.** While somebody dictates, the composer's bottom row holds Cancel, the time, and Done where Send stands. Enter is Done and Escape is Cancel; neither sends the message. Before, Enter stopped a dictation and sent it, and Escape kept the text.
- **widget-mcp: `McpSetupButton` is one button** with one wording at every width; `size` is deprecated and does nothing. After a press it says that the copied line works once, for ten minutes, and belongs only into the person's own agent. In the dictionaries `setup.buttonShort` is gone.

### Fixed
- widget-chat: in a right-to-left page the composer's buttons stand at the end of the row.

## [2.1.809] - 2026-12-29

### Fixed
- **An app with `headers()` of its own sent none of our security headers**: `createBaseNextConfig` put the project's function in place of its own. Now both are sent, and of one name the project's: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Strict-Transport-Security` of a day. **Look before you update:** a page that another site frames on purpose needs `allowIframeFrom: [...]`.
- The Content-Security-Policy does not switch on by itself in such an app: it is `Content-Security-Policy-Report-Only`, and the browser's console names what it would block. Look through the pages (maps, analytics, Turnstile, pictures of other hosts, the chat), then set `csp: { enforce: true }`. An app that sends a policy of its own gets no second one. Without `headers()` nothing changes.
- A project's `redirects()` and `webpack` replaced ours in the same way. Now ours for double slashes in a path run first, and `webpack` is called after our set-up, as the docs always said.
- widget-chat 0.1.110: when the conversation does not load and the server says that the chat cannot answer, the line is the one with the way to a person.

### Removed
- **Arabic, in every package and widget** (the owner's decision): `ar` is gone from `@djangocfg/i18n/locales`, `LOCALES`, `DEFAULT_LOCALES` and all dictionaries; 16 languages are left. **To do:** a dictionary of your own typed `Dictionaries<T>` fails its type check on the key `ar`: take the key out. An import of `ar` fails the build. An app that lists `ar` in its own routing shows our words in English there. Right-to-left layout stays, for a language of your own and for what people write.

## [2.1.808] - 2026-12-29

### Added
- widget-chat 0.1.109: buttons under an answer (`actions`) take words and addresses per language and show the page's; `useSession().conversationId` from the first send on; the page's chip comes back after Suspense.
- widget-chat 0.1.109: **`<AssistantChat untrustedContent>`** for a chat whose tools read what strangers wrote (letters, reviews, web pages). A picture of another site in an answer is a link and is not fetched, a labelled link says where it leads, no link title is looked up. Off by default.

## [2.1.807] - 2026-12-29

### Added
- `createBaseNextConfig` sends `Strict-Transport-Security` in a production build, on an https request, for the host itself: one day. Raise it with `hsts: { maxAge }`, turn it off with `hsts: false`; your own header in `headers` wins.
- **The board (`Kanban`, `@djangocfg/widget-data` 0.1.42) works by finger and by keyboard**: a menu "Move" on each card, a line where the card lands, columns that refuse a card (`canMoveCard`), links and buttons in cards that work.
- The chat (`@djangocfg/widget-chat` 0.1.108) says at once when it cannot answer and offers the contact page; a conversation that does not load leaves an empty chat, not an error.

- Settings: **"E-mail language"**, the language that letters come in, kept in the account and apart from the language of the page. For every signed-in person.

### Changed
- Drag and drop runs on `@dnd-kit/react` (tree and board); `@dnd-kit/core` is gone from `widget-data`. In the tree nothing changes for a host.
- **`Kanban` calls `onMoveCard` / `onReorderCard` once, at the drop**, no longer at every card on the way. `useKanbanContext` has `placeCard` in place of `setDragState`, and `dragState.overIndex` in place of `overCardId`.

## [2.1.806] - 2026-12-29

### Fixed
- **A card in a chat answer stays where it stood after a reload** (`@djangocfg/widget-chat` 0.1.107, with django-cfg 2.4.287); it used to move below the text.

## [2.1.805] - 2026-12-28

### Added
- **Buttons under an assistant's answer** (`@djangocfg/widget-chat` 0.1.106, with django-cfg 2.4.286): a tool sends one to three links with the site's own words, and the chat draws them as buttons when the answer is complete.

## [2.1.804] - 2026-12-28

### Fixed
- **Back from a provider, the sign-in page stays until it is done.** "GitHub octo is connected" left by itself before Undo could be pressed, and an offer to connect a second provider after a sign-in with the first could be missed. A signed-in person who opens a stale callback address goes on to their page.

## [2.1.803] - 2026-12-28

### Fixed
- A plain sign-in asks the server nothing extra. Since 2.1.802 it asked for the connected providers and the authenticators each time, also when there was nothing to offer.

## [2.1.802] - 2026-12-28

### Added
- **"Your account does not have GitHub yet" leads on** (`AuthLayout`). The address that the provider proved is in the field, so a code by email is one press. After the sign-in the page offers once to connect the provider (whoever has just signed in with a code of their authenticator is not asked for another, with django-cfg 2.4.283), says which account at the provider it was, with Undo, and goes on to the page the person wanted. A project does nothing for it.

### Fixed
- Cancel at the provider while connecting from the settings goes back to the settings. It ended on the sign-in form.

## [2.1.801] - 2026-12-28

### Added
- **A person sees which programs they connected, and disconnects one**: `McpConnections` of `@djangocfg/widget-mcp` 0.4.52. The consent page takes the project's own fields, and the setup button fits a narrow menu, says when its line has no one-time code, and quotes a project that refuses. Needs django-cfg 2.4.282.
- `languages.sources('/genre', '/genre/:path*')`: several pages at once for `next.config`.

## [2.1.800] - 2026-12-28

### Added
- **The languages of a site, said once: `defineLanguages`** (`@djangocfg/nextjs/languages`). The list, which are indexed or only planned, the default, retired prefixes, and one required answer: a public site or an app. Out of it come the routing, the proxy (`/languages/proxy`: a retired prefix moves in one 301, no page but `/` looks at the reader, no cookie on kept pages), canonical, hreflang and sitemap entries that name only what is indexed and there, and the patterns for `next.config`. What cannot be meant stops the build: a language that is served and retired, a default that is not served.
- **A ready test for them**, one line in a project: `checkLanguages(languages, proxy, { page: '/pricing/' })` (`/languages/testing`). It asks the project's own proxy and names each fault that our sites had.

### Fixed
- A change of language keeps the query and the hash of the page: a filtered list began anew. With `useChangeLocale(languages)` it goes to the final address, without a redirect.


## [2.1.799] - 2026-12-28

### Added
- `makeMetadataFactory({ localePrefix })`: `as-needed` leaves the default language out of canonical, `og:url` and hreflang, `never` every language. Without it nothing changes: a site with `as-needed` routing told search engines addresses that redirect.

### Changed
- **`createProxy` with `localeCookie: false` no longer looks at the reader on `/` by itself.** Such a site stands behind an edge that keeps its pages; one that keeps `/` whatever the response says would have sent one reader's redirect to everybody. If your edge leaves `/` alone and you want the reader's language there, say so: `createProxy(routing, { home: 'detect' })`, or `'choice'`.


## [2.1.798] - 2026-12-28

### Fixed
- **Two projects open on one `localhost` keep their sign-ins** (`@djangocfg/api`, development only). Cookies do not know ports: the page of another project took a new session for its own, its API refused it, and it cleared the cookies for everybody, so a sign-in was gone within a second. Each page now keeps the session that its own API accepted and leaves a foreign one alone. The console says what happened, who did it where that is known, and what to do. Production is untouched.

### Added
- `@djangocfg/nextjs/translated-page`: `keepTranslatedPageAlive()` for an app without `BaseApp`, called in `instrumentation-client.ts`. A page that the reader's browser translates stays alive after a press. It loads the library and nothing else.

### Changed
- Codes, keys, commands and paths in our components say `translate="no"`: a browser that translates the page left a two-factor code or a cron line no longer as it was. `check:translate-no` in `lint` keeps it so.


### Fixed
- **A site without the locale cookie remembers the language that a reader chose.** With `localeCookie: false` the switch wrote the choice, and nothing read it: the next visit to `/` followed the browser again. And a page without a language in its address was redirected by one reader's browser, which an edge then kept and sent to everybody. Now only `/` looks at the reader (their choice, else the browser's languages), nobody keeps its answer (`Cache-Control: private, no-store`), and every other address answers all alike. No setting to change. `createProxy(routing, { home: 'choice' })` follows the choice alone; `localeDetection: false` leaves `/` in the default language as before.
- **The quiet words of the sidebar are readable in every theme.** The labels of its groups and the line under the site's name stood at a contrast of 2.9 to 3.4 on a light sidebar, where small text needs 4.5. They take 70 % of the sidebar's own text colour now, which passes in all presets, light and dark. An override of `[data-sidebar="group-label"]` can go.

## [2.1.797] - 2026-12-27

### Fixed
- **The presses in an error report carry less of other people's data.** A link is told by its path and no longer by its text, an option of a list by its role alone, and mail addresses and long numbers in a control's name are masked. The account button of the layouts, whose name is the person's, is marked `data-private`. A name or a file on your own button cannot be recognised: put `data-private` on it or above it.

## [2.1.796] - 2026-12-27

### Added
- **The browser remembers the visit** (`@djangocfg/analytics`: `visitMemory`, `readVisit`, `clearVisit`): how the person came, pages, active time, visits in 90 days. It sends nothing by itself. `BaseApp` switches it on; `analytics={{ visit: false }}` switches it off, `{ private: [...] }` leaves out more addresses.
- An error report says what led to it: the last pages and presses, in `extra.before` (`@djangocfg/devtools`: `before`). Names of controls, never what was typed; `data-private` leaves a name out.
- The assistant is told which pages the person opened before in this visit.
- `gbraid` and `wbraid`, Google's click ids of iPhones, are read.

## [2.1.795] - 2026-12-27

### Fixed
- "Connect Google in Settings, under Security" sent people to the wrong block: it says "Sign-in methods" now, the block's own title, in all 17 languages.
- **A phone page could stay unscrollable** after a video in full screen lay over an open chat or menu and the lower one closed first: each lock gave back the "hidden" of the other. The player (`@djangocfg/widget-video` 0.1.4) and its stories stop the page by a mark on `<html>` and write no inline style. The lightbox of the gallery (`widget-visual` 0.2.9) and a diagram in full screen (`widget-diagram` 0.1.36) use `useBodyScrollLock`; a closed diagram also took away the lock of whatever was open.

### Changed
- **A finished sign-in names its way as `method`**: `auth_login_success` carries `email`, `password`, `google`, `github`, `google_one_tap`, `2fa` or `2fa-setup`. `label` says the same, as before. Google One Tap was counted as `google` and is `google_one_tap` now, in `sign_up` too: a report that adds up `google` needs both.

## [2.1.794] - 2026-12-27

### Added
- `--cfg-hint-bottom`: how far above the bottom edge the "This page is available in …" card stands, for a site with a bar of its own down there: `.has-bottom-bar { --cfg-hint-bottom: 5.5rem; }`. The note of a running Google One Tap sign-in takes it too. Without it 1rem as before.

### Fixed
- **A page that the browser translates stays alive.** With the translation of Chrome, Edge or Firefox on, a press on a button could leave an empty page: the translator takes text nodes out that React still holds. `BaseApp` puts them back first, with the library [`translation-resilience`](https://github.com/alexspeller/translation-resilience) (MIT, about 5 KB, pinned). It is idle until a translator appears: while nobody translates, a wrong node of your own throws as before; on a translated page it is forgiven. `translatedPage={false}` turns it off, for an app that installs the library itself. An app without `BaseApp` calls `installTranslationResilience()` before its first render.
- **The two-factor QR code can be scanned with a browser extension**, such as the "Authenticator" extension for Chrome, in the sign-in dialog and in Settings. Such a tool lays a layer over the page to draw a box on; under our dialog that layer got no mouse, so it stayed on the screen with its hint picture and nothing could be scanned. The dialog in Settings stays open while the box is drawn, and still closes by a click on its backdrop. The rule comes with `@djangocfg/layouts/styles`, which your app imports already. Tried with a copy of that extension's layer built from its source; the extension itself was not run.
- The days of the cron editor (`@djangocfg/widget-forms` 0.1.44) are named as they read: "Mon, Monday". They showed "Mon" and were called "Monday" (axe `label-content-name-mismatch`).
- That card stays above the phone's home indicator and above the install bar of `PwaInstall`; it lay on them.

## [2.1.793] - 2026-12-27

### Fixed
- **The triggers of `LocaleSwitcher` pass axe 4.14.** 2.1.792 named the dropdown's trigger "Change language: English (EN)"; axe 4.14 leaves out what stands in brackets, found the visible `EN` missing and failed every page with the switcher (`label-content-name-mismatch`, on by default since that version). The name is "Change language: EN, English" now. The trigger that opens the dialog or the phone sheet had only "Change language" and is named the same way. A test that finds the button by its exact name needs the new one.
- More controls whose name did not hold what they show, found by running that rule over the stories of the core: `FilterButton` with a count ("Filters, 3", was "Filters (3)"), `CopyButton` with a text of its own (named by it), the days of `Calendar` in English ("Sunday, December 27, 2026", was "27th"), the avatar button in the settings, the brand link of the private sidebar, the devtools button with errors. The same goes for tests: look for the new names.
- The same in the widgets: `@djangocfg/widget-chat` 0.1.103 (a step of a run and a tool call are named by their line, "Show details" or "Expand tool call" behind it), `@djangocfg/widget-forms` 0.1.43 (the drop zone by its text and size limit, the language chip "Recognition language: US, English"), `@djangocfg/widget-video` 0.1.3 (the time button starts with the time it shows), `@djangocfg/widget-visual` 0.2.8 (colour swatches; a gallery tile with its video length and "+3"), `@djangocfg/widget-chat-dev` 0.1.14 ("Copy .env").

## [2.1.792] - 2026-12-27

### Added
- `LocaleSwitcher` takes `showCodeInList`: `showCode` with `showCodeInList={false}` writes `EN` in the trigger and only the names in the list. Without it both follow `showCode`, as before.

### Fixed
- The trigger of `LocaleSwitcher variant="dropdown"` says to a screen reader what it is and which language is on: "Change language: English (EN)". It said only "EN". A test that finds the button by its exact name needs the new one.
- The list of languages has a solid ground, so names stay readable over a picture, and a hairline around each flag: the white part of Indonesia, Poland or Korea was lost on white.

## [2.1.791] - 2026-12-27

### Fixed
- **A signed-in person who opens the sign-in page at `/auth/` or `/ru/auth` goes on to their own page.** Only the exact `/auth` was recognised; with a slash at the end or a language in front they saw the empty form.
- **The field for a one-time code has a name for a screen reader**, in the language of the page: on the sign-in page, in the two-factor dialog (the backup code too) and its setup, and in Settings. axe reported it as "Form elements must have labels". If you use `OTPInput` in a form of your own, give it `aria-label` or `aria-labelledby`; the cells have no name by themselves.

## [2.1.790] - 2026-12-27

### Added
- **Languages as real links.** `i18n.hrefFor(locale)` of `BaseApp` (or `hrefFor` of `LocaleSwitcher`) makes each language an `<a href hreflang lang>` to the same page, in the HTML of the server too. A plain click still calls `onLocaleChange`; with `LocaleLink` your own link component, such as the one of next-intl, takes it.
- `LocaleSwitcher` takes `triggerTone="inherit"`: the trigger has the colour of its surroundings and no ground, for a header on a picture. The opened list keeps its own colours.

### Fixed
- **The flag of the language is there when the page appears.** `Flag` and `LanguageFlag` stood empty in the server's HTML and drew the flag a moment later. Nothing to change in your code. A box that still waits has no outline.
- **The assistant's conversation no longer comes with every page.** `@djangocfg/widget-chat` 0.1.102 tells the bundler that its modules may be left out when unused. Load `AssistantChat` lazily at the first opening, and the page carries the button and the frame only: one site measured 317 KB gzip less on each page. A page that imports the button alone gets a tenth of what it got.
- **Less of zod in the pages, where the bundler left it in.** `@djangocfg/api/auth` asked for the whole of zod with the messages of all its languages; now it asks only for what it uses. Built with esbuild, a page with sign-in is about 64 KB gzip lighter. Turbopack had left those messages out already: a site measured the same weight before and after. In your own code prefer `import * as z from 'zod'` to `import { z } from 'zod'`.
- **A plain text no longer brings the table of emoji names** (45 KB gzip): `MarkdownMessage` of `@djangocfg/widget-code` 0.1.33 loads it when a text has a name such as `:rocket:`, which shows as written until then. A link chip no longer brings the file icons. With `@djangocfg/widget-editor` 0.1.135 and `@djangocfg/widget-data` 0.1.41.

## [2.1.789] - 2026-12-26

### Fixed
- **The "Delete account" dialog says which word it wants.** The word stood only as a pale hint in the field, and with any other word the dialog closed while the account stayed. Now a line above the field asks for it, and the red button works only when the word is right.

### Added
- `window.dialog.prompt()` takes `label`, a visible line above the field, and `requiredValue`, the answer without which the confirm button stays off. With `variant: 'destructive'` that button is red, as in `confirm()`.

## [2.1.788] - 2026-12-25

### Fixed
- **A form of your own that calls `login()` or `verifyOTP()` brings the person back to the page they were on their way to.** On the sign-in page two redirects ran at once; the first took the saved address, and the second went to the default page. After a second factor both ran as well. The sign-in page of `@djangocfg/layouts` was not affected. If your form reads the saved address and passes it as `redirectUrl` to get around this, you can take that out.

## [2.1.787] - 2026-12-25

### Added
- **Settings: `builtins.deleteAccount.note`**, a sentence of your own beside "Delete account", with a link if you like: what you keep and for how long.

### Fixed
- **"Delete account" no longer promises more than the server does.** The words said that the account and all its data go for good. By default the account is closed, the profile emptied and the row kept with its email address, so they say that now, in all 17 languages. If you set `account_erase_after_days`, say the number of days in the new note.

## [2.1.786] - 2026-12-25

### Upgrade notes
- **A path that opens something by itself must be named in `googlePage`** (or `googlePrivacy.routes`): a check, an invitation or a review that anybody with the link can open. Look for route folders such as `[token]`, `[code]`, `[key]`, for ids that are checked without a sign-in, and for pages marked `noindex`. The framework has no such page of its own.
- **Do you do that already? Take this version.** Until now Google's script could send those addresses itself. In some properties it sends the first page view on its own, against what we tell it: with `googlePrivacy` that view and the scroll event carried the real address. `googlePage` of 2.1.785 let the page's title through. Beside a Tag Manager container both let the address through.
- **Remove your own event for the assistant's contact form**, or each contact counts twice: `@djangocfg/widget-chat` 0.1.101 sends `generate_lead` by itself when a contact was left. Search your code for `generate_lead` near `submitLead`, `requestHumanRenderer` and `onRequestSent`. A request sent from a confirmation card is told under another name, `assistant_request_sent`: if you count those as leads, your own `generate_lead` there may stay.
- **Goals and funnels on `layouts.auth.step_viewed` need the new name `auth_step_viewed`.** Google does not allow a dot in a name. Look under Analytics goals and Analytics funnel steps in Django Admin; the old name gets no new events.

### Added
- **`googleSendAfter: 'interaction'` keeps robots out of Google.** Google hears of a visit only once a person has used the page or had it in sight for ten seconds (`googleVisibleSeconds`). What happened before is sent then, in order. Off by default, since it changes your numbers at Google.
- `@djangocfg/widget-chat` 0.1.101: `assistant_opened`, `assistant_started`, `generate_lead` and `assistant_request_sent`, never with a word of what was written.

### Security
- **A hidden address stays hidden from what Google's script does by itself.** On a page whose address `googlePage` changes, Google gets the told path as address and title, and none of its own events (scroll, clicks, forms). With `googlePrivacy` it gets none of those on any page. Both also beside a Tag Manager container; what the container itself sends is set in the container. A last check refuses any measurement that still names the address. Tried in a browser with Google's real script, on three properties.

### Fixed
- **The first page of a visit is counted once in Google.** In some properties Google's script counted it a second time by itself. Page views there fall from this version on; visitors stay the same.
- Events and the signed-in user that come while Google's tag is still loading are sent when it is there. They were lost.
- `auth_oauth_start` is sent once; a provider sign-in that needed a second factor sent it twice.

## [2.1.785] - 2026-12-25

### Upgrade notes
- **The browser now sends `sign_up` itself**, see below. If your project sends an event of that name, remove yours, or each new account counts twice.

### Added
- **`sign_up`, once for each new account**, when its first sign-in is complete, also after a second factor had to be set up. It goes to your own analytics and to Google like every other event. A sign-in with a provider says it with any server, an email code from django-cfg 2.4.258 on.
- **`googlePage` keeps an address from Google.** `BaseApp` `analytics.googlePage` (or `ga4({ page })`) says what Google is told instead of a page's path, or `null` for nothing about that page. For addresses that open something for whoever has them.

### Fixed
- A sign-in through Google One Tap sends `auth_login_success` in the browser, as every other way in does.

## [2.1.784] - 2026-12-24

### Upgrade notes
- **A private page without `PrivateLayout` needs one line.** When a session ends, only a page that says it needs a sign-in leads to the sign-in page. `PrivateLayout` says it for you. In a private layout of your own: `import { usePrivatePage } from '@djangocfg/api/auth';` and, at the top of the component, `usePrivatePage();`. A layout that itself sends a guest away by `useAuth().status` works without it.

### Fixed
- **An old session no longer throws a visitor off a public page.** Whoever had signed in some time ago and followed a link to a public page got the sign-in form instead of the page, as soon as a request answered with a final 401. The session now ends quietly there, the page stays, and what failed with the old token is asked once more as a guest. A page under `PrivateLayout` leads to the sign-in page as before.
- **A diagram no longer asks Google Fonts for a font.** `@djangocfg/widget-media` 0.1.59 (`Diagram`, `renderDiagram`, the chat's diagrams): every drawing made the reader's browser call `fonts.googleapis.com`, from private pages too. Its text now has the font of the page around it. `@djangocfg/widget-chat` 0.1.100 brings it to the chat.

## [2.1.783] - 2026-12-24

### Added
- **A page can ask where its visitor is**: `useVisitorPlace()` in `@djangocfg/api/hooks` gives country, region, city, time zone and rounded coordinates, asked once and only in the browser. It needs django-cfg 2.4.249 with `VisitorGeoConfig(endpoint=True)`; without it `place` stays `null`. The generated `cfgVisitorRetrieve` and `useCfgVisitorRetrieve` are in the client too.

## [2.1.782] - 2026-12-24

### Fixed
- **After a second factor, or a provider in a flow of your own, a person lands on the project's page.** Three places went to `/private` whatever `routes.defaultCallback` said, so a project with another landing page could show a 404 right after sign-in.

### Added
- **The landing page can depend on the person**: `routes.afterSignIn: (user) => user.is_staff ? '/admin' : null`. It comes after the page they were on their way to and before `redirectUrl` and `defaultCallback`. `useAfterSignIn()` ends a sign-in form of your own the same way.
- `@djangocfg/widget-chat` 0.1.99: links in an answer only to pages the site has (`sitePages`), and facts of the open page (`data-ai-context`), with django-cfg 2.4.247.
- `@djangocfg/widget-chat` 0.1.98: a signed-in account that may not write in a chat is told so (django-cfg 2.4.246, 403 `forbidden`).

## [2.1.781] - 2026-12-24

## [2.1.780] - 2026-12-23

### Added
- `@djangocfg/widget-chat` 0.1.97: "Not done: ..." under an answer whose action failed (django-cfg 2.4.244).

## [2.1.779] - 2026-12-23

### Fixed
- `@djangocfg/widget-chat` 0.1.96: lists in an answer show their numbers and bullets.
- `@djangocfg/layouts`: the question of "Other devices" speaks of an API key only where the site has them (`builtins.apiKeys`). In your own `SettingsCopy` the sentence is `otherDevices.confirmApiKey` now, apart from `confirmText`.

## [2.1.778] - 2026-12-23

### Added
- `@djangocfg/widget-chat` 0.1.95: `AssistantChat guestInvite`, one quiet line that invites a guest of a public chat to sign in after a few answers. Off by default.

## [2.1.777] - 2026-12-23

### Fixed
- `@djangocfg/widget-chat` 0.1.94: when the assistant cannot answer for now (the day's budget is spent), it says so instead of "Try again", and `AssistantChat contact={{ href }}` offers the site's contact page. Needs django-cfg 2.4.242.

## [2.1.776] - 2026-12-23

### Added
- `@djangocfg/widget-chat` 0.1.93: `AskAssistantButton` and `askAssistant({ subject, prompt })`, "Ask about this" on a card or a product page. The assistant opens on that thing. See the package changelog.

## [2.1.775] - 2026-12-23

**From this version on, page views and pages per visit in Google Analytics are lower because each view is counted once; visitors are unchanged.**

### Added
- `@djangocfg/layouts`: `builtins.otherDevices` for "Other devices > Sign out": `false` hides it alone, `{ aiApps, note }` says what is true on your site. **If AI apps sign in to your backend (MCP), pass `{ aiApps: true }`.**

### Fixed
- `@djangocfg/layouts`: the question before "Other devices > Sign out" no longer claims on every site that connected AI apps lose their access. Where they are connected to another service they stay connected.
- `@djangocfg/analytics`: **a page is counted once in Google Analytics.** A move inside a site was counted twice, by us and by Google's enhanced measurement (on by default in every property); on some pages the first view was counted twice too. No setting in Google has to be changed. A page that also runs a Tag Manager container is left alone.
- `@djangocfg/analytics`: page addresses go to Google without their query, except campaign and click ids (`utm_*`, `gclid` and its kind). Search words, emails and tokens in an address went along until now. Reports by query parameter are empty from now on.

## [2.1.774] - 2026-12-23

### Added
- `@djangocfg/layouts`: Settings > Account has **Other devices > Sign out**, in 17 languages: every other session ends, this device stays signed in. Hide it with `builtins.security: false`. It needs django-cfg 2.4.240; an older server gives "Could not sign out the other devices".
- `@djangocfg/api`: `auth.signOutOthers()` for an interface of your own. It takes the place of a token renewal and holds the same lock, so another tab never presents the old pair.

## [2.1.773] - 2026-12-23

### Fixed
- `@djangocfg/ui-core`: `Dialog`, `AlertDialog` and `Sheet` opened from code, without their `*Trigger`, give the focus back to the element that opened them. It stayed on the page, so a keyboard or screen-reader user started again at the top. A host that moves the focus itself, or calls `preventDefault()` in `onCloseAutoFocus`, keeps the last word.

## [2.1.772] - 2026-12-23

- **Sign-in page:** when the server cannot take codes just now (django-cfg 2.4.235, `sign_in_unavailable`), it says so in the page's language, in 17 languages: "Sign-in by code is unavailable for the moment. Try again in a minute."
- **api:** `requestOTP()` gives `errorCode` on a failure, and the form's `errorCode` is set after a refused request and a refused resend, not only after a wrong code.

## [2.1.771] - 2026-12-23

- **Sign-in page, closed registration:** somebody whom Google or GitHub brings with an address that has no access reads which address it was, and gets the button "Use another account": the provider then asks which one. In 17 languages. Until now the page said "Sign in with an email code first", and no code ever came. Needs django-cfg 2.4.234; with an older server the page stays as it was.
- **api:** `useOAuthLogin().start(provider, { selectAccount: true })`, and `onError(message, code, email)`: `email` comes only with `registration_closed`. Show it to the person, do not log it.

## [2.1.770] - 2026-12-23

- **Sign-in page:** the consent line under the button ("By continuing you agree to the Terms and Privacy Policy") is in the page's language, in all 17. In English it is unchanged.

## [2.1.769] - 2026-12-23

- **Sign-in page:** with Google or GitHub buttons the line under the title says "Choose how to continue" instead of "Enter your email to continue", in 17 languages. Without buttons nothing changes.

## [2.1.768] - 2026-12-23

- **api: `auth.freshToken()`** and `useAuth().freshToken`: the access token for a request of your own, renewed first when it has run out. `null` when signed out; it rejects when the API cannot be reached, and the session stays. `getToken()` still gives the stored token as it is.
- **analytics:** `djangocfg({ renewAuth })` renews the token before an ordinary flush. `BaseApp` does it for you.
- **nextjs:** `serverAuthHeaders()` leaves out an access token that has run out. A public endpoint answers 401 to a dead token but serves a guest.
- `@djangocfg/widget-mcp` 0.4.51 and `@djangocfg/widget-chat` 0.1.92 use it.

## [2.1.767] - 2026-12-23

- **api: sign-out revokes the refresh token on the server.** The page changes right after the click, and the browser could cut the request, so the token stayed valid until it expired. The request now outlives the page.
- **api: a page with `requireAuth={false}` shows no "Checking your sign-in…" for a frame.** The server sends its content too.
- **api:** the profile has `public_id` and `short_code`. Both may be missing or null: a server before django-cfg 2.4.233 does not send them.
- **layouts: no English left in the shells.** The loading lines of a guarded page, the language picker, the theme buttons, "More", "Actions", "Home", the sidebar's names for a screen reader, the avatar messages, "attempts left" and the staff-only page speak the page's language (17 languages). Texts a host passes itself still win. A test scans the sources, so a new English word fails.
- **layouts: the error message a visitor sees** (server error, no connection, no access) is translated too; the number for support stays. In English the title "Invalid data received" / "Invalid server response" is now "The server sent an unexpected answer".

## [2.1.766] - 2026-12-22

### Fixed
- Two-factor setup, the second-factor prompt, "turn off" and "connect a provider": after a refused code the field is empty and has the focus again. The old digits stayed and typing did nothing until a click.
- `@djangocfg/widget-visual` 0.2.7: the zoom, download, share and close icons of the gallery lightbox sat left of centre on a phone, where buttons grow to 44px. The same in `@djangocfg/widget-media` 0.1.58 (`ImageViewer` arrows) and `@djangocfg/widget-forms` 0.1.42 (cron help). The dots under the gallery's carousel and compact card grew to large circles there; they are dots again, with a larger touch area.
- `@djangocfg/widget-visual` 0.2.7: the next picture of the lightbox slides in from its side instead of jumping; not with reduced motion. Coming from before 2.1.745 (2026-12-16), remove your own dark overrides of the lightbox: it is always dark, and an override turns its icons dark on black.
- Settings: the avatar button and the dialog's description for screen readers were English in every language.
- A site with one language no longer shows a language switcher (sign-in page, navbar, footer, Preferences).

## [2.1.765] - 2026-12-22

### Added
- `<BaseApp pwaInstall>`: offers to install the site as an app. A bar at the bottom edge on a phone, a card on a computer; the browser's own dialog where there is one, the three steps on an iPhone. From the second visit, quiet after a "no", 17 languages, no API. Off by default. **Not tried on a real iPhone or Android phone yet: try it on one before a project switches it on.** Also `PwaInstallButton`, `usePwaInstall()`, `pausePwaInstall()`.
- Toasts and the assistant's button (`@djangocfg/widget-chat` 0.1.89) move up while the bar is there.

### Fixed
- `@djangocfg/ui-core`: on phones a radio, checkbox or switch with `absolute inset-0` (the whole card is the target) fell back into the flow and pushed its label away. Any position utility wins now. The invisible hit area ends at 44px and no longer reaches from a large control into its neighbour. A cover of your own for this can go.

## [2.1.764] - 2026-12-22

### Added
- Sign-in: when the server requires a second factor and the account has none, the challenge dialog sets one up (17 languages). `secondFactorSession(answer)` and `TwoFactorSetup setupSessionId` for own forms.
- The code form shows as many cells as the server says (`otpLength`, 4 or 6). For django-cfg 2.4.231.

## [2.1.763] - 2026-12-22

### Fixed
- `@djangocfg/widget-chat` 0.1.88: with `tablet="sheet"` the full-screen assistant no longer reopens by itself after a reload; no `restoreFrom` needed.

## [2.1.762] - 2026-12-22

### Changed
- `@djangocfg/widget-chat` 0.1.87: the assistant panel stays open across a reload by default. `createAssistantUi()` remembers `open` for the tab and `width` for good; no `storage` to wire. The floating window (768 to 1280 px) comes back too, a phone's sheet does not. A host with `tablet="sheet"` passes `restoreFrom: 1280`; a host that keeps `docked` in its own `useState` changes once (see the package changelog).

## [2.1.761] - 2026-12-22

### Fixed
- `@djangocfg/api`: the runtime no longer sends `X-Client-Time` from the server. Next.js keys a cached fetch by its headers, so the new time on every call kept a generated call with `next: { revalidate }` from ever hitting the cache: each answer became a new cache file and Django got every request. Browsers send the header as before; on the server `request.client_time` is now `None` (it held the server's own clock). A header your own code changes per call still defeats the cache: see "Next.js cached server fetches" in the client runtime docs. Test `next-fetch-cache.server.test.ts` checks Next's real cache key.

## [2.1.760] - 2026-12-21

### Added
- `@djangocfg/widget-ogimage` 0.1.32 `createOgCards` takes `format: 'jpeg'` and `quality` (default 80); `contentType` follows the format. PNG stays the default, so existing hosts see no change. Choose JPEG where cards carry photographs: a photograph card drops from about 0.6-1.1 MB to 60-180 KB, under the 600 KB WhatsApp documents for a link preview. The encoder is `sharp` (now a dependency; Next.js already installs it); where it cannot load, the card goes out as PNG. Also exported: `toJpeg`. When switching a live site: (1) expire the old PNG answers, in a card cache on disk (clear it or key it by format), in your own cache headers and in a CDN; (2) after the deploy check one card's `content-type`: `image/png` means `sharp` did not load. A standalone Docker image needs the `sharp` binary for its own platform.

## [2.1.759] - 2026-12-21

### Fixed
- Storybook accessibility checks now fail the run (`a11y: error`) on the chart gallery (area, bar, line, pie, radar, radial, tooltip), the chart series, the visual gallery and thumbnails, and the ui-core `Chart` stories; they found two defects:
  - `@djangocfg/widget-charts` 0.2.2 `MiniChart` (and `Trend`, which draws one): a decorative chart (`values={false}`) is hidden from assistive tech, yet Recharts made it a keyboard stop, so Tab landed on something a screen reader could not announce. Its keyboard layer is off when the chart is decorative.
  - `@djangocfg/widget-visual` 0.2.6 `GalleryCompact` takes `label`, the carousel's accessible name. Each carousel is a region, and a list of cards showed several regions nobody could tell apart. Set it per card, e.g. `label="Photos of 12 Oak Street"`.

## [2.1.758] - 2026-12-19

### Changed
- `@djangocfg/widget-chat` 0.1.86: Stop also stops the answer on the server (`POST .../messages/<id>/cancel/`), so it is stored cancelled instead of running on unseen; leaving the chat or unmounting cancels nothing. A stream lost after the answer began is followed again from storage (`GET .../messages/<id>/stream/?after=&text_offset=` with `Last-Event-ID`, after 1, 2 and 4 s) into the same message; reconciling the stored thread stays the fallback. Needs the kit's stream and cancel routes on the server (django-cfg since before 2.4.223). Hosts on `createChatTransport` change nothing; a custom transport without the new optional `attach` / `cancel` behaves as before. Tests `resume-cancel.test.ts`, `wire/resume.test.ts`, mutation-checked.

## [2.1.757] - 2026-12-17

**Breaking for builds:** a production `next build` on `createBaseNextConfig` now fails without a usable API origin (missing, malformed or local). Fix per app: (a) `NEXT_PUBLIC_API_URL` at build time; (b) `createBaseNextConfig({ api: '<origin>' })`; (c) `api: false` for a site with no backend. Runtime behaviour is unchanged.

### Changed
- **Breaking for builds.** `@djangocfg/nextjs` `createBaseNextConfig`: a production `next build` now fails when the app has no usable API origin: none configured, not an absolute http(s) URL or same-origin path, or a local host (`localhost`, `127.0.0.1`, `::1`, `0.0.0.0`). Such a bundle shipped with every API request refused ("API origin is not configured") or sent to the visitor's own machine, and the only signal was a build-log warning: one consumer's signed-in area failed that way for days on a green build. Fix per app: `NEXT_PUBLIC_API_URL` at build time; or the new `api` option with the origin the app configures in code (checked, and baked into `NEXT_PUBLIC_API_URL` when that is empty); or `api: false` for a site with no backend. `DJANGOCFG_API_ORIGIN_CHECK=warn` is for test builds against a local backend. `next dev`, `next lint` and tests only warn. `hasApiUrl()` now uses the same rule as `@djangocfg/api`'s resolver, so `NEXT_PUBLIC_API_PROXY_URL` counts (a parity test holds both). Docs: api-generation troubleshooting.
- Consumer build fixture: builds with an API origin and checks it reached the client bundle.

### Fixed
- `@djangocfg/ui-core` `Drawer` (and the mobile `Sidebar` built on it): closing from inside returns focus to the opener on a fast-frame browser too. The focus follower was bounded by 90 animation frames; a headless or high-refresh browser ran them out before the closing panel unmounted, and focus fell to `<body>`. It is now bounded by time (3 s). Story `CloseFocusFastFramesSafety` (frames every millisecond), red before the fix.

## [2.1.756] - 2026-12-17

### Fixed
- `@djangocfg/widget-chat-dev` 0.1.13 OpenAPI playground: a key chosen earlier in the tab survives a reload where the keys load asynchronously (the header sync cleared it against the still-empty list and wrote `null` over the stored choice); the site's sign-in token (`localStorage.auth_token`) is attached only to the page's origin, the configured API origins and the selected endpoint's own origin, never to another host typed into the URL field; a request replaced by a newer Send no longer overwrites the newer answer. Stories `StoredKeySafety`, `TokenScopeSafety`, `RequestRaceSafety`, mutation-checked.
- `@djangocfg/widget-overlay` 0.1.21 `Tour`: a step selector that is not valid CSS no longer throws from `querySelector`; a step whose target is missing shows centred instead of leaving the tour open and invisible; steps that shrink under a later step move the tour to the new last one. Stories `MissingTargetSafety`, `ShrinkingStepsSafety`, mutation-checked.
- `@djangocfg/widget-charts` 0.2.1 `Rating`: a step that cannot move the value (0, negative, NaN) is treated as 1 (with 0 the arrow keys never changed the rating), and the arrow keys step from the value the rating shows, so NaN or a value past `max` comes into range in one press (NaN stayed NaN, 99 went to 98.5). Story `BadValueSafety`, server test `rating-input.test.tsx`, mutation-checked.
- `@djangocfg/widget-data` 0.1.40 `JsonTree`: data that is not plain JSON (an object that contains itself, a BigInt) renders with a `[Circular]` marker instead of throwing from `JSON.stringify` and recursing without end; new data opens at `defaultExpandedDepth` again (the collapse state was computed once, so a second answer opened fully expanded), compared by content so an equal inline literal keeps what the visitor opened. Stories `UnsafeDataSafety`, `DataChangeSafety`, mutation-checked.
- `@djangocfg/nextjs`: `./package.json` is exported, so tools can read the installed version; the transpile-list test now covers every published package that ships TypeScript source, not only the widgets.
- `@djangocfg/widget-video` 0.1.2 `VideoStories`: paging through clips keeps focus in the viewer (each clip change sent focus back to the opener, scrolling the page to it, then pulled it into the dialog again); the opener gets focus once, on close. Story `FocusSafety`, mutation-checked.
- `@djangocfg/widget-visual` 0.2.5: `GalleryCompact` follows the carousel position on init and re-init, so after a list change the counter and dots no longer keep a stale position ("4 / 5" for a new list, "4 / 2" for a shorter one). `LottiePlayer` checks animation data passed as an object like a fetched file: an object that is not a Lottie document shows the error state and calls `onError` instead of throwing uncaught errors from lottie-web. Stories `CompactListChangeSafety`, `BadInputSafety`, mutation-checked.
- `@djangocfg/widget-media` 0.1.57 `ImageViewer`: an embedded viewer pages with the arrow keys only while it has focus (the keys were page-wide, so one arrow turned every viewer on the page, and the one behind an open lightbox); the lightbox keeps page-wide arrows. A broken picture shows its message inside the frame with the gallery controls kept (the whole viewer was replaced, with no way past it and no close in the lightbox). Stories `KeyboardScopeSafety`, `BrokenImageSafety`, mutation-checked.
- `@djangocfg/widget-editor` 0.1.134 `NotionEditor` and `MarkdownEditor`: opening the editor with a value no longer reports it through `onChange` (TipTap's load update marked a form changed on open); an update that leaves the markdown equal to `value` is not reported. `MarkdownEditor` still reports mention ids. Stories `ControlledSafety` for both (one change per edit, latest `onChange`, one instance across parent re-renders, external reset not reported back), mutation-checked. A URL detection test that expected the wrong host since 2026-11-30 is corrected.
- `@djangocfg/widget-code` 0.1.32 `Editor`: a value set through the `value` prop is no longer reported back through `onChange` as the visitor's edit (a form saw a reset as a user change); unmount no longer throws (the editor is disposed before its model). `DiffEditor` unmount no longer throws "TextModel got disposed before DiffEditorWidget model got reset" (same order fix). Stories `ControlledSafety` (one change per keystroke, cursor kept on echo, one Monaco instance across parent re-renders) and `DiffUnmountSafety`, mutation-checked.
- `@djangocfg/widget-data` 0.1.40 `Masonry`: a shorter list shrinks the grid (24 tiles filtered to 3 left it as tall as the 24); a negative or fractional `columnCount`, or a zero column width with no gap, no longer throws `RangeError`. Stories `ShrinkAndReRenderSafety`, `BadInputSafety`, `UnmountSafety` and a server test, mutation-checked.
- `@djangocfg/widget-forms` 0.1.41 `FileUpload`: a controlled parent heard every pick twice through `onValueChange`; now once. `defaultValue` is the starting list only: a cleared list no longer refills when the parent re-renders with an inline array. A file picked in the same task as the uploader unmounts no longer starts uploading afterwards (pending frames are cancelled). `maxFiles` counts valid files only, so a wrong-type file no longer takes the slot of a good one. The first render (server too) shows the starting list. The hidden input has a real `<label>` and the list drops `aria-orientation` (both axe errors). Safety stories `ControlledSafety`, `DefaultValueSafety`, `RejectionSafety`, `UnmountSafety`, `KeyboardSafety` and a server render test, each fix mutation-checked.

## [2.1.755] - 2026-12-17

### Added
- Source gate `scripts/check-effect-defaults.mjs` (in `make check-source`, `pnpm lint` and the publish gates): fails on an effect keyed on a destructuring default that is new every render (`= []`, `= {}`, an arrow function) and that sets state, the render loop behind the 2026-12-16 `MultiSelectPro` freeze. Catches that component's pre-fix source; the current tree is clean.

### Fixed
- `@djangocfg/ui-core` `useNotificationSounds` without `sounds`: one frozen empty map instead of a fresh `{}` default, so the hook no longer re-sends the map to its sound bus on every render. Test added.

## [2.1.754] - 2026-12-17

### Fixed
- `@djangocfg/layouts` sign-in code step: a rejected code says what to do next, translated ("That code didn't work. Check it, or send a new code.") instead of the server's "Authentication failed", right under the code cells instead of below the mailbox button. The cells are marked wrong and named by the message, the code is cleared and the focus goes back to the first cell; typing the next code removes the message. A locked address (too many wrong codes) shows the time left ("Try again in 14:32") and disables the cells, Verify and Resend. `@djangocfg/api` `verifyOTP` returns `errorCode` (`invalid_otp`, `otp_locked`; a plain 401 from an older server counts as `invalid_otp`) and `retryAfter`; the form state has `errorCode`. New `layouts.auth.otp.errors` strings in 17 locales. Stories `OtpRejectedSafety` and `OtpLockedSafety` (mutation-checked); the server side needs django-cfg with the `otp_locked` answer for the lockout text.
- `@djangocfg/ui-core` `Editable` (the settings' inline name, company and position fields): Escape cancels only the edit. A dialog around it (the settings dialog) heard the same Escape first and closed; the field now takes Escape before any dialog or popover, and only a key from the field itself. The field gets the focus in the same moment it appears (a frame later, the first keys typed after the click were lost). It is named by its row label when one is given (`aria-labelledby`), with "Edit value" only as a fallback. A `DialogEditSafety` story covers all three (each mutation-checked).

## [2.1.753] - 2026-12-17

### Fixed
- `@djangocfg/nextjs`: `@djangocfg/widget-video` is in `DEFAULT_TRANSPILE_PACKAGES`. `@djangocfg/widget-visual` 0.2.2 depends on it, and it ships TypeScript source, so an app on `createBaseNextConfig` that took 2.1.751 failed `next build` ("Unknown module type" on its `src/index.ts`) while `tsc` passed. A test now fails when any published widget is missing from the list.
- `@djangocfg/api` sign-in (`useAuthForm`): a code or a password is checked once at a time. The last digit auto-submits while Enter submits the form, so the code was checked twice; the second check of a used code reported "invalid" (`onError`) after the user was already signed in. A late answer to an email request the user abandoned (back, then another email) no longer rolls the screen back over the request that replaced it.
- `@djangocfg/api` `useCfgRouter` returns one object across re-renders. `@djangocfg/layouts` sign-in success screen: its redirect timer runs once; it depended on the router, a new object every render, so each re-render after sign-in restarted the pause and a screen that kept re-rendering never left.
- `@djangocfg/layouts` OAuth notice: an Escape another element already handled (a menu, a dialog, a field's autocomplete) no longer closes it.

### Added
- Sign-in safety tests: `authFormSteps.test.tsx` (every step transition against a scripted server: refused and rate-limited requests, wrong and short codes, back, resend, 2FA, magic link, countdown cleanup), `cfgRouterIdentity.test.tsx`; a `RealFlowSafety` story that walks the real `AuthLayout` by keyboard with parent re-renders; a settings `RerenderSafety` story (check 2: an edited name, the search query and the picked section survive a parent re-render). `MockAuthProvider` takes a scripted `api` (`requestOTP`, `verifyOTP`, `login`). Each fix is mutation-checked.

### Fixed
- `@djangocfg/widget-visual` 0.2.4 gallery lightbox: its page-wide key listener leaves the slide keys (arrows, Home, End) to a field, slider or menu anywhere on the page, to another dialog, to a key already handled and to modified keys; arrows typed in a field outside the open lightbox used to change the photo. Escape and Tab are unchanged. A `LightboxKeyboardSafety` story covers it (mutation-checked).

## [2.1.752] - 2026-12-17

### Added
- `@djangocfg/ui-core` data safety tests (`data/data-safety.test.tsx`; a `Safety` story for `Carousel` and `BadgeOverflow`, a `KeyboardSafety` story for the `@djangocfg/widget-visual` gallery). Each fix is mutation-checked.

### Fixed
- `@djangocfg/ui-core` `BadgeOverflow`: the badges are measured and the overflow counter shows. The root never reached the measuring ref (lost in the port from Dice UI), so the component always showed its first three badges and never "+N". A `null` in `items` gives an empty badge instead of a crash; the measuring copy is hidden from screen readers.
- `@djangocfg/ui-core` `Carousel`: arrow keys pressed in a field, a seek bar, a menu or another widget inside the carousel stay with that element. The carousel caught them first (capture phase), so an arrow both moved the caret and changed slide; it now listens after the focused element, ignores modified keys and keeps a caller's `onKeyDown`. The `reInit` listener is removed with `select`.
- `@djangocfg/widget-visual` 0.2.3 gallery: one arrow press moves one slide. With focus inside the carousel both the carousel and the gallery's page-wide listener moved it; the page-wide listener now skips a handled key, modified keys and arrows typed in a field, player, menu or dialog anywhere on the page.

## [2.1.751] - 2026-12-16

### Added
- `@djangocfg/ui-core` forms safety tests (`forms/forms-safety.test.tsx`; a keyboard `Safety` story each for `Editable`, `SegmentedInput`, `TimePicker`, `PhoneInput` and the new `SettingRow` stories). Each fix is mutation-checked.
- `@djangocfg/widget-visual` 0.2.2: a `./styles` entry (`@import "@djangocfg/widget-visual/styles";`) that scans the package for Tailwind and brings the video player's styles. The gallery lightbox plays video with `@djangocfg/widget-video`; an app that never imported that player's stylesheet got bare HTML (no play button or seek bar, the poster below the video). The one import replaces an `@source` for the gallery and the player import.

### Fixed
- `@djangocfg/ui-core` `SettingRow`: an inline editable value can be edited. It passed a controlled value to `Editable` with no change handler, so the field was frozen and nothing typed was saved (the account settings' name, company and position rows). The row's label now names its switch and its edit fields. A clickable row (`onClick`) with a switch, an action or an editable value no longer puts a button inside a button: only the label part is the button, and the switch no longer fires the row.
- `@djangocfg/ui-core` `SegmentedInput`: Backspace in the empty cell after the last character removes that character (it only moved the focus). `aria-label` / `aria-labelledby` name the group, each cell says which character it is ("2 / 6"), and an `id` goes to the first cell instead of being repeated on every cell.
- `@djangocfg/ui-core` `PhoneInput`: takes `id`, `aria-label` and `aria-labelledby` (`FieldLabelProps`), so a `<label htmlFor>` names it.

## [2.1.750] - 2026-12-16

### Fixed
- `@djangocfg/ui-core` `KeyValue`: the remove button names its row ("Remove env", or "Remove" while the key is empty) instead of being an unnamed icon; the list no longer carries `aria-orientation`, which `role="list"` does not allow (axe).

### Added
- Storybook workbench: a story that loads an image from another site fails; the stories use local placeholders (`public/workbench/img/`) instead of pravatar, Unsplash, picsum and GitHub avatars, so a third-party outage no longer turns the Storybook gate red. Opt-out per story: `externalImagesAllowed`.
- `@djangocfg/ui-core` light safety tests for `Stepper`, `TagsInput` and `KeyValue`: server render, bad input and no nested buttons (`complex-safety.test.tsx`); one keyboard `Safety` story each.

## [2.1.749] - 2026-12-16

### Added
- Storybook workbench: a render-loop guard on every story. More than 300 commits a second for three seconds running unmounts the story and fails its test by name, instead of freezing the browser (the 2026-12-16 `MultiSelectPro` fault was reported only as "Failed to run"). Per story `parameters.renderLoop` (`{ limit }` or `false`); the console gate takes a per-story `parameters.consoleAllowed`.
- `@djangocfg/ui-core` select safety tests: server render, bad input and no nested buttons for all eight pickers (`select-safety.test.tsx`); keyboard picking, chip removal and a parent re-rendering with new literals in the browser (`Select/Safety` stories). Each was checked against the fault it guards.

### Fixed
- `@djangocfg/ui-core` pickers: type, then Enter, picks the match. With their own filtering (`shouldFilter={false}`) the highlight stayed on a row the search had removed, so Enter picked nothing (every multi-select, and async lists whose rows arrive after the typing). `useHighlight` takes the visible rows (`visibleValues`) and moves the highlight onto the first one.
- `@djangocfg/ui-core` `MultiSelectPro` / `MultiSelectProAsync`: no "Select all" row while searching (Enter after typing took it instead of the match). "Select all" adds to the selection instead of replacing it: with a server-fed page it used to drop every earlier choice.
- `@djangocfg/ui-core` pickers are nameable and named: `id`, `aria-label` and `aria-labelledby` (new `FieldLabelProps`) reach the field, so a `<label htmlFor>` works; their popover dialogs carry a name. Chip remove buttons say what they remove ("Remove Apple", new i18n key `ui.actions.removeItem` in all locales) instead of a bare "Remove".

## [2.1.748] - 2026-12-16

### Fixed
- `@djangocfg/ui-core` `CountrySelect`, `LanguageSelect`, `MultiSelect`, `MultiSelectPro` and `MultiSelectProAsync`: the closed field is now a focusable `div role="combobox"` (new internal `ComboboxField`) instead of a `<button>`, so the chips' remove buttons are no longer a button inside a button (invalid HTML, a screen-reader trap and a React error). It looks the same; Enter and Space toggle the list, ArrowDown opens it, disabled is `aria-disabled`. The imperative `focus()` handle still works. **Consumers:** a `ref` to the trigger of `MultiSelectPro`/`MultiSelectProAsync` now points to a `div`, not a `button`. Code that reads button-only properties from it (`.form`, `.type`, `.disabled`) must change; `focus()` and `click()` work as before.
- `@djangocfg/ui-core` `MultiSelectPro` no longer freezes the page when `defaultValue` is omitted or passed as an inline array: the reset follows the contents, not the array identity (as `MultiSelectProAsync` already did).
- `@djangocfg/ui-core` `RelativeTimeCard` renders an unparseable `date` as "Invalid date" in every format instead of throwing a `RangeError`.


## [2.1.747] - 2026-12-16

### Added
- `@djangocfg/layouts/testing` `accountApiMock()` / `getAccountApiMock()`: a fixed account's settings network (2FA status and setup, sign-in providers, connections, API key) at the `fetch` level, so Settings and 2FA stories no longer depend on a live backend.

### Fixed
- `@djangocfg/ui-core` sidebar actions follow `SidebarProvider` `mobileBreakpoint`: `SidebarMenuAction showOnHover` is hover-only only on the desktop panel and always visible in the drawer (a tablet below `lg` has no hover), and the drawer's larger touch target for `SidebarMenuAction` / `SidebarGroupAction` reaches the same breakpoint. The default `md` is unchanged.


## [2.1.746] - 2026-12-16

### Added
- `@djangocfg/ui-core` `SidebarProvider` `mobileBreakpoint` (`'md' | 'lg' | 'xl'`, default `'md'`): below it the sidebar is a drawer. `lg` keeps tablets on the phone navigation and starts the side panel at 1024px. The provider, `useSidebar().isMobile`, `SidebarTrigger` and the desktop panel's CSS all follow it; the default is unchanged (the same query as `useIsMobile()`). Also `sidebarMobileQuery()` and type `SidebarMobileBreakpoint`. Story `Sidebar / Tablet Drawer` runs at a new 768×1024 `ipadMini` Storybook viewport.

## [2.1.745] - 2026-12-16

### Added
- `@djangocfg/ui-core` theme tokens `--chart-1-foreground` … `--chart-5-foreground` (Tailwind `fill-chart-N-foreground`, `text-chart-N-foreground`): the text colour for a label drawn on that chart colour. Set in the light and dark themes and in every preset that changes the chart colours, white or ink by APCA contrast; a test checks the pair and its contrast.

### Changed
- `@djangocfg/widget-visual` gallery lightbox is always dark (the theme's dark tokens, scoped to it), whatever the page theme.

### Fixed
- `@djangocfg/widget-visual` 0.2.1 gallery lightbox: a click on the zoomed photo returns to fit (every press was taken for a drag, so the click was dropped), a double-click toggles once, a trackpad pinch zooms around the pointer and back out to fit (it was not handled, and could zoom the page), a two-finger scroll pans while zoomed, a finger pinch below fit springs back, and swipe down closes on touch. Pan stays inside the photo, and the photo sits straight on the scrim (no grey panel around its letterbox).
- `@djangocfg/ui-core/chart` axis ticks take the theme's `muted-foreground` again. Recharts 3.11 writes a tick's colour as an inline style (`#666`), and no longer nests the tick text where the container's selector looked, so ticks were the same grey in both themes; the rules now target the `*-tick-value` text with `!important`, for radar ticks too. The README notes that a label's colour goes in `fill`, not a class.
- `@djangocfg/ui-core/chart` axis and radar labels may draw past the edge of the chart surface instead of being cut off (`overflow-visible` on the Recharts SVG), so long angle labels and end-of-bar values stay whole on a narrow chart.

## [2.1.744] - 2026-12-16

### Fixed
- `@djangocfg/ui-core/chart` `ChartTooltipContent` shows a zero value (it showed only the series name), and a series without payload no longer throws.
- `@djangocfg/ui-core/chart` series colours are set as style properties on the chart instead of CSS text built from the config. The `theme: { light, dark }` rule is still a `<style>`, but its keys and colours are checked: a key outside `[A-Za-z0-9_-]`, or a colour containing `; { } < > \`, is skipped with a development warning. A series called `constructor` no longer reads `Object.prototype`.
- `@djangocfg/ui-core/chart` keyboard focus on a chart shows the ring (it was hidden). The chart shrinks inside a flex or grid column (`min-w-0`, `minWidth={0}`).

### Added
- `@djangocfg/widget-charts` 0.2.0 carries the two entries below; it needs `@djangocfg/ui-core` from this release (`ChartValues`, tooltip `valueFormatter`).
- `@djangocfg/widget-charts/series` (new subpath): ready charts on the `ui-core/chart` foundation. `AreaChart`, `BarChart` (stacked, horizontal), `LineChart`, `PieChart`, `DonutChart` (text in the centre), `RadarChart`, `RadialChart`, `MiniChart` (line, area or bar without axes) and `Trend` (value, change and mini chart; the change is in text, not colour only). Each takes `label` (accessible name and table caption), `data`, the series as keys or `{ key, label, color }`, `height`, `valueFormat`/`xFormat`, `loading`, `empty`, and `values` (a hidden or disclosed value table, or `false` for a decorative chart). Colours default to `--chart-1..5`. Axis ticks thin out on a narrow chart. The subpath is outside the root barrel, because only it pulls Recharts (`3.11.3`, a dependency of the widget).
- `@djangocfg/widget-charts` one colour vocabulary: `Sparkline`, `SmoothLine`, `MiniChart` and the series charts (`color` of a series, slice colours) take the series colours `chart-1` … `chart-5` besides the status colours, and the series charts take the status names too (`success` becomes `var(--success)`). Exported as `ChartColorToken`, `CHART_COLOR_TOKENS` and `chartColor()`. Existing props and defaults are unchanged; `Sparkline` keeps its SVG and `SmoothLine` its canvas stream.
- `@djangocfg/ui-core/chart` `ChartTooltipContent` `valueFormatter`: formats only the value and keeps the row's indicator and label. `formatter` still replaces the whole row. `ChartLegendContent` falls back to the item name when the config has no label.
- `@djangocfg/ui-core/chart` `ChartValues`: the chart's data as a table, the accessible alternative. Screen readers only by default, or `mode="details"` behind a disclosure.
- `@djangocfg/ui-core/chart` `ChartContainer` `initialDimension` (default 320×200, as upstream shadcn): the size before measuring, so the first paint and the server render are not empty. `data-slot="chart"`.

### Changed
- `@djangocfg/ui-core` Recharts pinned exactly to `3.11.3` (was `^3.10.1`). The chart tooltip uses popover tokens. `ChartContainer`, `ChartTooltipContent` and `ChartLegendContent` take `ref` as a prop (React 19) instead of `forwardRef`. The API and exports are otherwise unchanged. Stories use the `--chart-1..5` tokens.

## [2.1.743] - 2026-12-15

### Changed
- `@djangocfg/widget-video` 0.1.1: the first version published by CI (no code change), which validates its trusted publishing.

## [2.1.742] - 2026-12-15

### Added
- `@djangocfg/widget-video` 0.1.0 is on npm, published by the owner; later versions come from CI. Contents: see 2.1.739.
- `@djangocfg/widget-visual` 0.2.0: the gallery plays video items in `@djangocfg/widget-video` (2.1.739), loads pictures lazily once and takes the app's own image element through `GalleryImageRenderer` (2.1.741). New dependency `@djangocfg/widget-video`.

## [2.1.741] - 2026-12-15

### Removed (breaking)
- `@djangocfg/ui-core` macOS window, deprecated in 2.1.740. The only product that used them owns its copies and confirmed in writing that it no longer imports them. Columns in the framework: `PanelLayoutProvider`. The macOS controls stay (`SourceList`, `WindowToolbar`, `Capsule`/`CapsuleButton`/`RoundButton`, `ToolbarSearch`, `MacForm`, `MacTable`, `PopupSelect`, `SegmentedControl`, `NoSelection`).
  - Exports: `SplitView`, `Pane`, `PaneScroll`, `MessageList`, `MessageRow`, `ComposeFields`, `ComposeField`, `FormatBar`, `ComposeBody`; types `SplitViewProps`, `PaneProps`, `MessageRowProps`, `ComposeFieldsProps`.
  - CSS classes: `.mac-split`, `.mac-pane`, `.mac-pane-scroll`, `.mac-messages`, `.mac-message` and its parts (`-dot-cell`, `-dot`, `-title`, `-meta`, `-subject`, `-preview`, `-accessory`, `-footer`), `.mac-compose`, `.mac-compose-field`, `.mac-compose-label`, `.mac-compose-value`, `.mac-compose-body`, `.mac-format-bar`; the `data-narrow` rule and the `--mac-split-height` variable.

### Fixed
- `@djangocfg/ui-core` `ImageWithFallback` loads its image once, through the rendered `<img>`: `loading="lazy"`, `srcSet` and `sizes` now take effect (a detached preloader fetched the full `src` first, eagerly, and `onLoad` fired twice); the server sends the `<img>` itself instead of a placeholder. While loading it shows a muted pulse and the `placeholder`/`blurDataURL` as its background.
- `@djangocfg/widget-visual` (ships with its next version, after widget-video's first publish): gallery pictures (carousel, compact, lightbox) are lazy `<img>` elements loaded once, not an eager preload of every original painted as a CSS background.

### Added
- `@djangocfg/ui-core` `SourceItem` `onSelect` receives the click event, so a link item (`href`) can send a plain click to the app's router and leave a modifier click to the browser. Story `Sidebar Links`.
- `@djangocfg/nextjs` `createBaseNextConfig`: in a static export, `images.unoptimized: false` is ignored with a warning (no optimizer server) unless `images.loaderFile` is set. README "Images": how a server app opts in to Next's optimizer with the native `images` key (default stays off).
- `@djangocfg/widget-visual` (ships with its next version) `GalleryImageRenderer`: the app's own image element (e.g. `next/image`) for gallery pictures, without a Next.js dependency in the widget.

## [2.1.740] - 2026-12-15

### Fixed
- `@djangocfg/ui-core` macOS window on a phone: a pane's toolbar whose search wraps to a second line grows (`height: auto; min-height: --mac-toolbar-height`) instead of keeping 52px and covering the list's first rows. Story `Phone Toolbar Search`.

### Deprecated
- `@djangocfg/ui-core` macOS window: the columns (`SplitView`, `Pane`, `PaneScroll`) and the Mail parts (`MessageList`, `MessageRow`, `ComposeFields`, `ComposeField`, `FormatBar`, `ComposeBody`) move to the product that uses them; they stay exported until it no longer imports them, then are removed. Columns in the framework: `PanelLayoutProvider`. The macOS controls stay: `SourceList`, `WindowToolbar`, `Capsule`/`RoundButton`, `ToolbarSearch`, `MacForm`, `MacTable`, `PopupSelect`, `SegmentedControl`, `NoSelection`.

## [2.1.739] - 2026-12-15

### Added
- `@djangocfg/widget-video` (new, in the repository; its first npm version is still to be published): a universal video player (`VideoPlayer`: Video.js v10 skin, HLS or file, quality, subtitles, picture-in-picture, iPhone fullscreen, self-healing playback, vertical clips in their own shape) and `VideoStories` (vertical clips and photos as stories). Styles: `@djangocfg/widget-video/styles`.
- `@djangocfg/widget-visual` gallery plays video items in that player (in the repository; ships with widget-video's first version) (lightbox, lazy); cards, grid and thumbnails show a play mark and the length; items take `duration`, `subtitles`, `title`, `caption`.

### Fixed
- `@djangocfg/ui-core` `SourceList` footer had no padding (the list reset `.mac-source ul` out-ranked `.mac-source-footer`, which is itself a `<ul>`): its items now sit at the same inset as the list's. New `footerDivider` (default `true`).
- `@djangocfg/widget-video` `VideoPlayer`: a source ready at once (a blob, a cached file) no longer stays on "Loading".
- `@djangocfg/ui-core` macOS window kit CSS is in plain `@layer components` again: it was imported through `utilities.css` and landed in `utilities.components`, which beat every app's `@layer components` override. New export `styles/mac-window` for pages that import only `styles/utilities`.
- macos preset, dark: the current segment of `SegmentedControl` is a clearly lighter capsule (3.2:1 against the track).

### Added
- `MessageRow` `accessory` (after the date) and `footer` (under the preview) slots; both take the selection colours.
- `MacForm as="dl"`, `MacFormSection as="dl"` and `ComposeFields as="dl"`: read-only records and envelopes as description lists (`<dt>`/`<dd>` pairs, same look), so a screen reader pairs each label with its value.

## [2.1.738] - 2026-12-15

### Added
- `@djangocfg/ui-core` macOS window kit, second part: `MacTable` (Finder list: sortable headers with a chevron, stripes, tabular numbers, solid selection, keyboard ↑ ↓ / Enter, sticky header, empty row), `PopupSelect` (NSPopUpButton), `SegmentedControl` (NSSegmentedControl, read-only without a handler). Every pane head is `--mac-toolbar-height` (52px) with a hairline, content 6px below; the kit's focus is a soft accent halo for the keyboard only.

## [2.1.737] - 2026-12-15

### Added
- `@djangocfg/ui-core` macOS window kit (macOS Mail / Finder, not iOS): `SplitView`/`Pane`/`PaneScroll` (columns that scroll on their own, one column under 760px), `SourceList`/`SourceSection`/`SourceItem` (collapsible grey headings, blue symbols, grey counts, one neutral selection), `WindowToolbar`/`ToolbarTitle`/`Capsule`/`CapsuleButton`/`RoundButton`/`ToolbarSearch`, `MessageList`/`MessageRow` (unread dot, two-line preview, solid selection), `MacForm`/`MacFormSection`/`MacFormRow` (Contacts-style labels), `ComposeFields`/`ComposeField`/`FormatBar`/`ComposeBody`, `NoSelection`. Story "macOS window". New tokens `--selection` / `--selection-foreground` (`bg-selection`).

### Changed
- `macos` preset: `--sidebar-accent` is neutral grey (macOS source-list selection) instead of a blue tint; `--selection` 5.34:1 light / 5.88:1 dark with white; under 640px the type scale grows to 15px body and kit rows to 44px. `check-preset-contrast` checks the selection and muted text on the sidebar, and a preset's repeated `:root` block (a `@media` one) now adds to its tokens instead of replacing them.

### Documentation
- `@djangocfg/nextjs` i18n: run an app with the locale proxy (`localePrefix` `as-needed`, the default, or `never`) on `localhost`, not `127.0.0.1`; Next.js 16 turns a `127.x` host into `localhost`, so the locale rewrite looks external and loops 307/308 (docs recipe "Internationalization", package README).

## [2.1.736] - 2026-12-15

### Added
- `@djangocfg/widget-chat` 0.1.85: `AssistantFrame` `placement` (`column` / `window` / `sheet`) lets a `PanelLayoutProvider` decide where the assistant lives; `placementForPanelMode(usePanel('chat').mode)` maps the arbiter's modes. Without it the window width (`dockFrom`) decides as before.

## [2.1.735] - 2026-12-15

### Fixed
- `@djangocfg/widget-catalog-map` 0.5.1: a `route` line MapKit cannot draw no longer takes the whole map into its failure state; the map and pins stay, without the line, and the console says why (`catalog-map: route line could not be drawn`).

## [2.1.734] - 2026-12-15

### Added
- `@djangocfg/widget-catalog-map` 0.5.0: itineraries. `cluster={false}` keeps every pin on its own; `route={markerIds}` draws a line through pins in order, with straight legs (`routeCurve` bows them into arcs); `pinAnchor="center"` with `--catalog-map-pin-size` / `--catalog-map-pin-border-width` for round pins the route runs through; `renderCard(id)` draws the host's card beside the selected pin (Escape or a tap outside closes it, `onCardClose`). All optional; without them the map behaves as 0.4.0.

## [2.1.733] - 2026-12-15

### Added
- `@djangocfg/ui-core` `PanelLayoutProvider`, `usePanel`, `usePanelLayout`: a layout arbiter for several panels sharing one width (a menu, a page side panel, an assistant). Panels declare a per-page default, size, priority, what giving way looks like (`rail`, `hidden`, `floating`, `sheet`) and which panels they yield to; the user's open/close/pin wins and is kept in a session cookie (server-readable with `readPanelCookie`). A wanted panel that does not fit is shown collapsed and comes back when the width returns. The rules are a pure, unit-tested `resolvePanels`. `SidebarProvider` takes `panel="menu"` to let the arbiter own its desktop state; without it nothing changes.

### Changed
- `@djangocfg/ui-core` `FilterBar`: in a narrow row (32rem) only a pill WITH an icon drops its label to the icon; a pill without one keeps its words instead of shrinking to a bare chevron. New `collapse` prop (default `true`): `<FilterBar collapse={false}>` (`data-collapse="off"`) keeps every label and lets the row wrap. `FilterButton` marks an icon with `data-icon`.

## [2.1.732] - 2026-12-15

### Changed
- `@djangocfg/ui-core` macOS preset, light: `--primary` and `--sidebar-primary` go from `hsl(211 100% 44%)` to `hsl(211 100% 42%)`, so the blue passes AA as small text on the grouped sidebar grey too (4.61:1, was 4.29:1: a link or a "Back" button on a grey settings page failed axe). White on it improves to 5.34:1. `check:contrast` now checks primary as text on the page, a card and the sidebar background.
- `@djangocfg/ui-core`: `FilterButton`'s corner radius is the token `--filter-control-radius` (default 9999px, the pill as before). A product that bans pills sets it once in its theme, e.g. `:root, .dark { --filter-control-radius: var(--radius); }`, instead of a class per call.
- `@djangocfg/widget-catalog-map` 0.4.0 (minor: default behaviour changes): a hovered item inside a group now lights the whole group
  (`data-active` on `.catalog-map-cluster`, `--catalog-map-cluster-active-*`, falling back to the highlighted pin's look)
  instead of being pulled out of it, so the map no longer regroups while the pointer runs down a list. New
  `onHoverGroup(ids)` reports the items of a hovered group. The selected item still shows on its own.
  Upgrade note: `data-active` now also lands on `.catalog-map-cluster`; a host rule on `[data-active]` without the
  pin class starts styling groups too, so scope it to `.catalog-map-pin[data-active]` where only pins are meant.
  Hover now lights the group; to get the old behaviour (the hovered item leaves its group and shows on its own),
  pass the hovered id as `activeId` and set `focusOnSelection={false}`, so the map does not move to it.
- The two-finger touch handlers moved to `two-finger.ts`, with tests: two fingers are kept from the page, one finger
  scrolls it and shows the hint, removal restores the map's touch-action.

## [2.1.731] - 2026-12-15

### Added

- `@djangocfg/widget-catalog-map` 0.3.2: `wheelZoom` zooms the map with the wheel over it, also on a page that scrolls
  (MapKit leaves the wheel to the page there). `twoFingerPan`, for touch screens: one finger scrolls the page over the
  map, two fingers move and zoom it, with a short `twoFingerHint`. Both off by default.

## [2.1.730] - 2026-12-15

### Fixed
- `@djangocfg/widget-catalog-map` 0.3.1: with `groupAreas`, a group keeps its ring after a camera animation, and a group MapKit no longer shows leaves no ring behind.
- `@djangocfg/widget-catalog-map` 0.3.1: a map created hidden (no size, e.g. `display: none` on a phone) opens at the host's camera when it is shown, not over the open sea, and its markers are built again at their real size (MapKit had measured them at none, cutting their text).
- `@djangocfg/widget-catalog-map` 0.3.1: `useCatalogMapAreaSearch` no longer offers "search this area" for the view the map opened on, or when the map is only resized (a collapsing column, a side panel); only after the visitor moves the map. Pass the map's `onSettle` arguments through unchanged.

### Changed
- `@djangocfg/widget-catalog-map` 0.3.1: with `groupAreas`, a group's label sits on the top of its ring, so the middle, where the base map names the place, stays clear. When the host resizes the map (a collapsible column), it keeps its centre and zoom level; a map collapsed to no width opens again where it was.

## [2.1.729] - 2026-12-15

### Changed
- `@djangocfg/api`: the request-failure report for a 2xx response that was not valid JSON now says what came back: the content type, the declared `Content-Length` and the bytes actually received (to tell an HTML page from a truncated body), and, only for a response that does not claim JSON on a request without `Authorization`, the first 64 characters of the body. The same values ride on the `network-error` event as `content_type`, `content_length`, `received_bytes` and `body_start`.
- `@djangocfg/devtools`: Google One Tap's `[GSI_LOGGER]: FedCM get() rejects with AbortError` (its own cancel() aborting a pending sign-in prompt) is no longer reported as a console error. Other `[GSI_LOGGER]` lines, such as a wrong client ID, `NotAllowedError` or `NetworkError`, are still reported.

## [2.1.728] - 2026-12-15

### Added
- `@djangocfg/widget-catalog-map` 0.3.0: a `groupAreas` prop draws a dashed ring around each group of nearby pins, marking the area its items lie in. The ring follows the groups as the camera moves and takes its colour, fill and width from `--catalog-map-area-stroke`, `--catalog-map-area-fill` and `--catalog-map-area-width`. Off by default.

## [2.1.727] - 2026-12-14

### Added
- `@djangocfg/widget-catalog-map` 0.2.0: themable markers. Pins and group markers carry the classes `catalog-map-pin` (with `data-active` when highlighted) and `catalog-map-cluster`, and take their colours from `--catalog-map-pin-*` and `--catalog-map-cluster-*` CSS variables. The defaults keep the current look. A new `clusterLabel(count)` prop words a group's label, e.g. "4 homes"; without it the label is the bare number.

### Changed
- `@djangocfg/widget-catalog-map`: a group of nearby pins is drawn as a pill like the pins, no longer as MapKit's default red marker.

## [2.1.726] - 2026-12-14

## [2.1.725] - 2026-12-14

### Fixed
- `@djangocfg/widget-catalog-map`: a page with a `token` map and a `tokenUrl` map keeps the hand-issued token; the `tokenUrl` map no longer re-initialises MapKit over it. MapKit is initialised from a token URL once per page, even when maps name different URLs.

## [2.1.724] - 2026-12-14

### Added
- `@djangocfg/widget-catalog-map` 0.1.0 (independent widget): Apple Maps (MapKit JS) for catalogue search, with density grouping, visible-area search, a drawn boundary, a listing card and unit list, and `LocationMap` for one place. Pass a hand-issued `token`, or `tokenUrl` to django-cfg's `/cfg/maps/apple/token/`; MapKit fetches a fresh short-lived token whenever it needs one. `createNextConfig` transpiles it. `@djangocfg/widget-map` is unchanged and stays for its current users.

## [2.1.723] - 2026-12-14

### Added
- Settings > Account > Sign-in methods: connect or disconnect Google and GitHub for the signed-in account. When the account has an authenticator, its code is asked first. This is how a staff account starts using Google and One Tap.

### Changed
- When One Tap cannot finish, BaseApp opens the sign-in page and returns afterwards; the notice is gone. The sign-in form's `link_not_allowed` message says to sign in by email code and connect the provider in Settings.

## [2.1.722] - 2026-12-14

### Changed
- BaseApp shows progress while Google One Tap completes. When linking requires another sign-in method, visitors can open the configured sign-in page or continue browsing.

## [2.1.721] - 2026-12-12

### Changed
- Sites with a separate API domain can use Google One Tap through their HTTPS page origin. Forward the two One Tap endpoints to Django. Existing same-origin API prefixes and the destinations for profile and token refresh are preserved.

## [2.1.720] - 2026-12-12

### Added
- Public user menus open the mounted Account settings dialog on desktop and mobile.
  Set `settings={false}` on the menu to use a custom launcher.

## [2.1.719] - 2026-12-12

### Changed
- Account menus and the Settings dialog show the profile name first, with
  the formatted handle as a fallback.

## [2.1.718] - 2026-12-12

### Added
- BaseApp can offer Google One Tap on selected public pages through the
  `googleOneTap` option. The shared API exchanges the credential with
  Django-CFG and BaseApp handles the site's second-factor challenge when required.
  Dismissing the prompt leaves the visitor on the current page as a guest.

## [2.1.717] - 2026-12-11

### Fixed
- BaseApp reconnects persistent realtime sockets when a signed-in session
  is replaced, including a fresh login by the same user. Ordinary token
  refresh keeps the connection.
- Active topic-tagged queries refetch once after a successful initial read
  if events arrived while it was pending. Inactive queries become stale.

## [2.1.716] - 2026-12-11

### Fixed
- Successful OTP, password, OAuth and two-factor sign-ins start a fresh
  session even for the same account. The API compares JWT admission
  identifiers on external cookie changes and withholds conflicting pairs.
  A superseded refresh cannot overwrite a newer rotation. Legacy tokens
  still work, but require a fresh profile after reload.
- Select `queryScope="session"` on an authenticated BaseApp to isolate
  protected query data and prevent pending mutations from starting or
  retrying under a replacement session. Keep app scope for sign-in flows.
  Hosts still own permission checks, tenant keys and post-write effects.

### Documentation
- Use existing native Next configuration for the qualified self-hosted
  memory-only payload profile. No additional cache adapter or new
  configuration default. Shared business-data cache ownership belongs
  to the Django service; render and browser caches remain distinct.

## [2.1.715] - 2026-12-10

### Fixed
- **Analytics is type-safe without explicitly installing an unused GA4 peer.**
  @djangocfg/analytics now installs the small react-ga4 runtime as a normal
  dependency instead of an optional peer: the public source TypeScript barrel
  resolves in ordinary Next.js/Bundler consumers without manual react-ga4.
  The legacy GA4 transport still imports it lazily only for a configured tracking
  ID, and privacy-mode tag and event delivery remains consent-gated.


## [2.1.714] - 2026-12-10



### Added
- **Source-only optional crash fallback recovery anchor in @djangocfg/layouts.** `BaseApp.errorBoundary.recoveryHref` (and standalone `ErrorBoundary`) renders a quiet native same-origin root-relative link after the unchanged primary hard Refresh button. The app supplies the reviewed path and optional `recoveryLabel`, which defaults to existing localized Go Home text. Missing, remote or normalized/encoded paths render no link; no new router, default support email or 404 classification. Validated with isolated jsdom and generic Storybook stories; the consumer retains its own Next `not-found.tsx`/`ErrorLayout code={404}` for actual HTTP 404. This is **not** in published core 2.1.713 and awaits full canonical package/consumer gates.

### Fixed
- **Source-only Integration candidate:** Next.js i18n createRouting and createProxyFromConfig now expose next-intl's native localeCookie, alternateLinks and localeDetection typing, preserve explicit false (including with URL prefixes), and retain the original one-year locale cookie by default for existing signed-in apps. URL-prefixed public SEO sites may disable locale cookies/detection and handle setRequestLocale/static params in their own layouts. Runtime 14/14 and strict focused TypeScript checks pass. General nextjs npm publication remains HELD until its full existing package gate and isolated consumer RC are qualified; not available in 2.1.713.


### Added
- **Source-only Integration candidate: `@djangocfg/nextjs/ssr`** exports a private server-only HMAC signer for exact GET/HEAD paths and deployment-owned public HTTPS Sites. It is paired with Django-CFG's opt-in SSR bridge, not a browser-facing proxy, and never authenticates or grants a user. Isolated wire tests/types and bundle gate pass; full nextjs workspace gates and a real multi-site RC are required before npm publication. Not available in released 2.1.713.


## [2.1.713] - 2026-12-09

### Fixed
- **@djangocfg/nextjs automatically transpiles source-only `@djangocfg/realtime`.** The published package exposes `src/index.ts` and `src/react/index.ts`; both are now covered by `createBaseNextConfig()`'s defaults. Custom `transpilePackages` entries remain additive, so Next 16 consumers no longer need a local Realtime workaround.

## [2.1.712] - 2026-12-09

### Added
- **ui-core: `hasAuthDialog()` and `openAuthOr(fallback, options)`.** `dialogStore.openAuth` draws nothing when no `AuthDialog` is mounted and its promise never settles; the layouts `AuthDialog` now registers itself (`registerAuthDialog`), so callers can open it when it is there and fall back (a push to the sign-in page) when it is not.

### Fixed
- **Dictation keeps recording after the language is switched mid-session.** The restart could run before React committed the stop and be ignored, leaving the session dead with the first words in the field.
- **OAuth: the Google button follows Google's sign-in branding** (white with #747775 stroke in light, #131314 with #8E918F in dark, 12px padding, 20px mark); other providers keep the theme outline button.

## [2.1.711] - 2026-12-09

### Fixed
- **@djangocfg/layouts account avatar button passes axe `label-content-name-mismatch` with two-letter initials**: the decorative avatar drew its initials ("DB") as a text node; axe 4.12+ counts it as visible text even under `aria-hidden`, and "DB" is not in the label "Demo buyer, User menu". A decorative `UserAvatar` now draws the initials with CSS (`content: attr(data-initials)`), so the button has no visible text of its own. One letter passed before only because axe ignores single characters.

## [2.1.710] - 2026-12-09

## [2.1.709] - 2026-12-08

### Added
- **@djangocfg/api `APIError.code`**: the body's machine-readable refusal code (`code`, else DRF's `detail.code`, else `error.code`), or `null`. Branch on it, not on `errorMessage`; a wrapper that rethrows keeps the original `APIError` so the code survives (Practices, from cmdop-ui).

## [2.1.708] - 2026-12-08

## [2.1.707] - 2026-12-08

### Fixed
- **@djangocfg/layouts account triggers pass axe `label-content-name-mismatch`**: the avatar trigger was labelled only "User menu" while showing the user's face or initials (the image alt is the name). Now the avatar is hidden from assistive tech and the button is named "{name}, User menu". The name-visible footer row takes its name from the visible text, and its plan suffix meets contrast (was 3.72:1). New optional `UserAvatar.decorative`. Stories `Packages/Layouts/UserMenu` TriggerAvatarOnly, TriggerAvatarImage and TriggerNameVisible run axe with that rule enabled.

## [2.1.706] - 2026-12-08

## [2.1.705] - 2026-12-08

### Changed
- **@djangocfg/layouts `AiAgentNotice` is a footnote, not body text**: 11px muted, one line where it fits, the link underlined softly. New optional `placement`: `page-end` gives `mt-auto` for the last child of a page flex column, so on a short page it rests at the bottom instead of mid-page; `under-form` is the small centred line under a form, which `AuthLayout` now uses (was a 12px paragraph with `mt-6`). The text, the policy link and `data-ai-agent-notice` are unchanged. A host shell that renders the notice in its own `<main>` should make that column `flex flex-col` and pass `placement="page-end"`. Stories: `Packages/Layouts/AiAgentNotice` ShortPage and AuthPage, with play tests.

## [2.1.704] - 2026-12-08

### Changed
- **@djangocfg/layouts account menu redesign** (`UserMenu`, `AccountMenu`): the identity header and Sign out are pinned and only the rows between them scroll, so Sign out is always on screen. Before, the whole panel was capped at 24rem and scrolled, which cut Sign out off a CarAPIS-sized menu even on a 1000px-tall desktop. The public header is a card: avatar image or initials on a tinted tile, name and email truncated on one line each (full text in the tooltip), optional plan or role line; the avatar triggers show the same two initials. Groups are labelled sections with even row heights; Language shows the current language inline; an RTL menu language mirrors the panel. New optional props, nothing removed: `UserMenuConfig.plan` / `avatarUrl` (and on `UserMenu`, `AccountMenu`, `AccountInline`), `AccountMenu.dir`. `MinimalNavbar` now passes `userMenu.i18n` like the other navbars. Stories with play tests: `Packages/Layouts/UserMenu` (short viewport, long identity, initials, RTL).
- **@djangocfg/ui-core `MenuBuilder`**: optional pinned `header` and `footerItems` (only `items` scroll between them), `maxHeight` for that mode, `dir`, and `value` on a submenu row to show its current choice. In RTL, radio and checkbox indicators, shortcuts and the submenu chevron mirror (`rtl:` variants beside the physical insets, so host overrides such as `pl-2` keep merging).

## [2.1.703] - 2026-12-08

## [2.1.702] - 2026-12-08

## [2.1.701] - 2026-12-08

### Added
- **@djangocfg/nextjs `createApiProxyRoute({ stream })`**: an instance for the chat's SSE, with no bound on the whole exchange. `headerTimeoutMs` (default 10 s) bounds the wait for headers. `idleTimeoutMs` (default 45 s) bounds silence between chunks; the server's ping resets it. When the browser leaves, the upstream is aborted. It forwards `last-event-id` and, with `publicOrigin`, sends that origin upstream; the response carries `x-accel-buffering: no`. Before, a streamed answer through the proxy was cut at `timeoutMs` (5 s by default, 60 s at most). See `packages/nextjs/@docs/API_PROXY_STREAM.md`.
  - **Check your pinned headers:** a stream instance answers `cache-control: private, no-store, no-transform`, not `private, no-store`. A build or start-up check that pins the exact value must accept it (GitPromo's did not). Verified on GitPromo Stage 2 through `next start`: headers after 38 ms, first chunk after 39 ms.

## [2.1.700] - 2026-12-08

## [2.1.699] - 2026-12-08

## [2.1.698] - 2026-12-08

## [2.1.697] - 2026-12-08

## [2.1.696] - 2026-12-08

## [2.1.695] - 2026-12-08

### Security
- **@djangocfg/widget-mcp 0.4.49**: the MCP consent in the Settings dialog (`#settings/mcp?request=…`) no longer approves on arrival. It shows the host that will receive access, the name the client gave itself and a warning for `localhost` / `127.0.0.1` / `[::1]` destinations, and sends nothing until the person presses **Allow** or **Cancel**. Before, opening such a link while signed in issued an authorization code to the requesting client without a question (the redirect still went only to an allowlisted client callback). Cancel now returns `access_denied` to the assistant; a failed or unreachable server keeps the buttons; double presses are ignored; redirects go through `safeRedirect`. Take it together with the django-cfg release that requires a boolean `allow`.

## [2.1.694] - 2026-12-07

### Security
- **@djangocfg/widget-diagram 0.1.35**: enforce strict Mermaid rendering with plain-text labels and protect trust-related initialization settings from diagram directives.
- **@djangocfg/widget-diagram 0.1.35**: require Mermaid `^12.4.1`; the workspace lock resolves Mermaid's DOMPurify to 3.5.1 (GHSA-hrxw-jjj6-2g2j, fixed in 3.5.0). Root pnpm overrides do not reach consumers: after updating, refresh your lock and confirm with `pnpm why dompurify` that Mermaid uses >=3.5.0. Monaco (`@djangocfg/widget-code`) still pins and vendors DOMPurify 3.4.x upstream (0.58.0 ships 3.4.17); not fixed here.

### Documentation
- **@djangocfg/nextjs** documents how to preserve route-specific indexing directives on built HTML and JSON responses with the existing configuration factory.

## [2.1.693] - 2026-12-06

### Changed
- **@djangocfg/api** reads the browser cookie once per access and refresh token check during startup and subsequent session checks.

## [2.1.692] - 2026-12-06

### Fixed
- **@djangocfg/nextjs** loads request dictionaries through the compiled `@djangocfg/i18n/server` module so Next.js can render translated routes under React Server Components.

## [2.1.691] - 2026-12-06

### Fixed
- **@djangocfg/ui-core** moves keyboard focus into the mobile Sidebar when it opens. Tab and Shift+Tab stay inside the drawer, and Escape restores focus to the trigger when it is still on the page.

## [2.1.690] - 2026-12-06

### Added
- **@djangocfg/api**: generated operations accept `headerPolicy: 'explicit'` to use operation and caller headers and `expectedStatus` to require a particular successful HTTP status. Status mismatches preserve the actual status and response body in `APIError`.

## [2.1.689] - 2026-12-05

### Added
- **@djangocfg/nextjs**: opt-in typed reviewed browser operation policy in the existing API proxy, independently pinned semantic digest, fixed internal origin, explicit public origin and local HEAD/OPTIONS refusal. The observed canonical request is authoritative; this is not an original-wire-byte guarantee. Existing allow-list remains available.
- **@djangocfg/layouts**: explicit first-party analytics ingest path; existing authentication/credential resolver and direct default retained.

### Fixed
- The proxy checks actual bounded body length, forwards the admitted target exactly, and supports signed public-origin visitor context and scoped telemetry attribution with the compatible Python receiver.

## [2.1.688] - 2026-12-04

### Added
- **@djangocfg/api, layouts, analytics, devtools, widget-chat**: browser apps can select an isolated HTTPS cookie namespace before their first session read. Isolated sign-in, refresh, and sign-out preserve the parent session. Explicit SSO retains shared sessions.

## [2.1.687] - 2026-12-04

### Fixed
- The two-factor enrollment dialog starts one request per opening. A rejected attempt stays visible and can be retried explicitly.

## [2.1.686] - 2026-12-04

### Added
- `@djangocfg/nextjs/api-proxy` adds a method-and-path allow-list route, visitor signing and a browser asset origin check.

## [widget-chat 0.1.71] - 2026-12-04

### Fixed

- **@djangocfg/widget-chat**: closing a phone sheet now leaves an in-flight page navigation alone. Browser Back still dismisses an open sheet, including nested sheets, and skips closed same-page history entries on traversal.

## [2.1.685] - 2026-12-04

### Added
- **@djangocfg/nextjs and layouts** add an opt-in `protect-commercial` robots route, metadata and visible policy notice. Search and personal assistants inherit the site’s existing path restrictions. The training group is denied.

## [widget-chat 0.1.70] - 2026-12-04

### Fixed
- **@djangocfg/widget-chat**: dispose owned chat streams and queues on unmount; cancel the accepted SSE reader and fence session callbacks, reads and remembered-history writes by their original lifetime, including effect replay and account replacement. Closing a still-mounted panel preserves its conversation and draft; caller-supplied stores retain caller ownership.

## [2.1.684] - 2026-12-04

### Fixed
- **@djangocfg/widget-chat**: New chat recognizes live turns without replacing the first streamed transcript. Session switching refuses during a response and ignores reads superseded by a newer turn; repeated New chat on a blank session remains a no-op. Native SSE refresh/retry stays with its admitted session and cannot expire a replacement account.
- **@djangocfg/api**: bind account profiles, profile cache, protected request dispatch and refresh flights to the current session principal. Direct account replacement or sign-out discards old responses and cannot retry an old payload with another account's credentials. Same-principal refresh preserves the resolved profile and session lifetime; public and sign-in operations retain their existing behavior.

## [2.1.683] - 2026-12-03

### Fixed
- **@djangocfg/analytics**: type the owned Google command queue as `IArguments[]` so strict Next.js consumers that import `@next/third-parties` compile without a conflicting Window.dataLayer assignment. Consent and dispatch behavior are unchanged.

## [2.1.682] - 2026-12-03

### Added
- **@djangocfg/analytics, layouts**: explicit consent-gated GA4 mode through BaseApp, exact-origin and public-route projection, bounded event dimensions, no account identity, withdrawal and duplicate-loader guards. Legacy ID-only mode is unchanged.

### Fixed
- **@djangocfg/ui-core**: clear the single-select Combobox search on selection as well as dismissal, so reopening never hides choices behind a stale query.

## [2.1.681] - 2026-12-03

### Fixed
- **@djangocfg/i18n, ui-core**: localize breadcrumb landmarks in all 17 supported locales; preserve explicit host labels.
- **@djangocfg/widget-kit**: adjust Prism syntax palettes for WCAG AA on the existing light and dark code and inline-code surfaces.

## [2.1.680] - 2026-12-03

### Added
- **@djangocfg/layouts**: AI agent policy. `BaseApp aiAgents={{ mode: 'deny', policyUrl }}` shows a visible notice (17 locales, overridable) in every footer variant and `AuthLayout`, and adds `noai`/`tdm-reservation` meta as a fallback; `aiAgentMetadata` (`@djangocfg/layouts/ai-agents/meta`) merges them into server metadata; `AiPolicyPage` starts an `/ai-policy` page; `policyFromBackend` maps the backend's `/cfg/ai-agents/`.
- **@djangocfg/nextjs**: `createRobots({ aiAgents: { mode: 'deny' } })` adds the AI token group; `createRobotsTxtRoute` serves robots.txt as text with the `Content-Signal` / `Content-Usage` lines.

## [2.1.679] - 2026-12-02

### Fixed
- **@djangocfg/i18n, ui-core, devtools**: localize Sonner notification and dismiss labels and the devtools launcher tooltip and accessible error count in all 17 supported locales. Preserve explicit host labels and keyboard shortcuts.

### Added
- Canonical npm core release command verifies exact tagged registry versions, then publishes practice with the current published Python release. Resume pending visibility without another package upload.

### Fixed
- Storybook workbench: supervised configuration reload, static-directory probe and browser image integrity gate.

### Fixed
- Publisher: allow a 15-minute bounded registry-visibility window after npm accepts all uploads; log progress and distinguish unresolved visibility from an actual rejection. Never retry an acknowledged upload. Unresolved visibility still blocks consumer adoption.

## [2.1.678] - 2026-12-02

### Fixed
- **@djangocfg/ui-core**: correct light Sonner rich-error text contrast in the canonical theme CSS, preserving the dark palette, notification semantics and dismissal. Add real light/dark browser contrast and dismissal contracts.

Published through Trusted Publishing. [Release tag](https://github.com/commandoperator/cmdop-djangocfg/tree/npm-v2.1.678) and [UI Core package](https://www.npmjs.com/package/@djangocfg/ui-core/v/2.1.678). All eleven versions and provenance metadata/digests verified. CI reported a delayed `nextjs` visibility check after npm accepted the uploads; registry verification subsequently passed. Do not re-publish.

## [2.1.677] - 2026-12-02

### Security
- **@djangocfg/api**: apply the HTTPS `Secure` attribute to actual cookie writes and expiration (including JWT access and refresh cookies), consistently with domain detection. Preserve shared/host-only scope, `SameSite=Lax`, expiry and HTTP localhost development.
