# How a snake learns without a teacher

Read this from top to bottom with the code open. Each part names the file it explains.
It is all plain array maths, with no ML library.

**The loop in one picture**

```
random brains ──> play 8 games each ──> rank by apples eaten
      ^                                        │
      │                                        v
 next generation <── mutate <── mix genes <── keep the best
```

## 1. The world (`snake/world.py`)

The board is 14 x 14 cells. A snake starts 3 cells long and has 100 energy. Each move costs
1 energy and an apple refills it. It dies by hitting the wall, biting itself, or running out.

**Trick 1: the body is a countdown.** We could store the body as a list of cells, but lists
of different lengths are slow on a GPU. Instead each cell stores *how many moves until the
snake leaves it*. A snake of length 3 moving right:

```
before   . 1 2 3 .      tail = 1, head = 3
minus 1  . 0 1 2 .      the tail cell empties by itself
new head . 0 1 2 3      write the length at the new head
```

Eating means skipping the "minus 1", so the snake is one cell longer. A collision is simply
"the cell I am entering is not 0".

**Trick 2: no loop over snakes.** `x`, `y`, `heading` and the board all have one row per game.
`self.x + self.dx[heading]` moves 16,000 snakes in one line. `if` becomes `where`:
`where(moved, new_x, old_x)` means "use new_x for the snakes that moved".

**Trick 3: luck is dealt in advance.** Every brain in a generation plays the same 8 games with
the same apple sequence, so nobody wins by getting easier apples.

## 2. The senses (`snake/senses.py`)

A network only understands numbers, so we choose 16 that describe the situation:

| inputs | meaning | formula |
|---|---|---|
| 0 to 6 | wall along 7 rays | 1 / distance |
| 7 to 13 | own body along the same rays | 1 / distance, 0 if not in sight |
| 14 | is the apple ahead or behind? | forward part of the arrow to the apple |
| 15 | is the apple right or left? | sideways part of the same arrow |

- **Why 1 / distance?** Danger next to you should shout (1.0) and danger far away should
  whisper (0.1).
- **The compass is two dot products.** If the apple is 4 cells ahead and 3 to the left, the
  distance is √(4² + 3²) = 5, so the inputs are 4/5 = 0.8 and -3/5 = -0.6. A test checks
  exactly this case.
- **Why relative to the head?** Turn the board by 90 degrees and these numbers stay the same.
  One lesson then works in all four directions. With absolute inputs, the snake would have to
  learn "wall ahead means turn" four times.
- **Why only 7 rays?** The eighth points straight back, where the neck always is.

Rays are never walked step by step during play. All rays from all 196 cells are worked out once
at startup, and sensing is a table lookup.

**What it cannot sense:** the shape of its whole body, or whether a gap leads to a dead end.
Remember this when you watch long snakes die.

## 3. The brain (`snake/brain.py`)

```
16 inputs ──> 16 neurons ──> 10 neurons ──> 3 outputs (left, straight, right)
```

One neuron does three things: multiply each input by a weight, add them up with a bias, and
squash the total with `tanh` into the range -1 to 1.

Worked example, with two inputs:

```
inputs    wall in front = 1.0      apple to the right = 0.5
weights                   2.0                          1.0      bias = -1.0
sum       1.0*2.0 + 0.5*1.0 - 1.0 = 1.5
output    tanh(1.5) = 0.905        "strongly on"
```

A whole layer is one matrix multiplication: `tanh(inputs @ weights + bias)`. A test runs the
same network with plain Python loops, one neuron at a time, and checks the answers match.

- **Why squash?** Without `tanh`, three layers collapse into one, because a straight line of a
  straight line is still a straight line. The bend lets the network express "turn right, but
  only if my body is not there".
- **The decision:** the largest of the three outputs wins.
- **Size:** 272 + 170 + 33 = 475 numbers. That flat row of 475 numbers is the **genome**.
- **No memory:** the same 16 inputs always give the same move.

## 4. Evolution (`snake/evolution.py`)

We need the 475 numbers that play well. Nobody knows them, and there is no list of correct
moves to learn from. So we breed them. `breed` has four parts:

1. **Selection.** Rank 2,000 brains by average apples over 8 games. The top 200 may have
   children. This is the only place where "good" is defined. There is no reward for getting
   closer to the apple and no penalty for dying.
2. **Crossover.** Half of the children have two parents. For each gene, flip a coin to pick
   the parent it comes from.
3. **Mutation.** Each gene has a 10% chance to be nudged by a random amount, typically 0.3.
   Mixing only rearranges what already exists. Mutation is the source of anything new.
4. **Elitism.** The best 20 are copied unchanged, so a good brain cannot be lost.

**Fitness is a noisy measurement.** One game says little about a brain, because an easy apple
sequence flatters a bad player. Averaging 8 games reduces the noise.

**The champion needs an exam.** The top scorer out of 2,000 is partly good and partly lucky, so
its training score is too flattering. We replay each champion on 256 separate games that are
never used for selection. That is the "champion" line in the chart. It is the same idea as a
test set in machine learning.

**How this differs from what you will meet later**

| | Evolution (here) | Backpropagation | Reinforcement learning (DQN) |
|---|---|---|---|
| Learns from | final scores only | correct answers | rewards after each move |
| Finds better weights by | random changes, keep winners | calculus: which way is downhill | calculus on predicted reward |
| Needs a differentiable model | no | yes | yes |
| Scales to millions of weights | poorly | very well | well |

## 5. The GPU (`snake/backend.py`)

The code is written against `xp`, which is either NumPy or CuPy. CuPy copies NumPy's API and
runs each operation on the graphics card. `xp.tanh(a @ w + b)` is the same line on both. A test
plays the same 800 games on each and compares the scores.

- **A GPU is wide, not quick.** Starting any operation costs about the same for 1 snake or
  16,000. That is why everything above is built from big arrays.
- **Talking to the GPU is slow.** Asking "is anyone still alive?" makes the CPU wait for an
  answer, so the loop asks only every 16 moves.
- **The snake on screen uses NumPy.** One snake is too small a job for a GPU. It runs the same
  code with a batch of one, so what you see is what the trained brain does.

## 6. The live view (`snake/viewer.py`, `snake/server.py`, `static/`)

Training runs in a background thread. For each open browser, the server takes a champion, plays
a new random game, and streams every move: body, rays and all 45 neuron values. The browser only
draws. Nothing is pre-recorded, so the same champion scores differently every time.

![The live view at generation 60](docs/images/generation-60.png)

In the network panel, green lines are positive weights and red lines are negative ones.

## 7. What came out

| | Generation 1 | Generation 30 | Generation 60 |
|---|---|---|---|
| Mean apples over 2,000 new games | 8.5 | 35.5 | 42.6 |

Five lessons, with the full numbers in [docs/results.md](docs/results.md):

1. **It is learning, not luck.** The best of 60,000 random brains averages 8.4 apples.
2. **Mutation is essential.** Without it the score stayed at 6.6 from generation 10 to 30. Mixing
   old genes cannot invent new ones.
3. **A textbook part may not help.** Our two runs without crossover scored higher (38.3 against
   34.0). Two runs do not prove it, but it shows why you measure instead of assuming.
4. **You get what you reward.** We count apples and not speed, so the champion takes about 23
   moves per apple and wanders.
5. **More training has limits.** Generations 30 to 60 added 7 apples, and the last ten added less
   than one. The next step is probably better senses, not more generations.

## 8. Try it yourself

Change one thing, train from scratch, and compare the champion line.

1. In `evolution.py`, set `mutation_size` to 1.0, then to 0.05. What goes wrong in each case?
2. In `world.py`, lower `MAX_ENERGY` to 40. Does the snake become faster or just die earlier?
3. Change the fitness in `trainer.py` so that fewer moves per apple is better.
4. Replace the two compass inputs with zeros. How far does it get blind to the apple?
