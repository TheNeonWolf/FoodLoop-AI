"""Surplus forecast result ORM model."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base

if TYPE_CHECKING:
    from app.models.donation import Donation
    from app.models.inventory import InventoryBatch
    from app.models.product import Product
    from app.models.store import Store


class ForecastResult(Base):
    """Advisory surplus prediction generated via Person 2's forecasting interface."""

    __tablename__ = "forecast_results"
    __table_args__ = (
        CheckConstraint("predicted_surplus_qty >= 0", name="ck_forecast_surplus_nonneg"),
        CheckConstraint(
            "confidence_score >= 0.0 AND confidence_score <= 1.0",
            name="ck_forecast_confidence_range",
        ),
        CheckConstraint("forecast_horizon_days > 0", name="ck_forecast_horizon_pos"),
        CheckConstraint(
            "status IN ('pending_review', 'approved', 'dismissed')",
            name="ck_forecast_status_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True, nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True, nullable=False)
    batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("inventory_batches.id"), index=True, nullable=True
    )
    predicted_surplus_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    confidence_score: Mapped[float] = mapped_column(Float, nullable=False)
    forecast_horizon_days: Mapped[int] = mapped_column(Integer, default=3, nullable=False)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="pending_review", nullable=False)
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    store: Mapped["Store"] = relationship(back_populates="forecasts")
    product: Mapped["Product"] = relationship(back_populates="forecasts")
    batch: Mapped["InventoryBatch | None"] = relationship(back_populates="forecasts")
    donations: Mapped[list["Donation"]] = relationship(back_populates="forecast")
