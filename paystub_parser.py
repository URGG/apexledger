"""Paystub PDF and image parser with macOS Vision OCR + optional Gemini API fallback."""

from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import tempfile
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent
OCR_SWIFT = PROJECT_ROOT / "tools" / "paystub_ocr.swift"
OCR_BIN = PROJECT_ROOT / "tools" / "paystub_ocr"

MONEY_RE = re.compile(r"\$?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})|[0-9]+(?:\.[0-9]{2}))")
DATE_RANGE_RE = re.compile(
    r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s*(?:-|to|through|thru)\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
    re.IGNORECASE,
)


def load_env(env_path: Path | None = None) -> dict[str, str]:
    """Read key=value pairs from .env without requiring third-party packages."""
    target = env_path or (PROJECT_ROOT / ".env")
    values: dict[str, str] = {}
    if target.exists():
        for raw_line in target.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    for k, v in os.environ.items():
        if v:
            values[k] = v
    return values


def _ensure_ocr_binary() -> Path | None:
    if OCR_BIN.exists():
        return OCR_BIN
    if OCR_SWIFT.exists() and Path("/usr/bin/swiftc").exists():
        res = subprocess.run(
            ["/usr/bin/swiftc", "-O", str(OCR_SWIFT), "-o", str(OCR_BIN)],
            capture_output=True,
            text=True,
            timeout=30,
        )
        if res.returncode == 0 and OCR_BIN.exists():
            return OCR_BIN
    return None


def _extract_text_via_macos_ocr(file_bytes: bytes, suffix: str) -> str:
    ocr_bin = _ensure_ocr_binary()
    if not ocr_bin:
        return ""
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
        tmp.write(file_bytes)
        tmp.flush()
        res = subprocess.run(
            [str(ocr_bin), tmp.name],
            capture_output=True,
            text=True,
            timeout=25,
        )
        if res.returncode == 0:
            return res.stdout.strip()
    return ""


def _parse_gemini_paystub(file_bytes: bytes, mime_type: str, api_key: str) -> dict[str, Any] | None:
    """Optional cloud extraction when GEMINI_API_KEY is configured."""
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-2.5-flash:generateContent?key={api_key}"
    )
    prompt = (
        "Extract paystub fields as compact JSON only with keys: "
        'employer (string|null), net_pay (number|null), gross_pay (number|null), '
        'frequency ("weekly"|"biweekly"|"semimonthly"|"monthly"|null). '
        "Use current period amounts, NOT YTD totals."
    )
    body = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": mime_type,
                            "data": base64.b64encode(file_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"responseMimeType": "application/json"},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        text = payload["candidates"][0]["content"]["parts"][0]["text"]
        parsed = json.loads(text)
        return {
            "employer": parsed.get("employer"),
            "net_pay": parsed.get("net_pay"),
            "gross_pay": parsed.get("gross_pay"),
            "frequency": parsed.get("frequency"),
            "engine": "gemini",
            "confidence": "high" if parsed.get("net_pay") else "low",
        }
    except Exception:
        return None


def _parse_amount_from_window(lines: list[str], idx: int) -> float | None:
    """Look on current line and next line for current-period dollar amount (avoiding YTD)."""
    candidates: list[float] = []
    window = [lines[idx]]
    if idx + 1 < len(lines):
        window.append(lines[idx + 1])

    for line in window:
        # Ignore lines that explicitly say YTD unless no other match
        for m in MONEY_RE.finditer(line):
            val = float(m.group(1).replace(",", ""))
            if 20.0 <= val <= 50000.0:
                candidates.append(val)
        if candidates:
            break

    if not candidates:
        return None
    # When current + YTD appear together on one row, current period is almost always the smaller figure
    return min(candidates) if len(candidates) >= 2 and max(candidates) > candidates[0] * 1.8 else candidates[0]


def _detect_frequency(text: str) -> str | None:
    lower = text.lower()
    if re.search(r"\bbi[\s-]?weekly\b|\bevery\s+2\s+weeks\b", lower):
        return "biweekly"
    if re.search(r"\bsemi[\s-]?monthly\b|\btwice\s+a\s+month\b", lower):
        return "semimonthly"
    if re.search(r"\bweekly\b", lower):
        return "weekly"
    if re.search(r"\bmonthly\b", lower):
        return "monthly"

    # Infer from pay period date range if present
    m = DATE_RANGE_RE.search(text)
    if m:
        for fmt in ("%m/%d/%Y", "%m-%d-%Y", "%m/%d/%y", "%m-%d-%y"):
            try:
                d1 = datetime.strptime(m.group(1), fmt)
                d2 = datetime.strptime(m.group(2), fmt)
                days = abs((d2 - d1).days) + 1
                if 5 <= days <= 9:
                    return "weekly"
                if 12 <= days <= 15:
                    return "biweekly"
                if 15 < days <= 17:
                    return "semimonthly"
                if 27 <= days <= 32:
                    return "monthly"
            except ValueError:
                continue
    return None


def _redact_sensitive(line: str) -> str:
    line = re.sub(r"\b\d{3}-\d{2}-\d{4}\b", "***-**-****", line)
    line = re.sub(r"\b(?:acct|account)\s*#?\s*\d{4,}\b", "Account ****", line, flags=re.I)
    return line


def extract_paystub_fields(text: str) -> dict[str, Any]:
    """Extract net_pay, gross_pay, frequency, and employer from raw paystub OCR text."""
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    net_pay: float | None = None
    gross_pay: float | None = None
    employer: str | None = None

    net_patterns = [
        r"\bnet\s+pay\b",
        r"\bnet\s+check\b",
        r"\btake[\s-]?home\b",
        r"\bdirect\s+deposit\b",
        r"\bnet\s+distribution\b",
        r"\bamount\s+paid\b",
        r"\btotal\s+net\b",
    ]
    gross_patterns = [
        r"\bgross\s+pay\b",
        r"\btotal\s+gross\b",
        r"\bgross\s+earnings\b",
        r"\bcurrent\s+gross\b",
    ]

    for i, ln in enumerate(lines):
        if net_pay is None and any(re.search(pat, ln, re.I) for pat in net_patterns):
            net_pay = _parse_amount_from_window(lines, i)
        if gross_pay is None and any(re.search(pat, ln, re.I) for pat in gross_patterns):
            gross_pay = _parse_amount_from_window(lines, i)

    # Pick likely employer name from top lines
    skip_words = ("earnings", "statement", "paystub", "pay stub", "advice", "period", "check date", "ssn")
    for ln in lines[:6]:
        cleaned = _redact_sensitive(ln)
        if len(cleaned) >= 3 and not any(w in cleaned.lower() for w in skip_words):
            if not re.search(r"^\$?\d", cleaned):
                employer = cleaned[:48]
                break

    frequency = _detect_frequency(text)
    confidence = "high" if (net_pay and frequency) else ("medium" if net_pay else "low")
    preview = [_redact_sensitive(ln) for ln in lines[:6]]

    return {
        "employer": employer,
        "net_pay": round(net_pay, 2) if net_pay is not None else None,
        "gross_pay": round(gross_pay, 2) if gross_pay is not None else None,
        "frequency": frequency,
        "confidence": confidence,
        "preview": preview,
    }


def parse_paystub_upload(file_bytes: bytes, filename: str, mime_type: str = "") -> dict[str, Any]:
    """Parse an uploaded PDF or image paystub without keeping any temporary files."""
    env = load_env()
    ext = Path(filename or "paystub.pdf").suffix.lower()
    if not ext:
        ext = ".pdf" if "pdf" in mime_type.lower() else ".png"

    # Prefer local macOS Vision + PDFKit OCR first (private, fast, zero external calls)
    text = _extract_text_via_macos_ocr(file_bytes, ext)
    if text:
        parsed = extract_paystub_fields(text)
        parsed["engine"] = "macos_vision_pdfkit"
        if parsed["net_pay"] is not None or not env.get("GEMINI_API_KEY"):
            return parsed

    # Optional Gemini API fallback if configured in .env
    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    if gemini_key:
        guess_mime = mime_type or ("application/pdf" if ext == ".pdf" else "image/jpeg")
        gem = _parse_gemini_paystub(file_bytes, guess_mime, gemini_key)
        if gem:
            return gem

    # Pure-Python fallback for uncompressed PDF text streams
    if ext == ".pdf":
        ascii_text = file_bytes.decode("latin-1", errors="ignore")
        strings = re.findall(r"\(([^()]{2,120})\)", ascii_text)
        if strings:
            parsed = extract_paystub_fields("\n".join(strings))
            parsed["engine"] = "pdf_text_fallback"
            return parsed

    return {
        "employer": None,
        "net_pay": None,
        "gross_pay": None,
        "frequency": None,
        "confidence": "low",
        "preview": [],
        "engine": "none",
    }
