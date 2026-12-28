# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Vector Mifos logo (traced from the supplied artwork) drawn with cairo."""
import json, math
from pathlib import Path
import cairocffi as cairo
from PIL import Image

P = json.load(open(Path(__file__).with_name('mifos-paths.json')))
BLUE = (0x11, 0x72, 0xBA)
GREY = (0x68, 0x6A, 0x6C)

def bbox(curves):
    xs, ys = [], []
    for c in curves:
        for seg in c:
            for pt in seg[1:]:
                xs.append(pt[0]); ys.append(pt[1])
    return min(xs), min(ys), max(xs), max(ys)

MARK_BOX = bbox(P['mark'])
TEXT_BOX = bbox(P['text'])
ALL_BOX = (min(MARK_BOX[0], TEXT_BOX[0]), min(MARK_BOX[1], TEXT_BOX[1]),
           max(MARK_BOX[2], TEXT_BOX[2]), max(MARK_BOX[3], TEXT_BOX[3]))

def path(ctx, curves):
    for c in curves:
        for seg in c:
            if seg[0] == 'M':
                ctx.move_to(*seg[1])
            elif seg[0] == 'L':
                ctx.line_to(*seg[1])
            else:
                ctx.curve_to(*seg[1], *seg[2], *seg[3])
        ctx.close_path()

def rgba(c, a=1.0):
    return (c[0] / 255, c[1] / 255, c[2] / 255, a)

def to_image(surf):
    return Image.frombuffer('RGBA', (surf.get_width(), surf.get_height()), bytes(surf.get_data()), 'raw', 'BGRa',
                            surf.get_stride(), 1).copy()

def render(height, parts=('mark', 'text'), mark=BLUE, text=GREY, mark_x=None, pad=2):
    """Logo `height` px tall (tight box of the chosen parts). mark_x: colour of the X (None = transparent)."""
    boxes = [MARK_BOX if p == 'mark' else TEXT_BOX for p in parts]
    x0 = min(b[0] for b in boxes); y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes); y1 = max(b[3] for b in boxes)
    s = height / (y1 - y0)
    w, h = math.ceil((x1 - x0) * s) + 2 * pad, math.ceil(height) + 2 * pad
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, w, h)
    ctx = cairo.Context(surf)
    ctx.translate(pad - x0 * s, pad - y0 * s)
    ctx.scale(s, s)
    ctx.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
    if 'mark' in parts:
        if mark_x is not None:
            # full disc in the X colour first, then the traced disc (with the X cut out) on top
            cx, cy = (MARK_BOX[0] + MARK_BOX[2]) / 2, (MARK_BOX[1] + MARK_BOX[3]) / 2
            ctx.arc(cx, cy, min(MARK_BOX[2] - MARK_BOX[0], MARK_BOX[3] - MARK_BOX[1]) / 2 - 1.2, 0, 2 * math.pi)
            ctx.set_source_rgba(*rgba(mark_x)); ctx.fill()
        path(ctx, P['mark']); ctx.set_source_rgba(*rgba(mark)); ctx.fill()
    if 'text' in parts:
        ctx.new_path(); path(ctx, P['text']); ctx.set_source_rgba(*rgba(text)); ctx.fill()
    return to_image(surf)

if __name__ == '__main__':
    im = render(600)
    bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im); bg.save('/tmp/mifos-vec.png')
    print(im.size, MARK_BOX, TEXT_BOX)
