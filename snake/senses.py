"""What a snake can sense: 16 numbers, all relative to the way its head points.

    0..6    closeness of the wall along 7 rays     1 / distance
    7..13   closeness of its own body, same rays   1 / distance, 0 if none in sight
    14      apple ahead (+) or behind (-)
    15      apple to the right (+) or left (-)

"Relative" matters. Turning the whole world by 90 degrees does not change the inputs, so a
lesson learned while going up also works while going left.
"""
import numpy as np

from .world import CELLS, DX, DY, SIZE

# The 8 compass directions, clockwise from up. Even numbers match the 4 headings.
RAY_DX = np.array([0, 1, 1, 1, 0, -1, -1, -1])
RAY_DY = np.array([-1, -1, 0, 1, 1, 1, 0, -1])
# Seven rays, from back-left round to back-right. The eighth, straight back, is the neck.
RAYS = np.array([-3, -2, -1, 0, 1, 2, 3])

RAY_NAMES = ["back-left", "left", "front-left", "front", "front-right", "right", "back-right"]
INPUT_LABELS = ([f"wall {n}" for n in RAY_NAMES] + [f"body {n}" for n in RAY_NAMES]
                + ["apple ahead", "apple right"])


def _tables():
    """Work out every ray from every cell once, so sensing is a lookup and not a walk."""
    path = np.full((CELLS, 8, SIZE), CELLS)      # cells along the ray, CELLS = outside
    wall = np.zeros((CELLS, 8), dtype=np.int64)  # steps until the wall is hit
    for cell in range(CELLS):
        for d in range(8):
            x, y = cell % SIZE + RAY_DX[d], cell // SIZE + RAY_DY[d]
            k = 0
            while 0 <= x < SIZE and 0 <= y < SIZE:
                path[cell, d, k] = y * SIZE + x
                x, y, k = x + RAY_DX[d], y + RAY_DY[d], k + 1
            wall[cell, d] = k + 1
    return path, wall


PATH, WALL_DISTANCE = _tables()


class Senses:
    def __init__(self, xp):
        self.xp = xp
        self.path, self.wall = xp.asarray(PATH), xp.asarray(WALL_DISTANCE)
        self.rays = xp.asarray(RAYS)
        self.dx, self.dy = xp.asarray(DX), xp.asarray(DY)

    def distances(self, world):
        """Steps to the wall and to the body (0 = none) along the 7 rays. Both (n, 7)."""
        xp = self.xp
        head = world.y * SIZE + world.x
        directions = (world.heading[:, None] * 2 + self.rays) % 8
        wall = self.wall[head[:, None], directions]
        path = self.path[head[:, None], directions]                    # (n, 7, 14)
        blocked = world.board[world.row[:, None, None], path] > 0
        body = xp.where(blocked.any(axis=2), blocked.argmax(axis=2) + 1, 0)
        return wall, body

    def look(self, world):
        xp = self.xp
        wall, body = self.distances(world)
        ax = world.apple % SIZE - world.x
        ay = world.apple // SIZE - world.y
        fx, fy = self.dx[world.heading], self.dy[world.heading]
        ahead = ax * fx + ay * fy                 # dot product with the forward direction
        right = -ax * fy + ay * fx                # dot product with the right-hand direction
        far = xp.maximum(xp.sqrt(ax * ax + ay * ay), 1)
        return xp.concatenate([
            1 / wall,
            xp.where(body > 0, 1 / xp.maximum(body, 1), 0),
            (ahead / far)[:, None],
            (right / far)[:, None],
        ], axis=1).astype(xp.float32)
