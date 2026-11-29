// ChilSoftware botu - /botyaz ve /kutubotyaz komutlari
require('dotenv').config();

const {
  Client,
  GatewayIntentBits,
  SlashCommandBuilder,
  ChannelType,
  EmbedBuilder,
  REST,
  Routes
} = require('discord.js');

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

const commands = [
  new SlashCommandBuilder()
    .setName('botyaz')
    .setDescription('Botun secilen kanala normal mesaj gondermesini saglar.')
    .addChannelOption(option =>
      option.setName('kanal')
        .setDescription('Mesajin gonderilecegi kanal')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true))
    .addStringOption(option =>
      option.setName('mesaj')
        .setDescription('Gonderilecek mesaj')
        .setMaxLength(2000)
        .setRequired(true)),
  new SlashCommandBuilder()
    .setName('kutubotyaz')
    .setDescription('Botun secilen kanala kutulu (Embed) mesaj gondermesini saglar.')
    .addChannelOption(option =>
      option.setName('kanal')
        .setDescription('Kutulu mesajin gonderilecegi kanal')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true))
    .addStringOption(option =>
      option.setName('mesaj')
        .setDescription('Kutunun icinde yazacak mesaj')
        .setMaxLength(4000)
        .setRequired(true))
].map(command => command.toJSON());

client.once('ready', async () => {
  console.log(`ChilSoftware hazir: ${client.user.tag}`);

  try {
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('Slash komutlari kaydedildi.');
  } catch (error) {
    console.error('Slash komutlari kaydedilemedi:', error);
  }
});

client.on('interactionCreate', async interaction => {
  if (!interaction.isChatInputCommand()) return;
  if (!['botyaz', 'kutubotyaz'].includes(interaction.commandName)) return;

  const channel = interaction.options.getChannel('kanal', true);
  const message = interaction.options.getString('mesaj', true);

  try {
    if (interaction.commandName === 'botyaz') {
      await channel.send({
        content: message,
        allowedMentions: { parse: [] }
      });
    } else {
      const embed = new EmbedBuilder().setDescription(message);
      await channel.send({
        embeds: [embed],
        allowedMentions: { parse: [] }
      });
    }

    await interaction.reply({
      content: 'Mesaj basariyla gonderildi.',
      ephemeral: true
    });
  } catch (error) {
    console.error('Mesaj gonderilemedi:', error);
    const reply = {
      content: 'Mesaj gonderilemedi. Botun kanalda Mesaj Gonder ve Embed Baglantilari izinlerini kontrol et.',
      ephemeral: true
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply);
    } else {
      await interaction.reply(reply);
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
