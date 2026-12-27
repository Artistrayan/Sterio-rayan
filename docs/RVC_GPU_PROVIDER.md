# RVC GPU provider — operational status

Last checked: 2026-12-27.

## Current verified state

- Cloudflare Worker rayan-stereo-ai is deployed; Cloudflare reports version 21 serving 100% of traffic.
- The private Hugging Face Space health endpoint returned status=ok and modelCount=0 in the latest GitHub Actions health run.
- The private model repository contains zero .pth checkpoints, zero .index files, and no training audio assets.
- A real ZeroGPU/CUDA probe succeeded on 2026-12-27: ZeroGPU=true, CUDA=true, NVIDIA RTX PRO 6000 Blackwell Server Edition MIG 2g.48gb. This proves GPU allocation works; it does not prove model inference or conversion works.
- The private Space and Worker now use the same HF_TOKEN, and authenticated model-catalog access has been verified. Voice conversion is still not ready because there is no trained, authorized voice checkpoint or training dataset.

## Architecture

The browser sends a personal access token to the Cloudflare Worker. The Worker authenticates the user and forwards the private Hugging Face bearer token server-side. The token must never be exposed to frontend code, logs, or repository files.

The Space supports:
- GET /health — public liveness and model-catalog status; no secrets are returned.
- GET /v1/rvc/gpu-check — authenticated ZeroGPU/CUDA probe.
- GET /v1/rvc/models — authenticated catalog of real checkpoints.
- POST /v1/rvc/convert — authenticated singing-to-singing voice conversion.

## Model requirements

Upload a legitimately trained RVC .pth checkpoint to the private model repository Artistrayan/rayan-stereo-voice. An optional matching .index improves retrieval; when exactly one index exists it can be associated with the checkpoint automatically. Do not upload source recordings without explicit consent. The repository currently has no training dataset and no trained checkpoint.

The current provider is an inference service, not a training service. ZeroGPU is a short-lived inference allocation and must not be presented as a reliable long-running model-training environment. A real training workflow needs an authorized voice dataset and a free GPU environment capable of sustained training; no paid hardware, credits, or billing may be enabled.

## Free-tier policy

The regular health check does not allocate GPU time. The manual GitHub Actions workflow has an optional probe_gpu=true input that performs one actual GPU/CUDA probe. Use it sparingly to preserve the free daily quota. Never configure a paid GPU fallback.

## Acceptance criteria

Do not mark RVC ready until all are true:
1. Space liveness and model-catalog checks pass.
2. An explicit GPU probe reports CUDA available and identifies a GPU.
3. At least one real authorized checkpoint is loaded and listed.
4. A short Persian singing sample completes a real conversion and returns a valid WAV.
5. The output is listened to and checked for Persian consonant clarity, pitch stability, artifacts, and source-performance preservation.
6. Source and converted audio are not persistently retained.
