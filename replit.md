# Jamaican Ludi

Jamaican Ludi for 2–4 friends, with private rooms joined by code or invite link.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (use its managed workflow's injected port)
- `pnpm --filter @workspace/loodie run dev` — frontend (use its managed workflow for the correct port)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/ludi-engine test` — check shared game rules and corner-name permissions
- `pnpm --filter @workspace/api-server test:cpu-concurrency` — exercise competing guest CPU ticks through HTTP and real PostgreSQL row locks; requires the development database and existing schema
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string
- Optional accounts use Replit-managed `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` and `VITE_CLERK_PUBLISHABLE_KEY`, provisioned through the Clerk integration. Web requests use same-origin cookies, not bearer-token injection.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/loodie` — mobile-friendly React game, board rendering, lobby, rules.
- `artifacts/ludi-mobile` — separate native Expo companion; keep the existing website.
- `lib/ludi-engine` — shared game rules for authoritative online games and isolated browser practice.
- `artifacts/api-server/src/routes/rooms.ts` — room invitations and actions.
- `lib/db/src/schema/rooms.ts` — persistent room snapshots.
- `lib/api-spec/openapi.yaml` — request/response contracts; regenerate after edits.

## Architecture decisions

- No account signup is required. A server-generated, HTTP-only guest cookie grants access to a participant seat. Only its hash is stored in room state; never expose membership hashes to clients. Optional Clerk accounts provide private cross-device records. Account-linked seats require both that original guest cookie and the owning signed-in account to act; an account or invitation never silently recovers a seat.
- Freeze account attribution when an online round starts, in the same row-locked transaction as the room state. Record earned places immediately and update that same ledger row when the table finishes. Every rematch has a fresh round identity. Keep account bindings and records outside public room state; never credit local practice, previews, old anonymous games, mid-round sign-ins, automatic last-place assignments or forfeit wins as normal wins. Colour preference remains browser/device-local.
- `node lib/db/scripts/migrate-records.mjs` applies the additive, idempotent records schema without prompts; the post-merge script runs it after dependency installation.
- Private feedback is separate from game state and records. `FEEDBACK_OWNER_EMAIL` is a server-only, explicitly configured creator identity: every inbox read verifies that the signed-in Clerk user's primary email is verified and matches it. Unset configuration or identity-provider failures deny access. Never assign ownership from registration order, a seat, browser metadata or a public button. See `FEEDBACK.md` for setup and safeguards.
- Persist every room action under a database row lock so simultaneous players cannot overwrite each other.
- Poll room state for cross-device freshness; all dice and legal moves are calculated on the server.
- Quick Match is separate from private rooms: four human guests, a five-second server countdown, fixed 60-second turns and preset-only chat. `QUICK_MATCH_ENABLED` is on in development and (owner’s request, 2026-12-28) production; children’s privacy/store review is still outstanding. Photos remain disabled pending an approved eligibility/moderation policy. See `docs/quick-match.md` for identity, retention and operation.
- Native guest seats use a signed, device-bound credential in SecureStore, separate from Clerk tokens and browser cookies. A linked native seat still requires both its original credential and its owning account. Do not rotate an unreadable credential silently or copy it into links, ordinary practice saves, logs or AsyncStorage.
- Native networking scopes account/seat headers to the configured API. Web requests retain cookie authentication without bearer-token injection. Keep `SESSION_SECRET` stable across releases so native credentials remain valid.
- Account deletion first revokes local writes, forfeits linked seats and anonymizes personal records, then deletes the provider identity outside database locks. Provider failure must remain retryable and must not report full success. All room writes share the deletion barrier so an in-flight request cannot recreate deleted attribution.
- `node lib/db/scripts/migrate-release.mjs` applies the additive account-revocation schema. It is included in the idempotent post-merge setup.
- Account accomplishments count only committed online moves with attribution frozen before round start. One revision receipt prevents replay; account locks protect progress across simultaneous rooms. Practice, guest play, previews and CPU moves never generate human move progress. Verified online rounds with CPUs still count normal wins.
- Daily play means at least one legal piece move, using server Jamaica calendar days (UTC−5). Daily goals do not award extra currency; milestone points/levels are cosmetic. Wins use resolved-result order; non-home wins, departures and last places break win streaks, unfinished rounds do not. Earned badges and best streaks remain. Never reconstruct old moves from truncated room events; existing verified wins/finishes still count.
- `node lib/db/scripts/migrate-accomplishments.mjs` applies the additive milestone receipt/daily-progress/award tables. Account deletion removes all three under the existing write barrier.
- `node lib/db/scripts/migrate-draft-progress.mjs` applies independent Draughts rounds, results, milestones, and leaderboard tables. Draughts stats never add to Ludi totals.
- Draughts account records require a signed-in human seat linked before the online round starts. Draws count as completed games, ordinary wins alone count as wins, and forfeit wins, guest play, CPU actions and solo practice do not count. The Draughts public board has separate adult confirmation and opt-in consent; account deletion redacts its room history and clears its private progress.
- Store links come only from validated `APP_STORE_URL` / `GOOGLE_PLAY_URL` settings. `PUBLIC_DOWNLOAD_URL` must be the verified production `/download` URL, not a development or Expo Go URL. Leave unavailable listings/QR codes honestly pending. Public support uses the separately approved `PUBLIC_SUPPORT_EMAIL`, never the private inbox owner identity.
- Public store reviews are optional and user-initiated, independent of private feedback, wins and rating sentiment. The operating system controls whether native review prompts appear. Never report a posted review from a prompt request or link click.
- Optional CPUs use the same authoritative rules as humans. Seated clients request CPU ticks; persisted deadlines and row locks allow only one paced CPU action across multiple clients. CPU identities and deadlines stay private, and hosts must always be human.
- Home Entrance Block is an optional Ludi house rule, enabled by default for new games. When enabled, a player stacks two pieces on their home entrance square to unlock the home lane; the host may turn it off before a private game starts, and solo-practice players may choose it for a new table. It is separate from the Heaven rule: no partner is required, players follow their own arrow after a lap without a compulsory stop, and the final count into Heaven must be exact. Preserve saved legacy settings.
- Online dice always land on the board; the physical off-board forfeit rule is not simulated.
- New games start with every piece in base. Begin rolling clockwise from the first seat; the first player to roll their own six can born a piece. Do not run a separate highest-roll contest, tie-break lottery, or automatic birth. Ordinary practice uses the same base start; optional guided lessons retain their labelled example positions. Existing game and save data is not deleted.
- Solo practice uses the same rules engine as multiplayer but stays isolated in the browser. Optional lesson positions may begin mid-game; new ordinary practice starts in base. Never let practice state or practice dice update an online room.
- Kill, Block, Heaven, and win celebrations use structured events from committed engine moves, never hypothetical legal-move searches. Effects are cosmetic, ignore historical events on join/reload, and leave the board tappable.
- First-place announcements are brief and dismissible, outside the turn/dice controls. Keep the winner visible in compact live placings while the others continue when the table is playing for multiple places. A normal 1st-place win requires one player to bring all four men to Heaven; the optional first-place-only rule ends the game at that point and awards no later places. Final results belong in normal page flow so every historical ranking and exit/rematch control remains reachable on phones. Optional practice effect/rankings previews are presentation only and limited to 2–4 sample players: never save sample results, award achievements or report completion analytics.
- Corner names are optional and separate from player names; blank corner names fall back to the player's name. Only the participant can edit their own corner.
- Turn clocks use server deadlines, never client countdown values. Seated clients request clock/CPU ticks under the room lock; late roll/move requests expire a turn without applying that stale action. Completed moves remain, unused dice and any pending six bonus are forfeited, and new turns (including six bonuses) receive a fresh clock.
- Pause is a persisted, host-controlled table state: it freezes the remaining turn time and CPU delay without clearing dice or pieces. The next human host can resume after a host leaves. Room revisions prevent older polls or CPU responses from overwriting a newer pause or move.
- Ordinary practice autosaves validated, versioned, allowlisted snapshots on this browser only and restores paused. Rebuild its synthetic local membership on restore; never store online cookies, membership hashes or CPU credentials in local saves or links. Guided lessons must not overwrite ordinary saves.
- Online Continue stores public room codes only and checks server membership with the existing guest cookie before offering Continue. Save & return never sends Leave; permanent Leave explicitly forfeits the seat. Sharing a room code/link does not transfer identity or add mid-game seats.
- Record finishing order separately from piece counts. A player earns 1st by bringing all four of their men to Heaven; getting only one, two, or three men there is not a win. First-place-only is off by default; when a private-room host or solo-practice player enables it, the game ends as soon as the first player brings all four men home, with only that 1st place recorded. Otherwise, play continues for remaining places while skipping already placed players, and the last remaining player gets the final place. Preserve earned places on departure; do not invent places for forfeits or reopen older completed games. Save and restore both rules and finishing order in ordinary practice.

## Product

Create a private room for 2–4 players, invite friends, start with at least two players, and play through to a winner. With fewer than four players, the host can optionally add CPUs up to four total; one person plus CPUs can start. CPUs can be removed by the host before starting. Five- and six-player choices are removed, and existing rooms or local practice saves above four are blocked without deleting their stored data. Historical result records remain intact. Sixes release pieces and award an extra turn; single opponents are captured, blocks are impassable to opponents, and pieces follow their own arrow directly into the home lane after a lap without a partner or compulsory stop. Home Entrance Block is enabled by default for new games, but hosts can turn it off before starting. First-place-only is an optional rule, off by default. Finishing in Heaven requires an exact count. Hosts can arrange rematches.

- The flip-side game is publicly named **Jamaican Draughts** (spelled “draughts”); keep existing `/draft` routes and internal identifiers stable. Traditional setup uses 12 men per side on the first three rows of black squares, with Black moving first and the bottom-right square playable from Black's side. Preserve the old square parity for already-saved games; rematches use the traditional setup. Traditional draw rules: 13 moves by the side with three or more kings against one lone king, only kings on the board; 15 consecutive king-only moves without capture; bare king vs bare king; threefold repetition with the same player to move; or agreement. No legal move is a loss. Do not automatically declare other material-only endings, such as two kings vs one, draws without a verified position-based rule.
- New Draughts games default to the **Mandatory capture** setting, including solo games. When enabled, if a player makes a non-capturing move while a capture is available, the opponent may remove one piece that could have captured (including a king) before moving. If several pieces could capture, the opponent chooses among only those pieces; unrelated pieces cannot be removed. When disabled, the game blocks non-capturing moves whenever a capture is available. After a capture begins, that piece must continue capturing while another capture remains available from its landing square; this applies to flying kings. Do not expose the term “Huff” in player-facing text; retain existing internal identifiers and saved settings for compatibility.

## User preferences
- The user corrected the public name to "Jamaican Ludi" (not "Jamaica Ludi" or "Loodie") and asked for modern, very attractive mobile-game graphics.
- The user approved the modern green-and-gold design with rounded board trim, bright pieces, clean typography, and simplified room entry.
- The user likes the store promotional photos. The logo should be a still illustration of an actual Jamaican Ludi board based on the supplied references, include the words "Jamaican Ludi", and avoid chess-like pieces.
- The approved logo has an authentic painted board, two dice at the upper right, and custom arched cream-and-gold "Jamaican Ludi" lettering over the lower board. Retain this design rather than the rejected chess-like or abstract concepts.
- Players sometimes name their corners after countries or whatever comes to mind; the user wants that personal naming tradition supported online.
- The user wants direct board interaction without reading or scrolling between pieces and a move list. Keep dice controls beside the board and show tappable destinations for the selected piece.
- The user wants a real-game feel but found the on-board 3D dice too big: keep dice in the small control bar above the board, not over the playing surface.
- The user approved this direction and wants a more user-friendly game, with the choice to add computers/CPUs when fewer than four players are present. Computers must remain optional.
- Back home, the user calls sending an opponent's piece back to base a "kill" and reaching the Jamaican flag "Heaven"; they want Kill, Block, and Heaven moments to feel epic without obstructing play.
- The user chose optional timer and pause: casual games stay untimed by default; the host may enable 60-second turns before starting and Pause/Resume the whole table. Solo practice pauses when backgrounded and waits for Resume; one player switching apps must never automatically pause multiplayer.
- Player feedback is optional and goes to a private owner-only inbox, not public ratings.
- The user corrected the Heaven rule: "it doesnt need a partner to enter into heaven it just need to go up the arrow block and no stop on a complete cycle." No partner is required to enter Heaven; Home Entrance Block is a separate optional rule that is enabled by default for new games. "Born one block up" still means the next square along the track, rotated consistently for each colour.

- The user supplied Jamaican Ludi rules and real board photos, preserved under `.local/conversation-workspace/files/attached_assets/`.
- The user reduced the maximum to four players. New tables use only the traditional board for 2–4. The user chose to block existing games above four without deleting their stored room or local-save data; keep historical result records intact.
- The user's Heaven triangle must match their pieces and the lane they enter. Use red, green, gold and black for the traditional four-player palette, with a small Jamaican flag in the centre. First-place-only is available but starts off; otherwise, four-player games continue after 1st to determine 2nd and 3rd.
- Graphics retain the supplied Jamaican boards' painted tracks and Jamaican flag centre; the approved refresh replaces the wooden frame with rounded green-and-gold trim.

## Gotchas

- Piece positions are relative to their player: -1 base, 0..trackLength-1 shared track, trackLength..trackLength+4 home lane, trackLength+5 finished.
- New pieces are born at relative position 1, one track square beyond the corner; relative position 0 remains valid for existing pieces. Keep the white entrance at trackLength-1 and the first lane square at trackLength, rather than rotating existing track coordinates.
- Seats and geometry are fixed when a game starts; departed players retain seats until rematch.
- A room's chosen capacity is a maximum, not a requirement to fill it before starting.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
