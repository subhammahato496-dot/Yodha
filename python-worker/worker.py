"""
YODHA Optional Local Python Academic Worker (Phase 6 — ₹0, 100% Localhost)
Run on your own PC / Laptop Personal Server alongside `npm run dev` to unlock:
  - Exact symbolic calculus / algebra verification via SymPy
  - High-fidelity PDF layout & table extraction via PyMuPDF (fitz)
  - Optional local scanned math OCR (RapidOCR / Pix2Tex) & Whisper STT

Start locally (binds strictly to 127.0.0.1 — never exposed publicly):
  pip install fastapi uvicorn sympy pymupdf
  uvicorn python-worker.worker:app --host 127.0.0.1 --port 8765
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI(title="YODHA Local Python Academic Worker", version="2.0.0")


class SymbolicCheckRequest(BaseModel):
    expression: str
    expected: str | None = None


@app.get("/health")
def health():
    capabilities = {"sympy": False, "pymupdf": False}
    try:
        import sympy  # noqa: F401
        capabilities["sympy"] = True
    except ImportError:
        pass
    try:
        import fitz  # noqa: F401
        capabilities["pymupdf"] = True
    except ImportError:
        pass
    return {"ok": True, "service": "yodha-python-worker", "capabilities": capabilities}


@app.post("/verify/symbolic")
def verify_symbolic(req: SymbolicCheckRequest):
    try:
        import sympy as sp
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="SymPy is not installed in this Python environment.") from exc

    try:
        expr = sp.sympify(req.expression)
        simplified = sp.simplify(expr)
        matches = None
        if req.expected is not None:
            exp_expr = sp.sympify(req.expected)
            matches = bool(sp.simplify(simplified - exp_expr) == 0)
        return {
            "ok": True,
            "simplified": str(simplified),
            "latex": sp.latex(simplified),
            "matches_expected": matches,
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Symbolic parse error: {exc}") from exc
