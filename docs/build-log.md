# How it was built

In order, including the mistakes.

1. **Understand the idea.** Transcribe the video, count neurons and grid cells in the frames, and
   list what it does not say ([idea.md](idea.md)).
2. **Fix the contract.** Write the [WebSocket messages](protocol.md) first, so the page and the
   server could be built at the same time.
3. **The world.** Thousands of boards in arrays, with the body stored as a countdown.
4. **The senses.** All rays worked out once into lookup tables.
5. **The brain.** Three matrix multiplications, checked against plain loops.
6. **Evolution.** Selection, crossover, mutation, elitism. A tiny trial on the CPU (300 brains,
   4 games) already went from a best game of 10 to 31 in 12 generations.
7. **The GPU.** Swap NumPy for CuPy and check that both play the same 800 games.
8. **The live view and the page.**
9. **Train** 30 generations, then 30 more from the same population.
10. **Measure** champions on 2,000 new games, and remove parts to see which matter
    ([results.md](results.md)).

## What went wrong

| Problem | Cause | Fix |
|---|---|---|
| Image build failed | NumPy 2.5 needs Python 3.12, the image has 3.11 | pin NumPy 2.4.6 |
| Build began downloading gigabytes of CUDA | CuPy's `[ctk]` extra insists on the newest versions | copy the 12.8 libraries from the PyTorch image and install plain CuPy |
| Stop looked as if it did nothing | it waits for the current generation, but the page still said "Training" | a visible "stopping" state, and a test |
| Vision rays floated beside the head | they started at the cell the head was still moving to | start them at the drawn head |
| A champion's training score is too flattering | the best of 2,000 is partly lucky | a separate exam of 256 games |

## What the tests check

Movement, growth, all the ways to die, senses worked out by hand, that rotating the world does not
change the senses, the network against plain loops, that elites survive, that CPU and GPU agree,
the stream's format, the controls, and that a saved run survives a restart.
