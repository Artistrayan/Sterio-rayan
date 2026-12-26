import os

import pytest
from fastapi.testclient import TestClient

import main


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("RAYAN_PHONEMIZER_TOKEN", "t" * 48)
    return TestClient(main.app)


def test_health_reports_real_espeak_ng_engine(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert "eSpeak NG" not in payload["engine"] or "espeak-ng" in payload["engine"].lower()


def test_persian_text_returns_word_level_ipa_and_review_status(client: TestClient) -> None:
    response = client.post(
        "/v1/phonemize",
        headers={"Authorization": f"Bearer {'t' * 48}"},
        json={"language": "fa", "text": "كِتابِ من، سلام!"},
    )
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["normalizedText"] == "کتاب من، سلام!"
    words = [item for item in payload["tokens"] if item["kind"] == "word"]
    assert [item["text"] for item in words] == ["کتاب", "من", "سلام"]
    assert all(item["ipa"] for item in words)
    assert payload["phonemeAlphabet"] == "IPA"
    assert payload["status"] == "draft_requires_review"
    assert payload["syllableSegmentation"] is False


def test_authentication_is_required(client: TestClient) -> None:
    response = client.post("/v1/phonemize", json={"text": "سلام"})
    assert response.status_code == 401


def test_unknown_request_fields_are_rejected(client: TestClient) -> None:
    response = client.post(
        "/v1/phonemize",
        headers={"Authorization": f"Bearer {'t' * 48}"},
        json={"text": "سلام", "providerUrl": "https://attacker.invalid"},
    )
    assert response.status_code == 422
