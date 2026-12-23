# Where the conversations come from

Everything Relay learned, and the ten rooms in the lab, come from the Ubuntu part of *A Large-Scale Corpus for Conversation Disentanglement* by Kummerfeld, Gouravajhala, Peper, Athreya, Gunasekara, Ganhotra, Patel, Polymenakos and Lasecki ([ACL 2019](https://aclanthology.org/P19-1374/)). People read public logs of the `#ubuntu` channel and marked which message each message was replying to.

- Publisher: [jkkummerfeld/irc-disentanglement](https://github.com/jkkummerfeld/irc-disentanglement), commit `82ed04f`
- Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- Retrieved: 2026-12-23
- Files and SHA-256 hashes: [SOURCES.json](SOURCES.json)

## What was changed

The raw logs are not in this repository. `src/rooms/*.json` holds the publisher's ten test logs with these changes:

- every nickname is replaced with the name of a British moth, including inside messages
- links, email addresses, IP and MAC addresses, shell prompts and home directory names are masked
- slurs, and one message with sexual content about minors, are replaced with `[removed]`
- join and leave notices are dropped, and messages are cut at 400 characters

Renaming is careful but not perfect. A nickname that is also an ordinary word is left alone unless it is used to address someone.

## Rebuild it

```bash
npm run corpus:fetch   # downloads 347 text files into .corpus/ and checks every hash
npm run corpus:build   # refits the models, replays the test logs, rewrites src/model and src/rooms
```

The build is deterministic, so running it again leaves no diff. The downloaded files are only read as text.

## What counts as what

- A **call** is a message that starts a conversation and asks for something, plus the same person's follow-ups before anybody answers. "Starts a conversation" comes from the annotators. "Asks for something" is the pattern list in `src/core/words.js`.
- A call was **answered** if another person joined it within 15 minutes, and **left hanging** if nobody did.
- A call too close to the end of the log, or one that repeats a question from before the annotated stretch, has an unknown outcome and is never scored.
- The channel's own factoid bot does not count as a person.
