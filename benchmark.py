"""Measure the champions of a saved run, and export the run for the docs.

    docker compose run --rm snake python benchmark.py

Every chosen champion plays the same 2,000 games. These games are new: they were used neither
for training nor for the exam line in the chart.
"""
import csv
import shutil

import numpy as np

from snake.backend import pick, to_numpy
from snake.brain import decide, think, unpack
from snake.senses import Senses
from snake.world import ALIVE, SIZE, STARVED, TAIL, WALL, World, make_games

GAMES = 2000


def measure(xp, genome, games):
    """Play all games with one brain.

    Returns apples, moves, moves spent beside a wall, and cause of death, all per game.
    """
    world, senses = World(xp, games), Senses(xp)
    layers = unpack(xp.asarray(genome)[None])
    moves = xp.zeros(world.n, dtype=int)
    edge = xp.zeros(world.n, dtype=int)
    while bool((world.status == ALIVE).any()):
        for _ in range(16):
            alive = world.status == ALIVE
            beside = ((world.x == 0) | (world.x == SIZE - 1)
                      | (world.y == 0) | (world.y == SIZE - 1))
            moves += alive
            edge += alive & beside
            world.step(decide(think(xp, layers, senses.look(world)[None])).reshape(-1))
    return [to_numpy(a) for a in (world.apples, moves, edge, world.status)]


def main():
    xp, device = pick()
    run = np.load("runs/latest.npz")
    champions, history = run["champions"], run["history"]
    last = len(champions)

    shutil.copy("runs/latest.npz", f"results/run-{last}.npz")
    with open("results/history.csv", "w", newline="") as f:
        out = csv.writer(f, lineterminator="\n")
        out.writerow(["generation", "best_ever", "best_this_generation", "population_mean",
                      "champion_exam_mean"])
        out.writerows([int(r[0]), int(r[1]), int(r[2]), r[3], r[4]] for r in history)

    games = make_games(GAMES, np.random.default_rng(777))
    print(f"{device}, {GAMES:,} games per champion\n")
    print("| generation | mean apples | standard error | median | worst 10% | best 10% | best game "
          "| moves per apple | time beside a wall | died: body | died: wall | starved |")
    print("|---" * 12 + "|")
    for gen in [g for g in (1, 5, 10, 20, 30, 40, 50, 60) if g <= last]:
        apples, moves, edge, status = measure(xp, champions[gen - 1], games)
        share = [f"{(status == cause).mean():.0%}" for cause in (TAIL, WALL, STARVED)]
        low, mid, high = np.percentile(apples, [10, 50, 90])
        print(f"| {gen} | {apples.mean():.1f} | {apples.std() / GAMES ** 0.5:.2f} | {mid:.0f} "
              f"| {low:.0f} | {high:.0f} | {apples.max()} | {moves.sum() / apples.sum():.1f} "
              f"| {edge.sum() / moves.sum():.0%} "
              f"| {' | '.join(share)} |", flush=True)


if __name__ == "__main__":
    main()
