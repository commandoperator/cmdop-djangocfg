"""The names AI crawlers, fetchers and agents go by, and the signal lines.

Review this list at every release: vendors add tokens. The frontend copy
(``@djangocfg/nextjs`` ``sitemap/aiAgents.ts``, ``AI_AGENT_ROBOTS_TOKENS``) must
stay equal; ``tests/core/ai_agents`` compares them.

Sources (research of 2026-12-03; re-check the vendor pages at each review):
- OpenAI: https://platform.openai.com/docs/bots (GPTBot, ChatGPT-User, OAI-SearchBot;
  ChatGPT-User may ignore robots.txt for user-initiated fetches).
- Anthropic: the help-centre article on Anthropic's web crawlers (ClaudeBot, Claude-User,
  Claude-SearchBot; Claude-User honours robots.txt).
- Perplexity: https://docs.perplexity.ai/guides/bots (PerplexityBot, Perplexity-User;
  Perplexity-User generally ignores robots.txt).
- Google: https://developers.google.com/search/docs/crawling-indexing/google-common-crawlers
  (Google-Extended: a robots.txt control token, not a crawler) and the user-triggered
  fetchers page (Google-Agent).
- Common Crawl: https://commoncrawl.org/ccbot (CCBot).
"""

from __future__ import annotations

# robots.txt user-agent tokens that get `Disallow: /` in deny mode.
AI_AGENT_ROBOTS_TOKENS: tuple[str, ...] = (
    "GPTBot",
    "ChatGPT-User",
    "OAI-SearchBot",
    "ClaudeBot",
    "Claude-User",
    "Claude-SearchBot",
    "PerplexityBot",
    "Perplexity-User",
    "Google-Extended",
    "Google-Agent",
    "CCBot",
)

# Commercial sites reserve training. Unlisted clients inherit the site-wide path rules.
TRAINING_ROBOTS_TOKENS: tuple[str, ...] = (
    "GPTBot",
    "ClaudeBot",
    "Google-Extended",
    "Applebot-Extended",
    "CCBot",
    "Bytespider",
    "meta-externalagent",
    "cohere-ai",
    "Diffbot",
)

COMMERCIAL_CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=no"
COMMERCIAL_CONTENT_USAGE = "train-ai=n"

# User-Agent product tokens of browser-driving agents that identify themselves.
# Only these are refused (refuse_identified=True); a crawler token is a robots.txt
# matter, not a refusal.
#   Claude-Agent: Anthropic's agent; its IP ranges are published at
#     https://claude.com/.well-known/sail (verification: TODO hook in identify.py).
#   Google-Agent: Google's user-triggered agent fetcher.
IDENTIFIED_AGENT_UA_TOKENS: tuple[str, ...] = ("Claude-Agent", "Google-Agent")

# OpenAI Web Bot Auth (RFC 9421 HTTP Message Signatures + the Signature-Agent header):
# see OpenAI's ChatGPT agent allowlisting article and https://platform.openai.com/docs/bots
OPENAI_SIGNATURE_AGENT_HOSTS: tuple[str, ...] = ("chatgpt.com",)

# Cloudflare Content Signals Policy, robots.txt `*` group
# (https://contentsignals.org/, https://blog.cloudflare.com/content-signals-policy/):
# search stays allowed, AI input (RAG, grounding, agents) and AI training are not.
CONTENT_SIGNAL = "search=yes, ai-input=no, ai-train=no"

# IETF AIPREF: vocabulary draft-ietf-aipref-vocab-08 (train-ai, ai-use, search; y/n),
# attachment draft-ietf-aipref-attach-05 (robots.txt rule and HTTP header `Content-Usage`).
CONTENT_USAGE = "train-ai=n, ai-use=n"

# X-Robots-Tag / <meta name="robots"> directives (a de-facto convention, not a
# standard: some AI crawlers read it, search engines ignore unknown directives).
ROBOTS_AI_DIRECTIVES: tuple[str, ...] = ("noai", "noimageai")
