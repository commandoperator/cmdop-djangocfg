# django_leads

Hands the leads of a site to a CRM that runs elsewhere. For users: the public page *Leads to a CRM* (`features/modules/django-leads`).

| File | Holds |
|---|---|
| `__cfg__.py` | `LeadReceiver`: address, key, times |
| `types.py` | `Lead`, with the limits of the receiver, so that a wrong lead fails in the form's own code |
| `client.py` | the bytes, the signature, one call, one meaning for each answer. No table: usable alone |
| `delivery.py` | the table layer: keep, send, repeat, alarm, erase |
| `asking.py` | the receiver's part of a form check: asked by the same worker, nothing kept |
| `checks.py`, `admin.py`, `management/` | W077, *Lead deliveries*, `leads_deliver` |

Rules that a change must keep:

- The body is made once. A repeat sends the same bytes: the receiver answers other bytes under a known key with 409.
- An outage gives no lead up. Only 409, 413 and 422 park one.
- No word of the person in a log, an error, the admin, or a settled row.
- v1 gets no named field. New things go into `details`; the agreed names are in `types.SHARED`.
- A lead goes to the receiver it was handed to and to no other. A wrong name raises; a receiver that left the configuration keeps its rows waiting.
- No redirect is followed, and plain http goes only to a private network.
