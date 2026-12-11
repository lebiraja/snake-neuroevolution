# CuPy needs NVIDIA's maths libraries (about 2 GB). They are lifted out of the PyTorch image,
# which is already on this machine, instead of downloading them again. PyTorch is not used.
FROM pytorch/pytorch:2.9.1-cuda12.8-cudnn9-runtime AS cuda
RUN cd /opt/conda/lib/python3.11/site-packages && mkdir -p /libs/nvidia && \
    for lib in cublas cuda_runtime cuda_nvrtc cufft curand cusolver cusparse nvjitlink; do \
      cp -r nvidia/$lib /libs/nvidia/ && cp -r nvidia_${lib}_cu12-*.dist-info /libs/; done

FROM python:3.11-slim
WORKDIR /app
COPY --from=cuda /libs /usr/local/lib/python3.11/site-packages
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
RUN useradd --uid 1000 app && mkdir -p /app/runs /cache && chown app:app /app/runs /cache
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 CUPY_CACHE_DIR=/cache
COPY snake snake
COPY static static
COPY tests tests
COPY experiments.py benchmark.py ./
USER app
HEALTHCHECK --interval=10s --timeout=3s --start-period=30s \
  CMD python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/health', timeout=2)"
CMD ["uvicorn", "snake.server:app", "--host", "0.0.0.0", "--port", "8000"]
