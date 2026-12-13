const fs=require('node:fs'),path=require('node:path');
const D=require('discord.js'),config=require('./config');
const {SlashCommandBuilder,PermissionFlagsBits:P,ChannelType:T,EmbedBuilder:E,ActionRowBuilder:R,ButtonBuilder:B,ButtonStyle:S,ModalBuilder:M,TextInputBuilder:I,TextInputStyle:IS}=D;
const dir=path.join(__dirname,'..','data');if(!fs.existsSync(dir))fs.mkdirSync(dir,{recursive:true});
const read=(n,d)=>{try{return JSON.parse(fs.readFileSync(path.join(dir,n),'utf8'))}catch{return d}},save=(n,v)=>fs.writeFileSync(path.join(dir,n),JSON.stringify(v,null,2));
const admins=new Set(config.admins||[]),afk=new Map(),snipe=new Map();
const warnings=read('warnings.json',{}),products=read('products.json',{}),tickets=read('tickets.json',{}),polls=read('polls.json',{}),giveaways=read('feature-giveaways.json',{}),apps=read('applications.json',[]);
const allowed=i=>admins.has(i.user.id)||i.memberPermissions?.has(P.Administrator);
async function admin(i){if(allowed(i))return true;await i.reply({content:'Bu komut için yönetici yetkin yok.',ephemeral:true});return false}
const c=(n,d)=>new SlashCommandBuilder().setName(n).setDescription(d);
const u=b=>b.addUserOption(o=>o.setName('üye').setDescription('Sunucu üyesi').setRequired(true));
const st=(b,n,d,r=true,max=1000)=>b.addStringOption(o=>o.setName(n).setDescription(d).setRequired(r).setMaxLength(max));
const ch=b=>b.addChannelOption(o=>o.setName('kanal').setDescription('Yazı kanalı').addChannelTypes(T.GuildText).setRequired(true));
const commands=[
 c('afk','AFK moduna geç').addStringOption(o=>o.setName('sebep').setDescription('AFK sebebi').setMaxLength(200)),
 u(c('ban','Üyeyi sunucudan yasakla')).addStringOption(o=>o.setName('sebep').setDescription('Sebep').setMaxLength(500)),
 ch(st(c('bot-mesaj','Bot ağzından duyuru gönder'),'mesaj','Gönderilecek metin',true,2000)),
 u(c('cikar','Ticket kanalından üye çıkar')),
 c('degerlendirme','Değerlendirme paneli gönder'),
 c('dm-duyuru','DM duyurusunu yalnızca izin rolüne gönder').addRoleOption(o=>o.setName('izin-rolü').setDescription('DM almayı kabul etmiş üyelerin rolü').setRequired(true)).addStringOption(o=>o.setName('mesaj').setDescription('Duyuru metni').setRequired(true).setMaxLength(1500)),
 u(c('ekle','Ticket kanalına üye ekle')),
 c('greet','Karşılama ayar panelini aç'),
 c('kapat','Ticket kanalını kapat'),
 u(c('kick','Üyeyi sunucudan at')).addStringOption(o=>o.setName('sebep').setDescription('Sebep').setMaxLength(500)),
 c('lock','Kanalı kilitle'),c('mod-alim','Yetkili alım panelini gönder'),
 u(c('mute','Üyeye zaman aşımı uygula')).addIntegerOption(o=>o.setName('dakika').setDescription('Dakika (1-40320)').setMinValue(1).setMaxValue(40320).setRequired(true)),
 c('nuke','Kanalı sıfırla'),
 st(c('oylama','Sunucu oylaması başlat'),'soru','Oylama sorusu').addStringOption(o=>o.setName('seçenekler').setDescription('Virgülle ayrılmış 2-5 seçenek').setRequired(true).setMaxLength(500)),
 c('oylama-panel','Oylama panelini gönder'),c('panel','Ticket panelini gönder'),
 st(c('rename','Ticket kanalının adını değiştir'),'isim','Yeni kanal adı',true,90),
 u(c('rol','Üyeye rol ver')).addRoleOption(o=>o.setName('rol').setDescription('Verilecek rol').setRequired(true)),
 u(c('rol-al','Üyeden rol al')).addRoleOption(o=>o.setName('rol').setDescription('Alınacak rol').setRequired(true)),
 u(c('sahip-aktar','Ticket sahipliğini devret')),
 c('sil','Mesaj sil').addIntegerOption(o=>o.setName('sayı').setDescription('1-100').setMinValue(1).setMaxValue(100).setRequired(true)),
 c('snipe','Son silinen mesajı göster'),
 ch(st(c('stok','Stok mesajını düzenle'),'mesaj-id','Düzenlenecek mesaj ID')).addStringOption(o=>o.setName('metin').setDescription('Yeni stok metni').setRequired(true).setMaxLength(2000)),
 c('sunucu-ekle','Sunucu öneri panelini gönder'),
 st(c('teslim','Teslimat bağlantısını paylaş'),'bağlantı','Teslimat URL'),
 c('ungreet','Karşılamayı kapat'),c('unlock','Kanal kilidini aç'),
 u(c('unmute','Zaman aşımını kaldır')),
 c('urun','Mağaza ürünlerini göster').addStringOption(o=>o.setName('ürün').setDescription('Ürün adı')),
 st(c('urun-ekle','Mağazaya ürün ekle'),'isim','Ürün adı').addStringOption(o=>o.setName('fiyat').setDescription('Fiyat').setRequired(true)).addStringOption(o=>o.setName('açıklama').setDescription('Açıklama').setRequired(true).setMaxLength(1000)),
 st(c('urun-sil','Ürünü sil'),'isim','Ürün adı'),
 u(c('warn','Üyeye uyarı ver')).addStringOption(o=>o.setName('sebep').setDescription('Uyarı sebebi').setRequired(true).setMaxLength(500)),
 c('warn-top','Uyarı sıralamasını göster'),c('yardim','Yardım menüsünü aç')
].map(x=>x.toJSON());
const panel=()=>({embeds:[new E().setColor(0x5865F2).setTitle('📩 Destek Merkezi').setDescription('Destek talebi oluşturmak için butona bas.')],components:[new R().addComponents(new B().setCustomId('ticket_open').setLabel('📩 Destek oluştur').setStyle(S.Primary))]});
const ti=ch=>tickets[ch.id];
async function init(client){
 client.on('messageDelete',m=>{if(m.guild&&m.author&&!m.author.bot)snipe.set(m.channelId,{author:m.author.tag,content:m.content||'(Metin yok)',at:Date.now()})});
 client.on('messageCreate',m=>{if(!m.guild||m.author.bot)return;if(afk.has(m.author.id)){afk.delete(m.author.id);m.reply('AFK durumun kaldırıldı.').catch(()=>{})}for(const [id,v] of afk)if(m.mentions.users.has(id))m.reply('💤 '+v.name+' AFK: '+v.reason).catch(()=>{})});
 client.once('ready',async()=>{setInterval(async()=>{for(const g of Object.values(giveaways)){if(!g.ended&&g.endsAt<=Date.now()){g.ended=true;save('feature-giveaways.json',giveaways);const winners=[...g.entries].sort(()=>Math.random()-.5).slice(0,g.count);const channel=await client.channels.fetch(g.channelId).catch(()=>null);if(channel)await channel.send(winners.length?'🎉 Çekiliş kazananları: '+winners.map(x=>'<@'+x+'>').join(', '):'Katılımcı olmadığı için kazanan seçilemedi.')}}},5000);const chn=await client.channels.fetch(config.ticket.panelChannelId).catch(()=>null);if(!chn?.isTextBased())return console.error('Ticket panel kanalı bulunamadı');const state=read('ticket-panel.json',{});if(state[client.user.id]&&await chn.messages.fetch(state[client.user.id]).catch(()=>null))return;const old=await chn.messages.fetch({limit:50}).catch(()=>null);const found=old?.find(m=>m.author.id===client.user.id&&m.components.some(r=>r.components.some(b=>b.customId==='ticket_open')));const msg=found||await chn.send(panel());state[client.user.id]=msg.id;save('ticket-panel.json',state)});
}
async function handle(client,i){
 if(i.isChatInputCommand()){
 const n=i.commandName;
 if(n==='yardim')return i.reply({ephemeral:true,content:commands.map(x=>'/'+x.name).join(' • ')+'\nMevcut çekiliş: /çekiliş ve /çekilişi | Karşılama: /karşılama-kurulum'});
 if(n==='afk'){afk.set(i.user.id,{name:i.user.username,reason:i.options.getString('sebep')||'Belirtilmedi'});return i.reply('💤 AFK moduna geçtin.')}
 if(n==='snipe'){const x=snipe.get(i.channelId);return i.reply({ephemeral:true,content:x?'**'+x.author+'**: '+x.content:'Silinen mesaj kaydı yok.'})}
 if(n==='warn-top'){const arr=Object.entries(warnings[i.guildId]||{}).sort((a,b)=>b[1].length-a[1].length).slice(0,10);return i.reply({ephemeral:true,content:arr.length?arr.map((x,k)=>(k+1)+'. <@'+x[0]+'> — '+x[1].length).join('\n'):'Uyarı kaydı yok.'})}
 if(n==='urun'){const p=products[i.guildId]||{},name=i.options.getString('ürün');const x=name?p[name.toLowerCase()]:null;return i.reply({ephemeral:true,content:name?(x?'**'+x.name+'** — '+x.price+'\n'+x.description:'Ürün bulunamadı.'):Object.values(p).map(x=>x.name+' — '+x.price).join('\n')||'Ürün bulunamadı.'})}
 if(n==='urun-ekle'||n==='urun-sil'||n==='warn'||n==='ban'||n==='kick'||n==='mute'||n==='unmute'||n==='rol'||n==='rol-al'||n==='lock'||n==='unlock'||n==='sil'||n==='nuke'||n==='stok'||n==='bot-mesaj'||n==='dm-duyuru'||n==='cekilis'||n==='cekilis-bitir'||n==='cekilis-tekrar'||n==='degerlendirme'||n==='panel'||n==='mod-alim'||n==='oylama'||n==='oylama-panel'||n==='sunucu-ekle')if(!await admin(i))return;
 if(n==='bot-mesaj'){await i.options.getChannel('kanal').send({content:i.options.getString('mesaj'),allowedMentions:{parse:[]}});return i.reply({content:'Mesaj gönderildi.',ephemeral:true})}
 if(n==='panel'){await i.channel.send(panel());return i.reply({content:'Ticket paneli gönderildi.',ephemeral:true})}
 if(n==='degerlendirme'){const row=new R().addComponents(...[1,2,3,4,5].map(x=>new B().setCustomId('rating:'+x).setLabel('⭐'.repeat(x)).setStyle(S.Secondary)));await i.channel.send({embeds:[new E().setTitle('⭐ Değerlendirme').setDescription('Hizmeti puanla:')],components:[row]});return i.reply({content:'Panel gönderildi.',ephemeral:true})}
 if(n==='mod-alim'||n==='sunucu-ekle'||n==='oylama-panel'){const id=n==='mod-alim'?'apply':n==='sunucu-ekle'?'suggest':'poll_create';const label=n==='mod-alim'?'🛡️ Başvur':n==='sunucu-ekle'?'➕ Öner':'📊 Oylama komutunu kullan';await i.channel.send({content:n==='mod-alim'?'Yetkili alım başvurusu':n==='sunucu-ekle'?'Sunucu öneri paneli':'Oylama paneli — başlatmak için /oylama komutunu kullan.',components:[new R().addComponents(new B().setCustomId(id).setLabel(label).setStyle(S.Primary))]});return i.reply({content:'Panel gönderildi.',ephemeral:true})}
 if(n==='oylama'){const opts=i.options.getString('seçenekler').split(',').map(x=>x.trim()).filter(Boolean).slice(0,5);if(opts.length<2)return i.reply({content:'En az iki seçenek gir.',ephemeral:true});const id=Date.now().toString(36);polls[id]={opts,votes:{}};save('polls.json',polls);await i.channel.send({embeds:[new E().setTitle('📊 '+i.options.getString('soru')).setDescription(opts.map((x,k)=>(k+1)+'. '+x).join('\n'))],components:[new R().addComponents(...opts.map((x,k)=>new B().setCustomId('vote:'+id+':'+k).setLabel(x.slice(0,80)).setStyle(S.Primary)))]});return i.reply({content:'Oylama başlatıldı.',ephemeral:true})}
 if(n==='dm-duyuru'){await i.deferReply({ephemeral:true});const role=i.options.getRole('izin-rolü'),members=await i.guild.members.fetch();let sent=0,failed=0;for(const m of members.values()){if(m.user.bot||!m.roles.cache.has(role.id))continue;try{await m.send(i.options.getString('mesaj'));sent++}catch{failed++}await new Promise(r=>setTimeout(r,1100))}return i.editReply('İzin rolüne sahip üyeler: '+sent+' DM gönderildi, '+failed+' başarısız.')}
 if(n==='ban'||n==='kick'||n==='mute'||n==='unmute'){const u=i.options.getUser('üye'),m=await i.guild.members.fetch(u.id).catch(()=>null);if(!m)return i.reply({content:'Üye bulunamadı.',ephemeral:true});if(n==='ban')await m.ban({reason:i.options.getString('sebep')||'Yetkili işlemi'});if(n==='kick')await m.kick(i.options.getString('sebep')||'Yetkili işlemi');if(n==='mute')await m.timeout(i.options.getInteger('dakika')*60000,i.options.getString('sebep')||'Yetkili işlemi');if(n==='unmute')await m.timeout(null);return i.reply({content:'İşlem tamamlandı.',ephemeral:true})}
 if(n==='rol'||n==='rol-al'){const m=await i.guild.members.fetch(i.options.getUser('üye').id),r=i.options.getRole('rol');if(r.managed||r.position>=i.guild.members.me.roles.highest.position)return i.reply({content:'Rol sıralaması uygun değil.',ephemeral:true});if(n==='rol')await m.roles.add(r);else await m.roles.remove(r);return i.reply({content:'Rol işlemi tamamlandı.',ephemeral:true})}
 if(n==='lock'||n==='unlock'){await i.channel.permissionOverwrites.edit(i.guild.roles.everyone,{SendMessages:n==='lock'?false:null});return i.reply(n==='lock'?'Kanal kilitlendi.':'Kanal açıldı.')}
 if(n==='sil'){const d=await i.channel.bulkDelete(i.options.getInteger('sayı'),true);return i.reply({content:d.size+' mesaj silindi.',ephemeral:true})}
 if(n==='nuke'){const old=i.channel,fresh=await old.clone({reason:'Yönetici kanal sıfırlama'});await fresh.setPosition(old.position);await old.delete();return fresh.send('💥 Kanal sıfırlandı.')}
 if(n==='stok'){const c=i.options.getChannel('kanal'),m=await c.messages.fetch(i.options.getString('mesaj-id')).catch(()=>null);if(!m)return i.reply({content:'Mesaj bulunamadı.',ephemeral:true});await m.edit(i.options.getString('metin'));return i.reply({content:'Stok mesajı düzenlendi.',ephemeral:true})}
 if(n==='teslim'){const url=i.options.getString('bağlantı');if(!/^https?:\/\/\S+$/i.test(url))return i.reply({content:'Geçerli URL gir.',ephemeral:true});return i.reply('📦 Teslimat: '+url)}
 if(n==='urun-ekle'){products[i.guildId]||={};const name=i.options.getString('isim');products[i.guildId][name.toLowerCase()]={name,price:i.options.getString('fiyat'),description:i.options.getString('açıklama')};save('products.json',products);return i.reply({content:'Ürün eklendi.',ephemeral:true})}
 if(n==='urun-sil'){const key=i.options.getString('isim').toLowerCase();if(!products[i.guildId]?.[key])return i.reply({content:'Ürün bulunamadı.',ephemeral:true});delete products[i.guildId][key];save('products.json',products);return i.reply({content:'Ürün silindi.',ephemeral:true})}
 if(n==='warn'){const u=i.options.getUser('üye');warnings[i.guildId]||={};warnings[i.guildId][u.id]||=[];warnings[i.guildId][u.id].push({reason:i.options.getString('sebep'),by:i.user.id,at:Date.now()});save('warnings.json',warnings);return i.reply({content:'Uyarı kaydedildi.',ephemeral:true})}
 if(n==='cekilis'){const id=Date.now().toString(36),g={id,guildId:i.guildId,channelId:i.options.getChannel('kanal').id,prize:i.options.getString('ödül'),count:i.options.getInteger('kazanan'),endsAt:Date.now()+i.options.getInteger('saniye')*1000,entries:[],ended:false};giveaways[id]=g;const msg=await i.options.getChannel('kanal').send({embeds:[new E().setTitle('🎉 Çekiliş').setDescription('Ödül: '+g.prize+'\nBitiş: <t:'+Math.floor(g.endsAt/1000)+':R>')],components:[new R().addComponents(new B().setCustomId('fg:'+id).setLabel('Katıl').setStyle(S.Success))]});g.messageId=msg.id;save('feature-giveaways.json',giveaways);return i.reply({content:'Çekiliş oluşturuldu: '+msg.url,ephemeral:true})}
 if(n==='cekilis-bitir'||n==='cekilis-tekrar'){const g=Object.values(giveaways).find(x=>x.messageId===i.options.getString('mesaj-id')&&x.guildId===i.guildId);if(!g)return i.reply({content:'Çekiliş bulunamadı.',ephemeral:true});if(n==='cekilis-tekrar'&&!g.ended)return i.reply({content:'Önce çekilişi bitir.',ephemeral:true});g.ended=true;save('feature-giveaways.json',giveaways);const winners=[...g.entries].sort(()=>Math.random()-.5).slice(0,g.count);await i.channel.send(winners.length?'🎉 Kazananlar: '+winners.map(x=>'<@'+x+'>').join(', '):'Katılımcı yok.');return i.reply({content:'Çekiliş sonuçlandırıldı.',ephemeral:true})}
 if(['ekle','cikar','kapat','rename','sahip-aktar'].includes(n)){const t=ti(i.channel);if(!t)return i.reply({content:'Ticket kanalında değilsin.',ephemeral:true});if(!allowed(i)&&t.ownerId!==i.user.id&&!i.memberPermissions?.has(P.ManageChannels))return i.reply({content:'Bu ticket üzerinde yetkin yok.',ephemeral:true});if(n==='ekle'||n==='cikar'){const u=i.options.getUser('üye');await i.channel.permissionOverwrites.edit(u.id,{ViewChannel:n==='ekle',SendMessages:n==='ekle'});return i.reply(n==='ekle'?'Üye eklendi.':'Üye çıkarıldı.')}if(n==='rename'){await i.channel.setName(i.options.getString('isim').toLowerCase().replace(/[^a-z0-9-]/g,'-'));return i.reply('Ticket adı değiştirildi.')}if(n==='sahip-aktar'){const u=i.options.getUser('üye');t.ownerId=u.id;save('tickets.json',tickets);await i.channel.permissionOverwrites.edit(u.id,{ViewChannel:true,SendMessages:true});return i.reply('Ticket sahipliği devredildi.')}delete tickets[i.channel.id];save('tickets.json',tickets);await i.reply('Ticket kapatılıyor...');setTimeout(()=>i.channel.delete().catch(()=>{}),4000);return}
 }
 if(i.isButton()){
 if(i.customId==='ticket_open'){
   await i.deferReply({ephemeral:true});
   const exists=Object.entries(tickets).find(([id,t])=>t.ownerId===i.user.id&&t.guildId===i.guildId);
   if(exists){const old=await i.guild.channels.fetch(exists[0]).catch(()=>null);if(old)return i.editReply({content:'Açık ticketın: '+old});delete tickets[exists[0]];save('tickets.json',tickets)}
   const category=await i.guild.channels.fetch(config.ticket.categoryId).catch(()=>null);
   if(!category||category.type!==T.GuildCategory)return i.editReply({content:'Destek kategorisi bulunamadı veya kategori türünde değil. config.js içindeki ticket.categoryId değerini kontrol et.'});
   const botMember=await i.guild.members.fetchMe();
   const needed=[P.ManageChannels,P.ViewChannel];
   const missing=needed.filter(p=>!botMember.permissions.has(p));
   if(missing.length)return i.editReply({content:'Botta Kanalı Yönet ve Kanalları Görüntüle izinleri eksik.'});
   const requester=await i.guild.members.fetch(i.user.id).catch(()=>null);
   if(!requester)return i.editReply({content:'Ticket açan kullanıcı sunucuda bulunamadı.'});
   const adminMembers=(await Promise.all([...admins].map(id=>i.guild.members.fetch(id).catch(()=>null)))).filter(Boolean);
   const supportRole=await i.guild.roles.fetch('1581729560624632007').catch(()=>null);
   if(!supportRole)return i.editReply({content:'Destek yetkilisi rolü bulunamadı. Rol ID: 1581729560624632007'});
   const name='destek-'+i.user.username.toLowerCase().replace(/[^a-z0-9-]/g,'-').slice(0,40);
   const overwrites=[{id:i.guild.roles.everyone.id,deny:[P.ViewChannel]},{id:requester.id,allow:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory]},{id:botMember.id,allow:[P.ViewChannel,P.SendMessages,P.ManageChannels,P.ReadMessageHistory]},{id:supportRole.id,allow:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory]},...adminMembers.map(m=>({id:m.id,allow:[P.ViewChannel,P.SendMessages,P.ReadMessageHistory]}))];
   try{
     const ticketChannel=await i.guild.channels.create({name,type:T.GuildText,parent:category.id,permissionOverwrites:overwrites,reason:'Destek talebi - '+i.user.tag});
     tickets[ticketChannel.id]={ownerId:i.user.id,guildId:i.guildId};save('tickets.json',tickets);
     const moderatorMentions=adminMembers.map(m=>'<@'+m.id+'>').join(' ');
     const ticketEmbed=new E().setColor(0x5865F2).setTitle('🎫 Yeni Destek Talebi').setDescription('Destek talebin başarıyla oluşturuldu. Yetkili ekibimiz en kısa sürede seninle ilgilenecek.\n\nLütfen sorununuzu veya talebinizi bu kanalda ayrıntılı şekilde açıklayın. Gerekirse ekran görüntüsü ve ilgili bilgileri paylaşabilirsiniz.').addFields({name:'👤 Talep Sahibi',value:'<@'+i.user.id+'>',inline:true},{name:'🆔 Kullanıcı ID',value:i.user.id,inline:true},{name:'📁 Ticket Kanalı',value:ticketChannel.toString(),inline:true},{name:'🛡️ Destek Ekibi',value:supportRole.toString(),inline:true},{name:'📌 Durum',value:'Yetkili yanıtı bekleniyor',inline:true}).setFooter({text:'Tickos Shop • Destek Sistemi'}).setTimestamp();
     await ticketChannel.send({content:'<@'+i.user.id+'> '+supportRole.toString()+(moderatorMentions?' '+moderatorMentions:''),embeds:[ticketEmbed],components:[new R().addComponents(new B().setCustomId('ticket_close').setLabel('🔒 Ticket kapat').setStyle(S.Danger))],allowedMentions:{users:[i.user.id,...adminMembers.map(m=>m.id)],roles:[supportRole.id]}});
     return i.editReply({content:'✅ Destek talebin başarıyla oluşturuldu!\n📁 Ticket kanalın: '+ticketChannel+'\n🛡️ Destek ekibimiz ve moderatörler bilgilendirildi. Lütfen talebini yeni kanalda ayrıntılı şekilde açıkla.'});
   }catch(error){console.error('Destek ticketı oluşturulamadı:',{name:error.name,code:error.code,message:error.message,status:error.status,rawError:error.rawError,stack:error.stack});const detail=error.rawError?.message||error.message||'Bilinmeyen hata';return i.editReply({content:'Ticket oluşturulamadı. Discord hatası: '+(error.code||'Bilinmiyor')+' — '+String(detail).slice(0,700)})}
 }
 if(i.customId==='ticket_close'){const t=ti(i.channel);if(!t||(!allowed(i)&&t.ownerId!==i.user.id))return i.reply({content:'Ticket kapatma yetkin yok.',ephemeral:true});delete tickets[i.channel.id];save('tickets.json',tickets);await i.reply('Ticket kapatılıyor...');setTimeout(()=>i.channel.delete().catch(()=>{}),4000);return}
 if(i.customId.startsWith('fg:')){const g=giveaways[i.customId.slice(3)];if(!g||g.ended)return i.reply({content:'Çekiliş bitti.',ephemeral:true});if(g.entries.includes(i.user.id))return i.reply({content:'Zaten katıldın.',ephemeral:true});g.entries.push(i.user.id);save('feature-giveaways.json',giveaways);return i.reply({content:'Katıldın!',ephemeral:true})}
 if(i.customId.startsWith('vote:')){const [,id,k]=i.customId.split(':');if(!polls[id])return i.reply({content:'Oylama yok.',ephemeral:true});polls[id].votes[i.user.id]=Number(k);save('polls.json',polls);return i.reply({content:'Oyun kaydedildi.',ephemeral:true})}
 if(i.customId.startsWith('rating:'))return i.reply({content:'Değerlendirmen alındı, teşekkürler!',ephemeral:true});
 if(i.customId==='poll_create')return i.reply({content:'Oylama başlatmak için /oylama komutunu kullan.',ephemeral:true});
 if(i.customId==='apply'||i.customId==='suggest'){const m=new M().setCustomId(i.customId+'_modal').setTitle(i.customId==='apply'?'Yetkili Başvurusu':'Sunucu Önerisi').addComponents(new R().addComponents(new I().setCustomId('answer').setLabel(i.customId==='apply'?'Neden yetkili olmak istiyorsun?':'Sunucu davet bağlantısı').setStyle(IS.Paragraph).setRequired(true).setMaxLength(1000)));return i.showModal(m)}
 }
 if(i.isModalSubmit()&&(i.customId==='apply_modal'||i.customId==='suggest_modal')){apps.push({guildId:i.guildId,userId:i.user.id,type:i.customId,answer:i.fields.getTextInputValue('answer'),at:Date.now()});save('applications.json',apps);return i.reply({content:'Başvurun/önerin alındı.',ephemeral:true})}
 return false;
}
module.exports={commands,init,handle};