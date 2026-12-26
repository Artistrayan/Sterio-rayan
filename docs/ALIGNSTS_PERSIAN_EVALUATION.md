# Persian speech-to-singing engine evaluation: AlignSTS

## Decision summary

AlignSTS is the strongest research candidate found so far for the required *speech-to-singing* transformation because it explicitly takes speech-side acoustic features and predicts singing. It is not a Persian-ready pretrained engine and must remain an offline research candidate until a Persian dataset, phoneme frontend, speaker-conditioning path, and evaluation pass are available.

Repository: https://github.com/RickyL-2000/AlignSTS  
Paper: https://arxiv.org/abs/2305.04476  
Code license: MIT (verify third-party dependency and checkpoint licenses separately).

## What the implementation actually does

The official README provides pretrained AlignSTS and HiFi-GAN checkpoints and an inference recipe. The released test sample naming and examples are English/Chinese-oriented; the example vocoder checkpoint is explicitly described as Chinese-song. The reference config sets `use_gt_dur: True` and `use_gt_f0: True`, and the HiFi-GAN config is tied to a Chinese-song checkpoint. Therefore, the released inference path is not a drop-in solution for arbitrary Persian speech: it depends on aligned duration and F0 inputs and a compatible singing vocoder.

The GTSinger benchmark repository references AlignSTS for its speech-to-singing benchmark. Its data preparation requires language-specific `phone_set.json`, speaker metadata, and aligned speech/singing metadata. GTSinger contains nine languages but no Persian.

## Dataset and licensing gate

GTSinger provides 80.59 hours of singing and 16.16 hours of paired speech across Chinese, English, Japanese, Korean, Russian, Spanish, French, German, and Italian. Its dataset license is CC BY-NC-SA 4.0, so it is non-commercial and derivative dataset adaptations must follow ShareAlike. The dataset license also contains an additional representation/indemnification clause referring to M4Singer audio. Do not silently use it as a product-training corpus. Any experimental use must be reviewed against the full dataset terms and provenance; do not redistribute trained weights or derived data without a license review.

The public Persian-Music evaluation set contains 2,000 Persian singing clips (4.25 hours) with accompaniment and transcripts and is labeled `research-evaluation`. It is an ASR evaluation set, not a clean paired speech/singing training corpus. It must not be repurposed for training or voice cloning without explicit permission from its rights holder.

## Required Persian data

A viable Persian adaptation needs consented, paired speech and singing from the same speaker, with:
- identical Persian text in spoken and sung takes;
- clean, dry, isolated vocal recordings (no accompaniment);
- phoneme-level alignment and word boundaries;
- sung F0/voicing and note/duration annotations;
- consistent sample rate and recording conditions;
- explicit rights covering model training and generated voice use.

For a personal prototype, the user's own recordings can supply the speaker-specific paired material, but a single ordinary spoken sample alone is not enough to teach the model Persian singing alignment, melody, and sustained-vowel behavior. A short spoken enrollment can condition speaker identity only after a compatible model has learned the Persian speech-to-singing mapping.

## Engineering sequence

1. **Dataset feasibility:** inspect only datasets with explicit training permissions; reject research-evaluation-only audio for training.
2. **Persian front end:** implement Persian text normalization, number/date expansion, G2P/phonemization, ezafe handling, colloquial forms, and a stable phone inventory.
3. **Alignment:** produce and manually audit phoneme/word alignments for paired Persian speech and singing.
4. **Acoustic adaptation:** adapt AlignSTS or a successor with Persian paired data; do not simply relabel another language's phones.
5. **Melody control:** ensure F0 and note durations come from the user's score/MIDI path rather than relying on unavailable ground-truth singing annotations at inference.
6. **Vocoder:** train/adapt or select a vocoder with a compatible Persian singing domain; do not use the Chinese-song checkpoint as if it were Persian-ready.
7. **Speaker identity:** test whether speech-only enrollment preserves timbre during singing. If not, require a separate consented sung enrollment sample or speaker adaptation.
8. **Acceptance tests:** intelligible Persian consonants/vowels, ezafe and connected speech, stable pitch, phrase timing, no accompaniment leakage, dry lead-vocal WAV, and speaker similarity evaluated blind.
9. **Deployment:** package the proven inference pipeline behind the existing private Worker contract; use ephemeral free GPU batch sessions only while available. No public/persistent GPU API or paid GPU is to be enabled without explicit approval.

## Current decision

- AlignSTS: **research candidate**, not production-ready.
- GTSinger: useful benchmark/reference data, but non-commercial and non-Persian; not an automatic training-data choice.
- Persian-Music: evaluation-only singing ASR set; not a training corpus.
- Persian inference remains disabled until the gates above pass.
- Output contract remains **one dry lead vocal WAV, no instrumental or backing track**.
