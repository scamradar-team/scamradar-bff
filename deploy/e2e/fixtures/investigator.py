"""Entrada exclusiva de pruebas: agente/MCP/gRPC reales y proveedor simulado explícito."""
import os
import secrets

from fastapi import Header, HTTPException
from pydantic import BaseModel, ConfigDict
import uvicorn

from app.config import Settings
from app.main import create_app
from tests.fake_provider import PolicyProvider, unavailable

provider = PolicyProvider()
failed = False
token = os.environ["E2E_PROVIDER_CONTROL_TOKEN"]
if len(token) < 32:
    raise RuntimeError("El control de pruebas requiere una clave temporal de al menos 32 caracteres.")


async def before_complete():
    if failed:
        unavailable()


provider.before_complete = before_complete
application = create_app(Settings(_env_file=None), provider=provider)


class ProviderControl(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fail: bool


@application.put("/verification/provider")
async def control_provider(body: ProviderControl, authorization: str = Header(default="")):
    global failed
    if not secrets.compare_digest(authorization, "Bearer " + token):
        raise HTTPException(status_code=401, detail="Control de pruebas no autorizado.")
    failed = body.fail
    return {"simulated": True, "fail": failed}


if __name__ == "__main__":
    uvicorn.run(application, host="0.0.0.0", port=8000, log_level="warning")
