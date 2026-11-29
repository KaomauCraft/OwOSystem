// ChilSoftware botu - eski bot sistemleri kaldırıldı.
require('dotenv').config();

const { Client, GatewayIntentBits } = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once('ready', () => {
  console.log(`ChilSoftware hazır: ${client.user.tag}`);
});

client.login(process.env.DISCORD_TOKEN);
