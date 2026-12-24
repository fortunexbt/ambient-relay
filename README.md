# Ambient Relay

Teach a bot when to keep quiet. When somebody asks a busy chat room for help, Relay forecasts whether a person is about to answer. It waits as long as that chance is worth, and only then speaks.

**Zero dependencies.** The page and the replay are this repository's own code, plus the Alegreya font files kept in it. The one exception is the optional Discord mode, which loads discord.js. Vite, TypeScript and Playwright only build and test.

[![An hour of real chat drawn as a score. People are glowing strands, and Relay is a blue line at the bottom made of long rests with a few dots where it speaks](docs/screenshot.webp)](https://ambient-relay.vercel.app)

## Try it

Open [ambient-relay.vercel.app](https://ambient-relay.vercel.app). You get an hour of real chat from `#ubuntu`, with Relay's silences drawn as rests. Move the slider to say how bad a needless message is, and Relay decides the whole hour again. You can switch between ten recorded rooms, type a line of your own into one, or listen to it. The page has no Discord connection, and what you type stays in it.

## How it decides

Three small logistic models run at the end of each minute. One estimates whether a message is a call for help, one whether somebody has picked it up, and one the chance that the first answer comes in the next minute. A stopping rule then compares the cost of waiting with the cost of talking over someone. [ARCHITECTURE.md](ARCHITECTURE.md) has the maths.

The weights are in [src/model/weights.json](src/model/weights.json), with 17 to 19 named features per model. Relay replies with fixed notes, one per topic, and never writes its own text. There is no LLM.

If a message reads like somebody may be in distress, Relay says nothing and asks a person to look. That rule is code, and no setting turns it off. It will miss things, and it isn't a crisis service.

## How well it works

Relay learned from 153 annotated logs. These numbers are from ten other logs with 4,523 messages, where 118 people asked for something and nobody answered within 15 minutes.

| | Times it spoke | Unanswered people reached | Spoke over an answer |
| --- | --- | --- | --- |
| Relay at the default price | 135 | 90 of 118 | 29 |
| Five-minute timer after a question mark | 228 | 95 of 118 | 33 |
| Keyword matching | 817 | 77 of 118 | 161 |

At the default price, 67% of Relay's messages went to somebody nobody else answered (95% interval 57 to 76%, resampling whole rooms).

The harder test is a stopwatch that uses the same models to spot open questions but always waits a fixed time. I tuned one for each price on 39 training logs and charged both sides for needless messages and for minutes spent waiting. Of 23 prices, Relay is clearly cheaper at three (2.4, 2.8 and 4.0) and the stopwatch at three (0.42, 0.60 and 0.71). The other 17, including the default, are too close to call from ten rooms. The forecast is worth having when interruptions are expensive, and a short fixed wait does as well or better when they're cheap.

Some limits to keep in mind:

- The forecast is too hopeful about late answers. For questions still open after the first minute it said 70% would be answered within 14 minutes, and 55% were.
- I saw results from the ten rooms while fixing mistakes and choosing the default price. They were never trained on, but they aren't a blind test.
- A recording can't react. Nobody knows whether Relay's notes would have helped, or whether an answer would still have come after it spoke.
- It learned from one technical channel in English, with timestamps in whole minutes.

`npm test` recomputes the published counts and costs from the rooms and weights in this repository.

## Run it

You need Node.js 22.13 or newer. The terminal replay needs no install.

```bash
npm start                                      # replay a room in the terminal
node src/cli.js replay 2008-07-14_18 --price=2

npm ci --ignore-scripts
npm run web:dev                                # http://localhost:4187
npm run check                                  # syntax, tests, artifact, secret scan, web build
```

`npm run corpus:fetch && npm run corpus:build` downloads the corpus, checks its hashes and rebuilds the models, rooms and scores.

## Discord

`src/live/discord-adapter.js` runs the same code on one allowlisted channel. It stays off unless you set a mode, a token and exact IDs, and sending needs a typed acknowledgement as well. I've tested it with fake messages and never on a live server. [RUNBOOK.md](RUNBOOK.md) has the setup and [SECURITY.md](SECURITY.md) the known risks.

## Data and licence

The chat comes from [Kummerfeld and others' disentanglement corpus](https://github.com/jkkummerfeld/irc-disentanglement), used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). I renamed everybody after British moths and masked links and addresses. [corpus/README.md](corpus/README.md) lists the changes.

The code is under the [MIT Licence](LICENSE). The Alegreya fonts in [web/src/fonts](web/src/fonts) are under the SIL Open Font License.
