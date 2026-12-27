"""Told after the commit, so that the project's own row can show it. ``key`` is the key the project gave."""

from django.dispatch import Signal

#: The receiver has the lead. Arguments: key, receiver, using.
lead_delivered = Signal()
#: The receiver will never take this lead as it is: a person looks. Arguments: key, receiver, status, reason, using.
lead_parked = Signal()
