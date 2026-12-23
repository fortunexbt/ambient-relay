import { DEFAULT_SETTINGS, PRICES } from './core/listener.js';
import { TOPIC_IDS } from './core/topics.js';

const LIVE_MODES = new Set(['discord-observe', 'discord-send']);
const SNOWFLAKE = /^\d{17,20}$/;

export class RuntimeConfigurationError extends Error {
  constructor(code) {
    super(code);
    this.name = 'RuntimeConfigurationError';
    this.code = code;
  }
}

// Settings for playing recorded rooms. Nothing here can reach a network.
export function createSyntheticConfig({ price = DEFAULT_SETTINGS.price, topics = TOPIC_IDS } = {}) {
  return Object.freeze({
    mode: 'synthetic',
    allowedGuildId: 'archive',
    allowedChannelId: 'ubuntu',
    cooldownMs: 60_000,
    price,
    topics,
    outboundEnabled: false,
  });
}

export function createRuntimeConfig(environment = process.env) {
  const mode = environment.AMBIENT_RELAY_MODE || 'synthetic';
  if (mode === 'synthetic') return createSyntheticConfig();
  if (!LIVE_MODES.has(mode)) throw new RuntimeConfigurationError('config.mode-invalid');

  const token = requireString(environment.DISCORD_TOKEN, 'config.discord-token-required');
  const allowedGuildId = requireSnowflake(
    environment.AMBIENT_RELAY_GUILD_ID,
    'config.guild-allowlist-required',
  );
  const allowedChannelId = requireSnowflake(
    environment.AMBIENT_RELAY_CHANNEL_ID,
    'config.channel-allowlist-required',
  );

  if (mode === 'discord-send' && environment.AMBIENT_RELAY_SEND_ACK !== 'I_ACCEPT_ONE_CHANNEL_SENDS') {
    throw new RuntimeConfigurationError('config.send-ack-required');
  }

  const config = {
    mode,
    allowedGuildId,
    allowedChannelId,
    cooldownMs: readCooldown(environment.AMBIENT_RELAY_COOLDOWN_MS),
    price: readPrice(environment.AMBIENT_RELAY_INTERRUPTION_PRICE),
    topics: readTopics(environment.AMBIENT_RELAY_TOPICS),
    outboundEnabled: mode === 'discord-send',
  };
  Object.defineProperty(config, 'discordToken', {
    value: token,
    enumerable: false,
    writable: false,
  });
  return Object.freeze(config);
}

function requireString(value, code) {
  if (typeof value !== 'string' || value.trim().length < 20) {
    throw new RuntimeConfigurationError(code);
  }
  return value;
}

function requireSnowflake(value, code) {
  if (typeof value !== 'string' || !SNOWFLAKE.test(value)) {
    throw new RuntimeConfigurationError(code);
  }
  return value;
}

export function readPrice(value) {
  if (value === undefined || value === '') return DEFAULT_SETTINGS.price;
  const parsed = Number(value);
  if (!/^\d+(?:\.\d+)?$/.test(value) || parsed < PRICES[0] || parsed > PRICES.at(-1)) {
    throw new RuntimeConfigurationError('config.price-invalid');
  }
  return parsed;
}

function readTopics(value) {
  if (value === undefined || value === '') return TOPIC_IDS;
  const topics = value.split(',').map((topic) => topic.trim());
  if (!topics.every((topic) => TOPIC_IDS.includes(topic))) throw new RuntimeConfigurationError('config.topics-invalid');
  return Object.freeze(topics);
}

function readCooldown(value) {
  if (value === undefined || value === '') return 60_000;
  if (!/^\d+$/.test(value)) throw new RuntimeConfigurationError('config.cooldown-invalid');
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1_000 || parsed > 3_600_000) {
    throw new RuntimeConfigurationError('config.cooldown-invalid');
  }
  return parsed;
}
