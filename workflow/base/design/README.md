# Design flow

How a product's interface goes from evidence and references to accepted
designs, then into stories and code. The flow is general; the product's brand,
pages, references and decisions live in its own design folder
([layout](layout.md)), started from
[`custom-template/design/`](../custom-template/design/README.md).

The design owns **structure and look**; existing code supplies **parts**; the
story is where the two meet ([Storybook first](../storybook-first.md)).

## Stages

Each stage ends with its gate. A later discovery sends work back to the stage
that owns the problem; do not regenerate what it did not touch.

| # | Stage | What it produces | Gate |
|---|---|---|---|
| 1 | **Discover** | Greenfield: audience, goals, journeys, page families. Brownfield: rendered screens of the running product (desktop and phone), routes, components, data contracts; AS-IS strengths and friction; a retain / improve / merge / remove / add matrix; a TO-BE with rationale | Representative screens and constraints understood (about 20% discovery, 80% forward design); observed defects kept apart from hypotheses |
| 2 | **Explore** | A few materially different visual directions from the references | Rendered images compared on hierarchy, type, colour, density, navigation, product fit; no tokens locked yet |
| 3 | **Distill** | The design guide: identity, tokens, type, spacing, layout, navigation, components, imagery, responsive rules, page families | One guide, no contradictions; proposed and approved decisions marked |
| 4 | **Structure** | Wireframes in levels: L1 global shell, L2 contextual shells and page frames, L3 every distinct page family (2–3 alternatives where it is hard), L4 the atlas assembled from the saved L3 sources | Shell and information architecture accepted before detailed pages; every journey covered without competing controls |
| 5 | **Page sequence** | High-fidelity references, one page at a time in dependency order: shell and entry, core flows, details, account and secondary, responsive and exceptional states; each rendered from its accepted wireframe as the reference image ([wireframe to render](wireframe-to-render.md)) | Each candidate passes the review score ([reviews](reviews.md)) |
| 6 | **Accept** | The acceptance record per candidate, the page spec updated, the asset register entry | Recorded in the same cycle, before the next candidate ([reviews](reviews.md#acceptance-record)) |
| 7 | **Cross-page review** | Accepted screens side by side; end-to-end journeys walked | Shell, navigation, repeated actions and return paths consistent |
| 8 | **Hand off** | Stories built to the references ([to Storybook](to-storybook.md)) | The done gate: side-by-side reviewed, every departure fixed or recorded |
| 9 | **Learn** | Guide and process updated; a checkpoint when the process changed | Lessons in the page that owns them; superseded guidance archived |

## Rules that hold at every stage

- **Evidence before opinion.** Inspect the rendered thing (a screen, a
  generated image, a story) before judging it; a tool's success is not a look.
- **Deterministic structure.** Wireframes and atlases are editable sources
  (SVG or a generator), validated and rendered, not prose or chat sketches. A
  generated picture never establishes routes, permissions or capabilities.
- **Shell types.** Pick the shell the product needs: an application shell (a
  rail or sidebar, workspaces) or a site shell (header, full-width bands, a
  closing band, no rail). Wireframe frames follow the chosen shell at the
  product's real widths (1440 and 390), taken from its CSS.
  A site shell can start from `design/wireframes/frames.mjs`: L2 page frames
  and a component sheet generated from a JSON file of the product's brand,
  nav, sizes and pages as lists of bands (`frames.example.json`);
  `render.mjs` renders them to PNG and fails on an SVG that does not parse.
- **Composites prove nothing.** A board or collage summarises individually
  reviewed states; it cannot pass a state that failed alone.
- **Never invent.** Sample values in a reference are not data; a capability
  the product does not have is marked as proposed.
- **One owner per rule.** A decision lands in the guide or spec that owns it,
  quoted and dated ([design guides](../design-guides.md)); not in a chat, not
  twice.
- **Checkpoint at turns.** A finished phase, a reversed architecture, a failed
  hypothesis or an owner decision that changes the process gets a checkpoint
  ([reviews](reviews.md#checkpoints)).

## Pages

| Page | What |
|---|---|
| [layout.md](layout.md) | The design folder, visual intake, naming, the asset register, implementation decisions |
| [wireframe-to-render.md](wireframe-to-render.md) | An accepted wireframe as the reference image of its render: block labels, PNG export, annotated prompt, provenance |
| [reviews.md](reviews.md) | The review score, the acceptance record, checkpoints, the process review |
| [to-storybook.md](to-storybook.md) | From an accepted reference to a story and code: precedence, typed mocks, the done gate |
