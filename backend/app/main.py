"""FastAPI application entrypoint for FoodLoop AI."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes.directory import router as directory_router
from app.api.routes.donations import router as donations_router
from app.api.routes.forecasts import router as forecasts_router
from app.api.routes.health import router as health_router
from app.api.routes.impact import router as impact_router
from app.api.routes.inventory import router as inventory_router
from app.api.routes.matches import router as matches_router
from app.core.config import get_settings
from app.core.exceptions import DomainError
from app.database.connection import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize database tables on startup."""
    init_db()
    yield


def create_app() -> FastAPI:
    """Create and configure the FastAPI application instance."""
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="0.1.0",
        description=(
            "Backend API for FoodLoop AI: inventory import, surplus forecasting integration, "
            "donation listings, charity requests, and rescued food impact tracking."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(DomainError)
    async def domain_error_handler(_: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": exc.message,
                "error_code": exc.error_code,
                "errors": exc.errors,
            },
        )

    app.include_router(health_router)
    app.include_router(inventory_router, prefix=settings.API_V1_PREFIX)
    app.include_router(forecasts_router, prefix=settings.API_V1_PREFIX)
    app.include_router(donations_router, prefix=settings.API_V1_PREFIX)
    app.include_router(matches_router, prefix=settings.API_V1_PREFIX)
    app.include_router(impact_router, prefix=settings.API_V1_PREFIX)
    app.include_router(directory_router, prefix=settings.API_V1_PREFIX)
    return app


app = create_app()
