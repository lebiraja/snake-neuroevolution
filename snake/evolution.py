"""The learning. No gradients, no examples: play, rank, breed, repeat."""
from dataclasses import dataclass

from .brain import GENES, decide, think, unpack
from .senses import Senses
from .world import ALIVE, World


@dataclass
class Settings:
    population: int = 2000      # brains per generation
    games: int = 8              # games each brain plays, to average out luck
    elites: int = 20            # best brains copied unchanged
    parents: int = 200          # best brains allowed to breed
    crossover: float = 0.5      # share of children with two parents
    mutation_rate: float = 0.1  # chance that a gene changes
    mutation_size: float = 0.3  # typical size of a change
    max_steps: int = 5000       # safety stop for very long games


def first_generation(xp, rng, s):
    """Random brains. Standard normal weights, nothing learned."""
    return rng.standard_normal((s.population, GENES), dtype=xp.float32)


def play(xp, genomes, games, max_steps):
    """Every brain plays every game. Returns apples eaten (brains, games) and moves made."""
    brains, count = len(genomes), len(games["x"])
    world, senses, layers = World(xp, games, brains), Senses(xp), unpack(genomes)
    for step in range(max_steps):
        # Asking "is anyone alive?" makes the CPU wait for the GPU, so ask rarely.
        if step % 16 == 0 and not bool((world.status == ALIVE).any()):
            break
        inputs = senses.look(world).reshape(brains, count, -1)
        world.step(decide(think(xp, layers, inputs)).reshape(-1))
    return world.apples.reshape(brains, count), step


def breed(xp, rng, genomes, fitness, s):
    """Build the next generation from this one."""
    order = xp.argsort(-fitness)
    ranked = genomes[order]

    # Selection: each child draws two parents from the top of the ranking.
    children = s.population - s.elites
    mother = ranked[rng.integers(0, s.parents, children)]
    father = ranked[rng.integers(0, s.parents, children)]

    # Crossover: for some children, flip a coin per gene to choose which parent it is from.
    mixed = rng.random((children, 1)) < s.crossover
    from_father = mixed & (rng.random((children, GENES)) < 0.5)
    child = xp.where(from_father, father, mother)

    # Mutation: nudge a few genes by a random amount. This is the only source of new ideas.
    hit = rng.random((children, GENES)) < s.mutation_rate
    nudge = rng.standard_normal((children, GENES), dtype=xp.float32) * s.mutation_size
    child = child + hit * nudge

    # Elitism: the best few survive untouched, so a good brain is not lost to bad luck.
    return xp.concatenate([ranked[:s.elites], child]).astype(xp.float32)
