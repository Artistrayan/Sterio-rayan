import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ.get("HF_TOKEN", "").strip()
MODEL_REPO = "Artistrayan/rayan-stereo-voice"
SPACE_URL = "https://artistrayan-rayan-stereo-rvc.hf.space"
PROBE_GPU = os.environ.get("RVC_GPU_PROBE", "false").strip().lower() in {"1", "true", "yes"}


def get_json(url):
    headers = {"Accept": "application/json", "Authorization": f"Bearer {TOKEN}"}
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def write_summary(lines):
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write("\n".join(lines) + "\n")


if len(TOKEN) < 32:
    print("ERROR: HF_TOKEN is missing or invalid; health check cannot authenticate.")
    sys.exit(1)

try:
    model_data = get_json(f"https://huggingface.co/api/models/{MODEL_REPO}?expand%5B%5D=siblings")
except urllib.error.HTTPError as error:
    print(f"ERROR: Private model repository API returned HTTP {error.code}; verify HF_TOKEN access.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: Private model repository check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

siblings = model_data.get("siblings", [])
files = [item.get("rfilename", "") for item in siblings]
checkpoints = sorted(name for name in files if name.lower().endswith(".pth"))
indexes = sorted(name for name in files if name.lower().endswith(".index"))
audio_extensions = (".wav", ".flac", ".mp3", ".m4a", ".ogg", ".opus")
audio_dataset_files = [name for name in files if name.lower().endswith(audio_extensions)]
archives = [name for name in files if name.lower().endswith((".zip", ".tar", ".tar.gz", ".tgz"))]

try:
    health = get_json(f"{SPACE_URL}/health")
except urllib.error.HTTPError as error:
    print(f"ERROR: GPU Space health endpoint returned HTTP {error.code}.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: GPU Space health check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

space_count = health.get("modelCount")
catalog_ready = health.get("catalogReady", True)
if health.get("status") != "ok" or not catalog_ready:
    print(f"ERROR: GPU Space catalog is unhealthy ({health.get('catalogError') or 'unknown reason'}).")
    sys.exit(1)

try:
    model_catalog = get_json(f"{SPACE_URL}/v1/rvc/models")
except urllib.error.HTTPError as error:
    print(f"ERROR: Authenticated RVC model catalog returned HTTP {error.code}; verify the Space HF_TOKEN.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: Authenticated RVC model catalog check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

if not isinstance(model_catalog.get("models"), list):
    print("ERROR: Authenticated RVC model catalog response is malformed.")
    sys.exit(1)
if len(model_catalog["models"]) != space_count:
    print("ERROR: Authenticated model catalog count differs from /health.")
    sys.exit(1)
print(f"Private model repository: {MODEL_REPO}")
print(f"RVC checkpoints (.pth): {len(checkpoints)}")
print(f"Index files (.index): {len(indexes)}")
print(f"Raw audio dataset files: {len(audio_dataset_files)}")
print(f"Dataset archives: {len(archives)}")
print(f"GPU Space health: {health.get('status', 'unknown')}")
print(f"GPU Space modelCount: {space_count}")
print(f"GPU Space catalogReady: {catalog_ready}")

if not isinstance(space_count, int) or space_count != len(checkpoints):
    print("WARNING: Space model catalog count differs from the private repository checkpoint count.")
if not checkpoints:
    print("BLOCKED: No trained .pth checkpoint exists. Conversion cannot be inference-ready.")
if not audio_dataset_files and not archives:
    print("BLOCKED: No training audio dataset exists in the private model repository.")

gpu_result = None
if PROBE_GPU:
    try:
        gpu_result = get_json(f"{SPACE_URL}/v1/rvc/gpu-check")
        print(f"ZeroGPU available: {gpu_result.get('available')}")
        print(f"CUDA available: {gpu_result.get('cuda')}")
        print(f"GPU device: {gpu_result.get('deviceName') or 'none'}")
        if not gpu_result.get("available") or not gpu_result.get("cuda"):
            raise RuntimeError("ZeroGPU endpoint responded but CUDA is unavailable.")
    except Exception as error:
        print(f"ERROR: Explicit ZeroGPU probe failed: {type(error).__name__}: {str(error)[:200]}")
        sys.exit(1)
else:
    print("ZeroGPU probe skipped to preserve the free daily GPU quota. Run manually with probe_gpu=true.")

ready = bool(checkpoints) and isinstance(space_count, int) and space_count == len(checkpoints) and catalog_ready
lines = [
    "## RVC infrastructure health",
    f"- Space health: **{health.get('status', 'unknown')}**",
    f"- Trained checkpoints: **{len(checkpoints)}**",
    f"- Index files: **{len(indexes)}**",
    f"- Training audio assets: **{len(audio_dataset_files) + len(archives)}**",
    f"- GPU probe: **{'passed' if gpu_result and gpu_result.get('available') and gpu_result.get('cuda') else 'not run'}**",
    f"- Voice conversion ready: **{'YES' if ready else 'NO'}**",
]
if not ready:
    lines.append("- Blocker: a real trained .pth checkpoint must be created from authorized voice recordings and uploaded to the private model repository.")
write_summary(lines)
with open(os.environ.get("GITHUB_OUTPUT", "/dev/null"), "a", encoding="utf-8") as output:
    output.write(f"inference_ready={'true' if ready else 'false'}\n")
print(f"RESULT: {'RVC model catalog is ready for an end-to-end conversion test.' if ready else 'Infrastructure is reachable, but RVC conversion is not ready.'}")
