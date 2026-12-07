"""Excel (.xlsx) and CSV (.csv) parsing and row-level validation utilities."""

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from io import BytesIO
import math
from pathlib import Path
from typing import Any, Literal
import zipfile

import pandas as pd
from openpyxl.utils.exceptions import InvalidFileException

from app.schemas.inventory import ImportRowError

SUPPORTED_EXTENSIONS = {".xlsx", ".csv"}

INVENTORY_REQUIRED_COLUMNS = (
    "store_id",
    "product_id",
    "product_name",
    "category",
    "batch_id",
    "stock_quantity",
    "expiry_date",
    "unit_price",
)

SALES_REQUIRED_COLUMNS = (
    "date",
    "store_id",
    "product_id",
    "units_sold",
)

_EXCEL_EPOCH = date(1899, 12, 30)
_DATE_FORMATS = ("%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%d-%m-%Y")


class FileValidationError(Exception):
    """Raised when an uploaded file fails file-level or structural checks."""

    def __init__(
        self,
        error_code: str,
        message: str,
        status_code: int = 400,
        errors: list[ImportRowError] | None = None,
    ) -> None:
        super().__init__(message)
        self.error_code = error_code
        self.message = message
        self.status_code = status_code
        self.errors = errors or []


@dataclass(slots=True)
class ParsedInventoryRow:
    """Validated inventory batch row ready for database UPSERT."""

    row_number: int
    store_code: str
    product_code: str
    product_name: str
    category: str
    batch_code: str
    stock_quantity: int
    expiry_date: date
    unit_price: Decimal


@dataclass(slots=True)
class ParsedSalesRow:
    """Validated daily aggregate sales row ready for database UPSERT."""

    row_number: int
    sale_date: date
    store_code: str
    product_code: str
    units_sold: int


@dataclass(slots=True)
class ParsedWorkbookData:
    """Structured output from parsing an uploaded .xlsx or .csv file."""

    inventory_total_rows: int = 0
    inventory_rows: list[ParsedInventoryRow] = field(default_factory=list)
    inventory_rejected_rows: int = 0
    sales_total_rows: int = 0
    sales_rows: list[ParsedSalesRow] = field(default_factory=list)
    sales_rejected_rows: int = 0
    has_inventory: bool = False
    has_sales: bool = False
    errors: list[ImportRowError] = field(default_factory=list)


def _normalize_header(column_name: Any) -> str:
    return str(column_name).strip().lower().replace(" ", "_")


def _is_blank_cell(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, float) and math.isnan(value):
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def _raw_str(value: Any) -> str | None:
    if _is_blank_cell(value):
        return None
    return str(value).strip()


def _parse_non_empty_str(value: Any) -> tuple[str | None, str | None, str | None]:
    if _is_blank_cell(value):
        return None, "MISSING_VALUE", "Value is required and cannot be empty"
    text_val = str(value).strip()
    if not text_val:
        return None, "MISSING_VALUE", "Value is required and cannot be empty"
    return text_val, None, None


def _parse_non_negative_int(value: Any, field_name: str) -> tuple[int | None, str | None, str | None]:
    if _is_blank_cell(value):
        return None, "MISSING_VALUE", f"{field_name} is required"
    if isinstance(value, bool):
        return None, "INVALID_VALUE", f"{field_name} must be a non-negative integer"

    if isinstance(value, int):
        parsed = value
    elif isinstance(value, float):
        if not math.isfinite(value) or not value.is_integer():
            return None, "INVALID_VALUE", f"{field_name} must be a non-negative integer"
        parsed = int(value)
    else:
        text_val = str(value).strip()
        try:
            dec = Decimal(text_val)
        except InvalidOperation:
            return None, "INVALID_VALUE", f"{field_name} must be a non-negative integer"
        if not dec.is_finite() or dec != dec.to_integral_value():
            return None, "INVALID_VALUE", f"{field_name} must be a non-negative integer"
        parsed = int(dec)

    if parsed < 0:
        return None, "INVALID_VALUE", f"{field_name} must be a non-negative integer"
    return parsed, None, None


def _parse_non_negative_decimal(
    value: Any, field_name: str
) -> tuple[Decimal | None, str | None, str | None]:
    if _is_blank_cell(value):
        return None, "MISSING_VALUE", f"{field_name} is required"
    if isinstance(value, bool):
        return None, "INVALID_VALUE", f"{field_name} must be a non-negative number"

    try:
        dec = Decimal(str(value).strip())
    except InvalidOperation:
        return None, "INVALID_VALUE", f"{field_name} must be a non-negative number"

    if not dec.is_finite() or dec < 0:
        return None, "INVALID_VALUE", f"{field_name} must be a non-negative number"

    return dec.quantize(Decimal("0.01")), None, None


def _parse_date_value(value: Any, field_name: str) -> tuple[date | None, str | None, str | None]:
    if _is_blank_cell(value):
        return None, "MISSING_VALUE", f"{field_name} is required"

    if isinstance(value, pd.Timestamp):
        if pd.isna(value):
            return None, "MISSING_VALUE", f"{field_name} is required"
        return value.date(), None, None
    if isinstance(value, datetime):
        return value.date(), None, None
    if isinstance(value, date):
        return value, None, None

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if math.isfinite(value) and 1 <= value <= 2958465:
            return _EXCEL_EPOCH + timedelta(days=int(value)), None, None
        return None, "INVALID_DATE", f"{field_name} is not a valid date"

    text_val = str(value).strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text_val, fmt).date(), None, None
        except ValueError:
            continue

    # Accept full ISO timestamps such as "2026-12-12T00:00:00"
    try:
        return datetime.fromisoformat(text_val.replace("Z", "+00:00")).date(), None, None
    except ValueError:
        return (
            None,
            "INVALID_DATE",
            f"{field_name} must be a valid date (e.g. YYYY-MM-DD or DD/MM/YYYY)",
        )


def _check_raw_duplicate_headers(raw_headers: list[Any], sheet_name: str) -> None:
    """Detect duplicate column headers before pandas auto-renames them (e.g. col.1)."""
    normalized: list[str] = []
    for col in raw_headers:
        if _is_blank_cell(col):
            continue
        norm = _normalize_header(col)
        if norm in normalized:
            raise FileValidationError(
                error_code="MALFORMED_WORKSHEET",
                message=f"Worksheet '{sheet_name}' contains duplicate column header '{norm}'",
            )
        normalized.append(norm)


def _dataframe_from_raw_rows(raw_df: pd.DataFrame, sheet_name: str) -> pd.DataFrame:
    """Promote row 0 to headers after checking for duplicate column names."""
    if raw_df.empty:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message=f"Worksheet '{sheet_name}' is empty",
        )

    raw_headers = raw_df.iloc[0].tolist()
    _check_raw_duplicate_headers(raw_headers, sheet_name)

    df = raw_df.iloc[1:].reset_index(drop=True)
    df.columns = [
        f"Unnamed: {idx}" if _is_blank_cell(col) else col
        for idx, col in enumerate(raw_headers)
    ]
    return df


def _clean_dataframe(df: pd.DataFrame, sheet_name: str) -> pd.DataFrame:
    if df.empty and len(df.columns) == 0:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message=f"Worksheet '{sheet_name}' is empty",
        )

    # Drop trailing blank Excel columns ("Unnamed: N") only when all cells in them are blank.
    keep_cols: list[Any] = []
    for col in df.columns:
        col_str = str(col).strip()
        if col_str.startswith("Unnamed:") and df[col].map(_is_blank_cell).all():
            continue
        keep_cols.append(col)
    df = df[keep_cols]

    normalized_cols = [_normalize_header(col) for col in df.columns]
    if len(normalized_cols) != len(set(normalized_cols)):
        raise FileValidationError(
            error_code="MALFORMED_WORKSHEET",
            message=f"Worksheet '{sheet_name}' contains duplicate column headers",
        )

    df = df.copy()
    df.columns = normalized_cols
    return df


def _validate_required_columns(
    df: pd.DataFrame, required_columns: tuple[str, ...], sheet_name: str
) -> None:
    missing = [col for col in required_columns if col not in df.columns]
    if missing:
        errors = [
            ImportRowError(
                sheet=sheet_name,
                row_number=1,
                field=col,
                error_code="MISSING_REQUIRED_COLUMN",
                message=f"Required column '{col}' is missing from '{sheet_name}'",
                raw_value=None,
            )
            for col in missing
        ]
        raise FileValidationError(
            error_code="MISSING_REQUIRED_COLUMNS",
            message=f"Missing required column(s) in '{sheet_name}': {', '.join(missing)}",
            errors=errors,
        )


def _iter_non_blank_rows(df: pd.DataFrame) -> list[tuple[int, pd.Series]]:
    rows: list[tuple[int, pd.Series]] = []
    for idx, row in df.iterrows():
        if all(_is_blank_cell(val) for val in row.values):
            continue
        # Header is row 1; DataFrame index 0 corresponds to spreadsheet row 2.
        rows.append((int(idx) + 2, row))
    return rows


def _parse_inventory_dataframe(
    df: pd.DataFrame, sheet_name: str = "inventory"
) -> tuple[int, list[ParsedInventoryRow], int, list[ImportRowError]]:
    df = _clean_dataframe(df, sheet_name)
    _validate_required_columns(df, INVENTORY_REQUIRED_COLUMNS, sheet_name)

    non_blank_rows = _iter_non_blank_rows(df)
    if not non_blank_rows:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message=f"Worksheet '{sheet_name}' contains headers but no data rows",
        )

    valid_rows: list[ParsedInventoryRow] = []
    errors: list[ImportRowError] = []
    rejected_count = 0

    for row_num, row in non_blank_rows:
        row_errors: list[ImportRowError] = []

        store_code, code, msg = _parse_non_empty_str(row["store_id"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="store_id",
                    error_code=code,
                    message=msg or "Invalid store_id",
                    raw_value=_raw_str(row["store_id"]),
                )
            )

        product_code, code, msg = _parse_non_empty_str(row["product_id"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="product_id",
                    error_code=code,
                    message=msg or "Invalid product_id",
                    raw_value=_raw_str(row["product_id"]),
                )
            )

        product_name, code, msg = _parse_non_empty_str(row["product_name"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="product_name",
                    error_code=code,
                    message=msg or "Invalid product_name",
                    raw_value=_raw_str(row["product_name"]),
                )
            )

        category, code, msg = _parse_non_empty_str(row["category"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="category",
                    error_code=code,
                    message=msg or "Invalid category",
                    raw_value=_raw_str(row["category"]),
                )
            )

        batch_code, code, msg = _parse_non_empty_str(row["batch_id"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="batch_id",
                    error_code=code,
                    message=msg or "Invalid batch_id",
                    raw_value=_raw_str(row["batch_id"]),
                )
            )

        stock_qty, code, msg = _parse_non_negative_int(row["stock_quantity"], "stock_quantity")
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="stock_quantity",
                    error_code=code,
                    message=msg or "Invalid stock_quantity",
                    raw_value=_raw_str(row["stock_quantity"]),
                )
            )

        expiry_dt, code, msg = _parse_date_value(row["expiry_date"], "expiry_date")
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="expiry_date",
                    error_code=code,
                    message=msg or "Invalid expiry_date",
                    raw_value=_raw_str(row["expiry_date"]),
                )
            )

        unit_price, code, msg = _parse_non_negative_decimal(row["unit_price"], "unit_price")
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="unit_price",
                    error_code=code,
                    message=msg or "Invalid unit_price",
                    raw_value=_raw_str(row["unit_price"]),
                )
            )

        if row_errors:
            rejected_count += 1
            errors.extend(row_errors)
            continue

        assert (
            store_code is not None
            and product_code is not None
            and product_name is not None
            and category is not None
            and batch_code is not None
            and stock_qty is not None
            and expiry_dt is not None
            and unit_price is not None
        )
        valid_rows.append(
            ParsedInventoryRow(
                row_number=row_num,
                store_code=store_code,
                product_code=product_code,
                product_name=product_name,
                category=category,
                batch_code=batch_code,
                stock_quantity=stock_qty,
                expiry_date=expiry_dt,
                unit_price=unit_price,
            )
        )

    return len(non_blank_rows), valid_rows, rejected_count, errors


def _parse_sales_dataframe(
    df: pd.DataFrame, sheet_name: str = "sales_history"
) -> tuple[int, list[ParsedSalesRow], int, list[ImportRowError]]:
    df = _clean_dataframe(df, sheet_name)
    _validate_required_columns(df, SALES_REQUIRED_COLUMNS, sheet_name)

    non_blank_rows = _iter_non_blank_rows(df)
    if not non_blank_rows:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message=f"Worksheet '{sheet_name}' contains headers but no data rows",
        )

    valid_rows: list[ParsedSalesRow] = []
    errors: list[ImportRowError] = []
    rejected_count = 0

    for row_num, row in non_blank_rows:
        row_errors: list[ImportRowError] = []

        sale_dt, code, msg = _parse_date_value(row["date"], "date")
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="date",
                    error_code=code,
                    message=msg or "Invalid date",
                    raw_value=_raw_str(row["date"]),
                )
            )

        store_code, code, msg = _parse_non_empty_str(row["store_id"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="store_id",
                    error_code=code,
                    message=msg or "Invalid store_id",
                    raw_value=_raw_str(row["store_id"]),
                )
            )

        product_code, code, msg = _parse_non_empty_str(row["product_id"])
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="product_id",
                    error_code=code,
                    message=msg or "Invalid product_id",
                    raw_value=_raw_str(row["product_id"]),
                )
            )

        units_sold, code, msg = _parse_non_negative_int(row["units_sold"], "units_sold")
        if code:
            row_errors.append(
                ImportRowError(
                    sheet=sheet_name,
                    row_number=row_num,
                    field="units_sold",
                    error_code=code,
                    message=msg or "Invalid units_sold",
                    raw_value=_raw_str(row["units_sold"]),
                )
            )

        if row_errors:
            rejected_count += 1
            errors.extend(row_errors)
            continue

        assert (
            sale_dt is not None
            and store_code is not None
            and product_code is not None
            and units_sold is not None
        )
        valid_rows.append(
            ParsedSalesRow(
                row_number=row_num,
                sale_date=sale_dt,
                store_code=store_code,
                product_code=product_code,
                units_sold=units_sold,
            )
        )

    return len(non_blank_rows), valid_rows, rejected_count, errors


def _read_csv_dataframe(content: bytes, logical_name: str) -> pd.DataFrame:
    try:
        raw_df = pd.read_csv(
            BytesIO(content),
            header=None,
            dtype=str,
            keep_default_na=False,
            encoding="utf-8-sig",
        )
    except UnicodeDecodeError as exc:
        raise FileValidationError(
            error_code="MALFORMED_FILE",
            message="CSV file must be UTF-8 encoded",
        ) from exc
    except pd.errors.EmptyDataError as exc:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message="Uploaded CSV file is empty",
        ) from exc
    except pd.errors.ParserError as exc:
        raise FileValidationError(
            error_code="MALFORMED_FILE",
            message=f"Could not parse CSV file: {exc}",
        ) from exc
    return _dataframe_from_raw_rows(raw_df, logical_name)


def _read_excel_sheet_dataframe(
    excel_file: pd.ExcelFile, sheet_name: str, logical_name: str
) -> pd.DataFrame:
    raw_df = pd.read_excel(
        excel_file,
        sheet_name=sheet_name,
        header=None,
        dtype=object,
        keep_default_na=False,
    )
    return _dataframe_from_raw_rows(raw_df, logical_name)


def _find_sheet(sheet_names: list[str], target_lower: str) -> str | None:
    for name in sheet_names:
        if name.strip().lower() == target_lower:
            return name
    return None


def parse_upload_file(
    filename: str | None,
    content: bytes,
    import_type: Literal["auto", "inventory", "sales"] = "auto",
) -> ParsedWorkbookData:
    """Validate file format and parse inventory/sales rows from .xlsx or .csv."""
    if not filename:
        raise FileValidationError(
            error_code="MISSING_FILENAME",
            message="Uploaded file must have a filename",
        )

    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise FileValidationError(
            error_code="UNSUPPORTED_FILE_FORMAT",
            message=f"Unsupported file format '{ext or 'unknown'}'. Only .xlsx and .csv files are supported for MVP.",
        )

    if not content or len(content.strip()) == 0:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message="Uploaded file is empty",
        )

    result = ParsedWorkbookData()

    if ext == ".csv":
        if import_type == "sales":
            df = _read_csv_dataframe(content, "sales_history")
            total, rows, rejected, errs = _parse_sales_dataframe(df, sheet_name="sales_history")
            result.has_sales = True
            result.sales_total_rows = total
            result.sales_rows = rows
            result.sales_rejected_rows = rejected
            result.errors.extend(errs)
        else:
            df = _read_csv_dataframe(content, "inventory")
            total, rows, rejected, errs = _parse_inventory_dataframe(df, sheet_name="inventory")
            result.has_inventory = True
            result.inventory_total_rows = total
            result.inventory_rows = rows
            result.inventory_rejected_rows = rejected
            result.errors.extend(errs)
        return result

    # Excel (.xlsx) handling
    try:
        excel_file = pd.ExcelFile(BytesIO(content), engine="openpyxl")
    except (zipfile.BadZipFile, InvalidFileException, ValueError, EOFError, OSError) as exc:
        raise FileValidationError(
            error_code="MALFORMED_FILE",
            message="Could not read Excel (.xlsx) workbook; file may be corrupt or invalid",
        ) from exc

    sheet_names = list(excel_file.sheet_names)
    if not sheet_names:
        raise FileValidationError(
            error_code="EMPTY_FILE",
            message="Excel workbook contains no worksheets",
        )

    if import_type == "sales":
        sales_sheet = (
            _find_sheet(sheet_names, "sales_history")
            or _find_sheet(sheet_names, "sales")
            or sheet_names[0]
        )
        df_sales = _read_excel_sheet_dataframe(excel_file, sales_sheet, "sales_history")
        total, rows, rejected, errs = _parse_sales_dataframe(df_sales, sheet_name="sales_history")
        result.has_sales = True
        result.sales_total_rows = total
        result.sales_rows = rows
        result.sales_rejected_rows = rejected
        result.errors.extend(errs)
        return result

    # import_type in ("auto", "inventory")
    inv_sheet = _find_sheet(sheet_names, "inventory") or sheet_names[0]
    if inv_sheet.strip().lower() == "sales_history" and _find_sheet(sheet_names, "inventory") is None:
        raise FileValidationError(
            error_code="MALFORMED_WORKSHEET",
            message="Workbook only contains 'sales_history' worksheet; no inventory worksheet found",
        )

    df_inv = _read_excel_sheet_dataframe(excel_file, inv_sheet, "inventory")
    total, rows, rejected, errs = _parse_inventory_dataframe(df_inv, sheet_name="inventory")
    result.has_inventory = True
    result.inventory_total_rows = total
    result.inventory_rows = rows
    result.inventory_rejected_rows = rejected
    result.errors.extend(errs)

    if import_type == "auto":
        sales_sheet = _find_sheet(sheet_names, "sales_history")
        if sales_sheet and sales_sheet != inv_sheet:
            df_sales = _read_excel_sheet_dataframe(excel_file, sales_sheet, "sales_history")
            s_total, s_rows, s_rejected, s_errs = _parse_sales_dataframe(
                df_sales, sheet_name="sales_history"
            )
            result.has_sales = True
            result.sales_total_rows = s_total
            result.sales_rows = s_rows
            result.sales_rejected_rows = s_rejected
            result.errors.extend(s_errs)

    return result
