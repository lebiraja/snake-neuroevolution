"""One browser's show: picks a champion, plays a game with it, streams every move.

This uses the same World, Senses and network code as training, with a batch of one and
NumPy instead of CuPy. What you see is exactly what the trained brain does.
"""
import asyncio

import numpy as np

from .brain import decide, think, unpack
from .senses import RAY_DX, RAY_DY, RAYS, Senses
from .world import ALIVE, CAUSES, CELLS, MAX_ENERGY, SIZE, World, make_games

STEP_MS = 110               # time per move at 1x
FIRST_FRAME_MS = 900        # the first frame waits for the "Generation N" card to fade
SPEEDS = (1, 2, 5, 10)
FIRST_GAMES = 2             # story: how many clumsy generation-1 games to show
PAUSE_AFTER_DEATH = 1.4     # seconds at 1x


def story_speed(gen, last):
    """The pacing of the video: slow, 5x, 10x, then slow again for the finale."""
    if gen == 1 or gen >= last:
        return 1
    return 5 if gen <= 4 else 10


def story_next(gen, last):
    """Generations shown: 1, 2, 3, 4, then every third one, then the last."""
    return min(gen + (1 if gen < 4 else 3), last)


class Viewer:
    def __init__(self, trainer, send):
        self.trainer, self.send = trainer, send
        self.rng = np.random.default_rng()
        self.senses = Senses(np)
        self.mode, self.gen = "story", 1
        self.speed, self.fixed_speed = 1, False
        self.games_at_one = 0
        self.running = asyncio.Event()
        self.running.set()
        self.changed = asyncio.Event()      # set when the current game should be dropped

    def view(self):
        return {"mode": self.mode, "gen": self.gen, "speed": self.speed,
                "paused": not self.running.is_set()}

    async def command(self, message):
        cmd, value = message.get("cmd"), message.get("value")
        if cmd == "speed" and value in SPEEDS:
            self.speed, self.fixed_speed = value, True
        elif cmd == "mode" and value in ("story", "latest", "pin"):
            if value == "pin":
                gen = message.get("gen")
                if type(gen) is not int or not 1 <= gen <= len(self.trainer.history):
                    return
                self.gen = gen
            self.mode = value
            self.fixed_speed = False
            self.new_show()
        elif cmd == "pause":
            self.running.clear()
        elif cmd == "resume":
            self.running.set()
        else:
            return
        await self.send({"type": "view", **self.view()})

    def new_show(self):
        """Drop the current game and start over in the current mode."""
        if self.mode == "story":
            self.gen, self.games_at_one = 1, 0
        self.running.set()
        self.changed.set()

    async def _pick(self):
        """Wait until the generation we want exists, then set the speed for it."""
        while not self.trainer.history:
            await asyncio.sleep(0.1)
        last = len(self.trainer.history)
        if self.mode == "latest":
            self.gen = last
        elif self.mode == "story":
            training = self.trainer.status == "training"
            if self.games_at_one < FIRST_GAMES:
                self.gen = 1
                self.games_at_one += 1
            else:
                self.gen = story_next(self.gen, self.trainer.target if training else last)
                while self.gen > len(self.trainer.history):
                    if self.trainer.status != "training":
                        self.gen = max(1, len(self.trainer.history))
                        break
                    await asyncio.sleep(0.1)
        self.gen = max(1, min(self.gen, len(self.trainer.history)))
        if not self.fixed_speed:
            end = self.trainer.target if self.trainer.status == "training" else last
            self.speed = story_speed(self.gen, end) if self.mode == "story" else 1

    async def play_forever(self):
        while True:
            self.changed.clear()
            await self._pick()
            await self._game()

    async def _game(self):
        gen = self.gen
        layers = unpack(self.trainer.champions[gen - 1][None])
        await self.send({"type": "game", "gen": gen,
                         "best": self.trainer.history[gen - 1]["best"],
                         "weights": [w[0].round(3).tolist() for w, _ in layers],
                         "view": self.view()})
        world = World(np, make_games(1, self.rng))
        clock = asyncio.get_running_loop()
        action, t, due = None, 0, clock.time()
        while True:
            await self.running.wait()
            if self.changed.is_set():
                return
            values = think(np, layers, self.senses.look(world)[None])
            ms = STEP_MS / self.speed
            if t == 0:
                ms = max(ms, FIRST_FRAME_MS / self.speed ** 0.5)
            await self.send(self._frame(world, values, action, t, ms))
            # Keep to a schedule, so that slow sends do not add up. Never rush to catch up.
            due = max(due + ms / 1000, clock.time())
            await asyncio.sleep(due - clock.time())
            if world.status[0] != ALIVE:
                break
            action = int(decide(values)[0, 0])
            world.step(np.array([action]))
            t += 1
            if world.status[0] in (1, 2):       # crashed: the board did not change
                break
        await self.send({"type": "over", "cause": CAUSES[int(world.status[0])],
                         "apples": int(world.apples[0]), "gen": gen})
        try:
            await asyncio.wait_for(self.changed.wait(), PAUSE_AFTER_DEATH / self.speed ** 0.5)
        except TimeoutError:
            pass

    def _frame(self, world, values, action, t, ms):
        life = world.board[0, :CELLS]
        body = np.flatnonzero(life)
        body = body[np.argsort(-life[body])]        # highest countdown first = head first
        heading = int(world.heading[0])
        x, y = int(world.x[0]), int(world.y[0])
        wall, flesh = self.senses.distances(world)
        rays = []
        for ray, w, b in zip(RAYS, wall[0], flesh[0]):
            d, steps = (heading * 2 + ray) % 8, int(b or w)
            rays.append({"to": [x + steps * int(RAY_DX[d]), y + steps * int(RAY_DY[d])],
                         "hit": "body" if b else "wall"})
        apple = int(world.apple[0])
        return {
            "type": "step", "t": t, "ms": round(ms, 1),
            "body": [[int(c) % SIZE, int(c) // SIZE] for c in body],
            "apple": [apple % SIZE, apple // SIZE] if len(body) < CELLS else None,
            "heading": [[0, -1], [1, 0], [0, 1], [-1, 0]][heading],
            "apples": int(world.apples[0]),
            "energy": round(int(world.energy[0]) / MAX_ENERGY, 3),
            "ate": bool(world.ate[0]), "action": action,
            "activations": [v[0, 0].round(3).tolist() for v in values],
            "rays": rays,
        }
