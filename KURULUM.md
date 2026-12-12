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
- **Katıl:** Karşılıklı bir arkadaşın Free Now'u açtığında onun kartında **Katıl** düğmesi çıkar. Katılım yalnızca o Free Now süresi boyunca geçerlidir. Free Now açan kişiye katılan her arkadaş için bildirim çıkar ve düğmenin yanında katılan sayısı görünür. Katılım, katılan kişinin karşılıklı arkadaşları tarafından da görülebilir (plan katılımı gibi).
- Bu özellikler mevcut Firestore kurallarını kullanır; kuralları yeniden yayımlaman gerekmez.

## Bilinen sınırlar

- Test sürümüdür. Kurallar ve akışlar gerçek Firebase projesinde iki anonim test kullanıcısıyla denendi (giriş, arkadaş isteği ve kabulü, plan oluşturma, Tulen ile katılma, plan silme, profil silme).
- Suunnitelmat gerçek Firebase projesinde test kullanıcılarıyla denendi. Lista görünümü yalnızca yerel test ortamında denendi.
- Katılanlar listesinde yalnızca sizin karşılıklı arkadaşlarınız görünür. Plan saatleri telefonun saat diliminde yorumlanır.
- Konum yaklaşık 100 m'ye yuvarlanır. Konum yalnızca Oulu merkezinden 20 km içindeki noktalardan seçilebilir.
- Harita [OpenFreeMap](https://openfreemap.org) karolarıyla canlı çizilir. Ziyaretçinin tarayıcısı karoları doğrudan OpenFreeMap'ten ister; bu yüzden IP adresi ve baktığı alan OpenFreeMap'e gider. Uygulama bunları kendi veritabanına yazmaz. OpenFreeMap'in sunucu günlüğü politikası ayrıca kontrol edilmelidir. Harita kitaplığı MapLibre GL, unpkg.com'dan yüklenir.
- Profil tarayıcıya bağlıdır. Tarayıcı verisi silinirse profil kaybolur.
- Ekranda "Tietokannan säännöt estävät lukemisen." uyarısı görünürse Firestore kurallarının yayımlandığını kontrol et. Uygulama yaklaşık 10 saniyede bir yeniden dener; kurallar yayımlandıktan sonra uyarı kendiliğinden kaybolur. Kaybolmazsa sayfayı yenile.
