# Self-Hosted FASHN VTON v1.5 Worker

Runs the Apache-2.0 open-source [fashn-AI/fashn-vton-1.5](https://github.com/fashn-AI/fashn-vton-1.5) model locally or on any GPU server with zero paid API keys.

## Quick Setup
```bash
git clone https://github.com/fashn-AI/fashn-vton-1.5.git
cd fashn-vton-1.5
python scripts/download_weights.py --weights-dir ../weights
cd ..
pip install -r requirements.txt
# For CPU-only machines: pip uninstall onnxruntime-gpu && pip install onnxruntime
uvicorn main:app --host 0.0.0.0 --port 8002
```

Set `VTON_SELF_HOSTED_URL=http://localhost:8002` (or your GPU tunnel URL) in the backend environment variables. When `VTON_SELF_HOSTED_URL` is not set, SHAPE U automatically uses open-source `fashn-vton-1.5` Hugging Face ZeroGPU Spaces for free.
