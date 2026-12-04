from typing import List, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PLACEHOLDER_SUPABASE_URL = "https://your-project.supabase.co"
PLACEHOLDER_PUBLISHABLE_KEY = "sb_publishable_placeholder_key"
PLACEHOLDER_ANON_KEY = "your-supabase-anon-key-placeholder"
_PLACEHOLDER_PUBLIC_KEYS = frozenset({
    "",
    PLACEHOLDER_PUBLISHABLE_KEY,
    PLACEHOLDER_ANON_KEY,
    "sb_publishable_placeholder",
})


def _normalize_valid_public_key(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped or stripped in _PLACEHOLDER_PUBLIC_KEYS:
        return None
    return stripped


class Settings(BaseSettings):
    PROJECT_NAME: str = "A1 Chicken Center API"
    VERSION: str = "0.1.0"
    ENV: str = "development"
    DEBUG: bool = True
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    
    # CORS Origins - string with comma-separated values or list of strings
    CORS_ORIGINS: Union[List[str], str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # Supabase Configuration
    SUPABASE_URL: str = PLACEHOLDER_SUPABASE_URL
    SUPABASE_PUBLISHABLE_KEY: Optional[str] = PLACEHOLDER_PUBLISHABLE_KEY
    SUPABASE_ANON_KEY: Optional[str] = None  # Backward-compatible fallback
    SUPABASE_SECRET_KEY: Optional[str] = None
    SUPABASE_JWT_SECRET: Optional[str] = None
    SUPABASE_JWKS_URL: Optional[str] = None
    DATABASE_TIMEOUT_SECONDS: float = 5.0
    ENABLE_DEV_CATALOG_FALLBACK: bool = False

    # JWT Verification Parameters
    JWT_AUDIENCE: str = "authenticated"
    JWT_LEEWAY_SECONDS: int = 60

    @property
    def publishable_key(self) -> str:
        """Modern publishable key with backward-compatible anon key fallback."""
        valid_publishable = _normalize_valid_public_key(self.SUPABASE_PUBLISHABLE_KEY)
        if valid_publishable:
            return valid_publishable

        valid_anon = _normalize_valid_public_key(self.SUPABASE_ANON_KEY)
        if valid_anon:
            return valid_anon

        return PLACEHOLDER_PUBLISHABLE_KEY

    @property
    def is_publishable_key_configured(self) -> bool:
        """True only when a non-placeholder publishable or anon key is configured."""
        return (
            _normalize_valid_public_key(self.SUPABASE_PUBLISHABLE_KEY) is not None
            or _normalize_valid_public_key(self.SUPABASE_ANON_KEY) is not None
        )

    @property
    def is_database_configured(self) -> bool:
        """True only when both Supabase URL and a non-placeholder public key are configured."""
        url = (self.SUPABASE_URL or "").strip()
        return bool(url) and url != PLACEHOLDER_SUPABASE_URL and self.is_publishable_key_configured

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    @property
    def jwks_url(self) -> str:
        """Derive JWKS URL from SUPABASE_URL if not explicitly specified."""
        if self.SUPABASE_JWKS_URL:
            return self.SUPABASE_JWKS_URL
        return f"{self.SUPABASE_URL.rstrip('/')}/auth/v1/.well-known/jwks.json"

    @property
    def jwt_issuer(self) -> str:
        """Standard Supabase Auth JWT issuer URL."""
        return f"{self.SUPABASE_URL.rstrip('/')}/auth/v1"

    model_config = SettingsConfigDict(
        env_file=(".env", ".env.local"),
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()
