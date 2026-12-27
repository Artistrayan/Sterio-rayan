import json
import os
import sys
import urllib.error
import urllib.request

TOKEN = os.environ.get("HF_TOKEN", "").strip()
MODEL_REPO = "Artistrayan/rayan-stereo-voice"
SPACE_REPO = "Artistrayan/rayan-stereo-rvc"
SPACE_URL = "https://artistrayan-rayan-stereo-rvc.hf.space"


def get_json(url):
    headers = {"Accept": "application/json"}
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    request = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(request, timeout=40) as response:
        return json.load(response)


if len(TOKEN) < 32:
    print("HF_TOKEN is not available to this workflow; private RVC health check was skipped.")
    sys.exit(0)

try:
    model_data = get_json(f"https://huggingface.co/api/models/{MODEL_REPO}?expand%5B%5D=siblings")
except urllib.error.HTTPError as error:
    print(f"Private model repository API returned HTTP {error.code}; verify HF_TOKEN access to {MODEL_REPO}.")
    sys.exit(1)

siblings = model_data.get("siblings", [])
files = [item.get("rfilename", "") for item in siblings]
checkpoints = sorted(name for name in files if name.lower().endswith(".pth"))
indexes = sorted(name for name in files if name.lower().endswith(".index"))
audio_extensions = (".wav", ".flac", ".mp3", ".m4a", ".ogg", ".opus")
audio_dataset_files = [name for name in files if name.lower().endswith(audio_extensions)]
archives = [name for name in files if name.lower().endswith((".zip", ".tar", ".tar.gz", ".tgz"))]
print(f"Private model repository: {MODEL_REPO}")
print(f"RVC checkpoints (.pth): {len(checkpoints)}")
print(f"Index files (.index): {len(indexes)}")
print(f"Raw audio dataset files: {len(audio_dataset_files)}")
print(f"Dataset archives: {len(archives)}")
for name in checkpoints[:20]:
    matching_index = name[:-4] + ".index"
    print(f"  checkpoint: {name} | matching index: {'yes' if matching_index in indexes else 'no'}")

try:
    health = get_json(f"{SPACE_URL}/health")
    print(f"Private GPU Space health: {health.get('status', 'unknown')}")
    print(f"GPU Space modelCount: {health.get('modelCount', 'unknown')}")
    if isinstance(health.get("modelCount"), int) and health["modelCount"] != len(checkpoints):
        print("WARNING: Space modelCount differs from the private repository checkpoint count; verify RVC_MODEL_REPO and Space startup logs.")
except urllib.error.HTTPError as error:
    print(f"Private GPU Space health endpoint returned HTTP {error.code}.")
except Exception as error:
    print(f"Private GPU Space health check failed: {type(error).__name__}: {str(error)[:240]}")

if not checkpoints:
    print("RESULT: No trained .pth checkpoint exists in the configured private model repository. RVC conversion is not inference-ready yet.")
elif not indexes:
    print("RESULT: Checkpoints exist but no .index files were found; inference may work without retrieval indexing, with reduced quality.")
else:
    print("RESULT: Trained checkpoint files are present. Verify Space modelCount and run an authorized end-to-end conversion before marking RVC ready.")
