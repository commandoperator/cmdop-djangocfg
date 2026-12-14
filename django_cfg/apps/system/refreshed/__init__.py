"""Refreshed data: reference data a scheduled job fetches and every process reads.

One row per key in ``django_cfg_refreshed_data``: the LLM price catalogue, the Cloudflare edge ranges. The database
is the one store every container already shares and that survives a recreate; the cache dir stays disposable.
A process keeps an in-memory copy and checks the row at most every few seconds (``store.Slot``); only the scheduled
job touches the network. See ``@dev/planned/refreshed-data/PLAN.md``.
"""
