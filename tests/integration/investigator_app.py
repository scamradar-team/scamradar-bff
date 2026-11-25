"""Entrada de verificación: servicios reales y únicamente proveedor simulado."""
import asyncio
from pathlib import Path

import uvicorn

from app.config import Settings
from app.main import create_app
from tests.fake_provider import PolicyProvider, unavailable

provider = PolicyProvider()


async def control_provider():
    while Path('/control/provider-pause').exists():
        await asyncio.sleep(0.05)
    if Path('/control/provider-fail').exists():
        unavailable()


provider.before_complete = control_provider
application = create_app(Settings(_env_file=None), provider=provider)
uvicorn.run(application, host='0.0.0.0', port=8000, log_level='warning')
