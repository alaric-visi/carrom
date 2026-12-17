# Art direction

The look is **stylised realism**: a real carrom board on a table, lit by a lamp. It should read as
wood, lacquer, resin and brass, but stay clean enough that the markings and pieces are clear on a
phone at arm's length. When realism and readability pull apart, readability wins.

## The scene

| Part | What it is | Where it lives |
| --- | --- | --- |
| Playing surface | Pale birch with fine grain under a clear lacquer, darker near the cushions and pockets | `src/render/board/Surface.tsx` |
| Frame | Mitred rails with grain running along them, bevelled edges, brass caps on the corners and a brass inlay on two rails | `src/render/board/Frame.tsx`, `shapes.ts` |
| Pockets | Real holes cut in the surface, a brass rim, and a leather pouch under each that sags when a piece lands | `Pockets.tsx`, `Pouches.tsx` |
| Markings | Painted ink, drawn as geometry rather than a texture so they stay sharp at any size | `src/render/board/*Markings.tsx` |
| Coins | Turned resin discs with grooves. White coins have **rings**; black coins have a **dot**, so they differ by shape as well as colour | `src/render/Pieces.tsx`, `pieceGeometry.ts` |
| Queen | Glossy red with a gold ring and dot. It glows gently while it waits to be covered | `Pieces.tsx` |
| Striker | Larger, with engraved brass rings and a centre boss, so it never looks like a coin | `src/render/Striker.tsx` |
| Table and room | A wooden table fading into a warm room gradient behind the canvas | `src/render/Table.tsx`, `.room` in `src/index.css` |

## Light

- **Evening (dark UI):** one warm key light from above, like a lamp over the table, with a cool fill
  from the other side and a dim room. Brass and lacquer pick up highlights from a small home-made
  "lamp room" used as the reflection environment.
- **Daylight (light UI):** the same set-up, brighter and less orange, with a paler table.
- **Tone mapping:** ACES Filmic, with exposure set per mode. AgX was tried and looked flat and grey
  on the pale wood.
- **Grounding:** a soft contact shadow under every piece on every tier, plus the key light's shadow
  map where the tier allows it.

## Motion

- A piece that drops into a pocket shrinks and sinks over 0.45 s, and its pouch sags.
- Hard hits kick up a small puff of board powder; a fast striker leaves a faint trail in it.
- Very hard hits give the camera a short shake across the view, never towards it.
- When the player's device asks for reduced motion, none of this happens: pieces vanish into
  pockets, nothing shakes, the queen doesn't pulse.

## Themes

Themes are **material presets** (`src/render/themes.ts`): woods for the surface, rails and table
(base colour, grain colour, how strong the figure is), a metal, ink colours and the pieces.
Unit tests hold every theme to these rules:

- Markings contrast with the surface by more than 4.5 : 1.
- White and black coins differ in brightness, and each piece's mark contrasts with its body.
- Every piece stands out from the surface.

To add a theme, add an entry to `boardThemes` and its name to `THEME_ORDER`; the tests check it.

## Quality tiers

| | High | Medium | Low |
| --- | --- | --- | --- |
| Resolution | up to 2× | up to 1.5× | 1× |
| Shadow map | 2048² | 1024² | none (contact shadows only) |
| Lamp-room reflections | yes | yes | no |
| Clear lacquer | yes | yes | no (a slightly shinier plain finish) |
| Wood texture | 512² | 512² | 256² |
| Powder puffs and trail | yes | yes | no |

The tier starts from the device's core count and drops if frames run slow. Add `?quality=low`,
`medium` or `high` to the address to fix it, for testing.

**Budgets** (checked by tests): under 40 draw calls on high and medium, under 25 on low; image
textures within 3 MB on high and 1 MB on low. The shadow map and the reflection cube are GPU render
targets on top of that: about 16 MB and 4 MB on high, 4 MB and 4 MB on medium, nothing on low.

## Deliberately left out

- **Bloom and depth of field.** Each needs extra full-screen passes, which would break the draw-call
  budget on phones. They also blur the board, and readability comes first. Highlights are kept
  crisp, and the room gradient and table fade do the framing.
- **Downloaded assets** (HDRI photos, sampled sounds, music). Everything is made in code, so there
  is nothing extra to host, cache or license. Sampled sounds and ambient music could still be added
  later as files in `public/`.
- **A slow-motion orbit on the winning pot.** Deferred: it needs the replay system to drive the
  camera, which belongs with the Phase 6 UX work.
