# Discord Sunucu Yönetim Botu

Discord.js 14 tabanlı sunucu yönetim botu.

## Özellikler
- Hoş geldin ve görüşürüz mesajları için ayar paneli
- Tek seferlik destek paneli ve ticket kanalları
- Ticket üye ekleme/çıkarma, kapatma, ad ve sahiplik yönetimi
- Moderasyon: ban, kick, mute, unmute, rol, uyarı, mesaj silme, kanal kilidi ve sıfırlama
- AFK ve son silinen mesajı görme
- Çekiliş, oylama, ürün kataloğu, stok mesajı ve değerlendirme paneli
- Yetkili başvuru ve sunucu öneri panelleri
- Bot mesajı ve teslimat bağlantısı paylaşma

## Komutlar
Yeni komutlar: `/afk`, `/ban`, `/bot-mesaj`, `/cikar`, `/degerlendirme`, `/dm-duyuru`, `/ekle`, `/greet`, `/kapat`, `/kick`, `/lock`, `/mod-alim`, `/mute`, `/nuke`, `/oylama`, `/oylama-panel`, `/panel`, `/rename`, `/rol`, `/rol-al`, `/sahip-aktar`, `/sil`, `/snipe`, `/stok`, `/sunucu-ekle`, `/teslim`, `/ungreet`, `/unlock`, `/unmute`, `/urun`, `/urun-ekle`, `/urun-sil`, `/warn`, `/warn-top`, `/yardim`.

Çekiliş özellikleri zaten bulunan `/çekiliş` ve `/çekilişi` komutlarıyla yönetilir. Karşılama ayarlarının ana paneli `/karşılama-kurulum` komutudur.

## Kurulum
1. Node.js 22 veya üzerini kullanın.
2. `npm install` çalıştırın.
3. `.env.example` dosyasını `.env` olarak kopyalayıp `DISCORD_TOKEN` alanını doldurun.
4. Botu gerekli Discord izinleriyle sunucuya ekleyin.
5. `npm start` ile çalıştırın.

## Yeni sunucu ayarları
Yönetici ve rol ID'leri `src/config.js` dosyasındadır:
- Yönetici: `1521872863995363479`
- Yönetici: `1400815556281499668`
- Üye rolü: `1581729560624632003`
- Bot rolü: `1581729560624632002`
- İkinci bot rolü: `1581729560783880286`
- Ticket kategorisi: `1581729562189103291`
- Tek seferlik ticket panel kanalı: `1581729561308037139`

`/dm-duyuru` yalnızca DM duyurusunu kabul ettiğini belirten seçilmiş role sahip üyelere mesaj gönderir. Bu, tüm üyelere izinsiz toplu DM gönderilmesini önler.

OwO teslimat ve stok kodu sistemi bu projede kullanılmaz.
