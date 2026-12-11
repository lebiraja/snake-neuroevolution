# WebSocket protocol (`/ws`)

JSON messages. The server owns all logic; the browser only draws. Coordinates are cells,
`x` right and `y` down, 0..13 inside the wall. `-1` and `14` are wall cells.

## Server to browser

| type | fields |
|---|---|
| `hello` | `device` (string), `grid` (14), `layers` ([16,16,10,3]), `inputs` (16 labels), `outputs` (3 labels), `population`, `games` (per brain) |
| `run` | full training state, sent on connect and on every status change: `status` (`training` / `stopping` / `stopped` / `done`), `target` (generations), `history` (list of entries) |
| `gen` | `entry`: one finished generation |
| `game` | a new viewer game starts: `gen`, `best` (best single game up to that generation), `weights` (3 matrices, `[from][to]`), `view` (below) |
| `step` | one move, see below |
| `over` | `cause` (`wall` / `tail` / `starved` / `won`), `apples`, `gen` |
| `view` | viewer state after any change: `mode` (`story` / `latest` / `pin`), `gen`, `speed` (1, 2, 5, 10), `paused` |

History entry: `gen`, `best` (best single game up to now), `gen_best` (best single game this
generation), `mean` (population mean apples), `champion` (the champion's mean apples on fresh
test games), `seconds`.

Step: `t`, `ms` (time until the next step), `body` (`[[x,y],...]`, head first), `apple` (`[x,y]`
or null), `heading` (`[dx,dy]`), `apples`, `energy` (0..1), `ate` (bool), `action` (0 left,
1 straight, 2 right: the move that produced this state, null at t=0), `activations` (4 lists,
one per layer: the thinking for the state shown), `rays` (7 of `{"to":[x,y],"hit":"wall"|"body"}`,
`to` is the cell hit).

## Browser to server

| cmd | fields |
|---|---|
| `speed` | `value` 1, 2, 5, 10 (leaves story pacing: stays fixed until `mode` is sent) |
| `mode` | `value` `story` / `latest` / `pin`, with `gen` for `pin` |
| `pause`, `resume` | viewer only, training continues |
| `train` | `action` `restart` / `more` (30 more generations) / `stop` |
