from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str
    database: Literal["ok", "error"]
    demo_mode: bool
    timestamp: datetime


class DemoResetResponse(BaseModel):
    status: Literal["reset_complete"]
    branches_seeded: int
    plans_seeded: int
    users_seeded: int
    products_seeded: int
    timestamp: datetime
