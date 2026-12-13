import asyncio

from app import models  # noqa: F401
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.services.demo_seed import seed_demo_data


async def main() -> None:
    if get_settings().database_url.startswith("sqlite"):
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as session:
        counts = await seed_demo_data(session, force_reset=False)
        print(
            "GymConnect seed complete: "
            f"{counts['branches_seeded']} branches, "
            f"{counts['plans_seeded']} plans, "
            f"{counts['users_seeded']} users, "
            f"{counts['products_seeded']} products."
        )


if __name__ == "__main__":
    asyncio.run(main())
