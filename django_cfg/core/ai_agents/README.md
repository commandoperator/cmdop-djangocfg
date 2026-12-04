# AI agent policy

For public product sites, `mode="protect-commercial"` reserves training and allows AI search and personal assistants to access public pages under normal access rules. See the [configuration reference](../../../../../docker-cfg/frontend/apps/docs/content/configuration/ai-agents.mdx).

To reserve all automated AI use:

```python
from django_cfg import AIAgentPolicy

class MyConfig(DjangoConfig):
    ai_agents: AIAgentPolicy = AIAgentPolicy(mode="deny", policy_url="/ai-policy")
```

Env: `AI_AGENTS__MODE=deny`, `AI_AGENTS__POLICY_URL=/ai-policy`, and so on.

This is an **instruction layer**, not a block. No standard binds a browser-driving agent; what agents reliably
notice is visible text and a refusal response. Hidden instructions are prompt injection and are never used.

| `mode="deny"` emits | Where | Who reads it |
|---|---|---|
| `User-agent: <AI tokens>` / `Disallow: /` group | `/robots.txt` (this backend; the frontend uses `createRobots({ aiAgents })`) | AI crawlers; some user-triggered fetchers |
| `Content-Signal: search=yes, ai-input=no, ai-train=no` and `Content-Usage: train-ai=n, ai-use=n` in the `*` group | `/robots.txt` | Cloudflare Content Signals, IETF AIPREF (draft) readers |
| `X-Robots-Tag: noai, noimageai` merged into the existing value (`noindex` stays) | every response | some AI crawlers |
| `Content-Usage: train-ai=n, ai-use=n`, `tdm-reservation: 1`, `Link: <policy>; rel="terms-of-service"` | every response (existing values kept) | AIPREF, TDMRep readers |
| `[{"location": "/", "tdm-reservation": 1}]` | `/.well-known/tdmrep.json` | TDMRep readers |
| `{"mode", "policy_url", "notice", "refuse_identified"}` | `/cfg/ai-agents/` | the frontend (footer notice, meta) |
| 403 with the notice sentence (HTML or JSON) | any path, `refuse_identified=True` only | agents that identify themselves |

`mode="allow"` (default) emits nothing: no middleware, `/robots.txt` and `/.well-known/tdmrep.json` stay 404.
The `*` group never gets `Disallow: /`.

## Refusal (`refuse_identified=True`)

Refused: a User-Agent carrying the product token `Claude-Agent` or `Google-Agent` (a token, not a substring).
OpenAI's agent signs requests (Web Bot Auth, RFC 9421, `Signature-Agent: "https://chatgpt.com"`); signature
verification is **not implemented** (`verify_web_bot_auth` is a documented TODO returning None), so that header is
refused only with `trust_unverified_signature_agent=True`. Anthropic's published IP ranges are a TODO hook too
(`verify_claude_agent_ip`); the refusal does not depend on it, because a client that claims to be an agent
refuses only itself.

Never refused: `/healthz*`, `/robots.txt`, `/.well-known/`, `/cfg/ai-agents/`, and `refuse_exempt_paths`
(the project's own tools).

## Keeping it current

The token list is one constant, `tokens.AI_AGENT_ROBOTS_TOKENS`, with its sources. Review it every release; the
frontend copy in `@djangocfg/nextjs` (`sitemap/aiAgents.ts`) must stay equal, and a test compares them.
The notice sentence is `DEFAULT_NOTICE` in `models/django/ai_agents.py`, equal to the frontend English default.
