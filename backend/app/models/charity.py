"""Charity ORM model representing recipient organizations."""

from typing import TYPE_CHECKING

from sqlalchemy import JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.donation import CollectionRecord, DonationRequest
    from app.models.user import User


class Charity(TimestampMixin, Base):
    """Registered charity or community kitchen eligible to request donations."""

    __tablename__ = "charities"

    id: Mapped[int] = mapped_column(primary_key=True)
    charity_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    location: Mapped[str | None] = mapped_column(String(200), nullable=True)
    accepted_categories: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    contact_email: Mapped[str | None] = mapped_column(String(150), nullable=True)

    users: Mapped[list["User"]] = relationship(back_populates="charity")
    donation_requests: Mapped[list["DonationRequest"]] = relationship(back_populates="charity")
    collection_records: Mapped[list["CollectionRecord"]] = relationship(back_populates="charity")
