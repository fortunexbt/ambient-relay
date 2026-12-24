# Security review

## What could go wrong

Relay reads a channel and, in one mode, writes to it. The risks are leaking what people said, speaking where it should not, and answering somebody who needs a person.

## What prevents it

- **No network by default.** `npm start` and the lab replay recorded rooms. The replay path imports nothing that can open a connection, and `test/offline.test.js` runs it with every network entry point disabled. Only `live` reads credentials.
- **Explicit live gates.** Live mode needs a mode, a token, one exact server ID and one exact channel ID. Sending also needs a typed acknowledgement. Anything missing or malformed stops the process.
- **Every draft crosses the gates twice**, once when the message arrives and again when Relay decides to speak, which can be minutes later.
- **Fixed notes.** A draft is one of seven fixed texts. It never contains user content, so mentions and formatting cannot be reflected. Delivery also disables all mention expansion.
- **Distress is held.** A fixed rule runs before the model and before the rate limit. Relay sends nothing and logs a link for a person.
- **Body-free receipts.** They hold hashes, enumerated codes and rounded probabilities. Provider errors are discarded.
- **Little is remembered.** Message text is read once for word features and dropped. The set of less common words from each message stays in memory for up to an hour, because later replies are compared with it.

## Residual risk

- **Live Discord has never been run end to end.** The path to a reply is tested with a fake clock and fake messages. No account, token, permission set or rate limit was exercised.
- The models learned from one technical IRC channel between 2004 and 2018. On another community the forecasts will be off until they are refitted.
- The distress rule is a short list of English phrases. It misses things and it is not a crisis service. Holding a message only means nothing was sent, so a person still has to read the channel.
- A Discord token in the process environment can be exposed by process inspection, shell history or a compromised host.
- Message Content is a privileged intent. Observe mode still receives everything said in the allowed channel.
- Cooldowns and listening state are in memory. They reset on restart, and two processes would not share them.
- Receipts are not signed or tamper evident, and the hash of a predictable message can be guessed.
- There is no kill switch beyond stopping the process or revoking the token. Keep send mode attended.
- Renaming people in the recorded rooms is careful but not perfect. See [corpus/README.md](corpus/README.md).
- The page and the replay ship no third-party code, and the build fails if a package gets into the page. The Discord mode still runs discord.js and the packages it brings. The build and test tools, the CI actions (pinned by hash) and the runner remain supply-chain dependencies.

## Reporting

Do not put tokens, real Discord messages, guild exports, or exploit payloads in public issues. Use GitHub private vulnerability reporting if enabled. Revoke a Discord token immediately if it may have entered a log, shell history, artifact, or commit.
