"""Web server: the page, and one WebSocket per browser (see docs/protocol.md)."""
import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles

from .brain import LAYERS, OUTPUT_LABELS
from .senses import INPUT_LABELS
from .trainer import Trainer
from .viewer import Viewer
from .world import SIZE


@asynccontextmanager
async def lifespan(app):
    app.state.trainer = await asyncio.to_thread(Trainer)
    if not app.state.trainer.history:
        app.state.trainer.start()
    yield
    await asyncio.to_thread(app.state.trainer.stop)


app = FastAPI(lifespan=lifespan)


@app.get("/health")
def health():
    trainer = app.state.trainer
    return {"ok": True, "device": trainer.device, "status": trainer.status,
            "generations": len(trainer.history)}


@app.websocket("/ws")
async def socket(ws: WebSocket):
    await ws.accept()
    trainer, turn = app.state.trainer, asyncio.Lock()

    async def send(message):
        async with turn:
            await ws.send_json(message)

    viewer = Viewer(trainer, send)
    s = trainer.settings
    await send({"type": "hello", "device": trainer.device, "grid": SIZE, "layers": LAYERS,
                "inputs": INPUT_LABELS, "outputs": OUTPUT_LABELS,
                "population": s.population, "games": s.games})

    async def listen():
        while True:
            message = await ws.receive_json()
            if not isinstance(message, dict):
                continue
            if message.get("cmd") == "train":
                action = {"restart": trainer.restart, "more": trainer.more,
                          "stop": trainer.stop}.get(message.get("action"))
                if action:
                    await asyncio.to_thread(action)
            else:
                await viewer.command(message)

    async def report():
        """Forward training news. Polling keeps the GPU thread free of network code."""
        seen, count = None, 0
        while True:
            now = (trainer.run_id, trainer.status, trainer.target)
            if now != seen:
                if seen and seen[0] != now[0]:
                    viewer.mode = "story"
                    viewer.new_show()
                history = list(trainer.history)
                seen, count = now, len(history)
                await send({"type": "run", "status": now[1], "target": now[2],
                            "history": history})
            for entry in trainer.history[count:]:
                await send({"type": "gen", "entry": entry})
                count += 1
            await asyncio.sleep(0.1)

    tasks = [asyncio.create_task(t) for t in (listen(), report(), viewer.play_forever())]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            if not isinstance(task.exception(), (WebSocketDisconnect, RuntimeError)):
                task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


app.mount("/", StaticFiles(directory="static", html=True))
