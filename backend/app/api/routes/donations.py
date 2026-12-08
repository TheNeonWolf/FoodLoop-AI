"""Donation listing API routes (Stage D2)."""

from datetime import date

from fastapi import APIRouter, Depends, Header, Query, status
from sqlalchemy.orm import Session

from app.database.connection import get_db
from app.schemas.donation import (
    DonationCreate,
    DonationItem,
    DonationListResponse,
    DonationRequestCreate,
    DonationRequestItem,
    DonationRequestListResponse,
    DonationRequestStatus,
    DonationRequestStatusUpdate,
    DonationRequestStatusUpdateResponse,
    DonationStatus,
)
from app.services.donation_service import (
    create_donation,
    create_donation_request,
    list_donation_requests,
    list_donations,
    update_request_status,
)

router = APIRouter(tags=["donations"])


@router.post(
    "/donations",
    response_model=DonationItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a retailer-approved food donation listing",
)
def post_donation(
    payload: DonationCreate,
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> DonationItem:
    """Explicitly approve and publish a donation listing without over-allocating batch stock."""
    return create_donation(db=db, payload=payload, demo_user_id=x_demo_user_id)


@router.get(
    "/donations",
    response_model=DonationListResponse,
    status_code=status.HTTP_200_OK,
    summary="List and filter food donation listings",
)
def get_donations(
    store_id: str | None = Query(default=None, description="Filter by store_code"),
    category: str | None = Query(default=None, description="Filter by food category"),
    status_param: DonationStatus | None = Query(
        default=None,
        alias="status",
        description="Filter by donation status",
    ),
    only_available: bool = Query(
        default=True,
        description="When true, return only listings with quantity_remaining > 0",
    ),
    expiring_before: date | None = Query(
        default=None,
        description="Return listings expiring on or before YYYY-MM-DD",
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> DonationListResponse:
    """Retrieve and filter donation listings (scoped for retailers; open across stores for charities)."""
    return list_donations(
        db=db,
        store_code=store_id,
        category=category,
        status_filter=status_param,
        only_available=only_available,
        expiring_before=expiring_before,
        limit=limit,
        offset=offset,
        demo_user_id=x_demo_user_id,
    )


@router.post(
    "/donations/{donation_id}/requests",
    response_model=DonationRequestItem,
    status_code=status.HTTP_201_CREATED,
    summary="Submit a charity request for an available donation listing",
)
def post_donation_request(
    donation_id: int,
    payload: DonationRequestCreate,
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> DonationRequestItem:
    """Create a pending charity claim request without reserving inventory yet."""
    return create_donation_request(
        db=db,
        donation_id=donation_id,
        payload=payload,
        demo_user_id=x_demo_user_id,
    )


@router.get(
    "/requests",
    response_model=DonationRequestListResponse,
    status_code=status.HTTP_200_OK,
    summary="List charity donation requests",
)
def get_donation_requests(
    donation_id: int | None = Query(default=None, description="Filter by donation ID"),
    store_id: str | None = Query(default=None, description="Filter by store_code"),
    charity_id: str | None = Query(default=None, description="Filter by charity_code"),
    status_param: DonationRequestStatus | None = Query(
        default=None,
        alias="status",
        description="Filter by request status",
    ),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> DonationRequestListResponse:
    """Retrieve charity requests scoped to the caller's store or charity when X-Demo-User-Id is set."""
    return list_donation_requests(
        db=db,
        donation_id=donation_id,
        store_code=store_id,
        charity_code=charity_id,
        status_filter=status_param,
        limit=limit,
        offset=offset,
        demo_user_id=x_demo_user_id,
    )


@router.patch(
    "/requests/{request_id}/status",
    response_model=DonationRequestStatusUpdateResponse,
    status_code=status.HTTP_200_OK,
    summary="Update charity request status (approve, reject, cancel, or collect)",
)
def patch_request_status(
    request_id: int,
    payload: DonationRequestStatusUpdate,
    x_demo_user_id: str | None = Header(default=None, alias="X-Demo-User-Id"),
    db: Session = Depends(get_db),
) -> DonationRequestStatusUpdateResponse:
    """Atomically transition request status and update donation/inventory quantities."""
    return update_request_status(
        db=db,
        request_id=request_id,
        payload=payload,
        demo_user_id=x_demo_user_id,
    )
