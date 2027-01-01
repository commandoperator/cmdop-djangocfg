# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.4.307] - 2027-01-01

### Fixed

- **Chat request cards use the verified visitor address.** A form using `get_visitor_ip` and a card behind the same proxy can share a visitor limit. Without a verified visitor the card keeps the existing client address. Chat budgets and visitor tokens keep their existing limits.

- **Admin image fields now show the configured thumbnail.** Add `ImagePreviewWidgetConfig(field="photo")` to `AdminConfig.widgets` to preview a saved image and open the original in a separate tab. Custom upload widgets, ordinary file fields and read-only displays keep their existing behavior.

## [2.4.306] - 2027-01-01

### Added
- The request card of the chat: `RequestRefused(reason, again=True)` is "not now", such as "too many within the hour": the reason is shown and the card keeps its text and its button. It needs `@djangocfg/widget-chat` 0.1.117; an older one shows the reason and gives the button back after a reload.
- `django_cfg.W091`: two apps of the API groups have one last name (`apps.shop`, `partner.shop`) and stand at one address, where only the first answers.
- `ChatRequest.ip`: the address the press came from, for a limit of your own; an IPv6 address stands there as its /64 network, as in the other limits of the chat.
- `ChatHandoffConfig.offer=False` takes the form and the card away and keeps the rest: the stored requests keep their screen, their deletion after `retention_days` and their way to the CRM. Taking out `handoff` itself ends all of that, so do not switch it off that way while requests are stored.

### Fixed
- Python client generation now uses `openapi-python-client` 0.30.0 through both `uvx` and the installed command. The `gen` and `full` extras install that same version.
- Enabling MCP no longer sends three ineffective `SET LOCAL` statements when a database connection opens. The optional `raw_sql` tool still applies its read-only mode and timeouts inside its own transaction.
- Two simultaneous presses on a request card now share the same final refusal. A temporary refusal still allows a retry.
- With `handoff.from_account`, a card asks for and accepts only the contact fields enabled in `handoff.fields`. A custom `request_desk` still receives edits.
- Where no request card can be drawn (`check_data` or `contact_of` refuses), the assistant says why. Before, its answer ended as if the card stood there.
- With `handoff.from_account` the contact of the account always wins. A press made by hand, past the card, could put another address in its place, and the request did not say so.
- With `handoff.to_receiver` a request of a test account (`is_test_account`) is stored and is no lead for the CRM; the email and the Telegram note say "test account".
- `@rate_limit` says the true wait and does not move it. A refused request was counted too, so "try again in 60 seconds" began anew with each try, and whoever asked once a minute never got in; `reset_in`, `Retry-After` and `X-RateLimit-Reset` always named the whole window. Counting and deciding are one step in Redis now. The counters start anew once with this version.
- `@rate_limit` on an `async def` view answers 429 with the headers. Before, it raised `RateLimitExceeded`, which became a 500 where nobody caught it. **To do** only if you catch it around such a view; an async handler on a connection-like object still raises.
- Admin: `DocumentationConfig` with its defaults broke the list and the form of the model (`AttributeError`). `show_management_commands` is accepted and does nothing: no page ever showed them.
- Admin: `ForeignKeyField` shows `display_field`, its subtitle and the link to the related page; before, the object's text alone. If the related model has no page in the admin there is no link.
- Admin: `StatusBadgesField` with a name that is no field of the model shows its badges, not a dash. `BadgeField.variant` is followed, and "inactive" is no longer green. `DateTimeField.datetime_format`, `MarkdownField.source_file` and `source_field`, and `TextWidgetConfig` in `AdminConfig.widgets` do what they say.
- `NoPagination` describes the plain list that it answers. Its schema promised `{count, results, ...}`, so a generated client read the wrong thing. **To do** if you use it with generated clients: generate them anew.
- A pattern in the `apps` of an API group (`"apps.shop_*"`) chooses the operations of its clients too, not only of its schema page. Before, such a client stayed empty without `tags`. **To do** with a pattern and no `tags`: generate anew and look what came.
- `django-cfg info` lists `django-rq` and `rq`, and no longer `rearq`.

### Removed
- `django_cfg.W052`: it warned that an `invalidated_by` topic without `:` or `.` reaches no browser. Any name does since the generated hooks carry the topics.

## [2.4.305] - 2026-12-31

### Added
- `django_cfg.W090`: every migration of an app is marked as done in a database, and a table of it is not there. It comes with `check --database <name>` and before every `migrate`, so before a switch. That is what remains when a routing rule was wrong or is new: `migrate` finds nothing to do, and the first query fails. The hint has the two commands that help. A warning, since `migrate` does not run beside an error. For a gate: `check --database <name> --fail-level WARNING`.

## [2.4.304] - 2026-12-31

### Added
- **A request from the chat goes to the CRM by itself**: `ChatConfig.handoff.to_receiver` (`""` for `lead_receiver`, or a name out of `lead_receivers`) and `source`. The person's contact, their note, the assistant's summary marked as such, page, consent and, for a receiver with `visit=True`, their conversations as facts go to `django_leads`, in the transaction that stores the request. What does not get there at once is picked up every five minutes; the same request is never two leads. The admin shows it in the column "lead note". Off by default. **To do** if you switch it on: name the source at the CRM, and drop an `on_handoff` that sends the same request. One migration (`cfg_chat.0013_handoff_lead_note`): a column with a default in the database, so an older version goes on writing beside it. A dump before the update, as always. If the CRM is slow or away, the person's request is stored and answered all the same, and is tried again.
- Start checks: `django_cfg.E087` (`to_receiver` names no receiver), `W088` (`to_receiver` beside `on_handoff`), and `W089`: a database names an app label that no installed app has. Such a rule does nothing, and the app's tables stand in `default`; the check names the label that was probably meant. **Do not just correct the name**: `migrate --database=<other>` had made no table there and marked the migrations as done all the same, so the next query fails. The hint has the two commands: `migrate <label> zero --fake --database=<other>`, then `migrate <label> --database=<other>`; then move the rows.

### Changed
- `silent_after_days` asks for tries on at least two different days of its window. Tries of a single day are no silence: a check after a release opens each provider and leaves, and where a session lasts a year, days without a sign-in are normal. The letter says on how many days people tried.

### Fixed
- An address or phone number that somebody typed into the chat no longer goes to the CRM inside the facts of their visit (`questions`, `title`). It goes only through the card, with its consent.
- The sign-in totals went on counting nothing for as long as the process lived when their writer could not start once ("can't start new thread"). Where that has happened, the numbers rise from this version on.
- The tab "Sign-ins" shows those who touched the page beside the sign-ins, not every visitor: robots that open pages in a real browser made the rate look like a fault.

## [2.4.303] - 2026-12-31

### Added
- Sign-ins on the admin dashboard: a filter by the calling app, once `registration.app_of` has said one. `daily()` and `reasons()` take `app`.

- `test_accounts.wrong_tries_a_day` (`TEST_ACCOUNTS__WRONG_TRIES_A_DAY`, up to 200): the day's total of wrong codes on accounts with a fixed code, for the days of a store's review. Then no network may use more than five of them, and the lock of fifteen minutes no longer closes the account for everybody else. Off by default. It needs `wrong_tries_until` (`TEST_ACCOUNTS__WRONG_TRIES_UNTIL`, YYYY-MM-DD), its last day; after it the usual limit holds again by itself. With four digits, 60 a day are a chance of 0.6 % each day that somebody guesses the code.

### Changed
- Where you have set `silent_after_days`, it also writes to the admins (`send_admin_notification`: e-mail to `admin_emails`, and Telegram), and again after a week while it lasts. The log alone reached nobody in a project whose errors go nowhere else.

### Fixed
- Sign-in totals keep accounts with a fixed code (`test_accounts`) apart, as the way `fixed_code`. Robots try the code of a store's reviewer all day, which filled "Wrong code", and one good sign-in hid that nobody else got in. They are no longer in the sums; the list of reasons shows their tries. An address that is none no longer counts as a try for `silent_after_days`.
- **A store's reviewer is no longer shut out for a day by the wrong codes of others.** An account with a fixed code took fifteen wrong ones a day from everybody together, then refused the right one too, and the store's own robots use them up in minutes. A network (IPv4 /24, IPv6 /48) from which the account has signed in rightly in the last 90 days now has five wrong tries a day of its own, the five latest networks at most. Inner addresses and `edge.own_addresses` are never one. All other accounts keep their limits.
- When all tries of a day on such an account were wrong, the log has an error, once a day. It said nothing before.

## [2.4.302] - 2026-12-30

### Added
- **Sign-ins on the admin dashboard: how many tried, how many got in, and why not.** By day, site and way (code, password, each provider): asked, refused with the reason, no letter sent, letter failed, wrong code, proved, new accounts, signed in; visitors beside them where analytics is on. A refusal used to leave a log line that went with the next release. Numbers only: no address, person or IP. Kept for 400 days in the new table `SignInCount` (a migration; a database role with rights of its own needs select, insert, update and delete on it). It counts from the update on.
- `RegistrationConfig(silent_after_days=3)`: an error in the log, once, when for so many days people tried to sign in and nobody got in, or codes went to new addresses and no account was made. Off until you set it; needs the daily jobs of `django_rq`.
- `RegistrationConfig(app_of="path.to.fn", apps=("ios", "android"))`: which of your apps a sign-in comes from, for the same totals. `daily()` and `reasons()` in `django_cfg.apps.system.accounts.services.sign_in_totals` read them for a funnel of your own.
- Generated clients with a runtime wrapper of your own (`runtime/orval-mutator.ts`) can have their schemas by `import()` too: say `"djangocfg": {"lazySchemas": true}` in the `package.json` of the package that holds the client. Only if the wrapper hands the options on to `djangoFetch` and does not call `schema` itself. `make gen` says so in a line when a wrapper keeps the earlier form.
- Generated TypeScript clients have `enum-values.ts`: the values of each enum without zod, `StatusEnumValues`. Use it for a list of choices: `StatusEnum.enum` or `.options` in a shared file brings zod to every page.

## [2.4.301] - 2026-12-30

### Changed
- Generated TypeScript clients name a response schema by `() => import(...)`, so that a page which calls an endpoint does not bring zod. Only for an installed `@djangocfg/api` that says it takes them (npm after 2.1.819); with an earlier one, or with a runtime wrapper of your own, the client stays as it was. **To do**: update npm first, then `make gen`.

- **`/healthz/ready` answers 503 when the default database does not answer.** It said 200 and "healthy", and only `checks.databases.status` told the truth. Another database or the cache away is 200 "degraded". The answer comes within about four seconds for each database, also behind a pooler that holds the query, and no longer after the pool's thirty. **To do before you take it**: if Docker's own health check asks `/healthz/ready`, move it to `/healthz/live` first, or a database away for a minute takes every Django container out of the proxy. If a middleware of yours marks a draining container on `ready` alone, let it answer on `live` too, one release earlier. A script that asks `ready` takes 503 as "not ready".

### Fixed
- **`/healthz` and `/healthz/live` answer 200 without the database, as they always promised.** With `ATOMIC_REQUESTS`, on by default, Django opened a transaction before our view, so a process whose database could not be reached answered 500 there, or waited for the pool. Docker then called every container unhealthy. Nothing to do.
- **A site is back within seconds after its database is back.** The connection pool waited twice as long after each failed try, so after three minutes without the database, pages still failed for another minute. A pause is four seconds at most now (`reconnect_timeout` of the pool is 10, was 300). If you give a `pool` of your own in `OPTIONS`, set it there too.
- Admin: `html.inline([a, b])` takes one list as the parts. It printed the list itself, with its brackets.

## [2.4.300] - 2026-12-30

### Security
- The admin cleans the text that its helpers `html.join`, `html.inline` and `html.breakdown` are given. They took a plain string for finished HTML, so words that somebody typed on a public form could run as a script for a member of staff who opened the list. Simple markup in a plain string stays; finished HTML comes from `format_html`, as before. `separator` is still taken as HTML: give it no value from the data.
- Admin buttons (`actions_list`, `actions_detail`, a changelist `ActionConfig`) that name no permission ask for the right to see the list. Their address answered every member of staff who knew it.

### Added
- **A chat with `spend` says in time that its money ends.** Such a chat answers nobody once its allocation has ended or is spent, and nothing said so before. A daily job writes an error to the log, which the monitor carries on, 30 and 7 days before `expires_at` and at 80 % spent, once each, for the rows that the settings name (`spend` and `visitor_spend`). A disabled row and one that is no longer named are quiet. `check --deploy` says the same (`cfg_chat.W003`). Needs `django_rq` with its schedules for the daily look.
- Task `site_chat` for the assistant of a public site that looks things up with tools: `openai/gpt-5.6-luna` (0.20 / 1.20 USD per million tokens), then `google/gemini-3.1-flash-lite` (0.25 / 1.50), on providers that keep nothing. `ChatConfig(task="site_chat")`. A successor for assistants on `openai/gpt-4.1-mini` or `gpt-4o-mini`, which end on 14 January 2027; ask it your own questions once before you switch. A chat with `spend` still names its one model itself.
- `DjangoConfig.save_user_timezone` (default `True`). `False` keeps the browser's time zone for the request and does not write it to the account: for a process whose database role may only read accounts.

### Changed
- **A bulk action from `ActionConfig` needs all of its `permissions`**, as a button always did. Of several names any one was enough. A plain `@admin.action(permissions=[...])` stays as Django has it, any of them.
- **`cache_sessions` works.** It made a cache that nothing used: sessions stayed in the database alone. They are now read from that cache and kept in the database too (`cached_db`), so an evicted key signs nobody out, "sign out everywhere" still finds them, and nobody is signed out by the update. If you set `SESSION_ENGINE` yourself after the generated settings, that stays as it is.

### Fixed
- Admin: a bulk `ActionConfig(permissions=["app.codename"])` broke the whole list page with an `AttributeError`, for everybody. It works now.
- Admin: `CurrencyField` shows the row's own currency (`currency_field`) and the second amount (`secondary_field`, `secondary_currency`). Both were taken and ignored, so 5,000 won stood there as `$5,000.00`. Codes that are not three letters (`USDT`) no longer fail, and a code without a sign of its own stands apart from the number: `KRW 5,000.00`.
- `FastTestRunner` really runs on SQLite in memory. It said so and stayed on the configured engine. **To do** if you use it: tests or migrations that need PostgreSQL now fail there; run those with `SmartTestRunner`.
- Where the database refuses to save the browser's time zone to the account, each request of each person tried again and wrote a traceback to the log. A refusal is remembered, and said once in one line.
- The map: "St. Mary's" for the parish Saint Mary depended on the other addresses of the same call, and on whether a source spells the parish "St." too. `answers()` with many keys could say `later` for ever where the same key alone was answered. Since 2.4.299.
- `manage.py generate_fastapi` starts again: its `-v` was Django's own.
- The web reader (`web=True`): a code that looks like a year and stands before its word ("2027 is my pin") is seen too, so the links of pages are not followed in such a chat.

## [2.4.299] - 2026-12-30

### Security
- **The web reader (`web=True`) gives a hostile page less to draw out.** Which of a thousand links the agent follows tells the page's owner ten bits, so two follows were a code of six digits. Where the chat holds something like a code, a password, a card or a key, in the person's words or in an answer given without the web tools, pages now open as text and no link is followed. The person's facts (`about_user`) and settings (`_client`) are no longer told to an answer that may read the web, and `remember_about_user` is not offered there nor in a chat that has read a page, so no page can have a profile written. Nobody has it on by default; nothing to do.
- MCP: refused keys are counted by address. A caller with a new wrong key for each request never met `rate_limit`, because each key had a count of its own. After 30 refusals in a minute an address gets 429 for keys that have not worked in the last hour; a key in use and a signed-in person go on, also behind the same address. The address is the visitor's (`edge`); behind a proxy that `edge` does not know nothing is counted.

### Added
- **A lead's visit says what the same person did in the chat** (`visit.chats`): when, how many messages, their newest questions, what the assistant showed them, whether they asked for a person and whether anybody answered. `visit_of(request, ...)` adds it by itself where the ready chat is installed, for a receiver with `visit=True`. The server finds the conversations by the account, or by the visitor's token in the header `X-Visitor-Token`; what the browser says of chats is not read. Conversations of the staff are left out, and passwords, codes, card numbers and keys in the texts are replaced by dots (`core.utils.secrets_in_text.without_secrets`; a filter, no proof). Then `migrate`.
- **The chat knows what day it is.** A model took the year of its training for the current one and searched for new things from there. Every chat kind now tells it the date in the person's own time zone, the country the connection comes from (only where your edge vouches for it; never the region, city or IP) and when the person last wrote in this chat. It changes once a day, so the provider's prompt cache holds. `ChatKind(right_now=...)` and `ChatConfig(right_now=...)`: `False`, a list of names (`"time"` adds the clock), or for a kind a function with your own facts. **To do:** a project that writes the date into its own instructions takes it out, or sets `right_now=False`; else the model reads two, and near midnight they differ.
- `ChatService.begin(now=...)`, `testing.Conversation(now=...)` and `evalkit.run_agent(now=...)` fix the day the model is told. A test of yours that compares a chat's whole instructions sees one more block; one with a real model that asks about "this year" should fix the day.
- Telegram: `send_message(try_again=False)` answers after the first try.
- `GitHubClient.releases(owner, name, limit=30)`: the newest releases, with `draft` and `prerelease` on each `Release`; `FakeGitHub.add(..., releases=[...])` for tests.

### Changed
- The web reader (`web=True`), after a trial with two cheap models on 30 tasks: a part gives numbers to 300 links and not 100, so a page full of links can be followed to the end; a page is read up to 500,000 characters and not 200,000, and `web_find` says when the end was not searched; a message that names a page asks the model to open it before it answers; and a page that was not read may not be told or quoted from memory. It stays off unless you say `web=True`.
- **Privacy page:** the provider of your chat model now learns the country of the connection, the name of the person's time zone and the day of their last message. Say so, or set `right_now=["date"]` and accept the time zone alone.
- **Looking at a picture with `quality="best"`: `openai/gpt-4o` -> `openai/gpt-6.1-terra`**, 1.00 / 5.00 USD in / out per million tokens (was 2.50 / 10.00). OpenAI ends gpt-4o on 14 January 2027. **To do** if you name `gpt-4o` or `gpt-4o-mini` yourself: name another model before that day, or none.
- The council presets (`catalog.fusion`) use no Claude any more: `gpt-6.1-terra` writes the answer in all five, 1.00 / 5.00 (was Opus 4.8, 5.00 / 25.00). The new combos are not measured.
- A chat with `spend`: each request is up to about 700 bytes longer, which count towards `max_request_bytes`. Look at the bound if yours is tight.
- **A server raises its limit of open files by itself** when it starts: from Docker's 1024 to 65536, or to what the system allows, never down. When a process holds 80 % of its limit, the log says so as an error while there are still files left to send the alarm with (ASGI servers). A line of your own with `resource.setrlimit` can go.

### Fixed
- **Geo: a street in an address without a town is no longer `fits` when there are several of its name.** "Calle Nueva" with only a province was answered by one of many. `locate` and `answers` now say `verdict="unknown"`, `reason="one_of_many_streets"`; an only street of its name, and any with a town, stay as they were. The map gets no more requests than before.
  - Kept answers of that kind are asked for once more and say `later` until then. **To do** only if you wrote such points into your own tables: look the addresses up again.
- Geo: "St. Mary's" names the parish Saint Mary, and no street called after it, unless a town has that name.
- A request with a broken `X-Timezone` header (`../x`) failed with 500 in every project; it is now ignored, as an unknown zone always was.
- **A Telegram alarm that could not leave is no longer lost.** When Telegram cannot be reached at all (no connection, no name, no file left to open one), CRITICAL and HIGH messages are tried again after 5, 15 and 40 seconds, NORMAL ones once after 5, while others go out. A message that may have arrived is not sent twice. In an RQ job there is one new try after 2 seconds. `send_now` answers after the first try, as before. A message that waited more than two minutes says when it was written.
- Telegram: the same alarm was held back as a repeat for a minute although the first one had never left.
  - **To do**, only if a test of yours replaces `telegram_queue.enqueue` by its own function: it now gets `on_result` and `try_again` as named arguments.

## [2.4.298] - 2026-12-29

### Security
- **The web reader never opens an address of your own server.** In a container the machine's public address looks like any other, so a stranger's name that leads to it, or the number itself, was opened from inside. **To do before you use `web=True`, `web_tools` or `fetch` in production:** `edge = EdgeConfig(own_addresses=["<the server's IPv4>", "<its IPv6 network>/64"])` in your `DjangoConfig`, or `EDGE__OWN_ADDRESSES=<IPv4>,<IPv6 network>/64`. Until then no page opens there: the tools are not offered, the log and `manage.py check` (`django_cfg.W086`) name the line. Development needs nothing. Refused in every spelling, at every redirect, and for listed hosts too.

### Added
- `EdgeConfig.own_addresses`: the public addresses of the servers you run on, IPv4 and IPv6, single or as networks. `core.own_address.is_own_address` asks it.

### Fixed
- Sitemap: the index failed with 500 in 2.4.297 when a source is a class of the project's own and not a queryset (`'…' object has no attribute 'db'`). **To do** if you have such a source: skip 2.4.297, or give the class `db = "default"`.
- Geo: `resolve` reads a town beside its postcode ("23000 Punta Cana", "Springfield 62701") where the address names no other town.

## [2.4.297] - 2026-12-29

### Added
- **A chat's agent can read web pages, when you say so.** `ChatKind(web=True)` or `ChatConfig(web=True)`: `web_open` opens an address that the person wrote and follows its links by number, `web_find` finds words in it. Only for signed-in people and only where nothing private can be drawn out: every tool of the answer says `ToolMeta(public=True)` and only reads, a knowledge base says `Knowledge(public=True)`, the thread holds no file and has called no private tool, no `spend`. Decided for each answer, the reason is in the log. 5 pages an answer; 100 a day for a person, 500 for a site, 3,000 for the project; nothing opens without the shared cache. **Off unless you say it.** `web_tools(hosts=[...])` gives the same tools to an agent without a chat. See `agent/web/@docs/chat-tools.md`.
- **The chat's line of steps: "Reading Delivery…".** A step says where it goes (`place`: a search, a document's name, a site's host), and a place that did not open has the code `not_opened`. The ready chat records it and sends it only to a widget that asks with `?steps=1`, live and in the history. A kind of your own: `ChatKind(steps=True)`. `ChatConfig(steps=False)` turns it off. A tool that nobody declared stays unnamed. `ToolTrace(place=...)` and `trace.report_place` are for your own tools; `ToolTrace.label` may be left out. An explicit `trace_level` works as before; its steps carry `text_offset` as well.
- `untrusted_content`, a frame of the stream and a field of a stored message: the answer may repeat a web page, so the widget looks up no titles for its links. In a generated client it is optional (`untrusted_content?: boolean`). **To do:** if you generate a client from the chat's API, generate it again.
- `manage.py check`: `django_cfg.W083` to `W085` for a chat with `web=True` that cannot open pages, or not on every worker.
- **The core of a web reader for agents** (`django_llm.agent.web`). `await fetch(address, listed_hosts=(), followed=...)` is one safe GET: ports 80 and 443, public addresses only and a connection to the very address that was checked, again at each of 3 redirects; 10 seconds and 2 MiB for the whole call; robots.txt for links that a model follows; one request a second for a host; your own hosts only when listed; nothing but the host in a log. `read(data, content_type, address)` makes text of a page, in parts of 7,400 characters with numbered links; what is left out is said with its size. See `agent/web/@docs/web-reader.md`.
- `EgressConfig(blocks_private=True)`: you say that your proxy itself refuses inner addresses. Without it the web reader opens nothing behind a proxy. Everything else works as before.

### Fixed
- Sitemap: a request that waits for another one's build holds no database connection any more. With `ATOMIC_REQUESTS` each kept one for up to 45 seconds, and some crawlers after a restart could empty the pool.

## [2.4.296] - 2026-12-29

**Breaking: no outside map is asked unless you name one.** To do when your project looks up addresses (`geocode`, `reverse_geocode`), or its admin has a `LocationField` whose suggestions should hold streets: read [the rules of the public Nominatim](https://operations.osmfoundation.org/policies/nominatim/) and add one line, or **no map is asked any more**:

```python
geo = GeoConfig(map=PublicNominatim(contact="https://example.com/contact"))        # `contact` is a page of your site, not an e-mail address
geo = GeoConfig(map=[PublicNominatim(contact=...), Photon(contact=...)])            # with suggestions while typing
```

It needs Redis (`redis_url`), and `django_rq` for the queue. Then `migrate`. Several projects on one server share its address: lower `per_minute` in each.

### Security
- Where the server requests an address that a caller named (the metadata document of an MCP client, `client_metadata_documents`, off by default), some inner addresses counted as public: IPv6 forms that carry an IPv4 address, the old site-local range, and one that a cloud answers on from inside. One check for all, `django_cfg.core.public_address.is_public_address`.

### Added
- **A letter written as Markdown**: `django_email.letters.letter_from_markdown(text)` gives `Letter(html, text)`, both parts from one source, with inline styles. Paragraphs, single line breaks, bold, italic, lists, quotes and links (`http`, `https`, `mailto`); a heading becomes a bold line, a picture its words, HTML in the text is shown and never obeyed. Where the words of a link are another address than the one it leads to, the real one is shown. Keep what was rendered: the same text may look otherwise after an update. What the editor writes for `&`, an empty line or `*` is read as such. `ValueError` for more than 50,000 characters or 200 opening brackets.
- **Geo: `locate(address, country)` gives the point of an address and says how sure it is.** `status` tells apart what `geocode` calls `None`: `found`, `not_found`, `failed` (the map was down or refuses us), `later` (it waits in the queue), `off`. `precision` is `building`, `street` or `place` (the middle of a town, a province or an area, no point to draw a home at) by what the map found; a street that the address does not name, in an area that it does, is a `place`; `source`; `verdict`, `reason` and `km` of `check`. Our own tables answer first. A miss is asked again without the street, then not only in its country. `wanted="street"` takes nothing wider, `refresh=True` asks again.
- **Geo: `locate_later([(key, address, country), ...])` and `answers(keys)`** for jobs: a queue that a scheduled task works off at the pace of the map. The same address again sends no request; `answers` says `unknown` for a key that was never put in.
- `GeoConfig(map=...)` with `PublicNominatim`, `Nominatim(url=...)` for a server of your own, and `Photon`; `map_prune_days`; `manage.py geo_map`; the checks `cfg_geo.W003` (the code asks for addresses and no map is named), `W004` (no Redis) and `W005` (no `django_rq`); what was asked and answered in the admin, read only.
- The switch `GEO_MAP_ENABLED` in the admin, Dashboard, Settings: it stops all requests to the map at once. A project with a map gets that page also without a `ConstanceConfig`.

### Changed
- **The generated TypeScript client is lighter in a browser.** A bundler now leaves out the Zod schemas that a page does not use; before, it had to keep all of them. The descriptions of fields are JSDoc comments, which an editor shows on the field and the type, and no longer `.describe("...")`, which every visitor downloaded. Types, `z.infer`, the checks of answers and all import paths stay the same. The command-line profile keeps `.describe()`.
  - **To do:** generate your client again (`make gen`) and commit it; the diff touches every file in `models/`. Code that reads `schema.description` at run time gets `undefined`: keep such a text in your own code.
- **Geo asks no outside map unless `GeoConfig(map=...)` names one.** Before, every project with geo asked the public Nominatim and Photon by itself.
- **One pace for the whole project instead of one for each process**: one request a second at most and never two at once, jobs and commands 4 a minute. `geocode` in a job waits for its slot, some 15 seconds for each address; for many use `locate_later`.
- 403 and 429 shut the map for an hour, then for a day, for all processes, with one letter to the admins. The User-Agent names your project and its page. Without Redis no map is asked (with `DEBUG` people are served).
- Answers of the map are kept in a table and no longer in the cache, misses too: a miss is asked again after 30 days, then 90, then not by itself; a suspect answer after 30 days (was 7), one from another country too; one that fits never. What the cache holds is taken over without a request. The addresses are stored as readable text; rows that nobody needs go after `map_prune_days` (365).
- `GeocodingService.geocode()`: a town of our own table always has `source="local"`, also the second time. Suggestions ask only a Photon that is named.
- `geo_attribution()` names OpenStreetMap once a map has found something.

### Migrations
- `cfg_geo.0004_map_answers`: two new tables, empty without a map.

## [2.4.295] - 2026-12-29

### Added
- **Geo: places of your own.** `GeoConfig(own_places="myproject.geo_places.PLACES")` names a list of `OwnPlace(key, name, kind=, country=, state=, latitude=, longitude=, radius_km=, names=, parent=)` in your code: areas that the market named (`kind="area"`), islands that are no province, resorts. `manage.py geo_populate --source own` shows what would change and which entries have become needless, `--apply` writes. An own place goes before every other row of its name, within what the address names; `check` measures it by its circle and 5 km around it; what lies in the circle of an own island has it among its `parents`. `resolve` gives `radius_km`. GeoNames is not needed. The middle of an area is no point to draw a home at.
- **Geo: a `City` that the dataset has in the wrong place is put right with `OwnPlace("our-town", city=123456, latitude=..., longitude=...)`.** `resolve`, `check`, `geocode`, `GeoDatabase`, the fields' coordinates and the API use the new point; the row stays as it is, so `City.latitude` in your own queries is still the old one.
- `manage.py check` reads that list: `cfg_geo.E001`, and `cfg_geo.W002` with `--database`. Without a list nothing is read, loaded or answered otherwise.

### Changed
- **A chat with tools is told in which language to answer.** A model that had just read a record in another language often answered in that one. The last line of the instructions now names the language of the person's own words, found by code in 25 languages without a model call; where it is not clear, it gives the rule instead. A letter to somebody else keeps its reader's language, and a language that your instructions fix wins. `ChatKind(answer_language=...)` and `ChatConfig(answer_language=...)`: `True` is the default, `"en"` means always English, `False` adds nothing. About 75 tokens a request, paid chats (`spend`) included; no approval changes. A test of yours that compares the whole instructions of a chat with tools sees one line more.
- Task `classify`: `openai/gpt-4o-mini` -> `openai/gpt-5.6-luna` with low thinking, 0.20 / 1.20 USD in / out per million tokens (was 0.15 / 0.60); fallback `google/gemini-2.5-flash-lite` -> `google/gemini-3.1-flash-lite`, 0.25 / 1.50 (was 0.10 / 0.40).
- Task `translate`: `openai/gpt-4o-mini` -> `openai/gpt-5.6-luna` with thinking off, 0.20 / 1.20 (was 0.15 / 0.60); the fallback stays `google/gemini-2.5-flash-lite`, 0.10 / 0.40.
- Task `extract`: `google/gemini-2.5-flash-lite`, 0.10 / 0.40, stays first; fallback `openai/gpt-4o-mini` -> `openai/gpt-5.6-luna` with thinking off, 0.20 / 1.20 (was 0.15 / 0.60). The preset `extract_chat_bulk` asks these two as well, no longer `gpt-4o-mini` alone.
- Task `help_chat`: `openai/gpt-5.6-luna`, 0.20 / 1.20, stays first, its thinking now written down as `medium`, the router's default; fallback `meta-llama/llama-3.3-70b-instruct` -> `google/gemini-3.1-flash-lite`, 0.25 / 1.50 (was 0.59 / 0.79). Measured.
- **`ChatConfig()` without `task` or `models`, and `LLMClient` without a model: `openai/gpt-4o-mini` -> `openai/gpt-5.6-luna`, 0.20 / 1.20 (was 0.15 / 0.60)**, for OpenAI ends the old one on 14 January 2027. The chat lets it think, `LLMClient` switches that off. With `spend` a chat that names no model runs on the model of `spend.rate`, so no approved budget changes.
- **The task methods, `routing.presets` and `LLMRouter.for_role` send what a model needs in its task** (thinking off, low ...), each model of the chain its own. A chain of your own (`models=`, `extra_models=`) is sent as before.
- With thinking switched off the floor of 2,000 on `max_tokens` is not applied and no advisory about a reasoning model is given.
- A direct OpenAI connection: thinking off is sent as `reasoning_effort: none` to a model that takes it, and an agent with tools switches it off by itself where the model refuses tools with it (GPT-5.6 and GPT-6).
- A strict schema with a `temperature` on an OpenAI reasoning model went to OpenRouter as a request that no endpoint takes. The temperature is left out now.
- `LLMRouter.for_role` refuses the roles `REPLY_CHAT` and `HELP_CHAT`: it would have sent private text without the data rules. They are for `ChatKind(task=...)`.
- `geo_populate --source`: when a country could not be loaded, the last line on stdout names it too. Before, only stderr and the exit code said so.

### Migrations
- `cfg_geo.0003_own_places`: the column `radius_km` on `Place`, empty, and the kind `area`.

## [2.4.294] - 2026-12-29

### Added
- **A chat names a task instead of a model**: `ChatConfig(task="reply_chat")`, `ChatKind(task="reply_chat")`. Models, prices, data rules and what a model needs come from the catalogue, behind a forwarder too. The data rules go out with every request of the chat (answers, fallback models, titles, reading of files); a host can only make them stricter. Not together with `models`, `fallback_prices` or `default_price`. `models=` works as before.
- **`task_policy("reply_chat")`** (`django_llm.catalog.tasks`): `.models`, `.prices`, `.max_price`, `.provider`, `.model_settings(slug)`. The import loads neither Django nor an LLM SDK, so a small process can use it.
- Task `reply_chat`: a chat with tools that writes to a client from private text, on providers that keep nothing. `openai/gpt-6.1-terra`, 1.00 / 5.00 USD in / out per million tokens, then `openai/gpt-5.6-luna`, 0.20 / 1.20; measured on 24 turns in six languages against seven other models.
- Task `help_chat`: a help assistant that answers briefly from the text it is given, on providers that keep nothing. `openai/gpt-5.6-luna`, 0.20 / 1.20, then `meta-llama/llama-3.3-70b-instruct`, 0.59 / 0.79; not measured yet.
- **A task beside `spend`**: its first model alone answers, never a fallback. When a release or an override gives the task another model than `spend.rate` approves, or a higher price, the chat pauses: 503, `status/` says unavailable, and the log and a letter to the admins say what was approved, what the task is now and how to approve it. At start it is the warning `cfg_chat.W002`.
- `DJANGO_LLM_TASKS` takes a model with its price, `{"model": "vendor/model", "input": 0.3, "output": 1.2}`. A chat with a task needs that for a model the catalogue has no price for; the ready chat says so at start (`cfg_chat.E002`).
- `manage.py llm_tasks`: every task with its models, prices, data rules, date and proof of the choice, and overrides; `--markdown` for a table.
- **Geo: `check(latitude, longitude, address, country)` says whether a point fits what its address names.** `verdict` is `fits`, `near_wider` (far from the narrowest place, near a wider one that the address names too), `far`, `unknown` or `invalid`; `reason` is a short code, `km` and `place` say what was measured, `near` the wider place, and `other_country` the country of the nearest town when it is another one. Within 50 km of a town or a village, 30 km of a resort, a marina, a beach or a bay; a province is measured from its towns and places and never from its middle, an island from those of the province that it is or that are known to lie on it, else 100 km from its middle. `limit_km=` sets another limit for a call. `check_many(rows)` takes thousands with a fixed number of queries, without PostGIS.
- `GeocodeValidator.validate(..., address=)`: the same check for a geocoded point.

### Changed
- Task `chat`: `anthropic/claude-sonnet-4.6` -> `openai/gpt-6.1-terra`, 1.00 / 5.00 USD in / out per million tokens (was 3.00 / 15.00); the fallback stays `google/gemini-3.5-flash`, 1.50 / 9.00. Also the presets `chat_with_tools` and `auto` with tools.
- Task `escalate`: `anthropic/claude-sonnet-4.6` -> `openai/gpt-6.1-terra`, 1.00 / 5.00 (was 3.00 / 15.00); new fallback `google/gemini-3.5-flash`, 1.50 / 9.00.
- Task `reply`: `google/gemini-3.5-flash` -> `openai/gpt-6.1-terra`, 1.00 / 5.00 (was 1.50 / 9.00); new fallback `google/gemini-3.5-flash`, 1.50 / 9.00.
- Task `humanize`: `anthropic/claude-sonnet-4.6` -> `google/gemini-3.5-flash`, 1.50 / 9.00 (was 3.00 / 15.00). No fallback any more.
- **`openai/gpt-4.1-mini` ends on 14 January 2027 and is refused from that day on**, as OpenAI and OpenRouter announced: name another model where you use it. OpenAI ends `gpt-4o` and `gpt-4o-mini` that day too; OpenRouter names no end for them, so they are not refused, but with an OpenAI key of your own they stop.
- **What OpenRouter reports as the cost of a request counts first, on every OpenRouter connection of a chat or an agent**: for the message's `cost_usd` and for the daily budget. Then the live price list, then the prices of the catalogue, then `fallback_prices` / `default_price`. Before, the reported cost was read only with `base_url`, and a model that the price list did not know was booked at `default_price`. So stored costs differ from those of before, mostly downwards. A direct OpenAI connection reports none and stays as it was, and so does `spend`.
- Task `mcp_agent` (new; the default model of the MCP agent, which stood outside the table): `openai/gpt-4.1-nano` -> `openai/gpt-5.6-luna`, 0.20 / 1.20 (was 0.10 / 0.40). OpenAI ended the old one on 23 October 2026 and names this successor. `DjangoMCPModuleConfig.llm_model` is `None` by default and means the task; a model that you set stays.
- No default chain holds a Claude model any more. An override of a project is free to name one.
- `ChatPolicy(provider=...)` with `base_url` and without a price is no longer refused when it is built, because a kind may bring a task: a kind with `models` is refused at its first message (`ValueError`, nothing stored). `ChatConfig` still fails at start.
- `import django_cfg`, `django_cfg.core` and `django_cfg.modules.django_llm` load what they export when the first name is asked for. Same names.
- **`GeocodingService.geocode()` checks the point against the address that was asked, no longer against its country only.** A street of the right name in the wrong town was `valid` and is now `suspect` (`is_suspect`), with a sentence in `validation_reason`: "214 km from Sosúa, which the address names". An answer is still returned. A suspect one is now cached too, for 7 days with its verdict and reason, except an unusable point or another country than the requested one. Cached answers that were checked the old way are asked for once more: expect more requests to Nominatim for up to 30 days. The words of `validation_reason` are other ones than before; compare `validation_status`.
- Geo: in `resolve` the name of a province goes before a hamlet of that name ("La Altagracia"), and the name of the country at the end is no province of it, whatever a source calls one.
- Geo: `resolve`, `resolve_many` and `check` keep the names of countries and provinces in the process for five minutes: mostly one query for an address instead of three, two instead of five with a source of places. A load throws them away in its own process; a province switched off in the admin is seen after those minutes. A test with real transactions calls `forget_wide_names()`.

### Fixed
- **A chat answer whose tool did its work no longer ends in an error when the model then says nothing.** Cheap models show a card and end with an empty message; the person read "Something went wrong" under the card. Now such an answer is done, at once and without another request. When a tool changed something and showed nothing, the person reads "Done." in the page's language. After tools that only read, and with no tool at all, the next model of the chain is asked, once (before: the same model twice more); silent again, it is the error as before. `run_agent_sync` does the same; its text is then "Done.", or "Please confirm." for a staged proposal.
- An answer that was only a card was missing from what the model read in the next turn. Now it is there with its tool calls, and never as an empty message, which some providers refuse.
- **A generated client refused a whole answer for one empty address**: a sign-in with GitHub without a picture or a public e-mail made the list of connected accounts fail. The OpenAPI document promised an address for a read-only field that may be empty (`blank=True` in the model). It says "an address or empty" now, as it did for writable fields. Generate your client again to get it for your own fields.

## [2.4.293] - 2026-12-29

### Added
- **`ChatProviderConfig(base_url="http://llm-door:8080/api/v1")`: a chat process that holds no OpenRouter key.** It asks a forwarder of your own, which holds the key; `api_key` is the word the forwarder knows the process by. Answers, fallback models, titles, dictation and the paid path go there and nowhere else: no proxy, no `egress`, no redirects. No price is looked up: `usage.cost` counts, else `ChatConfig.fallback_prices` / `default_price` (new; one of them is required with `base_url`). Only for `name="openrouter"`, not together with `proxy_url`.
- With an explicit `provider`, `title_models` works, and so does `dictation` when the provider is OpenRouter, on the same connection. A `title_job` of your own is then also given `provider=` and `prices=`.
- **Geo: places from GeoNames, for the countries you name**: islands, villages, beaches, bays, resorts, marinas (districts on request) and other spellings of all of them, of provinces and of countries. `GeoConfig(sources=[GeoNames(countries=["DO", "VI"], states={"MX": ["Quintana Roo"]})])`, then `manage.py geo_populate --source geonames` shows what would change and `--apply` writes it; `--file DIR` reads files that are already there. Nothing is fetched when a server starts, a second run changes nothing, and what the source drops is switched off, never deleted. **Read the list of provinces it prints before `--apply`**: a province that our table lacks becomes a new `State` row. Without a source nothing is read, loaded or answered otherwise. **Migration `cfg_geo.0002`** adds two empty tables.
- Geo: with such a source `resolve` knows "St. Croix" and "San Felipe de Puerto Plata", answers with `place.table == "place"` for what is no city, takes an island that is named as a bound, a beach only when no town or island is named, and a district only with its town. Among namesakes far apart a city or a large place wins over hamlets, and the name of a regency or a canton is not taken for a village of that name. Six queries at most, however many addresses. The admin lists the places, read only.
- `geo_attribution()`: the credit line for the geographic data that is loaded (GeoNames is CC BY 4.0, the installed dataset ODbL).

### Changed
- `urls(..., dictation=True)` beside a `ChatPolicy.provider` uses that connection, no longer the project's key; with `name="openai"` or `spend` it is unavailable.
- Geo: in `resolve` a town that is named after a place bounds the search too (30 km): "Old Mill, Lindow" is no Old Mill at the other end of the country. Of namesakes far apart a city wins over hamlets.

### Fixed
- A chat on an explicit `provider` without a proxy of its own read `HTTPS_PROXY` of the process and followed redirects, although the docs say that it never does. If such a chat reaches its provider only through a proxy, name it: `ChatProviderConfig(proxy_url=...)` or `DjangoConfig.egress`.

### Migrations
- `cfg_geo.0002_places`: two new tables, empty without a source.

## [2.4.292] - 2026-12-29

### Added
- **Dictation that finds the language by itself**: `ChatConfig(dictation=True)`, or `urls(..., dictation=True)` for a chat of your own, mounts `POST <chat mount>/dictation/`. It takes a recording of up to 60 seconds and answers `{"text", "language", "sure"}`. Off by default. It uses the project's OpenRouter key and only providers that keep nothing; the sound and the text are neither stored nor logged. Limits per day: 6 for a visitor, 40 for a signed-in person, 60 for an address (`ChatDictationConfig`). **Install `ffmpeg` on the server**: it refuses silence and long recordings before they are paid for; without it only the size is checked. The models are the task `dictate`.
- `GET <chat mount>/status/` also answers `dictation`: true when dictation is on and can work now.
- **Geo: `resolve(address, country)` gives the narrowest place that an address names, or says that it cannot tell.** `status` is `exact`, `one_of_several` (with `candidates`) or `none`, `reason` a short code; `place` has the row (`table` and `id`), name, kind, point and parents, `rest` the parts that were not understood. A likeness is never an answer, a province that is named bounds the search, namesakes count only when close to each other (10 km, 30 within one province), an unknown village in "..., Puntarenas" gets the province (when it is wide) with the town of that name first in `candidates`, and the country or its capital is never handed out as the place. `resolve_many(rows)` reads thousands of addresses with four queries at most. On today's tables, nothing to migrate.

### Changed
- `GeocodingService.geocode()` asks `resolve` whether an address is a town and nothing more, before it goes to Nominatim.

## [2.4.291] - 2026-12-29

### Fixed
- **`GeocodingService.geocode()` could answer a full address with the centre of an unrelated town**, marked `valid` and cached for 30 days: the local table gave the town that shared a word with it, and Nominatim was never asked. Now the table answers only an address that is a town ("Nassau", "Nassau, Bahamas") and only when one such town exists; everything else goes to Nominatim. Cached answers of that kind are passed over (`validation_reason` "local reference row"; a town from the table now says "local town"). **Look up again what you stored since:** points that stand exactly on a town of the table.

### Removed
- Arabic letters (the sign-in code, letters about the account, the reply to a lead of the Notion module), by the owner's decision. An account with `language = "ar"` gets English; nothing has to be changed in it. The direction of text for right-to-left languages stays.

## [2.4.290] - 2026-12-29

### Added
- **`ChatConfig(scope_threads_by_site=True)`**: one account on several sites of a project. A chat of the ready app belongs to the site it was begun on and is listed and opened there only; chats from before name no site and stay visible on all. Off by default. **Migration `cfg_chat.0011`** adds the column `site` with a database default, so the version before goes on writing. A project that kept the site in the thread's context fills it once: `UPDATE cfg_chat_thread SET site = context->>'site' WHERE site = '' AND context ? 'site'`.
- `thread_scope` takes a tuple: a new thread gets the first value, any of them is found.
- **`ChatService(thread_scope=)`**: one person in several parts of a host (projects, sites). `thread_scope(actor)` answers the columns, `{"project_id": 7}`, that a new thread gets and that listing, opening and claiming ask for; None finds nothing.
- `ActionLink` and `actions_payload(note=)` take a text per language: `label={"en": "Prices", "de": "Preise"}`, `href` too (widget-chat 0.1.109).
- **`manage.py db_rights`**: the database rights a role needs for our tables, for projects whose processes run under narrow roles. `cfg_knowledge.read`, `cfg_knowledge.write`, `django_cfg_mcp.calls`, `django_cfg_mcp.sign_in`; prints the GRANT statements, and `--check` says what a role lacks and ends with 1. An app of your own joins with a `rights.py`.

### Changed
- The letter about an empty AI account comes at the first refusal and then once a day, no longer every hour, and one more says "works again": when the model that was refused has answered and nothing was refused for an hour.

### Fixed
- A chat title written by a model keeps the provider preferences of the kind (`extra_body.provider`: `zdr`, `data_collection`). It sent the first exchange without them.

## [2.4.289] - 2026-12-29

### Added
- **A letter to the admins when the AI account is out of money**, at the moment a provider refuses: chat, `LLMClient`, embeddings, pictures, video, speech. To `admin_emails`, and to Telegram when it is configured, once an hour at most for all processes together (they share the cache). A spent daily budget of your own has a letter of its own, one a day. Nothing to switch on.
- `GET <chat mount>/status/` answers `{"available": bool}`: the widget (0.1.108) asks it when the chat opens. After a run that failed for good (no credit, a refused key, a retired model) it says no for ten minutes at most, and the first answer that works takes that back. It closes nothing: questions run as always.

- **Letters about the account in the person's language**, 18 of them, from the subject to the last line: sign-in codes paused, a new way to sign in connected, a sign-in from a new device, the address changed, the account on or off. They follow `user.language`, then the site's locale. A subject, stored copy or template of your own stays; the English subjects are plainer than before ("Your Acme account is active").

### Fixed
- The letter about a sign-in from a new device had a style sheet as its plain text, and always an English subject.
- OpenAI's "out of quota" (429 `insufficient_quota`) in an agent run counts as an empty account, not as a rate limit.

## [2.4.288] - 2026-12-29

### Added
- **An MCP server can sign with a key of its own**: `mcp.set_signing_key(key)`, or `signing_key` of the MCP config (50 characters or more). For a site whose MCP server is a process of its own on the internet: the web process and the MCP process share this key and each have their own `SECRET_KEY`, so the public one cannot sign the site's sessions. Without it nothing changes. Setting it ends the sign-ins made before. Check `django_cfg.E085` refuses a key equal to `SECRET_KEY`.
- MCP client registration takes 60 calls in 10 minutes from one address, then 429 with `Retry-After`.

## [2.4.287] - 2026-12-29

### Added
- Knowledge base: `undo_confirmation(document_id=, expected_revision_id=, expected_checked_at=)` takes the last `confirm_document` back; the check before it, or the approval, stands again. Migration `cfg_knowledge.0008`: two columns, only with the knowledge app.
- `KnowledgeConfig(admin=False)` leaves out the knowledge screens of the Django admin and their menu entry, for a project with screens of its own.

### Fixed
- **A card of a stored chat answer keeps its place in the text.** A part is stored with `text_offset`, how much of the text stood before it; the thread API, a followed answer and a replayed one go by it. Answers stored before stay as they were. Needs `@djangocfg/widget-chat` 0.1.107; an API with a serializer of its own passes `text_offset` on.

## [2.4.286] - 2026-12-29

### Added
- **Buttons under an assistant's answer**: `actions_payload(ActionLink(href=, label=), ..., note=)` in `agent.chat.objects`, up to three pages to go to. The words are the tool's, not the model's. Needs `@djangocfg/widget-chat` 0.1.106; an older one shows nothing for it.
- Knowledge base: `save_document(title=)`, by the rules of `description`: given, it wins over the front matter and the first heading. `create_collection(key=, title=)` for an access with `create=True`; a key that exists is a conflict, never the existing collection.
- The letter with the sign-in code in Indonesian (`id`), 18 languages now.

## [2.4.285] - 2026-12-28

### Fixed
- **A signed-in person's token opens all our views in a project without `openapi_client`.** There DRF's own defaults applied, which know sessions and passwords only, so connecting Google or GitHub, the settings of the second factor, connected programs, the setup code and payments answered 403 to everybody. A project that names its own `REST_FRAMEWORK` without a class for the token gets the warning `django_cfg.W082`.

### Changed
- **A person's API key no longer opens what decides how they sign in, or what gives access that lasts**: the second factor and its backup codes, connecting and disconnecting Google or GitHub, the setup code, the consent and the list of connected programs. Those take the person's own sign-in only, by token or session. A view of your own does the same with `authentication_classes = django_cfg.mixins.OWN_SIGN_IN`.
- In such a project DRF's `BasicAuthentication` is no longer a default for its own views: name it in `extra_authentication_classes` where a script signs in with a password. Session authentication stays. A request without credentials gets a 401 where it got a 403.
- MCP: a program that was connected with a setup code is listed by the name it gives in its first `initialize`, not as `curl/8.14.1`. A database role of its own for the MCP process needs `UPDATE (client_name)` on the table `django_cfg_mcp_mcpconnection` for that; without it the program works and the name stays empty.

## [2.4.284] - 2026-12-28

### Added
- Knowledge base, for a few pages that go whole into a prompt: `KnowledgeService.approved_documents(collection_id)` reads every published document with its text in one query; `save_document(description=)` takes the line that says what a document answers; `confirm_document(document_id=, expected_revision_id=)` stamps who read the same text again and when, with the reviewer's right.

### Changed
- **The letter with the sign-in code is written in all 17 languages**, in the language of the page that asked for the code. It was English only, and an account that existed got its stored language or none. The greeting by name is gone. A project's own catalogue entry or template still wins.
- **The knowledge base installs on plain PostgreSQL.** Only search by meaning needs pgvector: its vectors have a table and an app of their own, installed with `KnowledgeConfig(embedding=...)`. Run `migrate`. A database that has vectors keeps them: they are copied, and the old columns stay, so the version before still works on it.

### Fixed
- `nb` and `nn`, as browsers and phones name Norwegian, find `no` in every letter. They got English.
- Search by meaning in the knowledge base asked for a provider that keeps nothing and named one that does not offer it for this model, so a request could only be refused. It names Azure now. An embedding allocation approved for the old route has to be approved for this one.

## [2.4.283] - 2026-12-28

### Added
- **A letter to the owner when Google or GitHub is connected to their account from inside**: a new way in, so they hear of it at the account's own address. A project words it as `sign_in_connected`.

### Changed
- **Connecting Google or GitHub asks for no code within ten minutes of a sign-in that had one from the authenticator app.** It asked for the next one at once, and the one just used was refused. Any other session is asked as before, one that began with a backup code too.
- MCP: no way in reads the password hash of an account any more (OAuth token, setup code, API key, service account), so the database role of an MCP process needs no right to that column.

## [2.4.282] - 2026-12-28

### Added
- **A connected program can be disconnected** (`django_mcp`). Each connection by OAuth or with a setup code has a row that is looked at on every call: `GET cfg/mcp/connections/` lists the person's own, `DELETE cfg/mcp/connections/<id>/` ends one and leaves the others. The API key stays the only key. Run `migrate`: one new empty table.
- `oauth_grant_terms`: a function of the project judges each connection and may refuse it, give it a value and an end; a tool reads them with `current_grant()`.

### Changed
- A setup code from before "sign out everywhere" connects nobody any more. A consent that was given in the two minutes before the upgrade has to be given again.

## [2.4.281] - 2026-12-28

### Added
- `django_github`: `Repository.permissions`, what the owner of the token may do. `None` where GitHub did not say.

### Changed
- **GitHub sign-in uses PKCE, and gives its token back** once the person is read. An attempt that began before the upgrade still ends well.

### Fixed
- MCP: the limit of requests counts a person who signed in with OAuth by the account. It counted by address, so everybody behind one proxy shared one limit.

## [2.4.280] - 2026-12-28

### Added
- **Recordings of calls** (`django_llm.features.transcribe.recording`): `plan_recording(file)` finds the speech with `ffmpeg`, leaves silence out and cuts long talk in a pause; `transcribe_piece` asks for one piece and gives every sentence its time on the file's own clock; `merge_tracks` makes one dialogue of one track per person. Each piece has a stable `key`, so a job that runs twice pays once.
- `make_ask(private=True)` and `tasks.transcribe(..., private=True)`: only endpoints that keep nothing and train on nothing are asked. In `recording` this is the default, and there the project has to name who may get a recording: `Options(providers=("azure",))`.
- `make_ask(language=, names=)`: the language of the talk, and names to expect. `ChainEntry(timed=True)`: `Segment.utterances` with times. Task `transcribe_timed` in the model table.
- `Gap.code` and `TranscribeError.code` (`refused`, `rate_limited`, `no_credit` and so on) to show and to log; `Gap.detail` may quote the provider.

## [2.4.279] - 2026-12-28

### Changed
- The question that a form check asks each day before its lead leaves one line in the log and no traceback. A forged mark still leaves one.

## [2.4.278] - 2026-12-28

### Added
- **Four parts of a checked form that every project wrote by hand** (`django_form_check`): `SignedMark` for `IsAuthenticated | SignedMark`, where only an account may send the form; `CheckedThrottle` before a throttle class; `FormCheckRow` with `objects.without_checks()`; `person_or_check("user", name=...)` for the constraint.
- `FormCheck(enabled=False)`: the schedule sends nothing and `manage.py form_check` says `OFF` (state `off`, exit code 0). App and tables stay, so the switch needs no migration; an empty `form_checks` took them out. `--run` still sends one by hand.


### Added
- **`manage.py review_accounts open | look | reopen | off`**: the accounts of a store's reviewer, for the addresses in `TEST_ACCOUNTS__CODES`. `open` makes them, `look` tells whether each code would open its account now and why not (exit code 1), `off` ends the sessions. `reopen` makes anew only what a reviewer deleted, by hand or from a schedule (`accounts.services.review_accounts.reopen_deleted`). A reviewer sees for an hour that the account is gone. An account that a person uses is never turned into a shared one, and neither a code nor an address is printed.

### Changed
- An account that signs in with a fixed code opens no checkout and no payer's page with a live key: 403 `fixed_code_account`. Several people know such a code, and the card that one of them leaves would pay for the next. With a sandbox key nothing changes.

## [2.4.277] - 2026-12-28

### Added
- **A budget of rows for a visitor.** `OpenAPIClientConfig(drf_anonymous_rows_per_hour=5000)`: who is not signed in may read so many rows of lists in an hour, counted by address over all lists; then 429 `too_many_rows` with `Retry-After`. Off by default. `drf_anonymous_rows_watch_only` counts and logs without refusing, to find the number. A single record, a signed-in caller, a verified crawler and the site's own server are not counted; a visitor whom that server names in its signed header is, also when the server comes with a key of its own. `check` warns with `django_cfg.W081` when each process would count for itself.
- `check --deploy` names public records that count up with the table (`django_cfg.I082`): `/items/1/`, `/items/2/` and so on read all of it, past every limit of lists. A slug or a random id ends that.
- **A form check reaches the CRM too.** `hand_over(lead, check=row.form_check)`: for a lead that a form check sent, nothing is kept or sent; the worker of the real leads asks the receiver whether it would store it, and only "would store" is a proof. `django_leads.asking.report()` does the same for a project that calls `client.check()` itself.
- `form-checks-daily.py` in the shared practice: the browser half of the form checks for a list of sites, once a day. The browser runs in a container of its own that holds no secret and only asks for a signature.

### Changed
- Two pairs of system checks shared a number, so silencing one hid the other. A missing function of a form check is `django_cfg.E083` now (was `E082`, broken folders in `extensions/`), an MCP key from a public example `django_cfg.E084` (was `E080`, the user model of an extension). A project that silences `E080` or `E082` looks at which one it meant.

### Fixed
- **The queue monitor's alarm about failed jobs ends when the failures end.** It counted every failed job that RQ keeps, up to a year, so a hundred old ones held a queue at "critical" for good and hid a new trouble. It counts the last 24 hours now (`QueueHealthThresholds.failed_window_sec`); the message names both numbers, `failed_recent` and `failed_kept`.

## [2.4.276] - 2026-12-28

### Fixed
- **A process that starts under load answers its first requests at once.** Django builds its table of URL names on the first look-up and lets every thread that comes meanwhile build it too; the look-up of the admin's address did that for each of the first requests. Sixty at once stood for up to 11 seconds in half of the starts, where one alone took 0.15. One thread builds it now and the others wait for it.

## [2.4.275] - 2026-12-28

### Fixed
- **The alarm of an empty connection pool names the right place.** A pool below its maximum was said to have "all 6 of max 20 given out" while the database took no new connections. It says now "New database connections do not open", with the attempts and failures since the trouble began, and points to the database or its pooler. A pool that is really full keeps the text it had.
- **A burst of threads does not fail on the Redis cache any more.** `CacheConfig` gave redis-py's plain pool, which raises `MaxConnectionsError: Too many connections` at once when all 50 (`max_connections`) are in use. The next call waits for a free one now, a second at most. A longer wait of your own: `CacheConfig(connection_pool_kwargs={"timeout": 5})`; a project that writes its own `CACHES` or pool class keeps what it wrote.

## [2.4.274] - 2026-12-28

### Added
- `ChatKind.turn_note: (deps) -> str | None`: what is open on the person's screen now, in one line, with the id that a tool needs. It stands in front of the current message, in the model's request only.

### Fixed
- **The assistant answers about the page that is open, also after the person has moved.** A conversation about one page outweighed the instructions, which named the new one: "let's discuss this film" was answered with the film before. The subject or title of the open page stands in front of the message now. The stored text, the title, the transcript and the wire do not have it. The conformance kit checks it.
- **One error is one Telegram message for the project, not one for each process.** With Redis the web and worker processes share what the chat was told and count repeats together; eight of them sent eight messages at once, and each its own repeats every ten minutes. Without Redis, or while it is down, each process counts for itself as before.

## [2.4.273] - 2026-12-27

### Changed
- **A caller who is not signed in and has no key gets at most 100 rows at once** from a list with `DefaultPagination`, whatever `?page_size=` asks; it was 1000. **Who asks for more gets no error:** the answer is 200 with 100 rows, its `page_size` says 100 and `next_page` leads to the rest. So look for a sitemap, a build or a server-side page that asks for more without a key and reads one page only: it would miss the rest in silence. Back to one limit for all: `OpenAPIClientConfig(drf_anonymous_max_page_size=0)`. A key without a user counts as signed in, a smaller `max_page_size` of a project wins, and the size that a pagination class sets itself stays.

### Added
- **A lead can bring what the site knows about its visitor** (`django_leads`): `visit_of(request, said)` makes a typed `Visit` out of what the page's `readVisit()` said and what the request shows: place, device, first and last way in with the channel, pages, active time. It never raises. `Lead(visit=...)` travels only to a receiver with `LeadReceiver(visit=True)`; ask its operator first, an older receiver refuses the lead.
- `LeadReceiver(url=..., sent_elsewhere=True)` for a process that has no key on purpose, such as a web process whose worker alone sends: the table, the sweep and the admin are there, and the leads wait for the worker. A forgotten key still stops the start.
- `django_leads.client.check(body)` asks the receiver whether it would store a prepared lead, without storing it.
- `drf_anonymous_max_rows` (off by default): how deep such a caller may page; beyond it 400 `page_too_deep`. `DefaultPagination.get_max_page_size(request)` can be overridden.
- A browser error shows what led to it: the last pages and presses as a list in the admin, and `before` in the MCP tool's detail (`FrontendError.before`). They come from `BaseApp` with npm core 2.1.796.
- The example project's form check proves that the visit of a lead arrives, as a way of its own.
- The assistant is told the titles of the pages that the person opened before in this visit, when the widget sends them.

### Fixed
- **A paid click without utm was counted as organic search.** An ad with Google's or Microsoft's auto-tagging alone (`gclid`, `gbraid`, `wbraid`, `msclkid`) is `paid_search` now. Old rows stay as they are, so the share of paid visits in the statistics rises from the day of the update.

## [2.4.272] - 2026-12-27

### Added
- `link_not_allowed` carries the `email` that the provider has just verified, as `registration_closed` does, so that a sign-in page can fill it in for the code.
- The example project has a contact form whose way to a person is checked, `apps/contact` and the demo's `/contact` page: stored, mailed by a worker, proven by the mail server's answer. `DEMO__FORM_CHECK=true` turns the check on.
- `manage.py oauth_check --one-tap` asks each site from outside whether Google One Tap reaches Django there, and says what to mend. It signs nobody in.

### Fixed
- **A password of the configuration does not show in logs and errors.** A printed config showed `SECRET_KEY`, the client secret of Google and GitHub, and the password inside a database or Redis address; a typo beside a password printed the password; a failed database setting printed it in the error. The addresses are still shown, with `***` in place of the password. No type changed.
- The README of `django_form_check` advised to let a check skip the form's rate limit. A check that skips it stays green while the limit's cache is down and every visitor gets an error. **Run the limit for a check too and ignore only its refusal:** `return super().allow_request(request, view) or form_check.signed(request)`.
- `oauth_check` said "JavaScript origins: not needed" also with One Tap on. Without them the prompt never comes and nothing says why; it lists them now.

## [2.4.271] - 2026-12-27

### Security
- **If you copied the MCP settings of our example project, change the key now.** The example had an access key written in its code, `dev-key-test`, and anybody can read it on GitHub: a public server with that key opens its operator tools to everybody. The example now takes the key from `MCP__ACCESS_KEY`; without one a random key is made that nobody knows. A new key: `openssl rand -hex 32`.
- `check` refuses a production server with that key (`django_cfg.E080`) and warns about an MCP key of fewer than 16 characters (`django_cfg.W080`).

### Added
- `django_leads`: several receivers by name, `lead_receivers = {"north": LeadReceiver(...)}` with `hand_over(lead, to="north")` and `erase(key, to="north")`, for a project whose sites belong to different ones. A wrong name raises; one receiver that is down does not keep the leads of another. `lead_receiver` works as before. One additive migration where leads are on. The signals `lead_delivered` and `lead_parked` also pass `receiver`.
- `django_sitemap`: the README says how to start on a new domain: a few hundred good pages first, none without content, and one predicate for the sitemap and `noindex`.

### Changed
- `leads_deliver` leaves a receiver after three calls in a row without success; the rest is due again in the next run.

## [2.4.270] - 2026-12-27

### Security
- **Sign-in with Google and GitHub: an existing account is joined only when the provider vouches for the address.** Otherwise the person signs in with a code by email once and connects the provider in the settings; the packages say so already (`link_not_allowed`). Connections that exist go on as before. No migration.
- `manage.py oauth_joined_check [--ids]` counts the connections of providers that were made to an account that was there before. It only reads.

### Added
- `django_form_check`: mail and Telegram prove themselves. `with mail_result(form_check.answer(check, "mail"))` around any sending method of `DjangoEmailService` reports what the mail server said, from the thread that sent; `mail_result` works for any callback. `DjangoTelegram.send_message(..., trial=True)` sends silently and deletes the message once Telegram took it. `form_check.recipients()` turns the team's addresses into their plus form for a check.
- `django_form_check`: the half in a browser. `FormCheck(page=...)` and `manage.py form_check_browser` let a real browser (`form-check-browser.mjs` of the shared practice) fill the form in on the page: script, CSP and button are checked too. The server signs the exact body; the key never leaves it. One additive migration where form checks are on.

## [2.4.269] - 2026-12-27

### Added
- **Alerts by letter for a project without Telegram.** `alerts_by_email=True` sends the monitor's alerts to `admin_emails`: a new kind of server error at once, the same kind once an hour, at most six letters an hour for the whole project, and what was held back as a number in the next one. No stack, address or query string; no browser events. A dead mail server causes no further alert and holds up no request. `manage.py monitor_test_letter` sends a trial letter, `monitor_status` says which ways are on. Off by default.
- **`django_form_check`: does a site's form still bring its lead to a person?** `form_checks: list[FormCheck]` in the config sends one signed lead a day through the public address and follows it to the end: the endpoint, the row, the mail, the CRM, whatever the project names. Each way has to prove itself from the worker that did the work; silence is red after `wait_minutes`, and so is a check that does not run any more. The mark is an HMAC over run, time, path and body, counts once, and a wrong one is a 400 and never a lead; an endpoint that does not know the mark gets no lead at all. `manage.py form_check [--run] [--json]` answers with exit code 0, 1, or 2 for "not proven". Off by default; one table when it is on.
- **`django_leads`: how many leads wait, without reading the log.** `manage.py leads_deliver --status` (`--json` for a monitor, exit code 1 when one waits too long or was refused) and the same line above *Lead deliveries* in the admin: the number, the age of the oldest, the receiver's last answer. The alarm in the log says the number too.
- `Extension.enum_names()`: an extension names its closed lists for the API schema, so the project that lists it needs no `enum_name_overrides` of its own to generate clients. The project's names win.

### Changed
- An extension whose apps lie inside `django_cfg` keeps its own API client: its apps are left out of the combined `cfg` group and make no `cfg_<app>` groups. An app that an extension lists by its `AppConfig` path is recognised by its name too, so a group that names it does not mount its routes twice.

### Fixed
- An alarm of `django_leads` (a lead that waits too long or was refused) reaches `django_monitor` and so its Telegram alerts. The monitor took it for one of its own errors and left it in the log.
- **A project starts without the `[ai]` extra again.** `pip install django-cfg` alone ended in `ModuleNotFoundError: pydantic_ai` as soon as the URLs were loaded, since 2.2.102: the MCP agent's tools were imported with them. A test now starts a small project without the packages of any extra.

## [2.4.268] - 2026-12-27

### Added
- `django_leads`: hand the leads of a site to a CRM that runs elsewhere. `lead_receiver: LeadReceiver = LeadReceiver(url=..., key_id=..., secret=...)` in the config and `hand_over(Lead(...))` beside the saved row. It signs, repeats while the CRM is down, sends one lead once, and logs an error for a refused or late one. The signing client works alone too. Off by default; one new table when it is on.

## [2.4.267] - 2026-12-27

### Changed
- Transcription no longer asks `openai/gpt-audio-mini`, which its vendor ends on 2027-01-20. The next model in the chain takes its place. A chain of your own that names it needs the same change.
- An embedding request that is refused for good (wrong key, no credit, bad request) fails at once instead of being sent three times.

### Fixed
- `embed_quality()` and every `dimensions=` are honoured when only an OpenAI key is set. The setting was dropped, so the vector had 3072 numbers in place of 1536 and did not fit the column.

## [2.4.266] - 2026-12-27

### Added
- `extension_urlpatterns()`: only the routes of the installed extensions, for the URLconf of a process that must not serve django-cfg's own. When there are none, `check` fails.
- `python manage.py extensions` ends with a line that says whether `check` passes; `check_errors` in `--json`.
- `check` warns when two different MCP tools have one name (`django_cfg.W076`): only the last is served.

### Fixed
- The monitor no longer skips the errors of django-cfg's own apps (payments, accounts, mailer and the rest), nor those of a package whose name only starts with `django_cfg`. With Telegram alerts on you may see errors that were only in the log until now.
- An error that goes on sends one alert in ten minutes per process, with the number of repeats. It was one every minute.

### Security
- Alerts of the monitor carry no mail addresses, phone or card numbers, codes or tokens: they are replaced before the text is sent. The log keeps the full text. (`test_monitor_alert_text.py`)

## [2.4.265] - 2026-12-26

### Added
- `python manage.py new_address_codes` shows how many sign-in codes went today to addresses without an account; `--reset` opens the day again after its limit is reached.

### Security
- Fairer sharing of the daily limit on sign-in codes for new addresses. The log warns before it is reached.
- The limits on sign-in letters go by mailbox at every provider. Testers who sign up with many `+` addresses share one limit now, as they already did at Gmail.

### Fixed
- `otp_reset_throttle --email` works for every spelling of a Gmail address.

## [2.4.264] - 2026-12-26

### Added
- `python manage.py extensions` shows the installed extensions a project lists: version, the git commit for one taken from git, routes, migrations that would run, missing secrets. It changes nothing; `--json` for scripts.

## [2.4.263] - 2026-12-26

### Added
- `Extension.current_or_none()`: None when the project does not list the extension, for a package that also runs as a project of its own.

### Changed
- `EmbedError` starts with the reason; the host's output follows.

## [2.4.262] - 2026-12-26

### Upgrade notes
- **A broken extension in the project's `extensions/` folder now stops `check`** (`django_cfg.E082`), and with it the commands that run checks. Run `python manage.py check` before you deploy: it names the extension and the reason, for example the import error. Until now it was skipped with a log line, and the project ran without it. Counted as broken: an error in `__cfg__.py`, a URL module that does not import, a missing `requires`, a django-cfg older than `min_djangocfg_version`.

### Added
- **`DjangoConfig.extensions`: a part of a product installed as a Python package.** The package writes one `Extension` class with its apps, routes, middleware, jobs, client groups, secrets and typed settings; the project names it in its config. Only what is listed is on, and what is broken stops the start with its name and the reason. It keeps its own app labels, publishes only the routes it lists, under a path the project picks, and stays out of the admin until asked for. New, and not declared stable yet.
- `django_cfg.testing.embed.embed_extension()` proves in an empty project of its own process that an extension checks, migrates and publishes its routes.
- `django_cfg.E080`: the user model lacks what an extension uses. `django_cfg.E081` in `check --deploy`: an extension's secret is missing; a web process does not start without it.

## [2.4.261] - 2026-12-26

### Upgrade notes
- **The clean-ups of the accounts app run now in projects without a `low` queue.** If yours declares none, expired sign-in codes, sign-in states and refresh tokens have piled up; the first runs remove them. With `account_erase_after_days` set there, deleted accounts were not erased either; see the next line.
- **The nightly erasure of deleted accounts does not catch up by itself.** If more than 20 are overdue by more than a week (the job never ran, or the setting is new or shorter), it erases none and writes an error to the log. Look with `python manage.py erase_deleted_accounts --dry-run`, then run it once without `--dry-run`. It cannot be undone.

### Fixed
- **The four accounts clean-ups are on the `default` queue.** They were on `low`: without such a queue they never ran, and where `low` carries long work they waited behind it. A project that moved them by a subclass of its own can take that out.
- Generating the API schema no longer imports test runners of installed libraries. One of them, in `drf-nested-routers`, pointed `DJANGO_SETTINGS_MODULE` of the running process at its own settings.
- Expired refresh tokens are removed in batches, so a long first run keeps what it has done when it meets the job's time limit.

## [2.4.260] - 2026-12-25

### Security
- Outgoing requests of MCP sign-in have a total time limit, a size limit that counts before unpacking, and a rate limit per visitor (with `client_metadata_documents` on).
- The translator accepts only language codes as languages.

### Fixed
- Downloads of generated videos, and of images whose metadata is stripped, stop at their size limit.

## [2.4.259] - 2026-12-25

### Added
- **Analytics: the Countries table shows how many visits were used**, that is had a pointer, a key, a touch or scrolling. A country of robots has hundreds of visits and next to none of those.

### Fixed
- **Analytics stores the country of a visit.** The column, the report and the table were there, and nothing filled them. It comes from Cloudflare or a GeoIP database, as `request.geo` does; earlier visits stay without one.

## [2.4.258] - 2026-12-25

### Added
- **The answer to a right sign-in code says whether the account is new** (`is_new_user`), as the provider sign-in already did. The browser client makes the event `sign_up` of it.
- `django_cfg.E073`, also in `payments_doctor`: a Stripe key or webhook secret that cannot be one, such as a secret pasted twice. It was counted as fine, and every event would have been refused. The message tells the place and the length, never the value.

### Fixed
- **The letter with a sign-in code to an address without an account** says that no account is made if nobody types the code, and no longer greets with "Hi ,". The template gets `is_new_user`; a template of your own can use it.
- An account with a fixed sign-in code (`test_accounts`) cannot show or renew its API key (403): the key would go on working after the code is changed.

## [2.4.257] - 2026-12-25

### Added
- `django_cfg.W075` in `check --deploy`: names the API views of the project that say nothing about permissions while the default lets everybody in. Set `permission_classes` on each, `[AllowAny]` where it is meant to be public.

### Security
- An uploaded HTML, XML or SVG file that Django serves from `MEDIA_URL` shows, but none of its scripts run.
- Signing out everywhere also ends a second-factor challenge that waits for its code.
- **Rows of sign-in codes are read-only in the admin, and groups belong to superusers.** Staff with a change permission for either could give themselves the rights of others.
- **MCP:** columns that are secret by their name (`password`, `token`, `secret`, ...) are never told, also where the project did not hide them; relations are followed only by the names a model shows; `get_user_info` obeys `hidden_fields`.
- **The opt-in `raw_sql` tool** reads only tables of exposed models without a hidden or secret column, calls only known functions, takes a parameter only where the server sees one, and runs in a read-only transaction that is always rolled back.
- Hand-written HTML in an admin column cannot lay itself over the page.
- `send_admin_notification` sends what others wrote as text.

### Fixed
- **Chat:** pictures over 40 megapixels are refused at upload, and pictures and PDFs are read in a thread: one of them could take gigabytes and hold up everybody.
- Realtime: a socket goes on checking its rights after the database was away for a moment.
- An image edit that the model refused is booked, since it is paid.

## [2.4.256] - 2026-12-24

### Fixed
- **`GET /cfg/mcp/info/` and the listings of MCP profiles answer again.** In 2.4.255 each request ended in a 500: the rate limit asked the view for its profile in a way only the JSON-RPC view knew. The MCP endpoint itself was not affected.

## [2.4.255] - 2026-12-24

**A security release: update now.** It is the outcome of a review of the whole framework. No migration.

### Security
- **Sign-in by email code:** the limits on tries now count for the account. Until you can update, set `OTP_CODE_LENGTH = 6`.
- **A staff member who may change users can no longer make themself a superuser.** Only a superuser changes roles, and only a superuser edits, deletes or restores staff accounts.
- **Bulk actions in the admin check a permission.** An `ActionConfig` without `permissions` was open to everybody who could see the list, also switching off a superuser's second factor. It now asks for the right to change the model. `permissions=[]` keeps it open on purpose.
- **The browsable API pages** are hardened. Until you can update, set `drf_enable_browsable_api=False` in the API configuration.
- **The operator's agent (`/cfg/mcp/agent/stream/`, `/history/`) is for superusers**, with the second factor where the admin requires it; before, any Django session was enough. The model is the project's, never the request's.
- **MCP database tools check every field name.** Hidden and secret fields cannot be grouped, ordered or filtered by, relations lead only to exposed models, and `distribution` no longer puts its field into SQL as it came.
- **What strangers write is text in Telegram.** No link or markup of theirs reaches an alert, and a message that Telegram cannot parse goes out as plain text instead of being lost. In `send_*` messages the bare tags `<b> <i> <u> <s> <code> <pre> <blockquote>` still work; for a link use `links=`.
- **Second factor:** wrong authenticator codes count over all challenges (10, then 15 minutes; `TOTP_MAX_VERIFY_ATTEMPTS`); HTTP Basic refuses an account that has a second factor; `TwoFactorMiddleware` also sees users with a JWT.
- **GitHub without a proved address:** the placeholder address holds the account's id, so a login taken over by somebody else opens no old account.
- **HTML from a display method in the admin is cleaned** (`nh3`, new dependency): scripts, `on...` handlers and `javascript:` go, other markup stays. `format_html` is untouched.
- Names that begin with `=` stay text in an exported spreadsheet.

### Fixed
- **Chat:** one message gets at most three model runs; cancelling and sending again counted in no quota.
- **Limits for public addresses:** analytics takes 64 KB a request, 4 KB of `props` an event and 120 requests a minute for one address; geo takes 120 requests a minute, 20 for geocoding, and a radius up to 500 km.
- A profile's own MCP `rate_limit` counts. **A public profile left at its default now gets 20 requests a minute**; before, the operator's 100 applied.
- A free trial is given for the first subscription only.
- `/healthz/ready` answers without a second of waiting and names the kind of an error, not its text.
- `django_cfg.W074` also warns when test mode stands on a public address.

## [2.4.254] - 2026-12-24

### Added
- **Signing in only, with Google and GitHub too**: `existing_only: true` in the provider callback. A new person gets `403 registration_closed` and no account; a member signs in as before, also when the provider is connected for the first time. Without the field nothing changes.

### Changed
- A right guess of the code for an address without an account counts as a wrong try, like every other.

## [2.4.253] - 2026-12-24

### Added
- **A client that only signs in**: `existing_only: true` in `POST /cfg/accounts/otp/request/`. An address without an account gets no email and no account, and the answer does not tell. For a phone app without registration beside a website that has one. Without the field nothing changes. Google, GitHub and One Tap are not covered.

### Fixed
- **Made-up browser errors can no longer fill the table or the chat.** Anybody can post to `/cfg/monitor/ingest/`, as browsers must, and chooses the fingerprint; one address could add hundreds of thousands of rows a day. New rows are now limited to 200 a day for one address and 2000 for all; a repeat of a known error is always counted. In Telegram, at most five new browser errors a minute get a message of their own, the others come in the next batch; server errors go first and at once.

## [2.4.252] - 2026-12-24

### Security
- **An account marked `is_test_account` could be opened with any code.** Its sign-in code was never compared, so whoever knew the address of such an account could sign in as it. Affected: every earlier version with the mark, and only projects where a regular active account has it. Staff and superusers were never affected. **Until you update, untick "Is test account"** on every account (`CustomUser.objects.filter(is_test_account=True)`), and end their sessions with `manage.py logout_all --email <address>`. From this version on the code is always compared.

### Added
- **A fixed code for a store's reviewer**: `TEST_ACCOUNTS__CODES=review@example.com=482917,...`, one for each account, never for staff. Wrong codes count as for everybody. Nobody can add an authenticator or a sign-in provider to such an account. **A marked account without a code there now signs in like every other**, with a code from its mail.
- `django_cfg.W073`: a fixed code of another length than the project's codes. `django_cfg.W074`: development mode on a public address, where regular accounts sign in without the code from their mail.

## [2.4.251] - 2026-12-24

### Added
- **Take in subscriptions you sold before.** `subscriptions.services.adopt(owner, "sub_...")` brings a subscription that your own code or Stripe's dashboard made into the payments application. Nothing changes at Stripe, a repeat does no harm, and one that belongs to somebody else is refused. The docs have a safe order for a project that already takes money.

### Changed
- **Payments were tried in Stripe's test mode**, and no defect was found: a purchase on Stripe's page, renewals, a failing card, refunds, a dispute, a deleted account, real events twice and out of order. Events sent by Stripe itself to a deployed address and live payments are still to be tried. The trial is `tests/payments/test_stripe_trial.py`.
- A subscription of a deleted owner that already ended at the payer is only recorded, not ended once more.

## [2.4.250] - 2026-12-24

### Added
- **Subscriptions.** Payments now sell subscriptions as well as one-time payments, with Stripe as the default payer: the payment page, changes, cancelling, the payer's portal, invoices, and deleted accounts that must stop paying. **Not yet tried with a real Stripe account**, only with Stripe's own library and made-up answers: go through a purchase in Stripe's test mode before you take money. A project writes one class, `PaymentsConfig(handler=...)`: what a code costs, and what an owner who pays gets. `sync_subscriptions(owner, live)` always receives the whole list of what counts now.
- **An event can no longer lose a payment.** It is stored first, then the payer is asked for the state as it is now, so repeats and a wrong order do no harm. Your code runs in the transaction that records the payment: if it fails, nothing is recorded and the event is tried again. A daily job compares everything with the payer and repairs what an event did not tell.
- **`FakePayer` for tests**: `payer.buy(user, "price_...")` goes the whole way without keys, network or the Stripe SDK.

### Changed
- **Breaking: the payments application is rebuilt.** It is one super application (`cfg_payments`) with three parts: `gateway`, `charges` and `subscriptions`, each with new tables and migrations. The old `Payment` and `PaymentEvent` tables are not moved: if you have them, move them to another PostgreSQL schema before `migrate` (three statements in the docs, "Coming from an earlier version"). `fulfillment_hook`, `owner_resolver` and `dunning_mailer` became methods of the handler; `stripe_secret_key` and its neighbours moved into `stripe=StripeConfig(...)`, with the same `STRIPE__*` variables. `payments_reconcile` and `payments_replay_webhook` are gone: the jobs do their work. The npm package `@djangocfg/payments` is unchanged.

### Security
- **The browser can no longer name the amount of a payment.** `POST /cfg/payments/checkout/` accepted `amount` from the request; it now takes a code, and the price comes from your handler.

## [2.4.249] - 2026-12-24

### Added
- **`GET /cfg/visitor/` tells a page where its visitor is**, so a map can open on their city: country, region, city, time zone and rounded coordinates, as far as `visitor_geo.level` allows. Off by default: `VisitorGeoConfig(endpoint=True)`. Public, limited to 60 requests a minute for one address, never cached; nothing is stored. Unknown stays empty. City and coordinates need `level="city"` and Cloudflare's "Add visitor location headers". `@djangocfg/api` 2.1.783 has the client and `useVisitorPlace()`. `django_cfg.W069` when it is on with `level="off"`.

### Fixed
- **"Open Gmail" on the sign-in page opens the right mailbox and finds a code that went to spam.** The link named our own sending address as the Google account, so with several accounts Gmail opened the first one; it now names the person's address. The search covers Spam and Trash too, and only the last day.

## [2.4.248] - 2026-12-24

### Fixed
- **Image generation and image editing keep working after 28 December.** The router withdraws `google/gemini-3.1-flash-image-preview` and `google/gemini-3-pro-image-preview` that day; they were our `balanced` and `best`/`premium` models, and so the defaults of `ImageGenClient` and `ImageEditClient`. The defaults are now the released names, `google/gemini-3.1-flash-image` and `google/gemini-3-pro-image`: same models, same prices. **If your project names a `-preview` image model itself, change it too.**
- Google's image models named `nano-banana` are asked the way Google's other image models are.

## [2.4.247] - 2026-12-24

### Added
- **The address of a deleted account can go for good**: `account_erase_after_days: int | None` (default `None`: as before, it stays). After that many days a daily job makes the address and the username random and clears the mail log, sign-in codes, activity, provider links, second factor and the admin's history of that account; the deletion can no longer be undone. A new account of the same person is not touched. `user_erased` lets a project clear its own tables in the same transaction. `manage.py erase_deleted_accounts --dry-run` shows who is due: look before you switch it on, accounts deleted long ago go on the first run. No migration.
- **The chat links only to pages that exist, and knows the facts of the open page.** The widget (0.1.99) sends the site's list of pages (`useSession({ sitePages })`) and what the page declares in `data-ai-context`; the model is told both, as data. Facts give way to a tool or the knowledge base, and no price is agreed on them alone. No change on the server side of a project.
- `raw_context_in(answer, context)` in `agent.chat.page`: finds raw JSON, an id or a reserved key of the context in an answer, for a project's own checks of a live model.
- `ServiceConformance` fails for a kind whose `build_instructions` puts the context into the prompt as JSON: models then show that JSON to people. Say it in words.

## [2.4.246] - 2026-12-24

### Fixed
- **A chat tool that needs a person's approval no longer runs without one.** `ToolMeta(requires_approval=True)` had no effect in a chat kind: the tool ran. `Tool(requires_approval=True)` ended the answer in an error. Now the call is refused, the model is told, the answer goes on, and the log names the tool once. **If a chat of yours relies on such a tool, it stops running there**: let it prepare the action and send a card whose button does it.
- **A failure while the files of a message are read no longer breaks the connection without a word.** Files are read inside the running answer: the person gets the first frame at once, Stop works, the answer's time limit counts, and a failure ends in one error frame. Several files are read side by side.
- A file that could not be read is a step of the answer's trace (`attachment_unreadable`), and the model is asked to say so.

### Added
- **Who may write in a chat.** `ChatPolicy(admit=...)`, or `ChatConfig(admit="apps.billing.chat.admit")` for the ready chat: `(actor, thread, now)`, raise `Forbidden` or return `False` and the send is answered 403 `forbidden` before a model is asked, a file taken or a message counted. Asked on every send, a retry too. It stands beside `check_quota` (how often) and leaves the built-in daily cap in place.
- `ServiceConformance` fails for a kind with a tool that needs a person's approval.

### Changed
- A permission class that refuses a signed-in account answers `code: "forbidden"` instead of `"unauthorized"` (still 403). `@djangocfg/widget-chat` 0.1.98 has words for it; an older one says that something went wrong.
- `KindLimits.timeout_s` (90 s) now covers reading the files of a message too. A chat that takes large files or long recordings may want a longer one.

## [2.4.245] - 2026-12-23

### Fixed
- A failed `@changes_data` tool that returns its result through `untrusted(...)`, or as a `BaseTool` result, now gets its "Not done" line. In 2.4.244 only a bare dict or JSON was read, so such a failure passed for a success, and the line never came. No change is needed in a project.

## [2.4.244] - 2026-12-23

### Added
- **An action that failed is never left standing as done.** Mark a chat tool that sends, books or saves with `@changes_data(label="Viewing request")` (`agent.capabilities`). When it fails, the model is told at once to say so, and the answer gets the line "Not done: Viewing request" whatever the model wrote (payload `not_done`, drawn by `@djangocfg/widget-chat` 0.1.97). Tools whose `ToolMeta` category changes something count without the mark. A failure is an exception, bad arguments, a call over the limit, `{"error": ...}` or `{"ok": false}`; plain text is a success. After a timeout or a broken connection the line says "Not certain whether it was done", since the send may have gone out. Waiting for the person (`{"waiting": true}`, `ModelRetry`, a refused approval) gives no line, and a later success of the same tool settles it.

## [2.4.243] - 2026-12-23

### Fixed
- **More tool calls than an answer may make no longer end it in an error.** A model that asked for twelve searches at once under `KindLimits(tool_calls_limit=5)` got none of them; the person read "try again", and the same question failed every time. Now the first five run, the others come back as "not run", and the model answers with what it has. It is told how many were left out and to say so, so that five of twelve do not read as the whole list.
- After `tool_calls_soft` the tools stay in the request and may not be called (`tool_choice: none`), and the model is told to answer. They used to vanish from it, and one model then wrote its next tool call into the answer as text. Paid runs (`ChatConfig.spend`) are unchanged.

### Changed
- In the test kit `ScriptedModel.tools_offered` lists the tools a request may call: `[]` where `tool_choice` forbids them. Tests of the soft limit go on as they are.

## [2.4.242] - 2026-12-23

**The same `daily_budget_usd` lets more chat calls through from this version on, because each now counts what it costs and not one cent. If you raised a budget or lowered `unpriced_call_usd` because chats spent it too fast, set it back.**

### Fixed
- **A chat no longer spends `daily_budget_usd` many times too fast.** Every model request of an agent was booked as a call of unknown cost, one cent (`unpriced_call_usd`), whatever it had cost: an answer with three tool calls took four cents from the day. Requests are now booked at the catalogue's price for their tokens. A call without a price is said in the log once a day.
- **A send on a spent day was a server error (500).** It is now `503 unavailable` with `Retry-After` until 00:00 UTC, before anything is stored. In the middle of an answer the error is `unavailable` and `retryable: false`: the same question would get the same refusal. The same for a paused purpose, an unpaid or refused provider account and a retired model.

## [2.4.241] - 2026-12-23

### Changed
- **A chat answer whose server was killed is closed within about 15 seconds, not 150.** The person is told and can ask again at once; the next question is no longer refused as busy. The writing process leaves a sign of life on Django's cache; it needs a shared cache that outlives the workers, such as Redis, else the old limit applies. A tool that blocks the event loop or a cache that restarts does not end a living answer. No migration.
- **A long conversation is given to the model up to 60 000 characters**, tool calls included, beside the 20 messages: the oldest are left out first. Set `ChatKind.history_chars` or `ChatConfig.history_chars`; `None` is the old behaviour.

### Fixed
- **A chat that saves what a person says about themselves (`learn_user`) no longer claims a change that did not happen.** The tool answered "Noted." whatever it did, and a model told a person that their phone was replaced while the old one stayed. It now says which fields are right and which were not saved, never a value.
- A message with only a phone number could end in an empty answer and an error: the tool now asks for an answer after the call.

## [2.4.240] - 2026-12-23

### Changed
- **A chat agent that goes round in circles is stopped: a change of behaviour, on for every chat kind.** To keep the old behaviour: `KindLimits(detect_loops=False)`. The same tool call with the same result three times, two calls in turn, or a passage repeated in one response: the model is told so and answers. The last request a limit allows is now the answer; before, the run ended in an error and the person got nothing. Everything is counted within one answer: the same question asked again later gets its lookup again. Paid runs (`ChatConfig.spend`) are unchanged. Done by Pydantic AI Harness (`DetectLoops`, `WrapUpAtLimits`); the trace shows a `loop_detected` step. Tested with a scripted model only: try a question whose search finds nothing with your own model first.

### Added
- `ChatConfig.user_daily_token_budget`: tokens one signed-in person may use per day, so that one person cannot use up `daily_token_budget` of the whole site. Off by default.
- **Sign out on all other devices.** `POST /cfg/accounts/token/sign-out-others/` ends every other session of a person (browsers, phones, connected MCP clients, admin sessions of staff) and answers with a new token pair for the device it came from. API keys stay. The button is in Settings of `@djangocfg/layouts` 2.1.774. Until now only `manage.py logout_all --email` could do it, and it ended this device too.

### Fixed
- An entry in the account's activity without a user agent was lost with an error in the log.

## [2.4.239] - 2026-12-23

### Fixed
- **A lead no longer lands in Notion twice.** After a timeout or a 5xx the next attempt first asks Notion for the page, now by default. No answer is not taken for "there is none": nothing is created, and it asks again later. Several pages for one lead: the oldest is kept. An integration that may not read creates the page as before; `lookup_before_retry=True` never creates without an answer, `False` never asks. A lead that is given up after about an hour is told in Telegram now, one message an hour with the number of such leads.
- **A public API schema no longer shows another group's operations.** Two `OpenAPIGroupConfig` groups over one app, told apart by `tags`, served the same schema page: paths, descriptions and field names of the private group stood in the public one. No data was readable. The page now has the same cut as the generated clients.
- **Queue status and health checks change nothing in Redis.** RQ cleans up while it counts: looking at a queue could fail an abandoned job, run its failure callback and forget workers. That is left to the workers' own maintenance.

### Added
- `OpenAPIGroupConfig.schema_auth_required`: close the schema, Swagger and ReDoc pages of a group whose API stays open. Not set, they follow `auth_required`.
- `manage.py check` warns when the schema page of a public OpenAPI group shows a private group's operations: both take the same app, and the public one has no `tags` (`django_cfg.W068`).

### Upgrade notes
- A public and a private group over one app: the public one needs its `tags`, without them its page still shows every operation of the app. `manage.py check` tells you (`django_cfg.W068`).
- `lookup_before_retry` was `False` when not set and is `None` now: set `False` to keep the old way.

## [2.4.238] - 2026-12-23

### Fixed
- **A Telegram message that is too long arrives.** Telegram refuses a text over 4096 characters and a caption over 1024, and the whole message was lost, long error reports first. Now the middle is cut out, the start and the last lines stay, and the text goes out without markup. `send_message(..., long_as_file=True)` sends it whole as `message.txt`.

## [2.4.237] - 2026-12-23

### Added
- **The chat puts the profile right.** A signed-in person who tells the assistant their name, or writes in another language than their profile says, has it saved at once, without a question. Also last name, company and job; a phone only where there is none; the email never. Only words from the person's own messages count, so a page or a document cannot rename anybody. On by default in every chat kind: `ChatKind(learn_user=False)`, `ChatConfig(learn_user=False)`; off by itself where `about_user=False`. Every change stands in the account's activity with the old and the new value; deleting the account empties it. Paid chats do not have it.

### Changed
- The chat no longer tells the model whether the account has an email: people sign in by email, so it said nothing. Name `has_email` in `about_user` to have it back.

### Upgrade notes
- **Privacy page:** what people tell the chat about themselves is now kept in their profile. Say so, or set `learn_user=False`. A project with `about_user=False` has nothing to do.
- A test of yours that compares the exact list of tools of a chat kind sees one more, `remember_about_user`.

## [2.4.236] - 2026-12-23

### Added
- `manage.py check` tells a project whose config has no `jwt` which lifetimes apply (`django_cfg.I067`): SimpleJWT's own, 5 minutes for the access token and a new sign-in after 1 day. With `jwt = JWTConfig()` it is a year. Information only: nothing changes, and it is gone once `jwt` is set, long or short.

## [2.4.235] - 2026-12-23

### Changed
- **Redis is down: sign-in no longer answers 500.** Google and GitHub sign people in as usual: only their rate limit needs the cache, and it steps aside. The email code and password steps answer 503 `sign_in_unavailable` with `Retry-After`: the limits on guessing live in the cache, and without them nobody may try, not even with the right code. Connecting a provider in Settings stays closed too. Open sessions were never touched.
- One log line and one Telegram message per half hour about the outage, instead of an error for every person who tries.

## [2.4.234] - 2026-12-23

### Changed
- **Closed registration: a sign-in with Google or GitHub is refused with its own code, `registration_closed`** (403), and the answer to that person has `email`, the address the provider has just proved. It was `link_not_allowed`, and the page then advised an email code that is never sent. The email code path stays silent, as before.

### Added
- `select_account` in the body of `oauth/<provider>/authorize/`: GitHub then asks which account to use (Google always does).

### Upgrade notes
- Only with `RegistrationConfig(mode="closed")`: code of your own that looks for `link_not_allowed` to find a closed registration must look for `registration_closed`. The new sign-in page comes with npm 2.1.771; an older one shows its general sentence and a retry.

## [2.4.233] - 2026-12-23

### Security
- **`asgiref>=3.12.1` is required, 3.14.0 recommended.** With one before 3.12 a visitor who leaves at an unlucky moment can stop a whole ASGI process: it answers nobody until it is restarted. A bare Django died after 240 aborted requests. An old lock file keeps the old version, so on any django-cfg version run `uv lock --upgrade-package asgiref` now. 3.12 and 3.13 do not hang, but log "CurrentThreadExecutor already quit or is broken" for one or two of a hundred aborted requests; 3.14.0 does not: none in 162,000. It came out on 15 December 2026, so it is not the minimum: if it gives you trouble, `uv lock --upgrade-package "asgiref==3.13.0"` goes back.

### Changed
- **Geo: a reload no longer makes doubles.** `geo_populate --force` puts right the places that are in the table and adds nothing to a country that has rows. `--add-new` adds the really new ones, never a double of a city that is here. An id that names another place now is left alone, and `is_active` is never changed.

### Added
- **A short access token with a long session**, off by default: `JWTConfig(access_token_lifetime_minutes=60, refresh_rotation_days=30, refresh_reuse_grace_seconds=60)`. The refresh token is swapped once a month instead of at every renewal, and a lost answer is given again for a minute, so nobody is signed out by a tunnel. A copied access token is dead within the hour after a sign-out. It needs `@djangocfg/api` 2.1.768 (`auth.freshToken()` for requests of your own). The checklist before you switch is in the docs, JWT Configuration.
- `ChatConfig.request_desk`: a dotted path to your own `RequestDesk`. The ready chat sends the requests from its cards there, also without `handoff`. Until now this needed your own mount of the chat routes.
- **`modules/django_github`:** a typed client that reads GitHub: repository by name or id, files, readme, latest release, search, many repositories at once. "Not found", "rate limited" and "not answering" are different errors. `FakeGitHub` for tests; `owner_id` in `add()` and `rename()` plays a repository, or its name, going to another account.
- **Public ids of users.** `public_id` (a random UUID) and `short_code` (five characters to read to support), in the profile API and the admin, where search finds both. For display only: never sign in, grant a right or accept a claim by them.
- `geo_populate --check` shows per country what is moved, renamed, new, doubling a city here, or not in the data any more. It writes nothing.
- A warning at `migrate` (`cfg_geo.W001`) when cities stand more than 1 km from the installed data. About one second for the full data set.

### Upgrade notes
- `django_cfg_accounts 0038` adds one empty table for swapped refresh tokens. Without the new settings nothing is written to it.
- `python manage.py migrate`: `django_cfg_accounts 0036` adds the two columns, `0037` fills existing users in batches of 1,000. Users made by `bulk_create`, or by the previous version during the deploy, get theirs at the next `save()`. A project with its own user table of many rows runs `0037` outside its busy hours.
- `public_id` and `short_code` are now visible in the profile API. A project that shows them to other people has to say so on its privacy page.
- **Sign-out** (npm released together with this version). In the browser the request that revokes the refresh token could be cut, so the token lived on: with `jwt = JWTConfig()` 365 days, and rotation gives a new year at each use. Without a `jwt` field in your config SimpleJWT's own values apply: one day, no rotation. To end what is left of earlier sign-outs, run `manage.py logout_all` once (`--email` for one person, `--dry-run` to count); everybody signs in again.
- Know what an ordinary sign-out ends: the refresh token of that browser. A copied access token works until it expires: a year with `JWTConfig()`, 5 minutes without a `jwt` field. `manage.py logout_all` ends both kinds at once, for one person or for all; there is no "sign out everywhere" button for the person yet. `JWTConfig.short_lived()` makes access tokens short.
- Code that calls `GeoDataLoader().populate_database(force=True)` to add new cities to a filled country must pass `add_new=True`.

## [2.4.232] - 2026-12-22

### Added
- **The assistant writes a request, the person sends it with one press.** `ChatHandoffConfig.from_account=True`: a signed-in person sees the finished text on a card with Send, and it goes with the contact of their account. Visitors keep the form. A kind of your own takes `chat.request.RequestDesk` with your storage, your object on the card and your refusals. Off by default; needs `@djangocfg/widget-chat` 0.1.90.
- `closes_answer`: mark a chat tool that only draws a card, and the model does not write the same answer twice. `request_human` has it.
- `email.welcome_text_only`.

### Changed
- A sign-in provider that is not configured answers 404 instead of 503, with the same `oauth_disabled` code. Anybody could call it and fill the log and the monitor with errors.
- **The welcome letter is the designed one.** It went out as plain text in every project, whatever template the project had. The plain text stays inside as the second part. `email.welcome_text_only = True` brings the old look back.
- **The chat tells the model who it talks to:** first name, language, month of joining, and whether the account has an email and a phone (yes or no). Never the email, the phone, the surname, ids or roles. A visitor is one line. `about_user` on `ChatKind` and `ChatConfig` takes fewer facts, `False`, and on a kind a function of the project's own.
- `TelegramConfig.disable_notification` and `disable_web_page_preview` reach Telegram; before they did nothing.

### Security
- **No token of a sign-in provider is stored.** GitHub's was kept as plain text although nothing read it after the sign-in. Deleting an account now also clears the name, email and avatar the provider gave.

### Removed
- A second copy of the `telegram_bot` command inside `modules/django_telegram`, which Django never found.

### Upgrade notes
- `python manage.py migrate`: `django_cfg_accounts 0035` erases stored provider tokens for good, and the provider's name, email and avatar of accounts deleted earlier. The columns stay, so the previous version runs on it. Signing in goes by the provider's user id and keeps working. Code of yours that reads `OAuthConnection.access_token` gets an empty string.
- Take a database dump before this migration. That dump and every older one keep the tokens until they expire. So with GitHub sign-in, revoke them once **after** the upgrade: GitHub, the OAuth app's settings, "Revoke all user tokens". Nobody is signed out of your site.
- **People will receive a different welcome letter.** Look at it first: `manage.py send_welcome_email you@example.com`. The packaged one is in English; your own `emails/welcome*` template is used as before, now with its HTML.
- **Privacy page:** with a chat, the provider of your chat model now learns a signed-in person's first name, language, month of joining and whether they have an email and a phone. Say so on your privacy page, or set `about_user=False`.
- The request card (`from_account`) needs `@djangocfg/widget-chat` 0.1.90, published with npm 2.1.766.
- **Geo:** do not run `geo_populate --force` over all countries on tables filled before 2.4.172. The outer data set changed ids since, so the reload adds cities under new ids beside the old ones. A comparison before the reload comes in a later version.

## [2.4.231] - 2026-12-22

### Security
- **A sign-in code could be guessed patiently.** A lockout after 5 wrong codes still allowed 100 guesses a day for one address: with 4 digits about 1 % a day, 26 % in a month. Now at most 15 wrong codes a day per address (`OTP_DAILY_WRONG_TRIES`), across codes, lockouts and sign-ins, also for parallel requests. Then no code is accepted or sent for the rest of the 24 hours, and the account's owner gets one letter. Other ways to sign in keep working. **The price:** a stranger can ask for a code in somebody's name and use the day up with 15 wrong ones; asking alone uses up nothing. That person stays signed in where they are, can sign in with Google, GitHub or a password if the project offers it, and otherwise an operator ends the pause (`manage.py otp_reset_throttle --email <email>`). Without help it ends 24 hours after the first wrong code. **If the mail code is your only way in, tell your operators the command before you upgrade,** and consider six digits with a higher `OTP_DAILY_WRONG_TRIES`.
- **A required second factor was not required.** With `TwoFactorConfig(enforcement="required")` or `"admin_only"` a person without one still got full tokens, by code, password and provider. Now such a sign-in answers `requires_2fa_setup` with a `setup_session_id` that can only set a factor up (`/cfg/totp/setup/required/`, `/confirm/`); tokens come with the first right code. A session from before ends at its next refresh, and so does one whose factor was switched off.

### Added
- `TwoFactorConfig.required_since`: accounts older than this date get `grace_period_days` from it to set a factor up, later ones none. Without it there is no grace.
- An ERROR in the log when an address has used up its wrong codes of the day, and `manage.py otp_reset_throttle --email <email>` ends that pause too.
- `OTP_CODE_LENGTH = 6` for six-digit sign-in codes; default 4. The code request answers `code_length`, verify takes both lengths.

### Upgrade notes
- **With `required` or `admin_only`, update `@djangocfg/api` and `@djangocfg/layouts` first** (2.1.764 or later). An older sign-in form cannot show the setup step, so people without a second factor could not sign in. The same order holds for `OTP_CODE_LENGTH = 6`.
- `python manage.py migrate`: `django_cfg_accounts 0034` widens the code column. 2.4.230 was run on the migrated table and signs in as before. To go back, change the image only; a six-digit code sent before that is refused, a new one works.
- Own code that ends a sign-in: call `accounts.services.sign_in.sign_in`, not `RefreshToken.for_user`.

## [2.4.230] - 2026-12-22

**Two faults that give no error of their own: a site that stops answering, and mail that is never sent.**

### Security
- **Every sign-in code cost two database connections for good, every other mail one.** The threads that send them ended without giving their connections back. With a pool the process stops answering after a few of them, and anybody can ask for codes: a pool of 6 needed three. Measured on 2.4.107, 2.4.112, 2.4.113 and 2.4.229: 10 codes lost 20 connections. Now every thread django-cfg starts returns its connections: mail, sign-in code, login alert, chat request, chat title, log alerts, geo import, OCR, the model catalogue; the long-lived ones (Telegram queue, LLM spend, assistant tools) do so after each piece of work. **Upgrade soon if you use a pool; until then a restart gives the lost connections back.**

### Fixed
- **ASGI: a visitor who left early could cost a database connection for good.** Django cancels the request and closes its connections, but the view's thread goes on and may take a new one, which nobody gives back. With a pool the process stops answering when the last one is gone ("couldn't get a connection after 30.00 sec"). It needs a pool, an ASGI server and a synchronous middleware near the view. Measured with 40 connections: 30 lost after 900 aborted requests, now none; async views and streams too. The release is the first middleware, `ReleaseConnectionsMiddleware`: keep it first if you build `MIDDLEWARE` yourself.
- **Mail from RQ jobs and management commands was lost.** `send_simple`, `send_html`, `send_template` and the rest hand the letter to a thread that died with the process; `EmailLog` kept the row as `queued` for ever. Inside a job the letter is sent before the job ends; a command or a server that stops waits for its letters. The sign-in code, the login alert and the chat request go the same way.
- A project without Telegram logged two errors at every sign-in.

### Added
- `django_cfg.core.utils.background`: `own_connections(work)` for the target of a thread you start yourself, `run_detached(work, ...)` for work beside a request that must not be lost.
- An ERROR in the log when requests wait and no database connection is free for 5 seconds, and a line when it is over.
- `manage.py mail_stuck`: letters that were never sent, per month and type, without addresses. **Run it once after the upgrade to see what was lost.** Nothing is sent again. The overview page shows those of the last 7 days; `rqcron` tells admins once about new ones (a letter queued for more than 10 minutes).

### Upgrade notes
- A job that sends mail now takes as long as the mail server does. Give a job that sends many letters a sufficient `timeout`.
- `cfg_chat 0010` (2.4.229) dropped the unique constraint on a chat's request. To go back to 2.4.228 change the image only; do not migrate back. The old code then answers a second request in one chat with the newest row and tells nobody, as it always did.

## [2.4.229] - 2026-12-22

**"Sent" now means the mail server or Telegram accepted it.** An email or a Telegram message handed to a background queue was counted as delivered. What that broke:
1. **RQ schedule alerts (2.4.228):** with a mail server that refuses, the alert was lost instead of going to Telegram.
2. **`django_notion` lead notes** (Telegram, team email, the letter to the visitor): a refusal marked the note as sent, so it was never tried again. It is retried now, as the settings promise.
3. **LLM balance alerts:** a refused alert stayed silent for 24 hours. Now the next check tries again.
4. **`manage.py telegram_bot test` and `send`** printed success also when Telegram refused. They wait for its answer, print the reason and exit with an error.

### Upgrade notes
- `python manage.py migrate` (`cfg_chat 0010`, additive). A project with its own `AbstractHandoff` table makes its own migration: two text columns.

### Added
- `DjangoEmailService().send_now(...)` and `DjangoTelegram().send_now(...)` return once the message is accepted and raise otherwise; `send_admin_notification(wait=True)` uses them. Not for the request path.
- Chat lead form: `ChatHandoffConfig(email=True, email_to=[...])` emails each request to the team; Reply goes to the visitor. The admin shows its delivery next to the Telegram note, and **Send the notes (again)** covers both. System check `django_cfg.W066` when nobody would hear about a request.
- Chat lead form: `consent_text` may be one text per language (`{"en": "...", "ko": "..."}`); the card shows the page's. The request keeps `consent_language` and `page`, the path it was sent from. Needs `@djangocfg/widget-chat` 0.1.88; an older widget shows the first text.

### Fixed
- Chat lead form: a person asked for a second time in the same chat got the form again, but the second request was dropped: the first one was returned and nobody was told. Each card is now its own request (`Handoff.thread` is a foreign key; `thread.handoffs` replaces `thread.handoff`). Projects with their own model and a one-to-one keep one request per chat until they change the field.
- Chat lead form: recording the delivery of the Telegram note could close the caller's PostgreSQL connection inside its transaction.

## [2.4.228] - 2026-12-22

**Security release: upgrade every project that signs users in with an email code.** Until this version
1. the Telegram notice of each sign-in held the user's address and the code: whoever read the chat could sign in as that user for 10 minutes;
2. the admin list of codes showed every valid code to staff;
3. the admin page of a user showed the whole API key to staff.

### Upgrade notes
- **Switch `rqcron` and the workers together.** A worker still on the old version marks a finished scheduled job as failed.
- **You may get alerts about scheduled jobs that have been failing unnoticed**, from one period after the upgrade. They go to `admin_emails`, else Telegram. A task must let its error raise: one that catches it and returns counts as a success.
- **Operators no longer see sign-in codes.** The Telegram notice and the admin say that a code was asked for, not the code. Clear old notices from the chat if outsiders can read its history.
- **Email-code sign-in creates the user when the code is verified, not when it is requested.** If your code expects a user row right after `otp/request/`, or listens to `post_save(created=True)` on the user, it now runs later, after the address is proven. `date_joined` is that moment too. Codes requested before the upgrade keep working. Migration `django_cfg_accounts 0033` adds four columns with defaults to the code table.
- **Code emails to addresses without an account are limited per UTC day: 20 per visitor IP and 500 per site.** Raise `registration.new_address_codes_per_ip_day` and `new_address_codes_per_day` before a launch that expects more sign-ups, or many from one office; `None` turns a limit off. If the cache is down, new addresses get no code and an ERROR is logged.
- Users left by requests nobody confirmed stay as they are. To find them: `is_email_verified=False` and `last_login` empty.

### Security
- Accounts: the operator notice in Telegram held the sign-in code and the address of every sign-in, so whoever read the chat could sign in as that user while the code was valid. The admin list of codes showed them too and could search them, and the user page showed the whole API key to any staff viewer (now its last four characters). `otp_test --stats` no longer prints codes.
- Accounts: anybody could create accounts for other people's addresses by requesting a code, and set the language and registration source of an existing account. A request now changes no user.
- Accounts: a code signs in once, also when two requests verify it at the same moment. Codes come from the `secrets` module.

### Added
- `registration=RegistrationConfig(mode="closed", invited=[...], is_invited="...")`: only existing accounts and invited addresses can sign in, through email codes, Google, GitHub and One Tap alike. Anybody else gets the same answer after the same database work, and no email. The default stays `mode="open"`. A user row nobody ever proved (no verified email, sign-in, password, provider, role, or admin who made it) is not an account in closed mode: strangers could create such rows until now. Run `manage.py registration_check --list` before switching.
- RQ: a recurring schedule with no success within its period plus a margin is reported once when it starts and once when it recovers: admin email, else Telegram, an ERROR log, the overview page and `rq_cron_status`. Only a success counts, so a killed worker, a time limit and an exception are caught alike. `rqcron` checks, not a worker. Per schedule: `success_margin`, `success_check=False`. Without an alert route: system check `django_cfg.W065`.

## [2.4.227] - 2026-12-22

### Fixed
- Chat lead capture: the built-in Telegram note (`ChatConfig.handoff.telegram=True`) was never sent since it appeared in 2.4.186. Each one failed with a `TypeError` in the log ("handoff Telegram note failed"). Requests were stored and `on_handoff` ran. **If you use `telegram=True`:** after the upgrade open **Requests (Handoff)** in the admin, select the requests nobody answered and run **Send the Telegram note (again)**.

### Added
- Knowledge base admin: **Approve all candidates in the selected collection**. A page lists the newest candidate of each document (at most 50 per run), how many are available to agents and the tokens to index; confirming publishes exactly those revisions. A document with a newer draft, or a refused one, is skipped and named. Same permission as a single publish. From code: `KnowledgeService.pending_candidates()` and `approve_candidates()`.
- Each request shows the delivery of its Telegram note: waiting, sent or **NOT SENT** (`Handoff.telegram_note`, migration `cfg_chat 0009`, a new column with a default). "Sent" means Telegram accepted it, not that it was queued. A failure is logged as an error with the request id, never the contact.
- `DjangoTelegram.send_message(on_result=)`: called once with `None` after delivery or with the exception. Without it a failed send is only a log line, since `True` means queued.

## [2.4.226] - 2026-12-22

### Upgrade notes
- **New base dependency: [aiogram](https://docs.aiogram.dev) 3** (MIT), with `aiofiles` and `magic-filter`. `pyTelegramBotAPI` (GPL-2.0) is no longer installed: a project that imports `telebot` itself adds it to its own dependencies. aiogram allows `aiohttp<3.15` and `pydantic<2.15`.
- **About 125 MB more memory in a process that calls Telegram**, from its first call on. A process that never does pays nothing: aiogram is imported on the first call, never with `django_cfg`. Check workers with a tight memory limit.
- **`DjangoTelegram().bot` has a new type**: a synchronous `TelegramClient` instead of `telebot.TeleBot`. Any other Bot API method is `bot.call(lambda b: b.get_chat(chat_id))`.
- Send one test message after the upgrade: `python manage.py telegram_bot test`.

### Changed
- Telegram notifications run on aiogram. `DjangoTelegram`, the `send_*` shortcuts and their arguments are unchanged, and so are the dicts from `get_me()`, `get_updates()` and `get_chats()`. `import django_cfg` no longer loads `redis` and `PIL`, which `telebot` pulled in.
- `egress.configure_telebot()` is replaced by `egress.telegram_proxy()`.

### Fixed
- `send_photo` / `send_document`: an open file is read at the call. It was read later by the queue thread, so a file closed after the call failed, and a retry after a 429 sent the rest of an already read file.
- `telegram_queue.flush()` waits for the message being sent, not only for an empty queue, so a short script no longer exits in the middle of a send.

## [2.4.225] - 2026-12-22

### Added
- Chat kinds can use the project's MCP tools: `django_mcp.agent_tools.chat_mcp_tools(scope, names=[...], profile=, on_result=)`, safe for a public chat. Tools are admitted by name only (`MCPTool.public` and a profile's tool list admit nothing). The site comes from the turn's `KindScope.site`: each tool gets a server-built request with that site's public Host, so neither the model nor the client can change it, and an unknown site or a host outside `ALLOWED_HOSTS` raises instead of falling back to the default site. Results are redacted and wrapped in `untrusted(...)`; `on_result(deps, call)` may rewrite the text and add `UiPayload`s. With several MCP profiles, `profile=` is required, so a visitor never runs under the operator profile by default.

### Fixed
- `MCPTool.execute_with_redaction`: a JSON result is redacted string by string. Over the raw text, the phone pattern replaced any ten-digit number (a price, a timestamp) and left broken JSON. `redaction.enabled=False` and `custom_patterns` now apply there too, and `BLOCK` mode blocks the whole result on one hit.
- `mcp_tools`: a tool runs in a worker thread, and database connections it opened there were never closed. They now follow `CONN_MAX_AGE`.

## [2.4.224] - 2026-12-19

### Fixed
- Logging: the analytics "dropped a collect request" line (logger `django_cfg.analytics`, INFO, at most one a minute per reason and worker) now reaches the log in production. The `django_cfg` logger sits at WARNING outside the development server, so in 2.4.223 the line was cut off: the drop counts reached the dashboard, but the log, the only place the unknown domain's name is kept, stayed empty. `DEFAULT_LOG_LEVELS` sets `django_cfg.analytics` to INFO; `logging.log_levels` can still lower it.

## [2.4.223] - 2026-12-18

### Added
- Analytics ingest: every request the collect endpoint accepts and does not write is counted per UTC day, site and reason (invalid payload, unknown site, site switched off, bot user agent, server error) in the new `cfg_analytics_ingest_drop` table (migration `cfg_analytics 0008`), and shown as **Dropped requests** on the analytics dashboard. One INFO line a minute per reason and worker names the browser family and `Origin` host (never the IP, full user agent or body). The answer is still `202` with nothing accepted. Counts gather in a per-process buffer and are written as one `count = count + n` per key when a later drop finds the buffer 10 s old or 100 drops full, so a bot flood costs at most one write per key per worker per 10 s; a request that writes events never waits on it; counts still buffered when a worker is killed are lost (the dashboard writes its own worker's counts before it reads). An unknown domain is counted without its name (it is attacker-chosen); rows older than 90 days are pruned as new days start. Before this, a consumer could not tell whether 18 POSTs with 0 rows were bots or a broken payload.

### Fixed
- Analytics collect endpoint: a body that is not JSON answered `400` (DRF's parse error escaped before validation), against the module's always-`202` rule; it is now a counted invalid-payload drop.

## [2.4.222] - 2026-12-17

### Fixed
- Accounts OTP verify: a locked address (too many wrong codes) answers `429` with `error_code: "otp_locked"`,
  `retry_after` and a `Retry-After` header. It answered the same `401 "Authentication failed"` as a wrong code, so for
  the whole lockout every code, the right one too, was refused with no reason. Failures are counted for any address,
  so the lockout reveals nothing about the account.
  **Client note:** this changes the server's answer for a locked address from `401` to `429`. An older frontend does not
  know `otp_locked` and shows it as an unknown error with the server's text ("Too many attempts"), without the
  countdown; `@djangocfg/*` 2.1.754 shows the time left. The new frontend also treats a plain `401` as `invalid_otp`,
  so it keeps working against an older server.

### Added
- Accounts OTP verify: a rejected code's `401` carries `error_code: "invalid_otp"` (one answer for wrong, expired,
  used or no account, as before), so a client can say what to do next in the visitor's language.

## [2.4.221] - 2026-12-15

### Removed
- **Breaking:** `AppleMapsConfig.private_key` is removed; use `private_key_path`. Passing the old field fails at
  config load with a message that names `private_key_path`. (Added in 2.4.219; no project used it.)

### Changed
- Apple Maps: the MapKit JS key is read from a file. `AppleMapsConfig.private_key` (the key's text, added in 2.4.219
  and used by no project) is replaced by `private_key_path`, an absolute path outside the repository (e.g. a
  read-only mount at `/run/secrets/mapkit_p8`); the text itself is refused. The file is read when the endpoint signs
  and again when it changes. A missing, unreadable or wrong key no longer stops the project: `GET
  /cfg/maps/apple/token/` answers 503 `{"error": "key_unavailable"}` for an allowed origin, and `manage.py check`
  warns with `django_cfg.W064` (path and reason, never the key; also for a path inside the project tree).

## [2.4.220] - 2026-12-15

### Changed
- Monitor event log with nowhere to write and nothing configured (the read-only container): events go to stdout with one `INFO` line instead of a warning. A configured `DJANGO_CFG_LOG_DIR` / `logging.dir` that cannot be written still warns.

## [2.4.219] - 2026-12-14

### Fixed
- Settings import no longer creates `STATIC_ROOT` and `MEDIA_ROOT`, so it works on a read-only tree (a fresh image,
  `check` before the volume exists). Startup creates them best effort; `collectstatic` and file storage create them
  when they write. A failed settings step now names a filesystem error's path and reason
  (`Failed to generate static settings (OSError at /app/staticfiles: Read-only file system)`); other errors still
  show only their type.

### Added
- Apple Maps tokens: `DjangoConfig(apple_maps=AppleMapsConfig(team_id, key_id, private_key, allowed_origins))` and
  `GET /cfg/maps/apple/token/`, which signs a short-lived MapKit JS token (ES256, at most 30 minutes) for the
  request's `Origin` when it is allowed (403 otherwise; 404 without the config). The key is read from the project's
  secret store; it must be an EC P-256 `.p8`. Used by `@djangocfg/widget-catalog-map` (`tokenUrl`). Hand-issued
  tokens keep working.

## [2.4.218] - 2026-12-14

### Added
- Refreshed data: the LLM price catalogue and Cloudflare's edge ranges are one
  row each in `django_cfg_refreshed_data` (new always-installed app
  `django_cfg.apps.system.refreshed`, migration `0001`; admin: Refreshed data,
  read-only). Every container reads the same row and follows a refresh without a
  restart (prices within 5 minutes, ranges within 1 minute, checked in the
  background); a request never fetches them. A failed refresh keeps the good
  payload and records the error on the row. An existing
  `openrouter_models_v3.json` is imported once.
- django-cfg schedules both refreshes itself with django_rq (`llm_models_refresh`
  every 6 h with an OpenRouter key, `cfg_edge_ranges --refresh` daily with
  `edge.trust="cloudflare"`). Opt out: `DjangoRQConfig(refreshed_data_schedules=False)`.
  `check` lists them (`django_cfg.I061`) and warns when nothing runs them
  (`django_cfg.W061`).
- `django_cfg.W063`: production or staging without Redis (the default cache is
  then a per-container file cache, so rate limits are not shared). A warning in
  this release, an error in the next; `cache_default=CacheConfig(backend_override=...)`
  keeps a chosen backend.

### Changed
- `django_cfg.W041` also fires when the stored Cloudflare ranges are older than
  14 days (the scheduled refresh fails or does not run), with the last error.
- The cache dir is disposable: no shared volume is needed for the price
  catalogue any more.

### Removed
- `django_cfg.W060` (container-local cache dir): nothing that must be shared
  lives in the cache dir now.


### Fixed
- `manage.py check --deploy` no longer fails with `drf_spectacular.E001` on
  django-cfg's own views (`APIKeyViewSet` and others) in a project without
  `openapi_client` and without `drf`: the generated `REST_FRAMEWORK` carried only
  pagination, so DRF used its own `AutoSchema`. It now also sets
  `DEFAULT_SCHEMA_CLASS` to drf-spectacular's. The 2.4.217 preload fix covered
  only projects with `openapi_client`.

## [2.4.217] - 2026-12-14

### Added
- Explicit sign-in method linking: a signed-in user connects Google or GitHub
  from Settings > Account ("Sign-in methods"). `POST oauth/<provider>/link/`
  asks for the authenticator's current code when the account has one (staff
  must have one) and `oauth/<provider>/link/complete/` finishes only for the
  same user; an identity already on another account is never moved. This is
  how an admin starts using Google and One Tap: sign-in still never links a
  staff account by email. Migration `0032` (nullable column, rollback safe).

### Changed
- One Tap no longer shows a "use another sign-in method" notice when it cannot
  finish: it opens the sign-in page and returns afterwards. The sign-in form's
  `link_not_allowed` notice now says to sign in with the email code and connect
  the provider in Settings.

### Fixed
- `manage.py check --deploy` no longer fails with `drf_spectacular.E001` on
  django-cfg views (for example the API key view) when the project's settings
  module extends `REST_FRAMEWORK` after generation. DRF now reads the published
  `REST_FRAMEWORK` once Django is configured instead of keeping the early
  generated copy.

## [2.4.216] - 2026-12-14

### Fixed
- `manage.py check --deploy` no longer fails with `drf_spectacular.E001` on the
  MCP setup-code view when the project's `DEFAULT_SCHEMA_CLASS` is not a
  drf-spectacular schema. The MCP framework views (setup code, endpoint, info,
  consent approval, install script, skill) now set `schema = None`, so they stay
  out of every OpenAPI document whatever the project's schema class.

## [2.4.215] - 2026-12-12

### Changed
- The signed-in profile returns the name from the user's linked Google account
  when their local first and last names are empty. Existing accounts pick up
  the change on the next profile read.

## [2.4.214] - 2026-12-12

### Added
- Sites can enable `GoogleOAuthConfig.one_tap_link_verified_gmail` to sign in
  an existing eligible user from BaseApp when their verified Gmail address
  exactly matches the signed Google identity. Existing MFA applies.

## [2.4.213] - 2026-12-12

### Added
- Google One Tap is available as an opt-in for previously linked Google
  accounts. The challenge binds the browser and site to a single-use nonce.
  Existing two-factor requirements apply before JWT issuance. The standard
  Google OAuth button remains available when the prompt is disabled or dismissed.

### Fixed
- OAuth and two-factor verification logs omit challenge identifiers and email
  addresses while retaining outcomes and failed attempt counts.

## [2.4.212] - 2026-12-11

### Added
- Interactive password, OTP, OAuth and two-factor sign-ins now issue a random
  `cfg_session_id` in both SimpleJWT tokens. Rotation preserves this identifier
  so clients can distinguish a fresh login from token renewal. Reserve the
  claim in custom token configuration. Existing pairs remain valid under
  their original expiry and revocation rules.

## [2.4.211] - 2026-12-10

### Security
- Raise the cryptography dependency floor to 51.0.1, whose official wheels include OpenSSL 4.1.1 with the December 2026 fixes and retain Fernet compatibility. The framework and reference application locks select that release; existing JWT and encrypted handoff payloads remain compatible in both directions. This does not update the OS or Python standard-library OpenSSL; deployments must check their actual installed wheel and system TLS library separately.

## [2.4.210] - 2026-12-10

### Fixed
- **Notion SDK now honors typed deployment egress instead of an ambient HTTP proxy.** When DjangoConfig.egress is present, django_notion creates the SDK's supported HTTPX client for https://api.notion.com/ with the explicit proxy and trust_env=False, including approved direct_hosts exceptions. Missing egress preserves the SDK's previous behavior; target/global token precedence, Notion API version, timeout, outbox retry=False and close lifecycle are unchanged. Constructor failure closes the injected client, and refused egress cannot fall back to an ambient or direct provider route. Existing release receivers must verify their own frozen installed worker and proxy allowlist before enabling a real Notion egress route.

## [2.4.209] - 2026-12-10

### Fixed
- **RQ queue-health monitoring no longer floods ERROR logs for an unchanged persistent breach.** A Redis-atomic, expiring per-queue signature logs first, changed and periodic (default 30-minute) warning/critical breaches across independent RQ workers. Worsening failed counts, severity escalation, new thresholds, recovery/rebreach, collection failures and Redis errors remain visible. The per-cycle truthful health summary and Telegram alert/recovery decisions are unchanged; the informational message for an alert held by cooldown is now INFO rather than WARNING. Optional RQHealthConfig.breach_log_interval_sec (minimum 60 seconds); dry-run keeps full diagnostics. Default failed-job counts and queue contents are never pruned by this change. Published in PyPI 2.4.209; separately qualified installed consumer receiving and worker restarts are still required.

## [2.4.208] - 2026-12-10

### Fixed
- **Restore automatic Faker/MSW mock generation for Orval web targets.** The 2.4.207 generator-only removal is reversed: the existing default web mock=True, generated .faker.ts / .msw.ts files and @djangocfg/api/mocks source/export are restored; CLI profile still suppresses mocks. The bounded ZodEnum .options fix first released in 2.4.206 remains enabled and tested. The low-level mock argument remains supported. Python 2.4.207 remains a historical published release, but consumers who need automatic mocks should use the new patch rather than 2.4.207; no consumer deployment changes merely by this source publication.

## [2.4.207] - 2026-12-10

### Breaking change
- **Remove Faker/MSW mock generation from the standard TypeScript client at the owner's direction.** Web-profile Orval targets now emit only REST operations, React Query hooks, Zod schemas, realtime and the existing secure request runtime. There are no randomly generated .faker.ts or .msw.ts files. The retired Target(mock=...) and lower-level mock flag now fail closed with a migration diagnostic rather than being silently ignored. Consumers must install the released Python generator, regenerate into a clean target, remove stale Faker/MSW generated files, and use explicit versioned data validated by the generated Zod models (optional test-only handwritten MSW). API shapes, auth, hooks and schema declarations are unchanged; no legacy Faker adapter is preserved. Existing deployed consumers are not changed by publishing the source.

## [2.4.206] - 2026-12-10

### Fixed
- **Orval8/Faker default mock literals for ZodEnum schemas (source candidate, not in published PyPI 2.4.205).** The web client generator's pinned Orval8.48 mocked enum defaults previously sampled `Object.values(ZodEnum)`, the validator object's internal methods, rather than actual enum literals. The bounded syntax-aware generator rewrite now samples `ZodEnum.options` only for proven generated `zod.enum([...])` symbols in Faker calls, including nested array, optional/nullable and aliased/barrel imports; unknown, non-enum and ambiguous imports fail closed. The Zod model declarations, public model index, HTTP endpoints, auth and non-Faker generation are unchanged. Requires a subsequent immutable Python release and each consumer's actual installed regeneration, type/schema tests and rollback; no existing deployment is fixed by this source change.

## [2.4.205] - 2026-12-10

### Added
- **Optional reviewed same-origin public API configuration for multi-site Django.** `SiteConfig.api_same_origin=True` allows an explicitly declared `api_url` identical to that site's `site_url`, for a separately reviewed Next.js HTTPS proxy while Django remains internal. Unflagged/inherited same-host configurations, mismatched origins, wildcard subdomain authorization, internal/private/service hosts in production and HTTP still fail; site-origin ownership, signed SSR, tool/auth and URL gateway rules remain separate. Existing separate API hosts and all default settings behave as before. Dedicated site/brand/signed SSR tests cover the typed contract. **Published in PyPI 2.4.205.** The ordinary default remains a protected direct \`api.<domain>\` origin; this optional topology must pass its own proxy, signed SSR and installed release-candidate gates before activation.
- **Opt-in no-count pagination for large catalogues.** A view can subclass `DefaultPagination` and set `count_mode = 'none'` to fetch one `LIMIT page_size+1` slice without `COUNT(*)`. `count` and `pages` remain present but become `null` on that view, with next/previous from the sentinel row. Schema promotion uses a separate `PaginatedXNoCountList` component to avoid changing the original exact wrapper. The default `count_mode = 'exact'` and its schema are unchanged; this is shipped in PyPI 2.4.205 but is not active until an application explicitly selects it and verifies the installed query and schema behavior. Estimated/cached counts are not yet supported.
- **Optional signed internal SSR public Host binding.** An opt-in `DjangoConfig.ssr_bridge` registers exact internal Host names, safe GET/HEAD path prefixes and a separate server-only HMAC secret. New SignedSSROriginMiddleware authenticates an exact public HTTPS Host from Django-CFG's Site registry before resolving its brand or absolute URLs. Unconfigured requests and default middleware remain unchanged. Published in PyPI 2.4.205, but remains opt-in and requires a paired Next.js signer, exact ingress and an isolated multi-site release candidate before activation.

### Changed
- **Model-retirement guard for original OpenAI GPT-5, GPT-5-mini and GPT-5-nano (2026-12-11).** Role/plane default tasks no longer select those retiring models: private REPLY uses the previously reviewed Gemini 3.5 Flash fallback with forced OpenRouter ZDR, deny collection, disallow arbitrary provider fallbacks and a 1.50/9.00 USD/M-token price ceiling; WRITE/JUDGE/OCR keep their previously verified non-retiring entries. A UTC-dated offline `ModelRetiredError` rejects original names and dated snapshots in resolved task overrides, direct client/router and agent model dispatch before any network or paid request. Unknown slugs and historical benchmark metadata remain accessible. **Published in PyPI 2.4.205**; real provider privacy/account settings, existing spend admission and each consumer's installed lock/runtime, rollback and live-provider checks remain separate.

### Security
- **Explicit PydanticAdmin import/export permissions.** Opting in with `import_export_enabled=True` does not grant every authenticated staff member bulk data transfer: export requires the model's Django admin view/change permission and import requires BOTH add and change permission because one import can create and update rows. The existing `django-import-export` global import/export permission codes remain additional restrictions. The framework's built-in `CustomUserResource` includes PII, groups and staff/superuser flags; its data transfer is now reserved to authenticated superusers, independent of ordinary staff User-model rights. Synthetic staff without model grants or with add-only are denied at direct GET/POST admin endpoints, while appropriately privileged workflows and disabled-path 404s remain. **Published in PyPI 2.4.205**; existing production admins are not fixed until that exact wheel is installed and role/field HTTP behavior and rollback are verified; field-level allowlists and product ACLs remain separate.

### Fixed
- **PydanticAdmin opt-in import/export route security.** The default `AdminConfig.import_export_enabled=False` previously left inherited import, process-import and export URL handlers operational for authenticated admin staff, with default import_export permissions returning true when the application had not configured a permission codename. Disabled and no-config PydanticAdmin now remove the named data-transfer handlers and render an explicit 404 for their reserved paths (so Django's generic object path cannot redirect), deny import/export permission and format hooks, and hide import/export controls. Existing custom actions and stock CRUD remain, while `import_export_enabled=True` preserves the former import/export workflow. This fix is included in PyPI 2.4.205; product PII/role audits and installed HTTP/rollback receiving remain separate.
- **Orval H2 precise Zod runtime imports.** Generated React Query endpoint/MSW/Faker files now import their actual Zod schema and type modules instead of the complete `models/index.ts` barrel. The pinned TypeScript AST rewrite preserves aliases, type-only imports, public model barrels, transport/auth, hook keys and original schemas, and refuses ambiguous/unresolved exports. Pinned Orval golden 60-model fixture and two-tag negative/unit tests are the source acceptance seam. Included in PyPI 2.4.205; consumers must upgrade the generator, regenerate and verify generated clients. A published generator is not an installed consumer or a browser network fix.
- **Opt-in multi-site strict MCP OAuth root discovery.** Three host-root OAuth discovery paths select a unique opt-in profile by its configured HTTPS issuer and the actual request Host, rather than whichever OAuth profile was declared first. A missing, spoofed or ambiguous site fails closed, and path-suffixed discovery remains bound to its URL profile. The lone legacy OAuth profile keeps its behavior. Strict slashless resource metadata correctly joins `/oauth/` into authorization, token and registration endpoints. Published in PyPI 2.4.205; strict public OAuth stays disabled unless explicitly configured, and activation still requires a genuine external-client Stage 3 security and ingress gate.

## [2.4.204] - 2026-12-09

### Fixed
- Warn about the default Django admin path only when it is public and lacks an admin/operator host or CIDR allowlist; guarded private `/admin/` deployments remain supported.

### Changed
- **`/agent-setup/prompt.md` covers every agent of the shared client matrix.** The per-client sections are rendered from cmdop's neutral export (`django_mcp/distribution/agent-clients.json`, pinned by commit and checksum in `agent-clients.PIN`): Claude Code, Codex, Gemini CLI, Cursor, VS Code, Windsurf, OpenCode, Droid, Pi, Amp, Kiro, Zed, Antigravity, Cline, Junie and more, each with its add step, sign-in, reload and official docs. Chat apps come first: claude.ai gets a prefilled Add custom connector link, ChatGPT and Gemini their connector page; a setup code is not for them. A client whose add step is not documented says so instead of a guessed recipe. The page ends with a short report for the person and the address it is published at. The setup-code commands are unchanged.

## [2.4.203] - 2026-12-09

### Added
- **`GET <mount>/visitor/`: whether anonymous chat is open for this visitor now** (`{open, reason}`), so the widget can ask for sign-in as soon as it opens when the visitors' budget is spent. Read-only: `ChatService.visitor_access`, `ChatPolicy.visitor_status` (the ready app's read-only twin of its visitor caps) and `DjangoSpendLedger.is_spent` / `MonetaryPolicy.spent` (the same rule as `reserve`'s `allocation_spent`) count and reserve nothing.

### Removed
- **The product-shaped legacy payloads `VehicleCardsPayload`, `TaxBreakdownPayload`, the `UIPayload` union and `UI_PAYLOAD_TYPES` (`django_llm.agent.runtime.ui_payloads`).** They were one product's vehicle cards and import-tax table in the framework. Use `UiPayload(kind, data)` with registered kinds, or the generic blocks (`objects_payload`, `compare_payload`, `breakdown_payload`), or pass your own typed classes in `stream_agent_run(payload_types=)` / `deps.ui_payload_types`. Without either, `stream_agent_run` now recognises no payload class (before: those two).

## [2.4.202] - 2026-12-09

### Changed
- **Browser errors from crawler renderers are dropped by default (`FrontendErrorsConfig.ignore_crawlers=True`).** Googlebot's renderer drops XHR, so one site saw 7644 of 7708 daily `NETWORK_ERROR` reports from Googlebot, each logged at level error and stored, drowning the 60 real ones. An ingested event whose user agent is a crawler (the monitor's `device_type == "bot"`: Googlebot, bingbot, YandexBot, any bot/crawler/spider) is no longer logged, alerted or stored in `django_frontend_errors`; one INFO line per process every 5 minutes counts them. `ignore_crawlers=False` keeps the old behaviour (stored and logged, never alerted).

## [2.4.201] - 2026-12-09

### Added
- **A public chat mount works with `spend`: visitors book to their own allocation.** `ChatConfig.visitor_spend = ChatVisitorSpendConfig(allocation_id, workload=None)` names a second provisioned `ChatSpendAllocation`; visitors' turns reserve and settle there with the same reviewed rate and bounds as `spend` (owner and tenant `visitor:<key>`), never on the users' allocation.
  - `audience="public"` with `spend` now needs `visitor_spend` (before 2.4.201 it was refused outright); the two allocation ids must differ.
  - When the visitors' allocation cannot cover one more full turn, visitors get `401 sign_in_required` and users go on. A missing or disabled visitor allocation stays `503 unavailable`. The ledger refuses an exhausted allocation with the new code `allocation_spent` (was `allocation_unavailable`).
  - Paid visitor turns run under the LLM purpose `chat.anonymous`, like unpaid ones. A claimed thread books to the users' allocation.

## [2.4.200] - 2026-12-09

### Added
- **Visitors get their own share of the chat budget and their own LLM purpose.** On a public mount (`ChatConfig.audience="public"`):
  - `ChatConfig.visitor_daily_token_budget`: tokens all visitors together may use per UTC day, a share of `daily_token_budget`. Once spent, every visitor gets `sign_in_required` until 00:00 UTC; signed-in users go on. It must not exceed `daily_token_budget` and needs `audience="public"`.
  - A visitor's turn (and its attachment reads) runs under the LLM purpose `chat.anonymous`. `paused_purposes=["chat.anonymous"]` stops visitors alone, 503 before anything is stored; pausing `chat` stops both. A claimed thread is the user's and runs under `chat`. Titles stay `chat`.
  - `daily_budget_usd` still refuses `chat` and `chat.*`: on this path the purpose ledger counts requests, not dollars.

## [2.4.199] - 2026-12-09

### Added
- **`breakdown` block (`breakdown_payload`, `BreakdownLine`).** A calculation the tool made (an order total, a quote, a mortgage) as lines and a total, drawn by widget-chat 0.1.82. `total` is drawn as given, a negative amount is a discount, and `more` opens the site's full calculator. Checked against the widget's fixture. `OBJECT_KINDS` now includes `breakdown`.
- **A copyable DB-free chat test.** The docs page "Chat Harness" → Testing opens with one full turn (a kind with a fake search tool, a scripted model, checks on the answer, tool calls and widget payloads) and says not to test chat turns with `django_db(transaction=True)`. The same code is `django_llm/agent/chat/tests/test_db_free_turn.py`.

### Fixed
- **The LLM price catalogue is shared between containers (Practices).** The catalogue `llm_models_refresh` writes lives in django-cfg's cache dir, which defaults to the per-user cache dir: in a container that is under `HOME` (often `/tmp`). So the scheduler's refresh never reached the web process, and every recreate lost it.
  - The private RQ compose profile (`docker-cfg/deploy/compose.rq.yaml`) sets `DJANGO_CFG_CACHE_DIR=/app/.cache` on the named volume `${CFG_CACHE_VOLUME:-<project>-django-cfg-cache}`. Mount the same volume at the same path in the API container.
  - New system check `django_cfg.W060`: in a container, with neither `DJANGO_CFG_CACHE_DIR` nor `DjangoConfig.cache_dir` set, a cache dir under the temp dir or `HOME` is reported, with the setting to use.
  - `llm_models_refresh` and the deploy README say where the catalogue lives and that it must be shared.

## [2.4.198] - 2026-12-08

### Added
- **`compare` object block (`compare_payload`, `CompareRow`).** Two to four objects side by side, drawn by widget-chat 0.1.81. Rows of values follow the objects' order; `better="low" | "high"` with `numbers` marks the best value of a row, and a `None` never wins. Send `ids` to keep the cards fresh; the rows are stored with the thread. Checked against the widget's fixture. `OBJECT_KINDS` now includes `compare`.

### Fixed
- **The RQ health monitor no longer reports idle workers as stale (a project).** An idle RQ worker beats only when its blocking dequeue times out (`worker_ttl` - 15, about 405 s by default), so the fixed 90 s threshold warned every few minutes for every quiet queue. A worker is now late only past its own schedule: the expiry RQ set on its key at the last heartbeat, minus RQ's 60 s margin. That is about 420 s for an idle worker and the job monitoring interval for a busy one. `worker_heartbeat_warning_sec` stays as the lowest age that can warn. The log context gains `worker_heartbeat_limit_sec`.

## [2.4.197] - 2026-12-08

### Fixed
- **The OpenRouter price catalogue no longer blocks a request (Practices, priority).** On a server of ours the full `/api/v1/models` body stalled mid-transfer. A request that needed prices could wait 20-30 s, and every `ModelsCache()` (one per priced run) started its own fetch.
  - An expired catalogue on disk is still used to price; its age is logged. Before, an expired file was ignored and the node priced nothing.
  - The catalogue is shared per process: new instances reuse it, and one fetch at most is in flight. A failed fetch is retried after 10 minutes, not on every call.
  - A request waits at most 3 s, and only on a node with no catalogue at all. The fetch goes on in the background, and a run priced before it lands is unpriced, never priced at 0.
  - One fetch has a 30 s deadline for the whole body, not just per read.
  - New command `manage.py llm_models_refresh` refreshes the catalogue; run it from the scheduler so no request starts a fetch.
- **Calls with an unknown cost count toward daily budgets.** `LLMGovernanceConfig.unpriced_call_usd` (default 0.01 USD) is what one unpriced call adds to `daily_budget_usd`. Unpriced calls include the agent plane's model requests, a video job and a run the catalogue could not price. Before, they added 0, so a budget over them never closed. Set it to `0` for the old behaviour. `manage.py llm_purposes` reports the same sum.

## [2.4.196] - 2026-12-08

### Added
- **Object blocks for chat kinds (`django_llm.agent.chat.objects`).** `ObjectCard` and `objects_payload(items=... | ids=..., title, more)` / `object_payload(card)` build the `object` and `objects` `ui_payload` kinds. widget-chat 0.1.79 draws them as compact rows with no host code. Add `OBJECT_KINDS` to the kind's `payload_kinds`. Send `ids` when the site has an API: the widget resolves them when the reply is drawn, so a stored thread never shows a stale price. The models are strict (unknown keys, a zero price, more than six facts are refused) and are tested against the widget's own fixture.
  With widget-chat 0.1.80, an id the site's resolver no longer returns draws a "No longer available" line in its place. Resolved lists are reused for 5 minutes per resolve function.

## [2.4.195] - 2026-12-08

### Added
- **Hidden client context `_client` for chat kinds (a project).** A kind declares `client_schema` (a pydantic model: currency, country, timezone, project keys). The reserved turn key `_client` is handled like `_page`:
  - taken out in `ChatService.begin` before the kind's constraints and context schema;
  - keys the schema does not declare are dropped; an invalid value drops the client context, not the turn;
  - given to `make_deps` as `KindScope.client`, so tools read it;
  - never stored on the thread.
  - Unless `client_in_prompt=False`, the model gets one data block ("use it for prices, units, places and times; never recite it").
  - A kind without `client_schema` ignores `_client`. The widget sends it in a coming widget-chat release (`useSession({ clientContext })`).
  - Tests: `agent/chat/tests/test_client_context.py`.

### Fixed
- **Bad tool arguments no longer end the chat answer (a project).** When the model still sent invalid arguments on a tool's last retry (an extra key on an `extra="forbid"` model, an enum in the wrong case), pydantic-ai raised `UnexpectedModelBehavior` and the user saw only "Couldn't get an answer". With `retries=0`, this happened on the first mistake.
  - The new capability `bad_arguments_capability` is always on in the chat runner and in `build_capabilities`. On the last retry it skips the tool and returns `ToolFailed("bad_tool_args: ...")`, naming the fields and pydantic's message (allowed values, never the input). The model then answers in words or asks the user.
  - Earlier failures still go back as ordinary retries.
  - The trace marks the step `bad_tool_args`.
  - A `ChatKind` with `retries < 1` logs a warning when built.
  - Tests: `agent/chat/tests/test_bad_tool_args.py`.

## [2.4.194] - 2026-12-08

### Added
- **Every chat kind knows the page the user has open (several projects).** The reserved turn key `_page` (`{url, title, heading, lang, subject}`, sent by widget-chat by default) is taken out in `ChatService.begin` before the kind's constraints and schema. A kind with `extra="forbid"` or `context_keys` no longer refuses it, and it is never stored on the thread.
  - It is validated again: http(s) only, no query or hash, id-like path segments as `:id`, the title only for secret paths (reset, confirm, magic link, OAuth, consent), texts capped.
  - `runner.kind_source(page=)` appends a block after the instructions: the page as data, "answer in words", "never show raw JSON, ids, internal hosts or API paths", "link site pages as paths, never invent one".
  - Module `django_llm/agent/chat/page.py`. Docs: `agent/chat/@docs/extending.md`. Tests: `agent/chat/tests/test_page.py`.

## [2.4.193] - 2026-12-08

### Added
- **LLM: `openai/*` models go to OpenAI directly when OpenRouter is out of credits (several projects).** When an OpenAI key is configured (`DJANGO_LLM_KEYS__OPENAI` or `DjangoConfig.api_keys.openai`), a chat call for an `openai/*` model that OpenRouter refuses with 402 `limit_source: openrouter_credits` is sent once to `api.openai.com`, with the `openai/` prefix removed. One WARNING is logged per process. With no OpenRouter key, OpenAI is the primary, as before.
  - A 403 `openrouter_key_limit` (a key's own cap) is not bypassed. Neither is a caller's `provider.zdr` or `provider.only`. A paused or over-budget purpose is refused before any provider.
  - OpenAI-direct requests use `max_completion_tokens`, map `reasoning.effort` to `reasoning_effort` and drop OpenRouter-only body fields. Docs: `django_llm/@docs/providers-fallback.md`.
  - Verified on Stage 2 with a real empty-account OpenRouter key: 402 `openrouter_credits` was recognised and the call reached `api.openai.com`. A successful OpenAI answer is not verified yet: every OpenAI key on hand is out of credit (429) or invalid.

### Fixed
- **Spend ledger: a chat call with no provider cost and no catalogue price counts as unpriced, not $0.** Before this fix, it could let a purpose run past its daily budget unseen.
- **OpenAI's 429 `insufficient_quota` ("no credits remaining") is `LLMCreditsError`, not a rate limit.** It was retried with backoff and counted as a transient failure; now it is fatal for that model and the router moves on (found on the stand with a key that lists models but cannot pay).
- **Agent plane: with only an OpenAI key, `openai/*` models are sent without the prefix.** `api.openai.com` refused `openai/gpt-4o-mini`.

## [2.4.192] - 2026-12-08

### Fixed
- **LLM calls no longer fail when tiktoken cannot download its encodings (egress, offline).** `LLMClient.chat_completion` counts input tokens for its estimate; tiktoken fetches encodings from `openaipublic.blob.core.windows.net` on first use, and behind an egress proxy that does not allow that host the call raised before reaching the model (found on Stage 2). The tokenizer now falls back to 4 characters per token with one WARNING per process. Pre-cache encodings in images (`TIKTOKEN_CACHE_DIR`) or allow the host to keep exact counts. The spend ledger uses the provider's `usage.cost`, not this estimate.
- **`cfg mcp-consent check` checks only the sites that receive the consent redirect (MLS).** It requested `/connect/mcp/authorize` on every site of a multi-site deployment and failed on portals that never serve MCP OAuth. Now the page is resolved as `oauth/authorize` does: a profile's `consent_url`, else the site `site_for` gives a request to the authorize host (the configured `oauth.issuer` host, else each site's `api_url` host).
- **Docs: `LLM__*` is read by the project, not by `DjangoConfig`** (which reads only `DJANGO_`-prefixed variables). `purposes.md` says so and points at the sample's `LLMEnvConfig` and `build_llm` (MLS).

### Added
- **LLM daily budgets per purpose and a spend ledger (several projects).** `LLMGovernanceConfig.daily_budget_usd` (env `LLM__DAILY_BUDGET_USD='{"ingestion": 3, "*": 5}'`): USD per UTC day per purpose rule, same prefix rule as the pause, `*` = every purpose, `0` = nothing. When a rule's counted spend reaches it, calls raise `LLMPurposeBudgetSpent` (an `LLMBudgetError`) before any network I/O until 00:00 UTC; concurrent calls just below the limit can overshoot by their own cost. `chat` is refused as a rule (the ready chat keeps its own allocation).
  - Spend ledger: new table `django_llm_purpose_spend` (model `LLMPurposeSpend`, the first ORM model of `django_llm`; run `migrate`), one row per purpose and UTC day in micro-USD, counted whenever `DjangoConfig.llm` is set (`record_spend`, default on). OpenRouter's `usage.cost` is used when present (verified: returned on every completion, streaming too), else the catalogue estimate; video submits and agent-plane requests count as unpriced calls. The chat completion path now settles the provider cost instead of the estimate.
  - The ledger runs on its own thread and connection: a caller's rolled-back transaction keeps the spend, async callers never touch the ORM. A failed write never fails the call; a budgeted purpose whose ledger cannot be read is refused (`LLMBudgetLedgerUnavailable`).
  - `manage.py llm_purposes [--key-info] [--json]`: pauses, budgets and today's spend per purpose, plus the OpenRouter key's own limit and daily usage (hash only, never the key).
  - Replaces the home-made guards (a project's keyuse-report and ingestion admission, a project one of its own). Docs: `django_llm/@docs/purposes.md`. Tests: `django_llm/tests/test_budget.py`.
  - Rollback: releases before this one refuse `daily_budget_usd` (`extra="forbid"`); remove the setting before rolling back. The table stays and is ignored.

## [2.4.191] - 2026-12-08

### Fixed
- **MCP: a valid operator key on `/cfg/mcp/` got 401 once a project enabled the public profile.** After `enable_public_profile()` the profiles are `operator` (at `endpoint_path`) and `public`, with no `default`; the unnamed root route looked up `default` by name, found nothing and refused every key, and the profile router skips `operator` because its path is the root. So nothing served the operator surface (found in MLS production on 2.4.189; the assistant then read the OAuth discovery and reported a resource mismatch, a symptom). New `__cfg__.root_profile()`: the profile mounted at `endpoint_path` (`default` of a flat config, `operator` next to a public profile), `default` by name as the fallback. Used by the JSON-RPC view, `info/`, the agent API and the policy context. A public key is still not an operator key on the root; flat configs are unchanged. Tests: `django_mcp/tests/test_root_profile.py`.

### Added
- **`manage.py cfg mcp-consent check`: is the MCP consent page really there?** Since 2.4.186 `oauth/authorize` sends people to a host frontend route (`<site_url>/connect/mcp/authorize`, `McpConsentPage`), which the backend cannot see. The command requests every consent URL the deployment redirects to (per OAuth profile; per site when the profile has no `consent_url`; plus `--url`) and fails on 404/410, 5xx, an off-origin redirect or no answer. A same-origin sign-in redirect passes. When a sibling path that cannot exist answers 2xx too (an SPA catch-all), the result is a warning, inconclusive, not a pass. Run it after deploying the frontend, before switching the backend. Code: `django_mcp/consent_check.py`. Tests: `django_mcp/tests/test_consent_check.py`.

## [2.4.190] - 2026-12-08

### Added
- **LLM purposes and a pause switch (several projects; 2026-12-08).** Every django_llm call now runs under a *purpose*, a dotted name such as `ingestion.sites`. The nearest scope wins: the call's `purpose=` keyword (on `LLMClient.chat_completion` / `generate_embedding(s)`, `LLMRouter.parse` / `complete` / `complete_with_usage` and their async twins, every `tasks.*` method, the presets, `DjangoTranslator`, `embed_*`, `VisionClient.analyze` / `aanalyze`, `aread_image_text`, image generation and editing, `edit_many`, video `submit`), else the innermost `with llm_purpose("..."):` block (also a decorator for sync and async functions, e.g. an rq job or a view), else `"default"`. `DjangoConfig.llm = LLMGovernanceConfig(paused_purposes=[...])` switches purposes off (the sample reads `LLM__PAUSED_PURPOSES`, a JSON list). A rule pauses its own name and every name below it on a dot (`ingestion` pauses `ingestion.sites`, not `ingestionx`); `"*"` pauses everything; `"default"` pauses calls that name no purpose. A paused call raises `LLMPurposePaused` (a subclass of `LLMBudgetError`, with `.purpose` and `.rule`) before any network request, and one WARNING is logged per purpose and rule per process per UTC day. The router checks it before the model chain: a pause is never retried, never counted by a circuit breaker and never falls back to the next model, and it is not wrapped in `LLMRouterError`. The translator raises it as itself, even with `fail_silently=True`. Cache hits of chat and embeddings are still served while paused (they cost nothing). The agent plane checks the pause on every model request, not when the model is built. Every step of a chat turn (model requests, tools, retrieval), its title and its attachment reads run under `"chat"` unless the host set a purpose; a paused chat answers 503 `unavailable` at the turn entry (attachment uploads too). Knowledge-base embeddings use `"knowledge"`: an index job that runs while it is paused ends `failed` and needs a re-index once resumed, and a knowledge query returns no match. Not covered yet: a daily budget per purpose, a separate OpenRouter key per purpose and the OpenAI fallback for `openai/*` models come in later releases.

### Fixed
- `django_cfg.modules.django_llm.get_available_models()` called a method `LLMClient` does not have; it now returns the client's model catalogue.
- The OpenRouter/OpenAI provider config read `custom_headers` from its own header dict instead of the host config, so they never applied; it now reads them only from a host `llm` section that has them (`DjangoConfig.llm` has none).

## [2.4.189] - 2026-12-08

### Fixed
- **Rollback-safe schema: new NOT NULL columns get a database default (a project, 2026-12-08).** `cfg_chat` 0006 added `Thread.visitor` NOT NULL with only a Python default, so an image older than 2.4.186 (a rollback, or the old API during the migrate window) failed every thread INSERT on the migrated schema; the other columns below had the same flaw for images older than the release that added them. Database defaults now cover every such column added since 2.4.101: `cfg_chat` 0008 (`Thread.visitor`), `cfg_analytics` 0007 (`interacted`, `engaged_sec`), `cfg_knowledge` 0006 (`Document.is_public`, `Revision.index_state`), `django_cfg_totp` 0005 (`purpose`, `admin_binding`, `admin_device_fingerprint`; `TOTPDevice.admin_generation`) and `django_cfg_accounts` 0031 (`UserActivity` geo fields; `CustomUser.staff_mfa_generation`). Constants use `db_default`; the two UUID columns get `gen_random_uuid()` on PostgreSQL. Migrations are metadata-only (`ALTER COLUMN ... SET DEFAULT`). A test now fails when a migration adds a non-null column with a default and no database default.

## [2.4.188] - 2026-12-08

### Added
- **`ChatProviderConfig.proxy_url`: an explicit egress proxy for the chat provider (a project's request, 2026-12-08).** An isolated deployment (Stage 2 behind an allow-list egress) names its proxy, e.g. `http://egress:8888`; it is used only for the provider endpoint, on the paid (bounded) path and on the unpaid explicit connection. Ambient `HTTP(S)_PROXY` is still never read for an explicit connection. Validated: `http(s)://host:port`, no credentials, path, query or fragment.
- **`DjangoConfig.egress`: one outbound proxy for every framework call to the internet (owner, 2026-12-08).** `egress=EgressConfig(proxy_url="http://egress:8888")` (HTTP CONNECT; the sample reads `EGRESS__PROXY_URL`) routes all of the framework's own outbound clients through it with ambient `HTTP(S)_PROXY` ignored: the chat (paid and unpaid, explicit and global provider), LLM features (vision, image generation and editing, video, embeddings, model registry, monitoring), MCP (CIMD, remote sources, install probe), currency, geocoding, OAuth, IndexNow, CDN purge, the e-mail gateway, version checks, and the SDKs that own their HTTP: Telegram (pyTelegramBotAPI's proxy), Stripe (`StripeClient(proxy=)`) and S3 (`botocore` `proxies`). SMTP is not HTTP and does not go through it: an SMTP host must be reachable directly, or use the HTTP e-mail gateway. Internal destinations stay direct: `localhost`, single-label hosts (compose services), private/loopback IP literals and `direct_hosts`. `ChatProviderConfig.proxy_url` overrides it per connection; None now inherits `egress`. The Agent Vault proxy (`LLM_VAULT_PROXY_URL`) still wins for the providers it routes, and now also covers the chat's global-provider path (`ChatConfig(provider=None)`), which used to bypass it like no other LLM client. Otherwise, without `egress` nothing changes. One helper builds the clients (`django_cfg.core.egress`), and a test fails when a module opens an HTTP client without it. Stage 2 uses it instead of the hosts-file passthrough and its smoke reads OpenRouter's model list through the proxy.

### Security
- **The model registry verifies TLS again.** `registry/models.py` fetched OpenRouter's model lists with `aiohttp.TCPConnector(ssl=False)`; it now uses the default verified connector.

### Changed
- **Pydantic 2.14.4 and pydantic-settings 2.16.4, raised together.** The floors are now `pydantic>=2.14.4` and `pydantic-settings>=2.16.4`: pydantic 2.14 does not work with pydantic-settings 2.14.2. Both `uv.lock` files moved: the package's and the sample's (the sample was on 2.12.5 / 2.13.1).
  - **Decimal in JSON Schema.** Pydantic 2.14 no longer adds a regex `pattern` to the string form of a `Decimal`. A model's `model_json_schema()` loses that `pattern`. Its serialization schema is now a plain `string`, and its validation schema is `anyOf: [number, string]`. The structured-output schema (`to_strict_json_schema`, used for `response_format=Model`) keeps sending a `Decimal` as one `number`, as before.
  - **pydantic-settings 2.15+ matches init keyword arguments without regard to case** when a settings class has `case_sensitive=False`. For example, in the sample project `EnvironmentConfig(DEBUG=False)` now sets `debug`; before, the argument was ignored. Values read from the environment and from `.env` load as before.
- **Config models.** These models now take `ConfigDict(...)` with the same keys in place of a plain-dict `model_config`:
  - `ApiKeys`, `LimitsConfig`, `RateLimitRule`, `RateLimitConfig`, `CacheConfig`, `DatabaseConfig`, `ServiceConfig`, `TelegramConfig` and `DjangoConfig`;
  - `DiscoveredExtension`, `BaseModuleSettings`, `FastAPIConfig` and webmail `ProviderSpec`.

  `BaseExtensionSettings` drops its class-based `Config`, which pydantic deprecated. Every field of `DjangoConfig` and of the config models in `django_cfg.models` now has a `description`.
- **Unknown keys are rejected (`extra="forbid"`).** A misspelt argument now raises an error; before, it was silently dropped. The models: `CORSConfig`, `DRFConfig`, `SpectacularConfig`, `SwaggerUISettings`, `RedocUISettings`, `TwoFactorConfig`, `AnalyticsConfig`, `AxesConfig`, `ConstanceConfig`, `ConstanceField`, `GeoConfig`, `IndexNowConfig`, `IndexNowSite`, `PaymentsConfig`, `SimpleHistoryConfig`, `StorageConfig`, `FileCleanupConfig`, `CDNPurgeConfig` and `S3StorageConfig`. The deprecated flat cleanup arguments of `StorageConfig` are still accepted, with their warning. `CurrencyConfig` still ignores unknown keys: projects pass it `default_currency`, which is not a field.
- `cleanup_old_jobs` and the pool monitor's timestamp no longer call the deprecated `datetime.utcnow()`. Neither result changes.

## [2.4.187] - 2026-12-08

### Fixed
- **Chat spend settles on the provider's own receipt (findings of several projects, 2026-12-08).** Before, every dispatched paid turn kept its full reservation as `unknown`, so an allocation ran out at the reserve bound rather than the real cost. Now `BoundedAttempt` reads OpenRouter's `usage.cost` and the generation id from the stream itself, one receipt for each physical request. A turn settles (`charged_micro_usd` = the sum, rounded up to micro-USD; receipt id `openrouter:<generation id>`) and returns the rest of its reservation only when every dispatched request answered 200 and streamed to `[DONE]` with a cost, and the sum fits the reservation. Any other case keeps the full hold as `unknown`, as before: an error such as 402, a cut, cancelled or detached stream, a missing or conflicting cost, or OpenAI direct (no cost field). Rows already `unknown` are not touched. The request body is unchanged: OpenRouter sends the usage chunk on every Chat Completions stream.

## [2.4.186] - 2026-12-08

### Added
- **MCP: connected at once from the site's setup pill (owner decision 6, 2026-12-08).** `POST /agent-setup/code` (signed-in person, the pill's press only) issues a one-time code: 10 minutes, one use, one live code per person, 10 per hour. `POST /agent-setup/exchange` `{"code"}` (body only, 30 tries per address per 10 minutes) answers the setup profile's own access token for that person, living `oauth.setup_ttl` (new, 90 days, no refresh), with `header`, `endpoint` and a half-hidden `account`. It is revoked like every OAuth token (sign out everywhere, regenerate the API key, deactivate); when it ends the client meets the usual 401 and offers the OAuth sign-in. Both steps go to `MCPAuditLog` (`setup_code_issued`, `setup_code_exchanged`). `/agent-setup/prompt.md` gains step 1a: one shell command per client that exchanges the code and registers the server with `X-MCP-Access-Key` without printing the token, and the verify step reports the account. Without a code the page is the OAuth path as before. Code: `django_mcp/distribution/setup_code.py`, `oauth.issue_setup_access`.
- **Ready chat: public audience for anonymous visitors (Chat Harness V2, `@dev/active/chat-public-audience`).** `ChatConfig` gains:
  - `audience` (`"signed_in"` default | `"public"`) and `public_kinds`, which is required for public;
  - `visitor_messages`, `visitor_ip_messages`, `visitor_send_rate`, `visitor_token_days`, `visitor_prune_days`;
  - `send_rate`, the per-minute cap for everyone.

  A public mount adds:
  - `POST visitor/`: a signed, expiring token, with an HttpOnly cookie for reloads and a cap on new tokens per IP;
  - `X-Visitor-Token` identity;
  - `POST threads/<id>/claim/`, which needs a sign-in and the owning token, moves one thread with no copy and revokes the token;
  - a nightly `prune_visitors`.

  New problem code `sign_in_required` (401) when a visitor's daily cap (per token or per IP) is reached. `ChatProblem.code` gains the value, so regenerate clients.

  Library pieces:
  - `chat.visitors.VisitorTokens`, `chat.actor.request_actor`, `ChatService.claim`, `errors.SignInRequired`;
  - `urls(..., visitors=, ip_of=, public_kinds=)`;
  - every chat response now varies on `Authorization`, `Cookie` and `X-Visitor-Token`;
  - `ops.prune(..., only=)`;
  - `x-visitor-token` joins the default CORS allowed headers.

  Guards:
  - the caps fail closed on an unknown client address;
  - IPv6 is counted per /64;
  - `audience="public"` requires `daily_token_budget` and refuses `spend`, a database knowledge binding and `vectors`;
  - system check `cfg_chat.E001`/`W001` for a dummy or per-process cache;
  - `claimed_at` (in migration 0006) keeps pre-claim messages off the user's cap.

  Signed-in mounts are unchanged. Docs: `chat-app.md`. Tests: `apps/tools/chat/tests/test_public_api.py`, covering the isolation matrix.
- **Chat: one actor contract for users and anonymous visitors (Chat Harness V1, `@dev/active/chat-public-audience`).** New `chat.actor`: `ChatActor` (a user or a visitor known only by an HMAC of its token, plus the request's site and a salted IP hash for cache counters), `visitor_key`, `supports_visitors`.
  - `ThreadQuerySet.for_actor` is the tenancy filter (`for_owner` stays as its alias), and `ChatService.create/get/list_for/check_quota/begin` take a user or an actor.
  - `KindScope` gains `actor` and `site`. `urls(..., actor_of=)` lets a host decide the actor per request; the ready app fixes the site with `core.site.site_key`.
  - The ready app's thread table can hold a visitor's thread: migration `cfg_chat.0006` makes `owner` nullable, adds `visitor`, a partial index and a check constraint (exactly one actor). It is additive and changes no existing row.
  - Hosts that pass a user or their own actor object (rooms, host visitor tokens) see no change in their hooks. Nothing is public yet: the public mount is V2.
  - Docs: `chat/@docs/actors.md`. Tests: `apps/tools/chat/tests/test_actor.py`.
- **Chat knowledge folder: `status:` in front matter is the approval switch (Chat Harness K1, `@dev/active/chat-public-audience`).** No `status:` or `status: approved`: the model sees the file, as before. `status: draft`: hidden from search, the tree and `kb_read` until it says `approved`. Any other value (a typo) is hidden too and is a `kb_check` error. `kb_check` counts `approved=`, `drafts=`, `unknown_status=` in its summary line, reports each draft as info, says when a link points at a hidden file, and gets `--require-approved` (a draft fails the check). `check_dir(..., require_approved=True)` for host tests. Existing folders change nothing. The database knowledge app is unchanged (it has its own revision states). Docs: `chat-knowledge.md`. Tests: `chat/tests/test_knowledge_status.py`.
- **Ready chat: lead capture, "talk to a person" (Chat Harness H0).** `ChatConfig.handoff = ChatHandoffConfig(consent_text=..., consent_version=..., on_handoff=..., telegram=...)` (None = off). The default kind gains the tool `request_human`; its card (`ui_payload` kind `request_human`) carries the summary and the consent text. New route `POST threads/<id>/handoff/` (only when on): consent to the shown version is required, contact is validated (email or phone), stored sealed in the new table `cfg_chat_handoff` (migration 0007, `thread` is `SET_NULL`), one per thread, capped per actor and per IP; `on_handoff(handoff, contact)` and the optional Telegram note run after commit and cannot lose the lead. Nightly `prune_handoffs` (`retention_days`, 180). Library pieces: `chat.handoff.request_human_tool`, `Consent`, `HandoffDesk`, `AbstractHandoff`, `seal`/`unseal`; `urls(..., handoff=)`.

### Fixed
- **Chat quota: an actor without an owner id no longer counts every ownerless thread.** `MessageQuerySet.sent_by` filtered `thread__owner_id=user.pk`; with `pk=None` (an anonymous user, or a host actor without a pk) that became `owner IS NULL` and counted every visitor's or room's messages. It now matches nothing for such an actor, and `for_owner`/`for_actor` return nothing instead of every ownerless thread.

### Changed (breaking for password sign-in)
- **The password grant (`POST /cfg/accounts/token/`, email + password without an email code) is off by default.** Owner rule, 2026-12-08: sign-in by a one-time code sent to the email is mandatory and universal. New `DjangoConfig.password_login: bool = False`; while off the route answers 404 and checks nothing (refresh and blacklist are unchanged). A project that needs it (a CLI, a service account, a synthetic test host) sets `password_login=True` by the owner's decision. Found in a project's production: the grant was open with no switch. Tests: `accounts/tests/test_password_login.py`.

### Changed (breaking for hosts with MCP OAuth)
- **The MCP OAuth consent page moved to a host route: deploy this backend only together with the new frontend.** `oauth/authorize` now redirects the signed-in person to `<site_url>/connect/mcp/authorize` (the signed request only in the fragment), where the host mounts `McpConsentPage` from `@djangocfg/widget-mcp` ≥ 0.4.50 with `@djangocfg/layouts` ≥ 2.1.696. Before, the default was the Settings dialog (`<site_url>/#settings/mcp`). A host whose frontend lacks that route breaks MCP sign-in for every assistant (found in a project's production, rolled back to 2.4.185). Ship django-cfg ≥ 2.4.186, the npm packages, `McpConsentPage` on that route and `McpSetupButton` in one release. A host with its own consent page sets `MCPOAuthConfig.consent_url`. Added to these notes after the fact (2026-12-08).

## [2.4.185] - 2026-12-08

### Security
- `django_mcp` OAuth: `oauth/approve/` grants only on a JSON boolean `allow: true` that the consent page sends after the user presses Allow; `false` denies as before, and a missing or non-boolean `allow` (`"true"`, `1`, `null`, form-encoded values) is now a 400 with no redirect. **This alone does not close the consent issue:** `@djangocfg/widget-mcp` ≤ 0.4.48 approves on its own as soon as a signed-in user opens `#settings/mcp?request=…`, and it sends a real `true`. Update the widget together with this release (see the npm changelog). A custom consent page that posted anything other than a boolean must now send `true`/`false`.

### Added
- `django_mcp` OAuth: opt-in OAuth Client ID Metadata Documents (`enable_public_profile(..., oauth_client_metadata_documents=True)`, `enable_oauth(..., client_metadata_documents=True)` or `MCPOAuthConfig(client_metadata_documents=True)`), the registration the MCP spec (2026-07-28) prefers over the now-deprecated dynamic registration. The server metadata then advertises `client_id_metadata_document_supported`, and an HTTPS `client_id` is fetched and checked: public hosts only (every resolved address globally routable), no redirects, 6 s for the whole download, 16 KiB, at most 10 fetches per host per minute, JSON whose `client_id` equals the URL, no shared secret; its `redirect_uris` are narrowed to the existing callback/loopback policy, loopback matches on any port. Cached by `Cache-Control` (1 min–1 day), failures for 1 min. The live Claude Code and ChatGPT documents parse (connections with them not yet tried). The signed consent request gains `via`, the host that published the document. Dynamic registration is unchanged; with the option off nothing changes. Needs outbound HTTPS from the app.
- `django_mcp`: opt-in public page `/agent-setup/prompt.md` (`MCPConfigBuilder.publish_setup_prompt(display_name, public_origin)`): a credential-free Markdown description of how assistants connect to one OAuth profile (endpoint, sign-in, hosted vs. local clients, "connected" means a successful read). Same bytes for every visitor, `no-store`, only on the configured HTTPS origin's host, and only for an OAuth profile with restricted reads and an explicit tool list; 404 otherwise. It describes rather than instructs, so a copied setup prompt never depends on an agent obeying a fetched page.

## [2.4.184] - 2026-12-07

### Fixed
- OpenAPI: pin `OAuthProviderEnum` to the accounts `OAuthProvider` choices in the default `enum_name_overrides`. A project with its own `github`/`google` choice set made auto-discovery skip the set as ambiguous, so the accounts OAuth endpoints produced a hash-suffixed `Provider…Enum` and an `IdEnum` "multiple names" warning, which stops `make gen`. A project that sets its own `enum_name_overrides` replaces the defaults and should keep this entry.

## [2.4.183] - 2026-12-07

### Fixed
- `django_monitor`: browser errors from crawler renderers (`device_type == "bot"`, e.g. Googlebot) are still stored and logged but no longer sent to Telegram.
- `django_monitor`: frontend error alerts are grouped by a normalised key (event type + message + first frame with UUIDs, hex ids and numbers masked), so one failing route with per-object ids is one alert line instead of a new immediate alert per id. The printed fingerprint is unchanged. `notify_server_event()` gains an optional `alert_key`.
- `django_telegram`: the queue honours a Telegram 429 `retry_after` (capped at 60 s) and retries once instead of logging an error per throttled message.

## [2.4.182] - 2026-12-07

### Security
- Raise transitive dependency floors to `dnspython>=2.9.2` and `soupsieve>=4.1.4` so downstream resolution cannot select vulnerable email DNS or CSS selector engine releases.
- Behaviour note for consumers: Soup Sieve 4.x no longer matches elements inside `<template>` content with BeautifulSoup `select()`/`select_one()` (e.g. `template p`, `a[href]` inside a template now return nothing). `find_all()` and `get_text()` are unchanged. Django-CFG itself does not call `select()`; downstream code that scrapes `<template>` content via CSS selectors must switch to `find_all()` or traverse `template.contents`.

## [2.4.181] - 2026-12-06

### Fixed
- `EmailConfig.password` is excluded from Pydantic model displays while remaining available to the SMTP backend.

## [2.4.180] - 2026-12-06

### Fixed
- `SmartTestRunner` uses Django’s PostgreSQL test database name through migration and teardown. `--keepdb` preserves existing data, and a failed setup restores the connection settings for a retry.

## [2.4.179] - 2026-12-06

### Fixed
- The welcome email preview delivers to the address supplied on the command line when another account supplies the name and language through `--as-user`. The Mailer log records that delivery address.

## [2.4.178] - 2026-12-06

### Fixed
- Lead notifications keep channel results and retries on the outbox writer. An expired worker stops before sending another channel after a successor takes over.

## [2.4.177] - 2026-12-06

### Fixed
- Forward geocoding flags a provider result whose country conflicts with the requested ISO2 code. Lookups retry older conflicting cache entries and can cache a corrected result.

## [2.4.176] - 2026-12-06

### Fixed
- The Notion outbox ignores a late result after another worker takes over a delivery. The accepted page, retry state and pending announcement stay with the worker that holds the claim.

## [2.4.175] - 2026-12-06

### Fixed
- Mailer keeps delivery outcomes on the database that recorded the attempt. Optional logging and account lookups isolate failures on the routed connection so the caller can finish its transaction.

## [2.4.174] - 2026-12-06

### Fixed
- The welcome letter now follows the commit of its OTP or OAuth verification. An account transaction or savepoint that rolls back sends no welcome.

## [2.4.173] - 2026-12-06

### Added
- `notion_doctor --require-read` exits with an error when the integration cannot read a configured target schema. The default check continues to support insert-only integrations.

### Fixed
- Accounts can render welcome mail on a clean installation from its packaged HTML and text templates. Existing product overrides keep precedence.
- `send_welcome_email` waits for the framework’s email attempts and exits with an error if the 30-second wait expires. Concurrent waiters now count senders that are still starting.

## [2.4.172] - 2026-12-06

### Changed
- Geo imports its pinned country, state and city data from installed package resources. Both startup and `geo_populate` work offline and with read-only installations.
- Mailer owns the delivery-log writes for early send intents and previously completed attempts. The transport and log schema remain compatible.

### Fixed
- Currency conversion reuses a fresh stored rate after either a single lookup or a bulk cache warm-up. Lookups preserve provider metadata and respect database routing and transaction boundaries.

## [2.4.171] - 2026-12-06

### Changed
- Mailer exposes `fill_placeholders` in `django_cfg.apps.system.mailer.services.copy_rendering` for stored letter subjects and bodies. The template tag and its Python imports remain compatible.

## [2.4.170] - 2026-12-06

### Fixed
- Geo startup imports only the countries configured by the project. Running `manage.py geo_populate` now leaves the import to the command, including when it overrides the configured countries.

## [2.4.169] - 2026-12-06

### Changed
- Move the Currency stale-rate bulk update into the rate service. Existing queued jobs keep their task path, arguments, cutoff and result.

## [2.4.168] - 2026-12-06

### Added
- Read selected Notion text properties by page ID with `read_data_source_rows`. Reconciliation preserves distinct pages that share a key and receives a result only after complete pagination.

## [2.4.167] - 2026-12-06

### Added
- Emit `notion_outbox_dead` after a committed worker dead-row transition so projects can route alerts without including lead data.

### Fixed
- Stop Notion model export before any writes when a remote query is incomplete or pagination is invalid.

## [2.4.166] - 2026-12-06

### Added
- Opt-in `rqworker_groups` command for one dedicated worker container with independently reserved native RQ processes, group-aware readiness and bounded shutdown. Existing worker and cron commands remain compatible.

## [2.4.165] - 2026-12-06

### Security
- Django LLM engine 2.0.0: qualify the native Pydantic AI Harness 0.79 / Pydantic AI 2.79 / Monty 1.7 / OpenAI SDK 3.50 dependency stack and the AnyIO 4.14.2 security floor. Replace the obsolete CodeMode REPL override with finite native nested-call, memory, execution and host-interaction bounds.
- CodeMode requires an explicit host read allowlist; approval-gated, deferred and external tools remain native. Remove the historical product-specific default.
- Respect typed failed, denied, interrupted and retried tool outcomes. Do not invoke successful-return callbacks or derive action evidence from them, or from replayed prior turns. Preserve run-wide usage-limit failures through the existing tool guard.

## [2.4.164] - 2026-12-06

### Security
- Require patched PyJWT, aiohttp, urllib3, multidict and sqlparse versions for the common authentication, HTTP and Django database stack. Resolve compatible yarl and replace the yanked Mako artifact in the canonical lock. No new authentication or provider policy.

## [2.4.163] - 2026-12-05

### Security
- Public API CORS no longer grants credentials to arbitrary origins on matching paths. Explicit trusted origins retain the existing configured policy; public preflight uses a static header list and allowed methods. Authentication and CSRF remain independent.
- Require Pillow 13.0.0 or a later supported 13.x patch. This adopts the upstream October 16 security release in the shared image processing stack; the verified canonical lock changes only Pillow and its own dependency metadata.

## [2.4.162] - 2026-12-05

### Fixed
- Require Django REST framework 3.18.3+ (<4.0) with the Django 6.1.4 baseline. Older DRF releases import a removed Django cache helper and fail at startup; 3.18.2 contains Django 6.1 support and security fixes, and 3.18.3 includes the subsequent compatibility correction.

## [2.4.161] - 2026-12-05

### Changed
- Django 6.1.4 is now the minimum supported Django version; support for the 5.2 and 6.0 lines and the old django52 extra is withdrawn. The canonical development lock and CI target the 6.1 series. Upgrade consuming projects through their existing frozen dependency and runtime gates.

### Fixed
- Preserve Django 6.1 native model fetch modes in CustomUser.from_db while keeping the existing session-cutoff snapshot and older supported loading contract.
- Pin the existing realtime CID HMAC algorithm explicitly, preserving issued identifiers across Django upgrades.
- Use Pydantic 2 configuration and field serialization for the internal RQ job/worker models without changing their flat JSON wire.

## [2.4.160] - 2026-12-05

### Fixed
- DRF bootstrap invalidates cached settings through its own reload API. Generating a candidate Django configuration after startup no longer reseeds live DRF settings. Normal settings overrides retain their cache invalidation behavior.

## [2.4.159] - 2026-12-05

### Added
- Django LLM engine 1.16.0: opt-in vendor-neutral tool_chat_light, tool_chat_balanced and tool_chat_strong task profiles resolve exactly one explicitly reviewed model through existing task configuration. No default candidate, automatic escalation or change to the coding ladder. Use the existing ChatConfig/ChatKind and immutable monetary binding; no new runtime or database migration.

## [2.4.158] - 2026-12-05

### Security
- Optional strict staff Django Admin MFA in AdminAccessConfig: native password login plus confirmed primary TOTP or an admitted one-time recovery code, session-bound proof, private-host/CSRF checks, expiry and revocation. No password-only enrollment or customer JWT promotion; default account/Admin behavior remains opt-in.
- Serialize TOTP device verification and consume monotonically increasing time steps across account and Admin challenges, preventing replay through independent challenges. Add accounts and TOTP migrations; apply before replacing application workers.

## [2.4.157] - 2026-12-05

### Added
- Optional shared signed visitor verification from explicitly configured socket peers, with visitor IP and public site origin accessors; existing edge, REMOTE_ADDR and authorization behavior retained.
- Opt-in strict atomic Redis request admission, explicit method charging and verified-visitor attribution, separate from legacy counters.
- Web TypeScript generator can emit reviewed typed browser operation candidates from OpenAPI, including the exact DRF UUID regex equivalent; unsupported constraints fail generation without granting permission.

### Fixed
- First-party analytics and monitor attribution can use the verified visitor context behind a shared frontend peer while preserving their direct-mode fallbacks.

## [2.4.156] - 2026-12-05

### Added
- Optional PostgreSQL/pgvector document Knowledge Base: native Django collection grants, immutable Markdown revisions and private admin, bounded import, index health, and the existing Harness browse/search/outline/read tools with exact revision citations.
- Automatic pending-index recovery through the existing RQ/cron infrastructure and a single framework-owned multilingual OpenRouter embedding profile. External embedding requests require an explicitly approved finite allocation; no configured connection means local lexical retrieval.
- Independent, default-off knowledge tools in the existing authenticated MCP connector; optional explicitly admitted hybrid search. Native Django Groups binding supports the guarded monetary Harness path; custom tenant callbacks are not admitted to paid Harness.

### Security
- Database knowledge rechecks current collection/visibility grants, refuses historical tool-result replay in paid native bindings, protects internal models and operator metrics from generic MCP reads, and omits private retrieval query/path details from traces.

## [2.4.155] - 2026-12-04

### Added
- `notion_outbox_health --json`: local, read-only Notion outbox counts and oldest pending/backlog ages; dead or unavailable states exit nonzero without disclosing lead payloads or diagnostics.

## [2.4.154] - 2026-12-04

### Fixed
- The exposure audit probes mounted dashboard endpoints and includes public API and site origins declared in Django configuration.

## [2.4.153] - 2026-12-04

### Security
- Guard Django admin and framework operator routes by private host, and audit public reachability with `cfg exposure check`.

### Added
- Generate a reviewed same-origin proxy allow-list in web TypeScript targets through `browser_tags` and `x-cfg-browser`.

## [2.4.152] - 2026-12-04

### Added
- AI crawler policy adds the opt-in `protect-commercial` mode. It reserves AI training while search and user-triggered assistants follow ordinary site access rules. Existing allow and deny configurations retain their behavior.

## [2.4.151] - 2026-12-04

### Added
- Opt-in chat monetary admission: immutable reviewed `ChatSpendRate` / `ChatSpendConfig`, one common reservation/dispatch lifecycle, a storage-neutral `SpendLedger`, and a durable PostgreSQL ready-app adapter. Finite allocations never auto-renew; outstanding obligations survive expiry, restart and chat pruning. `cfg_chat.0005_chat_spend` adds the accounting tables and immutability guards without changing existing chat columns.
- The bounded explicit-provider path disables SDK/transport retries and model/provider fallbacks, caps physical requests and request bytes, and reserves separately reviewed billable input/output ceilings. Static local FTS knowledge and explicitly reviewed non-inference tools remain supported; unsupported side paths fail closed. After any physical request the first policy retains the full reservation until complete authoritative reconciliation; token estimates never refund it.

### Fixed
- Paid chat snapshots its accepted provider/configuration, fences duplicate dispatch readers, keeps a losing reader from closing an active producer, suppresses unreserved title calls after policy reload, and keeps accounting inside detached producer lifetime. Legacy-to-monetary reload cannot dispatch an unreserved turn.

## [2.4.150] - 2026-12-04

### Added
- Ready chat and direct `ChatPolicy` accept a secret-safe `ChatProviderConfig` for OpenRouter or OpenAI. Every model fallback uses that explicit connection without consulting shared LLM keys; omitted configuration preserves existing routing. Reviewed Markdown knowledge remains available.

### Security
- Explicit chat connections pin the provider endpoint and reject ambient SDK header, organization, project and admin-key overrides that could replace authorization or billing context. Unsupported auxiliary title, attachment and chat-history embedding paths fail closed instead of charging a shared credential. Secret fields are masked in representations and validation messages.

## [2.4.149] - 2026-12-04

### Security
- Settings generation errors no longer dump configuration values or chain unsanitized underlying exceptions. Diagnostics identify the failed stage, exception class and declared field types; credential-like fields are masked. Redis startup logging and environment detection errors no longer print connection strings or process environment values.

### Added
- Ready chat: `ChatConfig.authentication_classes` optionally replaces global DRF authentication with a nonempty explicit list, allowing a customer assistant to reject machine credentials while retaining session-aware JWT and thread ownership. Invalid configuration fails closed; omitted settings preserve compatibility.

## [2.4.148] - 2026-12-03

### Changed
- OTP email subjects start with the exact code and localized site-specific sign-in wording; the body and preheader remain unchanged. Legacy stored subjects and template titles cannot replace the protected envelope.

### Security
- Protected OTP subjects are redacted from EmailLog, gateway bounce and suppression diagnostics, and transport error details. Provider metadata and recipient notification settings remain outside the framework.

## [2.4.147] - 2026-12-03

### Security
- TOTP 2FA: a completed 2FA challenge is single-use. `TwoFactorSessionService.verify_session` returned True for an already verified session without checking the code, so `POST /cfg/totp/verify/` and `/cfg/totp/verify/backup/` minted fresh JWT tokens for any code while the session was inside its expiry window. Now only a pending session can be verified; a verified, failed or expired one returns False and the endpoints answer 400 `SESSION_ALREADY_USED` for an already used session without issuing tokens. Verification re-loads the session with `select_for_update()` and decides on the locked row, so concurrent requests cannot both succeed; a rejected replay changes nothing (no attempt counted, no status change, no backup code consumed), so `is_verified`/`is_recently_verified` keep working. Backup codes are consumed with a locked lookup and a conditional update, so one code cannot pass twice concurrently. `verify/backup/` now refuses a locked session with 403 `MAX_ATTEMPTS_EXCEEDED` like `verify/`.

## [2.4.146] - 2026-12-03

### Fixed
- Notion outbox capture now follows the actual source save alias and queues delivery only after the destination commits; rollback on a separate source database can no longer publish a lead that was not saved. Same-alias atomic capture and stable keys are preserved.

## [2.4.145] - 2026-12-03

### Added
- AI agent policy: `DjangoConfig.ai_agents = AIAgentPolicy(mode="deny", policy_url=...)` tells AI agents the site is off-limits. Deny serves `/robots.txt` (AI crawler and fetcher token group, `Content-Signal` and `Content-Usage` in the `*` group, never `Disallow: /` for `*`), `/.well-known/tdmrep.json` and `/cfg/ai-agents/`, and adds `X-Robots-Tag: noai, noimageai`, `Content-Usage`, `tdm-reservation` and a terms-of-service `Link` to every response. Optional `refuse_identified` answers 403 to `Claude-Agent` and `Google-Agent`; an unverified `Signature-Agent` header is refused only with `trust_unverified_signature_agent`. Default `allow` emits nothing.

### Changed
- `NoIndexMiddleware` merges `noindex, nofollow, noarchive` into an existing `X-Robots-Tag` instead of replacing it.

## [2.4.144] - 2026-12-03

### Fixed
- Generator schema drift checks use the committed per-group SDK slices, not the intermediate generation directory, and report missing or stale consumer slices even when intermediate output is fresh.

## [2.4.143] - 2026-12-03

### Fixed
- Database routing: configured TEST.MIRROR no longer admits routed schema on an ordinary primary database. Actual Django test bootstrap and mirror reads share the test source alias.

## [2.4.142] - 2026-12-02

### Fixed
- Account session cutoff now applies to JWT refresh before stock rotation and to MCP OAuth access, refresh and authorization codes; stale exchanges cannot inherit a newer session generation.

## [2.4.141] - 2026-12-02

### Fixed
- ORM generation: public `ORM(exclude_models=["app_label.ModelName"])` forwards exact exclusions to FastAPI and Pydantic targets; unknown model labels fail before writing output.

## [2.4.140] - 2026-12-02

### Fixed

- Practice: `practice-sync` also stages the vendored shared rules (the folders the lock names under `kinds`); they were left unstaged, so a practice update committed the lock without its rules. The `pre-commit` hook accepts staged shared rules that are byte-identical to the release in `@agents`, so such a split update can still be completed.
- `practice-check` finds a hook wrapper named as `$CLAUDE_PROJECT_DIR/<path>.sh` (or `${CLAUDE_PROJECT_DIR}`), quoted or not.
- Practice session-start hook (`claude-settings.example.json`): `@agents` is initialised only when it is empty; an update on every start raced on the git index where several agents share a checkout, and reset a submodule moved on purpose. `practice-check` also finds `session-start.sh` behind a wrapper script the hook names.

### Added

- PyPI Trusted Publishing: `make release` (`python -m devops release --via-ci`) bumps, builds and checks, pushes, regenerates the public mirror, proves the mirror builds the same wheel, and tags it `pypi-v<version>`; the mirror's new `.github/workflows/pypi-publish.yml` builds from the tag and uploads with OIDC and attestations (no token, no twine on the host; a version PyPI has is skipped). The mirror's generated `pyproject.toml` anchors its sdist includes to the root, so the sdist no longer picks up every `README.md`/`LICENSE` of the public tree. `make release-twine` keeps the old direct upload for the transition; `release-finish` runs locally on the build host. Practice `workflow/base/npm-packages.md` becomes `publishing-packages.md`, covering npm and PyPI (trusted publisher setup, release by tag, yank rollback).
- Practice `build-host.md`: one branch of truth on the build host (lanes land by rebase and push); a second long-lived branch is a temporary migration state merged into `main` at the end of every batch; the laptop is a fast-forward mirror, committing only the owner's inbox drops.
- Practice `workflow/base/npm-packages.md`: how any project publishes its own npm packages — Trusted Publishing from cloud CI (OIDC), a public repository or public mirror for provenance, a release is an `npm-v*` tag, only missing versions publish, the owner's one-time `npm trust` and the 2FA lock, rollback; never a stored 2FA seed or a bypass token.
- Practice design: pictures live in Git (owner inbox, references, idea rounds, discovery captures of the product and competitors); only renders a committed source regenerates stay out; size guidance; an inbox is committed, never ignored (`design/layout.md`).
- Practice design flow, stage 1 `design/discover.md`: every new design starts with the product's business logic and a study of competitors' interfaces (browser captures with the capture tool, image search, stores), distilled into a skeleton of page families, navigation and patterns that the brief, the idea round and the wireframes build on; the best competitor screen per family becomes the first reference of the idea round, award references second. Template `discovery/product-model.md` and `discovery/competitors.md`; `generate-first.md` and the `design-directions` skill start from it.
- npm Trusted Publishing: the public mirror ships `.github/workflows/npm-publish.yml` (tag `npm-v*`, OIDC, `environment: npm`, npm >= 11.5.1, provenance); the frontend publisher gains `publish --only-missing` (exactly the committed versions npm lacks; a re-run is a no-op) and `--oidc` (no `npm whoami`, no OTP; implied in GitHub Actions); `make npm-trust` / `make npm-trust-lock` run the owner's one-time `npm trust github` and `npm access set mfa=publish` over the publisher's own package list; `make fix-repository` moves `repository.directory` to `docker-cfg/frontend/...`.
- Practice `workflow/base/concurrency.md`: resource-aware execution, "lock the resource, not the workflow" — operation classes (external API, lightweight, network, CPU, GPU, memory, shared-state, exclusive), per-stage locks, host budgets from measurement, paid external calls never retried on an uncertain outcome, machine-readable lock owners, the justified serializations, acceptance tests, and how to audit a project. Linked from INDEX and `working-rules.md` (sessions are kept apart by claimed paths, never by the project).
- Shared frontend rules (navigation): in an application shell the detail of one record opens in the right panel beside the list, one item at a time, URL-named (`?panel=`), kept across navigation until Close, Escape or Back, a drawer when narrow; lists, settings, whole objects and multi-step flows stay pages, confirmations stay dialogs, and a public site's indexable records stay routes. From a product client audit.
- Shared frontend rules: `general/localisation.md`, the localisation standard (locale tiers from one data-only code list, one message resolver for the app and Storybook, the structure / value / rendered gates with exact reviewed exceptions, data provenance marking, the design faults that leak English) and `djangocfg/localisation.md`, its recipe with `@djangocfg/i18n` and `next-intl` (layers, `useLocaleSwitcher` and `t.rich` traps, where each gate runs). Proven in a product pilot; `storybook-first.md` links the rendered gate.
- Practice design template: real folders in stage order, each with a README (what lands there, naming, gate): `explorations/<date>-<family>/` with `prompts/` for the idea rounds (replaces the flat `generated/`), `discovery/` with `route-inventory.md` and an `as-is.md` audit (retain / improve / merge / remove / add), wireframe levels `l1-global-shell/` to `l4-atlas/`, `visual/`, `visual_new/`, `archive/`, `plans/handoff.md`, `specs/family-template.md`, `checkpoints/assets/`; the template README maps each stage to where its output lands.
- Practice `design/discovery/capture.mjs`: brownfield captures, one route per page family at 1440 and 390, read-only GET, full page, with an `index.json` (status, final URL, widths, title); config `capture.example.json`, a family may expect a non-2xx status (the 404 page).

### Changed

- Frontend publisher: the "widget identical to npm" skip is decided in the plan, so `bump` (and `plan`) leave an unchanged widget at its published version instead of writing a version only `publish` would later drop.
- Practice Storybook workbench: the addon panel starts closed (`showPanel: false` in `.storybook/manager.ts`; A opens it); the canonical `manager.ts` sets it.
- Practice design, idea round (stage 2): the default is one idea sheet per page family, three full-page directions A B C side by side in one picture, the model choosing the structures inside the fixed look; three separate pictures only for a family judged at full width or after the sheet failed twice. Measured: one picture and one upload instead of three, under two minutes instead of about fourteen, structures still distinct; the sheet does not test desktop width (the wireframe does) and the model writes copy where the brief gives none, so the brief gives every string. `generate-first.md`, `prompt-template.md` ("An idea sheet") and the design-directions skill.
- Practice build host: a one-time preview link works only after the owner turns previews on for that agent; a refusal means ask the owner.

## [2.4.139] - 2026-12-02

### Added

- Practice: skills in the open Agent Skills format (`workflow/base/skills/`: design-directions, practice-update, run-gate-and-explain, upstream-a-lesson). `PRACTICE_SKILLS=claude,agents` makes `practice-update` link them into `.claude/skills` and `.agents/skills` (the project's own skills are left alone; `practice-check` checks the links); `INDEX.md` links the skills list for agents without skill support; the publish gate lints every skill (name equals folder, description says when and when not, body under 500 lines).
- Practice: git hooks that reach every writer that commits (`workflow/base/githooks/`: `pre-commit` refuses edits of the copied shared rules outside a practice update and, with `leak-scan`, added keys or tokens; `pre-push` refuses deleting or rewriting `main`/`master`). `make practice-githooks` installs one-line wrappers per clone; `PRACTICE_GITHOOKS=1` makes `practice-update` install them.
- Practice: `workflow/base/hooks.md` — which layer reaches which writer (git hooks, gates, skills, Claude permissions, Claude hooks), the hook contract (exit 2 only, fail-open, fast and local, short factual output, pinned code, tested), where Claude Code reads settings, skills and `AGENTS.md` (`@AGENTS.md` import when `CLAUDE.md` exists). The settings example adds `permissions.deny` for the shared layer and the owner's credential files.
- Practice: `workflow/base/session-start.sh`, the session-start hook's logic. The project hook is one stable line that initialises `@agents` and calls it, so the hook updates with the practice tag; a project below the git root also puts the line at the root with its dir. `practice-check` prints a note (not a failure) when no hook calls it; `practice-update` never writes `.claude/`.

### Fixed

- `django_llm`: `google/gemini-2.5-flash` is gone from every default ladder and the vision `balanced` preset. OpenRouter withdrew it on 2026-12-01 (404 "no provider serves this model anymore"), so a fallback step that names it fails every call. CLASSIFY falls back to `gemini-2.5-flash-lite`, vision `balanced` uses `gemini-3.5-flash`. A project that sets the slug in `DJANGO_LLM_TASKS` must replace it there.
- Practice git hooks: `pre-commit` also catches shared rules at the project root (`@rules/shared/` with no folder before it); the installed wrapper says when `@agents` is empty instead of skipping silently.
- Practice: `practice-sync` stages the skill links with `-f`, so a project that ignores `.claude/*` (keeping only `settings.json`) still commits them.
- `@djangocfg/ui-core` `Tabs` underline variant: inactive tabs use the full muted colour (were 60% of it, about 2.5:1 on the page background, under WCAG AA).
- `@djangocfg/widget-forms` uploader: the "uploaded" badge on a solid `bg-success` uses `text-on-success`, not `text-success-foreground` (a text-on-tint token: dark where a theme sets it for pale success notices). Ships with the next npm release.
- `@djangocfg/ui-core` `Checkbox`: `checked="indeterminate"` draws a filled box with a minus (story `Indeterminate`); it drew the same check as "all", so a partly selected "Select all" read as full.
- `@djangocfg/ui-core` touch targets: on phones an unchecked checkbox, switch or radio named by `aria-label` no longer grows to 44px (the icon-only button rule matched it because its empty indicator has no child); the 44px hit area stays an invisible `::after`. Ships with the next npm release.
- Practice: `practice-status` reads the newest release from the repository's tags (`git ls-remote`), not the CDN-cached manifest that lagged a release; `practice-check` says when the `@agents` tag was checked on the host.
- Practice: `Makefile.practice` works for a project below the git root (the submodule is found by its gitlink, `.gitmodules` at the git root), and `practice-check` checks the `@agents` tag on the host when node runs in a dev image without git.

### Changed

- Practice: build host — how an agent looks at what is built (its own browser signed into one preview; headless only for fixed-width batch pictures with webfonts and a ready signal), machine scope for connected agents, and a disk section (free-space floor, owner retention, never another project's data); working rules — a contract change carries its regenerated clients and fixtures, and MCP tool descriptions are a budget.
- Practice design flow: each direction names a concrete art direction and every prompt carries an anti-default list (no night sky, glass, violet gradients, glowing objects), because a free look converges on the model's house style; content is "these words only" (no invented claims or numbers).

### Fixed

- Practice: shared-rule links that leave their kind (frontend to django, or into the framework frontend) are absolute URLs, so they work in a project; the practice export fails on a relative link that would break there.

### Changed

- Practice design flow: three named directions per page family that differ on purpose (hierarchy, layout, interaction, framing); prompts constrain what (hard rules, required elements, a few exact strings) and free how; shipped-product framing, craft rules, numbered image roles, iterate by edit with one change; picks across directions. Sparse-checkout step for `@agents`.

## [2.4.138] - 2026-12-01

### Added

- The public repository carries the practice as the root git submodule `@agents`, moved by `make practice-release` (`devops mirror-agents`); `django-cfg create-project` clones with submodules, so a new project starts with it.

## [2.4.137] - 2026-12-01

### Changed

- Practice 3.0: the practice repository is `cmdop-djangocfg-agents`, carried in each project as the git submodule `@agents` at the project root (was `@workflow/practice`); `@workflow/base` links to `../@agents/workflow/base`. The framework source keeps its publish checkout at `@agents` too.

## [2.4.136] - 2026-12-01

### Added

- Practice 2.0: each project carries the practice repository as a git submodule at `@workflow/practice` on a release tag; `@workflow/base` links into it and each kind's shared rules are copied from it. `make practice-update` adds or moves the submodule; `practice.mjs check` fails off-tag or on local changes; `status` says `EMPTY` in an uninitialised clone; the session-start hook initialises it. Projects include `Makefile.practice` with `-include`.
- Practice: `workflow/base/brief.md`, the agent brief (how framework, practice and project fit, the engineering and product stance, unattended work), first in the generated INDEX; the practice repository has `AGENTS.md` at its root, and the public repository's `AGENTS.md` points to it.
- Practice: the generated `@workflow/INDEX.md` lists each kind's own rules folder beside its shared one (`frontend/@rules/custom`, `django/@rules/custom`), so split projects get working links.

## [2.4.135] - 2026-12-01

### Added

- Practice: `design/brand.md` — the logo, wordmark and icons as one `@<project>/assets` package (mark as geometry, lettering generated once and traced, lock-ups and icons from code, Storybook board); linked from Distill, `layout.md` and the identity guide template.
- The practice has its own public repository and version: the workflow, the design flow and the shared rules. `make practice-release` publishes it through the mirror's privacy filter. Projects take it with `make practice-update`, which needs only git and node. `make update` still takes everything.
- `practice.mjs sync` writes `@workflow/INDEX.md` (shared first, then custom, and how the layers combine); `check` fails until the root `CLAUDE.md`/`AGENTS.md` links it. `status` reports whether a newer practice is out. The custom template ships a session-start hook (`claude-settings.example.json`) that runs `make practice-status`.
- The practice manifest names the django-cfg release it was exported against (`django_cfg`), and `make update` pins Python to it.
- Practice 1.1.0 adds:
  - `working-rules.md`: which rule wins, mindset, commits, status words, one report format, choosing the next batch (P0–P3), production change receipts, lessons and workflow review, parallel sessions, research, production review.
  - `custom-template/dev/`: a file-system kanban board with its contract (at most 3 active), plan and decision templates, the journal, the workarounds register and the deprecations register.
  - Design: `prompt-template.md`; `brief.md`, `generated/` and a fuller asset register with picks; decision-record rules, the checkpoint header, guide skeletons (identity, navigation, responsive with test widths, components, art direction), route coverage, the state matrix, rules for generated art, and the Storybook pick page.
  - Preview by compose label (`cmdop.preview.name`).
  - The generated `INDEX.md` links the working rules and the board.

### Changed

- Workflow base design flow, backward order. The new pages are `design/generate-first.md` and `custom-template` `ROADMAP.md`.
  1. An app brief (`brief.md`) starts every image prompt.
  2. An idea round per page family, with one free direction and one or two directions led by a named award quality.
  3. The owner picks; the numbered ideas from each pick go into the asset register.
  4. SVG wireframes are drawn from the picks.
  5. The final render attaches the wireframe as image 1 and the picked screen as image 2 (`wireframe-to-render.md`).
- Workflow base `design/wireframe-to-render.md`: the render prompt says "redesign" and never "keep the positions". A wireframe drawn before any design goes to the image model as words, never as an image. An attached wireframe anchors the layout, measured twice.
- Workflow base `build-host.md`: the toolbox has no `uv` yet; the page gives a pinned workaround for `make update`.

## [2.4.134] - 2026-12-01

### Added

- Workflow base: `design/wireframe-to-render.md`. An accepted wireframe is the reference image of its high-fidelity render. Its block labels are the chips the prompt annotates. The PNG comes from `render.mjs`. The wireframe path and the prompt are recorded as provenance.
- Workflow base: `build-host.md` "The dev image": every project builds the shared toolbox + Storybook dev image from `docker-cfg/` (tagged per project, `DEV_IMAGE` for the practice targets) and never forks the Dockerfile or builds on another project's image; the cold-cache first-run story-suite failure is noted.

### Fixed

- Workflow base: `practice.mjs sync` refuses a `--kind` folder outside the project or one holding non-Markdown files, and changes nothing. A mistyped `frontend=<app dir>` used to empty the whole app.
- `django_browser_reload` URLs are mounted whenever the app is installed (`config.debug`), not on `settings.DEBUG`; the test runner turned the latter off while the middleware still reversed `django_browser_reload:events`, failing tests with `KeyError`.

## [2.4.133] - 2026-12-01

### Added

- `@djangocfg/layouts` `LocaleSwitcher` `mobileSheet` (dropdown variant): on phones the language list opens as a bottom sheet (flag, native name, check; ui-core `ResponsiveSheet`) instead of the menu; new `LocaleSwitcherSheet` export. Off by default.
- `@djangocfg/ui-core` `Alert`: `success`, `warning` and `info` variants on the theme's status tokens (success and info are `role="status"`); `AlertTitle` takes `as` (`h2`-`h6`, `p`) so a notice fits the page outline. Story `StatusVariants`.

- Workflow base: `make update` syncs the practice first and pins the Python package to the version in `@workflow/practice.lock` (uv's index can lag a fresh release); `@djangocfg/*` still move to latest, they keep their own version line.
- Workflow base: `design/wireframes/frames.mjs` (site-shell L2 frames from a JSON config) and `render.mjs`; `storybook/pair.mjs --screens` pairs a story with a live HTML reference from a project story-to-screen map, `--theme` on both sides.
- Workflow base: any frame that receives the theme resolves system first (`storybook-first.md`); a brownfield product registers a story id or a wireframe as its reference in `design/assets.md`.

### Fixed

- `@djangocfg/ui-core` `Combobox`: the popover (a dialog) is named by its search placeholder (axe aria-dialog-name).
- `@djangocfg/ui-core` `Drawer` (and the mobile `Sidebar` built on it): closing from inside (a close button, a link) puts focus back on the control that opened it; vaul dropped it on `<body>`, only Escape restored it.
- `@djangocfg/widget-forms` `UploadDropzone`: with custom children the drop target keeps its visible text as its name instead of a fixed "Drag & drop" label (axe label-content-name-mismatch).

## [2.4.132] - 2026-12-01

### Added

- Shared base: the design flow, `workflow/base/design/` (stages from discovery to the hand-off with their gates, wireframe levels L1–L4 for an application or a site shell, the design folder and `family--composition--state.png` naming, visual intake, the review score, the acceptance record, checkpoints, implementation decisions over references, the done gate), and `custom-template/design/`, the skeleton a product copies once to `@design/`.

### Fixed

- `Makefile.practice`: `practice-check` without node or a dev image prints "SKIPPED ... not a pass" and exits 0 (`PRACTICE_STRICT=1` makes it fail); `PRACTICE_SRC` is resolved with `realpath`, so a source reached through a symlink mounts its target, and a missing source fails clearly. The template is meant to be included from the vendored base, not copied.
- `build-host.md`: agents reach the build host through CMDOP first (machine tools, private previews), SSH as the fallback; a dev server is exposed on the host's own machine, never through a laptop tunnel.
- `pair.mjs` finds playwright from the current directory first, so the vendored copy runs from the Storybook app of a pnpm workspace without a second copy; it waits for the story root instead of network idle, which a dev server's HMR socket never reaches.

## [2.4.131] - 2026-12-01

### Fixed

- Storybook workbench: a JSON import with `with { type: "json" }` no longer breaks a story. Next 16's SWC hard-codes `emitAssertForImportAttributes` and writes `assert`, which Chromium rejects; the canonical `main.ts` adds a post-transform Vite plugin that drops it, vendored with the base as `storybook/json-import-attributes.ts`.

## [2.4.130] - 2026-12-01

### Added

- Shared base: the Storybook theme rule (light, dark and system, starting on system; `.dark` on `<html>`; the manager follows the OS; no component forces a theme; every visual story checked in both themes) with a decorator recipe in WORKBENCH section 3.
- Shared base: `storybook/pair.mjs` is vendored with the base (the same file as the workbench's `scripts/pair.mjs`, held equal by a test), so products run it without copying.

### Fixed

- `Makefile.practice`: the dev-image node mounts the folder holding both the base and the rules (sync failed with "--rules is required"); `PY_DIR`, `FE_DIR` and `UV` for repositories with `django/` and `frontend/` or uv in a container; `uv lock --refresh-package` so a fresh release resolves; `DJANGOCFG_NPM=keep` leaves a deliberate `@djangocfg/*` line alone.

- `@djangocfg/ui-core` `Slider`: one thumb per value, so a range (`value={[min, max]}`) gets two draggable thumbs; `thumbLabels` names each ("Price, from" / "Price, to"). It rendered a single thumb whatever the value held. Ships with the next npm release.

## [2.4.129] - 2026-12-01

### Added

- Shared workflow base: `custom-template/Makefile.practice` with `make update` (Python lock, `@djangocfg/*` packages, practice sync and check in one command) and `make practice-check` (node, else the dev image, else `SKIPPED`, never a pass).
- Storybook workbench: a phone and desktop width probe in the done gate; a product without new concepts takes its accepted live release as the reference.

### Changed

- Base pages: the host route is named per project (machine tools by default, SSH where the owner chose it); running node through the dev image; every example passes `--project`; the public `workflow/base` vs source `@workflow/base` path; replacing a rules link with the vendored folder and committing it; the custom template reads the rules folders from `practice.lock`; WORKBENCH notes that BuildKit needs a tag, not a bare image id, in `FROM`.

## [2.4.128] - 2026-12-01

### Fixed

- Storybook workbench `pair` script: wait for the story's first rendered element, not any child; a theme provider that renders a `<script>` first no longer times the screenshot out.

## [2.4.127] - 2026-12-01

### Added

- Publish the shared development practice with every release: `workflow/base/` (the development cycle, build host and private previews, Storybook first, design guides, plans and journal, framework updates and change requests, a new-project checklist, a custom-layer template) and `rules/shared/{django,frontend}/`, under one `manifest.json` at the release version.
- `workflow/base/practice.mjs`: `sync` vendors the base and the rules into a project read-only (one rules folder per app kind), `check` fails on a local edit, a missing or extra file, or a stale lock.

### Changed

- Storybook workbench: Storybook 10.6.9, Vitest 5.1.2 and Playwright 1.65.1 as one version line; the `/mcp` endpoint for coding agents (`@storybook/addon-mcp`); a `pair` script that puts a story beside its reference; a dev image recipe; the sidebar and browser tab name the project.

## [2.4.126] - 2026-11-30

### Changed

- Show how a voice-capable AI client can work on an admitted CMDOP workspace, using a project's example.
- Retire the legacy Go installer and shell/PowerShell download shims. Existing projects keep their own code and data.
- Project creation now clones the complete Docker CFG Git checkout instead of extracting the removed legacy layout. `--force` preserves the previous directory.

## [2.4.125] - 2026-11-30

### Changed

- Feature the Admin and Dashboard, Realtime, observability, FastAPI generator, LLM services and Telegram modules in the shared README.
- Shorten the package summary and update the public contact email. No runtime behavior changes.

## [2.4.124] - 2026-11-30

### Changed

- Ship one public `docker-cfg/` workspace with Django, frontend, Storybook, Docs and a single Compose entry point. The installable Python package remains independent.
- Add one-command workspace startup, loopback browser and WebSocket forwarding, and an explicit owner-controlled CMDOP admission flow.
- Document the upgrade and rollback from the previous nested layout without replacing named data volumes. Require Docker Engine 28 or newer for loopback isolation.

## [2.4.123] - 2026-11-30

### Changed

- Keep the reference Rust client as disposable local generator output under Django's ignored `.generated/rust/` directory, rather than a committed sample crate.
- Document the Rust sample path and keep tracked TypeScript drift checks independent of optional Rust output. The public Docker quick start and application paths stay compatible.

## [2.4.122] - 2026-11-30

### Changed

- Consolidate the maintained reference application under Docker CFG and keep the public Git checkout standalone. Add root-level Docker setup and lifecycle commands.
- Synchronize the account OTP API schema and generated client validators. Refresh the README while retaining its approved CMDOP cover.

## [2.4.121] - 2026-11-30

### Added

- Add the CMDOP workspace cover to the project README and distribute the same WebP in the Python wheel and source distribution. No runtime behavior changed.

## [2.4.120] - 2026-11-30

### Removed

- Remove the built-in MCP connection tab and agent chat panel from Django Admin Overview, including the Overview-only key reveal/create routes, templates, helpers and styles. Keep the dashboard full-width, retain module status for superusers, and leave application MCP, agent and Chat APIs independent.

## [2.4.119] - 2026-11-29

### Changed

- Synchronize the public reference solution package manifests with the 17 already-published npm package versions: core packages 2.1.668 and the corresponding widget releases. No Python runtime behavior changes.

## [2.4.118] - 2026-11-29

### Added

- Support positive fractional-hour Axes cooldowns and validated native lockout field groups in AxesConfig. Existing unspecified lockout scope and environment defaults remain unchanged. The reference development project uses ten failures, fifteen-minute cooldown and combined username/IP scope; production and test preserve their previous policy.

## [2.4.117] - 2026-11-29

### Fixed

- Redirect GET/HEAD at the exact configured slashless admin root to its canonical trailing-slash URL, preserving the query and admin access policy. Leave the REST API APPEND_SLASH setting unchanged.

## [2.4.116] - 2026-11-29

### Security

- Restrict development and test-account OTP convenience to existing active, non-deleted regular accounts. Staff and superusers require real OTP validation in every environment; an unknown email never selects another account.

## [2.4.115] - 2026-11-28

### Security and integrity

- Use SHA-256 for geocoding, translation and sitemap cursor cache keys. Legacy cache entries are not reused; existing stored data is not deleted.
- Escape Mermaid diagram input and render errors as text; use Mermaid's strict security mode.
- Verify the generator manifest's complete output path and IndexNow's complete URL identity before trusting their existing indexed hashes.
- Preserve existing rate-limit namespaces, error-group fingerprints and deterministic knowledge/mock identifiers, explicitly identifying these hashes as non-cryptographic uses.

## [2.4.114] - 2026-11-28

### Added
- MCP profiles support opt-in scalar read projections, bounded predicates and explicit dedicated restricted readers. Explicit profile exposures no longer inherit global model grants. Existing hosts that relied on global grants must declare them on the appropriate profile.
- TypeScript generation accepts `typescript_profile="cli"`: standalone Fetch operations with generated Zod models and an explicit per-call API origin, without React Query, the frontend session runtime, mocks or realtime adapters. The default web profile is unchanged.

### Changed
- Python client generation pins openapi-python-client to 0.28.4 through uvx; the direct executable fallback must report that exact version.

### Fixed
- Restore package startup after the MCP scalar-read policy change: the flat model exposure builder accepts read_policy as a keyword-only argument without a duplicate keyword-only separator. This also restores startup for hosts with MCP disabled.

## [2.4.113] - 2026-11-25

### Added
- **Analytics tells people from crawlers.** Sessions now carry `interacted` and `engaged_sec`, reported by the browser SDK (`engagement` events: pointer, scroll, key, touch, and visible-and-active seconds). A crawler that runs JavaScript under a normal Chrome User-Agent never produces one. The dashboard shows *Human sessions* and *Human bounce* beside the raw bounce rate; before the SDK reports (old periods) they read "—" instead of a misleading 0%. Migration `0006_session_engagement`.
- **Analytics attributes pageviews to the signed-in user for token-auth SPAs.** The collect body accepts an optional `auth` access token (the beacon cannot send an Authorization header); the server verifies it with the same `JWTAuthenticationWithLastLogin` that guards the API, stores only the user id, and treats any failure as an anonymous hit. "Signed in" and per-user journeys now work without a session cookie.
- `timeseries()` returns `sessions` per day.

### Fixed
- The dashboard chart drew pageviews against a labelled axis and unique visitors against a second, unlabelled one (each normalised to its own maximum), so the visitors line looked higher than the bars. Both now share one axis; the legend says "unique visitors per day" and the hover readout adds sessions. The headline tile is renamed *Visitor-days*: visitor ids rotate daily, so the sum over a period is not a head count.

## [2.4.112] - 2026-11-25

### Added

- **django_notion: `connect(..., notify=False)`.** The row goes to Notion only:
  Telegram, the admin email and the acknowledgement letter are stamped as
  settled on purpose, and no notify job is queued. For a model whose own code
  already announces each row (a project's vehicle enquiries), so the desk is not
  told twice. The default stays `True`.

## [2.4.111] - 2026-11-25

### Added

- **django_notion: a project key per site.** `NotionConfig.project_keys` maps a
  django-cfg site key (`DjangoConfig.sites`; `default` for a single-site
  project) to a lowercase slug such as `shop` or `shop-bali`. The server sets
  it; the visitor never does. The lead's site is `NotionLead.site` (an adapter
  with a declared site field), else the saving request's site (`site_for`),
  else the only site. The key becomes the Leads `Brand` (the live option whose
  name normalizes to it, lowercase `[a-z0-9]`, read per data source and cached
  5 minutes; none or two leaves Brand empty and the page is still created), the
  first Details line `Project key: <key>`, and in the admin notice an
  `X-Project-Key` header plus the first body line (a forward may drop the
  header). Telegram gets the line; the subject and the visitor's
  acknowledgement are unchanged. `notion_doctor` checks keys against sites and
  options.
- **notion_export `projects_column`.** A mapping can stamp each row's project
  option on a multi-select: on create, and added to a row already in Notion
  (the options people set stay; nothing is removed).
- **`DjangoEmailService.send_simple(headers=...)`** for extra message headers;
  the gateway backend passes them through.

### Changed

- **django_notion: Brand no longer defaults to `project_name`.** A project
  whose adapter sets no `brand` must set `project_keys` in the same deploy, or
  its leads arrive with Brand empty. An explicit `NotionLead.brand` still wins.

### Fixed

- **django_notion: a lead with no name no longer fails delivery.** The title
  fallback read a `company` attribute `NotionLead` does not have; it now reads
  `extra["Company"]`.
- **Rust clients: a view's docstring indent no longer becomes a doctest.** The
  generator strips the common indent of every operation description and summary
  before progenitor copies them into `///` comments, where four leading spaces
  opened a markdown code block that rustdoc compiled as a doctest.

## [2.4.110] - 2026-11-24

### Fixed

- **A Rust crate comes out as `cargo fmt` leaves it.** After writing, the
  generator runs `rustfmt --edition <crate's>` over `src/*.rs` inside the crate
  folder, so the workspace's `rustfmt.toml` and `rust-toolchain.toml` apply. A
  `cargo fmt --all` followed by `make gen` no longer shows drift in `lib.rs` and
  `django.rs`. No rustfmt is a warning, not an error. The rustfmt version and
  config are part of the target cache key.

## [2.4.109] - 2026-11-24

### Added

- **Rust clients.** `Target(lang=Language.RUST, rust_crate="…")` generates one
  Cargo crate with progenitor (`cargo install cargo-progenitor --locked`): serde
  models and an async `reqwest` client, one builder method per operation. The
  crate adds `DjangoClientBuilder` (base URL or `<CRATE>_BASE_URL`, Bearer
  token, `X-Api-Key`), methods for `multipart/form-data` operations (which
  progenitor does not take), a re-export of `reqwest` and a TLS default feature.
  The slice is lowered to the OpenAPI 3.0 progenitor reads; untyped or mixed
  error bodies share one `ApiErrorBody`. `manage.py gen --rust`.
  `rust_workspace=True` makes the crate a Cargo workspace member (inherited
  package keys and lints, `dep.workspace = true`, `workspace-dependencies.toml`
  for the root); the generated code allows lints with a reason, unused deps are
  listed for cargo-machete. progenitor is pinned to 0.17.0 and checked.
  TLS features `default-tls`, `rustls-no-provider` (bring a ring or aws-lc
  CryptoProvider) and `native-tls`; `default-tls` is on for a standalone crate,
  nothing is on for a workspace member, so the workspace picks its TLS stack.
- **`gen --check` (`make gen-check`): drift without regenerating.** Renders the
  Django schema, cuts every target's slice again and compares it with the
  `openapi.json` committed beside the client, then checks the CFG stamp. It
  names the operations and schemas that moved and runs no external tool, for
  every language. `--check-stamp` stays for the stamp alone.

### Fixed

- **The target cache replays again.** Every run deleted all fingerprints and the
  whole cache, so no target was ever served from it, and a stage folder's random
  name in the key would have missed anyway. The key now covers the generator's
  own source, django-cfg's version and the tool's identity (binary, Orval version,
  prettier config, runtime import; `.proto` files for buf), with stage paths
  mapped to the published folder. Only the spec layer is dropped per run. An
  unchanged `make gen` prints `(cached)` per target.
- **Linux installs skip `c2pa-python` 0.38.2.** That release (pulled in by
  `remove-ai-watermarks`) has macOS wheels only; django-cfg now depends on
  `c2pa-python>=0.38.0,!=0.38.2`, so a local constraint is no longer needed.

## [2.4.108] - 2026-11-24

### Fixed

- **Sitemap index entries carry a true `lastmod`.** `GET /cfg/sitemap/index/` now
  reports, per chunk, `lastmod`: the newest value of the source's `lastmod_field`
  among the chunk's rows (ISO, or `null`). `@djangocfg/nextjs` `createSitemapIndex`
  writes it per `<sitemap>` and omits the tag when unknown; before, every shard was
  stamped with the request time, so crawlers read every shard as changed on every
  fetch and learned to ignore `lastmod`. Older frontends ignore the new key.

## [2.4.107] - 2026-11-24

### Fixed

- **Go clients no longer lose operations to string unions.** ogen cannot tell
  two string branches of a `oneOf` apart ("discriminator inference not
  implemented"), and with `ignore_not_implemented` it dropped the whole
  operation and every type only it used. That hit the blank-able choices
  (`oneOf [Enum, ""(, null)]`, since 2.4.104/2.4.106) and `URLField(blank=True)`
  (`oneOf [uri, maxLength 0]`): a project's node client lost the task-result and
  fetch types, cmdop's CLI client eight skills/push operations. The Go target now
  hands ogen `openapi.ogen.json`, the same contract with those unions collapsed
  into one string schema (a merged inline enum named `<Schema><Field>`, or a
  string that keeps the real branch's `format`).
- **A skipped Go operation fails the target.** ogen's "Skipping operation" lines
  were never read, so a client missing calls looked generated. The target now
  stops with the operations ogen skipped.

## [2.4.106] - 2026-11-23

### Fixed

- **Enums that allow a blank keep it in the schema.** drf-spectacular's enum
  hook strips `""` from every component enum, so a `ChoiceField(allow_blank=True)`
  became a bare `$ref` and the generated Zod schema rejected the blank the server
  sends (several projects `ChatMessage.error_code: ""`). The
  `postprocess_schema_enums_keep_null` hook now restores it next to `null`:
  `oneOf [enum, {"type": "string", "enum": [""]}, null]`, typed `Enum | ''`.

## [2.4.105] - 2026-11-23

### Added

- **`manage.py gen` type-checks every TypeScript tree before publishing it.**
  Each generated tree runs through `tsc --noEmit` with the consumer's
  TypeScript and `tsconfig.json`, before it replaces its output folder. A type
  error in a generated file fails the target, keeps the previous tree and
  makes `gen` exit non-zero. `DJANGO_CFG_GEN_SKIP_TYPECHECK=1` skips the check
  for one run.
- **Generated-client smoke suite.** `@djangocfg/api`'s `smoke/` calls a
  generated operation with `fetch` stubbed. It covers the API origin (built-in
  env and `configureApi`), `Accept-Language`, `X-Client-Id`, Bearer, the 401
  refresh, the soft Zod contract and an unreachable host. It runs in
  `pnpm test` and in `make test-fast`.

## [2.4.104] - 2026-11-23

### Changed

- **TypeScript client generation now uses the pinned Orval pipeline.** Django
  OpenAPI targets keep their configured group slicing and emit a shared
  `tags-split` client tree with Fetch transport, React Query v5 hooks/query
  keys, Zod schemas, MSW handlers, runtime validation, and atomic staged
  writes. Python, Go, Swift, FastAPI, and realtime generators remain separate
  backends. Schema validation now rejects missing/duplicate operation IDs and
  untagged operations before external generation; generated runtime imports are
  resolved against the final consumer path after stage swaps.
- **Generator documentation and checks describe the Orval contract.** The
  active REST path no longer relies on the retired Hey API/`ts_extras` client;
  legacy material is retained only under the explicit archive.
- **Nested Orval targets resolve their handwritten runtime after staging.**
  Runtime-shim imports are calculated from the final consumer path, so targets
  such as `apps/torrent/app/_lib/api/generated` keep their API origin instead
  of silently falling back to the shared package runtime. The regression is
  covered by the generator dispatch tests.
- **OpenAPI inspection routes are complete and permission-aware.** Each
  configured group now exposes its schema, Swagger UI, and ReDoc under
  `/cfg/openapi/{group}/...`; `auth_required=True` applies
  `IsAuthenticated` to all three routes instead of bypassing the project's
  DRF permission policy. The route matrix is covered by generator tests.
- **Mapped consumers classify inspection-route visibility explicitly.** Private,
  staff, authenticated-user, API-key, and internal groups now opt into
  `auth_required=True`; groups documented as anonymous/public remain open for
  schema inspection.
- **Important nested response shapes are named in the reference contracts.**
  The central demo and a project's profile APIs now expose `UserInfo` as an
  explicit serializer component, so Orval/Zod consumers receive a reusable
  object schema instead of an inferred method-field shape; wire JSON is
  unchanged.
- **Enum override discovery now respects explicit choice-set names.** The
  generator compares the normalized wire choices behind dotted-path and
  literal overrides before adding an auto alias, preventing
  `ENUM_NAME_OVERRIDES` collisions while preserving a project's canonical
  component name. A regression test covers a literal override paired with a
  discovered `TextChoices` class.

## [2.4.103] - 2026-11-22

### Fixed

- **Generator: a group slice without realtime topics no longer carries `x-realtime: {topics: []}`.** Since 2.4.102, once any topic existed every group's `openapi.json`/`openapi.yaml` got the empty key, which churned committed clients. The slicer (`pipeline/slicer.py`) and the no-tags fallback (`runner/dispatch.py`) now omit the key when the slice has no topics; slices with topics are unchanged. Note for existing projects: the next `make gen` removes the empty key from every group slice once, then stays stable.

## [2.4.102] - 2026-11-20

### Added

- **Realtime: one WebSocket per client, typed topics, `publish()` from any Django code (`modules/django_realtime`, `DjangoConfig.realtime`, `@dev/completed/django-realtime`).** `realtime_asgi(get_asgi_application())` serves `/ws` in the same uvicorn process and answers lifespan (shutdown closes sockets with 1012). Topics are declared in an app's `realtime.py` (autodiscovered): `topic("orders:{order_id:int}", event=OrderEvent, allow=lambda user, order_id: ...)`. `publish(orders(order_id=42), OrderEvent(kind="paid"))` is sync, validates against the event model, appends after the transaction commits, and raises `UnknownTopic` / `InvalidEvent` instead of dropping. The handshake builds an `HttpRequest` from the scope (client IP through `core/edge.py`) and runs the project's DRF authenticators; a bearer token goes in the first `auth` frame. The `Origin` must be the same origin, a `CSRF_TRUSTED_ORIGINS` entry, an `ALLOWED_HOSTS` host or `realtime.allowed_origins` (close 4403). Auth and `allow` hooks run in a bounded pool (`db_threads=4`, `thread_sensitive=False`, `close_old_connections()` around each call, `hook_timeout`). Redis: one `rt:bus` stream read once per process, per-topic epoch metadata and history written by one Lua script, offsets `"<epoch>:<seq>"`, so a reconnect with `since` replays or answers `recovered:false` honestly (also after Redis lost data); `history_ttl` and `meta_ttl` expire idle topics. A memory backend with the same rules serves tests and DEBUG. Limits: connections per user, subscriptions per socket, frame size, 20 frames/s, a bounded send queue (a slow client is closed with 1013). Logout, `logout_all`, a password change and deactivation close the user's sockets with 4419 (`rt:bus` kicks), and the credential is re-checked every `reauth_interval`. A request with `X-Realtime-Cid` is not sent its own change (`RealtimeCidMiddleware`, `x-realtime-cid` in the CORS headers). Tests: `realtime_outbox` and `WebSocketDriver` in `django_realtime.testing`. `manage.py realtime topics | publish | tail`. System checks `E050` (enabled without Redis outside DEBUG), `E051`, `W050` (uvicorn below 0.53), `W051`. New extra `realtime` (`uvicorn>=0.53`, `websockets>=13`), also in `full`. Wire protocol v1 and the run flags (`--ws-max-size`, `--ws-per-message-deflate false`, `--timeout-graceful-shutdown`): docs page `features/modules/django-realtime`. Tests: `tests/modules/test_realtime_core.py`, `test_realtime_socket.py`, `test_realtime_codegen.py`.
- **Generator: `realtime.ts` per group from the OpenAPI `x-realtime` extension.** The drf-spectacular hook `django_realtime.openapi.postprocess_realtime` (in the default `POSTPROCESSING_HOOKS`) writes the topics and puts their event models in `components.schemas`. The slicer keeps a group's topics by tag and their schemas, a group with only topics resolves, and `ts_extras` emits typed builders (`ordersTopic({ orderId })` returning `RealtimeTopic<OrderEvent>` with the zod schema). `OpenAPIConfig.generate_realtime` (on; emits nothing without topics).
- **Realtime hardening after review.** Subscribes and replays use a Redis `BlockingConnectionPool` (`RealtimeConfig.redis_pool_size` 20, `redis_pool_timeout` 5 s), so a burst waits instead of failing; bus-gap recoveries run eight at a time and a failed one answers `sub_ok recovered:false`. A replay that would not fit the send queue answers `recovered:false` (new validators: `default_history <= send_queue - 8`, per-topic `history` likewise at declaration, `meta_ttl >= history_ttl`). The periodic re-check now re-runs every subscription's `allow` and drops a refused one with `sub_err forbidden`. A refused credential closes 4419 (was 4401); 4401 is only "no credential and no topic for visitors". `hello.cid` carries an HMAC of the socket's user (or visitor IP) and `X-Realtime-Cid` counts only when it verifies for the request's own user, checked when the publish reads it. Metadata created by a read discards stale history and lives `history_ttl`; replays read in one MULTI/EXEC and refuse a gap after `since`; the bus reader has a socket timeout above its block and TCP keepalive; a malformed bus record is skipped instead of stalling the reader. A socket attaches to the hub before it authenticates, so a kick during the handshake applies. On a new epoch the revealing message follows the `sub_ok recovered:false`. The origin rule no longer trusts a bare `ALLOWED_HOSTS` host (same origin, `CSRF_TRUSTED_ORIGINS`, `allowed_origins`). Accounts: a changed `tokens_valid_after` on any `save()` and refresh-token logout (`token/blacklist/`) send `user_sessions_revoked`, so realtime closes those sockets at once. The generated auth runtime keeps the cid provider in one page-wide slot (`Symbol.for('djangocfg.realtime.cid')`), shared by every generated client. Generator: `*/` in a topic description is escaped; topic-pattern regexes live in one module. Internal: backends are async-only for reads, the hook runner is injected per connection (`HookRunner`, `InlineHookRunner`; `testing.inline_hooks` removed), `realtime_asgi(app, hooks=...)`, `has_anonymous()` is cached. A SIGTERM test confirms uvicorn closes open sockets with 1012. Docs: rate limiting and the Django runtime guide no longer point at RPC over WebSockets or Channels.
- **Realtime model hints and self-refreshing cache keys.** `broadcasts(Model, topic, params=, event=, on=)` sends a hint after each committed save/delete, one per topic per transaction (later changes fold in; a rolled-back savepoint drops its own); `touch(topic)` covers `update()`, `bulk_*`, database cascades; `suppress()` mutes the receivers for a block. `@invalidated_by("orders:{order_id}")` on a DRF view, viewset or action becomes `x-realtime-invalidates` on its operations (`PathBasedAutoSchema.get_extensions`); a marker naming no declared topic stops schema generation, and `django_cfg.W052` warns about a marker topic with neither `:` nor `.`. Generated SWR query and infinite hooks put the concrete topic names into their keys (`["orders_retrieve", args, `orders:${...}`]`), parameters from same-named path parameters; untaggable topics are skipped with a generation warning. The generated auth runtime exports `setRealtimeCidProvider()` and sends `X-Realtime-Cid` on writes. `auth` without a token settles on the handshake cookies at once. Tests: `tests/modules/test_realtime_broadcast.py`, more in `test_realtime_codegen.py` and `test_realtime_socket.py`.
- **`accounts.signals.user_sessions_revoked`**, sent by `manage.py logout_all` (it uses `QuerySet.update`, which sends no `post_save`). Provides `user_ids` (a list, or None for everyone).
- **`core/edge.py`: `meta_from_scope(scope)` and `bind_edge(request)`.** An ASGI scope becomes a Django `META`, and `bind_edge` is the one implementation of what `RealIPMiddleware` does (the middleware now calls it), so a WebSocket handshake gets the same trust rules as HTTP.

### Fixed

- `bump_daily` fills the columns it does not bump on the first insert (`default`, `auto_now`/`auto_now_add`, NULL when nullable). In 2.4.101 a second counter without `db_default` (Kino `started`/`failed`) made the insert fail. A NOT NULL column with no default now raises `ValueError` before any SQL.

## [2.4.101] - 2026-11-19

### Security
- **The client IP is resolved by one trusted-edge check; proxy headers from any sender are no longer believed (`core/edge.py`, `@dev/completed/request-geo`).** `RealIPMiddleware` took `CF-Connecting-IP`, then `X-Forwarded-For[0]`, then `X-Real-IP` from whoever sent them, so a client that reached the origin directly could pick its own address past the admin allow-list, Axes and rate limits. The login alert, TOTP sessions, rate limits, MCP access logs, analytics and admin notifications read `X-Forwarded-For[0]` themselves, and behind Traefik and Cloudflare that was the Cloudflare edge, not the visitor: every stored sign-in IP in cmdop and mls for 90 days was a Cloudflare address. Now `DjangoConfig.edge = EdgeConfig(trust=...)` decides. `cloudflare` (default) walks from the socket peer leftwards through `X-Forwarded-For`, skips `trusted_proxies` (loopback, RFC 1918, `100.64/10`, link-local, ULA), and believes `CF-Connecting-IP` and the other `CF-*` headers only when the next hop is in Cloudflare's bundled ranges. `secret` checks an `X-Edge-Auth` header added by a Transform Rule (constant-time compare, then stripped from `META`). `proxies` and `none` cover deployments without Cloudflare. Env: `EDGE__TRUST`, `EDGE__TRUSTED_PROXIES`, `EDGE__SECRET`. `REMOTE_ADDR` becomes the resolved client, the socket peer stays in `META["DJANGO_CFG_PEER_ADDR"]`, `request.edge` carries the result, and every reader above calls `django_cfg.core.edge.get_client_ip(request)`. `X-Real-IP` is no longer read. **Projects whose own proxy sits on a public address:** add it to `edge.trusted_proxies`, or every request appears to come from it. Tests: `tests/middleware/test_edge.py`, `tests/middleware/test_admin_access.py`.
- **Axes reads only `REMOTE_ADDR`.** `AXES_IPWARE_META_PRECEDENCE_ORDER` led with `HTTP_X_FORWARDED_FOR` (and `AxesConfig` with `HTTP_CF_CONNECTING_IP`, from any sender), so lockouts were keyed on shared Cloudflare edges and a direct client could choose its key. Defaults are now `ipware_proxy_count=0` and `ipware_meta_precedence_order=["REMOTE_ADDR"]`, in both `AxesConfig` and the builder; `RealIPMiddleware` has already resolved the client.

### Added
- **`request.geo`: the visitor's country from Cloudflare, behind the edge check (`modules/django_visitor_geo`, `DjangoConfig.visitor_geo`).** A lazy `Geo` (parsed on first read) with `country`, `continent`, `is_eu`, `is_tor`, `country_name`, `colo`; region, time zone, city and rounded coordinates at `level="region"` / `"city"`; ASN (`asn=True`, from an `X-Edge-ASN` Transform Rule) and Enterprise bot signals (`bot=True`) as separate opt-ins. Fields above `level` stay empty even when Cloudflare sends them. The default level is `country`; `level="off"` removes the middleware. `Geo` never holds an IP and the module logs no visitor data. `VisitorGeoConfig` (`VISITOR_GEO__*` env) is not `DjangoConfig.geo`, the country/city reference app. Also: `get_geo(request)`, `dev_override=GeoOverride(country="GE")` for untrusted requests while `DEBUG`, `override_geo` for tests (`django_cfg.modules.django_visitor_geo.testing`; a test client's `HTTP_CF_IPCOUNTRY` from 127.0.0.1 is not trusted), and `bump_daily(model, **dims)`, an atomic `INSERT ... ON CONFLICT` counter for per-day, per-country tables. Tests: `tests/modules/test_visitor_geo.py`.
- **`geoip` extra: `pip install django-cfg[geoip]`.** `visitor_geo.fallback="geoip2"` with `geoip_path` looks the client up in a local GeoLite2 or DB-IP Lite `.mmdb` when Cloudflare headers are absent or untrusted. The MaxMind EULA obligations are on the docs page.
- **`manage.py cfg_edge_ranges [--refresh]`** prints the Cloudflare ranges in use, or fetches `api.cloudflare.com/client/v4/ips` into the cache dir (restart to pick it up). The runtime never fetches. System checks: `W040` (`trust="secret"` without a secret), `W041` (bundled ranges older than 180 days, no refreshed copy), `W042` (`level="city"` with `coords_precision=2`).
- **Sign-in location on `UserActivity` (migration `django_cfg_accounts 0029_user_activity_geo`).** New columns `country` (indexed), `region_code`, `city` (only at `level="city"`), `timezone`, `edge_trusted`, filled from `request.geo`. The activity admin shows a Location column and filters by country and `edge_trusted`. **Projects: run `migrate`.**
- **Daily retention of account activity.** `cleanup_user_activity` deletes `UserActivity` rows, and the sign-in IPs on them, older than 90 days. It is one of the `django_rq` auto-cleanup schedules (`enable_auto_cleanup`, on by default), so it runs under `rqcron`.

### Changed
- **The login alert shows a Location row and deduplicates by country + browser + OS.** It was IP + browser + OS, so a phone changing IP looked like a new device; now an IP change inside one country does not alert again within 24 hours and a new country always does. Without a known country the IP stands in. The email gets a `location` context variable ("Tbilisi, Georgia"); the sign-in log line carries the user id instead of the email and IP. Tests: `accounts/tests/test_login_alert.py`.
- **Analytics visitor ids change once at upgrade.** Their hash input is now the real client IP instead of the Cloudflare edge, so each visitor gets a new id on the day of the upgrade. Visitors who shared a Cloudflare edge and a user agent were one id before; unique-visitor counts can rise from the upgrade on and are not comparable across it.

## [2.4.100] - 2026-11-18

### Changed
- **Overview dashboard tabs follow the admin theme, light and dark (`@dev/completed/modern-django`, Risks).** `django_dashboard/base_iframe.html` forced a black canvas and set Tailwind's `dark` class only in the dark theme, so in the light admin a tab was a black box. It now loads `cfg-theme.css` (in a cascade layer, so its admin element rules lose to Tailwind and the tab's own styles), copies the parent's `data-theme` onto its own `<html>` and follows the toggle live (as the MCP and Modules tabs do), keeps the `dark` class in sync, and paints `var(--cfg-background)`; standalone `?iframe=1` with no stored choice stays dark. The full-page `base.html` drops its black panel the same way. Tailwind gets token colours (`bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `text-success`, `bg-warning-tint` ..., `django_dashboard/_tailwind.html`, shared by both bases). The Analytics tab and `tab_empty.html` use the tokens (and the chart's bars stand on the axis again: a vertical auto margin centred them). **Projects with their own tab templates:** draw with the `--cfg-*` tokens or the token classes, not dark-only hex or `gray-*`/`base-*` colours (module README, "Colours: use the theme tokens"). Tests: `tests/test_cfg_admin_theme.py` (base loads the theme, no `#000`, package tab templates hex-free), `analytics/tests/test_dashboard.py`.

### Fixed
- **`AdminConfig(show_facets=True)` shows the filter counts.** It set `show_facets = True` on the admin class; Django compares the attribute by identity with `ShowFacets.ALWAYS` / `ShowFacets.ALLOW`, so `True` matched neither and the counts and their toggle disappeared. `True` now sets `ShowFacets.ALWAYS`; the default (`False`) keeps Django's `ALLOW`. No project used it. Tests: `django_admin/tests/test_filter_config.py` (the changelist adds facets).

## [2.4.1] - 2026-11-18

### Added
- **Browser errors are stored and shown in the admin, on by default (`modules/django_frontend_errors`, `@dev/completed/frontend-errors`).** The errors `@djangocfg/*` already sends to `POST /cfg/monitor/ingest/` were written to stdout only and lost with the container. Now the same receiver also stores them, one row per signature (`fingerprint`, `environment`, `project_name`): count, first and last seen, the latest url, message, stack, browser, os, session id, build id. Stored: `JS_ERROR`, `NETWORK_ERROR`, `ERROR`, and `WARNING` unless `store_warnings=False`; page views and console lines stay log-only. A read-only stock-admin changelist (filters by environment, type, level, browser; search by url, message, fingerprint), MCP tools `frontend_errors_top` / `frontend_errors_recent` (no session id or user agent in a payload), retention `retention_days=30` swept hourly while events arrive and `manage.py purge_frontend_errors`. A store failure is logged and the ingest still answers 202. **Projects: run `migrate`** (new app `django_cfg_frontend_errors`, one table); `DjangoConfig.frontend_errors = FrontendErrorsConfig(enabled=False)` opts out. The React error boundary of `BaseApp` reports render errors through the same `devtools.capture` (npm, next `@djangocfg/*` release). When no directory is writable for the monitor event log, the warning now names a Docker example and points to this store.

### Fixed
- **The rqcron container healthcheck no longer boots Django.** 2.4.0 told projects to use `manage.py rq_cron_status` as the scheduler's healthcheck; on a server of ours it took 10-30 s (a full Django start), past the 10 s timeout, so the first deploy (a project) marked a working `rqcron` unhealthy. `rqcron` now touches an alive file on every loop after Redis answered (`/tmp/rqcron.alive`, env `RQCRON_ALIVE_FILE`, `--alive-file`; leader and standby), and the healthcheck reads its age with plain Python: `python -c "import os,sys,time; sys.exit(time.time() - os.stat(os.environ.get('RQCRON_ALIVE_FILE', '/tmp/rqcron.alive')).st_mtime > 90)"` (`django_cfg.modules.django_rq.cron.HEALTHCHECK_CMD`). A file that cannot be written is logged once and never stops the loop. `rq_cron_status` stays the diagnostic (cron dead vs queue starved) and skips Django's system checks. **Projects:** replace the scheduler healthcheck with the line above. Tests: `django_rq/tests/test_cron.py` (leader and standby touch the file, the command passes on a fresh file and fails on a missing or 120 s old one, an unwritable path).

## [2.4.0] - 2026-11-18

### Breaking
- **django-unfold is no longer a dependency; the admin is the stock Django admin with django-cfg navigation and branding (`@dev/completed/modern-django` M2, M2b).** `PydanticAdmin` / `AdminConfig` keep their contract. The Unfold-named configuration API is renamed, with no aliases (no-legacy rule): an old name is an `ImportError` or a pydantic "extra fields not permitted" error at start.

  | Before | After |
  |---|---|
  | `from django_cfg import UnfoldConfig` | `from django_cfg import AdminSiteConfig` |
  | `from django_cfg import UnfoldSidebar` | `from django_cfg import AdminSidebar` |
  | `DjangoConfig.unfold = UnfoldConfig(...)` | `DjangoConfig.admin_site = AdminSiteConfig(...)` |
  | `settings.UNFOLD` (built by django-cfg) | `settings.CFG_ADMIN_SITE` |
  | `django_cfg.modules.django_unfold.*` | `django_cfg.modules.admin_site.*` (`admin_site.CfgAdminSite` is now `site.CfgAdminSite`) |
  | `UnfoldConfig(theme=..., border_radius=..., show_history=..., show_view_on_site=..., show_back_button=..., show_languages=..., command_search=..., dashboard_enabled=..., environment_callback=..., show_search=..., show_all_applications=..., navigation_items=..., site_dropdown_items=...)` | delete the argument: it had no effect on the stock admin (`show_all_applications` lives on `AdminSidebar`; raw dict sections go to `AdminSidebar.navigation`) |
  | `UnfoldSidebar(show_search=...)` | delete the argument (the stock sidebar filter box is always shown) |
  | `UnfoldTheme`, `UnfoldThemeConfig`, `UnfoldDashboardConfig` | removed (unused) |
  | `django_cfg.routing.callbacks` (`environment_callback`, `permission_callback`, `search_callback`, `badge_callback`, `get_unfold_callbacks`) | removed (Unfold-only callbacks; the environment badge comes from `env_mode`) |
  | `NavigationItem.get_link_for_unfold()`, `SiteDropdownItem.get_link_for_unfold()`, `modules.django_unfold.utils.get_link_for_unfold` | `.resolved_link` |
  | `pydantic_admin._get_base_admin_class` and the `PydanticAdminMixin._create_*` / `_build_*` / `_generate_resource_class` / `_register_actions` / `_apply_jsonfield_replacements_to_fieldsets` aliases | the module functions they wrapped (`get_base_admin_class`, `display_methods.*`, `list_display.*`, `import_export.generate_resource_class`, `actions.register_actions`) |

  `NavigationSection`, `NavigationItem`, `SiteDropdownItem` and `AdminConfig` (the per-model `PydanticAdmin` config) keep their names. An admin class that still sets an Unfold-only attribute (`compressed_fields`, `list_filter_submit`, ...) gets a `DroppedUnfoldAttributeWarning` naming the replacement. The geo location widget is plain JS (it relied on Unfold's Alpine), and the JSON editor and Mermaid blocks follow Django's light/dark toggle.

- **Schedules run on RQ's native cron; `rq-scheduler` is removed (`@dev/active/rq-native-cron`, modern-django M7).** `RQScheduleConfig` keeps every field. Run one `python manage.py rqcron` per project instead of `rqscheduler` (no `--queue`: one process serves every queue). Each run is a fresh job; a run is skipped while the previous copy is queued or running (heartbeat < 120 s); cron strings are evaluated in UTC; interval and cron resume from the run history after a restart instead of firing every interval job; `result_ttl` on a recurring entry is now honoured (it was forced to `-1`); an entry with no `timeout`/`result_ttl` gets the queue's defaults. The same process moves delayed jobs (`enqueue_in/at`, `Retry(interval=...)`, one-off `scheduled_time`) for every queue in `RQ_QUEUES`, so jobs parked in `rq:scheduled:<queue>` start moving where no worker ran `--with-scheduler`. A second `rqcron` is a standby (leader lock). At its first start `rqcron` removes this project's rq-scheduler registrations from Redis. `rqcron --list` prints the registered schedules and the ones not registered (unknown queue, import error). Requires `django-rq>=4.2.0` (cron admin pages; admin permission renamed `django_rq.view` → `django_rq.admin`, run `migrate`) and `rq>=3.0.0`.

  What a project changes (compose and healthcheck only):

  | Before | After |
  |---|---|
  | service `command: python manage.py rqscheduler [--queue Q] [--interval N]` (one per queue) | `command: python manage.py rqcron` (exactly one service) |
  | healthcheck `pgrep -f rqscheduler` or `python manage.py rq_scheduler_status --queue Q` | `python manage.py rq_cron_status --queue Q [--queue Q2]` (exit 1 on `cron_dead` / `starved`) |
  | `rq_scheduler_status --max-tick-age N`, JSON `scheduler_alive`, `last_tick_age_sec`, verdict `scheduler_dead` | `rq_cron_status --max-heartbeat-age N`, JSON `cron_alive`, `heartbeat_age_sec`, `leader`, verdict `cron_dead` |
  | `health.status.scheduler_status()`, `SchedulerStatus` | `health.status.cron_status()`, `CronStatus` |
  | `python manage.py rq_cleanup_locks` | removed (cron locks expire on their own) |
  | `RQ["SCHEDULER_CLASS"]`, `modules.django_rq.scheduler.DjangoCfgScheduler`, `services.register_schedules_from_config`, `config_helper._job_result_ttl`, `maintenance.diagnose_scheduled_jobs`, `cleanup_old_jobs` stat `schedules_skipped` | removed |
  | `pip install rq-scheduler` | not needed |

  Before the switch, count `rq:scheduled:<queue>` per queue: parked delayed jobs run at the first `rqcron` start. An old compose that still runs `manage.py rqscheduler` now reaches django-rq's command and fails at start ("rq_scheduler not installed").

### Added
- **Admin Overview: "MCP" and "Modules" tabs, built in (`@dev/completed/overview-mcp-and-modules`).** New `modules/django_overview`, contributed through the dashboard resolver; projects change nothing. **MCP** (staff, while MCP is enabled): one card per profile with its URL, alias, tool set and the credential *this* admin can use on it (their own `UserAPIKey` when the profile accepts it, checked with `auth.authenticate`; a key bound to their account; OAuth sign-in; the unbound deployment key for superusers only; never a key bound to someone else), and Claude Code / Codex / Custom (`mcpServers` JSON, `install.sh`) commands in the formats of `@djangocfg/widget-mcp`. The page holds only a mask (`••••••••` + last four); Show / Copy fetch the key from `POST cfg/admin/overview/mcp/<profile>/credential/` (staff, CSRF, `no-store`; 404 otherwise), "Create key" posts to `.../credential/create/`. No key in a URL or a log line. **Modules** (superusers): on / off / check / error with a hint for MCP, Notion, Telegram (dedup), email (`MAILERS` or `EMAIL_BACKEND`), RQ (queues, depth, `rqcron` heartbeat via `rq_cron_status`'s check, 2 s deadline), LLM keys, Constance, OAuth, analytics and logging; values are `set` / `not set`, a failing check names the exception class only. Styling: new `static/django_cfg/cfg-overview.css` on the `--cfg-*` tokens; the tabs are drawn with the admin theme and follow the parent's light/dark toggle live. Also: the Overview tab bar lists only the tabs the user may open (a superuser-only tab was a button answering 403 to staff). Docs: *Django MCP / Admin Overview*. Tests: `django_overview/tests/test_overview_tabs.py`.
- **Admin theme: shadcn/ui "neutral" tokens on the stock Django admin, dark by default (`@dev/completed/modern-django/M2c-theme.md`).** New `static/django_cfg/cfg-theme.css` (+ `cfg-theme.js`, Geist / Geist Mono variable fonts under SIL OFL in `static/django_cfg/fonts/`), loaded by `admin/base_site.html` after every stock stylesheet. It sets all Django admin CSS variables of 5.2 and 6.1 from `--cfg-*` tokens (oklch, hex fallback) and restyles what the variables do not reach: header and sidebar (Vercel-like), breadcrumbs, cards, tables, filters, paginator, inputs with a focus ring, buttons (primary / outline / destructive), object tools and `cfg-action-<variant>`, messages as alerts, calendar/clock, `filter_horizontal`, select2, login, Constance and import-export rows, the Overview chat column. Light and auto stay on Django's own toggle; a browser with no stored choice (or theme.js's unchosen "auto") starts dark, once. Contrast AA measured in both themes. Projects change nothing.
- **Docs freshness pass (`@dev/completed/admin-slimdown/review/I-docs-final.md`).** The docs site and the in-source docs were checked against the code: `PydanticAdmin` as the main admin class, `from django_cfg import Icons`, the 16 field classes, `sqlite:////abs` URLs, `apps` (not `routing_apps`), dashboard iframe mode, the smart logger and Telegram dedupe pages. Invented kwargs, imports and CLI commands were removed; three duplicate `@docs` pages were deleted. No code changed.
- **Telegram: the same text to the same chat is sent once per window, with a "Repeated N times" summary (`@dev/completed/telegram-dedup`).** The check is in `DjangoTelegram.send_message`, the one point every path ends in (shortcuts, `send_telegram_message`, `send_admin_notification`, monitor, RQ alerting, accounts, admin login signals, Notion), so no caller needs its own. Key: chat + text with markup, spacing, timestamps, clock times, UUIDs and long hex folded; every other number stays, so payments with different amounts or ids are different messages (`HTTP 500` and `HTTP 404` differ too). First message passes; repeats inside `TelegramConfig.dedupe_window_seconds` (60) are counted in the Django cache (shared across workers with Redis, fail open on a cache error) and one `Repeated N times in the last Ws: ...` message follows (sender-process timer, or carried by the next identical message if that process died). New config `TelegramConfig.dedupe` (default `True`) and `dedupe_window_seconds`; per call `dedupe=False` on `send_message`, the shortcuts, `DjangoTelegram.send_*` and `send_telegram_message`. The OTP notification opts out; photos and documents are not deduped. Behaviour change: a real second occurrence inside the window now shows only in the summary; `dedupe=False` in `TelegramConfig` restores the old behaviour. Docs: `django_telegram/@docs`. Tests: `tests/modules/test_telegram_dedupe.py`.
- **Smart logger: one configured logging path, no duplicate or junk lines (`@dev/completed/smart-logger`).** The generated `LOGGING` leaves exactly one handler on `root` (a `CollapsingStreamHandler`, stderr); `django.server`, `uvicorn*` and `gunicorn*` lose their own handlers and propagate to it, so uvicorn access lines are now in the same format (JSON off a terminal) as every other record and `monitor_tail`/`log_noise` can read them. Django's `mail_admins` handler is kept on `django`. **Repeated records collapse**: the first of a key (logger, level, call site, formatted message, so different arguments are different lines; message template + exception type + innermost frame for a record with `exc_info`; `extra={"collapse_key": ...}` folds a noisy argument on request) always prints, repeats inside 60 s are counted and one `... (repeated N times in 60s, pid P)` line follows (when the key's next record arrives, when a later record sweeps a quiet key, or at shutdown). ERROR and above, access lines, monitor events and `extra={"no_collapse": True}` are never collapsed; 1000 keys per process (LRU), fail open; off when `env_mode` is test. New config: `logging.collapse` (`CollapseConfig`: `enabled`, `window_seconds`, `max_keys`), `logging.log_levels`, `logging.access_ignore_paths`, `logging.redact_keys`. **Health/static access lines dropped** when they succeed (`/healthz`, `/health`, `/ready`, `/live`, `/ping`, `/static/`, `/favicon.ico`). **Third-party loggers at WARNING**: `httpx`, `httpcore`, `urllib3`, `asyncio`, `rq`, `botocore`, `PIL`, `django.db.backends`, `django.request`; before, `rq.worker` housekeeping alone was most of one project's worker's lines. **Secrets masked** in `extra` and monitor events by whole key segment (`password`, `token`, `secret`, `authorization`, `cookie`, `set-cookie`, `api_key`). **Request id**: `RequestIdMiddleware` (installed after `RealIPMiddleware`) puts `request_id` on every line and the `X-Request-ID` response header (inbound header trusted only from a private/loopback peer); an RQ job carries the enqueuing request's id and logs `request_id` and `job_id` (hooks installed by the `django_rq` app); `trace_id`/`span_id` are written when an OpenTelemetry span is active. **`manage.py log_noise --stdin`** groups piped log lines by normalised message and prints the top repeats, masked. Not done: structlog (not a dependency; our `JsonFormatter` already formats every stdlib record). Behaviour changes to know: a project that read uvicorn's plain access lines will now see JSON; the `console` handler class is `CollapsingStreamHandler`; ruff `T201`/`G004` are on for new library code (existing debt listed in `pyproject.toml`). `django_logging.clean_old_logs` logs instead of printing; the gRPC mentions in `core/integration/timing.py` are gone. Docs: *Django Logging*, *Logging in production*; rules page `logging-call-sites.md`. Tests: `tests/core/test_smart_logger.py`.
- **django_notion: every captured lead is also sent to Telegram and emailed to the administrators (`NotionConfig.notify_telegram`, `notify_email`, both default `True`).** New `notify.py` and RQ job `tasks.notify_outbox`, queued next to the delivery job and re-queued by the sweeper. Telegram goes through `DjangoTelegram` (HTML, every field escaped; skipped silently without bot token or chat id), email through `django_email` to `get_admin_emails()` with subject `[<project>] New lead: <name>` (skipped silently without recipients). Independent of Notion (works while Notion is down or has no token) and of each other; a failure never reaches the lead save. Sent once: `NotionOutbox` gets `telegram_notified_at`, `email_notified_at`, `notify_attempts`, `notify_next_at`, `notify_error` (migration `0002`, run `migrate`; rows that already exist are marked settled so nothing old is announced); the sweeper retries only the failed channel with backoff and the `max_attempts` cap. A lead is still captured only for a configured Notion target. The announcement carries `Notion: https://www.notion.so/<page id>` when the page exists: it waits up to `notify_link_wait_seconds` (30; 0 = no wait; no wait without a Notion token) for delivery, then goes without the link and never twice. **Acknowledgement to the lead's author** (`NotionConfig.acknowledge`, default `True`; `acknowledge_reply_within`, `acknowledge_subject`, `acknowledge_body`): a plain-text letter via `django_email` (`send_html(text_only=True)`, Reply-To the first admin), localised from the lead's `Locale` (en, ru, ko, de, fr, es, pt, zh, ja, ar; `notify_texts.py`), skipped without a valid email, for admin/sender addresses and when the address already got one in 24 h (`NotionOutbox.ack_email`), never with the Notion link; migration `0003`. `django_email.send_html(..., reply_to=)` is new. Docs: README, *Modules / Notion Leads* (also documents the per-target token, `enrich` and the request-context middleware, root exports `NotionConfig` / `NotionTarget` / `NotionLead`). Tests: `tests/modules/test_django_notion.py` (fakes, no network).
- **django_notion: leads are mirrored into a Notion "Leads" database (new module, off until enabled).** `DjangoConfig.notion = NotionConfig(enabled=True, project=, targets={name: NotionTarget(data_source_id= | database_id=, columns=, lookup_before_retry=)})`; the token is read only from `NOTION__TOKEN` (`SecretStr`, not in `repr`, logs or errors). `connect(Model, adapter=, route=)` (`route(instance) -> target | None`) writes a `NotionOutbox` row in the lead's own transaction (savepoint) and queues an RQ job on commit; the lead itself is never affected by an adapter, route, database, Redis or Notion failure. The row (unique key `<project>:<app.model>:<pk>`, also written to the `Hub run id` column) is delivered by `tasks.deliver_outbox`: pages are created under the data source (`parent={"type": "data_source_id"}`, Notion-Version `2025-09-03`; a `database_id` is resolved once and cached), 429 waits `Retry-After`, other failures back off 30 s doubling to `max_backoff_seconds`, a Notion validation error is `dead` at once, and a stored `notion_page_id` is never created twice. A sweeper (RQ schedule added automatically) re-queues due and stuck rows and purges sent rows after `retention_days` (90). Column values follow the Hub "Any field the form sends" rules (Details order, flattening, 1000-character cut, ~6000-character cap, never copying `website`, `startedAt`, `elapsedMs`, keys, or password/token/api key/authorization/captcha/cookie fields). `manage.py notion_doctor` checks the token, each target and its columns without changing anything; the admin lists the outbox with a **Retry** action. New required dependency `notion-client>=3.1.0,<4.0`; new table `django_cfg_notion_notionoutbox` (migration `0001`, run `migrate`). Docs: *Modules / Notion Leads*, `django_notion/README.md`. **Before enabling it on a project, turn off the Hub intake for that form** (Hub already writes site forms into the same Notion bases; both on means every lead twice), and mention Notion in the privacy policy. Not verified against a live Notion workspace (steps for the owner in the docs). Tests: `tests/modules/test_django_notion.py`.
- **MCP: every profile serves `<endpoint>/install.sh` and `<endpoint>/SKILL.md`, and `mcp.skill(...)` says what they contain.** `curl -fsSL <endpoint>/install.sh | sh` registers the server in whichever of Claude Code, Codex and Gemini CLI is in `PATH` (the same commands as `mcp_install` and the `widget-mcp` buttons: remove, then add, user scope) and installs the skill; flags via `sh -s -- --dry-run | --uninstall | --no-skill | --force`. An OAuth profile registers by URL and signs in on first use; a key profile reads `MCP_API_KEY`, else asks on the terminal without echo, else stops before writing anything. Your API key is never in the script. The Codex `config.toml` is edited by a splice of this server's table only (mode 0600, timestamped backup, put back if `codex mcp get` rejects it). The script is a fixed template with three substituted values (alias, name, URL), each validated and single-quoted; a value that fails answers 404. `SKILL.md` is generated from the live server (connection, sign-in rule, tool table); the tool table and the server's `instructions` appear only on a request with a credential the profile accepts (there is no anonymous profile, same rule as `/info/`), otherwise it says to call `tools/list`. Skills go to `~/.claude/skills/<alias>/` and `~/.agents/skills/<alias>/` (the user scope of Codex and the alias Gemini CLI reads; vendor docs checked 2026-11-14); a differing file is kept without `--force`. Config: `MCPConfigBuilder.skill(description=, sections=, file=, alias=)` and `ProfileBuilder.skill(...)` (`MCPSkillConfig`; alias `^[a-z0-9][a-z0-9_-]{0,31}$`, validated when the config is built; default alias is the slugged server name, `<alias>-<profile>` for profiles other than `default`/`public`). `mcp_doctor` warns while no `description` is set. Throttled and gated like `/info/` (`MCPRateThrottle`); `text/x-shellscript` / `text/markdown`, `nosniff`, `public, max-age=300` (`private, no-store` for the credentialed skill). Docs: *Connect assistants* (Install script and agent skill), `django_mcp/README.md`. Tests: `django_mcp/tests/test_distribution.py` (injection, the script run against fake CLIs and compared with `install/*.py` and `widgets/mcp/src/install.ts`, the credential gate, doctor).
- **django_llm: `tasks.write` / `tasks.awrite`, a task for catalogue copy (engine 1.14.0).** Localized prose written from facts into a strict schema (descriptions, SEO title, meta), with the contract of `extract` (re-ask, `Humanize` fields, `models=` pin) on its own chain: new `ModelRole.WRITE`, task `write` (`max_tokens` 5000), default `google/gemini-3.1-flash-lite` -> `openai/gpt-5-mini`. Measured 2026-11-14 on 50 films of a project (en+ru): flash-lite 92 % first try, 98 % after one re-ask, $0.0021 a film, 3.8 s, read better per a blind judge; gpt-5-mini 98 %, $0.0036, 17 s. A project switches from raw model ids to `tasks.write(...)` and overrides with `DJANGO_LLM_TASKS = {"write": [...]}`. Docs: `django_llm/@docs/model-choice.md` (new: which model each task runs on and why), `task-methods.md`. Tests: `tests/test_task_methods.py`.
- **Generated clients send a per-browser `X-Client-Id`, and `ClientIdMiddleware` reads it.** The generator's request interceptor (jwt and public modes) sets `X-Client-Id` on every browser request from `auth.getClientId()`: a random UUID created once and kept in localStorage under `cfg.client.id` (registered in the keys registry). It is optional by design: with no `window` (SSR for listings and catalogues, crawlers) `getClientId()` is `null` and no header is sent; with storage blocked the id lasts one page load; a header set on the request wins. Server: `django_cfg.middleware.ClientIdMiddleware` (installed by default after `TimezoneMiddleware`) sets `request.client_id` (`None` when absent or not 8-64 characters of `A-Za-z0-9._-`). `x-client-id` is in the default `cors_allow_headers`; **a project that replaced that list must add it.** The value is client-supplied: use it for logs, dedupe and limits, never to authenticate or as the analytics visitor id. The store also exposes `auth.clientHeaders()` (lower-case `accept-language`, `x-timezone`, `x-client-time`, `x-client-id`; no token) for a hand-written `fetch` that skips the interceptor; the chat widget's SSE stream uses it by default (`TransportConfig.contextHeaders`). Existing projects: regenerate clients (`make gen`) to start sending it. Docs: *Middleware* (ClientIdMiddleware), *Generated clients*. Tests: `tests/middleware/test_client_id.py`, `test_wrapper.py`.
- **Transcription: `microsoft/mai-transcribe-2` first in the default chain, with speaker labels.** `ChainEntry(model, engine, diarize=False)`; `chain_for(slugs)` builds a chain (an STT slug able to label speakers is asked with `response_format=verbose_json` and its diarization option, the rest as chat); `parse_stt` turns segments with speaker ids into `Speaker 1: ...` paragraphs (numbered from 1 per piece; one voice stays plain text; the language is normalised to a two-letter code). `TRANSCRIBE_MODELS` gains the slug in front and `tasks.transcribe` honours the task override through `chain_for`. Measured on 8 minutes of a two-voice Russian call: two speakers, 3 s, $0.10 per audio hour. Numbers are per piece, STT takes no earlier text as context (a live capture's short parts should use the chat entries). Docs: `features/modules/django-llm/transcription.mdx`. Tests: `django_llm/tests/test_transcribe_plane.py`.
- **`IndexNowConfig.queue` (default `"default"`): the queue of the built-in IndexNow schedule.** A run reads every sitemap source and can take minutes (one project: 106 s), so it belongs on a queue whose worker serves no latency-bound jobs: `IndexNowConfig(..., queue="cache")`. The queue must be declared in `django_rq.queues`. Before, the schedule was fixed to `default` and a host had to set `schedule_interval=0` and declare its own entry. Test: `django_sitemap/tests/test_indexnow.py::test_the_schedule_runs_on_the_configured_queue`.
- **`rq_scheduler_status` / `health.status.scheduler_status()`: tell "scheduler dead" from "worker busy".** Verdict `ok` / `scheduler_dead` (no live scheduler instance or last tick older than `--max-tick-age`) / `starved` (scheduler ticks, a queue waits longer than `--max-wait`), with per-queue wait age and depth and what each busy worker runs. Exits 1 when not ok, for compose healthchecks. The scheduler writes `djangocfg:rq:scheduler:last_tick` every loop.
- **`usePathnameChange` / `watchPathname` in `@djangocfg/ui-core/hooks`:** a callback when the PATH changes (push, replace, back/forward), never for a query or hash change; works with any bridged router. Used by `@djangocfg/widget-chat` so the phone assistant sheet closes on navigation (`closeOnNavigate`, default true).
- **Generated clients carry a CFG stamp (generator-cfg-stamp, phase 1).** Every `openapi.json` of a target gets `info["x-cfg-version"]` (the django-cfg that generated it) and `info["x-cfg-contract"]` (`django_cfg.core.contract.CONTRACT_SINCE`, the oldest django-cfg serving the same contract, 2.3.400 now); a TypeScript target also gets `helpers/cfg.ts` (`CFG = { version, contract }`, exported from the helpers barrel). Stamped after the cache, so it never enters a cache key. A test fences the emitted helper templates: change them without moving `CONTRACT_SINCE` and it fails. `manage.py gen --check-stamp` generates nothing and fails when a generated client's contract differs from the installed django-cfg's (equality of `contract`, so a patch release asks for no regeneration). Plan: `@dev/completed/generator-cfg-stamp`.

### Fixed
- **Admin review fixes on Django 6.1 (`@dev/completed/modern-django/fix-review.md`).** (1) **A `confirmation=True` bulk action runs from the browser.** The confirmation page posted the handler's `__name__`, not the name Django knows the action by (`ActionConfig.name`); a handler built by a factory (`handler`) answered "No action selected" and did nothing. The page now posts the action the changelist sent. (2) **The second POST is Django's own contract, `post=yes`** (as `delete_selected`), replacing the unreleased `cfg_confirmed`: a single POST that carries `post=yes` runs the action, one without it gets the confirmation page. (3) **`actions_list` / `actions_detail` buttons are POST forms with the CSRF token, and the URL answers 405 to GET** (a GET link that changes data runs from any page's `<img>`). New `action(method=...)` / `ActionConfig.method`: `"post"` (default) for an action that changes something, `"get"` for a page with its own form (a link; the handler takes GET and its own POST). **Projects with form-page actions add `method="get"`** (one project: 8 actions), or their button posts an empty form and their GET answers 405. URL names are unchanged. (4) The JSON editor's copy button shows its icon (the glyph sat on the `.button` element, whose text font won; the button now holds a `cfg-icon` span and stands beside the editor, not over its menu bar). (5) Theme: content links are not underlined at rest on Django 6.0+ (its `a:not(#header a, ...)` rule has id weight), underline on hover and keyboard focus; links in running text (help, messages, error notes, paragraphs) keep it. Stock SVG icons (calendar, clock, related-object pencil/plus/eye/delete, add/change/view/delete links) take the theme colours as masks of Django's own SVGs. Constance stacks each setting on a phone instead of clipping the value column. Breadcrumbs keep the theme's padding on 5.2 phones and 6.x. (6) Overview: the stat grids of Analytics (and the demo's System/Market tabs) leave card-coloured space after a short last row instead of a grey block; the Analytics pageview axis uses a 1-2-5 top, so no traffic reads "2, 1, 0", not "1, 1, 0". Tests: `django_admin/tests/base/test_hooks_and_actions.py` (the rendered confirmation form submitted for a factory handler, `post=yes`, 405, CSRF, `method="get"`), `tests/test_cfg_admin_theme.py` (icon masks exist, link rules, the JSON copy glyph, no icon class on a text-font element).
- **A `PydanticAdmin` without `config` works like a plain `ModelAdmin` (`@dev/completed/modern-django/fix-M3-defects.md`).** `ViewMixin.get_queryset` read `self.config.select_related` unconditionally, so every changelist of such an admin answered 500 (`AttributeError`), released in 2.3.417 and earlier: 42 admins in cmdop, 3 in mls. `PydanticAdminMixin.config` now defaults to `None`, and without it the queryset is the stock one: the class's own stock attributes apply and Django's defaults cover the rest (`list_select_related` follows the FKs in `list_display`, `list_per_page` 100), while the base's JSON editor widget, money fields, action buttons and template hooks stay on. Tests: `django_admin/tests/base/test_no_config_admin.py`.
- **`/admin/<app_label>/` shows the app's model list again; only `/admin/` is the Overview.** Django's `admin/app_index.html` extends `admin/index.html`, and the Overview was an override of that name, so every app page rendered the dashboard tabs and the MCP column. The Overview is now `admin/cfg_overview.html`, set as `CfgAdminSite.index_template`; `admin/index.html` is no longer overridden, so app pages are stock on 5.2 and 6.1. A project that overrode `admin/index.html` to replace the Overview sets `index_template` on the site instead. Test: `tests/test_cfg_admin_site.py`.
- **`manage.py test` no longer warns `RemovedInDjango2028Warning` on Django 6.x.** `SmartTestRunner` wraps `create_test_db` and defaulted `serialize=True`, forwarding it even though Django 6.0+ calls it without the argument (deprecated in 6.0: `setup_databases()` serializes with `serialize_db_to_string()` once every database and mirror exists). The wrapper now forwards `serialize` only when the caller passed it, which also removes a second serialization of each test database on 6.x. Test: `tests/test_smart_runner_serialize.py`.
- **`AdminConfig.filter_horizontal` / `filter_vertical` are applied.** They were declared but never copied to the admin class, so a many-to-many field rendered as a bare multi-select instead of the stock SelectFilter2 widget.
- **Dashboard tabs read the admin theme again in the iframe.** `base_iframe.html` threw on `document.body` (null in `<head>`) after setting the `dark` class; the stored choice is now also read when a tab is opened standalone.
- **`manage.py gen` no longer empties an output folder and then fails (found in a project 2026-11-18: the ORM target cleaned `_shared/orm`, failed on the removed `dashboard` app, and 7 uncommitted files were lost; `@dev/completed/modern-django/gen-atomic.md`).** Every target (OpenAPI clients TS/Python/Go/Swift/proto, the source-to-consumer publish, ORM mirrors, SDK `copy_groups`) is generated into a staged copy next to its folder (`.<name>.djcfg-stage-*`, same disk) and swapped in only on success; on any failure the folder is untouched. An ORM result with errors or no files counts as a failure. `ORMTarget.apps` naming an app that is not installed stops the run before anything is written (with a "did you mean"). New guard: an output folder inside a git work tree with uncommitted changes the generator did not make (not equal to its last output, recorded in `.git/django-cfg-gen/`, nor to the new one; deletions do not count) is refused with the file list; `gen --force` (`run(force=True)`) overwrites. Without git the check is skipped. Docs: *Django Codegen / CLI* (Safe Writes). Tests: `django_generator/tests/unit/test_staged_output.py`.
- **`CONTRACT_SINCE` is 2.3.415 and the recorded helper-template hash is current.** `test_the_emitted_helpers_changed_only_with_a_new_contract_since` had been red since `1d96d43cd` (2026-11-14), which added `uiLocaleHint` (`cfg.ui.locale_hint`) to the emitted `keys.py` after 2.3.414 was cut, without moving the contract; it shipped in 2.3.415, so that is the release a client using the key needs. Not a platform or line-ending problem (files are LF, the hash differs by exactly that one line).
- **Review fixes R4-06, R4-07, R4-17 (`@dev/completed/admin-slimdown/review/B-done.md`).** Telegram dedupe now folds only timestamps, clock times, UUIDs and long hex: amounts and ids stay in the key, so two payments of different sums both arrive. Log collapse keys on the formatted line (different arguments are different lines) and on the innermost traceback frame (a new traceback always prints); `extra={"collapse_key": ...}` folds a noisy argument on request. In the test environment the `django_cfg` logger no longer pins its own level, so `caplog.at_level(INFO)` sees our INFO records (three red caplog tests were this, not the logging commit). `notion_export`: the manifest is written row by row, a source that is an action or `alters_data` is refused, a failing exclusion rule leaves the row out instead of stopping the plan.
- **`@djangocfg/api`: `useAuth().user` and `isAdminUser` no longer cause React hydration error #418 (found in a project 2026-11-12: the film page's staff button).** `AccountsProvider` read the cached profile (`cfg.profile.cache`) in a `useState` initializer, so a signed-in visitor's first client render drew the profile while the server HTML had a guest. The profile is now `undefined` on the server and during the hydration render and is applied in a layout effect right after the hydration commit (before paint, so no guest frame); the bootstrap waits for it, so a cached profile still saves the profile request. New, additive: `useAuth().isHydrated` and `useAccountsContext().isHydrated` (`false` until that commit, then `true`; `true` outside a provider), trace event `accounts.hydrated`. Hosts can drop app-side mount gates around `user` / `isAdminUser` (a project `useViewer`). Test: `packages/api/src/auth/__tests__/hydration.test.tsx` (hydrates guest server HTML with a cached staff profile).
- **The OpenAPI enum hook no longer registers admins of apps that are not installed (found in a project 2026-11-12: 7 legal-admin tests failed in parallel runs, the payments admin was registered without payments installed).** `build_textchoices_index` (behind `auto_fix_enum_names` and `suggest_enum_overrides`) walked each installed app with `pkgutil.walk_packages`; `django_cfg` is itself an installed app, so the walk imported every nested django-cfg app, `django_cfg.apps.payments.admin` included. The new `iter_app_modules` decides before it imports: a nested package with its own `apps.py` is not entered (an installed one is walked on its own), and `admin`, `signals`, `urls`, `migrations` and test modules are never imported. Hosts that unregistered such admins in a test fixture can drop the workaround. Tests: `django_generator/tests/unit/test_enum_scan_installed_only.py`.
- **`rq_scheduler_status --queue X` with a queue that is not in `RQ_QUEUES` names it and exits 1 (found on a project 2026-11-12: `--queue high` printed a `KeyError: 'high'` traceback).** `scheduler_status()` raises `UnknownQueueError` (`unknown RQ queue 'high'; declared: default, draw_sweeps, ...`); the command turns it into a `CommandError`: one line on stderr, exit 1. Tests: `django_rq/tests/test_scheduler.py`.
- **RQ: a recurring job no longer piles up copies behind a busy worker (found in production, a project 2026-11-12).** A schedule keeps one id and stock rq-scheduler pushed it on every tick, so while one worker (high+low) ran a 13-minute LLM batch the `low` queue collected 9 copies of each recurring job and they ran back to back afterwards. django-cfg now sets `RQ["SCHEDULER_CLASS"]` to `django_cfg.modules.django_rq.scheduler.DjangoCfgScheduler`: an `interval` or `cron` tick whose previous copy is still queued, or running with a heartbeat under 120 s, books the next run and pushes nothing (INFO `rq scheduler: skipped ...`). One-shot jobs are unchanged. `rqscheduler` start-up cleanup now removes only dead `rq:scheduler_instance:*` entries, never a live peer in a deploy overlap. Tests: `modules/django_rq/tests/test_scheduler.py` (fakeredis; the stock scheduler's pile-up is reproduced first).
- **django_llm: `humanize`, `translate`, `chat` and `escalate` reported no cost (found in a project 2026-11-12: a forced humanize of film texts on three model chains billed $0 every time).** `tasks._complete` called `LLMRouter.complete`, which returns `(text, model)`, and returned empty usage, so `HumanizeResult.cost_usd` was always 0 and a host's day cap never saw that spend. New `LLMRouter.complete_with_usage` returns `(text, model, {"tokens", "cost_usd"})` (the usage shape of `parse`); `complete` keeps its signature. Test: `tests/test_task_methods.py::TestTable::test_text_tasks_carry_the_bill`.
- **ui-core: `usePathnameChange` missed Next.js App Router navigations (found on a project 2026-11-11, the phone assistant stayed open after a link).** Next commits navigations through the `pushState` it captured at boot, before our history patch, so `NAVIGATE_EVENT` never fired. `NextRouterAdapter` now announces every new `usePathname()` value as `NAVIGATE_EVENT` (not the first one); test `hooks/router/adapters/nextjs.test.tsx`.
- **widget-chat: the phone sheet's "Sign in" went to `/auth` and straight back (found in a project).** A layer's history entry was popped with `history.go(-1)` after the sheet unmounted, which undid the navigation made in between. The pop now happens only while the page is still on the layer's own entry (`settleLayers`).
- **RQ: a recurring schedule no longer disappears ten minutes after its first run (found in production, several projects 2026-11-11).** rq-scheduler keeps a recurring entry in the job's own Redis hash and the worker re-runs that same job; the worker puts `result_ttl` on the hash after a run, and when it expires the scheduler finds no job for the id and drops the entry. `chat.schedules` set `result_ttl=600` (hourly `reap_attachments`, daily `prune` were gone after about 10 minutes; only the minute `reap` survived by re-running), and every `cron` entry (`cleanup_expired_otps`, `cleanup_expired_oauth_states`, `cleanup_jwt_blacklist`) lost its key after rq's default 500 s because `register_schedules_from_config` passed `result_ttl=None` to `scheduler.cron`, which overrides rq-scheduler's own -1. One decision now, `config_helper._job_result_ttl`: a `cron` or `interval` entry always registers with `result_ttl=-1` (the key never expires), whatever the config says (a configured value logs a warning and is ignored); a one-time entry keeps its value. `chat.schedules` no longer sets `result_ttl`. A running scheduler fixes itself on the next `rqscheduler` start (registration recreates every entry). Regression tests: `tests/modules/test_rq_recurring_schedule_ttl.py` (the helper, the chat and accounts entries, and a real-Redis run through a worker that reads the key's TTL; skipped without Redis).
- **Models catalogue cache: workers no longer fight over one temp file.** `registry/models.py` saved through a shared `openrouter_models_v3.tmp`; every worker of a fresh container saves at the same moment, so the loser's rename failed with ENOENT (`Failed to save models to file cache`, four errors at the start of mls on 2.3.406). The temp name carries the pid now.
- **Vision/OCR: the default model was picked as "cheapest in the catalogue", which is the `openrouter/auto` router (price -$1M/token as a sentinel).** `select_ocr_model` now falls to the pinned `DEFAULT_OCR_MODEL`; `get_cheapest_paid` skips non-positive prices; `VisionModelPricing.cost` never returns a negative figure (it booked `$-15`). New `tests/contracts/` run the real `VisionClient` and the real openai SDK over `httpx.MockTransport` (404 -> next vendor, 429 on all, cold catalogue inside a running loop, data-URL wire shape) and an opt-in live probe (`DJANGO_LLM_LIVE=1`) of every default/fallback id. Withdrawn ids in defaults and examples replaced (`VisionRequest.model`, router/budget docstrings).
- **Chat: logs no longer carry tool results or provider bodies (chat-robustness-and-trace, package 2).** The INFO line `tool_result` printed the first 200 characters of every tool result although the docs promised results are never logged; it now carries the length only. A failed run is logged as one WARNING line (type, cause, status, slug) when the provider failed, instead of `logger.exception` with the response body, which can echo the prompt; other failures keep their traceback. Docs: `agent/chat/@docs/operations.md`.
- **Chat kit: a tool can no longer hang or end an answer, and a tool result is bounded (chat-robustness-and-trace, package 5).** New `capabilities.tool_guard` (always on in `kind_source`): the wall clock of a tool call is enforced (`KindLimits.tool_timeout_s`, default 30 s; a tool with a `ToolMeta` uses `resolved_timeout()`, which was only a log line after the call returned; an async tool is cancelled, a sync tool's thread is abandoned and its result discarded) and an exception becomes `tool_error: <tool> failed (<Type>)` for the model, without the message, instead of ending the run. `lenient_json_args` was never installed by the chat kit and did not decode a field a model sent as a JSON string inside the argument blob; it is on for every kind now and decodes it. A tool result the model reads and a stored `tool_calls` output are cut with `[cut: kept N of M chars]` (one helper, `runtime.clamp.clamp_text`; the stored cut was a bare `...`). Docs: `chat-api-kit.md`, `extending.md`, `chat-knowledge.md`, `operations.md`, the `chat-harness` page. Tests: `chat/tests/test_tool_guard.py`.
- **Chat: a failed model chain reads as `unavailable` (chat-robustness-and-trace, package 1).** With two or more models in a chain pydantic-ai raises a `FallbackExceptionGroup`; `error_code_for` matched neither branch, so the default multi-model path reported `failed` instead of `unavailable`. New `runtime.errors.classify(exc)` reads the members of a group and gives the widget code plus a typed cause (`provider_unavailable`, `provider_rate_limited`, `provider_credit` for 402, `provider_auth` for 401 / 403, `model_retired` for 404 / 410); 402, 401, 403 and 404 are `unavailable` now (they read `failed`), other 4xx stay `failed`. The widget still sees three codes. Every failed model of a chain logs one WARNING with the type, cause, status and slug (`[model_chain] model failed: ...`), so a retired or unpaid primary is no longer retried silently. Docs: `agent/chat/@docs/operations.md`. django_llm engine 1.4.3.
- **Chat attachments: a picture was never read (found in production, a project 2026-11-10).** Two faults: (1) `chain_sees_images` read the model catalogue cache with no network; a fresh container has an empty cache, so `openai/gpt-5-mini` and `google/gemini-2.5-flash` counted as blind and every image went the OCR way; now the catalogue wins when it knows the slug and a family list (`openai/gpt-4o|4.1|5`, `google/gemini`, `anthropic/claude`, ...) answers when it does not. (2) The OCR default `qwen/qwen-2-vl-7b-instruct` (and the `llama-3.2-11b-vision` preset) were withdrawn from OpenRouter (404); defaults are now `google/gemini-2.5-flash-lite` (balanced `google/gemini-2.5-flash`), and `aread_image_text` falls through `OCR_FALLBACKS` (`openai/gpt-5-nano`, `google/gemma-3-12b-it`) when the default fails; an explicit `model=` still fails loudly. (3) `VisionClient.aanalyze` priced the call by starting a second event loop (`fetch_models_sync` inside a running loop) and raised `RuntimeError` AFTER the provider had answered, so every OCR call of a cold process failed; pricing is now awaited (`_acalculate_cost`) and a registry that cannot load books 0 with a warning instead of discarding the answer. django_llm engine 1.4.1.
- **`AxesConfig.allowed_ips` / `denied_ips` now take effect.** They emitted `AXES_ALLOWED_IPS` / `AXES_DENIED_IPS`, which django-axes has never read (8.x, 9.0.0), so both lists did nothing. They now emit what axes reads (`axes/conf.py`, `axes/helpers.py`): `AXES_IP_WHITELIST` + `AXES_NEVER_LOCKOUT_WHITELIST=True` (an allowed address is never locked out) and `AXES_IP_BLACKLIST` (a denied address is refused even with the right password). Exact addresses only: axes compares with `in`, a CIDR range does not match. Tests: `tests/core/test_axes_ip_lists.py` (through the real axes handler).
- **`markdown_docs_block.html`: the usage note is a `{% comment %}`.** It was a multi-line `{# #}`, which Django prints as text up to 6.1 and, on 6.2 (multi-line tags), parsed: the `{% include %}` of the template itself inside it recursed to `RecursionError`. Test: `tests/core/test_template_comments.py` (also scans every package template for a multi-line `{#`).
- **Gateway email backend reads `email.message.MIMEPart` attachments (Django 6.1 deprecates `MIMEBase` ones).** A 6.1 `MIMEPart` fell into the tuple branch and failed to unpack.

### Changed
- **Email on Django 6.1+: `EmailConfig` emits `MAILERS`; on 5.2 the `EMAIL_*` settings, unchanged.** Django 6.1 deprecates `EMAIL_BACKEND` and the other `EMAIL_*` connection settings (removed in Django 2028) and refuses them next to `MAILERS`. `MAILERS["default"]` carries the backend and its OPTIONS under Django's names (`host`, `port`, `username`, `password`, `use_tls`, `use_ssl`, `timeout`, `file_path`; for `gateway`: `gateway_url`, `gateway_secret`, `timeout`, no `EMAIL_GATEWAY_*`). New `EmailConfig.to_mailer()` / `backend_path()` / `backend_options()` for projects composing their own `MAILERS`. New `django_cfg.core.backends.mailers` (`default_mailer_config()`, `default_backend_path()`, `default_connection()`, `HAS_MAILERS`): the one reading of the default mailer on both lines, used by `DjangoEmailService` (its test-runner check read `settings.EMAIL_BACKEND`, which raises under `MAILERS`, so test sends would have left on threads), `get_backend_info()` and `check_settings`. `GatewayEmailBackend` and `SuppressionGateBackend` keep their own `fail_silently` and pass `alias` to the base class; the gate builds its transport without `get_connection()` and, under `MAILERS`, takes it from another alias (`OPTIONS: {"inner_mailer": "transport"}`; required there). `DjangoEmailService` no longer passes `fail_silently` to Django (`send_mail`, `EmailMessage.send`): it catches the error itself, same result. `get_admin_emails()` accepts `ADMINS` as address strings (Django 6.0+) as well as pairs. **Consumers on 6.1:** remove any `EMAIL_BACKEND = ...` from their own settings (test settings included: Django refuses it next to `MAILERS`; the test runner already swaps every mailer for locmem). Tests: `tests/core/test_mailers.py` (run on 5.2 and 6.1; on 6.1 `RemovedInDjango2028Warning` is an error), the gate, gateway and `EmailConfig` tests are version-aware.
- **Dead settings removed (no-legacy):** `default_app_config` in 12 `__init__.py` (ignored since Django 4.1), `USE_L10N` from the security and i18n generators (removed in 5.0), `SECURE_BROWSER_XSS_FILTER` from `security_builder` and `SecurityConfig` (removed in 4.0). `utils/smart_defaults.py` still emits `USE_L10N` (owned by the admin-without-Unfold work).
- **Quiet start: the startup banner is one line, and `django_cfg` loggers follow the environment.** Before, every `runserver` printed the full block (versions, apps, Constance fields, commands, AI hints) and, with `debug=True`, the `django_cfg` loggers ran at `DEBUG`, so `manage.py shell` and every command flooded the terminal ("Django-CFG app ... has no urls.py - skipping"). Now: the banner is `django-cfg <ver> . <project> . <env>`, printed only by a development server (`runserver`, `runserver_plus`, `runserver_ngrok`, `rundev`, `devserver`) on a terminal; tests, `shell`, `migrate`, workers, gunicorn/daphne and containers print nothing. Opt in to the old block with `DJANGO_CFG_BANNER=1` or `DjangoConfig.startup_banner=True` (`startup_info_mode` then picks its shape; the field was the only switch before and its default `FULL` is now reached only through the opt-in). The editable-install warning stays. Logger level by `env_mode` and command: explicit `logging.level` / `DJANGO_CFG_LOG_LEVEL` first; else `INFO` for a development dev server (short readable lines), `WARNING` everywhere else (production, tests, `shell`, `migrate`, workers). Django `DEBUG` no longer lowers the level; `DEBUG` only when asked. Root handler level follows (no third-party INFO in `shell`). The per-app "has no urls.py - skipping" record is gone. Stdout JSON off a terminal (2.3.392) is unchanged. `build_logging_config(debug, environment)` / `resolve_level(debug, environment)` take the environment. Plan: `@dev/completed/quiet-startup-and-env-aware-logging`. Tests: `tests/core/test_startup_banner.py`, `tests/core/test_runtime_paths.py`.
- **Chat: a resend of a running answer attaches instead of answering 409 (contract change).** `TurnKind.BUSY` is renamed `TurnKind.LIVE`, no alias: `begin` returns it for a resent `client_id` whose answer is still running and `ChatService.frames(opened)` streams that answer from storage (`run.resume: true`); `MessagesView` no longer maps it to 409. A different message while one runs is still `409 busy`. A client that pinned `busy` on a resent running `client_id` (a project's tests) must expect a `200 text/event-stream` instead. Hosts that branched on `TurnKind.BUSY` rename it. The `ChatRunFrame` schema gains the optional `resume` boolean and the OpenAPI gains the two operations above: regenerate the TypeScript client.
- **Chat: the thread load returns `trace`, not `tool_calls`; `summarize_call` is gone; tool timeouts are looser.** `MessageSerializer.tool_calls` (the trimmed tool trace written by `ChatKind.summarize_call` and `chat.trace`) is replaced by `trace` (the stored `TraceDoc` read at the kind's `trace_level`, `null` at level 0): regenerate the TypeScript client; `ChatKind.summarize_call` and `agent/chat/trace.py` are deleted without an alias, `ToolTrace` (`ChatKind.trace_tools`) replaces them. The stored `tool_calls` column stays as the model's replay data. The category default timeouts of `ToolMeta.resolved_timeout()` were meant as a log threshold (`read` 5 s, `mutation` 10 s) and became hard stops with `tool_guard`; they are now ceilings: `read` 20 s, `kb_read` 30 s, `profile` 10 s, `url_builder` 10 s, `outbound_query` and `outbound_propose` 30 s, `outbound_confirm` 60 s, `outbound_cancel` 15 s, `mutation` 30 s, `conversation` 15 s, anything else 30 s. A tool that sets `timeout_seconds` is unaffected. `django_mcp` builds a `read` meta for every read-only MCP tool, including web lookups, which 5 s would have killed. SSE bodies of the widget dialect now carry `id: <n>` lines; a parser that required a block to start with `data: ` must read the `data:` line (the widget's already does).
- **Chat kit defaults (existing hosts get them on upgrade).** `KindLimits.tool_result_chars` is **12000** (was unbounded; `None` keeps it unbounded), `KindLimits.tool_timeout_s` is 30 s (new), `ChatKind.retries` is **2** (was pydantic-ai's 1; a model may get the arguments wrong twice). The knowledge base's `keep_tool_results=6` now applies unless the kind sets its own `keep_tool_results` (it used to be skipped when the kind set only `tool_result_chars`). The stored tool output marker changed from `...` to `[cut: kept N of M chars]`; `chat.compaction.CUT` is removed. A host that wrapped its tools with its own timeout or `try/except` keeps working; one that relied on a raising tool ending the answer no longer gets that (the model reads `tool_error`). django_llm engine 1.5.0.

### Added
- **Chat: conformance sends `contexts` when it creates the thread; `ToolTrace` can read a refusal and the run's deps (chat-host-alignment, packages A6 and a project's follow-up; engine 1.11.0).** (1) `conformance.ServiceConformance.contexts` (`{kind: context}`) now goes to `POST threads/` as well as to every send, so a kind that refuses a thread without its context (a project's `documents`) is driven by its real kind instead of an echo stand-in; before, the creation answered 400 and the host had to test a different kind. Tested on an echo kind with a required context, and the same kind without `contexts` fails at the creation with a clear message. (2) `ToolTrace.verdict(args, text) -> Verdict(status, code)` settles a refused or failed call as `skipped` / `error` (with a code such as `limit`) instead of `ok`, and `ToolTrace.with_deps=True` hands `summary`, `refs` and `verdict` the run's deps as a third argument: together they cover what a project's `trail.SUMMARIZERS` did (ids and counts read from the result and from the state the tool left, never the text). `trace.Verdict` is exported. `TraceSink` and `ChatService(trace_sink=...)` already exist; a host's own store (a project's events table) is a sink it writes. No change for existing declarations. Docs: `chat/@docs/extending.md` ("Conformance"), `chat/@docs/chat-trace.md`.
- **Chat: housekeeping schedules in one line, `schedules(...)` (chat-host-alignment, package A3; engine 1.10.0).** `chat.schedules.schedules(thread_model, *, stale_after_s, prune_days=None, queue="default")` (also `ops.schedules`) returns `RQScheduleConfig` entries for the reaper (every 60 s), the attachment reaper (hourly; kept at settings time, omitted when Django is up and the chat has no attachment table) and, when `prune_days` is set, a daily prune. Hosts add `*schedules("app.Thread", stale_after_s=150, prune_days=180)` to `RQConfig(schedules=[...])` and delete their `tasks.py` (for instance `threads/tasks.py` and `chat/tasks.py`; a project gets the reaper it lacked). The tasks (`schedules.reap`, `reap_attachments`, `prune`) take the model label and return counts only. Import from `chat.schedules`, not `ops`: settings run before the app registry. **Moving a host from its own task path leaves the old entries in Redis: cancel them in the same deploy or both fire.** `chat_reap` / `chat_prune` remain the manual form. Docs: `agent/chat/@docs/extending.md`, `operations.md`, the Chat Harness page. Tests: `chat/tests/test_schedules.py`.
- **Chat: `ChatKind.on_turn`, `ChatPolicy.send_rate`, and `model_factory` as a test hook (chat-host-alignment, packages A2, A4, A5; engine 1.9.0).** (1) `ChatKind.on_turn(deps, turn) -> deps | None` with `TurnInfo(text, history, window, user_seq, context)`: `begin` calls it once per new turn, after the message is stored and the history window read, so a host that needs deps built from the message no longer subclasses `ChatService` (the reason a project's `FilmChatService` existed). `None` keeps the deps; an exception closes the begun answer as `error` and propagates. `ServiceConformance.test_on_turn_runs_once_per_new_turn_with_the_stored_message` covers every host kind that sets it; the echo test kind uses it. (2) `ChatPolicy.send_rate`: user messages per user per rolling minute over all threads; over it a send answers 429 `rate_limited` with `Retry-After`, after `available` and before the daily cap or `check_quota` (a resend is free). It replaces a DRF throttle beside the policy; the docs now name `available` (503) and `check_quota` as the only other refusal hooks. (3) `ChatService.model_factory` is documented as a test-only seam (it bypasses the kind's model chain: no fallback, no error classification); setting it outside a test run (`pytest` not imported) logs a warning. Docs: `agent/chat/@docs/extending.md`, `operations.md`, `chat-api-kit.md`, docs page Chat Harness.
- **Chat: a drift in a host's chat service fails at import and in its CI (chat-host-alignment, packages A1 and A7).** (1) `ChatService.__init_subclass__` (`chat/contract.py`): an override of `begin`, `frames`, `attach`, `cancel` or `after_answer` that drops a parameter of the base method (a positional one by name and place, a keyword-only one unless `**kwargs` covers it), adds a required one, or changes `def`/`async def` raises `ChatServiceContractError` (a `TypeError`) when the class is defined, naming the method and the parameter. It is a project's failure (`FilmChatService.begin` without `attachments`, a 500 on every send) as an import error. **Existing hosts: a subclass that was already broken now fails to import; a compatible one is untouched.** (2) `chat.conformance.ServiceConformance`: a pytest class a host imports in one line (`service = ...`, `kinds = (...)`; optional `contexts`, `user_factory`, `models = conformance.scripted(...)`, `check_migrations`) that runs offline against the host's service: the signatures the views call (read from `api/views.py`), a send through the routes, attachments, the `trace_step` frames and the stored `trace`, follow/cancel/`LIVE`, tenancy and problem+json, the OpenAPI operation ids, and the host's migrations. (3) `conformance.missing_migrations(*app_labels)` (the autodetector behind `makemigrations --check`) lists what a host's migrations still lack of the abstract models, so a host that never copied a framework column's migration (`0007_message_trace` in several projects) fails in CI with `chat_threads: Add field trace to message`. Docs: `agent/chat/@docs/extending.md` ("Conformance"), the `chat-harness` page. django_llm engine 1.8.0. Tests: `chat/tests/test_service_guard.py`, `test_conformance_echo.py` (the class against the framework's echo host; the pre-fix a project `begin` fails it, the fixed one passes), `test_conformance_migrations.py`.
- **Chat: resume, follow, cancel and opt-in detach (chat-robustness-and-trace, package 6; also the token-booking and quiet-flush parts of package 7).** (1) `GET threads/<t>/messages/<m>/stream?after=<id>&text_offset=<n>` (operation `<prefix>_messages_stream`; header `Last-Event-ID` is read when `after` is left out) streams an answer from storage for a second tab or a reconnect: `run` with the new optional `resume: true` key, the text past `text_offset` (UTF-16 code units), the steps and `ui_payload` parts past `after` with the `id:` they had live, then `done` / `error` once the row is closed (a `cancelled` row ends with no closing frame). The driver stamps every trace frame and payload with its stream position; the stored `TraceDoc.frames` and `parts[].event_seq` keep it (`shape_doc` drops `frames` from API reads). (2) `POST threads/<t>/messages/<m>/cancel` (`<prefix>_messages_cancel`): `202 {status: "cancelling"}` or `200 {status: done|error|cancelled}`; the run ends `cancelled` with what it said. The flag is on Django's cache (`ChatService(cancel_signal=)`), so a host with several workers needs a shared cache. (3) `ChatKind.detach` (default False): the run survives the reader's disconnect and ends `done` (`runtime.detach`; ASGI only); off, a disconnect cancels it as before. (4) A cancelled, disconnected or late-failed run now books the tokens its finished model requests spent (`runtime.tally.UsageTally`, `capabilities.usage_tally`, priced offline), so `TokenBreaker.on_answer` counts them; it booked 0 before. The usage step of the trace carries them. (5) The driver flushes the row before it sends a trace frame and when the model goes quiet for `flush_s` (a follower was up to a stream behind); the row's trace is written before the row closes. (6) An answer that is not `done` goes back to the model with `INTERRUPTED_NOTE` appended and no tool calls replayed (it was replayed as a complete answer). Docs: `chat-trace.md` ("Resume and follow"), `chat-harness.md`, `chat-api-kit.md`, `extending.md`, `operations.md`. Tests: `chat/tests/test_resume.py`, `test_tail.py`, `runtime/tests/test_detach.py`, `trace/tests/test_resume.py`, `runtime/tests/test_driver.py`. django_llm engine 1.7.0.
- **Chat: the answer's trace, TraceStep v1 (chat-robustness-and-trace, packages 3 and 4).** New `django_llm/agent/trace/`: the versioned `TraceStep` / `TraceDoc` schema (step id, gap-free `seq`, `parent_id`, `kind`, `status`, redacted `args`, bounded `result` preview, tokens, `error {code, retryable}` from a closed vocabulary), a pure `Recorder` (60 steps, 20 refs, 24 KB of detail, idempotent close), one `TraceCapability` (model requests, tool calls with timing, `tool_timeout`, `tool_error`, `bad_tool_args`, typed provider failures, a `reasoning` step that never carries the thinking text), a fail-closed server-side redactor, and a `TraceSink` Protocol with `MessageJsonSink`. A kind opts in with `ChatKind.trace_level` (default 0 = nothing; 1 labels and codes for public chats; 2 plus purpose and the arguments/result views a tool declares in `ChatKind.trace_tools = {name: ToolTrace(...)}`; 3 admin) and the same level shapes the live frames and the stored read. Wire (additive, `WIRE_VERSION` stays 1): an optional `trace_step` frame sent at start and again when the step settles, and an SSE `id:` line on every widget-dialect frame (`RunDriver` numbers them; `encode_sse(..., seq=)`); fixtures in `bus/tests/fixtures/events-trace.json`. Storage: nullable JSON column `AbstractMessage.trace` (migration `cfg_chat.0004_message_trace`; **an existing host runs `makemigrations` once**; until then its answers are unaffected and the trace is not stored, one warning). `ChatService(trace_sink=)` swaps the sink. Docs: `agent/chat/@docs/chat-trace.md`. django_llm engine 1.6.0. Not built yet: loop detection, approval/handoff/guardrail/source steps, `trace_days`.
- **Chat attachments: retention and a ready OCR method.** `AttachmentPolicy.keep_days` / `AttachmentsConfig.keep_days` (default 30; `0` = delete the bytes once the answer is stored; `None` = keep): `chat_reap` deletes the bytes of old sent files, the row stays as `status="expired"` with its name and the text read from it; `MessageSerializer.attachments[].expired` (additive, regenerate clients) and an empty `url` for such a file. django_llm (`ENGINE_VERSION` 1.4.0): `aread_image_text(data, mime, *, query=None, mode="base", model=None)` reads an image held in memory as a base64 data URL with the engine's own OCR model; the chat's describe path uses it (`DEFAULT_OCR_MODELS` is removed; `ocr_models` still overrides). Images already reach models as base64 `BinaryContent`: no public URL is needed.
- **Chat attachments** (`django_llm/agent/chat`, ready app `django_cfg.apps.tools.chat`). Files on a user message for authenticated owners: `AbstractAttachment` (a host adds one `CreateModel`), `AttachmentPolicy` on a `ChatKind`, `AttachmentsConfig` on `ChatConfig.attachments` (migration `cfg_chat.0003_attachment`), routes `attachments/`, `attachments/limits/`, `attachments/<id>/`, `attachments/<id>/content/`, problem codes `too_large` (413) and `unsupported_type` (415), `MessageSerializer.attachments` and `SendSerializer.attachments` (additive), `chat_attachments_check`, and reaping of expired uploads. Bytes are sniffed, size is enforced while streaming, storage is the Django `default`. Images reach the model as pixels or, for a text-only chain, through a cheap OCR model. Docs: `agent/chat/@docs/chat-attachments.md`. Client: `@djangocfg/widget-assistant` `loadChatAttachments`; regenerate the TypeScript client after upgrading.
- **Chat kit: a hidden "system feedback" turn, `already_given` as 409, and an ack for a `ui_payload`** (`django_llm/agent/chat`). (1) `ChatKind.empty_text_with` (a `frozenset` of context keys, e.g. `{"feedback"}`): a turn whose context holds a value under one of them may have empty text (`turn.clean_text(..., allow_empty=True)`, `turn.start(..., allow_empty=)`); a turn with neither text nor such a key is still `invalid` / `empty`. The empty user row is stored but skipped when the model's history is built and gives the thread no title; the send body accepts `text: ""` (`ChatSend.text` is `allow_blank`). (2) `InvalidTurn(field, code, status=400)`: with `status=409` (from `make_deps`, `merge_context` or `MessageConstraints.check`) the API answers `409 {code: <code>, field}`; `already_given` joins the problem codes (`CODES`). (3) `POST threads/<id>/messages/<mid>/parts/<n>/ack` `{applied: bool, reason?: str}` stores the browser's verdict as `parts[n].ack` (returned in the transcript), and calls `ChatService(on_ui_payload_accepted=(row, index, part) -> None)` when set; 404 for no such answer or part. Docs: `chat-api-kit.md`, `extending.md`, `chat-storage-contract.md`. Tests: `chat/tests/test_feedback.py`; the OpenAPI snapshot gains the ack operation. TypeScript: `@djangocfg/widget-assistant` `sendFeedback(messageId, payload)` posts such a turn without a user bubble.

### Removed
- **Dependencies: `[full]` no longer installs dev tooling, and the base install drops 12 packages nothing imports (`@dev/completed/admin-slimdown/review/G-done.md`).** `django-cfg[full]` lost `pytest-cov`, `pytest-xdist`, `factory-boy`, `black`, `isort`, `flake8`, `mypy`, `pre-commit`, `build`, `twine`, `tomlkit`, `mkdocs`, `mkdocs-material`, `mkdocstrings`, `pymdown-extensions`: a production image no longer carries them (they stay in the `dev`, `test` and `docs` extras; `dev` also gets `django-stubs` and `djangorestframework-stubs`). `pytest`, `pytest-django` and `pytest-mock` stay in `full` because several projects run their suites on them without declaring them. **A project that ran black, isort, flake8, mypy, pytest-cov, pytest-xdist or factory-boy from the `full` install must declare them in its own dev group.** Removed base dependencies (no import in `src/`, `tests/`, nor in several projects or a project's code): `mypy`, `django-stubs`, `djangorestframework-stubs`, `faker`, `pywebpush`, `aiobreaker`, `loguru`, `colorlog`, `python-json-logger`, `dj-database-url`, `json-toon`, `toml`. A project that imports one of these (several projects already declare `faker`) must declare it. Kept although unused here: `beautifulsoup4` and `lxml` (several projects parse with them undeclared), `pydantic-yaml` (the CLI dependency check lists it), `setuptools`.
- **Admin slim-down, steps 0-4 (`@dev/completed/admin-slimdown`): dead surface, the dashboard API and `modules/django_fastapi` are gone; `Icons` moved.** django-unfold stays the admin base, pinned `>=0.110,<0.111`. Removed because nothing in the owner's projects used them: Flash messages (`FlashFieldConfig`, `one_time_flash_fields`, `flash_once`), `ToonField`, `VideoField`, `AvatarField`, `CounterBadgeField`, `ResourceConfig`, `BackgroundTaskConfig`, `SystemMonitor`, the `nextjs_*` template tags, `TargetType.ADMIN`. The dashboard REST API `/cfg/dashboard/api/` is removed (no caller found); the HTML tabs at `/cfg/admin/dashboard/<slug>/` stay, and `SystemHealthStatusEnum` is no longer pinned in `SpectacularConfig.enum_name_overrides` (a project that still maps it fails schema generation: delete the entry). `django_cfg.modules.django_fastapi` was an identical copy of `django_generator.fastapi`: import from `django_cfg.modules.django_generator.fastapi`. `Icons` now lives in `django_cfg.icons`; `from django_cfg import Icons` is unchanged, `django_cfg.modules.django_admin.icons` is gone. Constance no longer imports Unfold unconditionally. The thin core and the codemod that were drafted for this were not adopted: `PydanticAdmin` / `AdminConfig` stays the main admin class, and both pieces sit in `@archive/` (plan: `@dev/completed/admin-slimdown`). Also new: import-linter contracts (`make lint-imports`, report-only), `tests/test_public_api.py` and an import budget test. Docs: *Telegram* (duplicate suppression), *System Architecture* (import contracts).
- **DPoP (RFC 9449 sender-constrained tokens) is removed, in django-cfg and in `@djangocfg/*`.** It was opt-in, off by default (`DJANGO_CFG_DPOP_ENABLED`, `NEXT_PUBLIC_DPOP_ENABLED`) and no project we run enabled it. No flag, alias or shim is left. Removed: `middleware/dpop.py` (moved with its tests to `middleware/@archive/dpop/`), the `JWTConfig.dpop_enabled` field and the `DJANGO_CFG_DPOP_ENABLED` setting, the `cnf`/`jkt` binding at every mint point (OTP, TOTP and backup-code verify, password grant, OAuth; they now call `RefreshToken.for_user` and `.access_token`), the proof check in `JWTAuthenticationWithLastLogin`, the `cnf` re-stamp in `CustomTokenRefreshView` (now the stock SimpleJWT refresh), the `dpop` entry of the default CORS allowed headers, and in the generated TypeScript client the P-256 key, IndexedDB store, proof signing and the proof on the refresh call and the 401 retry (the block is kept as `ts/wrapper/templates/@archive/dpop/dpop_block.ts.txt`). npm: `dpopEnabled` is no longer exported from `@djangocfg/api`, `createBaseNextConfig` has no `dpop` option and no longer inlines `NEXT_PUBLIC_DPOP_ENABLED`, `ErrorsTracker` has no DPoP hint and its Copy cURL always carries the Bearer token. **Migration: a project that never set any of this changes nothing but must regenerate its client (`make gen` / `manage.py gen`, or `make generate`) after upgrading, so `helpers/auth.ts` loses the dormant proof code. A project that set `JWTConfig(dpop_enabled=...)` must delete the line (`JWTConfig` rejects unknown fields, so startup fails with a validation error otherwise); one that set `dpop: true` in `next.config` or `NEXT_PUBLIC_DPOP_ENABLED` removes them.** Tokens already issued with a `cnf` claim keep working: the claim is ignored and a token is never rejected because of it, with or without a `DPoP` header (tests: `tests/middleware/test_cnf_claim_is_ignored.py`). The `cryptography` requirement stays (PyJWT's EC/RSA backend). Docs: *Security* (canonical "DPoP was removed"), *JWT Configuration*, *Django settings*, *Data layer*, *Generated clients*, *Django monitor*, *Deployment security*, the `v2.3.0` release page (note added), package READMEs and `@docs`; plan `@dev/completed/remove-dpop/PLAN.md`.
- **The logger wrapper is gone: `get_logger`, `DjangoLogger` and `DjangoCfgLogger` (`django_logging`).** No alias and no deprecation window. **Migration: replace `get_logger(name)` with `logging.getLogger(name)` (or `logging.getLogger(__name__)`) and drop the import.** Removed: `django_cfg.get_logger`, `django_cfg.DjangoLogger`, `django_cfg.utils.get_logger`, `django_cfg.modules.django_logging.{get_logger, DjangoLogger, logger}` and the `log_*` helpers of the old Rich logger (`logger.success`, `.timer`, `.config_built` ...). The old `get_logger` rewrote a short name to `django_cfg.<caller path>`; a plain name is now used as given (django-cfg's own modules use `__name__`, so they stay under `django_cfg.` and keep the generated `LOGGING` handlers; the telegram, email and monitor loggers keep their `django_cfg.*` names). Kept as plain functions in `django_logging/utils.py`, still importable from `django_cfg.modules.django_logging`: `sanitize_extra`, `clean_old_logs`, `RESERVED_LOG_ATTRS`; the generated `LOGGING` dict (`config.build_logging_config`) and the prune logic are unchanged. 54 call sites in django-cfg migrated. Docs: the *Django Logging* page is the canonical one; *logging*, *monitoring*, *modules overview*, *architecture* and *registry* pages fixed.

### Changed
- **Logs: django-cfg decides where they go, and every file is bounded (`django_logging`, `django_monitor`).** (1) New typed `DjangoConfig.logging` block (`DjangoLoggingConfig`): `dir` (default None), `level`, `format`, `rotate_mb` (10), `backups` (5), `retain_days` (14). Precedence for each: explicit config, then env (`DJANGO_CFG_LOG_DIR`, `_LEVEL`, `_FORMAT`, `_ROTATE_MB`, `_BACKUPS`, `_RETAIN_DAYS`), then the built-in default. The old config field `log_dir` is now `dir`. (2) Defaults need no setup: general logs are stdout JSON (text at a terminal) with no file. Monitor events also get their own small rotating file `djangocfg/monitor.log` (10 MB x 5) so `monitor_tail` has a source that outlives `docker logs`; its directory is `logging.dir` / `DJANGO_CFG_LOG_DIR`, else `/var/log/<app>` if writable, else the per-user state dir (`~/.local/state/<app>/log` on Linux, `~/Library/Logs/<app>` on macOS). If none is writable there is no file, events go to stdout and one warning is logged. A default inside the project tree is never used. A general `django.log` exists only when `dir` is set. (3) **Removed, no deprecation window and no alias:** the `<cwd>/logs` fallback (and its warning), the `<cwd>/.cache` cache fallback (the cache dir is `logging`-independent: config `cache_dir`, `DJANGO_CFG_CACHE_DIR`, else the per-user cache dir), and the env vars `DJANGO_CFG_LOG_FILE`, `DJANGO_CFG_LOG_ROTATE`, `DJANGO_CFG_LOG_MAX_BYTES` (use `_ROTATE_MB`) and `DJANGO_CFG_LOG_KEEP_DAYS` (use `_RETAIN_DAYS`). **A project that bind-mounts `/app/logs` can drop the mount; to keep `django.log` somewhere it sets `logging.dir` / `DJANGO_CFG_LOG_DIR`.** (4) Monitor events are no longer written twice when a directory is set (they went to `monitor.log` and, by propagation, `django.log`). (5) File handlers are size-rotated by django-cfg (`LazySizeRotatingFileHandler`), safe with several workers (rename under an `flock`); `rotate_mb=0` leaves rotation to logrotate. (6) New `python manage.py log_prune [--dir --days --keep --max-mb --apply]` (dry run by default) and a boot self-check: in a background thread, at most once a day per directory, rotated django-cfg files older than `retain_days` or past `backups` are deleted, then the oldest until the directory is under 500 MB (`DJANGO_CFG_LOG_DIR_MAX_BYTES`), one warning if it is still over; `DJANGO_CFG_LOG_PRUNE=0` turns it off; it never blocks boot. (7) `Telegram is not configured` is one WARNING per process instead of an ERROR per send. (8) Stale docs (`<cwd>/logs/djangocfg/monitor.log`, midnight rotation, 30 backups) corrected in `django_monitor/@docs`, `django_logging/@docs` and the public docs.
- **Browser events are one flat JSON line, and the ingest endpoint is bounded (`django_monitor`).** (1) With the JSON format the event fields (`event_type`, `fingerprint`, `level`, `message`, `url`, ...) are top-level keys of the line instead of JSON inside `message`; the text format is unchanged; `monitor_tail` reads both shapes. (2) A fingerprint repeating within 60 s is logged once and counted in the Django cache; one `django_cfg.monitor.repeat` line carries the count (server and browser events). A missing fingerprint is derived from type, normalised message and first stack frame. (3) Browser events below `warning` (info/debug, `PAGE_VIEW`, `PERFORMANCE`, `CONSOLE`) are no longer logged unless `MONITOR_LOG_VERBOSE` is on; `devtools.ping()` always is. (4) Limits: body over 64 KB is 413; 60 requests and 300 events a minute per client (429); 3000 events a minute per project (dropped, counted in `monitor_status`, still 202); `message` 2000, `stack_trace` 8000, `extra` 4 KB and 3 levels, one line 16 KB, with `truncated: true`. (5) The client is the socket peer unless `MONITOR_CLIENT_IP_HEADER` names the header of your own proxy (`CF-Connecting-IP`, `X-Forwarded-For` read from the right, `MONITOR_CLIENT_IP_HOPS`); the first `X-Forwarded-For` entry is never trusted. `RealIPMiddleware` now keeps the socket peer in `META["DJANGO_CFG_PEER_ADDR"]`. The `origin` header is logged. Not done: Redis window, `monitor_top`, Telegram escaping (plan slices L4-L7).

### Added
- **`monitor_tail --stdin`: read monitor events from a pipe (`django_monitor`).** In containers events go to stdout and no file is written, so `docker logs <container> 2>&1 | python manage.py monitor_tail --stdin [-n N] [--frontend] [--user ID] [--fingerprint HEX] [--session ID]` now works (`-` is the same as `--stdin`). Only JSON lines whose logger starts with `django_cfg.monitor` count; banners, tracebacks and other loggers are skipped silently. Filters, the `-n` cut (after the filters) and the output are identical to file mode. stdin is read only with `--stdin`/`-`, never otherwise (a TTY with `--stdin` prints a message instead of blocking). Without `--stdin` and without a log file the command prints where it looked and the exact `docker logs <container> 2>&1 | ...` line. Existing projects: nothing changes. Docs: *Management commands*, *Django Logging*. Tests: `django_monitor/tests/test_monitor_tail.py`.
- **Browser errors carry the signed-in user (`django_monitor`, `@djangocfg/devtools`).** (1) `POST /cfg/monitor/ingest/` now tries the Bearer JWT (the project's `JWTAuthenticationWithLastLogin`) and, when it is valid, puts `user_id` (`request.user.pk` as text: integer or uuid; never an e-mail or a name) on the flat event line next to `session_id`. It is soft: no header, wrong scheme, bad, expired or revoked token, deactivated user or a database error leaves the request anonymous and still 202; the endpoint never answers 401/403, and a session cookie is never used (no CSRF). Anonymous events have no `user_id` field; a `user_id` in the request body is ignored. The token is read after the cheap limits and the payload check, so junk traffic costs no user lookup. (2) Rate limits stay per client address and now also count the signed-in user (60 requests, 300 events a minute, 429), so one account cannot hide behind many addresses. (3) A repeat inside the 60 s dedupe window is counted, not logged: the line carries the user of the first occurrence, and the `monitor.repeat` line has no user. (4) `@djangocfg/devtools`: a regular flush sends `Authorization: Bearer <cfg.auth.access_token>` (cookie, else local, else session storage) when there is one; the body is unchanged; the unload flush stays header-free (text/plain, no preflight) and is therefore anonymous. `authorization` is in the default `cors_allow_headers`; a project that replaced that list must add it. (5) `monitor_tail --user <id> --fingerprint <hex> --session <id>` (combinable, applied before `-n`) and `user=<id>` in the output. **Privacy: a primary key is a personal identifier; a project with a privacy page should say that browser errors are reported with the user id when signed in.** Existing projects: nothing to change; ids appear after the django-cfg release is deployed and the devtools package is updated (an older devtools sends no token, so events stay anonymous). Docs: *django_monitor* overview ("Which user hit the error"), *Frontend devtools* ("Who was signed in"), *Management commands*, *Analytics privacy*, module `@docs`. Tests: `django_monitor/tests/test_ingest_user.py`, `test_monitor_tail.py`, `devtools/src/__tests__/ingestAuth.test.ts`.
- **Browser error reporting is hard to misconfigure and easy to verify (`@djangocfg/devtools`, `@djangocfg/layouts`, `django_monitor`).** (1) With `ingest` on and no base URL (`devtools={{ baseUrl }}`, `NEXT_PUBLIC_API_URL`), devtools no longer drops events silently: it logs one console warning naming the fix, counts the dropped events as `failed` with a `lastError`. (2) `window.devtools.status()` now returns `{ ingest, baseUrl, queued, sent, failed, lastError, lastSentAt, circuitOpen }` (type `DevtoolsStatus`; it still prints). (3) New `devtools.ping()`: sends one info event `devtools ping` and resolves with `status()`; django_monitor logs it and never alerts. (4) `BaseApp` derives the devtools `baseUrl` from `auth.apiUrl`, and takes a new `apiUrl` prop for `auth={false}` apps; precedence `devtools.baseUrl`, `apiUrl`, `auth.apiUrl`, `NEXT_PUBLIC_API_URL` (`resolveDevtoolsBaseUrl` is exported). (5) New `python manage.py monitor_tail [-n N] [--frontend]` prints the last events from `monitor.log` (both log formats) so an operator can verify without docker and grep. Browser events were already logged at every level (not only errors) and Telegram stays errors-only: now covered by a test that posts a batch to `/cfg/monitor/ingest/` and finds it in the log. No persistence added, wire format unchanged. Existing projects: nothing breaks; an app with `auth={false}` and no env var now warns in the console, fix it with `apiUrl`. Docs: `django_monitor/@docs`, *Frontend devtools* and *Management commands* pages, `@djangocfg/devtools` and `AppLayout` READMEs. Tests: `django_monitor/tests/test_frontend_visibility.py`, `test_monitor_tail.py`, `devtools/src/__tests__/ingestStatus.test.ts`, `layouts/.../devtoolsBaseUrl.test.ts`.
- **Single sign-in cannot loop.** The sign-in host marks the `next` it sends a signed-in visitor back to with `sso_ret=1`; a follower that sees the marker and still has no session (the shared cookie did not reach it) goes to the host with `sso_error=cookie`, and the host then shows the form with a notice instead of sending the visitor back again (middleware and `AuthProvider` both honour it; the marker is stripped from the address bar once the session is there). A stale cookie costs one extra hop, not a loop. Exports: `markReturn`, `hasReturnMarker`, `stripReturnMarker`, `SSO_RETURN`, `SSO_ERROR`. Docs: *One sign-in host* page (+ "Why it cannot loop"), `@djangocfg/api` `@docs/AUTHENTICATION.md`, `AuthLayout` README, `@docs/LAYOUTS.md`.
- **One sign-in host for the whole family (`auth={{ sso: true }}`).** The host is derived: `auth.` + the registrable domain of `NEXT_PUBLIC_SITE_URL` (`deriveAuthHost`); `sso: { authHost, authLabel }` or `NEXT_PUBLIC_AUTH_HOST` override; no variable is needed. A dedicated host (`auth.`/`id.`, any name) holds the only sign-in page; every other host, the public apex site included, is a follower; on the auth host the same setting means "I am the sign-in" (no redirect, no loop). `sso.host` stays as an alias. The cookie `Domain` is forced to the apex when it is on, so a Google sign-in ending on the auth host leaves the session on `.apex`. Off unless set; the shared cookie session (2.3.372) is unchanged. With `auth={{ sso: { host: 'example.com' } }}` in `BaseApp` or the variable, a follower host (`my.`, `hub.`, ...) never renders `/auth`: `useCfgRouter` turns every hop to the auth route (guard, `RedirectPage`, expired session) and a direct visit into `https://auth.example.com/auth?next=<page>`; the host saves the validated `next` as its back-url, so the existing post-sign-in navigation returns the visitor; sign-out goes to the host without `next`. `AuthLayout` shows a preloader on a follower; `useAuth().sso` exposes `{ enabled, isAuthHost, authOrigin, apex, reason }`. Outside the apex (localhost, `*.vercel.app`) it is ignored with one console line and the old per-host sign-in runs. One Google redirect URI (`https://auth.example.com/auth?provider=google`): followers never start OAuth. `next` is accepted only as a plain path or `https://` + the apex or a subdomain (no `//`, `\`, userinfo, ports, other schemes, control characters, nested `/auth?next=`, > 2048 chars): `safeNext` in `@djangocfg/api` (`auth/utils/sso.ts`, also from `@djangocfg/api/storage`) and its twin `django_cfg.core.site.safe_next_url` (Site registry, `accept_subdomains`, no `api.`/`mcp.` hosts). New `@djangocfg/nextjs/auth/middleware`: `createSsoMiddleware({ authHost, protect, allow })` answers a protected path without the cookie pair with a 307 to the host, and sends a signed-in visitor of `/auth?next=` straight back (edge-safe, reads the forwarded host). `AuthConfig.sso.cookieDomain` forces the cookie domain. Not built: an `HttpOnly` session issued by the API (Django reads only the `Authorization` header by design; see docs). Docs: `apps/docs/content/frontend/single-sign-in-host.mdx`. Tests: `sso.test.ts`, `ssoRouter.test.ts`, `nextjs/src/auth/middleware.test.ts`, `tests/core/test_safe_next_url.py`.
- **Settings → API keys: copy button.** The masked key now has a copy button (tooltip "Copy to clipboard", check mark for 2 s). The full key is fetched at the click through the reveal call (it does not rotate the key and the mask stays on screen); a just-regenerated key is copied as shown. `useApiKey().reveal({ show })` now resolves to the full key; `show: false` copies without displaying it.
- **widget-assistant: floating window, ⌘J, new button.** The chat is a **floating window bottom right** on tablets (not modal: no backdrop, the page stays usable) and a full-screen sheet on phones; closing slides it out. `AssistantFrame` takes `onOpenChange` and `hotkey` (default `ASSISTANT_TOGGLE` = `mod+j`, ⌘J / Ctrl+J, works from inside a text field; Esc is deliberately not bound, so a draft is never lost to a stray key; the chat stays mounted, the unsent draft survives close). `AssistantMark` (the "AI" tile, `currentColor`, follows the theme) is the button's icon, the signed-out view's mark and the greeting mark in stories (`icon` prop replaces it), its name and tooltip come from the bundled `fabLabel` in 17 languages (`label` optional), and the tooltip shows the name and the combination for the viewer's system; Help lists the key (`helpToggle`). `createAssistantUi` takes `restoreFrom` (default 1280): a remembered "open" no longer reopens as a full-screen chat after a reload in a narrow window.
- **ui-core: `Button` / `ButtonLink` take `tooltip`; `useCanHover`; `TooltipHint`.** `<Button tooltip="Open">` or `tooltip={{ content, hotkey: 'mod+j', side, align, sideOffset, delay, hoverable }}` (`TooltipConfig`) replaces the `Tooltip` + `TooltipTrigger` + `TooltipContent` wrapper. It is drawn only where the device can hover (new hook `useCanHover`: `(hover: hover) and (pointer: fine)`), mounts no provider, closes when the pointer leaves, and wraps a disabled button in a span so it can be hovered. `TooltipHint` is the base for non-buttons. widget-chat `PanelIconButton` (round ghost button, label + hotkey tooltip) is now the one control of the chat header: Help, "...", new chat, sessions and Close, and `PanelCloseButton` forwards its ref so a `DialogClose asChild` works. The account menu no longer shows `⇧⌘,` next to Account: nothing ever bound it, so the hint promised a key that did nothing. Almost every `Tooltip` wrapper around a button in the packages (devtools, forms, diagram, data, map, media, editor, agent, sidebar) is now `tooltip` / `TooltipHint`; `CopyButton` takes `tooltip` too. widget-chat: `ComposerButton` takes `tooltip` (send, think, mic, dictation language), message actions and "jump to latest" use `TooltipHint`, `ChatTooltip` / `ComposerTooltip` are removed; widget-player buttons use `tooltip` instead of the native `title`. The Notion popover shadow is shorter and softer; the close button's right gap equals its vertical gap.
- **ui-core: tooltip surface is a token, touch targets keep field sizes.** `--tooltip-bg` / `--tooltip-fg` / `--tooltip-border` (default: inverse; the Notion preset uses the popover surface with a hairline). The 44px rule below 768px no longer inflates checkbox, switch, radio, combobox and tab (they got a 44px hit area from an invisible `::after` instead): fields keep one height. `Tooltip` is no longer hoverable (it closes when the pointer leaves the trigger; `disableHoverableContent={false}` restores it). The `PrivateLayout` sidebar button has a tooltip with the ⌘B / Ctrl+B combination and the resize line is a 2px primary line on the divider. `SidePanel` ignores presses and Esc that belong to a nested menu or popover (closing a menu closed the panel) and takes `backdrop`.
- **widget-assistant: one signed-out view and one placement rule, both in the frame.** `AssistantFrame` and `ChatDock` take `requireAuth` and `lock`: a signed-in reader gets the chat, a reader still being identified an empty body, anyone else a big icon, a reason and a **Sign in** button (saves the page, goes to the django-cfg auth route through `useAuth` / `useCfgRouter` of `@djangocfg/api/auth`, now a peer dependency), centred in the column; `lock` (`AssistantLockOptions`) changes words, icon, action or replaces the block. New exports `AssistantAuthGate`, `useAssistantAccess`, `useSignIn`. `AssistantFrame` also takes `dockFrom` (default **1280**, a host passes nothing; `0` turns self-docking off): a column from that window width, the side panel or sheet below it, so a host renders no `ChatDock` and no media query (the chat no longer competes with the page on a narrow window). Also: the time and copy row is hidden under the newest message while its answer streams and for an empty row; the sidebar of `PrivateLayout` has no group dividers and a denser rhythm (`--sidebar-item-h`, `--sidebar-item-gap`). Docs refreshed: widget `README`, `@docs/{interface,connect,customization,architecture}`, rules `assistant.md`. Hosts (several projects) switch after the npm release and `make update`.
- **Chat knowledge base: the cross-language gate is met without embeddings (chat-knowledge-base K4).** The agent now searches in the KB language: the prompt block says the index holds `<language>` text only, translate before every `kb_search`, search with a few key terms, 2-3 phrasings, "no matches" means wrong wording, and call `kb_search` first every time; the `kb_search` tool description says the same, and a search with no hits answers with a sentence naming the KB language (`KbSession.language`). A hyphenated query word also searches its joined form (`non-profit` finds `nonprofits`). `evalkit` lists the queries the model searched for next to each miss. Live eval (`google/gemini-2.5-flash`, 40 questions, en/ru/ko/de/es): recall@8 75% (MRR 0.63; en 8, de 7, es 6, ko 5, ru 4 of 8) -> 100% (MRR 0.99, every language 8/8; a second run 100%, 0.97). Decision: the embedding lane is not built. The live vectorisation check (S8) passed: a Russian query ranks the English chunk first; the embedder reads its key from `DJANGO_LLM_KEYS__OPENROUTER`. Docs: `chat-knowledge.md`, `vectorisation.md`.
- **Chat: optional multilingual vectorisation, never one vector per message (universal-chat S8, D6).** New `django_llm.agent.chat.vectors`: `chunking.chunk_lines` (runs of at most 20 consecutive messages, also cut by a token budget; closed chunks never change, the tail is re-embedded when it grows), `embedder.llm_embedder` over `embed_texts` (OpenRouter `openai/text-embedding-3-small`, batches of 64), `rank`, `AbstractChatChunk` (FK to the host's Thread; vector as JSON, pgvector is a host override) and `service.sync_threads` / `sync_pending` (job and backfill, one batched call, a hash decides what is re-embedded) / `search` (owner-scoped, cosine in memory). The ready app gets `cfg_chat.ThreadChunk` (migration `0002`), `ChatConfig.vectors` (default off) with `vector_model`, `vector_chunk_messages`, `vector_token_budget`, `vector_interval`, the `tasks.vectorise` schedule and `GET /cfg/chat/search/`; the kit's `urls(..., search=)` mounts the route for any host; command `chat_vectorise --chunk-model app.Model [--all]`. The knowledge base's optional embedding lane is meant to reuse `chunking`/`embedder`/`rank` (not built). Offline tests use a fake embedder; the live Russian-to-English check (`CHAT_VECTORS_LIVE=1`) is skipped, the OpenRouter key being dead. Docs: `agent/chat/@docs/vectorisation.md`.
- **The ready chat: `ChatConfig` and `django_cfg.apps.tools.chat` (universal-chat S7, D1).** `chat = ChatConfig()` in a project's `DjangoConfig` installs a thin app (label `cfg_chat`: concrete `Thread`/`Message`, tables `cfg_chat_thread`/`cfg_chat_message`, migration `0001`), registers a default kind (`assistant`, from `instructions`/`models`/`max_tokens`/`history_window`/`knowledge_dir`), builds `ChatService` with its policy read from config on every request (`messages_per_day`, `max_text_chars`, `title_models`, kill switch `paused`, site `daily_token_budget` through `TokenBreaker`), mounts the API kit at `/cfg/chat/` (via `django_cfg.apps.urls`), registers the text-free admin, appends a generated-client group `chat` to the host's `openapi_client.groups`, and schedules the reaper (`reap_interval`, default 60 s) and nightly prune (`prune_days`, default 180) through the RQ schedule collector (`ChatConfig.get_rq_schedules()` -> `apps/tools/chat/tasks.py` -> `chat.ops`). Existing hosts (several projects) keep their tables and never set `chat`. `add_django_cfg_urls` no longer mounts a `django_cfg.*` app of a client group a second time under the api prefix (it duplicated the URL namespace). Docs: `django_llm/agent/chat/@docs/chat-app.md`. Tests: `agent/chat/tests/test_chat_app.py` (15; install, migrate check, scripted turn, kill switch, budget, schedules, tasks, commands, client group, knowledge). The test project turns the app on with `ChatConfig(models=["test/model"])`.
- **Typed SSE stream in the generated TypeScript client (chat-sse-codegen C0-C2).** A `text/event-stream` operation now gets `_<group>/streams.ts` (flat layout `streams.ts`) with `stream<OperationId>(options)`: an `AsyncGenerator` of the 200 frame union (`switch (frame.type)` narrows), the SDK method's options (`path`, `body`, `signal`, `auth`, `fetch`), no retry, and a typed `StreamHttpError` (`status`, `retryAfter` seconds, `problem`) for a refusal before the stream (409, 429 ...) and for a lost connection, thrown after the frames already received. Why it was needed (spike, hey-api 0.99.0): the raw SDK method retried forever, threw an untyped `Error("SSE failed: 409 Conflict")` and, because drf-spectacular types the discriminator as a one-value enum component, the `oneOf` union collapsed to `never`. New `postprocess.discriminator_literals` rewrites those properties to `{type: string, const}` for the hey-api input only (zod, python and go still see the enum; a spec without a discriminated union is passed through byte for byte). New `OpenAPIConfig.generate_sse_streams` (default on; emits nothing for a group without an SSE operation, removes a stale file); `ts_extras` extra `"streams"`. Existing generated clients are unchanged (`make gen` in the reference project: empty diff). `HEY_API_VERSION` stays `latest`. Hosts regenerate when they adopt the kit; the widget's own transport is untouched. Nothing released. Docs: `django_generator/.../ts/README.md` ("streams/"), `chat-api-kit.md` ("Generated TypeScript client"). Tests: `openapi_processor/tests/ts/test_streams.py`.
- **Chat: the S3 items that were deferred (universal-chat S3, second half).** `ChatKind.closing_payloads(deps, final_text) -> payloads | None` sends ui payloads computed from the finished text (a project's citations) between the last `text_delta` and `done`, stored in `parts`, replayed, held to `payload_kinds`, a failing hook keeps the answer. `ChatKind.after_tool(deps, tool_name, output_text) -> payloads | None` (sync or async) runs after each tool result and may add parts; `stream_agent_run(after_tool=)` is the lower-level seam. `ChatKind.message_constraints=MessageConstraints(max_text_chars, min_text_chars, context_keys, check)` validates the incoming message before the quota and before anything is stored; the kit answers 400 `invalid` + `field`. `ChatService.list_for(nonempty=True, limit=)` (and `only_with_messages`) no longer joins messages: `message_count` is `last_seq`, `last_message_at` is `updated_at` (`ThreadQuerySet.nonempty()`). New `chat.admin` (`ThreadAdminMixin`, `MessageAdminMixin`: read-only, JSON fields, filters, cost and token totals, text-free unless `show_text = True`). One INFO line per run from `ChatService` (`chat run kind= status= model= tokens_in= tokens_out= cost_usd= latency_ms= tools= thread= message=`; no user text, no tool arguments). Backward compatible: every new field defaults to off. Still open: `message_constraints(prefix)` for constraint names, `chat_prune` predicate, `table_pricer`. Nothing released. Docs: `@docs/agent/chat-api-kit.md`, `chat-harness.md`. Tests: `agent/chat/tests/test_s3_deferred.py`.
- **Chat knowledge base: the gaps found adopting it in several projects (K5).** `Knowledge(tool_prefix="kb_")` renames the four tools, their error sentences and the prompt (`library_search` ...); a host tool with a `kb_*` name now fails the answer with a log line naming the clash and the fix. Front matter with an unquoted `: ` in a value is read as plain `key: value` lines and `kb_check` warns `front-matter-lenient` with the line and key and "quote values that contain a colon"; any other YAML error is an error naming line and key. `check_dir(path, strict=False) -> Report` (`Report.ok()`, `.summary()`), `Page.__str__` / `Page.find_line(sub)`, `chat.testing.instructions_of(model)`, `override(kind, **fields)` (context manager) and `find_line(base, path, text)`. A kind with knowledge on and no folder logs one WARNING per worker naming the expected path; the first build of a disk base logs the resolved root at INFO. `kb_check` ends with one greppable line `kb_check: OK|FAILED errors=N warnings=N files=N ...`. The kb tools already shared `KindLimits.tool_calls_soft` with the host's tools (now tested with a host tool, and documented, including the `Tool.prepare` note). Nothing released. Docs: `@docs/agent/chat-knowledge.md`. Tests: `agent/chat/tests/test_knowledge_core.py`, `test_knowledge_chat.py`.
- **Chat knowledge base eval (knowledge-base K4).** `django_llm.agent.chat.knowledge.evalkit`: `run_index` (deterministic, English-translated query from the fixture) and `run_agent` (real model through `kind_source`) report recall@8 and MRR per language; a gold path missing from the base fails the run instead of shrinking the denominator. Fixture `chat/tests/kb_eval/` (25 nested English files, 40 questions in en/ru/ko/de/es). Agent mode runs only with `KB_EVAL_AGENT=1` and a working OpenRouter key. Nothing released. Docs: `@docs/agent/chat-knowledge.md`. Tests: `agent/chat/tests/test_knowledge_eval.py`.
- **Chat knowledge base: `ChatKind(knowledge=...)`, a folder of markdown every harness chat can search and cite (knowledge-base K1-K3).** New package `django_llm.agent.chat.knowledge`. Files stay the source of truth (no tables, no migrations); `DiskKnowledgeBase` scans the folder (`.md`/`.mdx`/`.txt`, front matter `title`/`description`/`aliases`, `_index.md` per directory) and keeps an in-process SQLite FTS5 index per worker, rebuilt when names, sizes or mtimes change (checked at most every 5 s); heading-aware chunker with absolute line numbers; Porter stemming plus a first-five-letters match for Cyrillic, so a Russian query finds English text through `aliases`. `KnowledgeBase` Protocol, `StubKnowledgeBase`, `ScopedKnowledgeBase`. The kind gets four read-only tools with hard caps (`kb_tree`, `kb_search` <= 15 hits, `kb_outline`, `kb_read` <= 200 lines / 12k chars with a `[lines 1-200 of 3412; continue with start_line=201]` footer), a per-answer read budget (40k chars), "already read" dedup, output wrapped as quotation, and the collapsed folder tree (depth 2, <= 6k chars, deterministic, hash-versioned) in the system prompt after the kind's own text; a "cited file never opened" note is appended to an answer that cites one; the existing soft/hard tool caps apply, and compaction defaults to 6 kept tool results when the kind sets none. `ChatKind.knowledge`: `True`, a subfolder, an absolute path, a base, `Knowledge(source, language, caps, guard)` or a callable of the deps (audience scoping); default off, a missing folder is off, a failing base is logged and skipped. Settings `CHAT__KNOWLEDGE_DIR` (default `<BASE_DIR>/knowledge`) and `CHAT__KNOWLEDGE_LANGUAGE`. Security: HTML comments and zero-width characters stripped on load (lines do not move), no absolute paths / `..` / dotfiles / other extensions, symlinks neither listed nor followed. Commands `kb_check` (front matter, dead links, duplicate titles, oversize, tree size, skipped files; `--strict` for CI), `kb_tree`, `kb_search`. Nothing released; no host adopts it yet. Not built: eval (K4), host adoption (K5), persistent index / Postgres / several roots (K6). Docs: `@docs/agent/chat-knowledge.md`. Tests: `agent/chat/tests/test_knowledge_core.py`, `test_knowledge_chat.py`.
- **Chat hooks and framework gaps (universal-chat S3).** `ChatService(thread_model, policy, *, resolve_thread=, on_answer=, title_job=)`: `resolve_thread(service, actor, id)` is the tenancy rule (default the owner's thread; `None` = the one 404), `create(..., fields={...})` sets host columns, `KindScope.thread` hands `make_deps` the Thread row; `ChatPolicy.check_quota(actor, thread, now)` replaces the daily cap and may raise the new `QuotaExceeded(detail, code=, status=, retry_after=)` (`RateLimited` is its 429 subclass; the kit answers with its status); `on_answer(stored_row, RunOutcome)` runs after the answer is stored and cannot lose it; `ChatKind.title_of(text)` (default collapses whitespace, cuts at 80) and **LLM titles** (`ChatPolicy.title_models`, default off): a cheap model titles the thread after its first answer, off the request (`chat.titles`, daemon thread or the host's `title_job`), first exchange only, in the user's language, fallback to the trimmed text on any failure. Gaps from the three adoption reads: `KindLimits.tool_calls_soft` (soft tool cap), `tool_result_chars` / `keep_tool_results` (compaction, `chat.compaction`), `model_settings`; `ChatKind.capabilities`, `retries`, `transient_context` (per-turn context keys never stored on the thread); `ChatService(policy=callable)` read on every use; `ChatPolicy.available` (503 before anything is stored; kit checks it on send) and `chat.limits.TokenBreaker` (UTC-day site token budget in the cache, settable key); `ChatPolicy.fallback_prices` / `default_price` (an unpriced run is estimated, never NULL) and `models` accepting `"a/b, c/d"` (`parse_chain`). `ServiceUnavailable` moved to `chat.errors` (still exported from `chat.api`). `chat.testing.ScriptedModel` now answers non-streamed requests and records `tools_offered`. The abstract models are unchanged. Deferred items since built (next entry), except `table_pricer`. Nothing released. Docs: `@docs/agent/chat-api-kit.md`. Tests: `agent/chat/tests/test_hooks.py`, `test_api.py`.
- **Chat API kit: `django_llm.agent.chat.api`, the HTTP half of the chat harness (universal-chat S1).** `urls(service, *, operation_id_prefix, tag, trailing_slash=True, default_kind=None, throttle_classes=(), send_throttle_classes=None, authentication_classes=None, permission_classes=None, gate=None)` mounts `GET/POST threads`, `GET threads/<uuid>` and `POST threads/<uuid>/messages` (a host needs about 10 lines). The stream is `text/event-stream` over `ChatService.frames` (widget wire) and is declared in OpenAPI as a `oneOf` of eight frame schemas discriminated on `type` (`ChatFrame`), not excluded; the `type` set is pinned to the shared `events.json` both ways. Every refusal before the stream is `application/problem+json` with the six wire codes (`unauthorized`, `busy`, `invalid`+`field`, `rate_limited`+`Retry-After`, `unavailable`, `not_found`), whichever layer raised it; `ServiceUnavailable` and `gate(request)` give a host a 503 kill switch; DRF throttles become the 429. Operation ids are `<prefix>_threads_list|threads_create|threads_retrieve|messages_create`. New `ChatService.list_for(..., only_with_messages=True)` (the sessions list of the wire contract). New commands `chat_reap` (close `running` answers older than `--older-than`, default 120 s, as `error/failed`) and `chat_prune` (`--days` 180, `--kind`, `--batch`, `--dry-run`; counts only), over `agent/chat/ops.py`. The abstract models are unchanged (no column or help_text change: a project's `kind` help text names its own `modules.harness.kind`, so aligning it would put a wrong path in the framework, and the `related_name` state change is needed anyway). Nothing released; no host adopts it yet. Docs: `@docs/agent/chat-api-kit.md`. Tests: `agent/chat/tests/test_api.py`, `test_api_schema.py` (snapshot `tests/snapshots/chat_api_openapi.json`), `test_ops.py`.
- **Agent plane: the chat harness (`django_llm.agent.chat`), moved up from a project.** Product-free, engine 1.3.0. `ChatKind` (+ `KindLimits`, `KindContext`, `KindScope`, registry) declares a chat; `kind_source(kind, deps, history, prompt, model=)` runs it on `stream_agent_run(wire="widget")` with limits, the model chain with fall-over, `require_answer`, captured `out.tool_calls`; `AbstractThread` / `AbstractMessage` (+ `ThreadQuerySet`, `MessageQuerySet`) are the persisted-turn tables (seq under a row lock, partial-unique `client_id`, one running assistant message per thread, `for_owner` tenancy, no delete); `DjangoTurnStore` + `ChatService` / `ChatPolicy` give sessions (many threads per user, `message_count`, `last_message_at`), the daily cap, history windows, `begin` / `frames` (flush while streaming, shielded finalize, replay, `reap_stale`). Testing kit `chat.testing` (`scripted` `FunctionModel`, `Conversation`, `free_pricer`, `parse_sse`, `assert_on_wire`) and `chat.pytest_plugin` (the `live` marker: deselected by default, skipped without `ASSISTANT_LIVE=1` and a key). Wire: new `reasoning_delta` / `reasoning_end` frames (`ReasoningDeltaEvent`, `ReasoningEndEvent`; the shared fixture now has them); `ui_payload.data` is any JSON and `UiPayload(kind, data)` with `payload_kinds=` is the open form of the closed payload set; `ToolCallEvent` / `ToolResultEvent` carry `tool_call_id`, `DoneEvent` carries `model` (neither on a wire). Pricing: `price_run(..., offline=, fallback_prices=, default_price=)`, `RunCost.estimated`, async `aprice_run` (thread + timeout, never raises), `ModelsCache.get_model(fetch=)` / `calculate_cost_from_usage(fetch=)`. **Breaking, widget wire only:** an `error` frame now carries the per-code default message instead of the exception text. `RunCost` gained a field (`estimated`, default False). Docs: `@docs/agent/chat-harness.md`, `features/modules/django-llm/chat-harness`. Tests: `agent/chat/tests/`, `agent/runtime/tests/test_harness_additions.py` (a concrete host lives in `tests/chat_harness`).
- **django_mcp: `mcp_tools(...)` and `McpToolProvider` hand registry tools to a pydantic-ai `Agent`; `ProxyTool` passes images through.** Annotations become `ToolMeta` (`meta_from_annotations`), the provider filters by prefix, names or `MCPProfile`, tools run off the loop with the caller's `MCPContext`, image blocks come back as `BinaryContent`. Docs: django_mcp `@docs/remote-frontend.md`. Tests: `tests/test_agent_tools.py`.
- **django_mcp: a non-Django app can publish its own MCP tools, resources, prompts and instructions.** `MCPConfigBuilder.add_remote_manifest(url, secret, prefix="", public=False)` lazily fetches `<url>/mcp-manifest.json` (cached 300 s; a failure hides the app's entries and logs a warning, startup is never affected); its tools run as `ProxyTool`, a POST of `{tool, arguments, user_id}` to `<url>/mcp-call` with a 60 s HS256 bearer (`iss=django-cfg`, `aud`=origin). New `ResourceRegistry` / `PromptRegistry` (text, file or callable); `prompts/list` and `prompts/get` are served, `resources/read` consults the registry before `django://`. `initialize` now sends `instructions` (`set_instructions` on the builder or a profile) and advertises `resources` / `prompts` only when non-empty (before: `prompts` followed introspection and `prompts/list` errored). `/info/` adds `instructions`, `resources` and `prompts`. Docs: django_mcp `@docs/remote-frontend.md`. Tests: `tests/test_remote_manifest.py`.
- **`django_llm.features.transcribe`: transcription that survives content-filter refusals.** `transcribe(duration_s, cut, ask, chain, policy=...)` runs a chain of models per piece. A refusal in a 200 body (`PROHIBITED_CONTENT`, `finish_reason` `content_filter`, `promptFeedback.blockReason`) is `ContentBlocked`: that model is not asked again for the same audio and the next entry is tried; 429/5xx/network wait with backoff and jitter; 401/402 stop at once. A piece blocked by every model is halved (bounded) and the halves run on their own; one still blocked at the floor becomes a `Gap` and the job goes on (`NothingTranscribed` only when no text came out). Finished pieces are kept (`done=`), so a rerun asks only the missing ranges. Every charged call is summed: `Result.cost_usd` is the whole bill, each segment's cost is everything spent on its piece and names the model that answered. `DEFAULT_CHAIN` is data (`defaults.py`), chosen by measurement on a piece Gemini 2.5 refused: qwen3.8-omni-flash, gpt-audio-mini, gemini-3.5-flash-lite, gemini-3.1-flash-lite; `engine="stt"` entries use `/audio/transcriptions` (SDKRouter answers 404 there). Touching halves that failed the same way are reported as one `Gap`. `transcribe_range` runs one piece for callers that store each piece as it is done. Engine 1.2.0. Docs: `features/modules/django-llm/transcription`. Tests: `tests/test_transcribe_plane.py`. Replaces a project's private copy.
- **`useQueryState` shallow mode: write a query parameter without a navigation.** `@djangocfg/ui-core` router: `shallow?: boolean` on the hook options and on each `setValue` call (precedence: call, hook, false; default false, so nothing changes). A shallow write goes through `RouterAdapter.shallow?(url, { replace })` (new optional method; default and Next adapters write with the History API and a `null` state, others fall back to `push`/`replace` with bar and scroll off): no RSC request, no loading bar, no scroll. Also `useNavigate().shallow(href, { replace })`. Setters now read the live URL at call time, so two calls in one tick keep both parameters and functional updaters see the earlier write, in normal mode too. Tests in `useQueryState.test.tsx` and `adapters/nextjs.test.tsx`; README section "Shallow writes". Not yet checked in a live Next 16 `force-dynamic` page (no local servers).
- **Agent plane: `bus/events.py` speaks the widget's wire (second dialect), pinned by a shared fixture.** New `RunEvent` (`thread_id`, `message_id`, `client_id`, `seq`, `version=WIRE_VERSION`) and `StatusEvent` (`thinking` / `searching` / `answering`); `DoneEvent` gained `finish_reason` and `replayed`, `ErrorEvent` gained `code` (`unavailable` / `timeout` / `failed`) and `retryable`. Every event has `to_wire()` (the dict `@djangocfg/widget-assistant` decodes: `done` as `tokens_in` / `tokens_out` / `cost_usd` / `finish_reason`, `error` as `code` / `message` / `retryable`; `None` for `tool_call`, `tool_result`, `directive`, `approval_required`, so a public chat cannot leak the tool surface); `encode_sse(event, wire="admin" | "widget")` and `event_from_wire(dict)` are new, `SSE_HEADERS` and `PING` are exported. **Compatibility:** the default dialect is the admin one and `to_sse()` is byte for byte what it was (a test pins it); the admin chat and `django_mcp` are untouched. `agent/bus/tests/fixtures/events.json` is a committed copy of the widget's `src/wire/fixtures/events.json`; `test_wire_contract.py` fails when the copy differs, when a fixture frame does not round-trip or when events built by hand stop encoding to the fixture frames (it skips only where the widget is not beside the tree: the mirror, an installed wheel). The widget fixture's `_note` now names the Python copy. Docs: django_llm `@docs/agent/widget-wire-and-driver.md`, widget `@docs/wire-contract.md` and `server.md`.
- **`stream_agent_run(wire="widget")`, configurable limits, injectable payload types.** `wire="widget"` yields the widget's sequence (optional `run_info` first, `status thinking`, one `status` per phase change per tool call with `phase_for_tool={tool: phase}` or a callable, `status answering` before the text, a blank line between text parts after tool calls, coded `ErrorEvent`, `done.finish_reason` the model's own reason, `stop` when it gives none), never yields tool events unless `deps.expose_tool_events` is set, and ends an approval request with a non-retryable `error{failed}`. `limits=` takes `RunLimits` or a dict (`request_limit`, `tool_calls_limit`, `input_tokens_limit`, `output_tokens_limit`, `total_tokens_limit`, `per_request_input_tokens_limit`); resolution: argument, `deps.run_limits`, `set_default_run_limits(...)` (process default), then `RunLimits()`, whose `request_limit=15` is the old hard-coded value, so nothing changes by default; an unknown key raises `TypeError`. `payload_types=` (or `deps.ui_payload_types`) replaces the closed vehicle/tax-shaped `UI_PAYLOAD_TYPES` for a run (default unchanged); a payload may be a pydantic model or a dataclass with `kind`. `AgentDeps` gained optional `run_limits`, `ui_payload_types`, `expose_tool_events` (`None` keeps the caller's default, so admin chat still exposes tool events). New `runtime/limits.py` and `runtime/errors.py` (`error_code_for`, `DEFAULT_ERROR_MESSAGES`). Tests: `runtime/tests/test_streaming_widget.py`.
- **Agent plane: `RunDriver`, a product-free run driver for the widget's server half.** `agent/runtime/driver.py`: `RunDriver(DriverConfig(ping_s=15, max_run_s=60, flush_s=1), lock=CacheRunLock(), hooks=RunHooks(on_event, on_flush, on_finish))`; `await driver.open(source, run=RunEvent(...), key=...)` returns a run whose `frames()` is the SSE body. It sends `run` first, pings after `ping_s` of silence, ends a run past `max_run_s` as `error{timeout}`, runs `on_finish(RunOutcome)` exactly once in a shielded task whatever ended the run (done, error, timeout, the browser closing the connection, task cancellation, `abort()`) before it sends `done` / `error`, saves partial answers through `on_flush` (about every `flush_s` and after each payload), keeps tool events off the wire (they reach `on_event`), and holds a run lock per key (`CacheRunLock` on Django's cache with an owner-only release and a TTL, `InMemoryRunLock`, or any `RunLock`): a held lock raises `RunBusy` (answer `409 busy`) before an agent is built. `agent_source(...)` is `stream_agent_run(wire="widget")`. Replay by `client_id`, storage, models and rate limits stay with the host. Several projects can drop their copies in a later change; nothing here edits them. Tests: `runtime/tests/test_driver.py` (order, ping cadence, wall-clock cut, consumer gone, cancelled task, abort, error mapping, lock).
- **Docs: `@docs/agent/chat-storage-contract.md`.** The thread/message storage contract the widget's server half needs (fields, constraints, writer, QuerySet methods, lifecycle, reaper, retention, endpoints, tests), written from several projects. Spec only: the three thread tables differ and the message payload column is `parts` or `widgets`, so no models or migrations are shipped.
- **Logs go to stdout and caches leave the project tree; `import django_cfg` writes nothing.** One resolver, `django_cfg.core.utils.runtime_paths`: log dir = config `logging.log_dir`, then `DJANGO_CFG_LOG_DIR`, then none (stdout/stderr); cache root = config `cache_dir`, then `DJANGO_CFG_CACHE_DIR`, then `platformdirs.user_cache_dir(project)` (`project` = top package of `DJANGO_SETTINGS_MODULE`, else the working directory name). `DjangoConfig` gained `logging: DjangoLoggingConfig` (`level`, `format` `text|json`, `log_dir`) and `cache_dir`. Logging is the generated `LOGGING` dict (`modules/django_logging/config.py`): a file is opt-in (`DJANGO_CFG_LOG_DIR`, or `DJANGO_CFG_LOG_FILE=1` for the per-user log dir), `WatchedFileHandler` so `logrotate` owns rotation (`DJANGO_CFG_LOG_ROTATE=1` keeps in-process daily rotation, single process only), `DJANGO_CFG_LOG_FORMAT=json` for one object per line, `DJANGO_CFG_LOG_LEVEL`. Directories are created at the first write, with a fallback to stdout (logs) or the temp dir (cache) and one warning when not writable. `get_logger()` adds no handlers; the first call no longer clears root handlers, creates `./logs` or crashes in a read-only working directory. The LLM models catalogue, `llm/` response cache, translator cache, vision image cache (was `~/.cache/...`, ignored the env var) and the `FileBasedCache` default (`<cache>/django/<prefix>_<alias>`, was `tmp/django_cache/...`) all resolve through it. `get_logs_path()`, `Environment.logs_dir`, the startup banner and `monitor_status` use the resolver; the first two return `None` when logs go to stdout. New dependency: `platformdirs`. Docs: `features/modules/django-logging`, `deployment/logging`, `features/modules/django-llm/caching`. Tests: `tests/core/test_runtime_paths.py`.

### Changed
- **Docs only: `@djangocfg/widget-assistant` has an `@docs` folder.** `widgets/assistant/@docs` (architecture, wire contract, the Python server half, connecting a new project, customization, troubleshooting) verified against the widget source and the servers of several projects; the README links to it, and the agent plane `@docs/agent/README.md` points to the server page. It records the framework gaps found: `bus/events.py` is not the widget's wire, no run driver, `stream_agent_run` hard-codes `request_limit=15` and a closed payload set. No code, version or behaviour change.
- **Our own top loading bar replaces `nextjs-toploader` and `nprogress`; query-only navigation no longer scrolls or flashes the bar; a page can switch both off.** New `@djangocfg/ui-core/route-progress` (engine, view, link-click triggers, provider; progress model derived from nprogress, MIT, see its `NOTICE`). `RouterAdapter.push/replace(url, { scroll?, progress? })` (new `RouterNavigateOptions`), also on `useNavigate()`. `NextRouterAdapter` forwards `scroll` to Next (priority: call, page, `defaultScroll`, Next's default) and starts the bar only when the pathname changes, or `progress: true`; every committed navigation ends it, with a 15 s ceiling. The old `nextjs-toploader/app` router compared the full URL with the pathname, so every `?tab=2` change started the bar and never stopped it. `useQueryState` defaults to `scroll: false, progress: false`. `useNavigationBehavior({ scroll, progress })`: a page or section declares it once while mounted; it lives in the app's `RouteProgressProvider`, not in a global, and covers `<Link>` clicks and `useScrollToTop`. `BaseApp progressBar` is `false` (no bar), or `{ color, height, shouldShow(from, to) }`. **Removed:** the `nextjs-toploader` dependency of `@djangocfg/ui-core` and `@djangocfg/layouts`, and the `useRouter` re-export from `@djangocfg/layouts` (it was `nextjs-toploader/app`'s; use `useRouter` from `next/navigation` or `@djangocfg/ui-core/hooks`: the bar now starts on its own). Style hook `#nprogress` is gone; use `--route-progress-color`, `--route-progress-height`, `--route-progress-z`.
- **Assistant column opens and closes with a soft animation.** `@djangocfg/widget-assistant`: the docked column no longer pops in and out. `--assistant-w` is now a registered CSS length transitioned over 380ms on the iOS sheet curve `cubic-bezier(0.32, 0.72, 0, 1)`; the page eases to its new width, the column is revealed from the right edge at full width (no reflow inside) with a short fade, and fixed host elements that read `--assistant-w` follow the same curve. The column stays mounted until the close ends. Resizing by hand and the first paint after a page load are not animated; `prefers-reduced-motion` turns it off. Browsers without `@property` keep the old instant change.
- **`PrivateLayout` top bar no longer hides on scroll.** The bar (phone, and desktop while the sidebar is collapsed) stays in place at every width; the `useNavbarScroll` auto-hide, its `data-hidden` attribute and the slide transition are removed from `PrivateContent`. `PublicLayout`'s own `hideNavOnScroll` is unchanged (off by default). Layouts `@docs` and tests follow. Owner decision 2026-11-05.
- **OTP letter has a constant subject and the code leads the body.** The subject is `🔐 Your login code` for every letter (was `Your OTP code: {code}`, which made each one a new Gmail thread). The template starts with a hidden preheader, `{code} is your {site} login code. Expires in N minutes.`, so the inbox preview and notification banner show the code before the brand name and heading. A stored per-locale `EmailContent` subject is ignored for this letter (`use_stored_subject=False`). Owner decision 2026-11-05; `apps/system/accounts/@docs/notifications.md` updated.
- **Dependencies refreshed across the frontend workspace; no more npm deprecation warnings from our own packages.** `recharts` 2.15.4 (deprecated upstream) -> 3.10.1 in `@djangocfg/ui-core` (`ChartTooltipContent` / `ChartLegendContent` props retyped, the `ChartContainer` API is unchanged); `eslint` 9.39.5 (deprecated) -> 10.14 with `@djangocfg/eslint-config` on `@eslint/js` 10, `typescript-eslint` 8.72, `eslint-plugin-react-hooks` 7 (classic rules only) and an `@eslint/compat` shim around `eslint-plugin-react` (7.37.5 crashes on ESLint 10); `react`/`react-dom` 19.3.1, `next` 16.4.5, `vitest` 5, `lucide-react` 1.68 (brand icons removed upstream: footer social links use inline glyphs; widget peer `lucide-react` is now `1.68.0`), `react-day-picker` 10 (`Calendar` keeps `fromDate`/`toDate`/`initialFocus`), `maplibre-gl` 6, `mermaid` 12, `@stripe/*`, `tsup` 9, plus all minor/patch bumps. `@djangocfg/nextjs` now declares `engines.node >=22` (`chalk` 6, `conf` 16). Deferred: `react-resizable-panels` 4, `react-zoom-pan-pinch` 4, `@dicebear/core` 10 (blocked by `@dicebear/collection`), `typescript` 7 and `@types/node` 26. Remaining transitive deprecations (docs/storybook only): `mathjax-full`, `@xmldom/xmldom`, `tsconfck`.
- **Migration: log and cache locations (one release of fallback).** Before, django-cfg wrote `./logs/` (`django.log`, `djangocfg/*.log`), a `/tmp/djangocfg/debug.log` mirror and `./.cache/` into the working directory. Now: if no override is set and `./logs` or `./.cache` exists in the working directory, it is still used and ONE warning names the env var; the next release drops that fallback and the default becomes stdout / the per-user cache dir. Projects that mount a log folder (`../files/logs:/app/logs`) add `DJANGO_CFG_LOG_DIR=/app/logs` and `DJANGO_CFG_CACHE_DIR=/app/.cache` to their env, no compose change; a container that must keep the models catalogue across restarts points `DJANGO_CFG_CACHE_DIR` at a volume. Anything reading `logs/` on the host (`make logs-*`, agents) needs `DJANGO_CFG_LOG_DIR` first. `DJANGO_LOG_TO_TMP` is ignored (one warning; the mirror is gone). `CMDOP_LLM_CACHE_DIR` still works as the LLM cache folder (one warning); use `DJANGO_CFG_CACHE_DIR`, which names the root of all caches. `django_cfg.LoggingConfig` (never used by `DjangoConfig`) is a deprecated no-op shim, and `DjangoLoggingConfig` lost its unread `enabled`, `file_enabled`, `file_rotation_days` (still accepted and ignored, one warning); both go in the next release. `django_monitor` events are JSON lines on the `django_cfg.monitor` logger (stdout, plus `<log dir>/djangocfg/monitor.log` when a log dir is set). Per-module `djangocfg/<module>.log` files are gone: one `django.log` for the `django_cfg` logger.

### Fixed
- **django_generator: `fix_go_imports` no longer rewrites clean files.** It stripped every import line and rebuilt the block without indent, so each `make gen` dirtied every generated Go file (117 lines of whitespace in a project) even when no path needed the module prefix. Lines now stay as written and only a bare path gets the prefix, with its indent kept. Tests: `tests/django_generator/test_go_imports.py`.
- **`@djangocfg/widget-assistant` styles: the widget's `@source` lines work in an installed tree and in the monorepo.** `styles/widget.css` pointed at `../../../../node_modules/@djangocfg/widget-*`, which matched nothing in either layout (checked with Tailwind 4.3: no widget class was scanned), so every host needed its own `@source`. The paths are now relative to the file (`../../../widget-chat|kit|media/src` for an installed flat or hoisted tree, `../../../chat|kit|media/src` for the monorepo; a path that matches nothing is harmless). Verified against a flat install, a pnpm install and the monorepo layout. A strict pnpm install without hoisting still cannot reach `widget-kit` / `widget-media` from the package: keep the host `@source "../node_modules/@djangocfg/widget-*/src"` and make the three widgets direct dependencies (widget `@docs/connect.md`, `@docs/troubleshooting.md`).
- **`toon_format` floor is the stable `1.0.0`, so a project no longer has to name `toon-format` to lock django-cfg.** The floor was the pre-release `0.9.0b1`, and `uv` considers pre-releases only for a package the project's own `pyproject.toml` requires; without that line it silently resolved django-cfg 2.2.101 (which lacks symbols the settings import) and the first `uv sync` of a new project failed with `ImportError: FileCleanupConfig`. `toon_format` 1.2.0 `encode`/`decode` verified. Both pins ([ai] and [full]) are now `>=1.0.0,<2.0`. Projects can drop their `toon-format>=0.9.0b1` line after the next release.
- **`BaseApp` warns in dev when the app has no web manifest.** With `pwaMeta` on, a one-time `console.warn` after mount points to `app/manifest.ts` with `createManifest` (`@djangocfg/nextjs/pwa/manifest`) when `<head>` lacks `<link rel="manifest">`; production is untouched. Layouts `@docs/PWA_AND_MOBILE.md` got a Manifest section (template, icons, server viewport, prod checks).
- **Installed iOS PWA no longer stops short of the screen height.** With `viewport-fit=cover` and a translucent status bar, iOS standalone reports `100%` / `100svh` / `100dvh` as the screen minus the top inset, so the `PrivateLayout` shell (and the locked `html`/`body` rule, which used `height: 100%`) ended early with a dead band at the bottom. `--app-height` is now `100lvh` in standalone/fullscreen from the first paint, and new `syncAppHeight()` (ui-core, mounted by `UiProviders`) measures the real height (largest of `lvh`, `dvh`, `innerHeight`, capped at the screen) and publishes it on `<html>`; the private shell lock uses `var(--app-height)`, and the provider wrapper, sidebar wrapper/rail and `ForbiddenState` read it instead of `svh`. Docs: layouts `@docs/PWA_AND_MOBILE.md`.
- **Apps no longer need to set the installed-app meta tags.** `BaseApp` (prop `pwaMeta`, default on) adds `viewport-fit=cover`, `apple-mobile-web-app-capable`, `mobile-web-app-capable` and `apple-mobile-web-app-status-bar-style=black-translucent` to `<head>` through an inline script when the app's own `viewport`/`metadata` lack them (never overrides). `createViewport()` (`@djangocfg/nextjs`) now defaults to `viewportFit: 'cover'`. Per-app `viewportFit: "cover"` in `layout.tsx` can be removed after upgrading.
- **`PrivateLayout` product name is bolder and links home.** Brand name is semibold (desktop 16px, was 14px medium; phone 14px semibold), logo 32px desktop / 28px phone. The brand (sidebar header, phone drawer header) and the default top bar title link to the new `header.href` (`header.href` > `sidebar.homeHref` > the auth `routes.defaultCallback` AppLayout/BaseApp configures (the private landing page, default `/private`) > `/` outside the auth provider) through the router `Link`; the drawer closes on click. Custom `brand` nodes and `topBar.title` are not wrapped. Without `header.title` the brand shows the `project` name `BaseApp` already receives (new `useProjectName` / `ProjectNameProvider`, safe outside `BaseApp`); with neither, only the monogram shows (the old "Dashboard" default is gone).
- **One account menu for public and private layouts.** New shared `components/account/` (`AccountMenu`, `AccountAvatarTrigger`, `AccountFooterTrigger`, `AccountInline`, `useAccountModel`, `useAccountMenuItems`, `UserAvatar`). The sidebar footer, the private bar avatar, the public navbar `UserMenu` (desktop and mobile drawer) and `AccountMenuButton` all render it; same groups, i18n keys, sign-in button for guests (`authPath`), plan subtitle and initials fallback. `UserMenu`, `UserAvatar`, `useAccountMenuItems` and every prop stay exported; the duplicated private/public menu code is removed.
- **`PrivateLayout` sidebar toggle no longer hover-opens the sidebar.** Only the left screen edge zone peeks it open; the toggle shows its tooltip, click and Cmd/Ctrl+B are unchanged.
- **`PrivateLayout` phone drawer header has no toggle button.** Below md the header is the brand only (same 48px + safe-top row, brand on the nav icon column). The drawer closes by backdrop tap, swipe, Escape, or navigating; the ui-core drawer keeps its `sr-only` title and description. The desktop sidebar toggle and the bar toggle are unchanged.
- **`@docs` of the layouts package refreshed** (unified bar, shared account menu, brand and home resolution, tokens, drawer, touch targets, decisions, testing and device checklist) with a new `MIGRATION.md` for apps upgrading from 2.1.607.
- **`PrivateLayout` sidebar toggle has no tooltip.** The desktop tooltip was removed (and the native `title`); the button keeps its `aria-label`, focus behaviour and the Cmd/Ctrl+B shortcut. Hover-open stays only on the left screen edge zone. Applies to the sidebar header toggle and the top bar toggle.
- **`PrivateLayout` phone drawer is compact.** Header is the top bar's row (48px under `--safe-top`, toggle first at the bar's position, brand centred), nav rows are 40px (was 44) with a 44px hit area via `::after`, 20px icons, half the air between groups, 48px footer account. Desktop unchanged.
- **`PrivateLayout` on a phone has a plain auto-hiding top bar.** On a phone (below md) the layout draws a plain top bar: `safe-top + 3rem` tall (`--layout-bar-height`, `0px` from md up and without a sidebar), `bg-background` with a 1px bottom border, holding the sidebar toggle (the same ghost button as in the sidebar header) and `header.title`. It overlays the content column and slides away (`transform`, 200ms) on scroll-down and back on scroll-up or at the top, using the same `useNavbarScroll` policy as `PublicLayout` driven by the content scroller; it stays while the drawer is open, a field has focus, or the page is not scrollable. Content starts below the bar for every page, so pages do nothing; apps may use `--layout-bar-height` to offset their own sticky elements. `PrivateLayout` takes `topBar={{ title, actions }}` (types: `PrivateTopBarConfig`): `title` replaces `header.title` in the bar, `actions` is a ReactNode on the right (vertically centred, never shrinks the toggle; the title takes the rest and truncates). Recommended actions are compact ghost icon `Button`s (36px); several are fine, keep them few. The global 44px mobile min-size is lifted inside `[data-sidebar="topbar-actions"]` (the 44px hit area is kept by an invisible pseudo-element). The toggle stays left and is not configurable. The bar is now ONE component at every width, shown whenever the sidebar is not visible (always on a phone, on desktop while collapsed, never while docked); auto-hide stays phone-only, `--layout-bar-height` is `0px` only when no bar is shown, and the old desktop toggle-only strip is gone. A signed-in user gets an account avatar at the right end of the bar (same menu as the sidebar footer, opened downward and right-aligned); the phone drawer then has no footer account. `topBar.account={false}` removes the avatar and keeps the drawer footer account. Replaces the floating trigger and its tokens (`--layout-trigger-inset/-gutter/-row/-zone`, `LAYOUT_TRIGGER_*`); apps can delete every trigger-gutter padding. `useNavbarScroll` gained `target` and `respectReducedMotion` options.
- **Error screen showed two "Refresh Page" buttons, and stale tabs crashed after a deploy.** `BaseApp`'s fallback rendered a filled button wired to `reset()` and an outlined one wired to `location.reload()`, both labelled `layouts.errors.refreshPage`. There is now one shared `AppErrorFallback` with a single hard-reload button (also used by `ErrorBoundary`). New: a chunk-load failure (ChunkLoadError, "Loading chunk N failed", dynamic import failure, cancelled `/_next/static` fetch) triggers ONE automatic reload instead of the fallback, via `Boundary`, `UiProviders` window listeners and `<ErrorLayout error={error} />` for `global-error.tsx`; loop guard in `sessionStorage` (`djangocfg:chunk-reload-at`, 30 s). Helpers in `@djangocfg/ui-core/lib`. Hosts with their own stale-chunk copy can delete it; `global-error.tsx` should pass `error` to `ErrorLayout`. Docs: `frontend/recipes/error-screens`, `layouts/components/errors/README.md`.
- **`PrivateLayout` mobile drawer no longer clips in an installed iOS PWA.** The sidebar drawer was `h-[100dvh]`; in
  standalone mode `100dvh` can differ from the visible area (top inset missing, bottom row cut under the home
  indicator, grey strip). Its height is now pinned with `fixed inset-y-0` (`!h-auto`), so it matches the real viewport
  in a browser tab and in a PWA; the width stays 88vw (max 22rem) with the dimmed tap-to-close strip. Header and footer
  padding is safe-area aware on all sides; side padding on phones is tighter (container 6px + row 8px). Desktop
  sidebar unchanged. Docs: `PrivateLayout/README.md`.
- **Display mode (PWA) detection.** `useDisplayMode()` / `useIsPwa()` (`@djangocfg/ui-core/hooks`: `display-mode`
  media query, iOS `navigator.standalone`, Android TWA referrer; SSR value `browser`, one shared listener set).
  `UiProviders` (hence `BaseApp`) sets `<html data-display-mode>`. New CSS tokens `--safe-top/right/bottom/left` (read
  `--app-safe-*` first, then `env(safe-area-inset-*)`) and `--app-height` in ui-core `base.css`. Hosts need
  `viewportFit: "cover"`; see `PrivateLayout/README.md`.
- **Mobile sidebar drawer: pinned header/footer, one scroller, tighter gutters.** `DrawerContent` wrapped every child in
  a padded (`px-5`) scroll container, so the whole drawer scrolled as one block with 20px extra side gutter. New
  `DrawerContent bare` renders children directly; the sidebar drawer uses it and is `overflow-hidden`, so only the nav
  scrolls (header gets a hairline once scrolled; footer has a full-width top border and its own background). Phone
  gutters: 8px container, 10px rows (icon column and logo at 18px), group hairlines inset to the gutter, brand row at
  least 1.25rem / safe-top + 0.5rem from the top. Desktop sidebar unchanged.
- **Overlay primitives read the PWA tokens.** `Drawer`, `Sheet`, `Dialog`, `Toaster` and `Boundary` use `--app-height`
  and `--safe-*` instead of `100vh` / bare `env()`; side drawers and sheets are pinned with `inset-y-0 h-auto`;
  sheets, drawers and fullscreen dialogs pad by the safe areas, toasts are offset by them (all zero without
  `viewport-fit=cover`, so browsers and desktop are unchanged). Docs: "Build a PWA-safe overlay".
- **Native-app touch behaviour by default.** ui-core base styles: `touch-action: manipulation` (no double-tap zoom,
  pinch kept), `text-size-adjust: 100%`, no tap highlight, text fields floored at 16px on `pointer: coarse` (no iOS focus
  zoom; `.input-compact` opts out), and in an installed app no overscroll bounce and non-selectable chrome (`.selectable`
  / `.app-chrome` utilities). `createViewport()` no longer sets `maximumScale: 1` (pinch-zoom
  is now allowed, WCAG 1.4.4); `createViewport({ appLike: true })` restores `maximumScale: 1` + `userScalable: false`.
  New opt-in `useBlockGestureZoom()` (ui-core hooks). Behaviour note for existing projects: inputs below 16px grow to
  16px on phones. Docs: `frontend/recipes/pwa-and-mobile-layout`, `pwa-behaviour-checklist`.
- **`PrivateLayout` no longer makes the document scrollable (installed PWA rubber-band).** The shell was
  `SidebarProvider`'s `min-h-svh`, so content grew the page past the viewport (top bar + content > viewport) and holding
  the top bar and dragging moved the whole document. The shell is now `h-[var(--app-height,100dvh)] overflow-hidden`
  (top bar `shrink-0`, content `flex-1 min-h-0` scrolling on its own), `<html data-private-shell>` is set while it is
  mounted and base.css locks html/body in installed display modes for those pages only. Behaviour note for existing
  projects: scrolling now happens in the content region (sticky/`window.scrollTo` relate to it; the layout resets it on
  `pathname` change); remove `min-h-screen` / `h-screen` wrappers around the layout.
- **Storybook: Display mode and Safe area toolbar items** (browser vs installed app, iPhone island insets) plus phone
  viewports; PrivateLayout PWA stories. Display mode `Auto (real)` is the default and emulation is ignored on a real touch
  device (no fake island over the real browser chrome). The `... Drawer Open` stories now open the drawer. Docs:
  `apps/storybook/README.md`.
- **`PrivateLayout` on a phone: top bar and drawer metrics.** (1) Pages with `contentPadding="none"` (full-height panes)
  had no room reserved for the sidebar trigger, which floated over their first row and left their top controls under
  the status bar; the trigger now sits in an in-flow 48px top bar (safe-area aware) whenever the sidebar is not docked,
  padded page or not. (2) Sidebar rows used `text-base` (desktop) and `text-lg` (drawer) because the geometry
  classes overrode the row default; rows are now `text-sm` with 16px (desktop) / 18px (drawer) icons, group labels
  `text-xs`, side padding 8px (was 10-12px), larger vertical padding, drawer header/footer at least 1rem from the
  safe-area edges, no-icon rows aligned to the label column. Docked and collapsed desktop keep their behaviour.
  Docs: `PrivateLayout/README.md` (Sidebar states). Hosts need `viewportFit: "cover"` for the safe-area insets.
- **Sign-in buttons no longer vanish after one failed request.** `useOAuthProviders` (`@djangocfg/api/auth`) asked
  `GET /cfg/accounts/oauth/providers/` once, with no retry; one dropped mobile connection or a gateway 502 left the list
  empty for the whole visit, so `AuthLayout` rendered only the email form (no provider buttons, no "or" divider) while
  the same site showed them on desktop. The request is now retried twice (after 1s and 2s); `isReady` stays false
  meanwhile, so the form keeps the room of the buttons, and the hook gives up as empty only after the retries fail.
  No config or prop change.
- **OAuth / MCP-consent origin gate follows the subdomain rule.** `Site.accepts()` matched the request origin exactly
  against `site.origins`, so a site declaring only `https://my.example.com` answered `{"error":"origin_not_allowed"}`
  to sign-in started from `https://example.com`, although hosts, CORS and CSRF already accepted every subdomain
  (2.3.372). `accepts()` now reuses `registrable_domain`: an origin is accepted when it is declared, or (with
  `accept_subdomains`, default True) its host shares the registrable domain of one of the site's own web origins and the
  scheme and port are equal. Decisions: (1) both directions, because the existing rule keys on the registrable domain
  (`.example.com` plus `*.example.com`), so declaring `my.example.com` accepts `example.com` as hosts/CORS/CSRF already
  did; (2) `api.*`, `mcp.*` and the site's API host are not web origins, as in site derivation; (3) only the site's own
  origins count, so sites of a multi-site Django do not accept each other; (4) public suffixes are never opened;
  (5) `accept_subdomains=False` restores exact matching. Covers `resolve_redirect_uri` and every `site.accepts` caller.
  **Security note:** this is django-cfg's gate only; Google and GitHub still require each redirect URI registered
  exactly. `manage.py oauth_check` now prints, per provider, the origins accepted by the subdomain rule and the URI
  pattern to register before users sign in from them. A project that added its apex to `security_domains` only for
  sign-in can remove that entry.

### Changed
- **JWT: long sessions are the default.** `JWTConfig()` now gives 1-year access and refresh tokens (was 30 minutes
  access). `JWTConfig.long_lived()` and `JWTConfig.short_lived(access_minutes=30)` name the two postures. To keep short
  access tokens set `access_token_lifetime_minutes=30`.
- **MCP connect widget is grouped by app** (`@djangocfg/widget-mcp`, next release). The first screen is one tile per app
  (Claude, ChatGPT, Codex, Gemini, Notion, Perplexity, Cursor, VS Code, LM Studio, Goose, Other app); opening an app lists each
  way to connect it (Claude: web/desktop connector and Claude Code). Replaces the separate "Code editor or terminal" tile.
  Docs: `connect-assistants`. `initialView` values changed (see the widget CHANGELOG).

### Added
- **CORS: custom request headers need no setup.** A preflight from an origin that is already trusted (the response
  carries `Access-Control-Allow-Origin`) now gets the headers it asks for in `Access-Control-Allow-Headers`, next to
  the static list, plus `Vary: Access-Control-Request-Headers`. Before, a frontend sending `X-Holder`,
  `X-Content-SHA256` or `Idempotency-Key` was blocked with an opaque "CORS error" and the server saw only
  `OPTIONS 200`. New `CorsRequestHeadersMiddleware` sits between `PublicAPICORSMiddleware` and `CorsMiddleware`;
  untrusted origins are never touched, `*` is never sent, names are sanitized (token syntax, 64 names, 100 chars).
  New `cors_extra_headers: List[str]` extends the default list; `cors_reflect_request_headers=False` is strict mode
  (static list only). Each reflected `(origin, header)` logs once at INFO, strict mode logs a WARNING once.
  `idempotency-key` joins the default list.
  **Behavioural note:** projects that set `cors_allow_headers` get the reflection too. It is strictly more
  permissive only for origins that were already trusted; set `cors_reflect_request_headers=False` to keep the old
  fixed behaviour. Projects that replaced `cors_allow_headers` just to add a header can drop that workaround.
  No migration needed.
- **`manage.py logout_all [--email X] [--dry-run]`** ends sessions everywhere: blacklists live refresh tokens, sets
  the new `CustomUser.tokens_valid_after` (migration `0028`) and clears Django sessions. `JWTAuthenticationWithLastLogin`
  rejects access tokens issued at or before that cutoff (`token_revoked`), which the refresh-token blacklist alone
  could not do. API keys are untouched.

### Security
- **MCP OAuth: the consent page shows where the grant goes, and codes are single use.** The signed consent
  request (now uncompressed) carries `dest`, the validated redirect host (`claude.ai`, `127.0.0.1:3118`,
  `cursor://anysphere.cursor-mcp`), next to the client name; `<McpConsent>` shows both from that signed value
  ("Sends the result to ..."). Authorization codes are spent once through the Django cache (`cache.add`, no
  table); an unwritable cache refuses the exchange. Refresh tokens stay reusable; Renew key revokes them.

### Fixed
- **`POST /cfg/monitor/ingest/` answered 500 to a browser-like `Accept` header.** `MonitorIngestViewSet` had no
  `serializer_class`, and DRF's browsable-API renderer (picked for `Accept: text/html`) asks the view for one:
  `AssertionError: 'MonitorIngestViewSet' should either include a serializer_class`. The view now declares
  `serializer_class = IngestBatchSerializer` and answers JSON whatever `Accept` says. URL and payload are unchanged;
  a malformed body is a 400. Every other `GenericViewSet` in the package already declares its serializer.
- **Storage cleanup: a rollback no longer loses files, and shared files are kept.** `FileCleanupMixin.delete()`
  and `FileCleanupQuerySet.delete()` delete files in `transaction.on_commit` (they used to delete first, so a
  rolled-back delete lost the files while the row survived). The `post_delete` signal now honours
  `check_shared_files`, as its docs always said.
- **MCP: `McpKey` / `McpGrant` reverse names no longer clash with a project's own MCP models.** The user
  relations were `mcp_keys` / `mcp_grants` (Django check E304/E305 in projects that keep models of the same
  name); they are now `django_cfg_mcp_keys` / `django_cfg_mcp_grants` (in `0002` itself).
  The index names (`mcp_key_user_revoked_idx`, `mcp_grant_user_revoked_idx`, check E030) are prefixed
  `dcfg_` for the same reason: PostgreSQL index names are schema-wide, so a migration that creates
  `mcp_key_user_revoked_idx` fails when the project already has one.

### Added
- **MCP OAuth: `enable_public_profile(oauth=True)` needs no consent URL.** The approval page defaults to the Settings
  dialog of `DjangoConfig.site_url` (`<site_url>/#settings/mcp`); `oauth_consent_url` stays as an override and still
  enables OAuth on its own. `ProfileBuilder.enable_oauth()` takes `consent_url=None` too.
- **Storage delete sync (opt-in): row deleted, files in R2/S3 deleted, CDN purged.** `FileCleanupConfig(outbox=True)`
  writes `StorageDeletion` rows inside the transaction (new table, migration `0001` of `django_cleanup`); a worker
  (RQ schedule, `manage.py storage_outbox --drain`) deletes the files with retries and backoff, behind an
  `allowed_prefixes` allowlist, with `dry_run` and a `queue_only` mode for files another service owns.
  `register_owned_files(Model, keys=...)` declares prefixes or keys a model owns; `StorageConfig(cdn=CDNPurgeConfig(...))`
  purges the URLs from Cloudflare afterwards; `manage.py storage_orphans` reports files no owner claims (report only).
  Nothing changes until a project opts in. See `modules/django_cleanup/@docs/outbox.md`.
- **MCP tool hints.** `MCPTool` gains `read_only`, `destructive`, `idempotent`, `open_world`
  and `title`; `tools/list` now carries `title` and all four `annotations`. Claude and ChatGPT
  run a read-only tool without a per-call confirmation, so every built-in reader
  (`query_model`, `get_object`, `list_apps`, `aggregate_model`, ...) is marked, and a tool that
  declares nothing stays a prompting writer. `@mcp_tool` and `mcp.tool` accept `read_only=True`.

### Removed
- **MCP: the `McpKey` / `McpGrant` tables, the keys / connections / usage manage API (`django_mcp/manage`),
  the `AccessStore` protocol, `access_store=` / `stateful_oauth=`** (shipped in 2.3.352 to 2.3.354; one user,
  a project). The MCP credential is now the user's existing `UserAPIKey`. Migration `0003` drops
  `django_cfg_mcp_mcpkey` and `django_cfg_mcp_mcpgrant`; keys issued from them stop working, users copy
  their `UserAPIKey` instead. No new tables.

### Changed
- **MCP: the default key validator is the user's `UserAPIKey`.** `enable_public_profile()` with neither
  `key_validator` nor `public_keys` (and `ProfileBuilder.use_user_api_keys()`) accepts the key UUID, as
  `Authorization: Bearer` or `X-MCP-Access-Key`, through `auth.validate_user_api_key` (one indexed lookup,
  active users only). "Renew" is the existing `POST cfg/accounts/api-key/regenerate/`. An explicit
  `key_validator` is unchanged; the `operator` profile never accepts user keys.
- **MCP OAuth: tokens carry the key generation (`kg`).** Access and refresh tokens hold
  `UserAPIKey.reissued_at` in integer microseconds (0 when never regenerated or no key row); a token whose
  generation differs from the user's current one is refused (refresh answers `invalid_grant`), so
  regenerating the key ends every OAuth connection too. Tokens without `kg` count as generation 0, so
  tokens issued before this release keep working until the user regenerates. One extra query per check.
- **One browser-storage key scheme: `cfg.<area>.<name>`** (lower case, dots,
  `snake_case`). The generated client gains `helpers/keys.ts`: a registry of every
  key (`CFG_KEYS`, `CFG_FAMILIES`), guarded `read/write/remove` (SSR, private
  mode, quota), `clearAll()` for sign-out, `onChange()` for other tabs, and
  `createStorage('<owner>')` for apps (`storage.key('area', 'name')`).
  `helpers/auth.ts` uses it; the DPoP IndexedDB is now `cfg.auth.dpop`.
  Exported light from `@djangocfg/api/storage`. Rules: `@djangocfg/api/@docs/STORAGE_KEYS.md`.
  - **Breaking, no migration:** old keys (`cfg.access_token`, `auth_email`,
    `user_profile_cache`, `fm_session_id`, `djc.chat.*`, …) are not read. Signed-in
    users sign in once; the DPoP key is regenerated.
  - The Django-served admin bridge (`auth_token`, `refresh_token`), `NEXT_LOCALE`
    and `sidebar_state` keep their names.

### Added
- **MCP: OAuth 2.1 sign-in on a profile** (`django_mcp/oauth.py`). Claude (web,
  Desktop), ChatGPT, Claude Code, Codex, Cursor and VS Code connect by URL and
  sign in, with no pasted key. `mcp.enable_public_profile(..., oauth_consent_url=
  "https://my.example.com/mcp/connect", oauth_issuer="https://mcp.example.com")`
  or `ProfileBuilder.enable_oauth()`.
  - Stateless: client ids (RFC 7591), consent requests, codes and tokens are
    signed with `SECRET_KEY`; nothing is stored, no migration. PKCE S256 only.
  - Discovery at the host root: `/.well-known/oauth-protected-resource[/<path>/]`
    and `/.well-known/oauth-authorization-server`; endpoints under the profile
    (`<path>oauth/register|authorize|approve|token/`). A 401 on that profile
    answers `WWW-Authenticate: Bearer resource_metadata=...`.
  - The project's frontend identifies the user: `authorize` redirects to
    `consent_url?request=<signed>&client=<name>`, the page signs in with
    django-cfg auth and POSTs `{request, allow}` to `oauth/approve/` with the
    user's JWT, then navigates to the returned `redirect_to`.
  - Redirects only to the clients' own callbacks (claude.ai, chatgpt.com,
    platform.openai.com, `cursor://anysphere.cursor-mcp`, vscode.dev) or
    loopback. Checked against Claude Code 2.1 and Codex 0.146 on a local
    server; a test per client's callback shape.
  - The metadata does not advertise `authorization_response_iss_parameter_supported`
    (`iss` is still sent): Codex requires `iss` when it is advertised, then drops
    it from its loopback callback and fails the sign-in.
  - Guide: `@docs/connect-assistants.md` and the docs site page "Connect
    assistants" (backend line, consent-page contract, install-button links).
    A ready-made consent page and install widget for the frontend packages are
    not part of this release.
  - Every MCP endpoint now also reads the credential from `Authorization:
    Bearer`, so a per-user key works in bearer-only clients too.

### Changed (BREAKING)
- **MCP: authorisation is mandatory, there is no anonymous mode.** No MCP route
  answers without a credential: JSON-RPC, `GET <path>info/` and the agent chat
  all return `401` (`WWW-Authenticate: MCPAccessKey`) without a valid
  `X-MCP-Access-Key`. The only unauthenticated MCP routes are OAuth discovery
  and sign-in on a profile that enables OAuth (see Added).
  - Removed `access="anonymous"` (`MCPProfile`, `MCPConfigBuilder.profile`),
    `public_info` (config, profile, `set_public_info`) and
    `enable_public_profile(operator_public_info=...)`. Each raises `ValueError`
    with migration advice.
  - An enabled config with no key (no `access_key`, no `extra_keys`) now raises
    at build instead of serving open. `/info/` always needs the key.
  - `enable_public_profile()` needs a key path and the profile is key-protected:
    `key_validator="pkg.mod.func"` (`callable(key) -> user | True | None`, for
    per-user API keys in the project's DB) and/or `public_keys={"label": key}`.
    It serves only `public = True` tools; operator keys do not open it.
  - New `MCPProfile.key_validator` / `ProfileBuilder.set_key_validator`, and one
    credential check (`django_mcp/auth.py`) shared by JSON-RPC, `/info/` and
    agent chat. Static keys, `extra_keys` and `service_username` work as before.
  - Migration: keep `set_access_key()` for the operator, and give the public
    surface keys, e.g. `mcp.enable_public_profile(key_validator="api.mcp.validate_key")`.

### Added
- **`admin_access`: where the Django admin lives and who may reach it.**
  `AdminAccessConfig` on `DjangoConfig.admin_access`. Scanners probe `/admin/`
  on every host; the location and availability are now core-config settings,
  not a line hard-wired in each project's `urls.py`.
  - `enabled` (default `True`): `False` mounts nothing, so the route answers
    404, nothing links to it, and management commands are unaffected.
  - `path` (default `"admin/"`): the URL prefix. No leading slash, ends with a
    slash, URL-safe characters only, no `..`; anything else fails at startup.
  - `allowed_networks` (default `[]`): a CIDR allowlist (IPv4/IPv6). When set,
    any request under the admin prefix from outside it gets **404, never
    403**. The address is `REMOTE_ADDR`, which `RealIPMiddleware` rewrites from
    `CF-Connecting-IP` / `X-Forwarded-For`; that is only trustworthy when the
    app is reachable through the proxy alone. Defence in depth: the primary
    control belongs at the proxy (Traefik, Cloudflare).
  - Env, the same nested `__` style as `DATABASE__URL`: `ADMIN_ACCESS__ENABLED`,
    `ADMIN_ACCESS__PATH`, `ADMIN_ACCESS__ALLOWED_NETWORKS` (comma-separated or a
    JSON list). It works for a project that never mentions `admin_access`; a
    value passed in code wins over env.
  - One-line wiring: `*admin_urlpatterns()` (`from django_cfg import
    admin_urlpatterns`) replaces `path("admin/", admin.site.urls)` and returns
    `[]` when disabled. The old line keeps working untouched.
  - The framework's own staff surface under `/cfg/admin/` (dashboard tabs, the
    Next.js admin) follows the same `enabled` / allowlist rules.
  - New system checks, both warnings: `django_cfg.W011` (production with the
    admin at the default `/admin/`; suggests `secrets.token_urlsafe`) and
    `django_cfg.W012` (`admin_access` asks for a path or `enabled=False` but the
    admin is still mounted elsewhere, e.g. a hard-coded `path("admin/", ...)`,
    so setting only the env var would change nothing). **W011 becomes an error
    in a later release**; existing projects start unchanged today.
  - Anything that assumed `/admin/` now reads the configured prefix:
    `PublicEndpointsMiddleware`, admin login notifications, `NoIndexMiddleware`
    (no-store), dashboard quick actions, the `get_admin_url` tag, extension
    navigation links, the URL list and endpoint-status tools, the Unfold search
    and badge callbacks. With the admin disabled the dashboard quick actions
    omit it and `get_admin_url` returns `""`.
  - **Behaviour change:** `/cfg/admin/dashboard/` (staff-only, opened inside the
    admin) now answers 404 to anyone who is not staff, where it used to redirect
    to `admin:login`. The redirect failed with the admin disabled, and with a
    moved admin it told an anonymous scanner where the admin lives.
- **IndexNow — push changed sitemap URLs to Bing, Yandex, Seznam, Naver.**
  `IndexNowConfig` on `DjangoConfig.indexnow`. It reads the registered
  sitemap sources with the feed's template and fields, so IndexNow never
  announces a URL the sitemap would not list. How a run decides what to send
  is under **Changed** below.
  - RQ schedule, registered from the config (`schedule_interval`, `0` to turn
    it off). `manage.py indexnow_submit` runs it by hand.
  - `extra_urls`: a dotted path to `callable(since) -> list[str]` for pages
    the sitemap cannot see, such as deleted ones, 410s or redirects.
  - The key file is served at `/cfg/sitemap/indexnow/<key>.txt`; any other
    name returns 404. `indexNowKeyRewrite()` in `@djangocfg/nextjs/config`
    rewrites `/<key>.txt` to it, so the key lives in one place.
  - `indexnow.submit(urls)` never raises: it is meant for request paths, and
    an engine being down must not fail a save. `submit_changed()` raises
    `IndexNowError` on a refusal, so a failing job shows as failed.
  - Several sites on one backend: `sites=[IndexNowSite(host=…,
    source_suffix="-caribbean"), …]`. Each host takes its own sources and is
    submitted in its own request; one key serves every host.
  - Replaces two hand-rolled copies, one in a project and one in a project, that
    had already diverged on error handling and on where the key lived.
- **Geo: selective country population.** `GeoConfig` gains a `countries`
  allow-list of ISO2 codes; `geo_populate` also accepts `--countries BB,BS,KY`
  (the flag overrides the config). States and cities cascade automatically to
  the selected countries.
  - Previously the only option was the full dr5hn dataset — ~250 countries,
    ~5,000 states, ~150,000 cities. A project serving a handful of markets had
    to import all of it, which bloats the database and lets reverse-geocoding
    resolve assets to places outside its coverage.
  - Measured on a five-market Caribbean project: **5 countries / 62 states /
    514 cities** instead of the full set.
  - Unknown ISO2 codes raise rather than silently importing nothing, and
    `GeoConfig` rejects country *names* (`"Barbados"`) at validation time — a
    typo that quietly dropped a market would otherwise surface much later as
    unresolved cities.
  - Default behaviour is unchanged: an empty list imports everything.

- **Payments engine — `django_cfg.apps.payments`** (production-lifted from a
  live SaaS): config-gated app driven by `PaymentsConfig` on `DjangoConfig`.
  - Provider abstraction (Stripe-first); the SDK is an optional extra:
    `pip install django-cfg[payments]` (also included in `[full]`).
  - One-time checkout with idempotency keys, zero-amount rejection, and
    TOCTOU race recovery.
  - Webhook ingestion: signature verification (secret rotation via
    comma-separated `STRIPE__WEBHOOK_SECRET`), `PaymentEvent` log with
    `event_id` idempotency, replay command.
  - Refunds, stuck-payment reconciliation (missed-webhook safety net), and a
    `payments_doctor` health report.
  - Host seams instead of hard couplings: swappable **owner model**
    (`CFG_PAYMENTS_OWNER_MODEL`, AUTH_USER_MODEL mechanism), **fulfillment
    hook** (dotted path + `payment_succeeded`/`payment_failed` signals),
    **owner resolver** for API views, **dunning mailer** hook.
  - Public in-memory `FakeProvider` at `django_cfg.apps.payments.testing` —
    a testable payments stack with no Stripe account.
  - Management commands: `payments_doctor`, `payments_listen`,
    `payments_reconcile`, `payments_refund`, `payments_replay_webhook`.
  - Subscriptions (Stripe Billing lifecycle) land in a later phase; the
    webhook path already accepts and safely skips those events.
- `payments` optional-dependency extra (`stripe>=15.3,<16`).

### Changed
- **Media stays on local disk outside production.** `StorageConfig.backend`
  now takes effect only when `env_mode` is production. Before this, a dev run
  or a test suite uploaded into the real bucket, and cleanup signals deleted
  objects there. In development and test every write and delete goes to
  `MEDIA_ROOT=<base_dir>/media`, with no opt-out. When the declared backend
  has a `custom_domain`, the default storage is
  `django_cfg.core.backends.storage.LocalStorageWithRemoteURLs`: `url()` of a
  file that is not on local disk returns the remote public URL
  (`custom_domain` + `environment`/`location`), so a database restored from a
  production dump still shows its media. Only `url()` falls back; `open()`,
  `exists()`, `size()` and `delete()` stay local. Without a `custom_domain` it
  is plain `FileSystemStorage`. `MEDIA_URL` is no longer derived from
  `custom_domain` outside production. Production settings are unchanged.
- **IndexNow remembers what it sent.** It used to submit whatever had a
  `lastmod` in a 25-hour window, which lost changes whenever a run failed and
  could not see removals. Each run now diffs every host's sitemap sources
  against `IndexNowUrl`, the last accepted state, and sends new, changed and
  removed URLs.
  - Only an accepted batch is recorded, so a failed run is retried.
  - The first run for a host records and sends nothing.
  - A source error, an empty read, or a shrink of more than `shrink_share`
    sends nothing.
  - At most `max_urls_per_run` per host per run; runs hold a cache lock.
  - Every POST is logged in `IndexNowSubmission`. Hosts and submissions show
    read-only in admin.
  - **Needs `manage.py migrate`** (`django_sitemap.0001`). The first run after
    upgrading seeds and sends nothing.
  - `IndexNowSite(key=…)` gives a host its own key. The key route answers
    every configured key.
  - `extra_urls(since)` now gets the host's last fully successful run.
  - `indexnow_submit` gains `--host` and `--reseed`.
  - **Removed:** `window_hours`, `--hours` and `changed_urls()`.
    `schedule_interval` now defaults to 3600 s. The func path is unchanged,
    but the job ID includes the interval. A project upgrading from 2.3.326
    keeps the old daily job in Redis beside the new hourly one; cancel
    `schedule_submit_changed_*` with `interval=86400` once.
  - `indexnow` is now a package (`urls`, `transport`, `state`, `sweep`); the
    public names import from it as before.

### Fixed

- **API datetimes were shifted by the visitor's UTC offset while labelled
  `Z`.** `REST_FRAMEWORK["DATETIME_FORMAT"]` is `%Y-%m-%dT%H:%M:%SZ` (literal
  `Z`), but DRF converts an aware datetime to the *active* timezone before
  formatting, and `TimezoneMiddleware` activates the visitor's zone from
  `X-Timezone` (the generated TS SDK sends it). A visitor at +08:00 got local
  wall-clock time marked as UTC: `expires_at` 8 hours late, timers firing 8
  hours late. Plain curl without the header was correct, a browser was not.
  - Fix: `DateTimeField.to_representation` now renders under
    `timezone.override(UTC)`. The wire format is unchanged (literal `Z`).
  - Chosen over a serializer/base-class override because patching DRF's own
    `DateTimeField` covers plain `serializers.DateTimeField()`, ModelSerializer
    fields and subclasses with no project changes. It is applied when
    `django_cfg.middleware.timezone` is imported (that is, whenever the
    middleware is installed); `AppConfig.ready` is not used because
    `django_cfg/apps/` shadows `apps.py`, so `ready()` never runs.
  - Not changed: `TimezoneMiddleware` still activates the zone for templates,
    admin and ORM-side code. Input parsing is untouched, so a naive datetime
    in a request body is still read as visitor-local. A field with an explicit
    `default_timezone=` keeps it.
  - Visible effect: clients that worked around the shift will now show
    correct times; clients that did not were showing wrong ones.
- **A schedule removed from the config no longer keeps firing.** rq-scheduler
  keeps a job until something cancels it. Before this fix a dropped
  `RQScheduleConfig` stayed in Redis, and once its function was deleted it
  raised an ImportError on every run. Registration now records the schedule
  IDs it registered in a per-project Redis set. On the next start it cancels
  any ID in that set that is no longer configured. Jobs enqueued from code,
  and jobs registered by another project on the same Redis DB, are never in
  the set, so they are never touched. Schedules registered before this
  release are not in the set yet; cancel those by hand once.
- **DRF throttles keyed on raw X-Forwarded-For.** Generated `REST_FRAMEWORK`
  now defaults `NUM_PROXIES` to `0` while `RealIPMiddleware` is in
  `MIDDLEWARE`, so `get_ident` returns the resolved `REMOTE_ADDR`. With `None`,
  DRF returned the whole XFF string (`client,edge`) and one client spread over
  a bucket per Cloudflare edge. An explicit `NUM_PROXIES` is kept. Per-project
  `get_ident` overrides that return `REMOTE_ADDR` are no longer needed.

## [2.2.x] — 2025-10 → 2026-07 (consolidated)

> Changelog maintenance resumed at 2.2.95. The gap since 1.2.25 spans the
> whole 2.x line; its user-facing highlights are consolidated here rather
> than reconstructed per release.

### Added
- **Typed API client generation**: TypeScript, Python, and Go clients emitted
  from the live DRF OpenAPI schema (`python manage.py gen`), with grouped
  clients via `OpenAPIGroupConfig`.
- **Config-gated built-in apps**: `currency` (exchange rates + RQ schedule)
  and `geo` (countries/states/cities with select2/nearby/geocode API).
- **Accounts**: `UserAPIKey` manager seam with non-rotating reveal endpoint,
  TOTP app, webmail provider mapping for magic-link UX.
- **Modules**: MCP server for AI assistants, gRPC services (optional HTTP/3
  frontend via `[grpc-h3]`), Centrifugo integration, OG-image rendering,
  sitemap, frontend monitor ingest, admin dashboard tabs, LLM utilities
  (structured output with validate-and-repair, OpenRouter registry).
- **Encryption**: AES-256-GCM response encryption helpers.

### Changed
- Packaging modernized: 15 `requirements-*.txt` files consolidated into
  `pyproject.toml` extras; pytest/pyright/bandit configs consolidated into
  `pyproject.toml`; Python 3.12+ / Django 5.2+ floors.
- Old payment-provider prototype (NowPayments/Cryptomus era) retired to
  archived development logs; superseded by the new payments engine above.

### Removed
- Streamlit support (dead code, package-wide).

### Security
- Dependency floors track 2026 CVE fixes (Django 5.2.14, simplejwt 5.5.1,
  requests 2.33, lxml 6.1, aiohttp 3.13.4, cryptography 46.0.7, and others —
  see comments in `pyproject.toml`).
- Leaked-secret redaction pass; vulnerability reports moved out of the
  package tree.

## [1.2.25] - 2025-09-24

### Added
- **Payment System Enhancements**: Unified payment provider configurations
  - New `PaymentsConfig` model with provider-specific settings
  - Enhanced validation utilities for API keys and subscription access
  - Improved webhook handling and reliability
  - Support for multiple payment providers (NowPayments, Cryptomus, etc.)
- **Template System**: Enhanced project template management
  - Improved template extraction and project name replacement
  - Better integration with CLI `create-project` command
  - More reliable template archiving system

### Changed
- **Project Structure**: Reorganized template location
  - Moved Django sample project to `examples/django_sample`
  - Improved template packaging for better distribution
- **Dependencies**: Updated dependency management
  - Better version constraint handling
  - Improved package compatibility

### Fixed
- **Payment Validation**: Enhanced security for payment processing
  - Improved API key validation
  - Better webhook verification
  - Fixed subscription access control issues
- **CLI Tools**: Improved reliability of project creation
  - Fixed template extraction issues
  - Better error handling for project setup
  - Improved project name replacement logic

### Security
- **Payment Processing**: Enhanced security measures
  - Stronger API key validation
  - Improved webhook verification
  - Better access control for subscription features

## [Previous Versions]

### [1.2.24] and earlier
- Core Django-CFG functionality
- Basic payment provider support
- Configuration management system
- CLI tools for project creation
- Health monitoring modules
- Database and Redis integration

---

**Note**: This changelog focuses on user-facing features and API changes in the Django-CFG package.
