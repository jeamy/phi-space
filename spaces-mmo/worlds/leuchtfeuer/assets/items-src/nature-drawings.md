# Drawings of the nature book: how they are made
One SVG per page of the nature book: `assets/nature/<page key>.svg` (client/book/pages.ts drawingOf; tests/nature-book.test.ts). Look at the
others first: `tulpe.svg` (a plant) and `huhn.svg` (an animal) were the examples. A page without a drawing shows its thing's 32-pixel icon.
- `viewBox="0 0 256 256"`, transparent background, the subject fills about 210 of 256 units and is centred; nothing is cut off at the edge (keep 8 units free).
- The look of a plate in an old natural history book: soft gradients with light from the upper left, thin outlines in a darker tone of the
  SAME hue (1 to 1.4 wide, never thick black), fine inner lines (veins, feathers, fur, scales; 0.7 to 1.1 wide, opacity about .5), one or two soft highlights.
- TRUE TO LIFE: what tells the species from its relatives must be right (number and shape of petals, leaf shape and how leaves stand, markings and
  colours of a bird or butterfly, number of legs, antennae). Animals whole, from the side, in a natural stance, not cute and not a cartoon. Plants with leaf, and
  with flower, fruit or root where that is what one knows them by. Trees: the whole tree with its typical shape and, beside or below it, a large leaf with fruit.
- A soft ground shadow (ellipse, #5b4a30, opacity .18) under standing animals only.
- Only path, circle, ellipse, rect, line, polygon, g, defs, linearGradient, radialGradient, clipPath, use (local #id). No text, script, style, filter,
  image, mask, foreignObject, no external reference. 2 to 9 KB a file, coordinates with at most one decimal.
- Render what you drew (`rsvg-convert -w 320 <key>.svg -o a.png`, and `-w 48`) on #fbf6e8 and LOOK at it after its last change: limbs that do not
  join, gaps, wrong proportions, something one would not recognise. It must also be recognisable at 48 pixels.
