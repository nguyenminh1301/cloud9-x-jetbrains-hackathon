# Fearless logo and usage guide

The logo of the Fearless Series Planner, with the files to use and the rules that keep it legible.
Open [presentation.html](presentation.html) in a browser to see the logo in mockups (README, app icon, website, terminal, sticker, social profile).

![Fearless horizontal logo on a dark background](png/fearless-horizontal-dark.png)

## The idea

**Face-off.** Two corner chevrons square up across one diagonal cut: ours in blue, theirs in orange, the same colours the app uses for the two teams.
A Fearless Draft series is planned by setting both teams' champion pools against each other, and the mark shows that comparison in two shapes and two colours.
The two halves are identical and turned 180 degrees, so the mark is balanced without being static.

The name is set in squared heavy capitals slanted 12 degrees, with a 45-degree cut on the top-left corner of each letter that echoes the cut in the symbol.
The letters are drawn as geometry in [scripts/build_logo.py](../../scripts/build_logo.py), so no font licence is involved.

## Files

| Folder | Contents | Use it for |
|---|---|---|
| [logo/](logo/) | SVG masters: symbol, small-size symbol, horizontal and stacked lockups, wordmark; each in a `-dark` (for dark backgrounds) and a `-light` (for light backgrounds) version | Everything; scale freely |
| [png/](png/) | Transparent PNG renders of the colour masters | Slides, video, places that cannot take SVG |
| [variants/](variants/) | One-colour black and white symbol and horizontal lockup, SVG and 1200 px PNG | Print in one colour, overlays on photos or video |
| [web-icons/](web-icons/) | `favicon.ico`, `favicon.svg`, PNG icons from 16 to 512 px, a maskable icon, `site.webmanifest` and the `<head>` snippet | The web app's tab icon and installed-app icon |

Rebuild the SVG masters with `python scripts/build_logo.py`; the PNG, ICO and one-colour files were exported from those masters with an SVG renderer (cairosvg).

## Colours

| Role | Dark backgrounds | Light backgrounds |
|---|---|---|
| Ours (top-left chevron) | Blue `#4493f8` (RGB 68 147 248) | Deep blue `#1f6fd6` (RGB 31 111 214) |
| Theirs (bottom-right chevron) | Orange `#f0883e` (RGB 240 136 62) | Deep orange `#c4561a` (RGB 196 86 26) |
| Name | Paper `#f2f2f3` | Ink `#0a0a0a` |
| Background | Canvas `#0a0a0a` | White `#ffffff` |

The dark-background colours are the app's own team colours (`frontend/src/theme.ts`).
On white the app's blue and orange measure 3.1:1 and 2.5:1, so the light versions use deeper shades: 4.9:1 and 4.5:1.
On the `#0a0a0a` canvas the bright colours measure 6.4:1 and 7.8:1.

## Clear space and minimum size

- **Clear space:** keep free space around the logo at least as wide as one arm of a chevron (about a quarter of the symbol's height) on every side.
- **Symbol:** use `fearless-symbol-small-*` at 32 px and below; its heavier arms keep the cut and the centre hole open down to 16 px.
- **Horizontal lockup:** at least 40 px high on screen (15 mm in print); below that "SERIES PLANNER" becomes unreadable, so use the symbol alone.
- **Stacked lockup:** at least 64 px wide.

## Backgrounds

- The home of the logo is the dark canvas `#0a0a0a`, as in the app: use the `-dark` files.
- On white or light grey, use the `-light` files.
- On photos, video or mid-tone colours, use the one-colour white or black version from `variants/`.
- In one colour the two halves look the same; the cut between them must stay visible, so never fill the gap.

## Do not

- Recolour one half, swap the blue and orange, or add a third colour.
- Rotate, mirror, skew or stretch the symbol or the name.
- Add shadows, glows, gradients or outlines.
- Close or narrow the diagonal cut or the centre hole.
- Set the name in another typeface or retype it as live text.
- Place the colour logo on a busy photo or on the team colours themselves.

## Status

- A trademark search has not been made; check before using the logo outside the hackathon.
- The web app uses these files from `frontend/public/` (favicon, web icons, manifest and the horizontal dark lockup in the sidebar); copy them there again after changing the masters.
