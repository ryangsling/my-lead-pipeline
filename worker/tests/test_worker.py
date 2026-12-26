import hashlib
import hmac
import json
import secrets
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from livekit.agents import AgentSession

from agent import Receptionist, greeting
from hub import Hub
from providers import pipeline


def test_greeting():
    cfg = {"business": {"name": "Sample"}, "greeting": "Welcome to"}
    assert "AI assistant" in greeting(cfg)
    assert "recorded" not in greeting(cfg)
    assert "may be recorded" in greeting(dict(cfg, recordingEnabled=True))
    assert "quality" in greeting(
        dict(cfg, recordingEnabled=True, recordingNotice="For quality.")
    )
    assert "quality" not in greeting(dict(cfg, recordingNotice="For quality."))


@pytest.mark.asyncio
async def test_signing_and_retry():
    meta = {"workspaceId": str(uuid4()), "callId": str(uuid4())}
    secret = secrets.token_hex(32)
    calls = []

    def respond(request):
        assert request.url.path == "/api/livekit/tools"
        stamp = request.headers["x-hub-time"]
        msg = f"{stamp}\nPOST\n/api/livekit/tools\n".encode() + request.content
        assert hmac.compare_digest(
            request.headers["x-hub-signature"],
            hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest(),
        )
        calls.append(json.loads(request.content))
        if len(calls) == 1:
            raise httpx.ReadTimeout("lost response")
        return httpx.Response(
            200, json={"result": "Available", "data": {"options": []}}
        )

    async with httpx.AsyncClient(
        base_url="https://hub.test", transport=httpx.MockTransport(respond)
    ) as client:
        with pytest.raises(ValueError):
            Hub(client, secret, json.dumps(meta), "other")
        hub = Hub(client, secret, json.dumps(meta), "hub-" + meta["callId"])
        agent = Receptionist(hub, {})
        ctx = SimpleNamespace(function_call=SimpleNamespace(call_id="one"))
        result = await agent.check_availability(ctx, "Inspection", "76051", "tomorrow")
        assert result["result"] == "Available"
        assert (
            calls[0]
            == calls[1]
            == {
                **meta,
                "name": "check_availability",
                "toolCallId": "one",
                "args": {
                    "service": "Inspection",
                    "zip": "76051",
                    "date": "tomorrow",
                    "part_of_day": "any",
                },
            }
        )
        await agent.check_availability(ctx, "Inspection", "bad")
        assert len(calls) == 2


@pytest.mark.asyncio
async def test_pipeline_construction(monkeypatch):
    for key in ("LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"):
        monkeypatch.setenv(key, secrets.token_hex(32))
    config = {
        "stt": ["deepgram/nova-3", "assemblyai/u3-rt-pro"],
        "llm": ["openai/gpt-4.1-mini", "xai/grok-4-1-fast-non-reasoning"],
        "tts": [
            {"model": "cartesia/sonic-3", "voice": "test"},
            {"model": "deepgram/aura-2", "voice": "apollo-en"},
        ],
    }
    components = pipeline(config)
    assert isinstance(AgentSession(**components), AgentSession)
    for component in components.values():
        await component.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize("recording", [True, False])
async def test_dispatched_session(monkeypatch, recording, tmp_path):
    from unittest.mock import AsyncMock, Mock

    import agent

    meta = {"workspaceId": str(uuid4()), "callId": str(uuid4())}
    job = SimpleNamespace(
        metadata=json.dumps(meta), room=SimpleNamespace(name="hub-" + meta["callId"])
    )
    ctx = SimpleNamespace(
        job=job, room=object(), connect=AsyncMock(), add_shutdown_callback=Mock()
    )
    monkeypatch.setenv("HUB_VOICE_SECRET", secrets.token_hex(32))
    monkeypatch.setenv("HUB_URL", "https://hub.test")
    cfg = {
        "business": {"name": "Sample"},
        "greeting": "Welcome to",
        "recordingEnabled": recording,
    }
    monkeypatch.setattr(Hub, "post", AsyncMock(return_value=cfg))
    monkeypatch.setattr(agent, "pipeline", Mock(return_value={}))
    monkeypatch.setattr(agent.silero.VAD, "load", Mock())
    session = AsyncMock()
    session.say.return_value.interrupted = False
    sample = tmp_path / "sample.ogg"
    sample.write_bytes(b"OggS")
    ctx.make_session_report = Mock(
        return_value=SimpleNamespace(audio_recording_path=sample)
    )
    monkeypatch.setattr(agent, "AgentSession", Mock(return_value=session))
    await agent.entrypoint(ctx)
    ctx.connect.assert_awaited_once()
    session.say.assert_awaited_once_with(greeting(cfg), allow_interruptions=False)
    settings = session.start.await_args.kwargs
    assert bool(settings["record"]) is recording
    assert settings["agent"].hub.dispatch.model_dump(mode="json") == meta
    await ctx.add_shutdown_callback.call_args.args[0]()
    delivered = [call.args[0] for call in Hub.post.await_args_list]
    assert "end" in delivered
    assert ("recording" in delivered) is recording
    if recording:
        assert delivered[-2:] == ["end", "recording"]
        assert Hub.post.await_args.kwargs["noticePlayed"] is True
