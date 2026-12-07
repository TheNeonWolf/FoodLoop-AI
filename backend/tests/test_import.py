"""Comprehensive tests for Excel/CSV inventory and sales import integration."""

from datetime import date
from decimal import Decimal
from io import BytesIO
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import InventoryBatch, Product, SalesRecord, Store

SAMPLE_TEMPLATE_PATH = Path(__file__).resolve().parents[2] / "sample_data" / "inventory_template.xlsx"


def _make_xlsx_bytes(sheets: dict[str, list[list[object]]]) -> bytes:
    wb = openpyxl.Workbook()
    first = True
    for sheet_name, rows in sheets.items():
        ws = wb.active if first else wb.create_sheet(title=sheet_name)
        if first:
            ws.title = sheet_name
            first = False
        for row in rows:
            ws.append(row)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def test_valid_excel_template_upload(client: TestClient, db_session: Session) -> None:
    assert SAMPLE_TEMPLATE_PATH.exists(), f"Missing template at {SAMPLE_TEMPLATE_PATH}"
    content = SAMPLE_TEMPLATE_PATH.read_bytes()

    response = client.post(
        "/api/v1/inventory/import",
        files={
            "file": (
                "inventory_template.xlsx",
                content,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["filename"] == "inventory_template.xlsx"
    assert body["import_type"] == "auto"
    assert body["inventory_summary"] == {
        "total_rows": 8,
        "imported_rows": 8,
        "updated_rows": 0,
        "rejected_rows": 0,
        "skipped_duplicates": 0,
    }
    assert body["sales_summary"] == {
        "total_rows": 10,
        "imported_rows": 10,
        "updated_rows": 0,
        "rejected_rows": 0,
        "skipped_duplicates": 0,
    }
    assert body["total_rows"] == 18
    assert body["imported_rows"] == 18
    assert body["updated_rows"] == 0
    assert body["rejected_rows"] == 0
    assert body["skipped_duplicates"] == 0
    assert body["errors"] == []

    assert len(db_session.scalars(select(InventoryBatch)).all()) == 8
    assert len(db_session.scalars(select(SalesRecord)).all()) == 10


def test_valid_csv_upload_with_whitespace_headers_and_ddmmyyyy_dates(
    client: TestClient, db_session: Session
) -> None:
    csv_data = (
        " Store ID , Product ID , product_name , category , batch_id , stock_quantity , expiry_date , unit_price \n"
        "STORE-001,PROD-201,Whole Milk 1L,Dairy,BATCH-M1,25,15/12/2026,2.40\n"
        "STORE-002,PROD-202,Rye Bread,Bakery,BATCH-R1,12,2026-12-18,3.95\n"
    ).encode("utf-8")

    response = client.post(
        "/api/v1/inventory/import",
        files={"file": ("daily_stock.csv", csv_data, "text/csv")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total_rows"] == 2
    assert body["imported_rows"] == 2
    assert body["rejected_rows"] == 0
    assert body["sales_summary"] is None

    batches = db_session.scalars(select(InventoryBatch).order_by(InventoryBatch.batch_code)).all()
    assert len(batches) == 2
    assert batches[0].batch_code == "BATCH-M1"
    assert batches[0].expiry_date == date(2026, 12, 15)
    assert batches[0].unit_price == Decimal("2.40")


def test_missing_required_columns_returns_400(client: TestClient) -> None:
    csv_data = (
        "store_id,product_id,product_name,category,stock_quantity\n"
        "STORE-001,PROD-101,Yogurt,Dairy,10\n"
    ).encode("utf-8")

    response = client.post(
        "/api/v1/inventory/import",
        files={"file": ("missing_cols.csv", csv_data, "text/csv")},
    )
    assert response.status_code == 400
    body = response.json()
    assert body["error_code"] == "MISSING_REQUIRED_COLUMNS"
    missing_fields = {err["field"] for err in body["errors"]}
    assert missing_fields == {"batch_id", "expiry_date", "unit_price"}


def test_empty_upload_and_header_only_return_400(client: TestClient) -> None:
    empty_resp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert empty_resp.status_code == 400
    assert empty_resp.json()["error_code"] == "EMPTY_FILE"

    header_only_csv = (
        b"store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
    )
    header_resp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("headers_only.csv", header_only_csv, "text/csv")},
    )
    assert header_resp.status_code == 400
    assert header_resp.json()["error_code"] == "EMPTY_FILE"


def test_unsupported_file_formats_return_400(client: TestClient) -> None:
    for filename in ("legacy.xls", "notes.txt"):
        resp = client.post(
            "/api/v1/inventory/import",
            files={"file": (filename, b"dummy", "application/octet-stream")},
        )
        assert resp.status_code == 400
        assert resp.json()["error_code"] == "UNSUPPORTED_FILE_FORMAT"


def test_row_validation_errors_date_negative_qty_price_and_missing_ids(
    client: TestClient, db_session: Session
) -> None:
    csv_data = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-001,PROD-101,Yogurt,Dairy,B1,10,not-a-date,3.50\n"
        "STORE-001,PROD-102,Bread,Bakery,B2,-5,2026-12-12,4.00\n"
        "STORE-001,PROD-103,Apples,Produce,B3,15,2026-12-12,-1.25\n"
        "STORE-001,,MissingID,Produce,B4,15,2026-12-12,2.00\n"
        "STORE-001,PROD-105,Valid Milk,Dairy,B5,20,2026-12-12,2.50\n"
    ).encode("utf-8")

    response = client.post(
        "/api/v1/inventory/import",
        files={"file": ("mixed_errors.csv", csv_data, "text/csv")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total_rows"] == 5
    assert body["imported_rows"] == 1
    assert body["rejected_rows"] == 4
    assert body["skipped_duplicates"] == 0

    errors_by_row = {err["row_number"]: err for err in body["errors"]}
    assert errors_by_row[2]["field"] == "expiry_date"
    assert errors_by_row[2]["error_code"] == "INVALID_DATE"
    assert errors_by_row[3]["field"] == "stock_quantity"
    assert errors_by_row[3]["error_code"] == "INVALID_VALUE"
    assert errors_by_row[4]["field"] == "unit_price"
    assert errors_by_row[4]["error_code"] == "INVALID_VALUE"
    assert errors_by_row[5]["field"] == "product_id"
    assert errors_by_row[5]["error_code"] == "MISSING_VALUE"

    # Only the valid row (row 6 -> B5) was persisted.
    batches = db_session.scalars(select(InventoryBatch)).all()
    assert len(batches) == 1
    assert batches[0].batch_code == "B5"


def test_duplicate_inventory_batches_in_one_upload_rejected(
    client: TestClient, db_session: Session
) -> None:
    csv_data = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-001,PROD-101,Yogurt,Dairy,BATCH-01,30,2026-12-12,3.50\n"
        "STORE-001,PROD-101,Yogurt,Dairy,BATCH-01,99,2026-12-14,4.00\n"
    ).encode("utf-8")

    response = client.post(
        "/api/v1/inventory/import",
        files={"file": ("dup_batch.csv", csv_data, "text/csv")},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["total_rows"] == 2
    assert body["imported_rows"] == 1
    assert body["rejected_rows"] == 1
    assert body["skipped_duplicates"] == 1
    assert len(body["errors"]) == 1
    assert body["errors"][0]["error_code"] == "DUPLICATE_IN_FILE"
    assert body["errors"][0]["row_number"] == 3

    # First row's quantity (30) must remain intact, not overwritten by intra-file duplicate.
    batches = db_session.scalars(select(InventoryBatch)).all()
    assert len(batches) == 1
    assert batches[0].stock_quantity == 30


def test_existing_batch_upsert_and_new_batch_insertion(
    client: TestClient, db_session: Session
) -> None:
    initial_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-001,PROD-101,Greek Yogurt,Dairy,BATCH-01,40,2026-12-10,3.50\n"
    ).encode("utf-8")
    r1 = client.post(
        "/api/v1/inventory/import",
        files={"file": ("init.csv", initial_csv, "text/csv")},
    )
    assert r1.status_code == 200
    assert r1.json()["imported_rows"] == 1

    # Re-upload BATCH-01 with updated values + insert new BATCH-02.
    second_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-01,25,2026-12-11,3.25\n"
        "STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-02,50,2026-12-20,3.50\n"
    ).encode("utf-8")
    r2 = client.post(
        "/api/v1/inventory/import",
        files={"file": ("upsert.csv", second_csv, "text/csv")},
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert body2["total_rows"] == 2
    assert body2["imported_rows"] == 1
    assert body2["updated_rows"] == 1
    assert body2["rejected_rows"] == 0

    batches = db_session.scalars(select(InventoryBatch).order_by(InventoryBatch.batch_code)).all()
    assert len(batches) == 2
    assert batches[0].batch_code == "BATCH-01"
    assert batches[0].stock_quantity == 25
    assert batches[0].expiry_date == date(2026, 12, 11)
    assert batches[0].unit_price == Decimal("3.25")
    assert batches[1].batch_code == "BATCH-02"
    assert batches[1].stock_quantity == 50

    product = db_session.scalar(select(Product).where(Product.product_code == "PROD-101"))
    assert product is not None
    assert product.product_name == "Greek Yogurt 500g"


def test_sales_history_upsert_dedup_and_unknown_product(
    client: TestClient, db_session: Session
) -> None:
    # Seed product via inventory import first.
    inv_csv = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-001,PROD-101,Greek Yogurt,Dairy,BATCH-01,40,2026-12-15,3.50\n"
    ).encode("utf-8")
    assert (
        client.post(
            "/api/v1/inventory/import",
            files={"file": ("inv.csv", inv_csv, "text/csv")},
        ).status_code
        == 200
    )

    sales_csv_1 = (
        "date,store_id,product_id,units_sold\n"
        "2026-12-01,STORE-001,PROD-101,14\n"
        "2026-12-01,STORE-001,PROD-101,99\n"
        "2026-12-02,STORE-001,PROD-UNKNOWN,5\n"
    ).encode("utf-8")
    r1 = client.post(
        "/api/v1/inventory/import?import_type=sales",
        files={"file": ("sales1.csv", sales_csv_1, "text/csv")},
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["total_rows"] == 3
    assert b1["imported_rows"] == 1
    assert b1["rejected_rows"] == 2
    assert b1["skipped_duplicates"] == 1
    error_codes = {err["error_code"] for err in b1["errors"]}
    assert error_codes == {"DUPLICATE_IN_FILE", "UNKNOWN_PRODUCT"}

    # Re-upload 2026-12-01 with updated aggregate + add 2026-12-03.
    sales_csv_2 = (
        "date,store_id,product_id,units_sold\n"
        "2026-12-01,STORE-001,PROD-101,19\n"
        "2026-12-03,STORE-001,PROD-101,11\n"
    ).encode("utf-8")
    r2 = client.post(
        "/api/v1/inventory/import?import_type=sales",
        files={"file": ("sales2.csv", sales_csv_2, "text/csv")},
    )
    assert r2.status_code == 200
    b2 = r2.json()
    assert b2["imported_rows"] == 1
    assert b2["updated_rows"] == 1
    assert b2["rejected_rows"] == 0

    records = db_session.scalars(select(SalesRecord).order_by(SalesRecord.sale_date)).all()
    assert len(records) == 2
    assert records[0].sale_date == date(2026, 12, 1)
    assert records[0].units_sold == 19
    assert records[1].sale_date == date(2026, 12, 3)
    assert records[1].units_sold == 11


def test_unexpected_database_failure_rolls_back_all_writes(
    client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _failing_commit() -> None:
        raise OperationalError("COMMIT", {}, Exception("simulated db outage"))

    monkeypatch.setattr(db_session, "commit", _failing_commit)

    csv_data = (
        "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        "STORE-099,PROD-999,Temp Item,Dairy,B99,15,2026-12-15,2.50\n"
    ).encode("utf-8")

    response = client.post(
        "/api/v1/inventory/import",
        files={"file": ("rollback.csv", csv_data, "text/csv")},
    )
    assert response.status_code == 500
    assert response.json()["error_code"] == "DATABASE_ERROR"

    monkeypatch.undo()
    assert db_session.scalar(select(Store).where(Store.store_code == "STORE-099")) is None
    assert db_session.scalar(select(Product).where(Product.product_code == "PROD-999")) is None
    assert db_session.scalars(select(InventoryBatch)).all() == []


def test_incorrect_worksheet_structure_and_corrupt_xlsx(client: TestClient) -> None:
    # 1. Corrupt xlsx bytes
    corrupt_resp = client.post(
        "/api/v1/inventory/import",
        files={
            "file": (
                "corrupt.xlsx",
                b"not-a-valid-zip-workbook",
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert corrupt_resp.status_code == 400
    assert corrupt_resp.json()["error_code"] == "MALFORMED_FILE"

    # 2. Duplicate column headers in worksheet
    dup_header_xlsx = _make_xlsx_bytes(
        {
            "inventory": [
                [
                    "store_id",
                    "product_id",
                    "product_id",
                    "product_name",
                    "category",
                    "batch_id",
                    "stock_quantity",
                    "expiry_date",
                    "unit_price",
                ],
                ["STORE-001", "P1", "P1", "Milk", "Dairy", "B1", 10, "2026-12-12", 2.0],
            ]
        }
    )
    dup_resp = client.post(
        "/api/v1/inventory/import",
        files={
            "file": (
                "dup_headers.xlsx",
                dup_header_xlsx,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert dup_resp.status_code == 400
    assert dup_resp.json()["error_code"] == "MALFORMED_WORKSHEET"

    # 3. Workbook containing only sales_history uploaded without import_type=sales
    sales_only_xlsx = _make_xlsx_bytes(
        {
            "sales_history": [
                ["date", "store_id", "product_id", "units_sold"],
                ["2026-12-01", "STORE-001", "PROD-101", 5],
            ]
        }
    )
    sales_only_resp = client.post(
        "/api/v1/inventory/import",
        files={
            "file": (
                "sales_only.xlsx",
                sales_only_xlsx,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert sales_only_resp.status_code == 400
    assert sales_only_resp.json()["error_code"] == "MALFORMED_WORKSHEET"


def test_upload_exceeding_max_size_returns_413(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "MAX_UPLOAD_SIZE_BYTES", 50)

    csv_data = (
        b"store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price\n"
        b"STORE-001,PROD-101,Yogurt,Dairy,B1,10,2026-12-12,3.50\n"
    )
    resp = client.post(
        "/api/v1/inventory/import",
        files={"file": ("too_big.csv", csv_data, "text/csv")},
    )
    assert resp.status_code == 413
    assert resp.json()["error_code"] == "FILE_TOO_LARGE"
