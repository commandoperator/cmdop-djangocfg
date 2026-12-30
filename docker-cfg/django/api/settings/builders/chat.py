"""The site assistant: django-cfg's ready chat, off unless ``DEMO__ASSISTANT=true``.

Off (the default) the sample has no chat at all: ``chat`` is ``None``, no app, no routes, no model calls. On, it is
the whole public path the framework ships: anonymous visitors chat under small caps, are asked to sign in when the
cap is reached, keep their conversation after signing in (claim), and the model can offer a contact form for a
person from the team (``request_human``; the contact is sealed and lands in the admin). The model key is the
project's ``API_KEYS__OPENROUTER``; keep the caps low, every answer is a paid call.
"""

from __future__ import annotations

from typing import Optional

from django_cfg import ChatConfig, ChatHandoffConfig

from api.environment import env

INSTRUCTIONS = (
    "You are the assistant of the Django CFG demo site. Answer briefly and plainly about Django CFG: a typed "
    "configuration layer for Django with ready apps (accounts, chat, MCP for AI agents, realtime, payments). "
    "MCP means Model Context Protocol: the site's own MCP server lets AI agents such as Claude Code or Codex use the "
    "site's tools after the person connects them. Do not expand any other abbreviation you are not sure of. "
    "When the visitor wants to talk to a person, asks for a quote, a demo, support or anything you cannot settle, "
    "offer the contact form with the request_human tool and summarise what they need in one or two sentences. "
    "Never ask for an email or a phone in the chat itself: the form collects them."
)


def build_chat_config() -> Optional[ChatConfig]:
    if not env.demo.assistant:
        return None
    return ChatConfig(
        instructions=INSTRUCTIONS,
        models=["openai/gpt-5.6-luna"],
        max_tokens=600,
        messages_per_day=30,
        # Site-wide backstop a public chat must have (visitors can work around per-visitor caps).
        daily_token_budget=200_000,
        send_rate=6,
        audience="public",
        public_kinds=["assistant"],
        visitor_messages=3,
        visitor_ip_messages=20,
        handoff=ChatHandoffConfig(
            consent_text=(
                "I agree that the Django CFG team receives my contact details and this conversation's summary "
                "to answer my request."
            ),
            fields=["name", "email", "phone", "note"],
        ),
    )
