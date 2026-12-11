# Where the idea came from

The starting point was a one-minute social media video of a snake game. A narrator explains that
a neural network with random weights learns to play by evolution, over 30 generations. The screen
shows the game, the network and a progress chart.

The video gives the idea but no code and few details. This project is our own version, written
from scratch. The video itself is not included here, because it belongs to its creator.

**How we took it apart:** we transcribed the narration with a local Whisper model, then went
through the frames and counted what was visible.

## What the video says or shows

| Part | Detail | Where from |
|---|---|---|
| Senses | 7 vision rays and a relative food compass | narration |
| Network | 16 inputs, hidden layers of 16 and 10, 3 outputs | counted on screen |
| Arena | 14 x 14 playable cells inside a stone wall | counted on screen |
| Start | length 3, random weights | narration and screen |
| Death | wall, own tail, or running out of energy | narration |
| Learning | strongest brains survive, mutated copies carry on | narration |
| Best score | 10 in generation 1, 34 by generation 30 | screen |

## What we had to decide ourselves

| Missing from the video | Our choice |
|---|---|
| What the 16 inputs are | 7 rays x (wall, body) + 2 compass values |
| What the 3 outputs are | turn left, go straight, turn right |
| Population | 2,000 brains, 8 games each |
| Fitness | average apples eaten, nothing else |
| Selection | best 200 breed, best 20 survive unchanged |
| Crossover | half of the children have two parents |
| Mutation | each gene has a 10% chance of a random nudge of about 0.3 |
| Energy | 100 moves, refilled by each apple |
| Activation | tanh |

## Reading the video's claims carefully

- It says the snake gets over 30 apples. The final run shown ends at 23. The 34 is the best score
  ever reached.
- It says "a single neural network". It is a population, shown one at a time.
- Its generation 1 already had a best score of 10. Luck alone gets somewhere, so we measured luck
  separately (see [results.md](results.md)).

We do not know the video's population size, so our scores and its scores are not a fair race.

## Where it could go next

The video suggests moving walls, poison apples and a shrinking arena.
