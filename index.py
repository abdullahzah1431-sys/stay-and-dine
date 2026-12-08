"""Vercel entrypoint. Vercel looks for a WSGI `app` in a root index.py; the real application lives in backend/app.py.
Locally keep using `python backend/app.py` (or `vercel dev`)."""
import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "backend"))

from app import app  # noqa: E402,F401
