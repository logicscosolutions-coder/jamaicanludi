---
name: JSON-native gameplay dates
description: Why persisted engine timestamps shared with generated clients must not become Date instances
---

Keep persisted gameplay snapshots JSON-native. Timestamp fields shared by the
engine, validation model and client model must agree on strings or numbers,
not silently alternate between ISO strings and `Date` instances.

**Why:** The validator generator's date-time coercion produces `Date` while the
client generator retains strings. Sharing that validator model with the game
engine can therefore break web and native practice/game type compatibility.

**How to apply:** For serialized snapshot fields, preserve a JSON-native
contract across generation. Do not add date-time coercion just to annotate an
ISO string without checking both generated models and both game clients.
