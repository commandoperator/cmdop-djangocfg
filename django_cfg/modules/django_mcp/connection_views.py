"""A person's connected programs: the list, and the end of one."""

from __future__ import annotations

import logging

from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django_cfg.mixins import OWN_SIGN_IN
from . import connections

logger = logging.getLogger(__name__)
NO_STORE = {"Cache-Control": "no-store"}


class ConnectionsView(APIView):
    """``GET cfg/mcp/connections/``: the person's own, the last used first."""

    schema = None  # as every view of this module, see ``oauth.ApproveView``
    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = sorted(connections.of_person(request.user), key=lambda row: row.last_used_at or row.started_at, reverse=True)
        return Response({"connections": [
            {
                "id": str(row.pk), "client": row.client_name, "client_host": row.client_host, "profile": row.profile, "began_by": row.began_by, "value": row.value,
                "created_at": row.created_at, "last_used_at": row.last_used_at, "expires_at": row.expires_at,
            }
            for row in rows
        ]}, headers=NO_STORE)


class ConnectionView(APIView):
    """``DELETE cfg/mcp/connections/<id>/``: end it. Another person's is not found, one that has ended already is a 204 too."""

    schema = None
    authentication_classes = OWN_SIGN_IN
    permission_classes = [IsAuthenticated]

    def delete(self, request, connection_id):
        from .models import MCPConnection

        row = MCPConnection.objects.filter(pk=connection_id, user_id=request.user.pk, started_at__isnull=False).first()
        if row is None:
            return Response({"error": "not_found"}, status=404, headers=NO_STORE)
        connections.end(row)
        logger.info("MCP: user %s ended connection %s", request.user.pk, row.pk)
        return Response(status=204, headers=NO_STORE)
