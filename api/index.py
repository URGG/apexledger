"""Vercel Python Serverless Function entrypoint for ApexLedger /api/* routes."""

from __future__ import annotations

import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app import ApiHttpMixin  # noqa: E402


class handler(ApiHttpMixin, BaseHTTPRequestHandler):
    """Handle Vercel serverless /api/* GET, HEAD, POST, and OPTIONS requests."""

    def do_HEAD(self) -> None:
        if self._handle_api_get(head_only=True):
            return
        self._send_json({"error": "Not found"}, HTTPStatus.NOT_FOUND, head_only=True)

    def do_GET(self) -> None:
        if self._handle_api_get(head_only=False):
            return
        self._send_json({"error": "Not found"}, HTTPStatus.NOT_FOUND)
