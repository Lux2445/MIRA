FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY services/ml/requirements.txt /app/services/ml/requirements.txt
RUN pip install --no-cache-dir --upgrade pip setuptools && \
    pip install --no-cache-dir torch==2.13.0 --index-url https://download.pytorch.org/whl/cpu && \
    pip install --no-cache-dir -r /app/services/ml/requirements.txt
COPY services/ml /app/services/ml
COPY apps/web/public/vision/hand.task apps/web/public/vision/pose.task /app/apps/web/public/vision/
RUN mkdir -p /app/models /app/datasets
WORKDIR /app/services/ml
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]
