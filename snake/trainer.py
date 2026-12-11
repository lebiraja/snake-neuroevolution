"""Runs evolution in a background thread and remembers the champion of every generation."""
import threading
import time
from datetime import datetime
from pathlib import Path

import numpy as np

from .backend import pick, to_numpy
from .evolution import Settings, breed, first_generation, play
from .world import make_games

GENERATIONS = 30
TEST_GAMES = 256


class Trainer:
    def __init__(self, folder="runs", settings=None, seed=None):
        self.xp, self.device = pick()
        self.settings = settings or Settings()
        self.seed = seed
        self.file = Path(folder) / "latest.npz"
        # The exam: the same games for every champion, and never used for selection.
        # Training scores of a champion are flattering, because it was picked for being lucky.
        self.exam = make_games(TEST_GAMES, np.random.default_rng(12345))
        self.target = GENERATIONS
        self.status = "stopped"
        self.run_id = 0             # changes when a new run replaces the old one
        self._stop = threading.Event()
        self._thread = None
        self._reset()
        if self.file.exists():
            self._load()

    def _reset(self):
        # Two sources of randomness: the CPU one deals games, the GPU one makes genes.
        self.deal = np.random.default_rng(self.seed)
        self.dice = self.xp.random.default_rng(self.seed)
        self.history, self.champions = [], []
        self.population = None

    def generation(self):
        """One full turn of the loop: play, rank, examine the champion, breed."""
        xp, s, started = self.xp, self.settings, time.perf_counter()
        if self.population is None:
            self.population = first_generation(xp, self.dice, s)
        scores, _ = play(xp, self.population, make_games(s.games, self.deal), s.max_steps)
        fitness = scores.mean(axis=1)
        champion = self.population[fitness.argmax()][None]
        exam, _ = play(xp, champion, self.exam, s.max_steps)

        gen_best = int(scores.max())
        entry = {
            "gen": len(self.history) + 1,
            "best": max([gen_best] + [h["best"] for h in self.history[-1:]]),
            "gen_best": gen_best,
            "mean": round(float(fitness.mean()), 3),
            "champion": round(float(exam.mean()), 3),
        }
        self.population = breed(xp, self.dice, self.population, fitness, s)
        self.champions.append(to_numpy(champion)[0])
        entry["seconds"] = round(time.perf_counter() - started, 3)
        self.history.append(entry)      # last, because viewers look at this list
        return entry

    def _run(self):
        try:
            while len(self.history) < self.target and not self._stop.is_set():
                print(self.generation(), flush=True)
                self._save()
        finally:
            self._settle()

    def _settle(self):
        self.status = "done" if len(self.history) >= self.target else "stopped"

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self.status = "training"
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def stop(self):
        """Finish the generation in progress, then stop. Blocks until that is done."""
        self._stop.set()
        if self._thread and self._thread.is_alive():
            self.status = "stopping"
            self._thread.join()
            self._settle()

    def restart(self):
        self.stop()
        if self.file.exists():          # keep the old run instead of overwriting it
            self.file.rename(self.file.with_name(f"run-{datetime.now():%Y%m%d-%H%M%S}.npz"))
        self._reset()
        self.run_id += 1
        self.target = GENERATIONS
        self.start()

    def more(self, count=GENERATIONS):
        self.target = max(self.target, len(self.history)) + count
        self.start()

    def _save(self):
        self.file.parent.mkdir(exist_ok=True)
        temp = self.file.with_name("saving.npz")
        np.savez(temp, champions=np.array(self.champions), population=to_numpy(self.population),
                 target=self.target,
                 history=np.array([list(h.values()) for h in self.history]))
        temp.replace(self.file)

    def _load(self):
        data = np.load(self.file)
        keys = ["gen", "best", "gen_best", "mean", "champion", "seconds"]
        whole = {"gen", "best", "gen_best"}
        self.history = [{k: int(v) if k in whole else float(v) for k, v in zip(keys, row)}
                        for row in data["history"]]
        self.champions = list(data["champions"])
        self.population = self.xp.asarray(data["population"])
        self.target = int(data["target"])
        self._settle()
