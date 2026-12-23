# Operator runbook

## Replay

```bash
npm start                                   # 11 January 2007 at the default price
node src/cli.js rooms                       # the ten recorded rooms
node src/cli.js replay 2008-07-14_18 --price=2
node src/cli.js replay --json               # one receipt per message
```

No install or configuration is needed. If `artifacts/replay.txt` changes, look at the model, the rooms and the engine change that caused it together.

## Verification

```bash
npm ci --ignore-scripts
npm run check
npm audit --audit-level=high
```

## Experimental mode: Discord observe

Observe mode opens a Discord gateway connection and receives content from one exact guild/channel pair. It never calls `message.reply`.

Before starting:

- use a disposable test guild;
- create a dedicated bot with Message Content intent enabled;
- grant View Channel and Read Message History only;
- provide `AMBIENT_RELAY_MODE=discord-observe` through a controlled process environment;
- provide the token plus exact guild and channel IDs without storing them in the repository;
- confirm stdout is not redirected to an insecure or long-lived destination.

Then run `npm run live`. Expect a `discord.connected` record, then one receipt for each message once Relay has settled it, which can take 15 minutes. A `needs-human` record also carries `reviewUrl`, the Discord link to the held message. Stop with `Ctrl-C`.

## Experimental mode: Discord send

Send mode adds Send Messages permission and must remain attended. In addition to observe configuration, set `AMBIENT_RELAY_MODE=discord-send` and set `AMBIENT_RELAY_SEND_ACK=I_ACCEPT_ONE_CHANNEL_SENDS`.

Start in a quiet test channel. Ask one question and leave it alone. Relay should reply once, a few minutes later, with a fixed note. Ask another and answer it yourself from a second account, and Relay should stay quiet. Stop the process at once if it replies outside the allowed channel, expands a mention, prints message content, or sends more than once inside the cooldown.

## Incident response

1. Terminate the process.
2. Revoke and rotate the Discord token in the Developer Portal.
3. Remove the bot from the guild if the scope is uncertain.
4. Inspect shell history, process-manager configuration, redirected stdout, crash reports, and commits for credential exposure—without copying the token into a ticket.
5. Review receipt metadata for outbound activity, remembering that it is neither durable nor authoritative.
6. Go back to replay until the cause has a focused regression test.

## Configuration reference

| Variable | Required when | Meaning |
| --- | --- | --- |
| `AMBIENT_RELAY_MODE` | Live only | `discord-observe` or `discord-send` |
| `DISCORD_TOKEN` | Live only | Dedicated bot credential; non-enumerable in runtime config |
| `AMBIENT_RELAY_GUILD_ID` | Live only | Exact 17–20 digit guild allowlist |
| `AMBIENT_RELAY_CHANNEL_ID` | Live only | Exact 17–20 digit channel allowlist |
| `AMBIENT_RELAY_COOLDOWN_MS` | Optional live | 1,000–3,600,000 ms; defaults to 60,000 |
| `AMBIENT_RELAY_INTERRUPTION_PRICE` | Optional live | How many people left hanging one needless message is as bad as, 0.125 to 5.657. Defaults to 1.414 |
| `AMBIENT_RELAY_TOPICS` | Optional live | Comma-separated: `network`, `display`, `sound`, `packages`, `disks`, `servers`, `other`. Defaults to all |
| `AMBIENT_RELAY_SEND_ACK` | Send only | Literal acknowledgement required by the runtime gate |
