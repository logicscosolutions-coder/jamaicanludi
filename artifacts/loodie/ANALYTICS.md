# Game start and result analytics

| Description | Event name |
| --- | --- |
| A new ordinary practice table is saved, or an online lobby commits its start | `ludi_game_started` |
| A player has committed all four pieces to Heaven and earned first place | `ludi_first_place` |
| Play has ended and the final available placings have been recorded | `ludi_game_completed` |

All events send only `player_count` (2–10 for historical compatibility; new starts are 2–4), `mode` (`practice` or `online`),
`has_cpu` (boolean), `outcome` (`normal` or `forfeit`), and `table_type`
(`practice`, `private` or `quick`). Forfeit means a
departed player lacked an earned placing; a placed player leaving is not a
forfeit. A survivor awarded first without finishing four pieces does not
generate a first-place event.

## Ownership and counting

- Online: the one action request committing a new transition under the room
  row lock owns the event. Its response contains temporary receipts, not saved
  in room state. Only that mutation response is reported, including CPU/clock
  tick responses. GETs, polls, renders, reloads, completed historical snapshots,
  no-op ticks, and rematch lobby transitions never report. Rematches can earn
  new results from new committed transitions.
- Practice: a newly created ordinary table (initial entry with no save, reset,
  or confirmed replacement/size change) reports its start after a successful
  save. Later ordinary actions successfully autosaved by the practice page
  report results. Restores/resumes, the restore chooser, guides, effect/ranking
  previews and legal-move simulations never manufacture starts. Unsaved
  temporary games and failed saves do not report starts. An atomic IndexedDB claim
  keyed by the synthetic first player's ID and result kind prevents duplicate
  reports from same-origin tabs or reloads. Reset games have fresh synthetic
  IDs. These keys remain local and are never event properties.
- No game snapshot, name, corner name, room code, invite URL, membership ID,
  cookie or dedup key is sent as an event property.
- Delivery is best-effort, **at most one attempt**, not guaranteed delivery.
  Missing trackers, blockers, unavailable local claim storage, lost responses
  and network failures can undercount. We deliberately do not retry completed
  results from snapshots. Gameplay and saving never wait for analytics.

## Comparing starts with outcomes

Compare `ludi_game_started`, `ludi_first_place` and `ludi_game_completed` by
`mode` and `table_type` (`private` for online comparisons), and optionally by
`player_count` and `has_cpu`, over the same
sufficiently long reporting window. Practice begins at the playable table,
not at the home-page link or a guide. Online starts are lobby-to-playing
commits, not room creation, invitation visits or joins. Rematches count only
when the new lobby actually starts. No invitation instrumentation is included.

For private online rooms and ordinary practice, `starts - first places` is
an aggregate gap, **not the number of games that will never finish**.
`first places / starts` and `full completions / starts` are observed event
ratios, not linked-cohort conversion rates. Starts report `outcome=normal`;
compare them with first places across both outcomes, and inspect forfeits
separately. A survivor-only forfeit completion has no earned first-place
event. Player counts/CPU presence can change after departures, so narrow
dimension slices can also mismatch.

Only use windows after this instrumentation becomes active. Older games may
finish in a window without a recorded start; games started near its end may
finish later. Ratios can exceed 100% and negative gaps must not be relabelled
as zero abandonments. Longer windows reduce boundary effects but do not make
these cohorts. We intentionally send no game identifiers to link events.

Quick Match's background auto-start/clock maintenance is outside the
room-action receipt path and cannot reliably supply start events to the
website tracker. Its action-owned result events have `table_type=quick`, so
filter online comparisons to `table_type=private`. Do not pool Quick Match
or older events lacking this dimension into the comparison.
Native-app actions likewise lack the injected website tracker. Missing
trackers, closed tabs, response loss and blocked storage can lose starts and
results independently. Claiming before sending prevents duplicate attempts,
but a failed send is not retried; clearing local claim storage removes local
deduplication history. There is no historical backfill or guaranteed delivery.

## Publishing setup

No tracker script or analytics environment variable belongs in this app.
After merging, use Publishing settings to enable analytics. The injected
tracker is absent in development; preview gameplay should still work.
Analytics changes take effect on the next publish. This task does not publish.

Useful questions after data arrives:
- How many ordinary practice starts reached first place in the same reporting window?
- What is the gap between private online starts, first places and full completions?
- How often does a normal four-player online game reach full standings compared with first place?
- Are full completions more common with CPUs than without them?
- How many online completions involve forfeits?
