# Snake that learns by evolution

2,000 small neural networks play Snake on the GPU. The best ones breed, with small random
changes, and the next generation plays again. Nobody shows them a correct move. After 60
generations the champion eats **42.6 apples per game** on average, up from 8.5.

The game, the network and the evolution are written by hand in NumPy-style array code
(CuPy runs it on the GPU). No ML library is used.

![Generation 1 wandering, then generation 60 hunting apples, with the live network beside it](docs/images/demo.gif)

*First clip: generation 1 at normal speed. Second clip: generation 60 at 2x.*

## Results

![Apples per game over 60 generations](docs/images/progress.svg)

Each champion below played the same 2,000 games, none of them used in training.

| | Generation 1 | Generation 30 | Generation 60 |
|---|---|---|---|
| Mean apples | 8.5 | 35.5 | **42.6** |
| Worst 10% of games score at most | 1 | 26 | 36 |
| Best game | 30 | 47 | 54 |

[Full benchmarks](docs/results.md): 30 against 60 generations, how the snakes die, GPU against
CPU, pure luck, and what happens when parts of evolution are removed.

## Run it

You need Docker and, for the GPU, an NVIDIA card with the NVIDIA Container Toolkit.

```bash
git clone https://github.com/lebiraja/snake-neuroevolution
cd snake-neuroevolution
cp results/run-60.npz runs/latest.npz    # optional: start from the trained 60 generations
docker compose up -d                     # then open http://localhost:8101
```

Skip the `cp` line to watch it learn from zero. That took about 2 minutes for 30 generations on
an RTX 4050 laptop GPU. The first build downloads the large PyTorch image, only to take
NVIDIA's CUDA libraries out of it.

**No NVIDIA GPU?** Use
`docker compose -f docker-compose.yml -f docker-compose.cpu.yml up -d`. Watching the trained run
is fine on a CPU, but training is much slower.

**Permission error on `runs/`?** The container writes as user 1000. Run `chmod a+rwx runs results`.

| To do this | Use |
|---|---|
| Watch generation 1 to the last, slow, fast, then slow | **Story** |
| Watch the newest champion | **Latest** |
| Watch one generation | click it on the progress chart |
| Train further, or start over (the old run is kept) | the training panel |

Keys: `Space` pauses, `R` toggles the vision rays.

```bash
docker compose run --rm snake pytest                  # tests
docker compose run --rm snake python benchmark.py     # benchmark the champions of your run
docker compose run --rm snake python experiments.py   # speed, luck and ablation experiments
```

## Learn from it

| Read | For |
|---|---|
| [LEARN.md](LEARN.md) | **start here**: every step explained, with worked examples |
| [docs/idea.md](docs/idea.md) | where the idea came from and what we had to work out |
| [docs/results.md](docs/results.md) | all benchmarks and what they mean |
| [docs/build-log.md](docs/build-log.md) | how it was built, in order, including what went wrong |
| [docs/architecture.md](docs/architecture.md) | how the parts fit together |
| [docs/protocol.md](docs/protocol.md) | the WebSocket messages |

## License

[MIT](LICENSE)
