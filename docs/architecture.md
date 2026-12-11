# Architecture

One container runs one Python process. It trains on the GPU in a background thread and serves the
page and a WebSocket.

```
            training thread                              one per open browser
 ┌──────────────────────────────────────┐        ┌──────────────────────────────────┐
 │ trainer.py                           │        │ viewer.py                        │
 │  evolution.py: play, rank, breed     │champion│  one new game, batch of one      │
 │   ├ world.py    16,000 boards        │───────>│   ├ world.py                     │
 │   ├ senses.py   16 inputs each       │        │   ├ senses.py                    │
 │   └ brain.py    2,000 networks       │        │   └ brain.py                     │
 │  runs on CuPy (GPU)                  │        │  runs on NumPy (CPU)             │
 └──────────────┬───────────────────────┘        └───────────────┬──────────────────┘
                │ after every generation                         │ every move, WebSocket
                v                                                v
        runs/latest.npz                                static/ (canvas drawing only)
```

| File | Job | Knows about |
|---|---|---|
| `snake/backend.py` | choose CuPy or NumPy | nothing else |
| `snake/world.py` | rules of the game | arrays only |
| `snake/senses.py` | turn a board into 16 numbers | world |
| `snake/brain.py` | turn 16 numbers into a move | arrays only |
| `snake/evolution.py` | play, select, cross, mutate | world, senses, brain |
| `snake/trainer.py` | loop, exam, save and load | evolution |
| `snake/viewer.py` | play one game for one browser | trainer's champions |
| `snake/server.py` | HTTP and WebSocket | trainer, viewer |

## Choices worth knowing

- **One code path.** Training and the live view call the same functions. Only the array library
  and the batch size differ, so the live view cannot drift away from what was trained.
- **The browser has no game logic.** It draws what it is sent.
- **Viewers are independent.** Each browser has its own game, speed and generation.
- **Polling instead of callbacks.** The server checks the trainer ten times a second, which keeps
  network code out of the training thread.
- **Saving.** A run is written to a temporary file and then renamed, so a crash cannot leave half
  a file. Starting over renames the old run to `runs/run-<date>.npz`.

A saved run holds `champions` (generations x 475), `population` (2,000 x 475, the next generation
to play), `history` and `target`.

## Docker

- Port 8101 on this machine only (`127.0.0.1`). There is no login, so do not expose it.
- The CUDA libraries are copied from the `pytorch/pytorch` image in a first build stage. PyTorch
  itself is not in the final image.
- Compiled GPU kernels are cached in the `kernel-cache` volume.
- `SNAKE_DEVICE=cpu` forces NumPy. Without a usable GPU it falls back to NumPy by itself.
- `GET /health` reports the device, the training status and the number of generations.
