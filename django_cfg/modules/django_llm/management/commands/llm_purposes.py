"""Report LLM purposes: pauses, daily budgets and today's counted spend (``DjangoConfig.llm``).

    python manage.py llm_purposes             # rules and today's ledger
    python manage.py llm_purposes --key-info  # also the OpenRouter key's own limit and usage (one read-only request)
    python manage.py llm_purposes --json

Names, amounts and a 10-hex key hash only: never a key value.
"""

from __future__ import annotations

import hashlib
import json

from django.core.management.base import BaseCommand, CommandError


def _usd(micro: int) -> str:
    return f"{micro / 1_000_000:.6f}"


def key_hash(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()[:10]


def openrouter_key_info() -> dict:
    """The OpenRouter key's own figures (``/api/v1/key``): hash, limit, limit_remaining, limit_reset, usage_daily."""
    import httpx

    from django_cfg.core import egress
    from django_cfg.modules.django_llm.monitoring.providers.openrouter import OpenRouterProvider

    url = "https://openrouter.ai/api/v1/key"
    try:
        key = OpenRouterProvider()._get_api_key()
    except Exception as exc:  # noqa: BLE001
        return {"error": f"no OpenRouter key ({type(exc).__name__})"}
    try:
        with httpx.Client(timeout=15.0, **egress.httpx_kwargs(url, provider="openrouter")) as client:
            response = client.get(url, headers={"Authorization": f"Bearer {key}"})
        data = response.json().get("data", {}) if response.status_code == 200 else {}
    except Exception as exc:  # noqa: BLE001
        return {"key_sha256_10": key_hash(key), "error": type(exc).__name__}
    if response.status_code != 200:
        return {"key_sha256_10": key_hash(key), "error": f"HTTP {response.status_code}"}
    return {"key_sha256_10": key_hash(key),
            **{k: data.get(k) for k in ("label", "limit", "limit_remaining", "limit_reset", "usage_daily", "usage")}}


def report(key_info: bool = False) -> dict:
    from django_cfg.modules.django_llm import governance, spend

    llm = governance._governance()
    paused = list(getattr(llm, "paused_purposes", None) or [])
    budgets = {k: str(v) for k, v in (getattr(llm, "daily_budget_usd", None) or {}).items()}
    out: dict = {"day": str(spend.utc_today()), "configured": llm is not None,
                 "record_spend": bool(getattr(llm, "record_spend", False)) if llm is not None else False,
                 "paused": paused, "budgets": {}, "purposes": []}
    try:
        rows = spend.rows()
    except Exception as exc:  # noqa: BLE001
        out["ledger_error"] = f"{type(exc).__name__}: {exc}"
        rows = []
    for row in rows:
        out["purposes"].append({
            "purpose": row["purpose"], "spent_usd": _usd(row["micro_usd"]),
            "estimated_usd": _usd(row["estimated_micro_usd"]), "calls": row["calls"],
            "unpriced_calls": row["unpriced_calls"],
            "paused_by": governance.matching_rule(row["purpose"], paused),
        })
    for rule, usd in budgets.items():
        matched = [r for r in rows if rule == "*" or r["purpose"] == rule or r["purpose"].startswith(rule + ".")]
        unpriced = sum(r["unpriced_calls"] for r in matched)
        spent = sum(r["micro_usd"] for r in matched) + unpriced * (spend.to_micro(getattr(llm, "unpriced_call_usd", 0)) or 0)
        limit = spend.to_micro(usd) or 0
        out["budgets"][rule] = {"budget_usd": usd, "spent_usd": _usd(spent),
                                "state": "spent" if spent >= limit else "open",
                                "unpriced_calls": unpriced,
                                "unpriced_call_usd": str(getattr(llm, "unpriced_call_usd", "0"))}
    if key_info:
        out["openrouter_key"] = openrouter_key_info()
    return out


class Command(BaseCommand):
    help = "Report LLM purposes: pauses, daily budgets and today's counted spend (names and amounts only)."

    def add_arguments(self, parser):
        parser.add_argument("--key-info", action="store_true", help="Also read the OpenRouter key's own limit and usage.")
        parser.add_argument("--json", action="store_true")

    def handle(self, *args, **options):
        data = report(key_info=options["key_info"])
        if options["json"]:
            self.stdout.write(json.dumps(data, indent=1, sort_keys=True))
            return
        w = self.stdout.write
        w(f"LLM purposes, UTC day {data['day']}")
        if not data["configured"]:
            w("DjangoConfig.llm is not set: nothing is paused, budgeted or counted.")
        w("paused: " + (", ".join(data["paused"]) or "none"))
        if data["budgets"]:
            w("budgets (USD/day):")
            for rule, b in data["budgets"].items():
                extra = (f", incl. {b['unpriced_calls']} unpriced calls at {b['unpriced_call_usd']} USD each"
                         if b["unpriced_calls"] else "")
                w(f"  {rule:<24} {b['spent_usd']:>10} / {b['budget_usd']:<8} {b['state']}{extra}")
        else:
            w("budgets: none")
        if data.get("ledger_error"):
            w(f"ledger: unreadable ({data['ledger_error']}); run migrations (django_llm)")
        w("today:")
        if not data["purposes"]:
            w("  no counted calls")
        for p in data["purposes"]:
            flag = f"  paused by {p['paused_by']}" if p["paused_by"] else ""
            w(f"  {p['purpose']:<24} {p['spent_usd']:>10} USD  calls {p['calls']}  "
              f"(estimated {p['estimated_usd']}, unpriced {p['unpriced_calls']}){flag}")
        if "openrouter_key" in data:
            k = data["openrouter_key"]
            if "error" in k:
                w(f"openrouter key: {k.get('key_sha256_10', '-')} {k['error']}")
            else:
                w(f"openrouter key {k['key_sha256_10']}: limit {k['limit']} ({k['limit_reset']}), "
                  f"remaining {k['limit_remaining']}, used today {k['usage_daily']}")
        if data.get("ledger_error") and data["budgets"]:
            raise CommandError("the spend ledger is unreadable: budgeted purposes are refused")
