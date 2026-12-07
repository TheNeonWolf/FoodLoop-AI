"""Inventory upload and management API routes."""

from typing import Literal

from fastapi import APIRouter, Depends, File, Header, Query, UploadFile, status
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.database.connection import get_db
from app.schemas.inventory import (
    InventoryImportResponse,
    InventoryListResponse,
    ProductInventoryDetailResponse,
)
from app.services.import_service import ImportPersistenceError, import_inventory_file
from app.services.inventory_service import (
    get_product_inventory_detail,
    list_inventory,
    resolve_store_scope,
)
from app.utils.parsers import FileValidationError

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.get(
    "",
    response_model=InventoryListResponse,
    status_code=status.HTTP_200_OK,
    summary="List inventory batches with store, category, expiry, and search filters",
)
def get_inventory(
    store_id: str | None = Query(default=None, description="Filter by store_code (e.g. STORE-001)"),
    category: str | None = Query(default=None, description="Filter by food category"),
    expiring_within_days: int | None = Query(
        default=None, ge=0, description="Return batches expiring within N days from today"
    ),
    search: str | None = Query(default=None, description="Search product_id or product_name"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> InventoryListResponse:
    """Retrieve inventory batches scoped by optional store_id and demo retailer user."""
    effective_store = resolve_store_scope(
        db=db,
        requested_store_id=store_id,
        demo_user_id=x_demo_user_id,
    )
    return list_inventory(
        db=db,
        store_code=effective_store,
        category=category,
        expiring_within_days=expiring_within_days,
        search=search,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/{product_id}",
    response_model=ProductInventoryDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve product inventory details and batch breakdown",
)
def get_inventory_product_detail(
    product_id: str,
    store_id: str | None = Query(default=None, description="Filter batches to a specific store"),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> ProductInventoryDetailResponse:
    """Retrieve product details and batch quantities scoped to the active store if applicable."""
    effective_store = resolve_store_scope(
        db=db,
        requested_store_id=store_id,
        demo_user_id=x_demo_user_id,
    )
    return get_product_inventory_detail(
        db=db,
        product_code=product_id,
        store_code=effective_store,
    )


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
