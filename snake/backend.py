"""Pick the array library.

CuPy copies NumPy's API but runs on the GPU. Every function in this project takes `xp`,
which is either module, so the same hand-written maths runs on both.
"""
import os

import numpy as np


def pick():
    """Return (xp, device name). Falls back to NumPy if no GPU is usable."""
    if os.environ.get("SNAKE_DEVICE", "gpu") == "gpu":
        try:
            import cupy as cp
            name = cp.cuda.runtime.getDeviceProperties(0)["name"].decode()
            cp.ones(1).sum()
            return cp, f"{name} (CuPy)"
        except Exception as error:
            print(f"GPU unavailable, using NumPy on the CPU: {error}", flush=True)
    return np, "CPU (NumPy)"


def to_numpy(a):
    """Copy an array from the GPU to normal memory. A NumPy array passes through."""
    return a.get() if hasattr(a, "get") else np.asarray(a)
