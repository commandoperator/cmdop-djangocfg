# From wireframe to render

An accepted wireframe is the layout input of its high-fidelity reference
(stage 5), not a dead end. The image model gets the wireframe as a **reference
image** and a prompt that annotates it block by block. The render keeps the
wireframe's composition and adds the look from the design guide. Without the
wireframe, a text-only prompt lets the layout drift on every attempt: a hero
loses its role, a table moves, a band disappears.

## Steps

1. **Label the blocks in the wireframe.** Each block that the render must keep
   carries a short id chip in the SVG: `B1 hero`, `B2 quote table`, `B3 proof
   band`. In `frames.mjs` a band's `label` is its chip, so start each label
   with the id. Hand-drawn SVGs use the same chip. The labels live in the wireframe, so every render of that
   page uses the same names.
2. **Export a PNG** at the frame's real width (1440 or 390) on the build host,
   in the dev image: `node design/wireframes/render.mjs <svg dir> <png dir>`,
   run from the Storybook app. Image models take raster files, not SVG. Keep
   the PNG out of Git; it is regenerated from the SVG.
3. **Write the prompt against the labels.** Start from the design guide's
   imagery and colour lines, then one line per block id: what it is, what it
   must show, its light or emphasis ("B1 hero: the repository field is the
   only focus, warm side light"; "B2: a real quote table, five rows, numbers
   right-aligned"). End with the constraints: keep every block's position and
   proportion, no text other than the copy named, no logos. The chips
   themselves must not appear in the render.
4. **Generate with the wireframe attached** as the reference image, in the
   project's image tool (named in the project's custom layer). Use the
   product's image series, so the style carries across pages.
5. **Review as any candidate** ([reviews](reviews.md)). First check that the
   layout matches the wireframe block for block, then score the look. A render
   that moved a block is fixed by a sharper line for that block, not by a new
   composition.

## Pacing and provenance

- At most two attempts per picture, then report what is still wrong. No
  variant loops "to compare".
- Next to each render, in its acceptance record or asset register entry
  ([layout](layout.md)), record:
  - the wireframe source path and its revision;
  - the exported PNG's size;
  - the full prompt;
  - the image tool and series;
  - the attempt number.

  The record makes a render reproducible after the wireframe changes.
- A wireframe change after acceptance sends the page back through these steps
  for the changed blocks only.
