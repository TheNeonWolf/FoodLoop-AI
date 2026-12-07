"""Historical daily aggregate sales ORM model."""

from datetime import date
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, Date, ForeignKey, Integer, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.product import Product
    from app.models.store import Store


class SalesRecord(TimestampMixin, Base):
    """Daily aggregate units sold per (sale_date, store_id, product_id)."""

    __tablename__ = "sales_records"
    __table_args__ = (
        UniqueConstraint("sale_date", "store_id", "product_id", name="uq_sales_date_store_product"),
        CheckConstraint("units_sold >= 0", name="ck_sales_units_nonneg"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    sale_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True, nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True, nullable=False)
    units_sold: Mapped[int] = mapped_column(Integer, nullable=False)

    store: Mapped["Store"] = relationship(back_populates="sales_records")
    product: Mapped["Product"] = relationship(back_populates="sales_records")
