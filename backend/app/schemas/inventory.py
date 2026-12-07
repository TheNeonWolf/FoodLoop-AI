"""Pydantic schemas for inventory import, listing, and product detail endpoints."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field


class ImportRowError(BaseModel):
    """Row- or file-level validation error reported during Excel/CSV import."""

    sheet: str = Field(description="Worksheet or dataset name ('inventory' or 'sales_history').")
    row_number: int | None = Field(
        default=None,
        description="1-based spreadsheet row number (header is row 1), or null for file-level errors.",
    )
    field: str | None = Field(default=None, description="Normalized column name that failed.")
    error_code: str = Field(description="Machine-readable error code.")
    message: str = Field(description="Human-readable explanation of the validation failure.")
    raw_value: str | None = Field(default=None, description="Original offending cell value.")


class SheetImportSummary(BaseModel):
    """Per-sheet import counts matching the API contract."""

    total_rows: int = 0
    imported_rows: int = 0
    updated_rows: int = 0
    rejected_rows: int = 0
    skipped_duplicates: int = 0


class InventoryImportResponse(BaseModel):
    """Top-level response for POST /api/v1/inventory/import."""

    filename: str
    import_type: Literal["auto", "inventory", "sales"]
    total_rows: int
    imported_rows: int
    updated_rows: int
    rejected_rows: int
    skipped_duplicates: int
    inventory_summary: SheetImportSummary | None = None
    sales_summary: SheetImportSummary | None = None
    errors: list[ImportRowError] = Field(default_factory=list)


class InventoryItem(BaseModel):
    """Inventory batch item returned by GET /api/v1/inventory."""

    id: int
    store_id: str
    store_name: str
    product_id: str
    product_name: str
    category: str
    batch_id: str
    stock_quantity: int
    expiry_date: date
    days_until_expiry: int
    unit_price: float
    status: str
    updated_at: datetime


class InventoryListResponse(BaseModel):
    """Paginated response for GET /api/v1/inventory."""

    total: int
    items: list[InventoryItem] = Field(default_factory=list)


class ProductBatchDetail(BaseModel):
    """Batch breakdown entry returned by GET /api/v1/inventory/{product_id}."""

    id: int
    store_id: str
    batch_id: str
    stock_quantity: int
    expiry_date: date
    days_until_expiry: int
    unit_price: float
    status: str


class ProductInventoryDetailResponse(BaseModel):
    """Product inventory detail response for GET /api/v1/inventory/{product_id}."""

    product_id: str
    product_name: str
    category: str
    default_unit_price: float
    total_stock_quantity: int
    batches: list[ProductBatchDetail] = Field(default_factory=list)
