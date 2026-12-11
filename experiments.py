"""Ask "does this part matter?" by removing it and training again.

    docker compose run --rm snake python experiments.py [speed|luck|parts]

Every brain is scored on the same 256 exam games that training never uses.
"""
import sys
import time
from dataclasses import replace

import numpy as np

from snake.backend import pick
from snake.evolution import Settings, first_generation, play
from snake.trainer import Trainer
from snake.world import make_games


def speed():
    """The same games on the CPU and on the GPU, for growing batch sizes."""
    gpu, name = pick()
    if gpu is np:
        sys.exit("no GPU")
    print(f"| games at once | NumPy (CPU) | CuPy ({name}) | GPU is |\n|---|---|---|---|")
    for brains in (1, 100, 1000, 2000, 8000):
        genomes = first_generation(np, np.random.default_rng(0), Settings(population=brains))
        games = make_games(8, np.random.default_rng(0))
        times = []
        for xp in (np, gpu):
            g = xp.asarray(genomes)
            play(xp, g, games, 32)                      # warm up: compile GPU kernels
            start = time.perf_counter()
            play(xp, g, games, 160)
            times.append(time.perf_counter() - start)
        print(f"| {brains * 8:,} | {times[0]:.2f} s | {times[1]:.2f} s | {times[0] / times[1]:.1f}x |",
              flush=True)


def luck():
    """How far does pure guessing get? Random brains, no evolution."""
    xp, _ = pick()
    rng, deal = xp.random.default_rng(0), np.random.default_rng(0)
    s = Settings()
    top, best = -1.0, None
    for _ in range(30):                                 # as many brains as a 30-generation run
        g = first_generation(xp, rng, s)
        fitness = play(xp, g, make_games(s.games, deal), s.max_steps)[0].mean(axis=1)
        if float(fitness.max()) > top:
            top, best = float(fitness.max()), g[fitness.argmax()][None]
    exam = Trainer("/tmp/none").exam
    print(f"best of {30 * s.population:,} random brains: "
          f"exam mean {float(play(xp, best, exam, s.max_steps)[0].mean()):.1f} apples")


def parts(seeds=2):
    """Train full runs with one part changed."""
    base = Settings()
    variants = {
        "everything on": base,
        "no mutation": replace(base, mutation_rate=0.0),
        "no crossover": replace(base, crossover=0.0),
        "no elites": replace(base, elites=0),
        "1 game per brain": replace(base, games=1),
        "200 brains, not 2000": replace(base, population=200, elites=2, parents=20),
    }
    print("| run | exam at gen 10 | exam at gen 30 | each seed at 30 |\n|---|---|---|---|")
    for name, settings in variants.items():
        ten, thirty = [], []
        for seed in range(seeds):
            t = Trainer("/tmp/none", settings, seed)
            for _ in range(30):
                t.generation()
            ten.append(t.history[9]["champion"])
            thirty.append(t.history[29]["champion"])
        print(f"| {name} | {np.mean(ten):.1f} | {np.mean(thirty):.1f} | "
              f"{', '.join(f'{v:.1f}' for v in thirty)} |", flush=True)


if __name__ == "__main__":
    chosen = sys.argv[1:] or ["speed", "luck", "parts"]
    for each in chosen:
        {"speed": speed, "luck": luck, "parts": parts}[each]()
        print()
