# RVC GPU provider contract

Status: the private Cloudflare gateway and client UI are implemented. The GPU inference provider is **not deployed or configured**, so conversion remains disabled and no audio is uploaded to an external RVC provider.

## Purpose

This service performs singing-to-singing voice conversion. It takes an existing singing performance and changes the vocal identity while preserving the source performance as much as the model permits. It does not generate singing from lyrics, create a melody, or produce accompaniment.

## Worker configuration

Set these as Cloudflare Worker secrets/variables (never in Pages or the client):

- `RVC_GPU_URL`: HTTPS base URL of the private RVC inference API.
- `RVC_GPU_SERVICE_TOKEN`: at least 32 characters; bearer credential accepted by the provider.

The existing `SINGING_PERSONAL_ACCESS_TOKEN` protects the private app endpoints. The Worker forwards a separate provider bearer token and the fixed owner scope `rayan-personal`.

## Required provider API

### GET /v1/rvc/models

Authorization: `Bearer <RVC_GPU_SERVICE_TOKEN>`

Return at most 200 ready conversion models:

```json
{
  "models": [
    {
      "id": "model-id",
      "name": "Display name",
      "language": "fa",
      "status": "ready",
      "task": "voice_conversion"
    }
  ]
}
```

Only `status=ready` and `task=voice_conversion` entries are exposed to the client. Do not list a model unless its weights and required feature index are loaded and usable.

### POST /v1/rvc/convert

Authorization: `Bearer <RVC_GPU_SERVICE_TOKEN>`

Multipart fields:

- `audio`: source singing audio (WAV, MP3, M4A, OGG or FLAC; maximum 30 MiB).
- `modelId`: server-catalog model identifier.
- `pitch`: integer -12 through +12 semitones.
- `indexRate`: decimal 0 through 1.
- `f0Method`: `rmvpe`, `harvest` or `crepe`.

Return the converted vocal as `audio/wav`. The output must be a real audio-only WAV, never a placeholder, video container, or instrumental mix. Provider errors must use non-2xx HTTP status and a short plain-text or JSON error body.

The Worker enforces private authentication, input bounds, strict model-id syntax, parameter ranges, output MIME validation, an 80 MiB streamed-output ceiling, no-store caching, and keeps provider credentials out of the browser.

## GPU and free-tier decision

Hugging Face ZeroGPU is suitable for a bounded prototype, not an always-on production promise: its documented free account quota is 5 GPU minutes/day and anonymous usage has a smaller shared quota. Do not enable billing, paid hardware, credits, or paid Spaces. Any public Space used for experiments must be reviewed for model/data licensing, privacy, API schema, and queue behavior before it is connected.

## Model and voice rights

A checkpoint is not automatically licensed for redistribution or commercial use merely because it is publicly downloadable. Record the model source, license, permitted uses, training-data provenance where available, and whether the voice owner consented. Do not silently add celebrity or third-party voice models to the private catalog. Only expose models whose use is authorized and whose license has been reviewed.

## Acceptance checks before enabling conversion

1. Provider health and model catalog are reachable over HTTPS with server-side authentication.
2. Model weights and F0 extractor load successfully on the selected GPU.
3. A short Persian singing sample completes a real conversion and returns a valid WAV.
4. Listening checks confirm intelligible Persian consonants, stable pitch, no severe artifacts, and reasonable source-performance preservation.
5. The provider does not retain source or converted audio beyond the documented short processing window.
6. Free quota behavior and queue exhaustion are reported clearly; there is no paid fallback or automatic billing.

Until these checks pass, `inferenceReady` must remain false.
