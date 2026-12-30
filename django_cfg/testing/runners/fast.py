"""
FastTestRunner — in-memory SQLite runner for fast unit tests.
"""

import sys

from django.db import connections
from django.test.runner import DiscoverRunner

from .smart import SmartTestRunner


class FastTestRunner(SmartTestRunner):
    """
    Fast test runner using SQLite in-memory.

    Automatically switches all databases to SQLite to speed up unit tests.
    Use for fast tests without complex database features: a migration that needs PostgreSQL (a vector field, an extension) fails here.

    Usage:
        python manage.py test --testrunner=django_cfg.testing.runners.FastTestRunner
    """

    def setup_databases(self, **kwargs) -> list:
        """Override to switch all databases to SQLite in-memory."""
        self._switch_to_sqlite()
        return DiscoverRunner.setup_databases(self, **kwargs)

    def _switch_to_sqlite(self):
        """Switch all databases to SQLite in-memory for speed."""
        for alias in list(connections):
            connections[alias].close()
            # The connection object is of the old engine whatever its settings say, so it goes; the next one is made from these.
            configured = connections.settings[alias]
            configured.update(
                ENGINE='django.db.backends.sqlite3', NAME=':memory:', HOST='', PORT='', USER='', PASSWORD='', OPTIONS={}, CONN_MAX_AGE=0,
            )
            configured['TEST'].update(NAME=None, TEMPLATE=None, CHARSET=None, COLLATION=None)
            del connections[alias]

        if self.verbosity >= 1:
            sys.stderr.write("🚀 Switched to SQLite in-memory for fast testing\n")


__all__ = ["FastTestRunner"]
