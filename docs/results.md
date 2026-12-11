# Results

Machine: NVIDIA RTX 4050 Laptop GPU (6 GB), Intel Core i7-13650HX. One training run of 60
generations, 2,000 brains and 8 games per brain. The run is saved in
[`results/run-60.npz`](../results/run-60.npz), and the numbers behind the chart are in
[`results/history.csv`](../results/history.csv).

![Apples per game over 60 generations](images/progress.svg)

## 30 generations against 60

We trained 30 generations, then continued from the same population for 30 more. Each champion
below then played the same 2,000 new games, used neither in training nor in the chart.

| generation | mean apples | standard error | median | worst 10% | best 10% | best game | moves per apple | time beside a wall | died: body | died: wall | starved |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 8.5 | 0.15 | 7 | 1 | 18 | 30 | 24.2 | 13% | 64% | 1% | 35% |
| 5 | 11.6 | 0.18 | 10 | 2 | 23 | 44 | 14.6 | 13% | 73% | 21% | 6% |
| 10 | 16.6 | 0.22 | 17 | 3 | 30 | 45 | 22.3 | 47% | 42% | 19% | 39% |
| 20 | 31.6 | 0.19 | 34 | 22 | 39 | 46 | 22.2 | 14% | 26% | 41% | 33% |
| 30 | 35.5 | 0.16 | 37 | 26 | 43 | 47 | 23.4 | 39% | 82% | 8% | 10% |
| 40 | 40.4 | 0.14 | 42 | 32 | 46 | 50 | 24.1 | 39% | 52% | 3% | 45% |
| 50 | 41.8 | 0.13 | 43 | 34 | 47 | 52 | 22.8 | 36% | 34% | 37% | 29% |
| 60 | 42.6 | 0.11 | 44 | 36 | 48 | 54 | 24.4 | 40% | 36% | 53% | 11% |

"Worst 10%" is the 10th percentile: one game in ten ends at or below that score. "Best 10%" is the
90th. Reproduce the table with `cp results/run-60.npz runs/latest.npz` and
`docker compose run --rm snake python benchmark.py`.

### What happened in the first 30

- **Mean apples went from 8.5 to 35.5.** Most of all progress happened here.
- **Generation 1 is not zero.** It is the best of 2,000 random brains, so it is a lucky find. The
  average random brain ate only 0.25 apples.
- **It was not smooth.** The champion line jumps up and down early on, because each generation
  picks its champion from only 8 games.
- **The jump from 10 to 20 is mostly about bad games.** The worst tenth rose from 3 apples to 22.

### What happened in the next 30

- **Mean apples went from 35.5 to 42.6, about 20% more.** Progress slowed: generations 30 to 40
  added 4.9 apples, 40 to 50 added 1.4, and 50 to 60 added 0.8.
- **The gain is mostly consistency.** The worst tenth rose by 10 apples (26 to 36), the best tenth
  by only 5 (43 to 48).
- **The whole population improved too**, from 15.8 to 24.0 apples on average.
- **It is not efficient.** A champion makes about 23 moves per apple, though two random cells are
  only about 9 moves apart. From generation 30 on it spends 36% to 40% of its moves beside a wall,
  where 27% of the cells are. Fitness counts apples and not speed, so nothing pushes it to hurry.
- **The way it dies keeps changing.** At generation 30, 82% of games end with a bite into its own
  body. At 40, starving is almost as common as biting. At 60, hitting the wall leads. Different
  champions have different weaknesses.

### Why does it slow down?

We have not tested this, but the design suggests a reason. The snake sees only the nearest
obstacle along 7 rays. It cannot see whether a gap leads to a dead end, and it has no memory. A
long snake can trap itself before any ray shows danger. Better senses may help more than more
generations.

### Training time

The first 30 generations took 117 seconds in total. Generations 31 to 60 took 6 to 14 seconds
each, but other experiments were using the same GPU then, so those times are not comparable.

## Pure luck

Is this learning, or just trying many brains? We drew 60,000 random brains, as many as 30
generations contain, and kept the best one. On the 256 exam games it averaged **8.4 apples**. The
evolved champion of generation 30 averaged 35.0 on the same games.

## GPU against CPU

The same brains playing the same games for up to 160 moves, timed once each:

| Games at once | NumPy (CPU) | CuPy (GPU) | GPU is |
|---|---|---|---|
| 8 | 0.01 s | 0.18 s | 0.1x |
| 800 | 0.23 s | 0.26 s | 0.9x |
| 8,000 | 2.94 s | 0.33 s | 8.8x |
| 16,000 (our training size) | 7.17 s | 0.27 s | **26.1x** |
| 64,000 | 27.44 s | 1.14 s | 24.1x |

The GPU takes about the same time for 8 games as for 16,000. It loses when the batch is small and
wins when it is large. The CPU column is our array code as written, not the fastest possible CPU
program.

## Which parts of evolution matter?

We trained new runs of 30 generations with one part removed, twice each with different random
seeds. Scores are the champion's average over the 256 exam games.

| Run | Generation 10 | Generation 30 | Each seed at 30 |
|---|---|---|---|
| everything on | 17.8 | 34.0 | 33.8, 34.2 |
| no elites | 15.4 | 27.1 | 28.0, 26.3 |
| no crossover | 19.6 | 38.3 | 35.9, 40.7 |
| no mutation | 6.6 | 6.6 | 6.4, 6.7 |

- **Without mutation, learning stops.** Crossover only rearranges genes that already exist, so the
  population soon runs out of new combinations that help.
- **Without elites, the score is lower.** Both runs ended about 6 to 8 apples below the full
  version. Good brains get lost when every child is changed.
- **Without crossover, both runs scored higher.** That surprised us. One possible reason is that
  two good networks can solve the game in different ways, and mixing their weights gives a child
  that does neither well. Two runs are too few to be sure, so treat this as a question to test.

Two more variants are in `experiments.py` but have not been measured yet: 1 game per brain, and
200 brains instead of 2,000.
