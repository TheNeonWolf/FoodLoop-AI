"""Inventory batch ORM model."""

from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.donation import Donation
    from app.models.forecast import ForecastResult
    from app.models.product import Product
    from app.models.store import Store


class InventoryBatch(TimestampMixin, Base):
    """Batch-level inventory record keyed uniquely by (store_id, product_id, batch_code)."""

    __tablename__ = "inventory_batches"
    __table_args__ = (
        UniqueConstraint("store_id", "product_id", "batch_code", name="uq_inventory_store_product_batch"),
        CheckConstraint("stock_quantity >= 0", name="ck_inventory_stock_nonneg"),
        CheckConstraint("unit_price >= 0", name="ck_inventory_price_nonneg"),
        CheckConstraint(
            "status IN ('active', 'near_expiry', 'donated', 'expired')",
            name="ck_inventory_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True, nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True, nullable=False)
    batch_code: Mapped[str] = mapped_column(String(100), nullable=False)
    stock_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="active", nullable=False)

    store: Mapped["Store"] = relationship(back_populates="inventory_batches")
    product: Mapped["Product"] = relationship(back_populates="inventory_batches")
    forecasts: Mapped[list["ForecastResult"]] = relationship(back_populates="batch")
    donations: Mapped[list["Donation"]] = relationship(back_populates="batch")
