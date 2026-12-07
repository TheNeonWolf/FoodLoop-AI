"""Product catalog ORM model."""

from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.donation import Donation
    from app.models.forecast import ForecastResult
    from app.models.inventory import InventoryBatch
    from app.models.sales import SalesRecord


class Product(TimestampMixin, Base):
    """Master product metadata shared across stores and batches."""

    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("default_unit_price >= 0", name="ck_product_price_nonneg"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    product_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    product_name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    default_unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)

    inventory_batches: Mapped[list["InventoryBatch"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    sales_records: Mapped[list["SalesRecord"]] = relationship(
        back_populates="product", cascade="all, delete-orphan"
    )
    forecasts: Mapped[list["ForecastResult"]] = relationship(back_populates="product")
    donations: Mapped[list["Donation"]] = relationship(back_populates="product")
