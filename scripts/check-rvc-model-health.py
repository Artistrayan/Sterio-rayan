import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import PurePosixPath

TOKEN = os.environ.get("HF_TOKEN", "").strip()
MODEL_REPO = "Artistrayan/rayan-stereo-voice"
DATASET_REPO = "Artistrayan/rayan-stereo-dataset"
SPACE_URL = "https://artistrayan-rayan-stereo-rvc.hf.space"
PROBE_GPU = os.environ.get("RVC_GPU_PROBE", "false").strip().lower() in {"1", "true", "yes"}


def get_json(url):
    headers = {"Accept": "application/json", "Authorization": f"Bearer {TOKEN}"}
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def repo_files(repo_type, repo_id):
    endpoint = "datasets" if repo_type == "dataset" else "models"
    data = get_json(
        f"https://huggingface.co/api/{endpoint}/{repo_id}?expand%5B%5D=siblings"
    )
    return sorted(
        item.get("rfilename", "")
        for item in data.get("siblings", [])
        if item.get("rfilename")
    )


def write_summary(lines):
    report = "\n".join(lines) + "\n"
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as summary:
            summary.write(report)
    workspace = os.environ.get("GITHUB_WORKSPACE", ".")
    with open(os.path.join(workspace, "rvc-health-report.md"), "w", encoding="utf-8") as report_file:
        report_file.write(report)


if len(TOKEN) < 32:
    print("ERROR: HF_TOKEN is missing or invalid; health check cannot authenticate.")
    sys.exit(1)

try:
    model_files = repo_files("model", MODEL_REPO)
except urllib.error.HTTPError as error:
    print(f"ERROR: Private model repository API returned HTTP {error.code}; verify HF_TOKEN access.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: Private model repository check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

try:
    dataset_files = repo_files("dataset", DATASET_REPO)
except urllib.error.HTTPError as error:
    print(f"ERROR: Private dataset repository API returned HTTP {error.code}; verify HF_TOKEN read access.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: Private dataset repository check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

# Training G/D optimizer checkpoints are stored under training-checkpoints/.
# Only root-level exported inference weights with a matching root-level index
# count as deployable RVC models.
root_files = {name for name in model_files if "/" not in name}
weights = {
    PurePosixPath(name).stem: name
    for name in root_files
    if name.lower().endswith(".pth")
    and not PurePosixPath(name).name.startswith(("G_", "D_"))
}
indexes = {
    PurePosixPath(name).stem: name
    for name in root_files
    if name.lower().endswith(".index")
}
model_ids = sorted(set(weights) & set(indexes))
weights_without_index = sorted(set(weights) - set(indexes))
indexes_without_weight = sorted(set(indexes) - set(weights))

training_paths = set(model_files)
training_g = "training-checkpoints/G_2333333.pth" in training_paths
training_d = "training-checkpoints/D_2333333.pth" in training_paths
progress_path = "training-checkpoints/progress.json"
training_progress = None
if progress_path in training_paths:
    try:
        training_progress = get_json(
            f"https://huggingface.co/{MODEL_REPO}/resolve/main/{progress_path}"
        )
    except Exception as error:
        print(f"WARNING: Could not read remote training progress: {type(error).__name__}")

audio_extensions = (".wav", ".flac", ".mp3", ".m4a", ".ogg", ".opus")
dataset_audio = [
    name for name in dataset_files if name.lower().endswith(audio_extensions)
]
dataset_archives = [
    name for name in dataset_files
    if name.lower().endswith((".zip", ".tar", ".tar.gz", ".tgz"))
]

try:
    health = get_json(f"{SPACE_URL}/health")
except urllib.error.HTTPError as error:
    print(f"ERROR: GPU Space health endpoint returned HTTP {error.code}.")
    sys.exit(1)
except Exception as error:
    print(f"ERROR: GPU Space health check failed: {type(error).__name__}: {str(error)[:200]}")
    sys.exit(1)

space_count = health.get("modelCount")
catalog_ready = health.get("catalogReady", False)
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

catalog_models = model_catalog.get("models")
if not isinstance(catalog_models, list):
    print("ERROR: Authenticated RVC model catalog response is malformed.")
    sys.exit(1)

catalog_ids = sorted(
    item.get("id", "") for item in catalog_models
    if isinstance(item, dict) and item.get("id")
)
if catalog_ids != model_ids:
    print("ERROR: Space model IDs do not exactly match private repository inference weight/index pairs.")
    print(f"Repository inference models: {model_ids}")
    print(f"Space catalog models: {catalog_ids}")
    catalog_matches = False
else:
    catalog_matches = True

print(f"Private model repository: {MODEL_REPO}")
print(f"Deployable inference weight/index pairs: {len(model_ids)}")
print(f"Unpaired inference weights: {len(weights_without_index)}")
print(f"Unpaired inference indexes: {len(indexes_without_weight)}")
print(f"Resumable G/D checkpoint pair present: {training_g and training_d}")
if training_progress:
    print(
        "Remote training progress: "
        f"{training_progress.get('completed_epoch', 'unknown')}/"
        f"{training_progress.get('total_epochs', 'unknown')} epochs"
    )
print(f"Private dataset repository: {DATASET_REPO}")
print(f"Dataset audio files: {len(dataset_audio)}")
print(f"Dataset archives: {len(dataset_archives)}")
print(f"GPU Space health: {health.get('status', 'unknown')}")
print(f"GPU Space modelCount: {space_count}")
print(f"GPU Space catalogReady: {catalog_ready}")
print(f"Space catalog matches repository: {catalog_matches}")

if not dataset_audio and not dataset_archives:
    print("WARNING: No audio assets are currently visible in the private dataset repository.")
if not model_ids:
    print("BLOCKED: No root-level inference .pth + matching .index pair is published yet.")
if not (training_g and training_d):
    print("WARNING: The latest resumable G/D training checkpoint pair is not visible in the model repository.")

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

ready = bool(model_ids) and catalog_ready and catalog_matches and space_count == len(model_ids)
lines = [
    "## RVC infrastructure health",
    f"- Space health: **{health.get('status', 'unknown')}**",
    f"- Deployable inference weight/index pairs: **{len(model_ids)}**",
    f"- Remote resumable G/D pair: **{'present' if training_g and training_d else 'not verified'}**",
    f"- Dataset audio assets: **{len(dataset_audio) + len(dataset_archives)}**",
    f"- Space catalog matches private model repo: **{'YES' if catalog_matches else 'NO'}**",
    f"- GPU probe: **{'passed' if gpu_result and gpu_result.get('available') and gpu_result.get('cuda') else 'not run'}**",
    f"- RVC inference catalog ready: **{'YES' if ready else 'NO'}**",
]
if not ready:
    lines.append("- Blocker: publish a validated root-level inference .pth checkpoint and matching .index file, then verify the private Space catalog.")
write_summary(lines)
with open(os.environ.get("GITHUB_OUTPUT", "/dev/null"), "a", encoding="utf-8") as output:
    output.write(f"inference_ready={'true' if ready else 'false'}\n")
print(
    "RESULT: Private RVC inference catalog is ready for an end-to-end conversion test."
    if ready else
    "RESULT: Private RVC infrastructure is reachable, but a complete inference model release is not verified."
)
if not ready:
    sys.exit(2)
