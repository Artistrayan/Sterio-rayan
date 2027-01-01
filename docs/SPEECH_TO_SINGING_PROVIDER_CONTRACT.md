# Spoken Persian to Singing — Provider Contract

Status: **integration boundary implemented; inference provider and Persian model are not deployed or verified.**

## Product behavior

The user records or uploads ordinary spoken Persian poetry. The dedicated model must infer a musical phrase (pitch contour, note durations, rhythm and phrase boundaries) and return a dry sung-vocal WAV. The user must not need to sing, provide MIDI, or manually map syllables to notes.

The spoken sample is the source performance and voice-conditioning input. The submitted Persian lyrics are the transcript reference used to preserve exact words and guide pronunciation. A provider must not claim success by returning the input speech, pitch-shifted speech, silence, generated placeholder audio, or an unrelated song.

## Dedicated provider configuration

Cloudflare Worker secrets/vars:

- `SPEECH_TO_SINGING_URL`: HTTPS base URL of the dedicated inference service.
- `SPEECH_TO_SINGING_SERVICE_TOKEN`: server-to-server bearer token.

These credentials are independent from `SINGING_GPU_URL` / `SINGING_GPU_SERVICE_TOKEN` (MIDI-conditioned singing) and the RVC provider. The browser receives neither provider credential.

## Provider API

The Worker forwards these owner-scoped requests:

- `POST /v1/speech-to-singing/jobs`: multipart `audio`, `lyrics`, `language=fa`, `consent=true`; returns a job object with a stable `jobId`.
- `GET /v1/speech-to-singing/jobs/{jobId}`: queued/running/succeeded/failed state and progress.
- `DELETE /v1/speech-to-singing/jobs/{jobId}`: cancel and delete job artifacts.
- `GET /v1/speech-to-singing/jobs/{jobId}/audio`: dry lead-vocal WAV only.

Provider requests carry `Authorization: Bearer <server token>` and `X-Rayan-Owner-Id`. The personal access token is validated at the Worker and is never forwarded upstream.

## Worker validation

- Audio: WAV, MP3, M4A, WebM or OGG; maximum 20 MiB.
- Lyrics: 1–6000 characters.
- Explicit consent is mandatory.
- Job IDs must be 8–100 URL-safe characters.
- Audio downloads are streamed with an 80 MiB upper bound and WAV content validation.
- The speech-to-singing provider is reported independently; configuring RVC or the MIDI singing provider never marks this feature ready.

## Release gates

Do not set `speechToSingingReady=true` or enable the UI action until all of these pass:

1. The actual Persian model and pinned model revision are identified; code, weights, training data and voice-conditioning licenses are reviewed for commercial use.
2. The model accepts ordinary speech as input and generates singing (not just speech TTS or singing-to-singing conversion).
3. Persian phoneme coverage, colloquial pronunciation, lyric fidelity and syllable timing pass a curated native-speaker test set.
4. Generated melody is musically coherent and stable; no MIDI or manual note-to-syllable mapping is required from the user.
5. The resulting WAV is a real dry sung vocal and is validated by listening, duration, sample rate and waveform checks.
6. Owner isolation, consent, deletion, retention, rate limits, cancellation and failure cleanup are tested.
7. Free-provider quota, cold-start and availability limits are documented. No paid GPU, trial billing or automatic credits may be enabled without explicit approval.

A configured URL only means a provider endpoint exists. It does not prove that a Persian model is loaded or inference is ready.
