"""
TrackFlow Incident Analysis API — entry point.

Run with::

    uvicorn services.api.main:app --reload

"""
from __future__ import annotations

import logging
import os
import tempfile
import time
from collections import OrderedDict
from contextlib import asynccontextmanager
from pathlib import Path
from threading import Lock
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from scripts.incidents.analyzer import analyze_records, export_results_csv, load_csv
from scripts.incidents import CsvLoadError
from services.api.auth_database import AuthStoreUnavailable
from services.api.auth_models import UserInDB
from services.api.auth_security import get_current_user
from services.api.database import create_db_and_tables
from services.api.routes.auth import router as auth_router
from services.api.routes.access import router as access_router
from services.api.routes.inventory import router as inventory_router
from services.api.routes.rag import router as rag_router
from services.api.routes.rfp import router as rfp_router
from services.api.routes.support import router as support_router
from services.api.routes.profiles import router as profiles_router
from services.api.routes.suppliers import router as suppliers_router
from services.api.routes.telemetry import router as telemetry_router
from services.api.routes.users import router as users_router
from services.api.chat.router import router as chat_router
from services.reporting.router import router as reporting_router
from services.task_queue.router import router as task_router
from services.incidents.router import router as operational_incidents_router

logger = logging.getLogger(__name__)
timing_logger = logging.getLogger("api.timing")
timing_logger.setLevel(logging.INFO)
if not timing_logger.handlers:
    timing_handler = logging.StreamHandler()
    timing_handler.setFormatter(logging.Formatter("%(message)s"))
    timing_logger.addHandler(timing_handler)
timing_logger.propagate = False

# Reserved for the later forwarding integration.  The local route remains the
# receiver for now; reading this value establishes the backend configuration
# contract without sending telemetry anywhere else.
TELEMETRY_ENDPOINT = os.getenv(
    "TELEMETRY_ENDPOINT",
    "http://localhost:8000/telemetry/events",
)


class HealthResponse(BaseModel):
    """Stable JSON response for the service health check."""

    status: str


class IncidentAnalysisResponse(BaseModel):
    """Aggregate result returned by the incident analysis endpoint."""

    total_records: int
    valid_records: int
    invalid_records: int
    invalid_breakdown: dict[str, int]
    category_breakdown: dict[str, int]
    status_breakdown: dict[str, int]
    country_breakdown: dict[str, int]
    closed_scored: int
    score_distribution: dict[int, int]
    average_satisfaction: float


# ── Application lifecycle ───────────────────────────────────────────────────


@asynccontextmanager
async def lifespan(application: FastAPI):
    """FastAPI lifespan — runs startup logic before serving traffic.

    On startup, initializes SQLModel tables (SKU, StockEntry, StockExit)
    via ``create_db_and_tables()``.

    If ``DATABASE_URL`` is not set, the database cannot be reached, or
    table creation fails, the error **propagates** and the application
    fails to start.  This is intentional: TrackFlow requires PostgreSQL
    for inventory.

    Tables are created only if they do not exist (no data loss).
    """
    # ── Startup ─────────────────────────────────────────────────────────
    create_db_and_tables()

    import asyncio

    from services.rfp_approval.activation_request import (
        activation_enabled,
    )

    runner = None

    if activation_enabled():
        from services.rfp_approval.activation_runner import (
            ActivationRunner,
        )

        runner = ActivationRunner(
            environment=os.getenv("TRACKFLOW_ENVIRONMENT", "")
        )
        runner.start()

    try:
        yield
    finally:
        if runner is not None:
            await asyncio.to_thread(runner.stop)

    # ── Shutdown ────────────────────────────────────────────────────────
    # Nothing to tear down at this point.

    # ── Shutdown ────────────────────────────────────────────────────────
    # Nothing to tear down at this point.


# ── CORS (development) ──────────────────────────────────────────────────────
#
# Allow the Next.js dev servers (website on localhost:3000 and backoffice on
# localhost:3001) to call this API directly.
# These origins are explicit — no wildcard — and only cover local development.
# In production, replace with the actual frontend domain(s).

_DEV_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:3001",
    "http://127.0.0.1:3001",
]

# Allow this repository's current Codespace frontend origins on ports 3000 and
# 3001 when running in GitHub Codespaces.
_codespace_name = os.getenv("CODESPACE_NAME")
_codespaces_domain = os.getenv("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN")

if _codespace_name and _codespaces_domain:
    for _frontend_port in (3000, 3001):
        _DEV_ORIGINS.append(
            f"https://{_codespace_name}-{_frontend_port}.{_codespaces_domain}"
        )

app = FastAPI(
    title="TrackFlow Incident Analysis API",
    version="0.2.0",
    description=(
        "Incident validation, aggregation, and export for the TrackFlow "
        "logistics platform. "
        "Business logic is provided by the ``scripts.incidents`` package."
    ),
    lifespan=lifespan,
)


@app.exception_handler(AuthStoreUnavailable)
async def _auth_store_unavailable(_request: Request, _error: AuthStoreUnavailable) -> JSONResponse:
    return JSONResponse(status_code=503, content={"detail": "Authentication storage is temporarily unavailable"})

# ── Allowed file extensions for upload validation ────────────────────────────

_ALLOWED_EXTENSIONS = frozenset({".csv"})

app.add_middleware(
    CORSMiddleware,
    allow_origins=_DEV_ORIGINS,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "X-TrackFlow-Error-Code", "X-TrackFlow-Run-ID"],
)


@app.middleware("http")
async def log_request_timing(request: Request, call_next):
    """Correlate and log the total duration and status of each HTTP request."""
    incoming_request_id = request.headers.get("X-Request-ID")
    try:
        parsed_request_id = UUID(incoming_request_id or "")
        request_id = (
            str(parsed_request_id)
            if parsed_request_id.version == 4
            else str(uuid4())
        )
    except (ValueError, AttributeError, TypeError):
        request_id = str(uuid4())

    request.state.request_id = request_id
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    duration_ms = (time.perf_counter() - start) * 1000
    timing_logger.info(
        "%s %s → %s | %.1fms | requestId=%s",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
        request_id,
    )
    return response

# The ad hoc upload has no tenant or shared-resource identifier. Keep the
# last result per active principal on this process with bounded retention.
_MAX_INCIDENT_ANALYSES = 256
_incident_results: OrderedDict[str, dict] = OrderedDict()
_incident_results_lock = Lock()


def _store_incident_result(user_id: str, result: dict) -> None:
    with _incident_results_lock:
        _incident_results[user_id] = result
        _incident_results.move_to_end(user_id)
        if len(_incident_results) > _MAX_INCIDENT_ANALYSES:
            _incident_results.popitem(last=False)


app.include_router(suppliers_router)
app.include_router(
    suppliers_router,
    prefix="/api",
    include_in_schema=False,
)
app.include_router(auth_router)
app.include_router(inventory_router)
app.include_router(users_router)
app.include_router(profiles_router)
app.include_router(telemetry_router)
app.include_router(reporting_router)
app.include_router(task_router)
app.include_router(rag_router)
app.include_router(rfp_router)
app.include_router(support_router)
app.include_router(access_router)
app.include_router(chat_router)


# ── Health check ─────────────────────────────────────────────────────────────


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    """Return a simple status ping to confirm the service is running."""
    return HealthResponse(status="ok")


# ── Analyze endpoint ─────────────────────────────────────────────────────────


@app.post(
    "/api/incidents/analyze",
    response_model=IncidentAnalysisResponse,
)
async def analyze_incidents(
    user: Annotated[UserInDB, Depends(get_current_user)],
    file: UploadFile | None = File(None),
) -> IncidentAnalysisResponse:
    """
    Upload a TrackFlow incident CSV and receive aggregate analysis results.

    The CSV must contain all required columns (see ``scripts.incidents``).
    Returns JSON with the same structure as ``analyze_records()``.
    """
    # ── Validate file presence ──
    if file is None:
        raise HTTPException(
            status_code=400,
            detail="No file provided. Send a CSV file as multipart/form-data.",
        )

    if file.filename is None or file.filename.strip() == "":
        raise HTTPException(
            status_code=400,
            detail="No file provided. Send a CSV file as multipart/form-data.",
        )

    # ── Validate file extension ──
    suffix = Path(file.filename).suffix.lower()
    if suffix not in _ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Unsupported file type '{suffix}'. "
                "Only CSV files are accepted."
            ),
        )

    # ── Read content ──
    content = await file.read()

    if not content or len(content) == 0:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty.",
        )

    # ── Write to temp file, process, clean up ──
    # load_csv() expects a file path, so we bridge via a temporary file.
    try:
        with tempfile.NamedTemporaryFile(
            suffix=".csv", delete=False
        ) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        records = load_csv(tmp_path)
        result = analyze_records(records)

        # Publish only successful aggregates. Treat published results as read-only.
        _store_incident_result(user.id, result)
    except CsvLoadError as e:
        logger.warning("CSV load error: %s", e)
        raise HTTPException(
            status_code=422,
            detail="Invalid CSV file.",
        )
    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Internal server error while processing the file.",
        )
    finally:
        # Best-effort cleanup of the temp file
        try:
            Path(tmp_path).unlink(missing_ok=True)
        except Exception:
            pass

    return result


# ── Export endpoint (last successful analysis) ───────────────────────────────


@app.get(
    "/api/incidents/results/export",
    response_class=Response,
    responses={
        200: {
            "description": "CSV export of the last successful analysis.",
            "content": {
                "text/csv": {
                    "schema": {"type": "string"},
                }
            },
            "headers": {
                "Content-Disposition": {
                    "description": "Attachment filename for the CSV export.",
                    "schema": {"type": "string"},
                }
            },
        }
    },
)
async def export_results(user: Annotated[UserInDB, Depends(get_current_user)]) -> Response:
    """
    Download the last successful analysis as a CSV file.

    Returns ``section,metric,value`` rows with aggregate metrics only.
    No individual records, PII, or sensitive data are included.
    """
    with _incident_results_lock:
        result = _incident_results.get(user.id)

    if result is None:
        raise HTTPException(
            status_code=404,
            detail="No analysis results available. "
            "Submit a CSV via POST /api/incidents/analyze first.",
        )

    # Use the re-usable export function to generate CSV content in a temp file
    try:
        with tempfile.NamedTemporaryFile(
            suffix=".csv", mode="w", encoding="utf-8", delete=False
        ) as tmp:
            tmp_path = tmp.name

        export_results_csv(result, tmp_path)

        with open(tmp_path, encoding="utf-8") as f:
            csv_content = f.read()
    finally:
        try:
            Path(tmp_path).unlink(missing_ok=True)
        except Exception:
            pass

    return Response(
        content=csv_content,
        media_type="text/csv",
        headers={
            "Content-Disposition": 'attachment; filename="results.csv"',
            "Cache-Control": "private, no-store",
        },
    )


# Registered after the two legacy academic routes so the dynamic
# ``/{incident_id}`` path can never shadow ``/analyze`` or
# ``/results/export``.
app.include_router(operational_incidents_router)
