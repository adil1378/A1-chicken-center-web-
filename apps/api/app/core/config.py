from typing import List, Optional, Union
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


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
    SUPABASE_URL: str = "https://your-project.supabase.co"
    SUPABASE_PUBLISHABLE_KEY: str = "sb_publishable_placeholder_key"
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
        return self.SUPABASE_PUBLISHABLE_KEY or self.SUPABASE_ANON_KEY or "sb_publishable_placeholder_key"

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
