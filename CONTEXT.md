# HRMS UI — domain glossary

The presentation language of the HRMS frontend. The single domain glossary lives in
the backend repo's `CONTEXT.md`; it is canonical for every domain term, and this
file never redefines one. The backend's `docs/domain-map.md` maps each domain
section to its UI slices. Terms here are implementation-free; when code and this
file disagree, one of them is wrong — fix it in the same change.

## Notification center

**Unread filter** — shows all notifications that have not been read, including unseen ones. A seen notification remains in this filter until it is read.

**Badge count** — the number on the bell: exactly the unseen total from the
unread-count endpoint. Never derived from the feed cache.

**List style** — the user's chosen presentation shape of the notification list:
`panel` (anchored dropdown), `sheet` (end-side sheet over a scrim), or `flat`
(compact dropdown, no recency grouping, All/Unread chips). A presentation
preference; it changes how the list renders, never what it contains.

**Shape** — one of the three renderings of the notification list the **list
style** selects: `panel`, `sheet`, `flat`. Shapes differ only in chrome and
grouping; the feed, the lifecycle writes, and what a row means are the same in
all three.

**Center view** — what the open shape is currently showing: the `feed`, or the
`settings` style picker swapped in over it. The view outlives a shape change,
so picking a style leaves the picker open inside the new shape.

**Recency bucket** — the Today / Yesterday / Earlier grouping used by the panel
and sheet shapes. The flat shape deliberately has none.
