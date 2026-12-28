# Source of the Mifos pictures

The app does not use this folder. It creates the pictures of `../assets/` and `../resources/` again, in the same style.

| File | What it does |
|---|---|
| `trace.py` | Turns the Mifos® logo into vector paths and writes `mifos-paths.json` |
| `mifos-paths.json` | The paths of the logo, ready to use |
| `mlogo.py` | Draws the logo at any size |
| `make-assets.py` | Creates the logos, icons, cards, headers, sign-in photo and Android pictures |

It needs Python 3 with `cairocffi`, `Pillow`, `imagequant` and `fonttools`, the Figtree fonts (`@fontsource/figtree`) as
`fonts/Figtree-{500,600,700,800}.ttf`, and the original sign-in photo as `cover.webp`. Then run `python3 make-assets.py out`
and copy the result over the two folders. `hero-texture.svg` is not created by the script.

Mifos® is a registered trademark of the Mifos Initiative. Do not change the logo, except to white on dark backgrounds.
