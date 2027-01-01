# Persian Speech-to-Singing: Engineering Decision

Status: research/implementation gate — no Persian inference model is currently approved as ready.

## Product requirement
Input: the user's ordinary spoken Persian recording plus the Persian lyric transcript.
Output: a Persian lead-vocal-only singing WAV. The engine must infer phrasing, rhythm and melody; a user-supplied MIDI file is not required for the primary flow. An optional melody reference may be offered later. The user's own voice may be retained or converted with the separately managed RVC stage.

## Decision
Do not deploy Vevo2 weights in this product. Vevo2 is the closest unified speech/singing framework and supports speech/singing conversion and editing, but the released weights are CC-BY-NC-ND-4.0. That license is incompatible with adapting/distributing a commercial product model, and Persian support is not documented or verified. Do not treat Qwen tokenization or multilingual claims as proof of Persian singing quality.

Do not select AlignSTS as a ready Persian engine. Its public implementation and checkpoints demonstrate speech-to-singing, but its released recipe/checkpoints are tied to the research dataset/configuration and do not establish Persian phoneme or acoustic coverage.

Do not select TCSinger 2 as a drop-in engine. Its code is MIT and its paper includes speech-to-singing transfer, but the public inference instructions require trained TCSinger 2, VAE, duration predictor, audio encoder and vocoder assets; the repository does not provide a complete ready-to-run pretrained inference bundle. It also requires phoneme/score-aligned input, so it does not by itself meet the no-MIDI, spoken-audio-only flow.

FreeSVC, Seed-VC, SoulX-Singer-SVC and RVC are singing-voice conversion systems. They require an existing singing source and cannot be substituted for ordinary-speech-to-singing generation.

## Viable replacement path
Use a staged, trainable Persian STS system rather than falsely labeling a foreign-language checkpoint as Persian-ready:

1. Persian speech frontend: keep the existing eSpeak NG fa G2P only as a draft frontend; add Persian ASR/transcript correction and human-reviewed phoneme/syllable segmentation. Preserve colloquial pronunciations, ezafe, short vowels and melisma.
2. Speech-to-melody planner: infer phrase boundaries, syllable durations, rhythm and a musically coherent F0 contour from the user's spoken performance. The planner must work without MIDI. Expose optional user controls only after automatic inference works.
3. Singing renderer: train/adapt a score/F0-conditioned neural singing renderer on properly licensed Persian singing data. Use a model architecture with a permissive code license (TCSinger-family or another verified Apache/MIT implementation), but do not assume its checkpoints are usable without checking their separate model/data licenses.
4. Voice identity: use the user's consented speech sample for speaker conditioning only if the chosen renderer supports speech references; otherwise collect a separate short singing reference or train a speaker adapter. RVC remains a post-render singing-to-singing timbre conversion stage, not the STS engine.
5. Evaluation: measure Persian lyric intelligibility, phoneme error rate, timing, pitch stability, naturalness, speaker similarity and artifact rate on held-out speakers and lyrics. Keep the API readiness flag false until automated tests and human listening tests pass.

## Data reality and blockers
- Public GTSinger provides paired speech/singing and score annotations for nine languages, but not Persian. It is useful for architecture/pretraining research, not Persian coverage.
- areffarhadi/persian-music-eval provides 2,000 Persian singing clips with transcripts (about 4.25 hours), but it is a research/evaluation set with accompaniment and is not a clean paired speech/singing training corpus. Do not train on it without confirming the license and permissions.
- Large Persian speech corpora (for example Neyshekar or Persian TTS datasets) provide speech, not matching singing performances. They cannot alone teach the speech-to-singing mapping.
- A Persian paired corpus is therefore the critical missing resource. It must contain the same Persian text spoken and sung, with speaker consent, isolated/clean vocals, phoneme/syllable alignment and singing pitch/duration annotations. A small user-recorded pilot can validate the pipeline, but cannot substitute for a diverse training corpus.

## Runtime and cost
Keep inference online; do not bundle multi-gigabyte checkpoints into the Android APK. Use free GPU quotas only for bounded experiments and batch evaluation. They are not a guaranteed always-on production service. Do not enable paid GPU, paid trial credits or automatic billing without explicit approval.

## Current implementation state
The repository has a separate speech-to-singing provider contract, owner-scoped Worker proxy, client API methods and a UI entry point. The provider URL/token are not configured, and no Persian model endpoint is deployed. The UI must stay disabled unless the provider reports a verified Persian language, a ready model and a passing inference health check. A successful frontend/Worker build is not evidence of audio generation.

## Release gate
Only mark the feature ready after a real spoken Persian WAV is submitted to a pinned model on an actual GPU, a Persian sung WAV is returned, and the output passes lyric, pitch, audio-format, privacy and deletion tests. Until then the truthful product status is: integration scaffolding present; Persian speech-to-singing engine not yet available.
