"""Export all ORM models so SQLAlchemy metadata discovers every table."""

from app.models.charity import Charity
from app.models.donation import CollectionRecord, Donation, DonationRequest
from app.models.forecast import ForecastResult
from app.models.inventory import InventoryBatch
from app.models.product import Product
from app.models.sales import SalesRecord
from app.models.store import Store
from app.models.user import User

__all__ = [
    "Charity",
    "CollectionRecord",
    "Donation",
    "DonationRequest",
    "ForecastResult",
    "InventoryBatch",
    "Product",
    "SalesRecord",
    "Store",
    "User",
]
