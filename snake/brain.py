"""The neural network: 16 inputs -> 16 -> 10 -> 3 outputs.

A brain is a flat row of 475 numbers, its genome. Evolution only ever sees that row.
The network sees it cut into matrices:

    layer 1   16 x 16 weights + 16 biases = 272
    layer 2   16 x 10 weights + 10 biases = 170
    layer 3   10 x  3 weights +  3 biases =  33

Each neuron does: add up (input x weight), add a bias, squash with tanh into -1..1.
"""
LAYERS = [16, 16, 10, 3]
OUTPUT_LABELS = ["turn left", "straight", "turn right"]
GENES = sum(a * b + b for a, b in zip(LAYERS, LAYERS[1:]))


def unpack(genomes):
    """Cut genomes (brains, 475) into [(weights (brains, in, out), bias (brains, 1, out))]."""
    parts, at = [], 0
    for a, b in zip(LAYERS, LAYERS[1:]):
        weights = genomes[:, at:at + a * b].reshape(-1, a, b)
        at += a * b
        bias = genomes[:, None, at:at + b]
        at += b
        parts.append((weights, bias))
    return parts


def think(xp, layers, inputs):
    """Run every brain on its own games. inputs: (brains, games, 16).

    Returns the neuron values of all four layers. `@` is matrix multiplication, and the
    leading `brains` axis makes it thousands of separate multiplications in one call.
    """
    values = [inputs]
    for weights, bias in layers:
        values.append(xp.tanh(values[-1] @ weights + bias))
    return values


def decide(values):
    """The strongest output wins: 0 left, 1 straight, 2 right."""
    return values[-1].argmax(axis=-1)
