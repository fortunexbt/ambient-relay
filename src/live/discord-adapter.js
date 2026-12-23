import { readFile } from 'node:fs/promises';

import { RelayEngine } from '../core/relay-engine.js';

const TICK_MS = 5_000;

export class LiveAdapterError extends Error {
  constructor(code) {
    super(code);
    this.name = 'LiveAdapterError';
    this.code = code;
  }
}

export async function startDiscordRelay(config, logger = createSafeLogger()) {
  if (!['discord-observe', 'discord-send'].includes(config.mode)) {
    throw new LiveAdapterError('live.mode-required');
  }

  let discord;
  try {
    discord = await import('discord.js');
  } catch {
    throw new LiveAdapterError('live.discord-library-missing');
  }

  const { Client, Events, GatewayIntentBits } = discord;
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
    ],
  });
  const model = JSON.parse(await readFile(new URL('../model/weights.json', import.meta.url), 'utf8'));
  const relay = createRelayLoop({ config, model, logger });

  client.once(Events.ClientReady, () => {
    logger.info('discord.connected', { mode: config.mode });
  });
  client.on(Events.MessageCreate, (message) => relay.hear(message, client.user));
  client.on(Events.Error, () => logger.error('discord.client-error'));

  try {
    await client.login(config.discordToken);
  } catch {
    client.destroy();
    throw new LiveAdapterError('live.discord-login-failed');
  }

  const timer = setInterval(() => relay.tick(Date.now()), TICK_MS);
  return {
    destroy() {
      clearInterval(timer);
      client.destroy();
    },
  };
}

// The adapter without Discord, so the whole path to a reply can be tested with a fake
// clock and fake messages.
export function createRelayLoop({ config, model, logger }) {
  const engine = new RelayEngine(config, model);
  const waiting = new Map();

  const finish = async (outcome, message) => {
    let settled = outcome;
    if (isDeliverable(outcome, config)) {
      try {
        await message.reply(buildDeliveryPayload(outcome.draft));
        settled = engine.finalizeDelivery(outcome, { performed: true, failed: false, code: 'discord.reply.sent' });
      } catch {
        settled = engine.finalizeDelivery(outcome, { performed: false, failed: true, code: 'discord.reply.failed' });
      }
    }
    logger.receipt(settled.receipt, settled.receipt.status === 'needs-human' ? reviewUrl(message) : null);
  };
  const guard = async (work) => {
    try {
      await work();
    } catch (error) {
      logger.error('discord.event-rejected', { type: safeErrorType(error) });
    }
  };

  return Object.freeze({
    hear: (message, botUser) => guard(async () => {
      if (message.guildId !== config.allowedGuildId || message.channelId !== config.allowedChannelId) return;
      const outcome = engine.route(toRelayEvent(message, botUser));
      if (outcome) await finish(outcome, message);
      else waiting.set(message.id, message);
    }),
    tick: (now) => guard(async () => {
      for (const outcome of engine.tick(now)) {
        const message = waiting.get(outcome.eventId);
        waiting.delete(outcome.eventId);
        await finish(outcome, message);
      }
    }),
  });
}

export function isDeliverable(outcome, config) {
  return config.outboundEnabled && outcome.receipt.status === 'drafted';
}

export function toRelayEvent(message, botUser) {
  const addressed = [...(message.mentions.users?.keys() ?? [])];
  if (message.mentions.repliedUser) addressed.push(message.mentions.repliedUser.id);
  return {
    eventId: message.id,
    guildId: message.guildId,
    channelId: message.channelId,
    timestamp: new Date(message.createdTimestamp).toISOString(),
    directMessage: message.guildId === null,
    mentioned: botUser ? message.mentions.has(botUser) : false,
    to: addressed.filter((id) => id !== botUser?.id),
    content: message.content,
    author: {
      id: message.author.id,
      bot: message.author.bot,
    },
  };
}

// A held message is useless to the reviewer unless they can find it.
export function reviewUrl(message) {
  return `https://discord.com/channels/${message.guildId}/${message.channelId}/${message.id}`;
}

export function buildDeliveryPayload(draft) {
  return Object.freeze({
    content: draft.content,
    allowedMentions: Object.freeze({ parse: Object.freeze([]), repliedUser: false }),
  });
}

export function createSafeLogger(output = process.stdout) {
  return Object.freeze({
    info(code, fields = {}) {
      output.write(`${JSON.stringify({
        level: 'info',
        code,
        ...(typeof fields.mode === 'string' ? { mode: fields.mode } : {}),
      })}\n`);
    },
    error(code, fields = {}) {
      output.write(`${JSON.stringify({
        level: 'error',
        code,
        ...(typeof fields.type === 'string' ? { type: fields.type } : {}),
      })}\n`);
    },
    receipt(receipt, link = null) {
      output.write(`${JSON.stringify({
        level: 'receipt',
        receiptId: receipt.receiptId,
        createdAt: receipt.createdAt,
        mode: receipt.mode,
        status: receipt.status,
        policyCode: receipt.policyCode,
        reason: receipt.reason,
        action: receipt.action,
        topicId: receipt.topicId,
        price: receipt.price,
        belief: receipt.belief,
        deliveryCode: receipt.deliveryCode,
        outboundPerformed: receipt.outboundPerformed,
        eventFingerprint: receipt.eventFingerprint,
        draftFingerprint: receipt.draftFingerprint,
        ...(typeof link === 'string' ? { reviewUrl: link } : {}),
      })}\n`);
    },
  });
}

function safeErrorType(error) {
  if (error?.name === 'EventValidationError') return 'EventValidationError';
  if (error?.name === 'TypeError') return 'TypeError';
  return 'UnknownError';
}
