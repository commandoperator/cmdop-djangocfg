"""AI agent policy: robots.txt group, headers, TDMRep, optional refusal. See README.md."""

from .policy import get_policy, render_robots_txt, tdmrep_document
from .tokens import AI_AGENT_ROBOTS_TOKENS, CONTENT_SIGNAL, CONTENT_USAGE, IDENTIFIED_AGENT_UA_TOKENS

AI_AGENT_POLICY_MIDDLEWARE = "django_cfg.core.ai_agents.middleware.AIAgentPolicyMiddleware"

__all__ = [
    "AI_AGENT_POLICY_MIDDLEWARE",
    "AI_AGENT_ROBOTS_TOKENS",
    "CONTENT_SIGNAL",
    "CONTENT_USAGE",
    "IDENTIFIED_AGENT_UA_TOKENS",
    "get_policy",
    "render_robots_txt",
    "tdmrep_document",
]
