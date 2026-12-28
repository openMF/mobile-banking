# Copyright since 2026 Mifos Initiative
#
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Traces the Mifos logo (supplied raster) into vector paths: mark (blue disc with the white X) and wordmark (grey).
import json, sys, time
import numpy as np
from PIL import Image, ImageFilter
import potrace

src = Image.open('logo.png').convert('RGB')
a = np.asarray(src).astype(np.float32)
r = a[..., 0]
S = 6  # upscale before thresholding, for smooth curves

def coverage(region, ink_r, exclude=None):
    x0, y0, x1, y1 = region
    sub = r[y0:y1, x0:x1].copy()
    if exclude:
        ex0, ey0, ex1, ey1 = exclude
        sub[ey0 - y0:ey1 - y0, ex0 - x0:ex1 - x0] = 255
    cov = np.clip((255 - sub) / (255 - ink_r), 0, 1)
    im = Image.fromarray((cov * 255).astype(np.uint8)).resize(((x1 - x0) * S, (y1 - y0) * S), Image.LANCZOS)
    im = im.filter(ImageFilter.GaussianBlur(S * 0.45))
    return np.asarray(im) > 127

def trace(mask, offset):
    bm = potrace.Bitmap(~mask)
    plist = bm.trace(turdsize=4, alphamax=1.15, opticurve=True, opttolerance=0.35)
    out = []
    ox, oy = offset
    for curve in plist:
        segs = []
        sp = curve.start_point
        segs.append(['M', (sp.x / S + ox, sp.y / S + oy)])
        for s in curve.segments:
            if s.is_corner:
                segs.append(['L', (s.c.x / S + ox, s.c.y / S + oy)])
                segs.append(['L', (s.end_point.x / S + ox, s.end_point.y / S + oy)])
            else:
                segs.append(['C', (s.c1.x / S + ox, s.c1.y / S + oy), (s.c2.x / S + ox, s.c2.y / S + oy),
                             (s.end_point.x / S + ox, s.end_point.y / S + oy)])
        out.append(segs)
    return out

t = time.time()
# mark: blue disc; the X is the white (unpainted) part inside it
mark = trace(coverage((520, 10, 716, 192), 17), (520, 10))
print('mark curves', len(mark), round(time.time() - t, 1)); t = time.time()
text = trace(coverage((90, 80, 552, 258), 104, exclude=(528, 80, 552, 200)), (90, 80))
print('text curves', len(text), round(time.time() - t, 1))
json.dump({'mark': mark, 'text': text}, open('mifos-paths.json', 'w'))
