"""Pydantic schemas for inventory import and validation responses."""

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
