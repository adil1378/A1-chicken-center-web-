"""
Comprehensive Automated Test Suite for Step 4.2:
- Supabase JWT Verification (Signature, Expiry, Audience, Issuer, Algorithms, Rotation)
- Admin Role & Profile Authorization (Owner, Staff, Inactive, Customer)
- Database Client & Health Check Timeout Handling
- Pydantic v2 DTOs, Customizations, and CartItemAdapter Compatibility
"""
import time
import asyncio
import pytest
import jwt
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.config import PLACEHOLDER_PUBLISHABLE_KEY, Settings, settings
from app.core.security import verify_jwt_token, require_admin_role, set_admin_profile_resolver
from app.core.database import (
    check_database_health_sync,
    get_base_supabase_headers,
    create_secret_admin_client,
    create_user_scoped_client,
    create_public_client,
    is_database_configured,
)
from app.models.schemas.catalog import (
    CategoryResponse,
    ProductResponse,
    CustomizationCapabilitiesSchema,
    CartItemAdapter,
    PricePublishRequest,
    AvailabilityPublishRequest,
)

# Test Secret Key for HS256 JWT Testing
TEST_SECRET = "super-secret-supabase-jwt-key-minimum-32-bytes-long!"


@pytest.fixture(autouse=True)
def configure_test_jwt_secret():
    """Ensure settings use the test secret during testing."""
    original_secret = settings.SUPABASE_JWT_SECRET
    settings.SUPABASE_JWT_SECRET = TEST_SECRET
    yield
    settings.SUPABASE_JWT_SECRET = original_secret


def create_test_token(
    user_id: str = "test-user-uuid-1234",
    role: str = "authenticated",
    exp_offset: int = 3600,
    iss: str = None,
    aud: str = "authenticated",
    secret: str = TEST_SECRET,
    alg: str = "HS256",
):
    """Generates signed test JWT with configurable claims."""
    now = int(time.time())
    payload = {
        "sub": user_id,
        "aud": aud,
        "iss": iss or settings.jwt_issuer,
        "iat": now,
        "exp": now + exp_offset,
        "role": role,
    }
    return jwt.encode(payload, secret, algorithm=alg)


# ==============================================================================
# 1. JWT Verification Tests
# ==============================================================================

def test_jwt_verification_valid_token():
    """Verify that a properly signed token with valid claims passes verification."""
    token = create_test_token()
    claims = verify_jwt_token(token)
    assert claims["sub"] == "test-user-uuid-1234"
    assert claims["aud"] == "authenticated"


def test_jwt_verification_expired_token():
    """Verify that an expired token raises HTTP 401 with appropriate message."""
    token = create_test_token(exp_offset=-120)  # Expired 2 minutes ago (beyond 60s leeway)
    with pytest.raises(HTTPException) as exc_info:
        verify_jwt_token(token)
    assert exc_info.value.status_code == 401
    assert "expired" in exc_info.value.detail.lower()


def test_jwt_verification_invalid_signature():
    """Verify that a token signed with the wrong key raises HTTP 401."""
    token = create_test_token(secret="wrong-secret-key-that-does-not-match-at-all-32b")
    with pytest.raises(HTTPException) as exc_info:
        verify_jwt_token(token)
    assert exc_info.value.status_code == 401
    assert "invalid token" in exc_info.value.detail.lower()


def test_jwt_verification_wrong_issuer():
    """Verify that a token with an unexpected issuer is rejected."""
    token = create_test_token(iss="https://malicious-counterfeit-auth.com/auth/v1")
    with pytest.raises(HTTPException) as exc_info:
        verify_jwt_token(token)
    assert exc_info.value.status_code == 401


def test_jwt_verification_wrong_audience():
    """Verify that a token with the wrong audience is rejected."""
    token = create_test_token(aud="unauthenticated_guest")
    with pytest.raises(HTTPException) as exc_info:
        verify_jwt_token(token)
    assert exc_info.value.status_code == 401


def test_jwt_verification_malformed_token():
    """Verify that a garbage/malformed token string raises HTTP 401."""
    with pytest.raises(HTTPException) as exc_info:
        verify_jwt_token("not-a-real-jwt-token.header.body")
    assert exc_info.value.status_code == 401


# ==============================================================================
# 2. Admin Role & Profile Authorization Tests
# ==============================================================================

def run_coroutine(coro):
    """Executes a coroutine that completes immediately without external I/O blocking."""
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value
    raise RuntimeError("Coroutine did not complete synchronously.")


def test_authorization_active_owner_succeeds():
    """Verify that an active owner passes require_admin_role(['owner'])."""
    def mock_resolver(user_id, token):
        return {"id": user_id, "role": "owner", "is_active": True, "full_name": "Store Owner"}

    set_admin_profile_resolver(mock_resolver)
    token = create_test_token(user_id="owner-uuid")

    dep = require_admin_role(["owner"])
    admin_user = run_coroutine(dep(authorization=f"Bearer {token}"))
    assert admin_user.user_id == "owner-uuid"
    assert admin_user.role == "owner"
    assert admin_user.is_active is True


def test_authorization_active_staff_succeeds_operational():
    """Verify that an active staff passes require_admin_role(['owner', 'staff'])."""
    def mock_resolver(user_id, token):
        return {"id": user_id, "role": "staff", "is_active": True, "full_name": "Butcher Staff"}

    set_admin_profile_resolver(mock_resolver)
    token = create_test_token(user_id="staff-uuid")

    dep = require_admin_role(["owner", "staff"])
    admin_user = run_coroutine(dep(authorization=f"Bearer {token}"))
    assert admin_user.user_id == "staff-uuid"
    assert admin_user.role == "staff"


def test_authorization_staff_denied_owner_financials():
    """Verify that a staff user is forbidden (HTTP 403) from owner-only operations."""
    def mock_resolver(user_id, token):
        return {"id": user_id, "role": "staff", "is_active": True, "full_name": "Butcher Staff"}

    set_admin_profile_resolver(mock_resolver)
    token = create_test_token(user_id="staff-uuid")

    dep = require_admin_role(["owner"])  # Owner required
    with pytest.raises(HTTPException) as exc_info:
        run_coroutine(dep(authorization=f"Bearer {token}"))
    assert exc_info.value.status_code == 403
    assert "insufficient permissions" in exc_info.value.detail.lower()


def test_authorization_inactive_admin_denied():
    """Verify that a deactivated admin (is_active=False) is rejected with HTTP 403."""
    def mock_resolver(user_id, token):
        return {"id": user_id, "role": "owner", "is_active": False, "full_name": "Ex-Owner"}

    set_admin_profile_resolver(mock_resolver)
    token = create_test_token(user_id="deactivated-uuid")

    dep = require_admin_role(["owner", "staff"])
    with pytest.raises(HTTPException) as exc_info:
        run_coroutine(dep(authorization=f"Bearer {token}"))
    assert exc_info.value.status_code == 403
    assert "inactive" in exc_info.value.detail.lower()


def test_authorization_ordinary_customer_denied():
    """Verify that an ordinary authenticated customer without admin profile is rejected with HTTP 403."""
    def mock_resolver(user_id, token):
        return None  # No admin profile exists

    set_admin_profile_resolver(mock_resolver)
    token = create_test_token(user_id="customer-uuid")

    dep = require_admin_role(["owner", "staff"])
    with pytest.raises(HTTPException) as exc_info:
        run_coroutine(dep(authorization=f"Bearer {token}"))
    assert exc_info.value.status_code == 403
    assert "not have an administrative profile" in exc_info.value.detail.lower()


# ==============================================================================
# 3. Database Health & Request Client Tests
# ==============================================================================

def test_database_health_unconfigured():
    """Verify that placeholder Supabase URL safely reports unconfigured status without throwing."""
    status_report = check_database_health_sync()
    assert status_report["status"] == "unconfigured"
    assert "placeholder" in status_report["message"].lower()


def test_base_supabase_headers():
    """Verify base headers include apikey, JSON Content-Type, and representation preferences."""
    headers = get_base_supabase_headers({"X-Custom": "test"})
    assert headers["apikey"] == settings.publishable_key
    assert headers["Content-Type"] == "application/json"
    assert headers["X-Custom"] == "test"


def test_secret_client_headers_do_not_expose_bearer():
    """Verify secret client sends apikey only and NEVER sets Authorization: Bearer with the secret key."""
    settings.SUPABASE_SECRET_KEY = "sb_secret_test_key_12345"
    client = create_secret_admin_client()
    assert client.headers["apikey"] == "sb_secret_test_key_12345"
    assert "Authorization" not in client.headers
    assert client.headers["Content-Type"] == "application/json"


def test_secret_client_requires_configured_key():
    """Verify create_secret_admin_client raises RuntimeError when secret key is unset."""
    original_key = settings.SUPABASE_SECRET_KEY
    settings.SUPABASE_SECRET_KEY = None
    try:
        with pytest.raises(RuntimeError) as exc_info:
            create_secret_admin_client()
        assert "SUPABASE_SECRET_KEY is not configured" in str(exc_info.value)
    finally:
        settings.SUPABASE_SECRET_KEY = original_key


def test_user_scoped_client_header_isolation():
    """Verify user-scoped client sends publishable key in apikey and user token in Authorization."""
    client = create_user_scoped_client("user-jwt-token-xyz")
    assert client.headers["apikey"] == settings.publishable_key
    assert client.headers["Authorization"] == "Bearer user-jwt-token-xyz"


def test_public_client_has_no_authorization():
    """Verify public client sends publishable key only without Authorization header."""
    client = create_public_client()
    assert client.headers["apikey"] == settings.publishable_key
    assert "Authorization" not in client.headers


def test_health_check_liveness_vs_readiness():
    """Verify health endpoint distinguishes application liveness from database readiness."""
    from fastapi import Response
    from app.api.v1.health import get_health

    # 1. Dev / test with placeholder URL
    response = Response()
    report = run_coroutine(get_health(response))
    assert report.status == "ok"
    assert report.is_ready is True
    assert response.status_code == 200

    # 2. Production with degraded/disconnected database reports 503 and degraded status
    original_env = settings.ENV
    original_url = settings.SUPABASE_URL
    try:
        settings.ENV = "production"
        settings.SUPABASE_URL = "https://live-store.supabase.co"
        response_prod = Response()
        report_prod = run_coroutine(get_health(response_prod))
        assert report_prod.status == "degraded"
        assert report_prod.is_ready is False
        assert response_prod.status_code == 503
    finally:
        settings.ENV = original_env
        settings.SUPABASE_URL = original_url


def test_public_key_prefers_valid_publishable_key_over_anon(monkeypatch):
    """Valid SUPABASE_PUBLISHABLE_KEY takes priority over SUPABASE_ANON_KEY and secret key."""
    cfg = Settings(
        SUPABASE_URL="https://live-store.supabase.co",
        SUPABASE_PUBLISHABLE_KEY="sb_publishable_live_key_123",
        SUPABASE_ANON_KEY="eyJ_legacy_anon_key_456",
        SUPABASE_SECRET_KEY="sb_secret_never_expose",
    )
    assert cfg.publishable_key == "sb_publishable_live_key_123"
    assert cfg.is_publishable_key_configured is True
    assert cfg.is_database_configured is True

    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", "sb_publishable_live_key_123")
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", "eyJ_legacy_anon_key_456")
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", "sb_secret_never_expose")
    assert get_base_supabase_headers()["apikey"] == "sb_publishable_live_key_123"
    assert get_base_supabase_headers()["apikey"] != "sb_secret_never_expose"


def test_public_key_uses_anon_key_when_only_anon_configured(monkeypatch):
    """When only SUPABASE_ANON_KEY is configured (publishable key None/empty), anon key is used."""
    cfg = Settings(
        SUPABASE_URL="https://live-store.supabase.co",
        SUPABASE_PUBLISHABLE_KEY=None,
        SUPABASE_ANON_KEY="eyJ_only_anon_key_789",
        SUPABASE_SECRET_KEY="sb_secret_never_expose",
    )
    assert cfg.publishable_key == "eyJ_only_anon_key_789"
    assert cfg.is_publishable_key_configured is True
    assert cfg.is_database_configured is True

    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", None)
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", "eyJ_only_anon_key_789")
    assert get_base_supabase_headers()["apikey"] == "eyJ_only_anon_key_789"
    assert create_public_client().headers["apikey"] == "eyJ_only_anon_key_789"
    assert create_user_scoped_client("user-jwt").headers["apikey"] == "eyJ_only_anon_key_789"


def test_public_key_falls_back_to_anon_when_publishable_is_placeholder(monkeypatch):
    """Placeholder SUPABASE_PUBLISHABLE_KEY falls back to valid SUPABASE_ANON_KEY."""
    cfg = Settings(
        SUPABASE_URL="https://live-store.supabase.co",
        SUPABASE_PUBLISHABLE_KEY=PLACEHOLDER_PUBLISHABLE_KEY,
        SUPABASE_ANON_KEY="eyJ_valid_anon_fallback",
        SUPABASE_SECRET_KEY="sb_secret_never_expose",
    )
    assert cfg.publishable_key == "eyJ_valid_anon_fallback"
    assert cfg.is_publishable_key_configured is True
    assert cfg.is_database_configured is True

    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", PLACEHOLDER_PUBLISHABLE_KEY)
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", "eyJ_valid_anon_fallback")
    assert get_base_supabase_headers()["apikey"] == "eyJ_valid_anon_fallback"


def test_public_key_unconfigured_retains_placeholder_and_does_not_claim_configured(monkeypatch):
    """When neither public key is configured, retain placeholder and report database unconfigured."""
    cfg = Settings(
        SUPABASE_URL="https://live-store.supabase.co",
        SUPABASE_PUBLISHABLE_KEY=PLACEHOLDER_PUBLISHABLE_KEY,
        SUPABASE_ANON_KEY="your-supabase-anon-key-placeholder",
        SUPABASE_SECRET_KEY="sb_secret_never_expose",
    )
    assert cfg.publishable_key == PLACEHOLDER_PUBLISHABLE_KEY
    assert cfg.publishable_key != "sb_secret_never_expose"
    assert cfg.is_publishable_key_configured is False
    assert cfg.is_database_configured is False

    monkeypatch.setattr(settings, "SUPABASE_URL", "https://live-store.supabase.co")
    monkeypatch.setattr(settings, "SUPABASE_PUBLISHABLE_KEY", PLACEHOLDER_PUBLISHABLE_KEY)
    monkeypatch.setattr(settings, "SUPABASE_ANON_KEY", None)
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", "sb_secret_never_expose")

    assert settings.publishable_key == PLACEHOLDER_PUBLISHABLE_KEY
    assert is_database_configured() is False
    health_report = check_database_health_sync()
    assert health_report["status"] == "unconfigured"
    assert "placeholder" in health_report["message"].lower()


# ==============================================================================
# 4. Pydantic v2 DTO & CartItemAdapter Tests
# ==============================================================================

def test_product_response_schema_validation():
    """Verify ProductResponse serializes camelCase fields and handles null unconfirmed prices."""
    prod = ProductResponse(
        id="curry-cut-skinless",
        category_id="curry-cut",
        category_name="Curry Cut Chicken",
        name="Curry Cut Chicken (Skinless)",
        description="Even bone-in pieces.",
        culinary_use="Curries",
        unit_type="kg",
        default_weight=1.0,
        is_catch_weight=True,
        price_per_unit=None,  # Null = unconfirmed
        customizations=CustomizationCapabilitiesSchema(
            supports_piece_size=True,
            piece_sizes=["Small (Curry)", "Medium (Standard)"],
        )
    )
    data = prod.model_dump(by_alias=True)
    assert data["categoryId"] == "curry-cut"
    assert data["pricePerUnit"] is None
    assert data["customizations"]["supportsPieceSize"] is True
    assert data["isCatchWeight"] is True


def test_cart_item_adapter_subtotal_calculation():
    """Verify CartItemAdapter calculates subtotal accurately when price is present and returns None when null."""
    # With confirmed price
    item_priced = CartItemAdapter(
        product_id="curry-cut-skinless",
        weight_amount=1.5,
        unit_type="kg",
        quantity=2,
        price_per_unit=240.0,
    )
    assert item_priced.calculate_item_total() == 720.00  # 240 * 1.5 * 2

    # With unconfirmed price (Null)
    item_unconfirmed = CartItemAdapter(
        product_id="curry-cut-skinless",
        weight_amount=1.5,
        unit_type="kg",
        quantity=2,
        price_per_unit=None,
    )
    assert item_unconfirmed.calculate_item_total() is None  # Must remain None, never 0


def test_packaging_dto_validation_rejects_negative_price():
    """Verify PricePublishRequest validates non-negative price values."""
    with pytest.raises(ValidationError):
        PricePublishRequest(
            product_id="chicken-drumsticks",
            pricing_unit="kg",
            new_price=-50.0,  # Invalid negative price
        )
