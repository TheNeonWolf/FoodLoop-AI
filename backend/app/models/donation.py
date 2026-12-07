"""Donation, DonationRequest, and CollectionRecord ORM models."""

from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.charity import Charity
    from app.models.forecast import ForecastResult
    from app.models.inventory import InventoryBatch
    from app.models.product import Product
    from app.models.store import Store


class Donation(TimestampMixin, Base):
    """Retailer-approved food donation listing with strict quantity balance invariants."""

    __tablename__ = "donations"
    __table_args__ = (
        CheckConstraint("quantity_listed > 0", name="ck_donation_qty_listed_pos"),
        CheckConstraint("quantity_reserved >= 0", name="ck_donation_qty_reserved_nonneg"),
        CheckConstraint("quantity_remaining >= 0", name="ck_donation_qty_remaining_nonneg"),
        CheckConstraint("quantity_collected >= 0", name="ck_donation_qty_collected_nonneg"),
        CheckConstraint(
            "quantity_listed = quantity_reserved + quantity_remaining + quantity_collected",
            name="ck_donation_qty_balance",
        ),
        CheckConstraint("unit_price >= 0", name="ck_donation_price_nonneg"),
        CheckConstraint(
            "status IN ('available', 'partially_claimed', 'claimed', 'completed', 'cancelled')",
            name="ck_donation_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True, nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True, nullable=False)
    batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("inventory_batches.id"), index=True, nullable=True
    )
    forecast_id: Mapped[int | None] = mapped_column(
        ForeignKey("forecast_results.id"), index=True, nullable=True
    )
    approved_by_user_code: Mapped[str | None] = mapped_column(String(64), nullable=True)

    quantity_listed: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity_reserved: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    quantity_remaining: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity_collected: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    unit_price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    expiry_date: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    pickup_window: Mapped[str | None] = mapped_column(String(120), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="available", index=True, nullable=False)

    store: Mapped["Store"] = relationship(back_populates="donations")
    product: Mapped["Product"] = relationship(back_populates="donations")
    batch: Mapped["InventoryBatch | None"] = relationship(back_populates="donations")
    forecast: Mapped["ForecastResult | None"] = relationship(back_populates="donations")
    requests: Mapped[list["DonationRequest"]] = relationship(
        back_populates="donation", cascade="all, delete-orphan"
    )
    collection_records: Mapped[list["CollectionRecord"]] = relationship(back_populates="donation")


class DonationRequest(TimestampMixin, Base):
    """Charity claim request against a donation listing."""

    __tablename__ = "donation_requests"
    __table_args__ = (
        CheckConstraint("requested_quantity > 0", name="ck_request_qty_pos"),
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'cancelled', 'collected')",
            name="ck_request_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    donation_id: Mapped[int] = mapped_column(
        ForeignKey("donations.id"), index=True, nullable=False
    )
    charity_id: Mapped[int] = mapped_column(ForeignKey("charities.id"), index=True, nullable=False)
    requested_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    match_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", index=True, nullable=False)

    donation: Mapped["Donation"] = relationship(back_populates="requests")
    charity: Mapped["Charity"] = relationship(back_populates="donation_requests")
    collection_record: Mapped["CollectionRecord | None"] = relationship(
        back_populates="donation_request", uselist=False
    )


class CollectionRecord(Base):
    """Immutable record of completed charity collection used for impact metrics."""

    __tablename__ = "collection_records"
    __table_args__ = (
        CheckConstraint("collected_quantity > 0", name="ck_collection_qty_pos"),
        CheckConstraint("estimated_value_saved >= 0", name="ck_collection_value_nonneg"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    donation_id: Mapped[int] = mapped_column(
        ForeignKey("donations.id"), index=True, nullable=False
    )
    donation_request_id: Mapped[int] = mapped_column(
        ForeignKey("donation_requests.id"), unique=True, nullable=False
    )
    charity_id: Mapped[int] = mapped_column(ForeignKey("charities.id"), index=True, nullable=False)
    collected_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    estimated_value_saved: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    collected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    donation: Mapped["Donation"] = relationship(back_populates="collection_records")
    donation_request: Mapped["DonationRequest"] = relationship(back_populates="collection_record")
    charity: Mapped["Charity"] = relationship(back_populates="collection_records")
