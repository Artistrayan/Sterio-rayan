import hmac
import os
from typing import Optional

import gradio as gr
import spaces
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import JSONResponse

HF_TOKEN = os.environ.get("HF_TOKEN", "").strip()

def _authorize(authorization: Optional[str]) -> None:
    if len(HF_TOKEN) < 32:
        raise HTTPException(status_code=503, detail="Private Space API credential is not configured.")
    expected = "Bearer " + HF_TOKEN
    if not hmac.compare_digest((authorization or "").encode(), expected.encode()):
        raise HTTPException(status_code=401, detail="Unauthorized")


@spaces.GPU(duration=30)
def run_gpu_probe():
    import torch

    available = bool(torch.cuda.is_available())
    if not available:
        return {
            "available": False,
            "cuda": False,
            "device": None,
            "deviceName": None,
            "memoryBytes": None,
            "diagnostic": "ZeroGPU allocation completed but CUDA is unavailable.",
        }

    device_index = torch.cuda.current_device()
    properties = torch.cuda.get_device_properties(device_index)
    return {
        "available": True,
        "cuda": True,
        "device": int(device_index),
        "deviceName": str(properties.name),
        "memoryBytes": int(properties.total_memory),
        "diagnostic": "Real CUDA device detected inside the ZeroGPU allocation.",
    }


api = FastAPI(title="Rayan Persian STS diagnostic provider", docs_url=None, redoc_url=None)


@api.get("/health")
def health():
    return {
        "service": "rayan-persian-sts",
        "status": "ok",
        "stage": "gpu_validation_only",
        "modelReady": False,
    }


@api.get("/v1/speech-to-singing/capabilities")
def capabilities(authorization: Optional[str] = Header(default=None)):
    _authorize(authorization)
    return {
        "service": "rayan-persian-sts",
        "inferenceReady": False,
        "language": {"code": "fa", "status": "not_verified"},
        "model": {"id": None, "status": "not_connected"},
        "diagnostic": "GPU runtime validation only; no Persian speech-to-singing model is deployed.",
    }


@api.get("/v1/diagnostics/gpu")
def gpu_diagnostic(authorization: Optional[str] = Header(default=None)):
    _authorize(authorization)
    try:
        return {"service": "rayan-persian-sts", "gpu": run_gpu_probe()}
    except Exception as exc:
        raise HTTPException(status_code=503, detail="ZeroGPU probe failed: " + type(exc).__name__) from exc


@api.post("/v1/speech-to-singing/jobs")
def reject_until_model_is_ready(authorization: Optional[str] = Header(default=None)):
    _authorize(authorization)
    return JSONResponse(
        status_code=503,
        content={
            "code": "PERSIAN_STS_MODEL_NOT_DEPLOYED",
            "error": "Persian speech-to-singing inference is not enabled until the real model and validation gates are complete.",
        },
    )


with gr.Blocks(title="Rayan Persian STS — GPU diagnostics") as demo:
    gr.Markdown(
        "# Rayan Persian STS\n"
        "## مرحلهٔ بررسی واقعی GPU\n"
        "این صفحه فقط دسترسی ZeroGPU را آزمایش می‌کند؛ هنوز مدل تبدیل گفتار فارسی به آواز نصب نشده است."
    )
    output = gr.JSON(label="نتیجهٔ بررسی CUDA")
    probe = gr.Button("اجرای بررسی واقعی GPU", variant="primary")
    probe.click(fn=run_gpu_probe, inputs=None, outputs=output)

app = gr.mount_gradio_app(api, demo, path="/")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=7860, log_level="info")
