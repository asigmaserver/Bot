const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });

// ── Config ──────────────────────────────────────────────────────────────────
const CONFIG = {
  token: process.env.DISCORD_TOKEN,
  channelId: process.env.CHANNEL_ID,
  pollIntervalMs: 60_000,
  apiUrl: 'https://clientsettingscdn.roblox.com/v2/client-version/',
};

// Platform definitions
const PLATFORMS = [
  {
    key: 'Windows',
    label: 'Windows',
    emoji: '🪟',
    color: 0x00aff4,
    fetchFn: () => fetchJson(`${CONFIG.apiUrl}WindowsPlayer`),
    versionPath: (d) => d.clientVersionUpload,
    displayVersion: (d) => d.version,
  },
  {
    key: 'Mac',
    label: 'macOS',
    emoji: '🍎',
    color: 0xa8b0b9,
    fetchFn: () => fetchJson(`${CONFIG.apiUrl}MacPlayer`),
    versionPath: (d) => d.clientVersionUpload,
    displayVersion: (d) => d.version,
  },
  {
    key: 'Android',
    label: 'Android',
    emoji: '🤖',
    color: 0x3ddc84,
    fetchFn: () => fetchJson('https://clientsettingscdn.roblox.com/v2/client-version/AndroidApp'),
    versionPath: (d) => d.version,
    displayVersion: (d) => d.version,
  },
  {
    key: 'iOS',
    label: 'iOS',
    emoji: '📱',
    color: 0xffd60a,
    fetchFn: () => fetchJson('https://clientsettingscdn.roblox.com/v2/client-version/iOSApp'),
    versionPath: (d) => d.version,
    displayVersion: (d) => d.version,
  },
];

// ── State ────────────────────────────────────────────────────────────────────
const lastKnown = {
  Windows: 'version-8884371d30284041',
  Mac: 'version-d9748b94acff4b5d',
  Android: '2.726.1142',
  iOS: '2.726.1138',
};

// ── Helpers ──────────────────────────────────────────────────────────────────
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

function buildUpdateEmbed(platform, oldVer, newVer, rawData) {
  const now = new Date();
  const timeStr = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  const embed = new EmbedBuilder()
    .setColor(platform.color)
    .setTitle(`${platform.emoji} Live update detected!`)
    .setDescription(`This is a live ROBLOX update, Real is patched.`)
    .addFields(
      { name: 'Platform', value: platform.label, inline: true },
      { name: 'Version Hash', value: `\`${newVer}\``, inline: true },
      { name: 'Date when updated', value: timeStr, inline: false },
    )
    .setTimestamp(now)
    .setFooter({ text: 'Roblox Version Tracker' });

  return embed;
}

function buildStatusEmbed(results) {
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('📦 Roblox Version Status')
    .setTimestamp()
    .setFooter({ text: 'Roblox Version Tracker • /status' });
  for (const { platform, version, displayVer, error } of results) {
    const val = error
      ? `⚠️ Error: ${error}`
      : `\`${version}\`${displayVer && displayVer !== version ? `\n${displayVer}` : ''}`;
    embed.addFields({ name: `${platform.emoji} ${platform.label}`, value: val, inline: true });
  }
  return embed;
}

// ── Polling ──────────────────────────────────────────────────────────────────
async function poll() {
  const channel = await client.channels.fetch(CONFIG.channelId).catch(() => null);
  if (!channel) return;
  for (const platform of PLATFORMS) {
    try {
      const data = await platform.fetchFn();
      const current = platform.versionPath(data);
      const previous = lastKnown[platform.key];
      if (current !== previous) {
        lastKnown[platform.key] = current;
        const embed = buildUpdateEmbed(platform, previous, current, data);
        await channel.send({ embeds: [embed] });
        console.log(`[${platform.key}] ${previous} → ${current}`);
      }
    } catch (err) {
      console.error(`[${platform.key}] poll error:`, err.message);
    }
  }
}

// ── Slash Commands ───────────────────────────────────────────────────────────
const { REST, Routes, SlashCommandBuilder } = require('discord.js');

async function registerCommands() {
  const commands = [
    new SlashCommandBuilder()
      .setName('status')
      .setDescription('Show current Roblox versions for all platforms'),
    new SlashCommandBuilder()
      .setName('check')
      .setDescription('Force an immediate version check'),
    new SlashCommandBuilder()
      .setName('test')
      .setDescription('Post a fake update (testing only)')
      .addStringOption(opt =>
        opt.setName('platform')
          .setDescription('Platform to fake update')
          .setRequired(true)
          .addChoices(
            { name: 'Windows', value: 'Windows' },
            { name: 'macOS', value: 'Mac' },
            { name: 'Android', value: 'Android' },
            { name: 'iOS', value: 'iOS' }
          )
      )
      .addStringOption(opt =>
        opt.setName('version')
          .setDescription('Fake version to set')
          .setRequired(true)
      ),
    new SlashCommandBuilder()
      .setName('setup')
      .setDescription('Show bot setup info and current configuration'),
  ].map((c) => c.toJSON());

  const rest = new REST({ version: '10' }).setToken(CONFIG.token);
  await rest.put(Routes.applicationCommands(client.application.id), { body: commands });
  console.log('Slash commands registered.');
}

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'status') {
    await interaction.deferReply();
    const results = await Promise.all(
      PLATFORMS.map(async (platform) => {
        try {
          const data = await platform.fetchFn();
          return {
            platform,
            version: platform.versionPath(data),
            displayVer: platform.displayVersion(data),
            error: null,
          };
        } catch (e) {
          return { platform, version: null, displayVer: null, error: e.message };
        }
      }),
    );
    await interaction.editReply({ embeds: [buildStatusEmbed(results)] });
  }

  if (interaction.commandName === 'check') {
    await interaction.deferReply({ flags: 64 });
    await poll();
    await interaction.editReply('✅ Version check complete — any updates were posted to the tracker channel.');
  }

  if (interaction.commandName === 'test') {
    await interaction.deferReply({ flags: 64 });
    const platformName = interaction.options.getString('platform');
    const fakeVersion = interaction.options.getString('version');
    const platform = PLATFORMS.find(p => p.key === platformName);

    if (!platform) {
      await interaction.editReply('❌ Platform not found');
      return;
    }

    const oldVer = lastKnown[platform.key];
    lastKnown[platform.key] = fakeVersion;

    const channel = await client.channels.fetch(CONFIG.channelId).catch(() => null);
    if (channel) {
      const embed = buildUpdateEmbed(platform, oldVer, fakeVersion, {});
      await channel.send({ embeds: [embed] });
    }

    await interaction.editReply(`✅ Posted fake ${platform.label} update: ${oldVer} → ${fakeVersion}`);
  }

  if (interaction.commandName === 'setup') {
    const setupEmbed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🤖 Roblox Version Tracker Setup')
      .addFields(
        { name: 'Bot Name', value: client.user.tag, inline: true },
        { name: 'Tracking Channel', value: `<#${CONFIG.channelId}>`, inline: true },
        { name: 'Poll Interval', value: `${CONFIG.pollIntervalMs / 1000}s`, inline: true },
        { name: 'Available Commands', value: '`/status` `check` `/test` `/setup`', inline: false },
        { name: 'Current Versions', value: Object.entries(lastKnown).map(([k, v]) => `${k}: \`${v}\``).join('\n'), inline: false },
      )
      .setTimestamp()
      .setFooter({ text: 'Roblox Version Tracker' });
    await interaction.reply({ embeds: [setupEmbed], flags: 64 });
  }
});

// ── Boot ─────────────────────────────────────────────────────────────────────
client.on('clientReady', async () => {
  console.log(`Logged in as ${client.user.tag}`);
  await registerCommands();
  poll();
  setInterval(poll, CONFIG.pollIntervalMs);
});

client.login(CONFIG.token);
