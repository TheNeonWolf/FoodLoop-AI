"""Shared pytest fixtures supporting both default SQLite unit tests and PostgreSQL smoke runs."""

import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

# Default to in-memory SQLite unless TEST_USE_ENV_DB=1 or TEST_DATABASE_URL is set.
if not os.environ.get("TEST_USE_ENV_DB") and not os.environ.get("TEST_DATABASE_URL"):
    os.environ["DATABASE_URL"] = "sqlite:///:memory:"

from app.core.config import get_settings  # noqa: E402
from app.database.base import Base  # noqa: E402
from app.database.connection import get_db  # noqa: E402
from app.database.seed import seed_demo_data  # noqa: E402
from app.main import create_app  # noqa: E402
import app.models  # noqa: E402, F401

POSTGRES_TEST_SCHEMA = "pytest_smoke"


def _resolve_test_db_url() -> str | None:
    if explicit := os.environ.get("TEST_DATABASE_URL"):
        return explicit
    if os.environ.get("TEST_USE_ENV_DB") == "1":
        get_settings.cache_clear()
        return get_settings().DATABASE_URL
    return None


@pytest.fixture(scope="session")
def pg_engine():
    """Create an isolated schema-scoped PostgreSQL engine when PostgreSQL testing is enabled."""
    pg_url = _resolve_test_db_url()
    if not pg_url or pg_url.startswith("sqlite"):
        yield None
        return

    # Bootstrap isolated schema without touching the public schema or Docker volume data.
    bootstrap_engine = create_engine(pg_url, pool_pre_ping=True, isolation_level="AUTOCOMMIT")
    with bootstrap_engine.connect() as conn:
        conn.execute(text(f"DROP SCHEMA IF EXISTS {POSTGRES_TEST_SCHEMA} CASCADE"))
        conn.execute(text(f"CREATE SCHEMA {POSTGRES_TEST_SCHEMA}"))
    bootstrap_engine.dispose()

    engine = create_engine(pg_url, pool_pre_ping=True)

    @event.listens_for(engine, "connect")
    def _set_search_path(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute(f"SET search_path TO {POSTGRES_TEST_SCHEMA}")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        engine.dispose()
        cleanup_engine = create_engine(pg_url, pool_pre_ping=True, isolation_level="AUTOCOMMIT")
        with cleanup_engine.connect() as conn:
            conn.execute(text(f"DROP SCHEMA IF EXISTS {POSTGRES_TEST_SCHEMA} CASCADE"))
        cleanup_engine.dispose()


@pytest.fixture()
def db_session(pg_engine) -> Generator[Session, None, None]:
    """Provide an isolated database session (SQLite by default, or PostgreSQL smoke schema)."""
    if pg_engine is not None:
        table_names = ", ".join(table.name for table in reversed(Base.metadata.sorted_tables))
        with pg_engine.begin() as conn:
            conn.execute(text(f"TRUNCATE TABLE {table_names} RESTART IDENTITY CASCADE"))
        testing_session_local = sessionmaker(autocommit=False, autoflush=False, bind=pg_engine)
        session = testing_session_local()
        try:
            yield session
        finally:
            session.close()
        return

    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fk(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def seeded_db(db_session: Session) -> Session:
    """Provide a database session pre-populated with demo stores, charities, and users."""
    seed_demo_data(db_session)
    return db_session


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated test session."""
    app = create_app()

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
