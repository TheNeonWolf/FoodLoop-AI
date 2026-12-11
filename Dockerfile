# Root-level Dockerfile for FoodLoop AI FastAPI Backend (Railway deployment)
# Build context must remain repository root "/" so ml/ and sample_data/ are included.
FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PYTHONPATH=/app/backend

WORKDIR /app/backend

# Install backend + ML dependencies first for better Docker layer caching
COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --upgrade pip && pip install -r /app/backend/requirements.txt

# Copy backend code, ML module + trained demand_model.pkl, and sample_data templates
COPY backend /app/backend
COPY ml /app/ml
COPY sample_data /app/sample_data

EXPOSE 8000

# Bind to 0.0.0.0 and honor Railway's dynamic $PORT (defaulting to 8000 locally)
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
