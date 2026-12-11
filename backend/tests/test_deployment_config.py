"""Tests for deployment configuration, DATABASE_URL normalization, and ML model pathing."""

from app.core.config import Settings
from app.services.ml_forecasting import MODEL_PATH as ML_MODEL_PATH, load_model
from app.services.real_forecast_provider import (
    MODEL_PATH as PROVIDER_MODEL_PATH,
    RealForecastProvider,
)


def test_database_url_normalizes_railway_postgres_schemes():
    """Ensure postgres:// and postgresql:// URLs normalize to psycopg v3 dialect."""
    s1 = Settings(_env_file=None, DATABASE_URL="postgres://u:p@host:5432/railway")
    s2 = Settings(_env_file=None, DATABASE_URL="postgresql://u:p@host:5432/railway")
    s3 = Settings(_env_file=None, DATABASE_URL="postgresql+psycopg://u:p@host:5432/railway")
    s4 = Settings(_env_file=None, DATABASE_URL="sqlite:///./local.db")

    assert s1.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/railway"
    assert s2.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/railway"
    assert s3.DATABASE_URL == "postgresql+psycopg://u:p@host:5432/railway"
    assert s4.DATABASE_URL == "sqlite:///./local.db"


def test_ml_model_path_exists_and_loads(monkeypatch):
    """Ensure demand_model.pkl resolves from repo root and loads cleanly in ML demo mode."""
    assert ML_MODEL_PATH.exists()
    assert PROVIDER_MODEL_PATH == ML_MODEL_PATH
    load_model.cache_clear()
    model = load_model()
    assert model is not None

    monkeypatch.setenv("FOODLOOP_ML_DEMO", "1")
    provider = RealForecastProvider()
    assert provider.model_version == "hybrid-synthetic-demo-v1"
