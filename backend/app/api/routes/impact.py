"""Impact analytics endpoint."""

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.schemas.impact import ImpactResponse
from app.services.impact_service import get_impact_stats

router = APIRouter(tags=["impact"])


@router.get(
    "/impact",
    response_model=ImpactResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve rescued food impact statistics",
)
def get_impact(
    store_id: str | None = Query(default=None, description="Filter impact by store_code"),
    charity_id: str | None = Query(default=None, description="Filter impact by charity_code"),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> ImpactResponse:
    """Aggregate rescued food impact strictly from completed collection records."""
    return get_impact_stats(
        db=db,
        store_code=store_id,
        charity_code=charity_id,
        demo_user_id=x_demo_user_id,
    )
