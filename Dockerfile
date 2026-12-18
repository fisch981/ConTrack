# Stage 1: Build React + Vite Frontend
FROM node:22-alpine AS frontend-builder

WORKDIR /frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY VERSION ./VERSION
COPY frontend/ ./
RUN npm run build

# Stage 2: Slim Python FastAPI Backend
FROM python:3.12-slim

WORKDIR /app

RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      iproute2 \
      conntrack \
      ca-certificates && \
    rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY VERSION ./VERSION
COPY backend/app ./app
COPY --from=frontend-builder /frontend/dist /app/static

ENV PYTHONUNBUFFERED=1 \
    STATIC_DIR=/app/static \
    MOCK_MODE=false \
    POLL_INTERVAL_SECONDS=2

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
