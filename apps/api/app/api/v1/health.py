from typing import Any, Dict, Optional
from fastapi import APIRouter, Response, status
from pydantic import BaseModel
from app.core.config import settings
from app.core.database import check_database_health_sync

router = APIRouter(tags=["Health"])


class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    environment: str
    is_ready: bool
    database: Dict[str, Any]


@router.get("/health", response_model=HealthResponse)
async def get_health(response: Response = None) -> HealthResponse:
    """
    Health check endpoint distinguishing application liveness from database readiness.
    Production database unavailability will not be reported as healthy.
    """
    db_status = check_database_health_sync()

    # Determine readiness:
    # In production, database must be connected.
    # In non-production, placeholder unconfigured status is tolerated for local dev.
    is_configured = settings.SUPABASE_URL != "https://your-project.supabase.co"
    if is_configured:
        is_ready = db_status.get("status") == "connected"
    else:
        is_ready = settings.ENV != "production"

    if not is_ready:
        if response:
            response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        overall_status = "degraded"
    else:
        overall_status = "ok"

    return HealthResponse(
        status=overall_status,
        app=settings.PROJECT_NAME,
        version=settings.VERSION,
        environment=settings.ENV,
        is_ready=is_ready,
        database=db_status,
    )
