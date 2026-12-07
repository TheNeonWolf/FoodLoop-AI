"""Store ORM model representing a participating retailer location."""

from typing import TYPE_CHECKING

from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.donation import Donation
    from app.models.forecast import ForecastResult
    from app.models.inventory import InventoryBatch
    from app.models.sales import SalesRecord
    from app.models.user import User


class Store(TimestampMixin, Base):
    """Retail store or supermarket branch uploading inventory data."""

    __tablename__ = "stores"

    id: Mapped[int] = mapped_column(primary_key=True)
    store_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    contact_email: Mapped[str | None] = mapped_column(String(150), nullable=True)

    users: Mapped[list["User"]] = relationship(back_populates="store")
    inventory_batches: Mapped[list["InventoryBatch"]] = relationship(
        back_populates="store", cascade="all, delete-orphan"
    )
    sales_records: Mapped[list["SalesRecord"]] = relationship(
        back_populates="store", cascade="all, delete-orphan"
    )
    forecasts: Mapped[list["ForecastResult"]] = relationship(back_populates="store")
    donations: Mapped[list["Donation"]] = relationship(back_populates="store")
