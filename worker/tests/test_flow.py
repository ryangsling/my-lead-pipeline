from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from livekit.agents import llm

from agent import Receptionist
from flow import transcript


class Speech:
    def __init__(self, interrupted):
        self.interrupted = interrupted

    def __await__(self):
        yield from ()


def call(interrupted=False):
    hub = AsyncMock()
    agent = Receptionist(hub, {})
    ctx = SimpleNamespace(
        session=SimpleNamespace(say=Mock(return_value=Speech(interrupted))),
        function_call=SimpleNamespace(call_id="single"),
        wait_for_playout=AsyncMock(),
    )
    return agent, ctx


async def hear(agent, words):
    await agent.on_user_turn_completed(
        llm.ChatContext(), llm.ChatMessage(role="user", content=[words])
    )


async def readback(agent, ctx):
    agent.flow.offers["one"] = ("Inspection", "76051", "Grapevine", "Tuesday at noon")
    await agent.prepare_booking(ctx, "one", "Ada", "5550100", "Main Street", "Leak")
    spoken = ctx.session.say.call_args.args[0]
    for fact in (
        "Tuesday at noon",
        "Inspection",
        "76051",
        "Ada",
        "5550100",
        "Main Street",
        "Leak",
    ):
        assert fact in spoken


@pytest.mark.asyncio
async def test_confirmation_is_single_use_and_bound_to_the_readback():
    agent, ctx = call()
    await readback(agent, ctx)
    await agent.book_appointment(ctx)
    agent.hub.post.assert_not_awaited()
    await hear(agent, "Yes, please!")
    await agent.book_appointment(ctx)
    await agent.book_appointment(ctx)
    agent.hub.post.assert_awaited_once()
    args = agent.hub.post.call_args.kwargs["args"]
    assert args["slot_id"] == "one" and args["confirmed"] is True


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "interrupted,answer",
    [(True, "yes"), (False, "no"), (False, "yes but a different day")],
)
async def test_interruption_or_correction_invalidates_the_offer(interrupted, answer):
    agent, ctx = call(interrupted)
    await readback(agent, ctx)
    await hear(agent, answer)
    await hear(agent, "yes")
    await agent.book_appointment(ctx)
    agent.hub.post.assert_not_awaited()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "request_text,reason",
    [
        ("I smell gas", "emergency"),
        ("sewage backup", "emergency"),
        ("I need a human", "human_request"),
    ],
)
async def test_urgent_request_blocks_booking_and_redirects_lead(request_text, reason):
    agent, ctx = call()
    await readback(agent, ctx)
    await hear(agent, request_text)
    await agent.book_appointment(ctx)
    await agent.capture_lead(ctx, "Ada", "5550100", request_text)
    agent.hub.post.assert_awaited_once()
    assert agent.hub.post.call_args.kwargs["name"] == "notify_urgent"
    assert agent.hub.post.call_args.kwargs["args"]["urgency"] == reason


def test_transcript_filters_instructions_and_tools():
    history = llm.ChatContext()
    for role in ("system", "assistant", "user"):
        history.add_message(role=role, content=role)
    assert transcript(history) == [
        {"role": role, "content": role} for role in ("assistant", "user")
    ]
