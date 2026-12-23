# Architecture

## The decision

A caller is somebody who asks the room for something. For each message Relay estimates three things at the end of each minute:

1. The chance that it's a call, from the words, who it is addressed to, and whether its author is mid-conversation.
2. The chance that somebody has picked it up. This is zero until another person speaks. After that it comes from who has been addressed, shared words, and whether the caller has turned to someone.
3. The chance that the first answer arrives in the next minute, given how long it has been, how busy the room is and how much of it is already paired off.

Each is a logistic regression with 17 to 19 readable features. The third gives a hazard for every minute left in a 15-minute horizon.

Costs are counted in people left hanging. Each minute a caller waits costs 1/15. A message nobody needed costs the price the operator sets. If nobody answers, the only choice left is how long to keep waiting, so a plan is a stopping minute. Speaking now beats stopping at minute *j* when

```
price × (interruption risk now − interruption risk at j) ≤ expected waiting until j
```

Both sides are known, so the highest price at which speaking now is right has a closed form: `speakingPrice` in `src/core/decision.js`. Tests check it against the full dynamic programme. Looking ahead assumes the room stays as it is, and the plan is made again every minute.

## Layout

| Part | What it does |
| --- | --- |
| `src/core/words.js`, `listening.js` | Read a message once, then describe it and the room around it |
| `src/core/decision.js` | The price of speaking, and how much silence is worth |
| `src/core/listener.js` | Runs the three questions minute by minute and picks at most one entrance |
| `src/core/distress.js`, `topics.js` | The fixed hold rule, and the fixed notes Relay can send |
| `src/core/relay-engine.js`, `policy.js`, `event.js`, `receipt.js` | Gates, validation and receipts around the listener |
| `src/core/rooms.js`, `archive.js`, `evaluation.js` | Replaying recorded rooms and scoring any bot on them |
| `src/live/discord-adapter.js` | The optional Discord connection |
| `scripts/corpus/` | Fetches the corpus, fits the models, measures them |
| `web/` | The lab. `web/prerender.js` writes the first result into the HTML at build time |

## Invariants

1. The core has no network, file, timer, random or logging dependency.
2. Every event crosses the author, server, channel and mode checks before Relay may listen to it, and every draft crosses them again with the cooldown before it may be sent.
3. Distress is checked before the model and before the cooldown, and cannot be configured.
4. Drafts are fixed notes. Discord delivery disables all mention expansion.
5. Receipts hold hashes, codes and rounded numbers, never text, names or drafts.
6. `discord-send` needs a token, exact IDs and a typed acknowledgement. There is no fallback.
7. The page and the CLI produce the same receipts, because both go through `archive.js` and the live engine.

## Known simplifications

- The corpus stamps minutes, not seconds, so Relay decides once a minute.
- Speaking is charged as if it always helps. Nothing here measures whether a note solved anything.
- Replaying a log cannot show how people would have reacted to Relay. Somebody it talked over might not have answered after all.
