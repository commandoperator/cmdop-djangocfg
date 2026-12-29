"""The rights that a database role needs for our tables: ``manage.py db_rights cfg_knowledge.write --role site_web [--check]``.

Prints GRANT statements and runs none. ``--check`` says what the role lacks and ends with 1, for a deploy that should stop there.
"""

from django.core.management.base import BaseCommand, CommandError
from django.db import connections

from django_cfg.core.utils import db_rights


class Command(BaseCommand):
    help = "Print or check the database rights a role needs for a purpose of an app"

    def add_arguments(self, parser):
        parser.add_argument("purpose", nargs="*", help="app.purpose, several if one role serves several. None: list them")
        parser.add_argument("--role")
        parser.add_argument("--check", action="store_true", help="Say what the role lacks; exit 1 if anything")
        parser.add_argument("--database", default="default")

    def handle(self, *args, purpose, role, check, database, **options):
        known = db_rights.known()
        if not purpose:
            self.stdout.write("\n".join(sorted(known)))
            return
        if unknown := [name for name in purpose if name not in known]:
            raise CommandError(f"Unknown: {', '.join(unknown)}. There is: {', '.join(sorted(known))}")
        if not role:
            raise CommandError("--role is missing")
        connection = connections[database]
        if connection.vendor != "postgresql":
            raise CommandError("Roles and grants are for PostgreSQL")
        rights = tuple(right for name in purpose for right in known[name])
        if not check:
            self.stdout.write("\n".join(dict.fromkeys(db_rights.grants(rights, role, connection))))
            return
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", [role])
            if cursor.fetchone() is None:
                raise CommandError(f"There is no role {role}")
        lacks = dict.fromkeys(db_rights.missing(rights, role, connection))
        if lacks:
            raise CommandError(f"{role} lacks: " + ", ".join(f"{privilege} {table}{'.' + column if column else ''}" for privilege, table, column in lacks))
        self.stdout.write(f"{role} has what {', '.join(purpose)} needs")
