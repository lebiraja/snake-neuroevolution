"""The snake game, played by thousands of snakes at once.

There is no loop over snakes. Every variable is an array with one slot per game, and one
call to `step` moves all of them.

The body is stored as a countdown. Each board cell holds how many moves are left until the
snake leaves it: the head cell holds `length`, the tail holds 1, empty cells hold 0.

    moving:   subtract 1 everywhere, then write `length` at the new head
    eating:   skip the subtraction, so the tail stays and the snake is one longer
    hitting yourself:   the new head cell is not 0
"""
import numpy as np

SIZE = 14
CELLS = SIZE * SIZE
START_LENGTH = 3
MAX_ENERGY = 100          # moves a snake can make without eating

# Headings, clockwise: up, right, down, left. Turning right is +1, turning left is -1.
DX = np.array([0, 1, 0, -1])
DY = np.array([-1, 0, 1, 0])

ALIVE, WALL, TAIL, STARVED, WON = range(5)
CAUSES = {WALL: "wall", TAIL: "tail", STARVED: "starved", WON: "won"}


def make_games(count, rng):
    """Draw the luck for `count` games: where the snake starts and where apples appear.

    `priority[game, n]` ranks all cells for that game's n-th apple. The apple goes on the
    highest-ranked free cell. Fixing the luck in advance lets every brain play the *same*
    games, so a brain cannot win just by getting easier apples.
    """
    return {
        "x": rng.integers(3, SIZE - 3, count),
        "y": rng.integers(3, SIZE - 3, count),
        "heading": rng.integers(0, 4, count),
        "priority": rng.random((count, CELLS, CELLS), dtype=np.float32),
    }


class World:
    def __init__(self, xp, games, brains=1):
        """Set up brains x games boards. Board number = brain * len(games) + game."""
        self.xp = xp
        count = len(games["x"])
        self.n = brains * count
        self.row = xp.arange(self.n)
        self.game = xp.tile(xp.arange(count), brains)
        self.priority = xp.asarray(games["priority"])
        self.x = xp.tile(xp.asarray(games["x"]), brains)
        self.y = xp.tile(xp.asarray(games["y"]), brains)
        self.heading = xp.tile(xp.asarray(games["heading"]), brains)
        self.dx, self.dy = xp.asarray(DX), xp.asarray(DY)

        self.length = xp.full(self.n, START_LENGTH)
        self.apples = xp.zeros(self.n, dtype=int)
        self.energy = xp.full(self.n, MAX_ENERGY)
        self.status = xp.full(self.n, ALIVE)
        self.ate = xp.zeros(self.n, dtype=bool)

        # One extra cell at index CELLS stands for "outside the board". It stays 0.
        self.board = xp.zeros((self.n, CELLS + 1), dtype=xp.int16)
        for back in range(START_LENGTH):
            x = self.x - back * self.dx[self.heading]
            y = self.y - back * self.dy[self.heading]
            self.board[self.row, y * SIZE + x] = START_LENGTH - back
        self.apple = self._next_apple()

    def _next_apple(self):
        xp = self.xp
        turn = xp.minimum(self.apples, CELLS - 1)
        rank = self.priority[self.game, turn]
        return xp.where(self.board[:, :CELLS] == 0, rank, -1).argmax(axis=1)

    def step(self, action):
        """Move every living snake. action: 0 turn left, 1 go straight, 2 turn right."""
        xp = self.xp
        alive = self.status == ALIVE

        heading = (self.heading + action - 1) % 4
        x = self.x + self.dx[heading]
        y = self.y + self.dy[heading]
        in_wall = (x < 0) | (x >= SIZE) | (y < 0) | (y >= SIZE)
        cell = xp.where(in_wall, CELLS, y * SIZE + x)

        ate = alive & (cell == self.apple)
        # The body moves up before the head lands, so following your own tail is legal.
        shrink = alive & ~ate & ~in_wall
        board = self.board - (shrink[:, None] & (self.board > 0))
        bit = board[self.row, cell] > 0
        moved = alive & ~in_wall & ~bit

        # A snake that crashes keeps its last legal position.
        self.board = xp.where(moved[:, None], board, self.board)
        self.length = self.length + ate
        self.apples = self.apples + ate
        self.heading = xp.where(alive, heading, self.heading)
        self.x = xp.where(moved, x, self.x)
        self.y = xp.where(moved, y, self.y)
        here = self.y * SIZE + self.x
        self.board[self.row, here] = xp.where(moved, self.length, self.board[self.row, here])
        self.energy = xp.where(ate, MAX_ENERGY, self.energy - moved)
        self.ate = ate

        status = self.status
        status = xp.where(alive & in_wall, WALL, status)
        status = xp.where(alive & ~in_wall & bit, TAIL, status)
        status = xp.where(moved & (self.energy <= 0), STARVED, status)
        status = xp.where(moved & (self.length >= CELLS), WON, status)
        self.status = status
        self.apple = xp.where(ate, self._next_apple(), self.apple)
