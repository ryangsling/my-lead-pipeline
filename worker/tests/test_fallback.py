import secrets
from unittest.mock import AsyncMock, Mock

import pytest
from livekit import rtc
from livekit.agents import APIConnectionError, llm, stt, tts

from providers import observe, pipeline, usage_report


class Stream:
    def __init__(self, item):
        self.item = item

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        pass

    def __aiter__(self):
        return self

    async def __anext__(self):
        if self.item is None:
            raise StopAsyncIteration
        value, self.item = self.item, None
        return value


@pytest.mark.asyncio
async def test_sdk_fails_over_each_layer(monkeypatch):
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
    parts = pipeline(config)
    states = observe(config, parts)
    frame = rtc.AudioFrame.create(24000, 1, 2400)
    try:
        speech, model, voice = parts["stt"], parts["llm"], parts["tts"]
        primary, backup = speech._stt_instances
        primary.recognize = AsyncMock(side_effect=APIConnectionError())
        event = stt.SpeechEvent(type=stt.SpeechEventType.FINAL_TRANSCRIPT)
        backup.recognize = AsyncMock(return_value=event)
        assert await speech.recognize(frame) is event
        primary.recognize.assert_awaited()
        backup.recognize.assert_awaited_once()

        primary, backup = model._llm_instances
        primary.chat = Mock(side_effect=APIConnectionError())
        chunk = llm.ChatChunk(
            id="chunk", delta=llm.ChoiceDelta(role="assistant", content="available")
        )
        backup.chat = Mock(return_value=Stream(chunk))
        async with model.chat(chat_ctx=llm.ChatContext()) as response:
            assert [item.delta.content async for item in response] == ["available"]
        primary.chat.assert_called()
        backup.chat.assert_called_once()

        primary, backup = voice._tts_instances
        primary.synthesize = Mock(side_effect=APIConnectionError())
        backup.synthesize = Mock(
            return_value=Stream(tts.SynthesizedAudio(request_id="audio", frame=frame))
        )
        async with voice.synthesize("hello") as audio:
            assert [item.frame async for item in audio]
        primary.synthesize.assert_called()
        assert {
            item["layer"] for item in states.values() if item["state"] == "failed"
        } == {"stt", "llm", "tts"}
        backup.synthesize.assert_called_once()
    finally:
        for component in parts.values():
            await component.aclose()


def test_usage_keeps_failure_and_records_actual_model():
    from types import SimpleNamespace

    entry = SimpleNamespace(
        type="llm_usage",
        model="second",
        provider="example",
        input_tokens=420,
        output_tokens=18,
    )
    result = usage_report(
        {"llm": ["example/first", "example/second"]},
        SimpleNamespace(model_usage=[entry]),
        {},
    )
    assert result["models"][0]["input"] == 420
    assert result["health"] == [
        {"layer": "llm", "model": "example/second", "state": "healthy"}
    ]
