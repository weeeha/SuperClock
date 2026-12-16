import json
import httpx
import pytest
from brain import BrainNotConfigured, Turn, agent_available, gateway_token, model_id, session_key, trim_for_brain


def test_ids():
    assert model_id("main") == "openclaw/main"
    assert session_key("superclock-fast", "main") == "superclock:superclock-fast:main"


def test_token_is_read_from_the_gateway_config(tmp_path):
    p = tmp_path / "openclaw.json"
    p.write_text(json.dumps({"gateway": {"auth": {"mode": "token", "token": "s3cret"}}}))
    assert gateway_token(p) == "s3cret"


def test_missing_token_raises_without_leaking_the_file(tmp_path):
    p = tmp_path / "openclaw.json"
    p.write_text(json.dumps({"gateway": {"auth": {"mode": "token"}}}))
    with pytest.raises(BrainNotConfigured) as e:
        gateway_token(p)
    assert "s3cret" not in str(e.value) and "gateway.auth.token" in str(e.value)


@pytest.mark.asyncio
async def test_agent_available_reads_v1_models():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer t"
        return httpx.Response(200, json={"data": [{"id": "openclaw/main"}, {"id": "openclaw/chat"}]})
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        assert await agent_available("main", base_url="http://x/v1", token="t", client=c)
        assert not await agent_available("lifeos", base_url="http://x/v1", token="t", client=c)


@pytest.mark.asyncio
async def test_agent_available_is_false_when_the_gateway_is_down():
    def handler(request):
        raise httpx.ConnectError("down")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as c:
        assert not await agent_available("main", base_url="http://x/v1", token="t", client=c)


def T(i, role, text):
    return Turn(str(i), role, text)


def test_trim_sends_only_what_lifey_has_not_seen():
    turns = [T(1, "user", "hi"), T(2, "assistant", "hello"),
             T(3, "user", "ten minute timer"), T(4, "assistant", "Ten minutes, starting now."),
             T(5, "user", "what should I cook?")]
    # 2 came from the brain, 4 from the router: everything after 2 is new to her.
    assert [t.id for t in trim_for_brain(turns, router_ids={"4"})] == ["3", "4", "5"]


def test_trim_on_a_first_turn_sends_everything():
    assert [t.id for t in trim_for_brain([T(1, "user", "hi")], router_ids=set())] == ["1"]
