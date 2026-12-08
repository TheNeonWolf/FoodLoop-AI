"""Inventory and historical sales Excel/CSV import service with UPSERT semantics."""

from collections.abc import Callable
from datetime import date
from typing import Literal, TypeVar

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.inventory import InventoryBatch
from app.models.product import Product
from app.models.sales import SalesRecord
from app.models.store import Store
from app.schemas.inventory import (
    ImportRowError,
    InventoryImportResponse,
    SheetImportSummary,
)
from app.services.inventory_service import compute_batch_status, get_batch_committed_quantity
from app.utils.parsers import (
    ParsedInventoryRow,
    ParsedSalesRow,
    parse_upload_file,
)

TRow = TypeVar("TRow", ParsedInventoryRow, ParsedSalesRow)
TKey = TypeVar("TKey")


class ImportPersistenceError(Exception):
    """Raised when an unexpected database failure occurs during import persistence."""


def _get_or_create_store(db: Session, store_cache: dict[str, Store], store_code: str) -> Store:
    cached = store_cache.get(store_code)
    if cached is not None:
        return cached

    store = db.scalar(select(Store).where(Store.store_code == store_code))
    if store is None:
        store = Store(store_code=store_code, name=f"Store {store_code}")
        db.add(store)
        db.flush()
    store_cache[store_code] = store
    return store


def _upsert_product(
    db: Session,
    product_cache: dict[str, Product],
    row: ParsedInventoryRow,
) -> Product:
    product = product_cache.get(row.product_code)
    if product is None:
        product = db.scalar(select(Product).where(Product.product_code == row.product_code))

    if product is None:
        product = Product(
            product_code=row.product_code,
            product_name=row.product_name,
            category=row.category,
            default_unit_price=row.unit_price,
        )
        db.add(product)
        db.flush()
    else:
        if product.product_name != row.product_name:
            product.product_name = row.product_name
        if product.category != row.category:
            product.category = row.category
        if product.default_unit_price != row.unit_price:
            product.default_unit_price = row.unit_price

    product_cache[row.product_code] = product
    return product


def _deduplicate_rows(
    rows: list[TRow],
    *,
    sheet: str,
    field_name: str,
    key_fn: Callable[[TRow], TKey],
    raw_value_fn: Callable[[TRow], str],
    message_fn: Callable[[TRow], str],
) -> tuple[list[TRow], int, list[ImportRowError]]:
    """Reject duplicate business keys within a single uploaded worksheet."""
    seen_keys: set[TKey] = set()
    unique_rows: list[TRow] = []
    errors: list[ImportRowError] = []
    skipped_duplicates = 0

    for row in rows:
        key = key_fn(row)
        if key in seen_keys:
            skipped_duplicates += 1
            errors.append(
                ImportRowError(
                    sheet=sheet,
                    row_number=row.row_number,
                    field=field_name,
                    error_code="DUPLICATE_IN_FILE",
                    message=message_fn(row),
                    raw_value=raw_value_fn(row),
                )
            )
            continue
        seen_keys.add(key)
        unique_rows.append(row)

    return unique_rows, skipped_duplicates, errors


def import_inventory_file(
    db: Session,
    filename: str | None,
    content: bytes,
    import_type: Literal["auto", "inventory", "sales"] = "auto",
) -> InventoryImportResponse:
    """Parse, validate, deduplicate, and UPSERT inventory and/or sales records."""
    parsed = parse_upload_file(filename=filename, content=content, import_type=import_type)
    errors: list[ImportRowError] = list(parsed.errors)

    inv_rows, inv_dup_count, inv_dup_errors = _deduplicate_rows(
        parsed.inventory_rows,
        sheet="inventory",
        field_name="batch_id",
        key_fn=lambda r: (r.store_code, r.product_code, r.batch_code),
        raw_value_fn=lambda r: r.batch_code,
        message_fn=lambda r: (
            f"Duplicate batch identity ({r.store_code}, {r.product_code}, {r.batch_code}) in upload"
        ),
    )
    errors.extend(inv_dup_errors)

    sales_rows, sales_dup_count, sales_dup_errors = _deduplicate_rows(
        parsed.sales_rows,
        sheet="sales_history",
        field_name="product_id",
        key_fn=lambda r: (r.sale_date, r.store_code, r.product_code),
        raw_value_fn=lambda r: r.product_code,
        message_fn=lambda r: (
            f"Duplicate daily sales record ({r.sale_date.isoformat()}, "
            f"{r.store_code}, {r.product_code}) in upload"
        ),
    )
    errors.extend(sales_dup_errors)

    settings = get_settings()
    today = date.today()
    store_cache: dict[str, Store] = {}
    product_cache: dict[str, Product] = {}

    inv_imported = 0
    inv_updated = 0
    inv_commitment_rejected = 0
    sales_imported = 0
    sales_updated = 0
    sales_unknown_product_rejected = 0

    try:
        for row in inv_rows:
            store = _get_or_create_store(db, store_cache, row.store_code)
            product = _upsert_product(db, product_cache, row)
            status = compute_batch_status(
                row.expiry_date, today=today, near_expiry_days=settings.NEAR_EXPIRY_THRESHOLD_DAYS
            )

            existing_batch = db.scalar(
                select(InventoryBatch).where(
                    InventoryBatch.store_id == store.id,
                    InventoryBatch.product_id == product.id,
                    InventoryBatch.batch_code == row.batch_code,
                )
            )
            if existing_batch is None:
                db.add(
                    InventoryBatch(
                        store_id=store.id,
                        product_id=product.id,
                        batch_code=row.batch_code,
                        stock_quantity=row.stock_quantity,
                        expiry_date=row.expiry_date,
                        unit_price=row.unit_price,
                        status=status,
                    )
                )
                inv_imported += 1
            else:
                committed = get_batch_committed_quantity(db, existing_batch.id)
                if row.stock_quantity < committed:
                    inv_commitment_rejected += 1
                    errors.append(
                        ImportRowError(
                            sheet="inventory",
                            row_number=row.row_number,
                            field="stock_quantity",
                            error_code="STOCK_BELOW_COMMITTED",
                            message=(
                                f"Uploaded stock_quantity ({row.stock_quantity}) is below "
                                f"active donation commitments ({committed})"
                            ),
                            raw_value=str(row.stock_quantity),
                        )
                    )
                    continue
                existing_batch.stock_quantity = row.stock_quantity
                existing_batch.expiry_date = row.expiry_date
                existing_batch.unit_price = row.unit_price
                existing_batch.status = compute_batch_status(
                    row.expiry_date,
                    today=today,
                    near_expiry_days=settings.NEAR_EXPIRY_THRESHOLD_DAYS,
                    current_status=existing_batch.status if row.stock_quantity == 0 else None,
                )
                inv_updated += 1

        for row in sales_rows:
            product = product_cache.get(row.product_code)
            if product is None:
                product = db.scalar(
                    select(Product).where(Product.product_code == row.product_code)
                )
                if product is not None:
                    product_cache[row.product_code] = product

            if product is None:
                sales_unknown_product_rejected += 1
                errors.append(
                    ImportRowError(
                        sheet="sales_history",
                        row_number=row.row_number,
                        field="product_id",
                        error_code="UNKNOWN_PRODUCT",
                        message=(
                            f"Product '{row.product_code}' does not exist; import inventory first"
                        ),
                        raw_value=row.product_code,
                    )
                )
                continue

            store = _get_or_create_store(db, store_cache, row.store_code)
            existing_sale = db.scalar(
                select(SalesRecord).where(
                    SalesRecord.sale_date == row.sale_date,
                    SalesRecord.store_id == store.id,
                    SalesRecord.product_id == product.id,
                )
            )
            if existing_sale is None:
                db.add(
                    SalesRecord(
                        sale_date=row.sale_date,
                        store_id=store.id,
                        product_id=product.id,
                        units_sold=row.units_sold,
                    )
                )
                sales_imported += 1
            else:
                existing_sale.units_sold = row.units_sold
                sales_updated += 1

        db.flush()
        db.commit()
    except SQLAlchemyError as exc:
        db.rollback()
        raise ImportPersistenceError(f"Database error while importing inventory data: {exc}") from exc
    except Exception as exc:
        db.rollback()
        raise ImportPersistenceError(f"Unexpected error while importing inventory data: {exc}") from exc

    inv_summary: SheetImportSummary | None = None
    if parsed.has_inventory:
        inv_rejected = parsed.inventory_rejected_rows + inv_dup_count + inv_commitment_rejected
        inv_summary = SheetImportSummary(
            total_rows=parsed.inventory_total_rows,
            imported_rows=inv_imported,
            updated_rows=inv_updated,
            rejected_rows=inv_rejected,
            skipped_duplicates=inv_dup_count,
        )

    sales_summary: SheetImportSummary | None = None
    if parsed.has_sales:
        sales_rejected = parsed.sales_rejected_rows + sales_dup_count + sales_unknown_product_rejected
        sales_summary = SheetImportSummary(
            total_rows=parsed.sales_total_rows,
            imported_rows=sales_imported,
            updated_rows=sales_updated,
            rejected_rows=sales_rejected,
            skipped_duplicates=sales_dup_count,
        )

    total_rows = (inv_summary.total_rows if inv_summary else 0) + (
        sales_summary.total_rows if sales_summary else 0
    )
    total_imported = (inv_summary.imported_rows if inv_summary else 0) + (
        sales_summary.imported_rows if sales_summary else 0
    )
    total_updated = (inv_summary.updated_rows if inv_summary else 0) + (
        sales_summary.updated_rows if sales_summary else 0
    )
    total_rejected = (inv_summary.rejected_rows if inv_summary else 0) + (
        sales_summary.rejected_rows if sales_summary else 0
    )
    total_skipped_dups = (inv_summary.skipped_duplicates if inv_summary else 0) + (
        sales_summary.skipped_duplicates if sales_summary else 0
    )

    errors.sort(key=lambda err: (err.sheet, err.row_number or 0))

    return InventoryImportResponse(
        filename=filename or "",
        import_type=import_type,
        total_rows=total_rows,
        imported_rows=total_imported,
        updated_rows=total_updated,
        rejected_rows=total_rejected,
        skipped_duplicates=total_skipped_dups,
        inventory_summary=inv_summary,
        sales_summary=sales_summary,
        errors=errors,
    )
