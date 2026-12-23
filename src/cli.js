#!/usr/bin/env node

import { pathToFileURL } from 'node:url';

import { createRuntimeConfig, readPrice, RuntimeConfigurationError } from './config.js';
import { startDiscordRelay, LiveAdapterError } from './live/discord-adapter.js';
import { renderScore } from './presentation/terminal.js';
import { listRooms, replayRoom } from './replay.js';

export async function main(argumentsList = process.argv.slice(2)) {
  const [command = 'replay', room] = argumentsList.filter((argument) => !argument.startsWith('--'));
  const option = (name) => argumentsList.find((argument) => argument.startsWith(`--${name}=`))?.slice(name.length + 3);
  const noColor = argumentsList.includes('--no-color') || process.env.NO_COLOR !== undefined;

  if (command === 'help' || argumentsList.includes('--help')) {
    process.stdout.write(helpText());
    return;
  }

  if (command === 'rooms') {
    process.stdout.write(`${(await listRooms()).join('\n')}\n`);
    return;
  }

  if (command === 'replay') {
    const session = await replayRoom({ room, price: readPrice(option('price')) });
    process.stdout.write(argumentsList.includes('--json')
      ? `${JSON.stringify(session.outcomes.map(({ receipt }) => receipt), null, 2)}\n`
      : renderScore(session, { color: process.stdout.isTTY && !noColor }));
    return;
  }

  if (command === 'live') {
    const config = createRuntimeConfig();
    if (config.mode === 'synthetic') throw new RuntimeConfigurationError('live.mode-required');
    const client = await startDiscordRelay(config);
    const shutdown = () => {
      client.destroy();
      process.exitCode = 0;
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    return;
  }

  throw new RuntimeConfigurationError('cli.command-invalid');
}

function helpText() {
  return [
    'Ambient Relay: a bot that learns when to keep quiet',
    '',
    '  ambient-relay replay [room] [--price=1.4]   play a recorded room, sending nothing',
    '  ambient-relay replay [room] --json          the receipts for that room',
    '  ambient-relay rooms                         list the ten recorded rooms',
    '  ambient-relay live                          the gated Discord adapter',
    '',
    '  --price  how many people left hanging one needless message is as bad as,',
    '           from 0.125 (talks a lot) to 5.657 (never speaks)',
    '',
    'Replay ignores live credentials and never opens a connection.',
  ].join('\n') + '\n';
}

const invokedPath = process.argv[1] ? pathToFileURL(process.argv[1]).href : '';
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    const code = error instanceof RuntimeConfigurationError || error instanceof LiveAdapterError
      ? error.code
      : 'runtime.failed-safely';
    process.stderr.write(`Ambient Relay refused to start: ${code}\n`);
    process.exitCode = 1;
  });
}
