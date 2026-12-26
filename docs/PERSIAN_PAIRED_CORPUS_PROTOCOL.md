# Persian paired speech/singing corpus protocol

## Purpose

This is the data contract for the Persian speech-to-singing research pipeline. It is not a request to upload recordings yet. Recording UI and training jobs must be implemented only after the storage, consent, deletion, and data-provenance checks are in place.

## Minimum paired unit

Each training unit is one spoken take and one sung take by the same consenting speaker, using the exact same normalized Persian text. A speech-only voice sample may condition speaker identity, but it does not provide the paired acoustic evidence needed to learn singing duration, F0, vibrato, sustained vowels, and phrase timing.

Required fields for an accepted training pair:
- `pair_id`: cryptographically random UUID, not derived from user identity.
- `speaker_id`: opaque owner-scoped identifier; never an email, account ID, or device ID. A local capture manifest may use a temporary random speaker label, but production ingestion must replace it with a stable owner-scoped pseudonymous ID.
- `language`: fixed to `fa-IR` for this corpus.
- `text_original` and `text_normalized`: retain both forms for auditability.
- Separate `speech_audio` and `singing_audio` references to dry vocal assets.
- For each asset: `sample_rate_hz`, `channels`, `codec`, `duration_ms`, and measured peak/RMS.
- `consent_version`, `consented_at`, `purpose`, and `retention_expires_at`.
- `alignment_status`: pending, reviewed, accepted, rejected.
- `annotation_version`: versioned phone inventory and alignment toolchain.
- `rights_basis`: self-recorded or explicit documented permission.

The current downloadable browser manifest is an intake-side draft, not an accepted training record. It contains separate recording metadata, a temporary random `speaker_id`, consent timestamp/version, and `processing.upload = not_performed` / `processing.training = not_performed`. It records that the same prompt text was presented for both takes, but it does not verify that the speaker actually spoke or sang those exact words; transcript verification remains a human/ASR review task. It does not yet include a retention deadline or server-owned speaker identity. Do not treat it as eligible for training until ingestion validates and enriches those fields.

## Recording protocol

1. Record spoken and sung takes in the same quiet room, with the same microphone distance and gain.
2. Keep the voice dry: no backing track, reverb, pitch correction, noise gate, or mastering.
3. Speak naturally in the first take; sing the exact same words in the second take.
4. Do not force a melody during speech. Melody and sung F0 are annotated from the sung take or score.
5. Reject clipping, severe noise, overlapping speakers, accompaniment leakage, and mismatched text.
6. Keep each take short and repeatable; store the original source losslessly where possible.
7. Do not retain raw samples indefinitely. Deletion of a pair must remove audio, derived features, alignments, and training-cache copies associated with it.

## Data quality gates

- speech/singing text must match after approved Persian normalization;
- audio must be non-empty, mono after controlled conversion, and have a supported sample rate;
- peak clipping and silence ratios must be measured;
- speech and singing duration must be within configured limits;
- alignment confidence must be recorded; low-confidence segments require manual review;
- split train/validation/test by speaker, never by random clips, to prevent speaker leakage.

## Automated capture quality gates

The browser capture flow applies deterministic pre-ingestion checks to each decoded take and records the measurements in the downloadable manifest. Current thresholds are:

- duration: 1,000–30,000 ms;
- decoded sample rate: 16–96 kHz;
- channel count: exactly one;
- non-empty signal and RMS >= 0.003;
- clipped-sample ratio (absolute amplitude >= 0.999): <= 0.1%;
- silence ratio (absolute amplitude < 0.01): <= 65%.

A failed measurement marks the pair as rejected by automated measurement checks; it does not silently repair, normalize, denoise, resample, or discard the original audio. Passing all measurements is only a technical pre-screen. Human listening review, text/phoneme alignment, pronunciation review, and consent/retention validation remain mandatory before training.

## Prohibited shortcuts

- Do not use evaluation-only or research-only audio as training data.
- Do not use public recordings or another person's voice without explicit training and synthesis permission.
- Do not label ordinary speech as singing or fabricate F0/duration labels.
- Do not train on music mixtures as if they were isolated vocal stems.
- Do not upload data to a free notebook/provider without checking its retention, visibility, and deletion controls.

## Example manifest (schema illustration only)

```json
{
  "schema_version": "1.0.0",
  "pair_id": "UUID",
  "speaker_id": "opaque-owner-scoped-id",
  "language": "fa-IR",
  "text_original": "متن اصلی",
  "text_normalized": "متن نرمال‌شده",
  "speech_audio": "relative/path/speech.wav",
  "singing_audio": "relative/path/singing.wav",
  "audio": {
    "sample_rate_hz": 48000,
    "channels": 1,
    "codec": "pcm_s16le"
  },
  "consent": {
    "version": "1",
    "purpose": "personal-speech-to-singing-research",
    "consented_at": "ISO-8601",
    "retention_expires_at": "ISO-8601"
  },
  "alignment": {
    "status": "pending",
    "annotation_version": "fa-phone-inventory-v1"
  },
  "rights_basis": "self-recorded"
}
```

The example is a schema illustration, not a real recording or a training sample.
