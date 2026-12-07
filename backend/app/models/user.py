"""User ORM model for lightweight demo-level actor attribution."""

from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin

if TYPE_CHECKING:
    from app.models.charity import Charity
    from app.models.store import Store


class User(TimestampMixin, Base):
    """Lightweight demo user record (not production authentication)."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('retailer', 'charity', 'admin')", name="ck_user_role_valid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    email: Mapped[str] = mapped_column(String(150), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)
    store_id: Mapped[int | None] = mapped_column(ForeignKey("stores.id"), nullable=True)
    charity_id: Mapped[int | None] = mapped_column(ForeignKey("charities.id"), nullable=True)

    store: Mapped["Store | None"] = relationship(back_populates="users")
    charity: Mapped["Charity | None"] = relationship(back_populates="users")
