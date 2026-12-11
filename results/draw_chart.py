"""Draw docs/images/progress.svg from results/history.csv. Plain Python, no libraries.

    python3 results/draw_chart.py
"""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
W, H, LEFT, RIGHT, TOP, BOTTOM = 860, 400, 50, 170, 62, 46
TOP_VALUE = 60
SERIES = [("best_ever", "Best single game", "#c98500"),
          ("champion_exam_mean", "Champion, exam average", "#199e70"),
          ("population_mean", "All 2,000, average", "#3987e5")]

rows = list(csv.DictReader(open(ROOT / "results/history.csv")))
last = len(rows)


def x(gen):
    return LEFT + (gen - 1) / (last - 1) * (W - LEFT - RIGHT)


def y(value):
    return H - BOTTOM - value / TOP_VALUE * (H - TOP - BOTTOM)


out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" role="img" '
       f'font-family="system-ui, sans-serif" font-size="13" fill="#b9d8c8">',
       "<title>Apples per game over 60 generations</title>",
       f'<rect width="{W}" height="{H}" rx="12" fill="#14211c"/>',
       '<text x="20" y="30" font-size="16" font-weight="600" fill="#f1f7f3">'
       "Apples per game, by generation</text>"]
for v in range(0, TOP_VALUE + 1, 20):
    out.append(f'<path d="M{LEFT} {y(v):.1f}H{W - RIGHT}" stroke="#2c4238"/>'
               f'<text x="{LEFT - 10}" y="{y(v) + 4:.1f}" text-anchor="end">{v}</text>')
for g in [1, *range(10, last + 1, 10)]:
    out.append(f'<text x="{x(g):.1f}" y="{H - 22}" text-anchor="middle">{g}</text>')
for key, name, colour in SERIES:
    values = [float(r[key]) for r in rows]
    path = "M" + "L".join(f"{x(i + 1):.1f} {y(v):.1f}" for i, v in enumerate(values))
    end = y(values[-1])
    out.append(f'<path d="{path}" fill="none" stroke="{colour}" stroke-width="2" '
               f'stroke-linejoin="round"/><circle cx="{x(last):.1f}" cy="{end:.1f}" r="4" '
               f'fill="{colour}"/><text x="{x(last) + 12:.1f}" y="{end - 1:.1f}" fill="#f1f7f3" '
               f'font-weight="600">{values[-1]:.0f}</text><text x="{x(last) + 12:.1f}" '
               f'y="{end + 14:.1f}" font-size="12">{name}</text>')
out.append("</svg>")
(ROOT / "docs/images/progress.svg").write_text("\n".join(out) + "\n")
