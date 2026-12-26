import hashlib
import hmac
import json
import time
from uuid import UUID

import httpx
from pydantic import BaseModel, ConfigDict


class Dispatch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    workspaceId: UUID
    callId: UUID


class Hub:
    def __init__(
        self, client: httpx.AsyncClient, secret: str, metadata: str, room: str
    ):
        self.dispatch = Dispatch.model_validate_json(metadata)
        if room != f"hub-{self.dispatch.callId}" or len(secret) < 32:
            raise ValueError("Invalid voice session")
        self.client = client
        self.key = secret.encode()

    async def post(self, route: str, **fields):
        path = f"/api/livekit/{route}"
        body = json.dumps({**fields, **self.dispatch.model_dump(mode="json")}).encode()
        for attempt in range(2):
            stamp = str(int(time.time()))
            message = f"{stamp}\nPOST\n{path}\n".encode() + body
            signature = hmac.new(self.key, message, hashlib.sha256).hexdigest()
            try:
                response = await self.client.post(
                    path,
                    content=body,
                    headers={
                        "Content-Type": "application/json",
                        "X-Hub-Time": stamp,
                        "X-Hub-Signature": signature,
                    },
                )
                if response.status_code >= 500 and not attempt:
                    continue
                response.raise_for_status()
                return response.json()
            except httpx.TransportError:
                if attempt:
                    raise
