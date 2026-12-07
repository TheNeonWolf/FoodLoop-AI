"""Inventory upload and management API routes."""

from typing import Literal

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.connection import get_db
from app.schemas.inventory import InventoryImportResponse
from app.services.import_service import ImportPersistenceError, import_inventory_file
from app.utils.parsers import FileValidationError

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.post(
    "/import",
    response_model=InventoryImportResponse,
    status_code=status.HTTP_200_OK,
    summary="Upload Excel (.xlsx) or CSV (.csv) inventory and optional sales history",
)
async def import_inventory(
    file: UploadFile = File(..., description="Inventory .xlsx or .csv file"),
    import_type: Literal["auto", "inventory", "sales"] = Query(
        default="auto",
        description="Import mode: 'auto', 'inventory', or 'sales'.",
    ),
    db: Session = Depends(get_db),
) -> InventoryImportResponse | JSONResponse:
    """Validate and UPSERT inventory batches (and optional sales history) from .xlsx or .csv."""
    settings = get_settings()
    max_bytes = settings.MAX_UPLOAD_SIZE_BYTES

    content = await file.read(max_bytes + 1)
    if len(content) > max_bytes:
        return JSONResponse(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            content={
                "detail": f"Uploaded file exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB",
                "error_code": "FILE_TOO_LARGE",
                "errors": [],
            },
        )

    try:
        return import_inventory_file(
            db=db,
            filename=file.filename,
            content=content,
            import_type=import_type,
        )
    except FileValidationError as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "detail": exc.message,
                "error_code": exc.error_code,
                "errors": [err.model_dump() for err in exc.errors],
            },
        )
    except ImportPersistenceError as exc:
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": str(exc),
                "error_code": "DATABASE_ERROR",
                "errors": [],
            },
        )
