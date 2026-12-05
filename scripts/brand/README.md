# Making Coast & Contour artwork for a new place

Scotland's box logos, insert cards and `public/brand/scotland.json` were made with these scripts (v0.53), from the
owner's pack (`coast-contour-final-all-isles-v3.zip`) and Natural Earth's `ne_10m_admin_0_map_units.geojson`
(github.com/nvkelso/natural-earth-vector, public domain). Paths at the top of each script point at where those were
unpacked; change them to run again.

- Fonts (found by fitting the pack's own letters, to within 0.01 mm): isle names Montserrat Bold (box) / SemiBold
  (cards), the serif name on BX1 Lora Bold, card details Montserrat SemiBold, "Ben Nevis, 1,345 m" Lora Italic.
  Letters are placed with the fitted size and spacing, centred on the old name's middle (by advance, as the pack is).
- `build_boxes.py`: takes Shetland's four SVGs (an 8-letter name, with dashes on BX4), swaps the name (and BX3's
  island) for new letters traced at the pack's 80 px/mm, keeping every other shape byte for byte.
- `scotland.py`: the outline as a line (0.6 mm min line and gap for the Cricut), each land piece smoothed on its own;
  islands too small to keep a gap inside are drawn solid. Shetland is left out so the mainland is big enough.
- `build_cards.py`: swaps the outline, name and details objects on page 2 of Shetland's cards (A6 and A4 4-up).
- `brandjson.py`: BX3's name + the peak card's details and outline -> the brand file (checked: it rebuilds
  shetland.json from Shetland's files to within 0.07 mm).
