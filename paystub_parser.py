"""Paystub PDF and image parser with macOS Vision OCR + optional Gemini API fallback."""

from __future__ import annotations

import base64
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import urllib.request
from datetime import datetime
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent
OCR_SWIFT = PROJECT_ROOT / "tools" / "paystub_ocr.swift"
OCR_BIN = PROJECT_ROOT / "tools" / "paystub_ocr"
_OCR_BUILD_LOCK = threading.Lock()

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".heic", ".heif"}
MAGIC_MIME_MAP = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".heif": "image/heif",
}

MONEY_RE = re.compile(
    r"(?:\$\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]+(?:\.[0-9]{2})?)"
    r"|([0-9]{1,3}(?:,[0-9]{3})*\.[0-9]{2}|[0-9]+\.[0-9]{2}))"
)
DATE_RANGE_RE = re.compile(
    r"(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s*(?:-|to|through|thru)\s*(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})",
    re.IGNORECASE,
)

NET_PATTERNS = [
    r"\bnet\s+pay\b",
    r"\bnet\s+check\b",
    r"\btake[\s-]?home\b",
    r"\bdirect\s+deposit\b",
    r"\bnet\s+distribution\b",
    r"\bamount\s+paid\b",
    r"\btotal\s+net\b",
]
GROSS_PATTERNS = [
    r"\bgross\s+pay\b",
    r"\btotal\s+gross\b",
    r"\bgross\s+earnings\b",
    r"\bcurrent\s+gross\b",
]
TABLE_HEADER_TOKENS = [
    ("gross", re.compile(r"\b(?:gross\s+pay|total\s+gross|gross\s+earnings|gross)\b", re.I)),
    ("taxes", re.compile(r"\b(?:total\s+taxes|taxes|tax)\b", re.I)),
    ("deductions", re.compile(r"\b(?:deductions|pre-tax|post-tax)\b", re.I)),
    ("net", re.compile(r"\b(?:net\s+pay|net\s+check|take[\s-]?home|net)\b", re.I)),
]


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
    if sys.platform != "darwin":
        return None
    with _OCR_BUILD_LOCK:
        if OCR_BIN.exists():
            if OCR_SWIFT.exists() and OCR_SWIFT.stat().st_mtime > OCR_BIN.stat().st_mtime:
                pass
            else:
                return OCR_BIN
        if OCR_SWIFT.exists() and Path("/usr/bin/swiftc").exists():
            try:
                res = subprocess.run(
                    ["/usr/bin/swiftc", "-O", str(OCR_SWIFT), "-o", str(OCR_BIN)],
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                if res.returncode == 0 and OCR_BIN.exists():
                    return OCR_BIN
            except (subprocess.SubprocessError, OSError):
                return None
    return OCR_BIN if OCR_BIN.exists() else None


def _extract_text_via_macos_ocr(file_bytes: bytes, suffix: str) -> tuple[str, str]:
    ocr_bin = _ensure_ocr_binary()
    if not ocr_bin:
        return "", "OCR helper unavailable"
    safe_suffix = suffix if suffix in ALLOWED_EXTENSIONS else ".png"
    try:
        with tempfile.NamedTemporaryFile(suffix=safe_suffix, delete=True) as tmp:
            tmp.write(file_bytes)
            tmp.flush()
            res = subprocess.run(
                [str(ocr_bin), tmp.name],
                capture_output=True,
                text=True,
                timeout=25,
            )
            if res.returncode == 0:
                return res.stdout.strip(), res.stderr.strip()
            return "", res.stderr.strip()
    except (subprocess.SubprocessError, OSError) as exc:
        return "", f"Local OCR failed: {type(exc).__name__}"


def _parse_gemini_paystub(file_bytes: bytes, mime_type: str, api_key: str) -> tuple[dict[str, Any] | None, str]:
    """Optional cloud extraction when GEMINI_API_KEY is configured."""
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-2.5-flash:generateContent"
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
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": api_key,
        },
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
        }, ""
    except Exception as exc:
        return None, f"Gemini OCR failed ({type(exc).__name__})"


def _extract_amounts(line: str) -> list[float]:
    # Normalize common OCR spacing artifacts inside currency strings (e.g. "$2, 430.50" -> "$2,430.50")
    cleaned = re.sub(r"(?<=\d),\s+(?=\d{3}\b)", ",", line)
    cleaned = re.sub(r"(?<=\d)\s*\.\s*(?=\d{2}\b)", ".", cleaned)
    vals: list[float] = []
    for m in MONEY_RE.finditer(cleaned):
        raw = (m.group(1) or m.group(2) or "").replace(",", "")
        try:
            val = float(raw)
        except ValueError:
            continue
        if 1.0 <= val <= 100000.0:
            vals.append(val)
    return vals


def _extract_table_summary_row(lines: list[str]) -> tuple[float | None, float | None]:
    """Handle horizontal summary tables like:
    Gross Pay   Deductions   Taxes     Net Pay
    $2,500.00   $150.00      $400.00   $1,950.00
    """
    for i in range(len(lines) - 1):
        hdr = lines[i]
        if _extract_amounts(hdr):
            continue
        cols: list[tuple[int, str]] = []
        for role, pat in TABLE_HEADER_TOKENS:
            m = pat.search(hdr)
            if m:
                cols.append((m.start(), role))
        if len(cols) < 2:
            continue
        cols.sort(key=lambda x: x[0])
        vals = _extract_amounts(lines[i + 1])
        if len(vals) >= len(cols):
            net_val = None
            gross_val = None
            for col_idx, (_, role) in enumerate(cols):
                if role == "net" and net_val is None:
                    net_val = vals[col_idx]
                elif role == "gross" and gross_val is None:
                    gross_val = vals[col_idx]
            if net_val is not None or gross_val is not None:
                return net_val, gross_val
    return None, None


def _parse_amount_from_window(lines: list[str], idx: int) -> float | None:
    """Look on current line (or immediate next line if current has none) for current-period dollar amount."""
    same_line_vals = _extract_amounts(lines[idx])
    if same_line_vals:
        lo, hi = min(same_line_vals), max(same_line_vals)
        return lo if (len(same_line_vals) >= 2 and hi > lo * 1.8) else same_line_vals[0]

    if idx + 1 < len(lines):
        # Do not grab a number from the next line if the next line belongs to another field label
        next_ln = lines[idx + 1]
        if not any(re.search(p, next_ln, re.I) for p in NET_PATTERNS + GROSS_PATTERNS):
            next_vals = _extract_amounts(next_ln)
            if next_vals:
                lo, hi = min(next_vals), max(next_vals)
                return lo if (len(next_vals) >= 2 and hi > lo * 1.8) else next_vals[0]
    return None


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

    m = DATE_RANGE_RE.search(text)
    if m:
        for fmt in ("%m/%d/%Y", "%m-%d-%Y", "%m/%d/%y", "%m-%d-%y"):
            try:
                d1 = datetime.strptime(m.group(1), fmt)
                d2 = datetime.strptime(m.group(2), fmt)
                if d2 < d1:
                    d1, d2 = d2, d1
                days = (d2 - d1).days + 1
                if 5 <= days <= 9:
                    return "weekly"
                if (d1.day == 1 and d2.day == 15) or (d1.day == 16 and d2.day >= 28):
                    return "semimonthly"
                if 12 <= days <= 14:
                    return "biweekly"
                if 15 <= days <= 17:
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
    net_pay, gross_pay = _extract_table_summary_row(lines)

    ytd_only_re = re.compile(r"^\s*(?:ytd|year[\s-]?to[\s-]?date)\b", re.I)
    for allow_ytd_line in (False, True):
        for i, ln in enumerate(lines):
            if not allow_ytd_line and ytd_only_re.search(ln):
                continue
            if net_pay is None and any(re.search(pat, ln, re.I) for pat in NET_PATTERNS):
                net_pay = _parse_amount_from_window(lines, i)
            if gross_pay is None and any(re.search(pat, ln, re.I) for pat in GROSS_PATTERNS):
                gross_pay = _parse_amount_from_window(lines, i)

    employer: str | None = None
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


def _detect_magic_format(file_bytes: bytes) -> tuple[str | None, str | None]:
    """Verify actual binary header magic bytes and return (ext, mime)."""
    if file_bytes.startswith(b"%PDF-"):
        return ".pdf", "application/pdf"
    if file_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if file_bytes.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if len(file_bytes) >= 12 and file_bytes[:4] == b"RIFF" and file_bytes[8:12] == b"WEBP":
        return ".webp", "image/webp"
    if len(file_bytes) >= 12 and file_bytes[4:8] == b"ftyp" and file_bytes[8:12] in (
        b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"
    ):
        return ".heic", "image/heic"
    return None, None


def _sanitize_ext(filename: str, mime_type: str) -> str:
    clean_name = re.sub(r"[\x00-\x1f/\\]", "", filename or "paystub.pdf")
    ext = Path(clean_name).suffix.lower()
    if ext in ALLOWED_EXTENSIONS:
        return ext
    mime = (mime_type or "").lower()
    for allowed_ext, m in MAGIC_MIME_MAP.items():
        if m in mime:
            return allowed_ext
    return ""


def parse_paystub_text(text: str, engine: str = "client_ocr") -> dict[str, Any]:
    """Parse pre-extracted OCR text (e.g., from client-side Tesseract.js) without raw binary upload."""
    parsed = extract_paystub_fields(text)
    parsed["engine"] = engine
    if parsed["net_pay"] is None:
        parsed["warning"] = "Could not detect Net Pay automatically — please review or enter it below."
    return parsed


def parse_paystub_upload(file_bytes: bytes, filename: str, mime_type: str = "") -> dict[str, Any]:
    """Parse an uploaded PDF or image paystub without keeping any temporary files."""
    magic_ext, magic_mime = _detect_magic_format(file_bytes)
    req_ext = _sanitize_ext(filename, mime_type)

    if not magic_ext or not magic_mime:
        return {
            "employer": None,
            "net_pay": None,
            "gross_pay": None,
            "frequency": None,
            "confidence": "low",
            "preview": [],
            "engine": "rejected",
            "warning": "Unsupported or unrecognized file format. Please upload a valid PDF, PNG, JPG, WEBP, or HEIC paystub.",
        }

    if req_ext and req_ext != magic_ext and not ({req_ext, magic_ext} <= {".jpg", ".jpeg", ".heic", ".heif"}):
        return {
            "employer": None,
            "net_pay": None,
            "gross_pay": None,
            "frequency": None,
            "confidence": "low",
            "preview": [],
            "engine": "rejected",
            "warning": "File contents do not match the filename extension.",
        }

    env = load_env()
    ext = magic_ext

    text, ocr_err = _extract_text_via_macos_ocr(file_bytes, ext)
    if text:
        parsed = extract_paystub_fields(text)
        parsed["engine"] = "macos_vision_pdfkit"
        if parsed["net_pay"] is not None or not env.get("GEMINI_API_KEY"):
            return parsed

    gemini_key = env.get("GEMINI_API_KEY", "").strip()
    gemini_err = ""
    if gemini_key:
        gem, gemini_err = _parse_gemini_paystub(file_bytes, magic_mime, gemini_key)
        if gem:
            return gem

    if ext == ".pdf":
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(file_bytes))
            pages = [(p.extract_text() or "").strip() for p in reader.pages[:4]]
            pdf_text = "\n".join(p for p in pages if p)
            if pdf_text:
                parsed = extract_paystub_fields(pdf_text)
                parsed["engine"] = "pypdf"
                if parsed["net_pay"] is None:
                    parsed["warning"] = "PDF text read, but Net Pay label was unclear — verify below."
                return parsed
            return {
                "employer": None,
                "net_pay": None,
                "gross_pay": None,
                "frequency": None,
                "confidence": "low",
                "preview": [],
                "engine": "pypdf_empty",
                "warning": "Scanned image PDF detected with no selectable text — upload a screenshot/photo instead.",
            }
        except Exception:
            pass

    warning = gemini_err or (
        "Server photo OCR requires macOS Vision locally or GEMINI_API_KEY; client OCR fallback can scan photos in-browser."
        if ocr_err
        else "Could not extract Net Pay automatically — enter manually below."
    )
    return {
        "employer": None,
        "net_pay": None,
        "gross_pay": None,
        "frequency": None,
        "confidence": "low",
        "preview": [],
        "engine": "none",
        "warning": warning,
    }
