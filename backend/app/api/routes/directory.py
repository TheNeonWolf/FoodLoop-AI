"""Supporting directory endpoints for stores and charities."""

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.schemas.directory import CharityListResponse, StoreListResponse
from app.services.directory_service import list_charities, list_stores

router = APIRouter(tags=["directory"])


@router.get(
    "/stores",
    response_model=StoreListResponse,
    status_code=status.HTTP_200_OK,
    summary="List participating retail stores",
)
def get_stores(
    search: str | None = Query(default=None, description="Search store_id, name, or location"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> StoreListResponse:
    """Return paginated stores for frontend dropdowns and scoping."""
    return list_stores(db=db, search=search, limit=limit, offset=offset)


@router.get(
    "/charities",
    response_model=CharityListResponse,
    status_code=status.HTTP_200_OK,
    summary="List partner charities",
)
def get_charities(
    category: str | None = Query(default=None, description="Filter by accepted food category"),
    search: str | None = Query(default=None, description="Search charity_id, name, or location"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> CharityListResponse:
    """Return paginated charities with optional category and search filters."""
    return list_charities(db=db, category=category, search=search, limit=limit, offset=offset)
