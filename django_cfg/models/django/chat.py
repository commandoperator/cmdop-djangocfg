"""
Chat configuration model: the ready assistant chat for a project that has none.

One line turns it on (`chat = ChatConfig()`); everything else has a default. Existing hosts that keep their own
chat tables never set it. See `modules/django_llm/agent/chat/@docs/chat-app.md`.
"""

import re
from typing import TYPE_CHECKING, Annotated, Dict, List, Literal, Optional, Union
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator, model_validator
from typing_extensions import TypedDict

from .chat_spend import ChatSpendConfig, ChatSpendRate, ChatVisitorSpendConfig
from .knowledge import KnowledgeBindingConfig

if TYPE_CHECKING:
    from django_cfg.models.django.django_rq import RQScheduleConfig


# A host name (a compose service may carry an underscore), an IPv4 address or an IPv6 one in brackets; then a port and a plain path.
_BASE_URL = re.compile(r"(?i:https?)://(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9._-]+)(:[0-9]{1,5})?(/[A-Za-z0-9._~-]+)*/?")


def _validate_base_url(value: str) -> str:
    """The address without its trailing slash, scheme and host in small letters. The error never quotes it: it may hold a password."""
    refused = "base_url must be http(s)://host[:port]/path, without credentials, query or fragment"
    if not _BASE_URL.fullmatch(value):
        raise ValueError(refused)
    try:
        parts = urlsplit(value)
        port = parts.port
    except ValueError:
        raise ValueError(refused) from None
    if port == 0 or {".", ".."} & set(parts.path.split("/")):
        raise ValueError(refused)
    return f"{parts.scheme}://{parts.netloc.lower()}{parts.path.rstrip('/')}"


class ChatProviderConfig(BaseModel):
    """Explicit credential for chat inference; never inherits another provider or a global key.

    Keep this value on the server. Model IDs remain ``vendor/model`` slugs;
    an explicit OpenAI connection accepts only ``openai/`` and removes that
    prefix when calling the direct API. OpenRouter accepts every vendor.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, hide_input_in_errors=True)

    name: Literal["openrouter", "openai"] = Field(description="Provider this credential belongs to")
    api_key: SecretStr = Field(repr=False, description="Server-side API key for this provider only")
    proxy_url: Optional[str] = Field(
        default=None,
        description=(
            "Proxy for this connection's provider endpoint, e.g. ``http://egress:8888`` (HTTP CONNECT). None "
            "inherits ``DjangoConfig.egress``. Ambient HTTP(S)_PROXY is never read for an explicit connection. "
            "Scheme http or https, a host and a port; no credentials, path, query or fragment."
        ),
    )
    base_url: Optional[str] = Field(
        default=None,
        description=(
            "A forwarder of your own that speaks OpenRouter's API and holds its key, e.g. ``http://llm-door:8080/api/v1``; "
            "``api_key`` is then only the word that the forwarder knows this process by. Asked directly: no proxy, no "
            "``DjangoConfig.egress``, no redirects. Only for ``name=\"openrouter\"`` and not together with ``proxy_url``. "
            "Prices are not looked up then: the chat needs ``task``, ``fallback_prices`` or ``default_price``."
        ),
    )

    @field_validator("base_url")
    @classmethod
    def plain_base_url(cls, value: Optional[str]) -> Optional[str]:
        return None if value is None else _validate_base_url(value)

    @model_validator(mode="after")
    def one_way_out(self):
        if self.base_url is not None and self.name != "openrouter":
            raise ValueError('base_url is only for name="openrouter".')
        if self.base_url is not None and self.proxy_url is not None:
            raise ValueError("Choose base_url (a forwarder, asked directly) or proxy_url, not both.")
        return self

    @field_validator("proxy_url")
    @classmethod
    def plain_proxy(cls, value: Optional[str]) -> Optional[str]:
        from django_cfg.models.infrastructure.egress import validate_proxy_url

        return None if value is None else validate_proxy_url(value)

    def effective_proxy(self) -> Optional[str]:
        """This connection's proxy: its own ``proxy_url``, else ``DjangoConfig.egress`` for the provider host. None with ``base_url``."""
        if self.base_url:
            return None
        if self.proxy_url:
            return self.proxy_url
        from django_cfg.core import egress

        return egress.proxy_for("https://openrouter.ai/" if self.name == "openrouter" else "https://api.openai.com/")

    @field_validator("api_key")
    @classmethod
    def nonempty_key(cls, value: SecretStr) -> SecretStr:
        raw = value.get_secret_value()
        if not raw or raw != raw.strip():
            raise ValueError("Chat provider requires a nonempty credential without surrounding whitespace.")
        return value

    def model_name(self, slug: str) -> str:
        """Validate the provider namespace before constructing an SDK client."""
        vendor, separator, model = slug.partition("/")
        if not separator or not vendor or not model or any(c.isspace() for c in slug):
            raise ValueError("Explicit chat providers require a nonempty vendor/model slug.")
        if self.name == "openai":
            if vendor != "openai":
                raise ValueError("An explicit OpenAI chat provider only supports openai/model slugs.")
            return model
        return slug


class _Price(TypedDict):
    """USD per million tokens."""

    __pydantic_config__ = ConfigDict(extra="forbid")

    input: Annotated[float, Field(ge=0, allow_inf_nan=False)]
    output: Annotated[float, Field(ge=0, allow_inf_nan=False)]


class AttachmentsConfig(BaseModel):
    """Files on a message of the ready chat's default kind (`ChatConfig(attachments=AttachmentsConfig())`). Off while `ChatConfig.attachments` is None.

    Bytes go to the Django storage you already configured (`StorageConfig`, alias `default` unless you say otherwise) under `chat/<kind>/<uuid>`;
    they are served only to their owner or by a short-lived signed link. A kind of your own sets `ChatKind.attachments=AttachmentPolicy(...)` instead.
    """

    model_config = ConfigDict(extra="forbid")

    kinds: List[Literal["image", "text", "document", "audio"]] = Field(default_factory=lambda: ["image", "text", "document"], min_length=1, description="What a user may attach")
    max_files: int = Field(default=4, ge=1, le=20, description="Files per message")
    max_mb: int = Field(default=10, ge=1, le=50, description="Largest file in MB (50 is the ceiling until presigned uploads)")
    max_total_mb: int = Field(default=25, ge=1, le=100, description="Files of one message together, in MB")
    daily_mb: Optional[int] = Field(default=None, ge=1, description="Upload MB per user per UTC day; None = no cap")
    keep_days: Optional[int] = Field(default=30, ge=0, description="Days a sent file's bytes are kept; then they are deleted and the chat keeps the name and what was read from it. 0 = delete as soon as the answer is stored; None = keep")
    staged_ttl_hours: int = Field(default=24, ge=1, description="An upload nobody sent is deleted after this many hours")
    url_ttl_s: int = Field(default=3600, ge=60, description="Life of a file link; a thread read mints fresh ones")
    storage: str = Field(default="default", description="Django STORAGES alias")
    delivery: Literal["signed", "presigned", "public"] = Field(default="signed", description="signed: API route with a token (default); presigned: the store's expiring URL; public: the store's permanent URL (never for private chat)")
    on_unreadable: Literal["describe", "refuse", "note"] = Field(default="describe", description="A file the model chain cannot read: read it through a cheap vision model (default), refuse the message, or pass a note")
    vision: Optional[bool] = Field(default=None, description="True: the chain reads images and PDFs itself; False: always describe through `ocr_models`; None: ask the model catalogue")
    ocr_models: List[str] = Field(default_factory=list, description="Cheap vision chain for the describe path; empty = the library default")
    audio_models: List[str] = Field(default_factory=list, description="Audio-capable chain that transcribes audio; empty = the library default")
    replay_of: int = Field(default=2, ge=1, description="The latest N file-carrying user turns (this one included) send their files; earlier ones keep a stub")

    def policy(self):
        """The `AttachmentPolicy` this block stands for."""
        from django_cfg.modules.django_llm.agent.chat.attachments import AttachmentPolicy

        mb = 1024 * 1024
        return AttachmentPolicy(
            kinds=frozenset(self.kinds), max_files=self.max_files, max_bytes=self.max_mb * mb, max_total_bytes=max(self.max_total_mb, self.max_mb) * mb,
            daily_bytes=self.daily_mb * mb if self.daily_mb else None, staged_ttl_hours=self.staged_ttl_hours, keep_days=self.keep_days, url_ttl_s=self.url_ttl_s,
            storage=self.storage, delivery=self.delivery, on_unreadable=self.on_unreadable, vision=self.vision,
            ocr_models=tuple(self.ocr_models) or None, audio_models=tuple(self.audio_models) or None, replay_of=self.replay_of,
        )


class ChatDictationConfig(BaseModel):
    """Numbers of your own for `ChatConfig(dictation=...)`; `dictation=True` takes these defaults. Days are UTC days."""

    model_config = ConfigDict(extra="forbid")

    models: List[str] = Field(default_factory=list, description="Speech models in order (OpenRouter slugs); empty = the library's task `dictate`")
    max_seconds: int = Field(default=60, ge=5, le=60, description="Longest recording")
    person_minute: int = Field(default=5, ge=1, description="Dictations per person or visitor per minute")
    visitor_day: int = Field(default=6, ge=1, description="Dictations per visitor per day")
    user_day: int = Field(default=40, ge=1, description="Dictations per signed-in person per day")
    address_minute: int = Field(default=15, ge=1, description="Dictations per client address per minute")
    address_day: int = Field(default=60, ge=1, description="Dictations per client address per day, everybody behind it together")

    def policy(self):
        """The `Dictation` this block stands for."""
        from django_cfg.modules.django_llm.agent.chat.dictation import Dictation

        return Dictation(**{**self.model_dump(), "models": tuple(self.models)})


class ChatHandoffConfig(BaseModel):
    """`request_human` in the ready chat: the model may offer a contact form for a person from the team (lead capture).

    The form goes to `POST /cfg/chat/threads/<id>/handoff/`, never into the chat; the row keeps the contact sealed. After it is
    stored, `on_handoff(handoff, contact)` runs and, with `email=True` or
    `telegram=True`, the summary and contact go to the team.
    """

    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    offer: bool = Field(default=True, description="False: no form and no card any more, and nothing is taken from the open ones. The stored requests keep their screen, their deletion and their way to the CRM, which all end when `handoff` itself is taken out")
    consent_text: Union[str, Dict[str, str]] = Field(description='Words the visitor agrees to on the card (10 to 1000 characters): who receives the contact and why. One text, or one per language: {"en": "...", "ru": "...", "pt-BR": "..."}; the first is for every other language')
    consent_version: str = Field(default="1", min_length=1, max_length=40, description="Change it whenever the text changes: a form sent against another version is refused")
    fields: List[Literal["name", "email", "phone", "note"]] = Field(default_factory=lambda: ["name", "email", "phone", "note"], description="Fields the card asks for; it must include email or phone")
    per_actor_day: int = Field(default=3, ge=1, description="Requests per visitor or user per UTC day")
    per_ip_day: int = Field(default=10, ge=1, description="Requests per client IP per UTC day")
    retention_days: Optional[int] = Field(default=180, ge=1, description="Delete requests older than this (nightly); None = keep. Independent of thread pruning")
    on_handoff: Optional[str] = Field(default=None, description="Dotted path of `fn(handoff, contact)` run after commit: the project's CRM, email or Notion route")
    email: bool = Field(default=False, description="Also email each request (summary and contact); Reply goes to the visitor when they left an email")
    email_to: Optional[List[EmailStr]] = Field(default=None, min_length=1, description="Who gets that email; None = admin_emails")
    telegram: bool = Field(default=False, description="Also post each request (summary and contact) to Telegram through DjangoTelegram")
    telegram_chat_id: Optional[Union[int, str]] = Field(default=None, description="Chat for the note; None = the Telegram module's default chat")
    to_receiver: Optional[str] = Field(default=None, description='Also hand each request to a CRM, with the queue and the repeats of `django_leads`: "" is `DjangoConfig.lead_receiver`, a name is one of `lead_receivers`. None = no. Not beside an `on_handoff` that sends it too: that makes two leads')
    source: str = Field(default="assistant", min_length=1, max_length=64, description="With `to_receiver`: the key of a lead source that the CRM knows")
    from_account: bool = Field(default=False, description="Signed-in people get the finished request on a card and send it with one press, with the contact of their account; visitors keep the form. Needs @djangocfg/widget-chat 0.1.90 or later: an older widget shows no card")
    encryption_key: Optional[SecretStr] = Field(default=None, repr=False, description="Key the contact is sealed with; None = derived from SECRET_KEY (rotate through SECRET_KEY_FALLBACKS)")

    @field_validator("consent_text")
    @classmethod
    def said_in_full(cls, value):
        texts = value if isinstance(value, dict) else {"": value}
        if not texts or any(not 10 <= len(text.strip()) <= 1000 for text in texts.values()):
            raise ValueError("handoff.consent_text needs 10 to 1000 characters in every language.")
        return value

    @model_validator(mode="after")
    def reachable(self):
        if "email" not in self.fields and "phone" not in self.fields:
            raise ValueError("handoff.fields must include email or phone: a request nobody can answer is not a lead.")
        return self


class ChatConfig(BaseModel):
    """
    Ready assistant chat (`django_cfg.apps.tools.chat`): `Thread`/`Message` tables, one default kind, the API kit at
    `/cfg/chat/`, admin, scheduled `reap`/`prune` (and `vectorise` when `vectors` is on), a generated-client group named `chat`.

    Example:
        ```python
        from django_cfg import DjangoConfig, ChatConfig

        class MyConfig(DjangoConfig):
            chat = ChatConfig(instructions="You help customers of Acme.", task="help_chat")
        ```
    """

    model_config = ConfigDict(extra="forbid", hide_input_in_errors=True)

    enabled: bool = Field(default=True, description="Install the chat app, mount its API and register its schedules")
    paused: bool = Field(default=False, description="Kill switch: sending is refused with 503 while true (reads still work). Drive it from the environment.")

    # None preserves the host's existing DRF defaults. An explicit allowlist
    # is resolved when the ready chat routes are mounted, after Django setup.
    authentication_classes: Optional[List[str]] = Field(
        default=None, min_length=1,
        description="Exact DRF authentication class import paths for the ready chat; None inherits the host defaults.",
    )

    # The default kind
    scope_threads_by_site: bool = Field(default=False, description="One account on several sites of this project: a chat belongs to the site it was begun on and is listed and opened there only. Chats from before name no site and stay visible on all")
    default_kind: str = Field(default="assistant", description="Kind name; a new chat that omits `kind` gets it")
    instructions: str = Field(default="You are a helpful, concise assistant.", description="System instructions of the default kind")
    about_user: Union[bool, List[Literal["first_name", "language", "member_since", "has_email", "has_phone"]]] = Field(default=True, description="Tell the model who it talks to. True = first name, language, month of joining and whether there is a phone; a list = only those; False = nothing. The facts go to the model's provider; the email and the phone themselves never do")
    right_now: Union[bool, List[Literal["date", "country", "last_visit", "time"]]] = Field(default=True, description="Tell the model what day it is, in the person's time zone: a model takes the year of its training for the current one. True = the date, the country the connection comes from and when the person last wrote in this chat; a list = the date and only those (\"time\" adds the clock and gives up the provider's prompt cache); False = nothing")
    learn_user: Optional[bool] = Field(default=None, description="None = on, and off with about_user=False. What a signed-in person says about themselves in the chat (name, language, phone, company, job) is saved to their profile at once. The email is never touched, a phone only where there is none")
    answer_language: Union[bool, str] = Field(default=True, description='In which language a chat with tools speaks to the person. True = the language of their own words, named by code in the last line of the instructions; "en" = always that language; False = nothing is added')
    steps: bool = Field(default=True, description='The line that shows what the agent does and where it goes ("Reading Delivery…"), live and after a reload. Recorded with the answer; sent only to a widget that asks for it. Only names that a tool declares are in it: a document of the knowledge folder, the host of a web page. False = nothing is recorded')
    web: Optional[bool] = Field(default=None, description="May the agent open web pages that the person names, and follow their links? True = yes, for signed-in people, in chats without a file and with nothing private: a knowledge folder counts as private unless visitors may read it too (audience='public'). None = the default of django-cfg, off for now. False = never. Whatever is said in such a chat, the first name included, can be drawn out by a hostile page. Not with `spend`")
    task: Optional[str] = Field(default=None, description='A task of the LLM catalogue instead of `models`, e.g. "reply_chat": models, prices, data rules and model settings come with it (`manage.py llm_tasks` lists them). Not together with `models`, `fallback_prices` or `default_price`. With `spend` its first model alone answers, and the chat pauses when that model or a higher price is not what `spend.rate` approves')
    models: List[str] = Field(default_factory=lambda: ["openai/gpt-5.6-luna"], min_length=1, description="Model chain, primary first (OpenRouter slugs). Read only without `task`. With `spend` and nothing named: the model of `spend.rate`")
    provider: Optional[ChatProviderConfig] = Field(
        default=None, repr=False,
        description="Explicit server-side chat credential; None preserves global LLM key resolution. Never falls back to global keys.",
    )
    title_models: List[str] = Field(default_factory=list, description="Cheap chain that writes the thread title after the first answer; empty = trimmed first message")
    fallback_prices: Dict[str, _Price] = Field(default_factory=dict, description='What a run costs when nobody else says it: {"vendor/model": {"input": 0.15, "output": 0.6}}, USD per million tokens')
    default_price: Optional[_Price] = Field(default=None, description="The same for a model that is not in `fallback_prices`; take the dearest you use. With `provider.base_url` and no `task` one of the two is required")
    history_window: int = Field(default=20, ge=1, description="Messages the model sees")
    history_chars: Optional[int] = Field(default=60_000, ge=1000, description="At most this many characters of them, tool calls included; over it the oldest are left out. None = no limit")
    max_tokens: int = Field(default=2000, ge=1, description="Answer length bound")

    # Policy
    admit: Optional[str] = Field(default=None, min_length=1, description="Dotted path of `(actor, thread, now) -> None`: who may write here (a plan, a role). Raise `Forbidden` or return False to refuse with 403; asked on every send, before any cap. None = everyone the audience lets in")
    messages_per_day: Optional[int] = Field(default=200, ge=1, description="User messages per user per UTC day; None = no cap (429 over it)")
    max_text_chars: int = Field(default=4000, ge=1, description="Longest user message (400 over it)")
    daily_token_budget: Optional[int] = Field(default=None, ge=1, description="Legacy site-wide token counter per UTC day; not a monetary reservation. None = no token cap")
    user_daily_token_budget: Optional[int] = Field(default=None, ge=1, description="Tokens one signed-in person may use per UTC day, questions and answers together (429 over it, until midnight UTC). None = no cap per person")
    spend: Optional[ChatSpendConfig] = Field(default=None, description="Durable finite USD allocation and reviewed full-turn bounds; requires PostgreSQL and an explicitly provisioned allocation. None retains legacy behavior")

    # Attachments (off by default; see agent/chat/@docs/chat-attachments.md)
    attachments: Optional[AttachmentsConfig] = Field(default=None, description="Let users attach files to a message (images, text, PDF, audio). None = no files, the routes answer 404")

    # Dictation (off by default)
    dictation: Union[bool, ChatDictationConfig] = Field(default=False, description="POST /cfg/chat/dictation/: a recording in, its text and language out, for people whose language is not known yet. Uses `provider` (OpenRouter only), else the project's OpenRouter key; the sound is not stored. True, or `ChatDictationConfig` for numbers of your own")

    # Knowledge folder (off by default)
    knowledge: Union[bool, str, KnowledgeBindingConfig, None] = Field(default=None, description="True = file KB, string = subfolder, KnowledgeBindingConfig = optional database KB with server grants")
    knowledge_dir: Optional[str] = Field(default=None, description="Folder of markdown (absolute, or relative to BASE_DIR). Implies knowledge=True")
    knowledge_language: Optional[str] = Field(default=None, description="Language the files are written in")

    # Vectors (off by default; see agent/chat/@docs/vectorisation.md)
    vectors: bool = Field(default=False, description="Embed chats in chunks of 10-20 messages (never per message) and serve GET /cfg/chat/search/. Costs embedding calls")
    vector_model: str = Field(default="openai/text-embedding-3-small", description="Embedding model (OpenRouter slug); multilingual, 1536 dims")
    vector_chunk_messages: int = Field(default=20, ge=10, le=40, description="Most messages in one chunk (the token budget may cut earlier)")
    vector_token_budget: int = Field(default=1500, ge=200, description="Estimated tokens in one chunk")
    vector_interval: Optional[int] = Field(default=300, ge=30, description="Seconds between runs of the indexing job; None = not scheduled (run `chat_vectorise`)")

    # Operations (RQ scheduler; need django_rq enabled)
    audience: Literal["signed_in", "public"] = Field(default="signed_in", description="`public`: anonymous visitors may chat too (a visitor token, `public_kinds` only, capped, then asked to sign in)")
    public_kinds: List[str] = Field(default_factory=list, description="Kinds a visitor may start; required (non-empty) for `audience='public'`. A new public kind is never added by itself")
    visitor_messages: int = Field(default=10, ge=1, description="Messages one visitor may send per UTC day before `sign_in_required` (401)")
    visitor_ip_messages: int = Field(default=40, ge=1, description="Visitor messages per client IP per UTC day over all tokens (a new token does not buy a new quota)")
    visitor_spend: Optional[ChatVisitorSpendConfig] = Field(
        default=None,
        description="With `spend` on a public mount: the visitors' own provisioned allocation (and optional workload), same "
                    "rate and bounds as `spend`. Required for audience='public' with spend; spent, visitors get sign_in_required",
    )
    visitor_daily_token_budget: Optional[int] = Field(
        default=None, ge=1,
        description="Tokens all visitors together may use per UTC day (a share of `daily_token_budget`); spent, a visitor "
                    "gets `sign_in_required` while signed-in users go on. None = visitors share the site budget",
    )
    visitor_send_rate: Optional[int] = Field(default=6, ge=1, description="Visitor messages per rolling minute; None = only `send_rate`")
    visitor_token_days: int = Field(default=7, ge=1, le=90, description="How long a visitor token works")
    visitor_prune_days: Optional[int] = Field(default=14, ge=1, description="Delete visitor threads idle this many days (nightly); None = `prune_days` applies")
    handoff: Optional[ChatHandoffConfig] = Field(default=None, description="Let the model offer a contact form for a person from the team (lead capture); None = off")
    request_desk: Optional[str] = Field(default=None, min_length=1, description="Dotted path of a `RequestDesk`, or of a function without arguments that returns one: the project's own storage for requests a signed-in person sends from a card. Works without `handoff`; not together with `handoff.from_account`")
    send_rate: Optional[int] = Field(default=None, ge=1, description="Messages per actor per rolling minute (users and visitors); None = no burst cap")
    reap_interval: Optional[int] = Field(default=60, ge=10, description="Seconds between closing answers stuck in `running`; None = not scheduled")
    prune_days: Optional[int] = Field(default=180, ge=1, description="Delete threads idle this many days (nightly 03:17); None = keep forever")

    @model_validator(mode="after")
    def one_request_desk(self):
        if self.request_desk is not None and self.handoff is not None and self.handoff.from_account:
            raise ValueError("Choose request_desk (your storage) or handoff.from_account (the ready one), not both: a card has one receiver.")
        return self

    @model_validator(mode="after")
    def public_audience(self):
        if self.audience == "public":
            if not self.public_kinds:
                raise ValueError("audience='public' needs public_kinds: the kinds a visitor may start, named one by one.")
            if self.spend is not None and self.visitor_spend is None:
                raise ValueError("audience='public' with spend needs visitor_spend: visitors book to their own allocation, never the users'.")
            if self.daily_token_budget is None:
                raise ValueError("audience='public' needs daily_token_budget: a site-wide backstop when per-visitor caps are worked around.")
            if isinstance(self.knowledge, KnowledgeBindingConfig):
                raise ValueError("audience='public' with a database knowledge binding is not supported yet: its grants are per user. Use a knowledge folder.")
            if self.vectors:
                raise ValueError("audience='public' with vectors is not supported yet: visitor threads would be embedded at the site's cost.")
        if self.visitor_spend is not None:
            if self.audience != "public" or self.spend is None:
                raise ValueError("visitor_spend needs audience='public' and spend.")
            if self.visitor_spend.allocation_id == self.spend.allocation_id:
                raise ValueError("visitor_spend.allocation_id must differ from spend.allocation_id: visitors never use the users' allocation.")
        if self.visitor_daily_token_budget is not None:
            if self.audience != "public":
                raise ValueError("visitor_daily_token_budget needs audience='public': there are no visitors otherwise.")
            if self.visitor_daily_token_budget > self.daily_token_budget:
                raise ValueError("visitor_daily_token_budget must not exceed daily_token_budget: it is the visitors' share of it.")
        return self

    @model_validator(mode="after")
    def web_is_not_in_an_approved_budget(self):
        if self.web and self.spend is not None:
            raise ValueError("web=True is not possible with spend: the text of web pages is not in the approved bounds of an answer.")
        return self

    @model_validator(mode="after")
    def task_brings_everything(self):
        if self.task is None:
            return self
        from django_cfg.modules.django_llm.catalog.tasks import chat_task

        private = bool(chat_task(self.task).provider)
        twice = [name for name in ("models", "fallback_prices", "default_price") if name in self.model_fields_set and getattr(self, name)]
        if twice:
            raise ValueError(f"task brings models and prices along: remove {', '.join(twice)}.")
        if self.provider is not None and self.provider.name != "openrouter":
            raise ValueError('task needs OpenRouter: provider "openai" does not serve its models and does not read its data rules.')
        if private and self.vectors:
            raise ValueError(f"task {self.task!r} works on private text: vectors=True would send it to an embedding model without its data rules.")
        return self

    @model_validator(mode="after")
    def explicit_provider_paths(self):
        if isinstance(self.knowledge, KnowledgeBindingConfig):
            if self.knowledge_dir is not None:
                raise ValueError("Choose a file knowledge folder or a database knowledge binding, not both.")
            # Paid ready chat admits only the concrete native group
            # binding. Custom host callbacks need separate qualification.
            if self.spend is not None and self.knowledge.access_resolver is not None:
                raise ValueError("Custom database knowledge resolvers are not yet qualified for monetary chat admission.")
        if self.spend is not None:
            if self.provider is None:
                raise ValueError("Monetary admission requires an explicit provider.")
            if self.task is None and "models" not in self.model_fields_set:
                self.models = [self.spend.rate.model]  # a default of ours must not move a budget that was approved for one model
            if self.provider.name != self.spend.rate.provider or (self.task is None and self.models != [self.spend.rate.model]):
                raise ValueError("Monetary admission requires the exact single reviewed provider/model.")
        if self.provider is None:
            return self
        for model in (*(() if self.task else self.models), *self.title_models):
            self.provider.model_name(model)
        if self.provider.base_url and self.task is None and not self.fallback_prices and self.default_price is None:
            raise ValueError(
                "provider.base_url needs task, fallback_prices or default_price: this process looks no price up. "
                'Set default_price={"input": ..., "output": ...}, USD per million tokens.'
            )
        # These auxiliary paid paths still use the legacy global connection.
        # Refuse the combination rather than silently charging another key.
        if self.attachments is not None or self.vectors:
            raise ValueError(
                "Explicit chat providers require attachments=None and vectors=False; "
                "these auxiliary paid paths do not yet support isolated credentials."
            )
        if self.dictation and self.provider.name != "openrouter":
            raise ValueError('An explicit provider "openai" requires dictation=False: the speech models are OpenRouter\'s.')
        if self.spend is not None and (self.title_models or self.dictation):
            raise ValueError("spend requires title_models=[] and dictation=False: monetary admission does not cover them.")
        return self

    def get_rq_schedules(self) -> List["RQScheduleConfig"]:
        """The reaper (interval) and the pruner (nightly)."""
        if not self.enabled:
            return []

        from django_cfg.models.django.django_rq import RQScheduleConfig

        out: List["RQScheduleConfig"] = []
        if self.reap_interval:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.reap",
                    interval=self.reap_interval,
                    queue="default",
                    description=f"Close stuck chat answers (every {self.reap_interval}s)",
                )
            )
        if self.audience == "public" and self.visitor_prune_days:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.prune_visitors",
                    cron="27 3 * * *",
                    queue="default",
                    kwargs={"days": self.visitor_prune_days},
                    description=f"Delete visitor chat threads idle for {self.visitor_prune_days} days",
                )
            )
        if self.handoff is not None and self.handoff.to_receiver is not None:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.hand_over_requests",
                    interval=300,
                    queue="default",
                    description="Hand the chat's requests to the CRM that did not get there at once",
                )
            )
        if self.handoff is not None and self.handoff.retention_days:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.prune_handoffs",
                    cron="37 3 * * *",
                    queue="default",
                    kwargs={"days": self.handoff.retention_days},
                    description=f"Delete requests for a person older than {self.handoff.retention_days} days",
                )
            )
        if self.prune_days:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.prune",
                    cron="17 3 * * *",
                    queue="default",
                    kwargs={"days": self.prune_days},
                    description=f"Delete chat threads idle for {self.prune_days} days",
                )
            )
        if self.spend is not None:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.watch_spend",
                    cron="47 6 * * *",
                    queue="default",
                    description="Say in time that the chat's money ends or is nearly spent",
                )
            )
        if self.vectors and self.vector_interval:
            out.append(
                RQScheduleConfig(
                    func="django_cfg.apps.tools.chat.tasks.vectorise",
                    interval=self.vector_interval,
                    queue="default",
                    description=f"Embed new chat messages in chunks (every {self.vector_interval}s)",
                )
            )
        return out

    def openapi_group(self):
        """The generated-client group (`chat`) over the app's URLs."""
        from django_cfg.modules.django_generator.openapi.pipeline.config import OpenAPIGroupConfig

        return OpenAPIGroupConfig(
            name="chat",
            apps=["django_cfg.apps.tools.chat"],
            title="Chat API",
            description="Assistant chat: sessions, messages, streamed answers",
            version="1.0.0",
        )


__all__ = ["AttachmentsConfig", "ChatConfig", "ChatDictationConfig", "ChatProviderConfig", "ChatSpendConfig", "ChatSpendRate"]
