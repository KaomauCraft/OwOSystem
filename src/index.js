require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const {
  Client, GatewayIntentBits, SlashCommandBuilder, ChannelType, EmbedBuilder,
  REST, Routes, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits
} = require('discord.js');

const DATA = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });
const GIVEAWAYS = path.join(DATA, 'giveaways.json');
const STATS = path.join(DATA, 'message-stats.json');
const TEMPLATES = path.join(DATA, 'giveaway-templates.json');
function read(file, fallback) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } }
function save(file, value) { fs.writeFileSync(file, JSON.stringify(value, null, 2)); }
const giveaways = read(GIVEAWAYS, {});
const stats = read(STATS, {});
const templates = read(TEMPLATES, {});
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages] });

function duration(value) {
  const s = String(value || '').trim();
  const stamp = s.match(/^<t:(\d{9,12})(?::[tTdDfFR])?>$/) || s.match(/^(\d{9,12})$/);
  if (stamp) return Number(stamp[1]) * 1000 > Date.now() ? Number(stamp[1]) * 1000 : null;
  const re = /(\d+)\s*(seconds?|secs?|saniye|s|minutes?|mins?|dakika|m|hours?|hrs?|saat|h|days?|gün|d|weeks?|hafta|w)/gi;
  let m, total = 0;
  while ((m = re.exec(s))) {
    const u = m[2].toLowerCase();
    total += Number(m[1]) * (/(week|hafta|w)/.test(u) ? 604800000 : /(day|gün|d)/.test(u) ? 86400000 : /(hour|hr|saat|h)/.test(u) ? 3600000 : /(minute|min|dakika|m)/.test(u) ? 60000 : 1000);
  }
  return total > 0 && total <= 31536000000 ? Date.now() + total : null;
}
function ids(s) { return (s || '').match(/\d{17,20}/g) || []; }
function extras(s) {
  const out = {};
  for (const p of (s || '').split(',')) {
    const m = p.trim().match(/<@&(\d{17,20})>\s+(\d+)/);
    if (m) out[m[1]] = Math.min(100, Number(m[2]));
  }
  return out;
}
function color(s, fallback) {
  const v = (s || '').replace('#', '');
  return /^[0-9a-f]{6}$/i.test(v) ? parseInt(v, 16) : fallback;
}
function embed(g) {
  const e = new EmbedBuilder().setColor(g.ended ? g.endColor : g.color)
    .setTitle(g.ended ? '🎉 Çekiliş sona erdi!' : '🎉 ÇEKİLİŞ!')
    .setDescription('**Ödül:** ' + g.prize +
      '\n**Düzenleyen:** <@' + g.hostId + '>' +
      '\n**Kazanan sayısı:** ' + g.winnerCount +
      '\n**Katılımcı:** ' + g.entries.length +
      '\n' + (g.ended ? '**Durum:** Tamamlandı' : '**Bitiş:** <t:' + Math.floor(g.endsAt / 1000) + ':R>'));
  if (g.image) e.setImage(g.image);
  if (g.thumbnail) e.setThumbnail(g.thumbnail);
  return e;
}
function buttons(g) {
  const rows = [new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('gw_join:' + g.id).setLabel('🎉 Katıl').setStyle(ButtonStyle.Success).setDisabled(g.ended),
    new ButtonBuilder().setCustomId('gw_leave:' + g.id).setLabel('Çekilişten ayrıl').setStyle(ButtonStyle.Secondary).setDisabled(g.ended),
    new ButtonBuilder().setCustomId('gw_list:' + g.id).setLabel('Katılımcıları gör').setStyle(ButtonStyle.Primary)
  )];
  if (g.ended && g.claimMs && g.winners && g.winners.length) {
    rows.push(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('gw_claim:' + g.id).setLabel('Ödülü talep et').setStyle(ButtonStyle.Success)
    ));
  }
  return rows;
}
function userStats(guildId, userId) { return stats[guildId]?.[userId] || { total: 0, messages: [] }; }
function countSince(s, ms) { return (s.messages || []).filter(t => t >= Date.now() - ms).length; }
async function eligible(i, g) {
  const m = await i.guild.members.fetch(i.user.id);
  if (g.bypassRoles.some(r => m.roles.cache.has(r))) return true;
  if (g.requiredRoles.some(r => !m.roles.cache.has(r))) return false;
  if (g.requiredBoosts && !m.premiumSince) return false;
  const pg = m.user.primaryGuild || m.user.clan;
  if (g.requireTag && !(pg && pg.identityGuildId === i.guildId)) return false;
  const s = userStats(i.guildId, i.user.id);
  return s.total >= g.requiredTotal && countSince(s, 86400000) >= g.requiredDaily &&
    countSince(s, 604800000) >= g.requiredWeekly && countSince(s, 2592000000) >= g.requiredMonthly &&
    Math.floor(s.total / 50) >= g.requiredLevel;
}
function choose(g, guild, excluded) {
  const weighted = [];
  for (const uid of g.entries) {
    if (excluded.includes(uid)) continue;
    let weight = 1;
    const m = guild.members.cache.get(uid);
    if (m) for (const rid of Object.keys(g.extraEntries)) if (m.roles.cache.has(rid)) weight += g.extraEntries[rid];
    for (let n = 0; n < weight; n++) weighted.push(uid);
  }
  const winners = [];
  while (weighted.length && winners.length < g.winnerCount) {
    const uid = weighted[Math.floor(Math.random() * weighted.length)];
    winners.push(uid);
    for (let x = weighted.length - 1; x >= 0; x--) if (weighted[x] === uid) weighted.splice(x, 1);
  }
  return winners;
}
async function refresh(g, guild) {
  const ch = await guild.channels.fetch(g.channelId).catch(() => null);
  const msg = ch && await ch.messages.fetch(g.messageId).catch(() => null);
  if (msg) await msg.edit({ embeds: [embed(g)], components: buttons(g) });
}
async function endGiveaway(g, guild) {
  if (g.ended) return;
  g.ended = true;
  g.winners = choose(g, guild, []);
  g.claimed = [];
  save(GIVEAWAYS, giveaways);
  await refresh(g, guild);
  const ch = await guild.channels.fetch(g.channelId).catch(() => null);
  if (ch) await ch.send({
    content: g.winners.length ? '🎉 Kazananlar: ' + g.winners.map(x => '<@' + x + '>').join(', ') + '\nÖdül: ' + g.prize : 'Katılımcı olmadığı için kazanan seçilemedi.',
    allowedMentions: { users: g.winners }
  });
  for (const uid of g.winners) {
    const member = await guild.members.fetch(uid).catch(() => null);
    if (!member) continue;
    for (const rid of g.winnerRoles) {
      const role = guild.roles.cache.get(rid);
      if (role && guild.members.me.permissions.has(PermissionFlagsBits.ManageRoles) && role.position < guild.members.me.roles.highest.position) await member.roles.add(role).catch(() => {});
    }
    if (g.dmMessage) await member.send(g.dmMessage.replaceAll('{prize}', g.prize)).catch(() => {});
  }
  if (g.claimMs && g.winners.length) {
    setTimeout(async () => {
      const unclaimed = g.winners.filter(x => !g.claimed.includes(x));
      if (!unclaimed.length) return;
      g.winners = choose(g, guild, g.claimed);
      g.claimed = [];
      save(GIVEAWAYS, giveaways);
      await refresh(g, guild);
      if (ch) await ch.send({ content: '⏰ Süresinde talep edilmeyen ödül için yeni kazanan: ' + (g.winners.map(x => '<@' + x + '>').join(', ') || 'Kazanan bulunamadı.'), allowedMentions: { users: g.winners } });
    }, g.claimMs);
  }
}
function addCreateOptions(sub) {
  sub.addStringOption(o => o.setName('süre').setDescription('Örn: 1 saat, 2 gün veya Discord zaman damgası').setRequired(true));
  sub.addIntegerOption(o => o.setName('kazanan-sayısı').setDescription('Kazanan sayısı').setMinValue(1).setMaxValue(50).setRequired(true));
  sub.addStringOption(o => o.setName('ödül').setDescription('Ödül').setMaxLength(200).setRequired(true));
  sub.addChannelOption(o => o.setName('kanal').setDescription('Çekiliş kanalı').addChannelTypes(ChannelType.GuildText).setRequired(true));
  sub.addStringOption(o => o.setName('şablon').setDescription('Kayıtlı şablon adı'));
  sub.addUserOption(o => o.setName('düzenleyen').setDescription('Düzenleyen kişi'));
  sub.addStringOption(o => o.setName('ekstra-haklar').setDescription('Rol başına ekstra katılım hakkı: @rol 5, @rol 10'));
  sub.addStringOption(o => o.setName('oluşturma-mesajı').setDescription('Oluşturulunca gönderilecek mesaj').setMaxLength(1500));
  sub.addStringOption(o => o.setName('kazanan-rolleri').setDescription('Kazananlara verilecek roller (ID veya etiket)'));
  sub.addStringOption(o => o.setName('ödül-talep-süresi').setDescription('Ödülü talep etme süresi, örn: 1 saat'));
  sub.addStringOption(o => o.setName('kazanan-dm-mesajı').setDescription('Kazananlara DM').setMaxLength(1500));
  sub.addStringOption(o => o.setName('resim').setDescription('Alt resim veya GIF bağlantısı'));
  sub.addStringOption(o => o.setName('küçük-resim').setDescription('Küçük resim bağlantısı'));
  sub.addStringOption(o => o.setName('gerekli-roller').setDescription('Katılmak için gerekli roller (ID veya etiket)'));
  sub.addIntegerOption(o => o.setName('boost-şartı').setDescription('Sunucuya takviye yapma şartı: 0 veya 1').setMinValue(0).setMaxValue(1));
  sub.addBooleanOption(o => o.setName('sunucu-etiketi-şartı').setDescription('Sunucu etiketi taşıma şartı'));
  sub.addIntegerOption(o => o.setName('gerekli-seviye').setDescription('Gerekli seviye (50 mesaj = 1 seviye)').setMinValue(0));
  sub.addIntegerOption(o => o.setName('günlük-mesaj-şartı').setDescription('Günlük mesaj şartı').setMinValue(0));
  sub.addIntegerOption(o => o.setName('haftalık-mesaj-şartı').setDescription('Haftalık mesaj şartı').setMinValue(0));
  sub.addIntegerOption(o => o.setName('aylık-mesaj-şartı').setDescription('Aylık mesaj şartı').setMinValue(0));
  sub.addIntegerOption(o => o.setName('toplam-mesaj-şartı').setDescription('Toplam mesaj şartı').setMinValue(0));
  sub.addStringOption(o => o.setName('şart-atlama-rolleri').setDescription('Çekiliş şartlarından muaf tutulacak roller'));
  sub.addStringOption(o => o.setName('renk').setDescription('Çekiliş devam ederken kullanılacak renk (HEX)'));
  sub.addStringOption(o => o.setName('bitiş-rengi').setDescription('Çekiliş bitince kullanılacak renk (HEX)'));
  return sub;
}
const giveaway = new SlashCommandBuilder().setName('çekiliş').setDescription('Çekiliş yönetimi')
  .addSubcommand(s => addCreateOptions(s.setName('oluştur').setDescription('Yeni çekiliş oluştur')))
  .addSubcommand(s => s.setName('bitir').setDescription('Çekilişi hemen bitir').addStringOption(o => o.setName('mesaj-id').setDescription('Çekiliş mesaj ID').setRequired(true)))
  .addSubcommand(s => s.setName('şablon-kaydet').setDescription('Mevcut çekiliş ayarlarını şablon olarak kaydet')
    .addStringOption(o => o.setName('isim').setDescription('Şablon adı').setRequired(true))
    .addStringOption(o => o.setName('mesaj-id').setDescription('Çekiliş mesaj ID').setRequired(true)));
const reroll = new SlashCommandBuilder().setName('çekilişi').setDescription('Çekiliş sonuçlarını yönet')
  .addSubcommand(s => s.setName('yeniden-çek').setDescription('Kazananları yeniden belirle').addStringOption(o => o.setName('mesaj-id').setDescription('Çekiliş mesaj ID').setRequired(true)));
const commands = [
  new SlashCommandBuilder().setName('botyaz').setDescription('Seçilen kanala normal mesaj gönder')
    .addChannelOption(o => o.setName('kanal').setDescription('Mesaj kanalı').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('mesaj').setDescription('Mesaj').setMaxLength(2000).setRequired(true)),
  new SlashCommandBuilder().setName('kutubotyaz').setDescription('Seçilen kanala kutulu mesaj gönder')
    .addChannelOption(o => o.setName('kanal').setDescription('Mesaj kanalı').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('mesaj').setDescription('Kutulu mesaj').setMaxLength(4000).setRequired(true)),
  giveaway, reroll
].map(x => x.toJSON());

client.once('ready', async () => {
  console.log('ChilSoftware hazır: ' + client.user.tag);
  try {
    const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('Slash komutları kaydedildi.');
  } catch (e) { console.error('Komut kaydı hatası:', e); }
  setInterval(async () => {
    for (const g of Object.values(giveaways)) {
      if (!g.ended && g.endsAt <= Date.now()) {
        const guild = client.guilds.cache.get(g.guildId);
        if (guild) await endGiveaway(g, guild).catch(console.error);
      }
    }
  }, 5000);
});

client.on('messageCreate', m => {
  if (!m.guild || m.author.bot) return;
  stats[m.guild.id] ||= {};
  stats[m.guild.id][m.author.id] ||= { total: 0, messages: [] };
  const s = stats[m.guild.id][m.author.id];
  s.total++;
  s.messages.push(Date.now());
  s.messages = s.messages.filter(t => t >= Date.now() - 31 * 86400000);
  save(STATS, stats);
});

client.on('interactionCreate', async i => {
  try {
    if (i.isChatInputCommand()) {
      if (i.commandName === 'botyaz' || i.commandName === 'kutubotyaz') {
        const ch = i.options.getChannel('kanal', true);
        const msg = i.options.getString('mesaj', true);
        if (i.commandName === 'botyaz') await ch.send({ content: msg, allowedMentions: { parse: [] } });
        else await ch.send({ embeds: [new EmbedBuilder().setDescription(msg)], allowedMentions: { parse: [] } });
        return i.reply({ content: 'Mesaj gönderildi.', ephemeral: true });
      }
      if (i.commandName === 'çekiliş') {
        const sub = i.options.getSubcommand();
        if (sub === 'şablon-kaydet') {
          const g = Object.values(giveaways).find(x => x.messageId === i.options.getString('mesaj-id') && x.guildId === i.guildId);
          if (!g) return i.reply({ content: 'Çekiliş bulunamadı.', ephemeral: true });
          const name = i.options.getString('isim').toLowerCase();
          const copy = { ...g };
          delete copy.id; delete copy.guildId; delete copy.channelId; delete copy.messageId; delete copy.entries; delete copy.winners; delete copy.claimed; delete copy.ended; delete copy.endsAt; delete copy.hostId;
          templates[name] = copy; save(TEMPLATES, templates);
          return i.reply({ content: 'Şablon kaydedildi: ' + name, ephemeral: true });
        }
        if (sub === 'bitir') {
          const g = Object.values(giveaways).find(x => x.messageId === i.options.getString('mesaj-id') && x.guildId === i.guildId);
          if (!g) return i.reply({ content: 'Çekiliş bulunamadı.', ephemeral: true });
          if (g.ended) return i.reply({ content: 'Bu çekiliş zaten bitmiş.', ephemeral: true });
          await i.deferReply({ ephemeral: true });
          await endGiveaway(g, i.guild);
          return i.editReply('Çekiliş bitirildi.');
        }
        if (sub === 'oluştur') {
          const endsAt = duration(i.options.getString('süre'));
          if (!endsAt) return i.reply({ content: 'Geçerli süre gir: 1 saat, 2 gün veya gelecekteki Discord zaman damgası.', ephemeral: true });
          const channel = i.options.getChannel('kanal');
          const image = i.options.getString('resim');
          const thumbnail = i.options.getString('küçük-resim');
          if ([image, thumbnail].filter(Boolean).some(x => !/^https?:\/\/\S+$/i.test(x))) return i.reply({ content: 'Resim bağlantısı http:// veya https:// ile başlamalı.', ephemeral: true });
          const host = i.options.getUser('düzenleyen') || i.user;
          const claimRaw = i.options.getString('ödül-talep-süresi');
          const claimEnd = claimRaw ? duration(claimRaw) : null;
          if (claimRaw && !claimEnd) return i.reply({ content: 'Ödül talep süresi geçersiz.', ephemeral: true });
          const g = {
            id: i.guildId + '-' + Date.now(), guildId: i.guildId, channelId: channel.id, messageId: null,
            prize: i.options.getString('ödül'), winnerCount: i.options.getInteger('kazanan-sayısı'), hostId: host.id,
            endsAt, entries: [], winners: [], claimed: [], ended: false, claimMs: claimEnd ? claimEnd - Date.now() : 0,
            extraEntries: extras(i.options.getString('ekstra-haklar')),
            createMessage: i.options.getString('oluşturma-mesajı') || '',
            winnerRoles: ids(i.options.getString('kazanan-rolleri')),
            dmMessage: i.options.getString('kazanan-dm-mesajı') || '',
            image, thumbnail, requiredRoles: ids(i.options.getString('gerekli-roller')),
            requiredBoosts: i.options.getInteger('boost-şartı') || 0,
            requireTag: i.options.getBoolean('sunucu-etiketi-şartı') || false,
            requiredLevel: i.options.getInteger('gerekli-seviye') || 0,
            requiredDaily: i.options.getInteger('günlük-mesaj-şartı') || 0,
            requiredWeekly: i.options.getInteger('haftalık-mesaj-şartı') || 0,
            requiredMonthly: i.options.getInteger('aylık-mesaj-şartı') || 0,
            requiredTotal: i.options.getInteger('toplam-mesaj-şartı') || 0,
            bypassRoles: ids(i.options.getString('şart-atlama-rolleri')),
            color: color(i.options.getString('renk'), 0x5865F2),
            endColor: color(i.options.getString('bitiş-rengi'), 0x2ECC71)
          };
          const templateName = i.options.getString('şablon');
          if (templateName) {
            const t = templates[templateName.toLowerCase()];
            if (!t) return i.reply({ content: 'Şablon bulunamadı. Önce /çekiliş şablon-kaydet kullan.', ephemeral: true });
            Object.assign(g, t, { id: g.id, guildId: g.guildId, channelId: g.channelId, prize: g.prize, winnerCount: g.winnerCount, hostId: g.hostId, endsAt: g.endsAt, entries: [], winners: [], claimed: [], ended: false, messageId: null });
          }
          giveaways[g.id] = g;
          const msg = await channel.send({ content: g.createMessage || undefined, embeds: [embed(g)], components: buttons(g) });
          g.messageId = msg.id; save(GIVEAWAYS, giveaways);
          return i.reply({ content: 'Çekiliş oluşturuldu: ' + msg.url, ephemeral: true });
        }
      }
      if (i.commandName === 'çekilişi') {
        const g = Object.values(giveaways).find(x => x.messageId === i.options.getString('mesaj-id') && x.guildId === i.guildId);
        if (!g) return i.reply({ content: 'Çekiliş bulunamadı.', ephemeral: true });
        if (!g.ended) return i.reply({ content: 'Önce çekilişi bitir.', ephemeral: true });
        g.ended = false;
        await endGiveaway(g, i.guild);
        return i.reply({ content: 'Kazananlar yeniden çekildi.', ephemeral: true });
      }
    }
    if (i.isButton()) {
      const parts = i.customId.split(':');
      const action = parts[0], g = giveaways[parts[1]];
      if (!g) return i.reply({ content: 'Çekiliş bulunamadı.', ephemeral: true });
      if (action === 'gw_list') {
        const list = g.entries.slice(0, 50).map((id, n) => (n + 1) + '. <@' + id + '>').join('\n') || 'Henüz katılan yok.';
        return i.reply({ content: '**Katılımcılar (' + g.entries.length + '):**\n' + list + (g.entries.length > 50 ? '\n... diğerleri' : ''), ephemeral: true, allowedMentions: { parse: [] } });
      }
      if (action === 'gw_claim') {
        if (!g.ended || !g.winners.includes(i.user.id)) return i.reply({ content: 'Bu ödülü talep etme hakkın yok.', ephemeral: true });
        if (g.claimed.includes(i.user.id)) return i.reply({ content: 'Ödülünü zaten talep ettin.', ephemeral: true });
        g.claimed.push(i.user.id); save(GIVEAWAYS, giveaways);
        return i.reply({ content: 'Ödül talebin alındı!', ephemeral: true });
      }
      if (g.ended) return i.reply({ content: 'Bu çekiliş sona ermiş.', ephemeral: true });
      if (action === 'gw_join') {
        if (g.entries.includes(i.user.id)) return i.reply({ content: 'Zaten katılmışsın.', ephemeral: true });
        if (!(await eligible(i, g))) return i.reply({ content: 'Çekiliş şartlarını karşılamıyorsun.', ephemeral: true });
        g.entries.push(i.user.id); save(GIVEAWAYS, giveaways);
        await i.reply({ content: 'Çekilişe katıldın! Bol şans.', ephemeral: true });
        return refresh(g, i.guild);
      }
      if (action === 'gw_leave') {
        if (!g.entries.includes(i.user.id)) return i.reply({ content: 'Katılımcı değilsin.', ephemeral: true });
        g.entries = g.entries.filter(x => x !== i.user.id); save(GIVEAWAYS, giveaways);
        await i.reply({ content: 'Çekilişten ayrıldın.', ephemeral: true });
        return refresh(g, i.guild);
      }
    }
  } catch (e) {
    console.error(e);
    const msg = { content: 'İşlem sırasında hata oluştu. Bot izinlerini ve konsol kayıtlarını kontrol et.', ephemeral: true };
    if (i.isRepliable()) {
      if (i.replied || i.deferred) await i.followUp(msg).catch(() => {});
      else await i.reply(msg).catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
