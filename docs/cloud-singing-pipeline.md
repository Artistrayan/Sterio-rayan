# Cloud Singing Pipeline — Implementation Contract

Status: architecture contract for Persian speech-to-singing. A separate RVC singing-to-singing GPU provider is deployed and its ZeroGPU/CUDA path is verified, but it has no trained checkpoint yet. No Persian lyrics-to-singing model or production speech-to-singing endpoint is deployed.

## Product scope

The first deliverable is **vocal-only Persian singing synthesis using the consenting account owner's voice**:

1. Enroll a short, clean voice sample from the account owner.
2. Build and store a model-compatible voice identity representation (not merely pitch/loudness statistics).
3. Accept Persian lyrics and explicit melody/score input.
4. Normalize Persian text, resolve pronunciation, syllabify and align phonemes to note durations.
5. Synthesize a dry lead vocal with no instrumental, backing track, generated accompaniment, or default music.
6. Return a downloadable WAV and allow the owner to delete enrollment material and generated artifacts.

Speech-to-singing is not equivalent to EQ, pitch correction, voice conversion, or ordinary TTS. The existing `VoiceIdentityProfile` is an acoustic-statistics record and is not a voice-cloning model.

## Existing application topology

- Web/PWA: React + Vite; mobile client records and plays audio.
- Existing API client: `src/lib/aiClient.ts`.
- Existing Cloudflare Worker: `cloudflare/worker.js`, handles Gemini text/song-planning, Lyria full-song generation, and a separate authenticated RVC voice-conversion control plane.
- Existing Pages Functions: `functions/api/*`.
- The current Lyria `/api/ai/song-audio` route produces a full song and is explicitly **not** suitable for this vocal-only feature.
- The RVC control plane uses a personal access token and a server-side provider token, but it is not an owner-scoped enrollment/job system for the Persian speech-to-singing contract. Do not treat it as satisfying voice-enrollment ownership, consent, deletion, or abuse-control requirements.

## Required service boundaries

### Client
- Record or select a voice sample; show explicit consent and retention/deletion terms.
- Validate file type, duration and size before upload.
- Send audio over HTTPS using a short-lived authenticated upload/job flow.
- Poll job state; support cancellation where the provider allows it.
- Play/download only the returned vocal WAV.
- Never bundle model weights, CUDA libraries, or multi-gigabyte assets in the PWA/APK.

### Cloudflare control plane
- Authenticate the account and verify ownership before enrollment, job creation, status, download, or deletion.
- Enforce per-account quotas, request-size/duration limits, idempotency, rate limits and concurrency limits.
- Store only job metadata in the control plane; do not put base64 audio in KV/D1 or a large JSON body.
- Use private object storage and short-lived signed URLs for audio transfer.
- Keep provider credentials server-side. Never expose GPU endpoint URLs with bearer credentials to the browser.
- Use explicit retention TTLs and deletion propagation to object storage and provider-side storage.
- Fail closed when the GPU provider or model is not configured. Never return synthetic/demo audio as a successful inference.

### GPU inference service
- Python service with a pinned CUDA/PyTorch runtime and reproducible model revisions.
- Separate enrollment, inference, job-status and deletion operations.
- Keep model weights on provider-side persistent storage/cache; do not ship them to mobile.
- Isolate jobs and temporary audio; avoid logging lyrics, audio, tokens or signed URLs.
- Return a dry vocal WAV only. No backing music is permitted in this phase.

## Proposed API contract

All routes are authenticated and owner-scoped. The names below are a contract, not claims that these routes are already deployed.

- `POST /api/v1/voice/enrollments`: multipart audio + consent; returns `enrollmentId`, status and expiry/retention metadata.
- `GET /api/v1/voice/enrollments/:id`: owner-scoped enrollment state.
- `DELETE /api/v1/voice/enrollments/:id`: revoke and delete the voice representation and retained source audio.
- `POST /api/v1/singing/jobs`: `{ enrollmentId, lyrics, language: "fa", melody: { midiOrNotes, tempo, meter } }`; returns `jobId`.
- `GET /api/v1/singing/jobs/:id`: queued/running/succeeded/failed state and progress.
- `GET /api/v1/singing/jobs/:id/audio`: short-lived authorized WAV download after success.
- `DELETE /api/v1/singing/jobs/:id`: cancel if possible and delete job artifacts.

Suggested job states: `queued`, `preprocessing`, `synthesizing`, `postprocessing`, `succeeded`, `failed`, `cancelled`, `expired`.

## Model selection and Persian acceptance gate

Do not select a model solely because its README says "singing". Before production selection, verify:

- commercial-use license for code, weights, training data and derivative voice representations;
- whether the model accepts a speaking sample or requires a singing reference;
- Persian/Farsi phoneme and grapheme coverage, including colloquial forms, نیم‌فاصله, ی/ک normalization and Arabic loanwords;
- controllable note/MIDI or F0 conditioning and reliable lyric-to-note alignment;
- GPU VRAM, cold-start, throughput, queue support and persistent model caching;
- privacy, deletion and data-retention terms of the hosting provider.

SoulX-Singer is a candidate for controlled singing synthesis/voice conversion, but its documented language coverage does not establish Persian support. Its SVC path expects singing audio and must not be represented as direct speech-to-singing. Persian quality must pass a real listening test before the model is approved.

## Release gates

1. **Security gate:** account identity, owner-scoped authorization, consent, rate limiting, private storage and deletion verified.
2. **Model gate:** Persian test set passes pronunciation, intelligibility, note adherence and voice-similarity review.
3. **Cost gate:** provider, GPU class, storage, egress, concurrency and budget are explicitly approved by the owner. No paid provider is activated without approval.
4. **Reliability gate:** real end-to-end job, timeout/retry behavior, failed-job cleanup and mobile-browser playback verified.
5. **Product gate:** vocal-only output confirmed by listening and waveform inspection; no music or accompaniment.

## Current blockers

- The RVC GPU provider is deployed and CUDA is verified, but its private model repository has no trained .pth checkpoint, .index file, or authorized training dataset.
- RVC is source-singing voice conversion; it does not satisfy Persian lyrics-to-singing or speech-to-singing.
- No Persian speech-to-singing model or production endpoint is deployed, and Persian singing synthesis has not passed an end-to-end quality test.
- The reviewed application paths do not yet provide a complete owner-scoped voice-enrollment/job system with consent, retention, deletion, and abuse controls.

Until these blockers are resolved, the app must describe the feature as unavailable/in development and must not upload private voice samples to an unverified endpoint.
