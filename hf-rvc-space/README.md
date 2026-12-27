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

Private Hugging Face ZeroGPU Space implementing the provider contract used by the Rayan Stereo Cloudflare Worker.

## Required Space secrets

- `HF_TOKEN`: Hugging Face read token with access to this private Space and the private model repository.
- `RVC_MODEL_REPO`: private Hugging Face model repository containing the user's authorized `.pth` checkpoint and optional matching `.index` file.

The private Space requires `Authorization: Bearer <HF_TOKEN>`. The app checks the same token again before returning the model catalog or accepting audio.

## Hardware

Select **ZeroGPU** in Space Settings. Do not select paid GPU hardware or enable credits.

## API

- `GET /health`
- `GET /v1/rvc/models` with `Authorization: Bearer <HF_TOKEN>`
- `POST /v1/rvc/convert` multipart fields: `audio`, `modelId`, `pitch`, `indexRate`, `f0Method`; same bearer token.

The catalog only exposes checkpoints discovered in the configured private model repository. Each checkpoint must be a legitimately trained RVC voice model; an audio recording alone is not a checkpoint.

## Cloudflare Worker secrets

- `RVC_GPU_URL=https://<your-space-subdomain>.hf.space`
- `RVC_GPU_SERVICE_TOKEN=<same HF_TOKEN>`

Never put this token in frontend code, GitHub source files, or chat messages.

## Privacy and limitations

Input and output files are processed in temporary directories. Do not add persistent storage or request logging of audio. The inference function is serialized to avoid sharing mutable RVC model state across concurrent requests. ZeroGPU has a daily free quota and is not an always-on production GPU.

Only use voice checkpoints for which the voice owner has given permission and whose license permits the intended use.
