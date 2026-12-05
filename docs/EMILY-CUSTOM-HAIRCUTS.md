# Emily Studio: custom haircuts

The booking studio has two distinct types of custom styles:

- **Salon presets.** A salon administrator creates a display name and a short hairstyle description, then orders the public list. The first styles that fit the chosen grid are selected by default. In a 4×5 grid, the original uses one tile and up to 19 positions are available for haircuts. Removing a style from the catalog does not change an already generated image.
- **Visitor ideas.** A visitor can replace a selected style with a short description of their own. Its preview uses an obvious question-mark placeholder, not a photograph claiming to show that cut. The description is only for that visitor's generation and is not published to the catalog or included in a booking URL.

The same model request contains the uploaded photo, a geometry guide and the requested looks laid out in reading order. An optional hair colour is shared across the requested styles. Opening a tile, saving it, and changing the draft style selection do not themselves call the image provider. Generating submits a single request; there is no model retry or new provider dispatch on bad raster output. Provider retention still follows the policy shown during consent.

Example preset text:

- Buzz cut: “Give this person an even, very short buzz cut with a visible natural hairline.”
- Shag: “Give this person a tousled shag with choppy layers and a feathery fringe.”
- Braided bun: “Give this person a braided low bun, with visible braids and soft face-framing strands.”

Release checks: verify authenticated salon-admin edits; verify ordinary staff cannot edit catalog settings; confirm the public picker follows the latest admin ordering; add, edit and remove a private style; confirm duplicate, stale and invalid styles do not consume an attempt; inspect the original-first result and open or download the custom tile without dispatching a second request.

## Short descriptions and colour suggestions

“buzz cut”, “buzz cut with visible natural hairline” and “κοντό καρέ” are complete descriptions. As before, a look already selected cannot be added twice. Salon Info → Haircut catalog can disable visitor-written descriptions; the server checks the current setting before using quota. Named salon presets remain usable.

Suggest for me is selected initially. With one visible face and usable lighting, Emily's bundled local MediaPipe model locates the cheeks. Two small cheek patches, not the shirt or background, feed a local shade-palette rule. This is a styling suggestion, not a measurement of someone’s “correct” colour. No cheek samples, inferred features, or facial landmarks are stored or sent, and no colour analysis API call is made. Severe colour casts, asymmetrical shadows, clipped exposure, no face, multiple faces, and model failures get a labelled neutral suggestion. Globally tinted light can still affect the result. Visitors can override with their own shade or keep the original colour.

Only the chosen shade ID enters the existing single grid image edit. The original tile stays unchanged. After the free grid there are two named unrendered swatches, not another two image edits. A separate generic “Open the studio” link only appears when both NEXT_PUBLIC_HAIR_STUDIO_LINK_VERIFIED=1 and a verified HTTPS home URL NEXT_PUBLIC_HAIR_STUDIO_URL are configured at build time. It carries no image, prompt, identifier or referrer. No live checkout is exposed by this Emily branch.

A future €0.99 checkout button must belong to a same-origin adapter linked to a confirmed merchant and fulfilment service. The visitor must explicitly agree before source images/descriptions are transferred for that purpose. Keep original photo, ordered look IDs/descriptions, both alternative shades, selected grid size, TTL and owner under a protected order ID, not in Stripe metadata or the return URL. Confirm server-side amount 99 EUR minor units, owner, paid status and signed webhook exactly once before creating two distinct render jobs. Never unlock on a success redirect. Surface partial failures, recovery and refund status. Do not silently use the optional salon archive for checkout.

4×5 has one original plus 19 available result slots. Its sample grids are illustrations only: no selection counters or tap-to-toggle. The first 19 catalog styles (or all when fewer exist) are used automatically. Where the salon allows personal styles, visitors use the separate ? editor to replace a default or fill an empty slot; removing a replacement restores that slot’s original preset. Smaller formats keep individual selectable example tiles. Generated results still open on tap for saving or booking.
Tapping a 4×5 sample or its moving thumbnail enlarges just that photo. The viewer can move through all 80 examples by touch, mouse drag, arrow keys or its previous/next buttons. Closing returns to the expanded grid and does not change any selection.
