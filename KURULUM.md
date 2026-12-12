# Pulse web: kurulum

Bu klasör (`web-standalone`) GitHub Pages'e yüklenecek siteyi içerir. Kurallar `firebase/firestore.rules` dosyasındadır.

## 1. Firebase (Firebase konsolu)

1. **Authentication** > **Get started** > **Sign-in method** > **Anonymous** > Etkinleştir > Kaydet.
2. **Firestore Database** > **Create database**. Konum olarak Finlandiya (`europe-north1`) seç, listede yoksa en yakın Avrupa bölgesini seç. **Production mode** ile başlat.
3. **Firestore** > **Rules** sekmesinde içeriği `firebase/firestore.rules` dosyasıyla değiştir ve **Publish** et.
4. Proje ayarları (dişli) > **General** > **Your apps** > **Web** (`</>`) ile bir web uygulaması ekle. Çıkan `firebaseConfig` değerlerini Claude'a yapıştır. Bu değerler herkese açıktır; güvenlik kurallarla sağlanır.
5. **Authentication** > **Settings** > **Authorized domains** > GitHub Pages adresinin alan adını ekle (ör. `kullaniciadin.github.io`).

**Asla paylaşma:** "Service account" veya "Admin SDK" özel anahtarı (JSON dosyası). Bu sitenin buna ihtiyacı yoktur.

## 2. Siteyi GitHub Pages'e yükle

1. `js/config.js` dosyasına Firebase değerleri yazıldıktan sonra GitHub'da yeni bir **public** repo aç (ör. `pulse-oulu`).
2. **Add file** > **Upload files**. Bu klasörün **içindekileri** (klasörün kendisini değil) sürükle bırak. `index.html` repo'nun kökünde olmalı. **Commit changes**.
3. **Settings** > **Pages** > **Build and deployment** > Source: **Deploy from a branch**, Branch: **main**, klasör: **/ (root)** > Save.
4. Birkaç dakika sonra çıkan adresi (`https://kullaniciadin.github.io/pulse-oulu/`) telefonda aç.

## Bu sürümdeki yeni özellikler

- **Lista:** Üstteki **Lista** ile bütün arkadaşlarını tek listede görürsün. Konumu kapalı olanlar da listededir; bir arkadaşın konumu yalnızca karşılıklı arkadaş olduğunuzda ve o paylaşıyorsa görünür.
- **Suunnitelmat:** İleri bir gün ve saat için plan oluşturursun (gün, başlangıç, isteğe bağlı bitiş ve yer). Planı yalnızca karşılıklı arkadaşların görür, **Tulen** ile katılabilirler. Bitiş saati yoksa plan başlangıçtan 3 saat sonra kendiliğinden kaybolur.
- Bu özellikler mevcut Firestore kurallarını kullanır; kuralları yeniden yayımlaman gerekmez.

## Bilinen sınırlar

- Test sürümüdür. Kurallar ve akışlar gerçek Firebase projesinde iki anonim kullanıcıyla denendi (giriş, arkadaşlık, konum ve not gizliliği, silme).
- Liste ve suunnitelmalar yerel test ortamında denendi; gerçek Firebase projesinde henüz denenmedi.
- Katılanlar listesinde yalnızca sizin karşılıklı arkadaşlarınız görünür. Plan saatleri telefonun saat diliminde yorumlanır.
- Konum yaklaşık 100 m'ye yuvarlanır. Harita yalnızca Oulu merkezini gösterir.
- Profil tarayıcıya bağlıdır. Tarayıcı verisi silinirse profil kaybolur.
