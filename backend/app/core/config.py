from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str
    anthropic_api_key: str
    secret_key: str
    strava_client_id: str = ""
    strava_client_secret: str = ""
    strava_refresh_token: str = ""
    usda_api_key: str = ""

    class Config:
        env_file = ".env"


settings = Settings()
