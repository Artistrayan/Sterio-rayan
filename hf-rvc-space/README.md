---
title: Rayan RVC GPU Provider
emoji: 🎙️
colorFrom: yellow
colorTo: purple
sdk: gradio
sdk_version: 5.44.1
python_version: 3.10.13
app_file: app.py
pinned: false
---

# Rayan RVC GPU provider

Private inference API for Rayan Stereo. This Space hosts private inference and consent-gated dataset intake. Model training runs separately on the owner's Kaggle GPU notebook; this Space does not train models or generate singing from text.

## Required Space secrets

- HF_TOKEN: read token with access to this Space and the private model repository.
- RVC_MODEL_REPO: private model repository containing authorized trained RVC .pth weights.

The private API requires Authorization: Bearer <HF_TOKEN>. Never put this token in frontend code or public files.

## Hardware

Use Hugging Face ZeroGPU only. Do not enable paid hardware, credits, or billing. A real authenticated ZeroGPU probe was verified on 2026-12-27 and reported CUDA available on an NVIDIA RTX PRO 6000 Blackwell Server Edition MIG 2g.48gb. A healthy GPU does not mean a trained voice model is available.

## API

- GET /health — liveness and model-catalog state.
- GET /v1/rvc/gpu-check — authenticated CUDA/ZeroGPU probe.
- GET /v1/rvc/models — authenticated catalog of actual .pth checkpoints.
- POST /v1/rvc/convert — authenticated audio conversion; multipart fields: audio, modelId, pitch, indexRate, f0Method.
- POST /v1/rvc/dataset/pair — authenticated intake of a speech/ singing WAV pair and manifest; requires a separate training-upload consent recorded in the manifest.

A checkpoint must be a legitimately trained RVC model. An audio recording is not a checkpoint. Only use voice models with documented permission and compatible licenses.

## Privacy

Audio is processed in temporary directories. Do not add persistent audio storage or request-body logging. The inference function is serialized to avoid sharing mutable model state across concurrent requests. ZeroGPU has a limited free quota and is not an always-on production GPU.

## Current readiness

The GPU and authenticated API are operational. The model repository may remain empty until the owner records and explicitly uploads enough singing audio, runs the Kaggle training notebook, and publishes a validated .pth checkpoint plus matching .index file.
