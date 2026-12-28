# Kaggle RVC training for Stereo Rayan

This repository contains a Kaggle notebook at `notebooks/rayan-rvc-training.ipynb`. It runs the official Applio RVC training pipeline from a pinned source commit:

- Applio commit: `f3e49f56506e87b3045a140ae20e69c85c761dab`
- Private audio dataset: `Artistrayan/rayan-stereo-dataset`
- Private model output: `Artistrayan/rayan-stereo-voice`
- Training sample rate: 40 kHz
- Training path: preprocess → RMVPE/content feature extraction → RVC training → index generation → validate both artifacts → publish privately.

## Kaggle setup

1. Open the notebook in Kaggle and choose **GPU** as the accelerator. Do not enable paid compute or paid add-ons.
2. In Kaggle Notebook **Add-ons → Secrets**, add `HF_TOKEN`. It must be a Hugging Face write token with access to the private dataset and model repositories. Never put the token in a notebook cell.
3. Run the notebook from top to bottom. It fails closed if no GPU is available, the private dataset is empty, there is insufficient singing audio, or either the checkpoint or index is missing.
4. The notebook uses only `singing.wav` files for RVC training. Speech recordings are not fed into RVC training.
5. After private model publication, the notebook restarts the existing Hugging Face Space and polls its authenticated `/v1/rvc/models` catalog. It stops with an error if the new model is not visible; do not use conversion until catalog verification succeeds.

## Data requirements and privacy

- Recordings remain on the phone until the owner checks the separate upload consent in Stereo Rayan.
- The app converts each pair to mono WAV and sends it with a minimal manifest to the private dataset repository only after separate upload consent. Uploaded pairs are listed in the recorder; deleting a pair removes it from the active dataset revision. Hugging Face commit history may retain earlier file versions, so this is not a guarantee of immediate historical erasure.
- Kaggle working-directory copies and already-trained model weights are separate artifacts; deleting an uploaded pair does not automatically erase those copies or retrain/erase an existing model.
- Aim for 15–30 minutes of varied, clean singing. Each in-app pair is capped at 4 minutes to keep the WAV upload within the free Worker request-size limit; upload several pairs. The notebook blocks training below 8 minutes total singing, which usually means at least two complete pairs. This is a minimum threshold, not a quality guarantee.
- The dataset repository is private. Do not share its access token or notebook output containing secrets.
- The notebook does not automatically enable paid hardware. Kaggle free GPU availability, weekly quota, and session duration are controlled by Kaggle and can change.
- A successful notebook run means the checkpoint and index were produced and uploaded. It does not by itself prove high-quality Persian singing conversion; that requires listening tests in Stereo Rayan.

## Recovery

Kaggle sessions are temporary. Save a notebook version with outputs/checkpoints when you need to preserve work. If training is interrupted before publication, rerun after restoring the required inputs; do not claim a model is ready until both artifacts are present in the private model repository.
