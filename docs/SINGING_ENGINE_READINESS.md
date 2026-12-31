# Singing engine readiness and provider decision

## Current deployment status — 2026-12-31

A separate RVC singing-to-singing voice-conversion provider is deployed at the private Hugging Face Space. The deployment workflow, private-token synchronization, authenticated model catalog, and a real ZeroGPU/CUDA allocation were previously verified. The GPU probe reported CUDA available on an NVIDIA RTX PRO 6000 Blackwell Server Edition MIG 2g.48gb.

The Rayan PersianSinging training run reached epoch 200. The final local Generator/Discriminator checkpoint pair for epoch 200 was verified in the training environment, according to the training completion output and the project owner's confirmation. This confirms training completion, not publication of the inference model.

The final inference release is still pending: the exported root-level `.pth` inference checkpoint and its matching `.index` have not been independently verified in the private model repository or in the Space's authenticated model catalog. The model repository has a Hugging Face storage-quota/history issue. Do not mark RVC inference as ready until both files are privately published and the Space catalog reports the matching model. The training dataset is stored separately in the private `Artistrayan/rayan-stereo-dataset` repository; it is not expected to appear in the model repository.

The RVC health check now distinguishes resumable G/D optimizer checkpoints from deployable inference weight/index pairs and checks the separate dataset repository. A successful infrastructure health check alone is not proof of inference readiness.

This RVC provider is not the Persian lyrics-to-singing engine described by the API contract below. It converts an existing singing performance into a trained target voice; it does not generate singing from text, create melody, or convert ordinary speech into singing. The Persian speech-to-singing API and model remain unimplemented/research-only. Do not mark the product's Persian singing synthesis as ready.

## Current API contract

The Cloudflare Worker is the private control plane. The separate Persian speech-to-singing provider must implement:
- `POST /v1/voice/enrollments` (multipart audio + explicit consent)
- `GET|DELETE /v1/voice/enrollments/{id}`
- `POST /v1/singing/jobs` (Persian lyrics, MIDI-derived note events, lead-vocal-only output)
- `GET|DELETE /v1/singing/jobs/{id}`
- `GET /v1/singing/jobs/{id}/audio` (WAV)

Worker-to-provider authentication uses a separate bearer secret. Client personal access never reaches the provider.

## Model evaluation: SoulX-Singer

SoulX-Singer is Apache-2.0 and supports score/MIDI-conditioned singing synthesis, but its official phone set contains only `en`, `zh`, and `yue` token families. Its preprocessing path also selects Mandarin, English, or Cantonese ASR. Persian is therefore **not supported by the released phoneme inventory/preprocessing path** and must not be enabled by mapping Persian characters to unknown tokens.

Its official SVS pipeline consumes a singing reference WAV plus reference metadata and target metadata. A plain spoken voice sample is not proven to be a valid prompt. The separate SVC path consumes source singing audio; it is not text-to-singing from speech.

## Free GPU provider constraints

- Hugging Face ZeroGPU: the RVC provider is configured and a real CUDA allocation has been verified. The free quota is limited (the current health workflow deliberately probes only on explicit request), so this is suitable for bounded experiments/inference, not a reliable always-on API.
- Kaggle: free GPU notebooks have weekly quota and session limits. They are suitable for on-demand experiments/batch evaluation, not a persistent public API.

No paid GPU, trial billing, or auto-billed credits may be enabled.

## Acceptance gates before enabling inference

1. A real GPU worker loads the exact pinned model and reports GPU/model health.
2. Persian phonemization maps into a model-supported phoneme inventory; unknown-token rate is measured and rejected above threshold.
3. Speech-only enrollment is tested. If the selected model requires a singing reference, the UI must request singing audio or a distinct speech-to-singing adaptation model must be trained.
4. A Persian test suite covers isolated consonants/vowels, connected words, ezafe, colloquial forms, long vowels, and consonant clusters.
5. Audio output is verified as a single dry lead vocal WAV, with no accompaniment.
6. User data is owner-scoped, encrypted in transit, short-lived by default, and deletable.

Until these gates pass, `inferenceReady` remains false and the app must not claim Persian synthesis is operational.


## Additional Persian speech-to-singing research

- `mehdi-hf/pocket-tts-farsi-v2` is a Persian speech TTS model with short-prompt voice cloning, but it is licensed CC-BY-NC-4.0 and produces speech, not singing. It requires the paired Persian phonemizer and its documented fork/config; direct Persian-script input is explicitly invalid. It is not a singing engine and must not be presented as one.
- GTSinger includes paired speech and singing data plus speech-to-singing benchmarks (AlignSTS / StyleSinger), but its nine released languages are Chinese, English, Japanese, Korean, Russian, Spanish, French, German, and Italian—not Persian. A Persian system would require a separately licensed Persian paired speech/singing corpus and training or adaptation; simply changing the language label is not sufficient.
- Public Persian RVC checkpoints exist, but they represent trained singer identities rather than a model personalized to this user's speech. RVC is voice conversion, not text-to-singing, and it still needs a suitable Persian singing source.

## Preferred research direction

Keep the product contract as Persian lyrics + explicit melody/score + the user's own short speech reference → dry vocal-only WAV. Evaluate a Persian speech-to-singing model trained/adapted from paired speech/singing data, or a staged Persian speech-voice-clone + singing conversion pipeline. Do not select SoulX-Singer as the Persian production engine unless a real Persian phoneme frontend and quality evaluation are added. Do not use non-commercial checkpoints if the project later becomes commercial.


## Detailed AlignSTS evaluation

See [`ALIGNSTS_PERSIAN_EVALUATION.md`](./ALIGNSTS_PERSIAN_EVALUATION.md) for the implementation-level review of AlignSTS, its inference prerequisites, dataset licensing constraints, Persian paired-data requirements, and the staged adaptation plan. AlignSTS is a research candidate only; the released Chinese-oriented F0/duration/vocoder configuration is not Persian-ready.


## Persian G2P service implementation

A separately deployable CPU service now lives in `services/persian-phonemizer`. It invokes the real eSpeak NG `fa` voice with IPA output, returns per-word phoneme drafts, preserves punctuation, and is protected by a service bearer token. The Cloudflare Worker exposes the private `POST /api/v1/singing/phonemize` route and forwards only the server-side provider credential. This CPU service uses its own `PERSIAN_PHONEMIZER_URL` and `PERSIAN_PHONEMIZER_SERVICE_TOKEN` Worker secrets; the service receives the matching `RAYAN_PHONEMIZER_TOKEN`. These are separate from `SINGING_GPU_URL` and `SINGING_GPU_SERVICE_TOKEN`, so installing the phonemizer does not falsely mark the singing GPU as ready. The browser never receives either provider secret.

Important limits are explicit in the API response: `status=draft_requires_review` and `syllableSegmentation=false`. eSpeak NG is a general-purpose G2P frontend; Persian short vowels are often absent from ordinary spelling, so the generated IPA must be reviewed by a fluent speaker. It is not a Persian singing model and does not create note-level syllable alignment. The next alignment stage must consume reviewed phoneme/syllable annotations rather than infer them from letters.

The service uses eSpeak NG, which is GPL-3.0-or-later. Keep it as a separate service and include the corresponding license/source notices when distributing the service image or modified eSpeak NG components. Review the license before bundling it into any proprietary client or distributing binaries. See the [upstream project](https://github.com/espeak-ng/espeak-ng) and [license](https://github.com/espeak-ng/espeak-ng/blob/master/COPYING).


### Note-to-syllable alignment behavior

MIDI import intentionally leaves note lyric slots blank. It must not assign one whole word to each MIDI note: Persian words may span multiple notes, and one syllable may be sustained across several notes. The Singing Lab therefore accepts a user-reviewed syllable sequence in performance order, checks that its item count exactly matches the imported note count, and only then applies the sequence. For melisma, repeat the same syllable for each note it spans. The individual note lyric fields remain editable afterward. Editing the source lyrics invalidates the IPA draft and previous note assignments.

The eSpeak NG result is a per-word pronunciation draft. The UI allows manual IPA correction, but does not claim that word-level IPA is a syllabifier or that a machine has verified the lyric-to-note alignment.


### On-demand browser G2P fallback

The Singing Lab now has a no-host fallback using `@spelling-creator/spellophone@0.2.1`, a TypeScript eSpeak NG WebAssembly build. It is dynamically imported only when the user requests pronunciation analysis. The browser loads the eSpeak core and only the Persian (`fa`) dictionary from the pinned jsDelivr package endpoint; it does not download all language dictionaries or place a multi-gigabyte model in the APK. When the private phonemizer service is configured, the Worker route remains preferred; otherwise the local WASM engine is used. No audio or voice sample is sent to this G2P path.

The package and underlying eSpeak NG are GPL-3.0-or-later. The full license text is included at `licenses/SPELLOPHONE-GPL-3.0.txt`. Preserve this notice and the corresponding source/license obligations in any distributed build. The WASM engine is only a lightweight text-to-phoneme frontend; it does not synthesize singing, create syllable boundaries, or replace the cloud singing model.
