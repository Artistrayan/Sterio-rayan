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

This Space implements the private provider contract used by the Rayan Stereo Cloudflare Worker.

## Required Space secrets

- `RVC_API_TOKEN`: random bearer token, at least 32 characters.
- `RVC_MODEL_REPO`: private Hugging Face model repository containing the user's authorized `.pth` checkpoint and optional matching `.index` file.
- `HF_TOKEN`: read token for that private model repository.

## Hardware

Select **ZeroGPU** in Space Settings. Do not select paid GPU hardware or enable credits.

## API

- `GET /health`
- `GET /v1/rvc/models` with `Authorization: Bearer <RVC_API_TOKEN>`
- `POST /v1/rvc/convert` multipart fields: `audio`, `modelId`, `pitch`, `indexRate`, `f0Method`; same bearer token.

The catalog only exposes checkpoints discovered in the configured private model repository. Each checkpoint must be a legitimately trained RVC voice model; an audio recording alone is not a checkpoint.

## Privacy and limitations

Input and output files are processed in temporary directories. Do not add persistent storage or request logging of audio. The inference function is serialized to avoid sharing mutable RVC model state across concurrent requests. ZeroGPU has a daily free quota and is not an always-on production GPU.

Only use voice checkpoints for which the voice owner has given permission and whose license permits the intended use.
