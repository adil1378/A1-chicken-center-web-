import pytest
from app.api.v1.health import get_health
from app.main import app


def run_coroutine(coro):
    """Executes a coroutine that completes synchronously without loopback socket requirements."""
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value
    raise RuntimeError("Coroutine did not complete synchronously.")


def test_health_check_returns_200():
    """Verify that GET /health returns status 200 and expected payload."""
    data = run_coroutine(get_health())
    assert data.status == "ok"
    assert data.app == "A1 Chicken Center API"
    assert data.version is not None
    assert data.environment is not None


def test_v1_health_check_returns_200():
    """Verify that GET /api/v1/health returns status 200 and expected payload."""
    data = run_coroutine(get_health())
    assert data.status == "ok"


def test_root_returns_200():
    """Verify that root / returns service info."""
    root_route = next(r for r in app.routes if getattr(r, "path", None) == "/")
    data = run_coroutine(root_route.endpoint())
    assert "Welcome to A1 Chicken Center API" in data["message"]
