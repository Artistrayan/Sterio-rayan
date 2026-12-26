from __future__ import annotations

import hmac
import os
import re
import shutil
import subprocess
import unicodedata
from functools import lru_cache
from typing import Literal

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

APP_VERSION = "0.1.0"
MAX_TEXT_LENGTH = 6000
MAX_WORDS = 160
ARABIC_TO_PERSIAN = str.maketrans({"ك": "ک", "ي": "ی", "ى": "ی", "ۀ": "هٔ", "ة": "ه"})
ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "۰۱۲۳۴۵۶۷۸۹")

app = FastAPI(title="Rayan Persian Phonemizer", version=APP_VERSION, docs_url=None, redoc_url=None)


def tokenize_text(text: str) -> list[str]:
    tokens: list[str] = []
    current: list[str] = []

    def flush() -> None:
        if current:
            tokens.append("".join(current))
            current.clear()

    for character in text:
        category = unicodedata.category(character)
        if category.startswith(("L", "M", "N")) or character == "\\u200c":
            current.append(character)
        elif character.isspace():
            flush()
        else:
            flush()
            tokens.append(character)
    flush()
    return tokens

class PhonemizeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=MAX_TEXT_LENGTH)
    language: Literal["fa"] = "fa"


def normalize_persian(text: str) -> str:
    value = unicodedata.normalize("NFC", text).translate(ARABIC_TO_PERSIAN).translate(ARABIC_DIGITS)
    value = re.sub(r"[\u0640\u200e\u200f\u202a-\u202e\u2066-\u2069\u064b-\u065f\u0670]", "", value)
    return re.sub(r"\s+", " ", value).strip()


@lru_cache(maxsize=1)
def engine_version() -> str:
    executable = shutil.which("espeak-ng")
    if not executable:
        raise RuntimeError("eSpeak NG executable is not installed")
    result = subprocess.run([executable, "--version"], capture_output=True, text=True, timeout=5, check=True)
    return (result.stdout or result.stderr).splitlines()[0].strip()


def phonemize_word(word: str) -> str:
    executable = shutil.which("espeak-ng")
    if not executable:
        raise RuntimeError("eSpeak NG executable is not installed")
    result = subprocess.run(
        [executable, "-q", "--ipa=3", "-v", "fa", word],
        capture_output=True,
        text=True,
        timeout=3,
        check=True,
    )
    return re.sub(r"\s+", " ", result.stdout.strip())


@app.get("/health")
def health() -> dict[str, object]:
    try:
        version = engine_version()
    except (RuntimeError, subprocess.SubprocessError) as exc:
        raise HTTPException(status_code=503, detail="Persian phonemizer engine unavailable") from exc
    return {"status": "ok", "service": "rayan-persian-phonemizer", "version": APP_VERSION, "engine": version, "language": "fa"}


@app.post("/v1/phonemize")
def phonemize(payload: PhonemizeRequest, authorization: str | None = Header(default=None)) -> dict[str, object]:
    expected = os.getenv("RAYAN_PHONEMIZER_TOKEN", "").strip()
    if len(expected) < 32:
        raise HTTPException(status_code=503, detail="Phonemizer service token is not configured")
    if not authorization or not authorization.startswith("Bearer ") or not hmac.compare_digest(authorization[7:], expected):
        raise HTTPException(status_code=401, detail="Unauthorized")

    normalized = normalize_persian(payload.text)
    if not normalized:
        raise HTTPException(status_code=422, detail="Text is empty after normalization")
    raw_tokens = tokenize_text(normalized)
    word_count = sum(1 for token in raw_tokens if any(unicodedata.category(char).startswith("L") for char in token))
    if word_count > MAX_WORDS:
        raise HTTPException(status_code=422, detail=f"Text exceeds the {MAX_WORDS}-word phonemization limit")
    tokens: list[dict[str, object]] = []
    for index, token in enumerate(raw_tokens):
        has_letters = any(unicodedata.category(char).startswith("L") for char in token)
        is_word = has_letters or any(unicodedata.category(char).startswith("N") for char in token)
        ipa = phonemize_word(token) if has_letters else ""
        tokens.append({"index": index, "text": token, "kind": "word" if is_word else "punctuation", "ipa": ipa})
    return {
        "language": "fa",
        "normalizedText": normalized,
        "engine": "eSpeak NG",
        "engineVersion": engine_version(),
        "phonemeAlphabet": "IPA",
        "status": "draft_requires_review",
        "syllableSegmentation": False,
        "tokens": tokens,
    }
