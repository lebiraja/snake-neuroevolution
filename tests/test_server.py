import time

import pytest
from fastapi.testclient import TestClient

from snake import server
from snake.evolution import Settings
from snake.trainer import Trainer


@pytest.fixture
def client(tmp_path, monkeypatch):
    small = Settings(population=60, games=2, elites=4, parents=12, max_steps=300)
    monkeypatch.setattr(server, "Trainer", lambda: Trainer(tmp_path, small, seed=1))
    with TestClient(server.app) as c:
        yield c


def until(ws, want):
    for _ in range(3000):
        message = ws.receive_json()
        if want(message):
            return message
    raise AssertionError("message never came")


def test_stream_has_the_promised_shape(client):
    assert client.get("/health").json()["ok"]
    with client.websocket_connect("/ws") as ws:
        hello = until(ws, lambda m: m["type"] == "hello")
        assert hello["layers"] == [16, 16, 10, 3] and len(hello["inputs"]) == 16
        game = until(ws, lambda m: m["type"] == "game")
        assert [(len(w), len(w[0])) for w in game["weights"]] == [(16, 16), (16, 10), (10, 3)]
        step = until(ws, lambda m: m["type"] == "step")
        assert len(step["body"]) == 3 and len(step["rays"]) == 7
        assert [len(a) for a in step["activations"]] == [16, 16, 10, 3]


def test_controls(client):
    with client.websocket_connect("/ws") as ws:
        until(ws, lambda m: m["type"] == "game")
        ws.send_json({"cmd": "speed", "value": 10})
        assert until(ws, lambda m: m["type"] == "view")["speed"] == 10
        ws.send_json({"cmd": "mode", "value": "pin", "gen": 9999})     # ignored
        ws.send_json({"cmd": "mode", "value": "pin", "gen": 1})
        assert until(ws, lambda m: m["type"] == "view")["mode"] == "pin"
        ws.send_json({"cmd": "pause"})
        assert until(ws, lambda m: m["type"] == "view")["paused"]
        ws.send_json({"cmd": "train", "action": "stop"})
        until(ws, lambda m: m["type"] == "run" and m["status"] in ("stopped", "done"))


def test_stopping_is_visible_and_then_settles(tmp_path):
    t = Trainer(tmp_path, Settings(population=60, games=2, elites=4, parents=12, max_steps=300), 1)
    seen, play_one = [], t.generation

    def generation():
        play_one()
        while t.status == "training":       # hold the generation open until stop is asked
            time.sleep(0.01)
        seen.append(t.status)

    t.generation = generation
    t.start()
    t.stop()
    assert t.status == "stopped" and set(seen) <= {"stopping"}
    assert len(t.history) < t.target


def test_a_run_survives_a_restart_of_the_server(tmp_path):
    small = Settings(population=60, games=2, elites=4, parents=12, max_steps=300)
    first = Trainer(tmp_path, small, seed=1)
    first.generation(), first.generation()
    first._save()
    again = Trainer(tmp_path, small)
    assert again.history == first.history and len(again.champions) == 2
    again.restart()
    again.stop()
    assert list(tmp_path.glob("run-*.npz"))     # the old run was kept
