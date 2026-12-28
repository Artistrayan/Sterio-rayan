import io
import json
import os
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
import uuid
from pathlib import Path
from typing import Optional

import gradio as gr
import spaces
import soundfile as sf
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from huggingface_hub import CommitOperationAdd, HfApi, snapshot_download
from infer_rvc_python import BaseLoader

MODEL_REPO = os.environ.get("RVC_MODEL_REPO", "").strip()
DATASET_REPO = os.environ.get("RVC_DATASET_REPO", "").strip()
HF_TOKEN = os.environ.get("HF_TOKEN", "").strip()
MODEL_ROOT = Path("/tmp/rayan-rvc-models")
MAX_INPUT = 30 * 1024 * 1024
MAX_OUTPUT = 80 * 1024 * 1024
MODEL_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$")
F0_MAP = {"rmvpe": "rmvpe+", "harvest": "harvest", "crepe": "crepe"}
_LOCK = threading.Lock()
_MODELS = {}
_LOADER = None
_CATALOG_ERROR = None


def _load_catalog():
    global _MODELS, _CATALOG_ERROR
    _MODELS = {}
    _CATALOG_ERROR = None
    if not MODEL_REPO:
        _CATALOG_ERROR = "ModelRepositoryNotConfigured"
        return
    try:
        MODEL_ROOT.mkdir(parents=True, exist_ok=True)
        for pattern in ("*.pth", "*.index"):
            for stale_file in MODEL_ROOT.rglob(pattern):
                if stale_file.is_file():
                    stale_file.unlink()
        snapshot_download(
            repo_id=MODEL_REPO,
            repo_type="model",
            token=HF_TOKEN or None,
            local_dir=str(MODEL_ROOT),
            allow_patterns=["*.pth", "*.index"],
        )
        indexes = [path for path in MODEL_ROOT.rglob("*.index") if path.is_file() and path.stat().st_size > 0]
        found = {}
        for model_path in MODEL_ROOT.rglob("*.pth"):
            if not model_path.is_file() or model_path.stat().st_size < 1024 * 1024:
                continue
            model_id = model_path.stem
            if not MODEL_ID_RE.fullmatch(model_id):
                continue
            index_path = model_path.with_suffix(".index")
            if not index_path.is_file() and len(indexes) == 1:
                index_path = indexes[0]
            found[model_id] = {
                "id": model_id,
                "name": model_id.replace("_", " "),
                "language": "fa",
                "model": model_path,
                "index": index_path if index_path.is_file() else None,
            }
        _MODELS = found
    except Exception as exc:
        _MODELS = {}
        _CATALOG_ERROR = type(exc).__name__


def _authorized(authorization: Optional[str]):
    # A private Space is protected by Hugging Face itself; the same read token
    # is checked again here so the API cannot be called through an alternate route.
    if len(HF_TOKEN) < 32:
        raise HTTPException(503, "HF_TOKEN is not configured.")
    supplied = authorization or ""
    expected = "Bearer " + HF_TOKEN
    if not secrets.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(401, "Unauthorized")


def _loader():
    global _LOADER
    if _LOADER is None:
        _LOADER = BaseLoader(only_cpu=False, hubert_path=None, rmvpe_path=None)
    return _LOADER


@spaces.GPU(duration=180)
def _run_conversion(source_path: str, output_path: str, model_id: str, pitch: int, index_rate: float, f0_method: str):
    model = _MODELS.get(model_id)
    if not model:
        raise ValueError("Selected RVC model is not present in the private model catalog.")
    engine = _loader()
    tag = "rayan_" + uuid.uuid4().hex
    engine.apply_conf(
        tag=tag,
        file_model=str(model["model"]),
        pitch_algo=F0_MAP[f0_method],
        pitch_lvl=pitch,
        file_index=str(model["index"]) if model["index"] else "",
        index_influence=index_rate,
        respiration_median_filtering=3,
        envelope_ratio=0.25,
        consonant_breath_protection=0.33,
    )
    result, sample_rate = engine.generate_from_cache(audio_data=source_path, tag=tag)
    sf.write(output_path, result, sample_rate, format="WAV", subtype="PCM_16")
    return output_path


api = FastAPI(title="Rayan private RVC GPU provider", docs_url=None, redoc_url=None)


@api.on_event("startup")
def startup():
    _load_catalog()


@api.get("/health")
def health():
    return {
        "service": "rayan-rvc-gpu",
        "status": "ok" if _CATALOG_ERROR is None else "degraded",
        "modelCount": len(_MODELS),
        "catalogReady": _CATALOG_ERROR is None,
        "catalogError": _CATALOG_ERROR,
    }


@spaces.GPU(duration=60)
def _probe_gpu():
    import torch
    available = bool(torch.cuda.is_available())
    if not available:
        return {"available": False, "cuda": False, "device": None, "deviceName": None, "memoryBytes": None}
    device_index = torch.cuda.current_device()
    properties = torch.cuda.get_device_properties(device_index)
    return {
        "available": True,
        "cuda": True,
        "device": device_index,
        "deviceName": str(properties.name),
        "memoryBytes": int(properties.total_memory),
    }


@api.get("/v1/rvc/gpu-check")
def gpu_check(authorization: Optional[str] = Header(default=None)):
    _authorized(authorization)
    try:
        result = _probe_gpu()
        return {"service": "rayan-rvc-gpu", "status": "ready" if result["available"] else "unavailable", **result}
    except Exception as exc:
        # Do not expose internal paths, tokens, or full provider tracebacks.
        raise HTTPException(503, "ZeroGPU probe failed: " + type(exc).__name__) from exc


@api.post("/v1/rvc/dataset/pair")
def upload_training_pair(
    speech: UploadFile = File(...),
    singing: UploadFile = File(...),
    transcript: UploadFile = File(...),
    manifest: UploadFile = File(...),
    authorization: Optional[str] = Header(default=None),
):
    _authorized(authorization)
    if not DATASET_REPO:
        raise HTTPException(503, "Private training dataset repository is not configured.")
    speech_bytes = speech.file.read(25 * 1024 * 1024 + 1)
    singing_bytes = singing.file.read(25 * 1024 * 1024 + 1)
    transcript_bytes = transcript.file.read(16 * 1024 + 1)
    manifest_bytes = manifest.file.read(128 * 1024 + 1)
    if not speech_bytes or not singing_bytes or len(speech_bytes) > 25 * 1024 * 1024 or len(singing_bytes) > 25 * 1024 * 1024:
        raise HTTPException(413, "Each WAV take must be non-empty and at most 25 MiB.")
    if not transcript_bytes or len(transcript_bytes) > 16 * 1024:
        raise HTTPException(413, "Transcript must be non-empty and at most 16 KiB.")
    if transcript.content_type not in {"text/plain", "text/plain;charset=utf-8"}:
        raise HTTPException(415, "Transcript must be a UTF-8 plain-text file.")
    if len(manifest_bytes) > 128 * 1024:
        raise HTTPException(413, "Training manifest exceeds the size limit.")
    if speech.content_type not in {"audio/wav", "audio/x-wav"} or singing.content_type not in {"audio/wav", "audio/x-wav"}:
        raise HTTPException(415, "Both recordings must be WAV audio.")
    try:
        manifest_data = json.loads(manifest_bytes.decode("utf-8"))
        if manifest_data.get("schema_version") not in {"1.1.0", "1.2.0"}:
            raise ValueError("Unsupported manifest version")
        transcript_text = transcript_bytes.decode("utf-8").strip()
        if not transcript_text or transcript_text != str(manifest_data.get("text_original", "")).strip():
            raise ValueError("Transcript does not match the original manifest text")
        if manifest_data.get("consent", {}).get("rights_basis") != "self-recorded":
            raise ValueError("Dataset accepts self-recorded voice only")
        if manifest_data.get("pair_quality", {}).get("passed") is not True:
            raise ValueError("Both audio takes must pass the recording quality gate")
        if manifest_data.get("upload_consent", {}).get("confirmed") is not True or manifest_data.get("upload_consent", {}).get("purpose") != "private-rvc-model-training":
            raise ValueError("Explicit private model-training upload consent is required")
        for audio_bytes in (speech_bytes, singing_bytes):
            info = sf.info(io.BytesIO(audio_bytes))
            if info.frames <= 0 or not 16000 <= info.samplerate <= 48000 or info.channels not in {1, 2}:
                raise ValueError("Audio properties outside supported range")
            if info.duration > 1800:
                raise ValueError("Recording exceeds 30 minutes")
    except Exception as exc:
        raise HTTPException(400, "WAV audio or training manifest failed validation.") from exc

    pair_id = uuid.uuid4().hex
    prefix = f"pairs/{pair_id}"
    manifest_data["pair_id"] = pair_id
    manifest_data["processing"] = {
        "upload": "stored_in_private_dataset",
        "training": "not_started",
        "uploaded_at": __import__("datetime").datetime.now(__import__("datetime").timezone.utc).isoformat(),
    }
    manifest_data["recordings"] = manifest_data.get("recordings", {})
    api_client = HfApi(token=HF_TOKEN)
    try:
        api_client.create_commit(
            repo_id=DATASET_REPO,
            repo_type="dataset",
            commit_message=f"Add consented personal RVC training pair {pair_id}",
            operations=[
                CommitOperationAdd(path_in_repo=f"{prefix}/speech.wav", path_or_fileobj=io.BytesIO(speech_bytes)),
                CommitOperationAdd(path_in_repo=f"{prefix}/singing.wav", path_or_fileobj=io.BytesIO(singing_bytes)),
                CommitOperationAdd(path_in_repo=f"{prefix}/transcript.txt", path_or_fileobj=io.BytesIO(transcript_bytes)),
                CommitOperationAdd(path_in_repo=f"{prefix}/manifest.json", path_or_fileobj=io.BytesIO(json.dumps(manifest_data, ensure_ascii=False, indent=2).encode("utf-8"))),
            ],
        )
    except Exception as exc:
        raise HTTPException(502, "Private dataset commit failed: " + type(exc).__name__) from exc
    return {"status": "stored", "pairId": pair_id, "dataset": "private"}


@api.delete("/v1/rvc/dataset/pair/{pair_id}")
def delete_training_pair(pair_id: str, authorization: Optional[str] = Header(default=None)):
    _authorized(authorization)
    if not DATASET_REPO:
        raise HTTPException(503, "Private training dataset repository is not configured.")
    if not re.fullmatch(r"[a-f0-9]{32}", pair_id):
        raise HTTPException(400, "Invalid training pair id.")
    try:
        HfApi(token=HF_TOKEN).delete_folder(
            repo_id=DATASET_REPO,
            repo_type="dataset",
            path_in_repo=f"pairs/{pair_id}",
            commit_message=f"Owner deletion of personal training pair {pair_id}",
        )
    except Exception as exc:
        raise HTTPException(502, "Private dataset deletion failed: " + type(exc).__name__) from exc
    return {"status": "deleted", "pairId": pair_id}


@api.get("/v1/rvc/models")
def models(authorization: Optional[str] = Header(default=None)):
    _authorized(authorization)
    return {"models": [
        {"id": item["id"], "name": item["name"], "language": item["language"],
         "status": "ready", "task": "voice_conversion"}
        for item in _MODELS.values()
    ]}


@api.post("/v1/rvc/convert")
def convert(
    audio: UploadFile = File(...),
    modelId: str = Form(...),
    pitch: int = Form(0),
    indexRate: float = Form(0.75),
    f0Method: str = Form("rmvpe"),
    authorization: Optional[str] = Header(default=None),
):
    _authorized(authorization)
    if not MODEL_ID_RE.fullmatch(modelId) or modelId not in _MODELS:
        raise HTTPException(400, "Unknown model id.")
    if pitch < -12 or pitch > 12:
        raise HTTPException(400, "Pitch is outside the allowed range.")
    if not 0 <= indexRate <= 1:
        raise HTTPException(400, "Index rate is outside the allowed range.")
    if f0Method not in F0_MAP:
        raise HTTPException(400, "Unsupported F0 method.")
    content = audio.file.read(MAX_INPUT + 1)
    if not content or len(content) > MAX_INPUT:
        raise HTTPException(413, "Audio must be non-empty and at most 30 MiB.")
    with tempfile.TemporaryDirectory(prefix="rayan-rvc-") as workdir:
        suffix = Path(audio.filename or "source.wav").suffix.lower()
        if suffix not in {".wav", ".mp3", ".m4a", ".ogg", ".flac"}:
            suffix = ".wav"
        source_path = str(Path(workdir) / ("source" + suffix))
        output_path = str(Path(workdir) / "converted.wav")
        with open(source_path, "wb") as target:
            target.write(content)
        decoded_path = str(Path(workdir) / "source-decoded.wav")
        try:
            decoded = subprocess.run(
                ["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", source_path,
                 "-acodec", "pcm_s16le", "-ar", "40000", decoded_path],
                capture_output=True, timeout=45, check=False,
            )
            if decoded.returncode != 0 or not os.path.isfile(decoded_path):
                raise ValueError("ffmpeg could not decode the uploaded audio")
            sf.info(decoded_path)
        except Exception as exc:
            raise HTTPException(415, "Audio file could not be decoded.") from exc
        try:
            with _LOCK:
                _run_conversion(decoded_path, output_path, modelId, pitch, indexRate, f0Method)
            if not os.path.isfile(output_path) or os.path.getsize(output_path) < 44:
                raise RuntimeError("RVC returned an empty audio file.")
            if os.path.getsize(output_path) > MAX_OUTPUT:
                raise HTTPException(413, "Converted WAV exceeds the output limit.")
            sf.info(output_path)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(500, "RVC inference failed: " + str(exc)[:240]) from exc
        # The response is streamed before TemporaryDirectory cleanup; Starlette opens the file lazily.
        # Copy to a response-owned path and remove it after response completion.
        response_path = str(Path(tempfile.gettempdir()) / ("rayan-rvc-" + uuid.uuid4().hex + ".wav"))
        shutil.copyfile(output_path, response_path)
    return FileResponse(
        response_path,
        media_type="audio/wav",
        filename="rayan-rvc-vocal.wav",
        background=BackgroundTask(os.remove, response_path),
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


with gr.Blocks() as demo:
    gr.Markdown("# Rayan RVC GPU provider")
    gr.Markdown("Private inference service. API access requires the configured bearer token. No source audio is intentionally retained.")
    status = gr.JSON({"modelCount": len(_MODELS), "api": "/v1/rvc/models"})
    demo.load(lambda: {"modelCount": len(_MODELS), "api": "/v1/rvc/models"}, outputs=status)

app = gr.mount_gradio_app(api, demo, path="/")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=7860)
