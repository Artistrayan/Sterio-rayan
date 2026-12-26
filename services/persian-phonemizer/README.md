# Rayan Persian Phonemizer

A small, authenticated CPU service that uses the real eSpeak NG Persian voice (`fa`) to produce **word-level IPA drafts**. It does not synthesize singing, infer syllable boundaries, or claim pronunciation is verified. Persian orthography omits short vowels in many words; human review remains mandatory before lyrics are aligned to MIDI notes.

## Run

```bash
docker build -t rayan-persian-phonemizer services/persian-phonemizer
docker run --rm -p 8080:8080 -e RAYAN_PHONEMIZER_TOKEN='<32+ character secret>' rayan-persian-phonemizer
```

`GET /health` reports the installed engine version. `POST /v1/phonemize` requires `Authorization: Bearer ...` and accepts `{ "language": "fa", "text": "..." }`. The service does not store requests or audio. Do not expose it publicly without TLS and a high-entropy service token; the Cloudflare Worker is intended to be its authenticated client.

## Output semantics

Each word has a separate IPA field so the client can review and correct the pronunciation. Punctuation is preserved as tokens. The response is marked `draft_requires_review`; it deliberately reports `syllableSegmentation: false`. eSpeak NG is a general-purpose G2P engine, not a singing model or a Persian singing pronunciation oracle.

## Tests

Install eSpeak NG from the operating-system package manager, then run:

```bash
pip install -r requirements.txt pytest httpx
pytest -q
```


## License notice

The eSpeak NG executable is GPL-3.0-or-later. This service is kept separate from the browser client. If you distribute the container image or modified eSpeak NG components, include the required license and corresponding source notices. Review GPL obligations before bundling the executable into a proprietary client or distributing binaries. Upstream: https://github.com/espeak-ng/espeak-ng.
