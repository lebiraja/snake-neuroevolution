import numpy as np
import pytest

from snake import brain
from snake.backend import pick, to_numpy
from snake.evolution import Settings, breed, first_generation, play
from snake.senses import Senses
from snake.world import ALIVE, CELLS, MAX_ENERGY, SIZE, STARVED, TAIL, WALL, World, make_games

LEFT, STRAIGHT, RIGHT = 0, 1, 2


def world(x=5, y=5, heading=1, apple=0):
    games = make_games(1, np.random.default_rng(0))
    games["x"][0], games["y"][0], games["heading"][0] = x, y, heading
    w = World(np, games)
    w.apple[0] = apple
    return w


def go(w, *actions):
    for a in actions:
        w.step(np.array([a]))


def test_moving_keeps_length_and_shifts_body():
    w = world()
    go(w, STRAIGHT)
    assert (w.x[0], w.y[0]) == (6, 5)
    assert w.board[0, 5 * SIZE + 4:5 * SIZE + 7].tolist() == [1, 2, 3]
    assert (w.board > 0).sum() == 3


def test_turns_are_relative_to_heading():
    w = world(heading=0)
    go(w, RIGHT)
    assert (w.x[0], w.y[0], w.heading[0]) == (6, 5, 1)
    go(w, LEFT)
    assert (w.x[0], w.y[0], w.heading[0]) == (6, 4, 0)


def test_eating_grows_refills_and_moves_apple():
    w = world(apple=5 * SIZE + 7)
    go(w, STRAIGHT)
    assert w.energy[0] == MAX_ENERGY - 1
    go(w, STRAIGHT)
    assert (w.apples[0], w.length[0], w.energy[0]) == (1, 4, MAX_ENERGY)
    assert (w.board > 0).sum() == 4
    assert w.board[0, w.apple[0]] == 0


def test_wall_kills_and_freezes():
    w = world(x=SIZE - 1)
    go(w, STRAIGHT)
    assert w.status[0] == WALL and w.x[0] == SIZE - 1
    before = w.board.copy()
    go(w, LEFT)
    assert (w.board == before).all() and w.status[0] == WALL


@pytest.mark.parametrize("extra, expected", [(0, ALIVE), (1, TAIL)])
def test_following_your_tail_is_legal_but_biting_your_body_is_not(extra, expected):
    w = world()                             # head at (5,5), facing right, body curled below
    w.board[0] = 0
    for (x, y), life in {(5, 5): 4, (4, 5): 3, (4, 6): 2, (5, 6): 1}.items():
        w.board[0, y * SIZE + x] = life + extra
    w.length[0] = 4 + extra
    go(w, RIGHT)                            # into (5,6): the tail cell, or body if longer
    assert w.status[0] == expected


def test_starving():
    w = world()
    go(w, *[RIGHT] * MAX_ENERGY)
    assert w.status[0] == STARVED


def test_same_game_gives_same_apples_to_every_brain():
    w = World(np, make_games(3, np.random.default_rng(1)), brains=4)
    assert (w.apple.reshape(4, 3) == w.apple[:3]).all()


def test_senses_by_hand():
    w = world(x=5, y=5, heading=1, apple=2 * SIZE + 9)     # facing right, apple 4 ahead, 3 left
    s = Senses(np).look(w)[0]
    assert s[3] == pytest.approx(1 / 9)                    # front wall: cells 6..13, then wall
    assert s[1] == pytest.approx(1 / 6)                    # left is up
    assert s[7:14].tolist() == [0] * 7                     # body is directly behind
    assert s[14:].tolist() == pytest.approx([0.8, -0.6])


def test_senses_do_not_change_when_the_world_is_rotated():
    looks = []
    for heading, (fx, fy) in enumerate([(0, -1), (1, 0), (0, 1), (-1, 0)]):
        # start 6 cells from the wall behind, apple 2 ahead and 1 to the right
        centre = {0: (6, 7), 1: (6, 6), 2: (7, 6), 3: (7, 7)}[heading]
        x, y = centre
        ax, ay = x + 2 * fx - fy, y + 2 * fy + fx
        looks.append(Senses(np).look(world(x, y, heading, ay * SIZE + ax))[0])
    for other in looks[1:]:
        np.testing.assert_allclose(other, looks[0])


def test_think_matches_neuron_by_neuron_loops():
    rng = np.random.default_rng(0)
    genome = rng.standard_normal((1, brain.GENES), dtype=np.float32)
    inputs = rng.standard_normal(16, dtype=np.float32)
    assert brain.GENES == 475
    values, at = list(inputs), 0
    for a, b in zip(brain.LAYERS, brain.LAYERS[1:]):
        w, bias = genome[0, at:at + a * b], genome[0, at + a * b:at + a * b + b]
        values = [np.tanh(sum(values[i] * w[i * b + o] for i in range(a)) + bias[o]) for o in range(b)]
        at += a * b + b
    fast = brain.think(np, brain.unpack(genome), inputs[None, None])[-1][0, 0]
    np.testing.assert_allclose(fast, values, rtol=1e-4)


def test_breed_keeps_elites_and_shape():
    s = Settings(population=50, elites=3, parents=10)
    rng = np.random.default_rng(0)
    g = first_generation(np, rng, s)
    fitness = np.arange(50.0)
    new = breed(np, rng, g, fitness, s)
    assert new.shape == g.shape
    np.testing.assert_array_equal(new[:3], g[[49, 48, 47]])


def test_gpu_and_cpu_play_identical_games():
    xp, name = pick()
    if xp is np:
        pytest.skip("no GPU")
    rng = np.random.default_rng(3)
    genomes = first_generation(np, rng, Settings(population=200))
    games = make_games(4, rng)
    cpu, _ = play(np, genomes, games, 300)
    gpu, _ = play(xp, xp.asarray(genomes), games, 300)
    assert cpu.max() > 0
    # float32 rounding may flip a near-tie, so allow a couple of different games out of 800
    assert (to_numpy(gpu) != cpu).mean() < 0.005
