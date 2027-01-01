# Persian Speech-to-Singing: Engineering Decision

Status: research/implementation gate — no Persian inference model is currently approved as ready.

## Product requirement
Input: the user's ordinary spoken Persian recording plus the Persian lyric transcript.
Output: a Persian lead-vocal-only singing WAV. The engine must infer phrasing, rhythm and melody; a user-supplied MIDI file is not required for the primary flow. An optional melody reference may be offered later. The user's own voice may be retained or converted with the separately managed RVC stage.

## Decision
Do not deploy Vevo2 weights in this product. Vevo2 is the closest unified speech/singing framework and supports speech/singing conversion and editing, but the released weights are CC-BY-NC-ND-4.0. That license is incompatible with adapting/distributing a commercial product model, and Persian support is not documented or verified. Do not treat Qwen tokenization or multilingual claims as proof of Persian singing quality.

Do not select AlignSTS as a ready Persian engine. Its public implementation and checkpoints demonstrate speech-to-singing, but the released recipe/checkpoints are tied to the research dataset/configuration and do not establish Persian phoneme or acoustic coverage. More importantly, the published inference path is conditioned on target pitch/F0; its zero-shot result does not mean it invents a complete melody from ordinary speech without pitch guidance.

SVPT (ACL Findings 2024) is a stronger research candidate than AlignSTS for the voice-preserving STS stage: it uses self-supervised singing pretraining and shows zero-shot speech-to-singing results. However, the paper's own inference diagram still requires speech, a reference audio prompt, and pitch conditioning (tuned F0 or MIDI converted to F0). The reported training corpus is 161.7 hours Mandarin and 18.2 hours English; it does not establish Persian support. The paper describes a separate text-to-semantic translator for text-based singing synthesis, which is not the same as automatic melody planning from the user's spoken performance. No production-ready official Persian checkpoint or complete deployable inference bundle has been verified. Therefore SVPT is a candidate to evaluate/adapt, not an approved production engine.

Do not select TCSinger 2 as a drop-in engine. Its code is MIT and its paper includes speech-to-singing transfer, but the public inference instructions require trained TCSinger 2, VAE, duration predictor, audio encoder and vocoder assets; the repository does not provide a complete ready-to-run pretrained inference bundle. It also requires phoneme/score-aligned input, so it does not by itself meet the no-MIDI, spoken-audio-only flow.

FreeSVC, Seed-VC, SoulX-Singer-SVC and RVC are singing-voice conversion systems. They require an existing singing source and cannot be substituted for ordinary-speech-to-singing generation.

## Required model pipeline
The product needs two distinct inference stages, not just a speech-to-singing checkpoint:
1. **Automatic melody/prosody planner:** use the spoken Persian audio and lyric transcript to infer phrase boundaries, syllable durations, tempo, musical key, and a coherent F0 contour. It must not require MIDI, a sung guide, or manual note-to-syllable alignment.
2. **Speech-to-singing renderer:** preserve linguistic content and speaker identity while rendering the spoken performance into a sung lead vocal conditioned on the planner's F0/rhythm and a consented speaker reference.

This division is a release requirement. A renderer that only accepts F0/MIDI is not sufficient, even if its STS quality is high. The app must not silently invent or substitute a default melody.

## Viable replacement path
Use a staged, trainable Persian STS system rather than falsely labeling a foreign-language checkpoint as Persian-ready:

1. Persian speech frontend: keep the existing eSpeak NG fa G2P only as a draft frontend; add Persian ASR/transcript correction and human-reviewed phoneme/syllable segmentation. Preserve colloquial pronunciations, ezafe, short vowels and melisma.
2. Melody planner: build and evaluate automatic F0/rhythm prediction independently from the singing renderer. It must be tested on spoken Persian poetry with no MIDI or singing reference.
3. Singing renderer: evaluate SVPT and other permissively licensed architectures for adaptation, after verifying source-code, checkpoint, tokenizer, vocoder and training-data licenses separately. Do not assume a paper's availability implies released weights or commercial rights.
4. Voice identity: use the user's consented speech sample for speaker conditioning only if the chosen renderer supports speech references; otherwise collect a separate short singing reference or train a speaker adapter. RVC remains a post-render singing-to-singing timbre conversion stage, not the STS engine.
5. Evaluation: measure Persian lyric intelligibility, phoneme error rate, timing, pitch stability, naturalness, speaker similarity and artifact rate on held-out speakers and lyrics. Keep the API readiness flag false until automated tests and human listening tests pass.

## Data reality and blockers
- Public GTSinger provides paired speech/singing and score annotations for nine languages, but not Persian. It is useful for architecture/pretraining research, not Persian coverage.
- areffarhadi/persian-music-eval provides 2,000 Persian singing clips with transcripts (about 4.25 hours), but it is a research/evaluation set with accompaniment and is not a clean paired speech/singing training corpus. Do not train on it without confirming the license and permissions.
- Large Persian speech corpora (for example Neyshekar or Persian TTS datasets) provide speech, not matching singing performances. They cannot alone teach the speech-to-singing mapping.
- A Persian paired corpus is therefore the critical missing resource. It must contain the same Persian text spoken and sung, with speaker consent, isolated/clean vocals, phoneme/syllable alignment and singing pitch/duration annotations. A small user-recorded pilot can validate the pipeline, but cannot substitute for a diverse training corpus.

## Runtime and cost
Keep inference online; do not bundle multi-gigabyte checkpoints into the Android APK. Use free GPU quotas only for bounded experiments and batch evaluation. Hugging Face ZeroGPU currently provides a free personal-account quota of 5 GPU minutes per day; hosting a personal ZeroGPU Space requires an account in good standing, verified email and account age over 30 days, and ZeroGPU Spaces are Gradio-only. This is suitable for a short proof-of-concept, not a guaranteed always-on production inference service. Do not enable paid GPU, paid trial credits or automatic billing without explicit approval.

The available connected cloud-shell sandbox cannot currently be provisioned on the free account, and this session has no GPU runtime. No model download, GPU inference, or Persian audio quality test has therefore been run in this pass. Do not report these as completed.

## Current implementation state
The repository has a separate speech-to-singing provider contract, owner-scoped Worker proxy, client API methods and a UI entry point. The provider URL/token are not configured, and no Persian model endpoint is deployed. The UI must stay disabled unless the provider reports a verified Persian language, a ready model and a passing inference health check. A successful frontend/Worker build is not evidence of audio generation.

## Release gate
Only mark the feature ready after a real spoken Persian WAV is submitted to a pinned model on an actual GPU, a Persian sung WAV is returned, and the output passes lyric, pitch, audio-format, privacy and deletion tests. Until then the truthful product status is: integration scaffolding present; Persian speech-to-singing engine not yet available.
