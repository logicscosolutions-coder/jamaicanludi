# Game result analytics

| Description | Event name |
| --- | --- |
| A player has committed all four pieces to Heaven and earned first place | `ludi_first_place` |
| Play has ended and the final available placings have been recorded | `ludi_game_completed` |

Both events send only `player_count` (2–10), `mode` (`practice` or `online`),
`has_cpu` (boolean), and `outcome` (`normal` or `forfeit`). Forfeit means a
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
- Practice: only an ordinary action successfully autosaved by the practice
  page can report. Restores, guides, effect-preview sessions, legal-move
  simulations and initial positions never report. An atomic IndexedDB claim
  keyed by the synthetic first player's ID and result kind prevents duplicate
  reports from same-origin tabs or reloads. Reset games have fresh synthetic
  IDs. These keys remain local and are never event properties.
- No game snapshot, name, corner name, room code, invite URL, membership ID,
  cookie or dedup key is sent as an event property.
- Delivery is best-effort, **at most one attempt**, not guaranteed delivery.
  Missing trackers, blockers, unavailable local claim storage, lost responses
  and network failures can undercount. We deliberately do not retry completed
  results from snapshots. Gameplay and saving never wait for analytics.
- Practice begins mid-game. Compare practice and online separately. Compare
  normal first-place and full-completion aggregate counts over a sufficiently
  long window; these are not linked cohorts, and games crossing the reporting
  window boundary can affect the ratio. Forfeits are a separate outcome.

## Publishing setup

No tracker script or analytics environment variable belongs in this app.
After merging, use Publishing settings to enable analytics. The injected
tracker is absent in development; preview gameplay should still work.
Analytics changes take effect on the next publish. This task does not publish.

Useful questions after data arrives:
- How often does a normal four-player online game reach full standings compared with first place?
- Are full completions more common with CPUs than without them?
- How many online completions involve forfeits?
