require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const config = require('./config');
const features = require('./features');
const {
  Client, GatewayIntentBits, SlashCommandBuilder, ChannelType, EmbedBuilder,
  REST, Routes, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits,
  ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, ChannelSelectMenuBuilder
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

const WELCOME_FILE = path.join(DATA, 'welcome-settings.json');
const welcomeSettings = read(WELCOME_FILE, {});
const panelTargets = new Map();
function defaultGreeting(type = 'welcome') {
  return { enabled: true, channelId: null,
    title: type === 'goodbye' ? '# Aramızdan Biri Ayrıldı!' : '# Sunucumuza Yeni Biri Katıldı!',
    message: type === 'goodbye' ? '## {username} sunucumuzdan ayrıldı. Seni özleyeceğiz!' : '## Merhaba {user_mention}! Sunucumuza katıldığın için teşekkürler.',
    mode: 'both', background: '', links: [], accentColor: 0x5865F2,
    fontColor: '#FFFFFF', border: true, animation: true, pingDelete: false };
}
function greetingConfig(guildId, type) {
  welcomeSettings[guildId] ||= {};
  welcomeSettings[guildId][type] ||= defaultGreeting(type);
  return welcomeSettings[guildId][type];
}
function saveGreetings() { save(WELCOME_FILE, welcomeSettings); }
function greetingText(value, member) {
  return String(value || '').replaceAll('{user_mention}', '<@' + member.id + '>')
    .replaceAll('{username}', member.user.username)
    .replaceAll('{user_tag}', member.user.tag || member.user.username)
    .replaceAll('{user_id}', member.id).replaceAll('{server_name}', member.guild.name)
    .replaceAll('{member_count}', String(member.guild.memberCount));
}
function greetingEmbed(cfg, member, type) {
  const e = new EmbedBuilder().setColor(cfg.border ? cfg.accentColor : 0x2B2D31);
  if (cfg.mode !== 'image') {
    e.setTitle(greetingText(cfg.title, member).replace(/^#+\s*/, ''));
    e.setDescription(greetingText(cfg.message, member));
  }
  if ((cfg.mode === 'image' || cfg.mode === 'both') && cfg.background && (cfg.animation || !/\.(gif|apng)(?:[?#]|$)/i.test(cfg.background))) e.setImage(cfg.background);
  if (cfg.mode === 'image' && !cfg.background) e.setDescription('Görsel arka plan ayarlanmamış.');
  e.setFooter({ text: type === 'welcome' ? 'Aramıza hoş geldin!' : 'Görüşmek üzere!' });
  return e;
}
async function createWelcomeImage(member, type = 'welcome', currentMemberCount = member.guild.memberCount) {
  const canvas = createCanvas(1280, 720);
  const ctx = canvas.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 1280, 720);
  bg.addColorStop(0, '#202832'); bg.addColorStop(1, '#05080d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 24; i++) {
    const x = (i * 197) % 1380 - 50, y = (i * 113) % 800 - 40;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 170, y + 20); ctx.lineTo(x + 80, y + 150); ctx.closePath();
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.025)' : 'rgba(0,190,255,0.035)'; ctx.fill();
  }
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, 1264, 704);
  const avatar = await loadImage(member.user.displayAvatarURL({ extension: 'png', size: 256 }));
  ctx.save(); ctx.beginPath(); ctx.arc(245, 360, 142, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  ctx.drawImage(avatar, 103, 218, 284, 284); ctx.restore();
  ctx.beginPath(); ctx.arc(245, 360, 150, 0, Math.PI * 2); ctx.strokeStyle = '#13d8ef'; ctx.lineWidth = 8; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = '48px sans-serif'; ctx.fillText(type === 'goodbye' ? 'GÖRÜŞÜRÜZ' : 'HOŞ GELDİN', 465, 270);
  ctx.fillStyle = '#13d8ef'; ctx.fillRect(465, 292, 225, 7);
  let name = member.user.globalName || member.user.username;
  if (name.length > 18) name = name.slice(0, 17) + '…';
  let size = 88; ctx.font = 'bold ' + size + 'px sans-serif';
  while (ctx.measureText(name).width > 750 && size > 42) { size -= 4; ctx.font = 'bold ' + size + 'px sans-serif'; }
  ctx.fillStyle = '#ffffff'; ctx.fillText(name, 465, 420);
  ctx.fillStyle = '#d7e2ea'; ctx.font = '34px sans-serif';
  ctx.fillText(member.guild.name.slice(0, 28) + ' • Üye #' + currentMemberCount, 465, 505);
  return { attachment: await canvas.encode('png'), name: 'welcome.png' };
}
function greetingLinks(cfg) {
  if (!cfg.links || !cfg.links.length) return [];
  return [new ActionRowBuilder().addComponents(...cfg.links.slice(0, 5).map(x =>
    new ButtonBuilder().setLabel(x.label.slice(0, 80)).setStyle(ButtonStyle.Link).setURL(x.url)))];
}
async function sendGreeting(member, type, preview = false) {
  const cfg = greetingConfig(member.guild.id, type);
  if (!cfg.enabled && !preview) return null;
  if (!cfg.channelId) return null;
  const channel = await member.guild.channels.fetch(cfg.channelId).catch(() => null);
  if (!channel || !channel.isTextBased()) return null;
  // Discord.js üyeyi önbellekten çıkardıktan sonra guildMemberRemove olayını yayınlar;
  // bu nedenle memberCount ayrılan üyeyi zaten hesaba katmaz.
  const currentMemberCount = Math.max(0, member.guild.memberCount);
  const embed = greetingEmbed(cfg, member, type).setDescription(
    (greetingEmbed(cfg, member, type).data.description || '').replace(/\{member_count\}/g, String(currentMemberCount))
  );
  const files = [];
  if (cfg.mode !== 'text' && !cfg.background) {
    const image = await createWelcomeImage(member, type, currentMemberCount);
    files.push(image);
    embed.setImage('attachment://welcome.png');
  }
  const sent = await channel.send({
    content: cfg.pingDelete ? '<@' + member.id + '>' : undefined,
    embeds: [embed], files, components: greetingLinks(cfg),
    allowedMentions: cfg.pingDelete ? { users: [member.id] } : { parse: [] }
  });
  if (cfg.pingDelete && !preview) setTimeout(() => sent.delete().catch(() => {}), 10000);
  return sent;
}
function panelRows(type = 'welcome') {
  const b = (id, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId('ws_btn:' + type + ':' + id).setLabel(label).setStyle(style);
  return [
    new ActionRowBuilder().addComponents(b('channel','📢 Kanalı Ayarla'),b('disable','🔄 Devre Dışı Bırak'),b('test','🧪 Mesajı Test Et',ButtonStyle.Success),b('view','👁️ Yapılandırmayı Gör')),
    new ActionRowBuilder().addComponents(b('edit','✏️ Mesajı Düzenle'),b('background','🖼️ Arka Plan'),b('placeholders','📋 Yer Tutucular'),b('reset','🔄 Tümünü Sıfırla',ButtonStyle.Danger)),
    new ActionRowBuilder().addComponents(b('add_link','➕ Bağlantı Ekle'),b('remove_link','➖ Bağlantı Kaldır'),b('view_links','🔗 Bağlantıları Gör'),b('accent','🎨 Vurgu Rengi')),
    new ActionRowBuilder().addComponents(b('font','🎨 Yazı Rengi'),b('border','⬜ Kenarlık Ayarları'),b('animation','🎬 Animasyonu Aç/Kapat'),b('ping_delete','📌 Etiketle ve Sil'))
  ];
}
function panelTarget(i) { return panelTargets.get(i.guildId + ':' + i.user.id) || 'welcome'; }
function targetName(t) { return t === 'welcome' ? 'Hoş Geldin' : 'Görüşürüz'; }
function panelEmbed(t) {
  return new EmbedBuilder().setColor(0x5865F2).setTitle('ChilSoftware • Karşılama Ayarları')
    .setDescription('**Düzenlenen bölüm:** ' + targetName(t) +
      '\nAşağıdaki butonlarla ' + targetName(t).toLowerCase() + ' mesajını ayarlayabilirsin.' +
      '\n\n**Temel Kurulum** • Kanal, etkinleştirme ve test' +
      '\n**Özelleştirme** • Başlık, mesaj ve arka plan' +
      '\n**Ekstralar** • Bağlantılar ve renkler' +
      '\n**Gelişmiş Ayarlar** • Kenarlık, animasyon ve etiketleme');
}
function editGreetingModal(type, cfg) {
  return new ModalBuilder().setCustomId('ws_edit_modal:' + type).setTitle(targetName(type) + ' Mesajını Düzenle')
    .addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Başlık').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(200).setValue(cfg.title || '')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('message').setLabel('Mesaj').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1800).setValue(cfg.message || ''))
    );
}

const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages] });
features.init(client);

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
  ...features.commands,
  new SlashCommandBuilder().setName('botyaz').setDescription('Seçilen kanala normal mesaj gönder')
    .addChannelOption(o => o.setName('kanal').setDescription('Mesaj kanalı').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('mesaj').setDescription('Mesaj').setMaxLength(2000).setRequired(true)),
  new SlashCommandBuilder().setName('kutubotyaz').setDescription('Seçilen kanala kutulu mesaj gönder')
    .addChannelOption(o => o.setName('kanal').setDescription('Mesaj kanalı').addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName('mesaj').setDescription('Kutulu mesaj').setMaxLength(4000).setRequired(true)),
  new SlashCommandBuilder().setName('karşılama-kurulum').setDescription('Hoş geldin ve görüşürüz sistemini ayarla').setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  giveaway, reroll
].map(x => typeof x.toJSON === 'function' ? x.toJSON() : x);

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

client.on('guildMemberAdd', async member => {
  const roleIds = member.user.bot
    ? [config.roles.bot, config.roles.botSecondary]
    : [config.roles.member];

  // Her rol ayrı denenir; ilk roldeki hata ikinci rolün denenmesini engellemez.
  for (const roleId of roleIds) {
    try {
      const role = await member.guild.roles.fetch(roleId).catch(() => null);
      if (!role) {
        console.error(`Sunucu rolü bulunamadı veya bota görünmüyor (${roleId}).`);
        continue;
      }
      await member.roles.add(role, 'Sunucuya katılan kullanıcı türüne göre otomatik rol');
      console.log(`Otomatik rol verildi: ${role.name} (${role.id}) → ${member.user.tag}`);
    } catch (error) {
      console.error(`Rol verilemedi (${roleId}) → ${member.user.tag}:`, error);
    }
  }

  sendGreeting(member, 'welcome').catch(console.error);
});
client.on('guildMemberRemove', member => sendGreeting(member, 'goodbye').catch(console.error));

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
    if (await features.handle(client, i)) return;
    if (i.isChatInputCommand()) {
      if (i.commandName === 'karşılama-kurulum' || i.commandName === 'greet') {
        if (!config.admins.includes(i.user.id) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'Bu komut için yönetici yetkin yok.', ephemeral: true });
        panelTargets.set(i.guildId + ':' + i.user.id, 'welcome');
        const menu = new StringSelectMenuBuilder().setCustomId('ws_target').setPlaceholder('Hangi mesajı ayarlayacaksın?').addOptions({label:'Hoş Geldin Mesajı',value:'welcome',emoji:'👋'},{label:'Görüşürüz Mesajı',value:'goodbye',emoji:'🚪'});
        return i.reply({embeds:[panelEmbed('welcome')],components:[new ActionRowBuilder().addComponents(menu),...panelRows('welcome')],ephemeral:true});
      }
      if (i.commandName === 'ungreet') {
        if (!config.admins.includes(i.user.id) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'Bu komut için yönetici yetkin yok.', ephemeral: true });
        welcomeSettings[i.guildId] ||= {};
        for (const type of ['welcome', 'goodbye']) {
          const cfg = greetingConfig(i.guildId, type);
          cfg.enabled = false;
        }
        saveGreetings();
        return i.reply({ content: 'Hoş geldin ve görüşürüz sistemleri kapatıldı.', ephemeral: true });
      }
      if (i.commandName === 'botyaz' || i.commandName === 'kutubotyaz') {
        if (!config.admins.includes(i.user.id) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'Bu komut için yönetici yetkin yok.', ephemeral: true });
        const ch = i.options.getChannel('kanal', true);
        const msg = i.options.getString('mesaj', true);
        if (i.commandName === 'botyaz') await ch.send({ content: msg, allowedMentions: { parse: [] } });
        else await ch.send({ embeds: [new EmbedBuilder().setDescription(msg)], allowedMentions: { parse: [] } });
        return i.reply({ content: 'Mesaj gönderildi.', ephemeral: true });
      }
      if (i.commandName === 'çekiliş') {
        if (!config.admins.includes(i.user.id) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'Bu komut için yönetici yetkin yok.', ephemeral: true });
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
        if (!config.admins.includes(i.user.id) && !i.memberPermissions?.has(PermissionFlagsBits.Administrator)) return i.reply({ content: 'Bu komut için yönetici yetkin yok.', ephemeral: true });
        const g = Object.values(giveaways).find(x => x.messageId === i.options.getString('mesaj-id') && x.guildId === i.guildId);
        if (!g) return i.reply({ content: 'Çekiliş bulunamadı.', ephemeral: true });
        if (!g.ended) return i.reply({ content: 'Önce çekilişi bitir.', ephemeral: true });
        g.ended = false;
        await endGiveaway(g, i.guild);
        return i.reply({ content: 'Kazananlar yeniden çekildi.', ephemeral: true });
      }
    }
    if (i.isButton() && i.customId.startsWith('gw_')) {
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

    if (i.isStringSelectMenu() && i.customId === 'ws_target') {
      const t = i.values[0];
      if (!['welcome', 'goodbye'].includes(t)) return i.reply({ content: 'Geçersiz mesaj türü.', ephemeral: true });
      const menu = new StringSelectMenuBuilder().setCustomId('ws_target').setPlaceholder('Hangi mesajı ayarlayacaksın?').addOptions({ label: 'Hoş Geldin Mesajı', value: 'welcome', emoji: '👋', default: t === 'welcome' }, { label: 'Görüşürüz Mesajı', value: 'goodbye', emoji: '🚪', default: t === 'goodbye' });
      return i.update({ embeds: [panelEmbed(t)], components: [new ActionRowBuilder().addComponents(menu), ...panelRows(t)] });
    }
    if (i.isButton() && i.customId.startsWith('ws_btn:')) {
      const [, t, a] = i.customId.split(':');
      if (!['welcome', 'goodbye'].includes(t)) return i.reply({ content: 'Panelin mesaj türü tanınmadı. /karşılama-kurulum komutunu yeniden aç.', ephemeral: true });
      const cfg = greetingConfig(i.guildId, t);
      if(a==='channel'){const m=new ChannelSelectMenuBuilder().setCustomId('ws_channel:'+t).setPlaceholder('Mesajın gönderileceği kanalı seç').setChannelTypes(ChannelType.GuildText);return i.reply({content:targetName(t)+' mesajı için kanal seç:',components:[new ActionRowBuilder().addComponents(m)],ephemeral:true});}
      if(a==='disable'){cfg.enabled=!cfg.enabled;saveGreetings();return i.reply({content:targetName(t)+' sistemi '+(cfg.enabled?'etkinleştirildi.':'devre dışı bırakıldı.'),ephemeral:true});}
      if(a==='test'){if(!cfg.channelId)return i.reply({content:'Önce mesaj kanalını ayarla.',ephemeral:true});await i.deferReply({ephemeral:true});const testMember=await i.guild.members.fetch(i.user.id);const sent=await sendGreeting(testMember,t,true);return i.editReply(sent?'Test mesajı gönderildi: '+sent.url:'Kanal bulunamadı veya bota mesaj gönderme izni verilmemiş.');}
      if(a==='view'){const lines=['**Durum:** '+(cfg.enabled?'Açık':'Kapalı'),'**Kanal:** '+(cfg.channelId?'<#'+cfg.channelId+'>':'Ayarlanmadı'),'**Başlık:** '+cfg.title,'**Mesaj:** '+cfg.message,'**Görüntüleme:** '+({both:'İkisi de (Görsel + Metin)',image:'Yalnızca görsel',text:'Yalnızca metin'}[cfg.mode]||'İkisi de'),'**Arka plan:** '+(cfg.background||'Yok'),'**Bağlantı sayısı:** '+cfg.links.length,'**Etiketle ve sil:** '+(cfg.pingDelete?'Açık (10 saniye)':'Kapalı'),'**Kenarlık:** '+(cfg.border?'Açık':'Kapalı'),'**Animasyon tercihi:** '+(cfg.animation?'Açık':'Kapalı'),'**Vurgu rengi:** #'+Number(cfg.accentColor).toString(16).padStart(6,'0').toUpperCase(),'**Yazı rengi tercihi:** '+cfg.fontColor];return i.reply({content:lines.join('\n'),ephemeral:true});}
      if(a==='edit')return i.showModal(editGreetingModal(t,cfg));
      if(a==='background'){const m=new ModalBuilder().setCustomId('ws_bg_modal:'+t).setTitle('Arka Plan Ayarla').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('url').setLabel('Görsel bağlantısı (boş bırakırsan kaldırılır)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(500).setValue(cfg.background||'')));return i.showModal(m);}
      if(a==='placeholders')return i.reply({content:'**Kullanabileceğin yer tutucular:**\n{user_mention} – Üyeyi etiketler\n{username} – Kullanıcı adı\n{user_tag} – Kullanıcı etiketi\n{user_id} – Kullanıcı ID\n{server_name} – Sunucu adı\n{member_count} – Üye sayısı',ephemeral:true});
      if(a==='reset'){welcomeSettings[i.guildId][t]=defaultGreeting(t);saveGreetings();return i.reply({content:targetName(t)+' ayarları varsayılana döndürüldü. Kanalı yeniden seçmelisin.',ephemeral:true});}
      if(a==='add_link'){if(cfg.links.length>=5)return i.reply({content:'En fazla 5 bağlantı ekleyebilirsin.',ephemeral:true});const m=new ModalBuilder().setCustomId('ws_link_modal:'+t).setTitle('Bağlantı Ekle').addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('label').setLabel('Buton adı').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80)),new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('url').setLabel('Bağlantı (https://...)').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(500)));return i.showModal(m);}
      if(a==='remove_link'){if(!cfg.links.length)return i.reply({content:'Kaldırılacak bağlantı yok.',ephemeral:true});const m=new StringSelectMenuBuilder().setCustomId('ws_remove_link:'+t).setPlaceholder('Kaldırılacak bağlantıyı seç').addOptions(cfg.links.map((x,n)=>({label:x.label.slice(0,100),value:String(n)})));return i.reply({content:'Hangi bağlantıyı kaldırayım?',components:[new ActionRowBuilder().addComponents(m)],ephemeral:true});}
      if(a==='view_links')return i.reply({content:cfg.links.length?cfg.links.map((x,n)=>(n+1)+'. **'+x.label+'** — '+x.url).join('\n'):'Henüz bağlantı eklenmemiş.',ephemeral:true});
    if (i.isModalSubmit() && (
      i.customId.startsWith('ws_accent_modal:') ||
      i.customId.startsWith('ws_font_modal:')
    )) {
      const ac = i.customId.startsWith('ws_accent_modal:');
      const t = i.customId.split(':')[1];
      const cfg = greetingConfig(i.guildId, t);
      const raw = i.fields.getTextInputValue('color').trim();
      if (!/^#?[0-9a-f]{6}$/i.test(raw)) {
        return i.reply({ content: 'Geçerli bir HEX renk gir. Örnek: #5865F2', ephemeral: true });
      }
      if (ac) cfg.accentColor = parseInt(raw.replace('#', ''), 16);
      else cfg.fontColor = raw.startsWith('#') ? raw : '#' + raw;
      saveGreetings();
      return i.reply({ content: (ac ? 'Vurgu rengi' : 'Yazı rengi tercihi') + ' kaydedildi.', ephemeral: true });
    }
      if(a==='border'){cfg.border=!cfg.border;saveGreetings();return i.reply({content:'Kenarlık '+(cfg.border?'açıldı.':'kapatıldı.'),ephemeral:true});}
      if(a==='animation'){cfg.animation=!cfg.animation;saveGreetings();return i.reply({content:'Animasyon '+(cfg.animation?'etkinleştirildi.':'devre dışı bırakıldı.')+'. Devre dışıyken GIF/APNG arka planları gösterilmez.',ephemeral:true});}
      if(a==='ping_delete'){cfg.pingDelete=!cfg.pingDelete;saveGreetings();return i.reply({content:'Etiketle ve sil '+(cfg.pingDelete?'açıldı. Mesaj 10 saniye sonra silinir.':'kapatıldı.'),ephemeral:true});}
    }
    if (i.isChannelSelectMenu() && i.customId.startsWith('ws_channel:')) {
      const t = i.customId.split(':')[1];
      if (!['welcome', 'goodbye'].includes(t)) return i.reply({ content: 'Geçersiz mesaj türü.', ephemeral: true });
      const cfg = greetingConfig(i.guildId, t);
      const selected = await i.guild.channels.fetch(i.values[0]).catch(() => null);
      if (!selected || selected.type !== ChannelType.GuildText) return i.reply({ content: 'Lütfen geçerli bir yazı kanalı seç.', ephemeral: true });
      cfg.channelId = selected.id;
      saveGreetings();
      return i.update({ content: targetName(t) + ' mesaj kanalı <#' + cfg.channelId + '> olarak kaydedildi.', components: [] });
    }
    if(i.isStringSelectMenu()&&i.customId.startsWith('ws_remove_link:')){const t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t),n=Number(i.values[0]);if(!Number.isInteger(n)||!cfg.links[n])return i.update({content:'Bağlantı bulunamadı.',components:[]});const x=cfg.links.splice(n,1)[0];saveGreetings();return i.update({content:'Bağlantı kaldırıldı: '+x.label,components:[]});}
    if(i.isModalSubmit()&&i.customId.startsWith('ws_edit_modal:')){const t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t);cfg.title=i.fields.getTextInputValue('title');cfg.message=i.fields.getTextInputValue('message');saveGreetings();const m=new StringSelectMenuBuilder().setCustomId('ws_mode:'+t).setPlaceholder('Görüntüleme modunu seç').addOptions({label:'İkisi de (Görsel + Metin)',value:'both',emoji:'🖼️'},{label:'Yalnızca görsel',value:'image',emoji:'🌄'},{label:'Yalnızca metin',value:'text',emoji:'📝'});return i.reply({content:'Başlık ve mesaj kaydedildi. Görüntüleme modunu seç:',components:[new ActionRowBuilder().addComponents(m)],ephemeral:true});}
    if(i.isStringSelectMenu()&&i.customId.startsWith('ws_mode:')){const t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t);cfg.mode=i.values[0];saveGreetings();return i.update({content:'Görüntüleme modu kaydedildi.',components:[]});}
    if(i.isModalSubmit()&&i.customId.startsWith('ws_bg_modal:')){const t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t),url=i.fields.getTextInputValue('url').trim();if(url&&!/^https?:\/\/\S+$/i.test(url))return i.reply({content:'Görsel bağlantısı http:// veya https:// ile başlamalı.',ephemeral:true});cfg.background=url;saveGreetings();return i.reply({content:url?'Arka plan kaydedildi.':'Arka plan kaldırıldı.',ephemeral:true});}
    if(i.isModalSubmit()&&i.customId.startsWith('ws_link_modal:')){const t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t),label=i.fields.getTextInputValue('label').trim(),url=i.fields.getTextInputValue('url').trim();if(!/^https?:\/\/\S+$/i.test(url))return i.reply({content:'Bağlantı http:// veya https:// ile başlamalı.',ephemeral:true});if(cfg.links.length>=5)return i.reply({content:'En fazla 5 bağlantı ekleyebilirsin.',ephemeral:true});cfg.links.push({label,url});saveGreetings();return i.reply({content:'Bağlantı eklendi: '+label,ephemeral:true});}
    if(i.isModalSubmit()&&(i.customId.startsWith('ws_accent_modal:')||i.customId.startsWith('ws_font_modal:'))){const ac=i.customId.startsWith('ws_accent_modal:'),t=i.customId.split(':')[1],cfg=greetingConfig(i.guildId,t),raw=i.fields.getTextInputValue('color').trim();if(!/^#?[0-9a-f]{6}$/i.test(raw))return i.reply({content:'Geçerli bir HEX renk gir. Örnek: #5865F2',ephemeral:true});if(ac)cfg.accentColor=parseInt(raw.replace('#',''),16);else cfg.fontColor=raw.startsWith('#')?raw:'#'+raw;saveGreetings();return i.reply({content:(ac?'Vurgu rengi':'Yazı rengi tercihi')+' kaydedildi.',ephemeral:true});}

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
