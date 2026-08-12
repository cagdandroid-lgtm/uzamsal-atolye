# 🧊 Uzamsal Atölye — UYCEP Logic

Sınıf içi (ve uzaktan) çok oyunculu **uzamsal muhakeme** oyunu. Üç istasyonluk
bir "atölye turu": küp açınımları, blok yapıların görünüşleri ve yapı kopyalama.
Node.js + Express + Socket.io, build adımı yok, vanilla JS. 3B görüntüler
**yalnız CSS 3D transform** ile çizilir — harici 3B kütüphane kullanılmaz.

---

## Kurulum

```bash
npm install
npm start            # http://localhost:3000
```

* Öğrenci: `/` → adını yaz, katıl. **Oda kodu yok**; herkes tek sınıf odasına girer.
  Sınıftaki ve uzaktan (Zoom/Jitsi) katılan öğrenciler aynı bağlantıyı kullanır,
  oyun ikisi arasında hiçbir ayrım yapmaz.
* Öğretmen: `/teacher` → şifre.

### Şifre

Şifre koda gömülü değildir; `process.env.ADMIN_PASSWORD`'dan okunur.

| Ortam | ADMIN_PASSWORD tanımlı | Davranış |
|---|---|---|
| Yerel | hayır | Varsayılan **`uycep-local`** ile çalışır — `.env` oluşturmak zorunlu değil |
| Yerel | evet (`.env` ya da ortam) | O şifre kullanılır |
| Render | hayır | Konsola büyük uyarı basılır, `/teacher` **kapalı** kalır |
| Render | evet (panel → Environment) | O şifre kullanılır |

Sunucu her açılışta konsola `🔑 Öğretmen paneli şifresi: <değer>` satırını basar
(Render'da bu satırı yalnız hesap sahibi loglarda görür). `.env` dosyası
`.gitignore`dadır; örnek için `.env.example`. Port: `process.env.PORT || 3000`.

### İçeriği yeniden üretmek

```bash
npm run content      # data/spatial.json'u sıfırdan üretir ve doğrular
npm install --no-save socket.io-client
node tools/smoke-test.js 3000   # sunucu açıkken uçtan uca duman testi (12 öğrenci + öğretmen)
```

---

## Oyun akışı

1. **Hazırlık** — Öğretmen grubu seçer (`e` / `i` / `c`), öğrenciler katılır.
2. **Atölye turu** — Öğretmen istasyonları sırayla açar. Her istasyonda **12 görev**
   vardır; puanlar istasyonlar arasında toplanarak devam eder.
3. **Her görevden sonra** kısa sonuç sahnesi: kişisel sonuç (animasyonlu puan
   sayacı, sıra değişimi oku, üstündekiyle puan farkı) ve ardından **ilk 5 podyumu**.
   Tam liste hiçbir öğrenci ekranında kendiliğinden yayınlanmaz.
4. **Final** — Son istasyon bitince ilk 3 için sahneli kapanış (3→2→1, konfeti +
   ses); herkes kendi özetini ve rozetlerini görür.

### İstasyonlar

| # | İstasyon | Görev |
|---|---|---|
| 1 | 📦 **Açınım Avcısı** | Açınım verilir → katlanınca oluşan küp seçilir. Ters yön: küp verilir → doğru açınım seçilir. `c`'de ayrıca "hangisi küp **oluşturmaz**" |
| 2 | 🔄 **Döndür Bakalım** | CSS 3D ile yavaşça dönen blok yapının üstten/önden/sağdan görünüşü bulunur. `c`'de ayrıca temas yüzü sayma |
| 3 | 🧱 **Kopyala** | Hedef dizilimin aynısı ızgaraya tıklanarak inşa edilir |

Yapılar parmakla/fareyle sürüklenerek de çevrilebilir. Animasyonlarda yalnız
kapsayıcının `transform`'u değişir (GPU katmanı) — düzen/boyama tetiklenmez,
akıcılık 60fps'te kalır.

### Zorluk katmanları

| Katman | Açınım Avcısı | Döndür Bakalım | Kopyala |
|---|---|---|---|
| `e` | 6 küplü açınımlar, **belirgin emoji desenleri** | 3×3×2 yapı, **tek eksende** dönüş | 4×4, **2B** (tek kat) |
| `i` | **desensiz yüz eşleme** (renk ipucu yok, yalnız geometrik glif) | 3×3×3, **iki eksenli** dönüş | 3×3×**2 katlı** |
| `c` | **11 açınımın tamamı** + geçersiz açınım çeldiricileri | 4×4×3 + "kaç yüz görünmez?" | 3×3×**3 katlı** izometrik |

---

## Zorluk gizliliği

* Öğrenci arayüzünün hiçbir yerinde zorluk etiketi, kademe adı ya da zorluk
  simgesi yoktur.
* Katman kodları yalnız `data/spatial.json` ve öğretmen panelinde yaşar.
* Sunucudan öğrenciye giden pakette (`studentView` → `content.publicTask`) tier,
  görev kimliği (kimlikte katman harfi geçer), doğru cevap ve açıklama **yoktur**;
  tarayıcı konsolundan da görülemez.
* **Süre bile ortaktır**: bir turun süresi grup görevinden alınır, herkese aynı
  gönderilir — farklı katmanda oynayan öğrenci süreden seviyesini çıkaramaz.
* Skor tablosu ve podyum zorluk farkını ele vermez.

## Üstün yetenekli farklılaştırması

* **Kişi bazlı katman**: Öğretmen panelinde her öğrenci satırından o öğrenciye
  farklı bir katman atanabilir; atama **bir sonraki görevden itibaren** geçerlidir.
* **Tavansız yol**: Erken bitiren öğrenci boş beklemez — "🧩 Bir görev daha ver"
  düğmesi bir **üst katmandan** yeni içerik getirir (`e→i→c`, `c` kendi içinde
  devam eder). Bekleme mini oyunu ancak üst içerik de bittiğinde devreye girer.
* **⭐ Yıldızlı derinlik görevleri**: Hız değil açıklama ister ("Neden tam olarak
  11 açınım var?"). Puan yerine 🎖 rozet kazandırır; yanıtlar öğretmen panelinde
  listelenir.

---

## Sınıf yönetimi ve dayanıklılık

* **Puan geri alma** — "🚫 Soruyu iptal et": o turda dağıtılan tüm puanlar
  herkesten geri alınır ve sıralama yeniden hesaplanır. Ayrıca her öğrencinin
  puanı elle düzeltilebilir (± puan).
* **Bağlantı dayanıklılığı** — Tüm durum sunucuda; istemci yalnız görüntüler.
  Öğrenciye tarayıcıda bir oturum kimliği verilir, kopan bağlantı otomatik
  yeniden bağlanır. Kopan öğrenci **çevrimdışı 🔴** işaretlenir ama listeden ve
  sıralamadan silinmez; dönünce puanı, turu ve sırası kaldığı yerden devam eder.
* **Katılımcı yönetimi** — Öğrenci atma (kısa süre aynı isimle giremez), isim
  değiştirme, 🏷 isim kilidi, 🔒 girişleri kilitleme.
* **Duraklat** — Tüm öğrenci ekranları "⏸ Öğretmeninizi dinleyin" durumuna geçer,
  süreler donar.
* Oyuncu sayısında **üst sınır yoktur**; test 12 eşzamanlı bağlantıyla yapılır.

## Yarış modu skor deneyimi

* **Puanlama** (daima sunucuda): `temel 100 + hız bonusu (≤100, kalan süreyle
  orantılı) × seri çarpanı (her doğruda +0,1; en çok ×1,5)`. Yanlışta seri sıfırlanır.
  İnşa görevlerinde kısmi doğruluk oranı temel puana yansır.
* **Rozetler**: 🚀 En Hızlı Parmak · 🔥 Seri Ustası · 📈 Yükseliş Yıldızı ·
  🎯 Keskin Nişancı · ⭐ Derin Düşünür.

### Sıralama gösterim akışı (üç aşamalı, öğretmen kontrollü)

1. **HAZIRLIK** — Öğretmen çekilme süresini seçer (5/10/20/30 sn). Öğrencilerde
   "📊 Sıralamalar birazdan ekranına gelecek" + geri sayım + büyük
   **"Sıralamamı görmek istemiyorum 🙈"** düğmesi belirir.
2. **ONAY** — Süre bitince panelde kaç öğrencinin çekildiği görünür. Sıralama
   **otomatik gönderilmez**; öğretmen "📨 Gönder"e basana kadar yayınlanmaz.
   Gönderim öncesi kapsam ("yalnız kendi ayrıntısı" / "tam liste") ve isim modu
   ("isimler açık" / "isimler gizli") seçilir.
3. **GÖSTERİM** — Çekilmeyen öğrenci kendi sırasını, puanını, üstüyle farkını ve
   serisini görür. Çekilen öğrenci nötr bir ekran görür ("Skorun hazır…") ve
   dilerse "👀 Göster" ile fikrini değiştirir. Tam listede çekilen öğrencinin adı
   **🎭** ile maskelenir, sıra yeri korunur. Kimin çekildiği diğerlerine sızmaz.

**"🙈 Sıralamayı gizle"** ayrı bir düğmedir: açıkken o tur podyum sahnesi dahil
hiçbir sıralama gösterilmez.

## Takım modu

Mekanik takım çalışmasına **uygun bulundu** (özellikle "Kopyala": eşler aynı
yapıyı birlikte kurar), bu yüzden takım modu eklendi.

* Öğrenciye görünen oda kodu yoktur; öğretmen panelden açar, sunucu öğrencileri
  otomatik ikişerli (ya da seçilen boyutta) ayırır. Takımlar Socket.io odalarıdır.
  Öğretmen eşleşmeleri elle değiştirebilir ve "🔀 Karıştır" diyebilir.
* Takım kurulunca öğrenciler kısa bir **takım hazırlığı** ekranı görür: hazır
  isim önerilerinden seçerler veya yazarlar, renk paletinden renk belirlerler
  (ilk onaylayan geçerlidir). Uygunsuz isimleri öğretmen panelden değiştirebilir.
* Takım içi durum **canlıdır** (birinin ızgaraya koyduğu küp eşinde anında görünür),
  puan takım adına yazılır, kopan üye geri gelince aynı takıma döner, soru iptali
  ve elle puan düzeltme takım bazında çalışır.

## Bekleme mini oyunları

Öğrenci soruyu bitirip diğerlerini beklerken ekranında küçük bir oyun belirir.
Tamamen istemcide çalışır, sunucuya yük bindirmez, asıl oyunun puanına **hiçbir
etkisi yoktur** (yalnız kozmetik bekleme rekoru). Yeni tur başladığı an mini oyun
kaybolur; öğrenci hiçbir şeye basmak zorunda kalmaz.

Katalogdan seçilen üçlü (her beklemede rastgele biri):

1. **📡 Sinyal Kulesi** (4-Simon) — diziyi tekrarla
2. **⚡ Hızlı Hesap** (11-Hızlı işlem kartları)
3. **🏃 Blok Koşusu** (12-Engelden atlama koşusu, temaya uyarlandı: bloklar)

Elenenler: balon patlatma, yıldız yakalama ve top sektirme (istek üzerine);
ayrıca mini labirent ve piksel boyama, asıl oyunun uzamsal/ızgara mekaniğine
benzediği için seçilmedi.

---

## Arayüz ilkeleri

* Türkçe, sıcak ve oyunlaştırılmış ton. Font: Poppins.
* Palet gruba göre değişir: `e` parlak-sıcak, `i` enerjik-doygun, `c` koyu zemin +
  canlı vurgu. Kurumsal/soluk paletler kullanılmaz.
* **Renk körlüğü**: bilgi asla yalnız renkle verilmez. Küp yüzleri glif + doku
  (nokta/çizgi/kare/çapraz/dalga) taşır; dolu ızgara kareleri hem renkli hem
  taramalıdır; blok yüzleri farklı dokularla ayrışır; düğmelerde renkle birlikte
  ikon ve metin bulunur.
* Animasyonlar yalnız geri bildirim ve geçiş anlarında oynar (sürekli dönen dekor
  yok); `prefers-reduced-motion` desteklenir.
* Sesler Web Audio ile üretilir, varsayılan **açık ama kısıktır**, 🔊/🔇 düğmesiyle
  kapatılır, tercih hatırlanır.
* Dokunma hedefleri ≥46px, gövde metni 17px, mobil/tablet uyumlu.

## Öğretmen kısayolları

| Tuş | İşlev |
|---|---|
| `Boşluk` | Duraklat / Devam |
| `N` | Sonraki görev |
| `1` `2` `3` | İstasyon 1/2/3'ü aç |
| `S` | Sıralama gösterimini başlat (10 sn) |
| `Enter` | Onay aşamasında sıralamayı gönder |
| `Esc` | Sıralama ekranını kapat |

Düğme renk kodu: **yeşil** başlat/devam · **sarı** duraklat · **kırmızı** turu
bitir, soruyu iptal et, sıfırla (yıkıcı olanlar onay sorar ve diğerlerinden ayrı
durur) · **mavi/gri** gezinme ve bilgi.

---

## Dosya yapısı

```
server.js              Express + Socket.io + öğretmen girişi
src/auth.js            .env okuyucu, çerez tabanlı şifre kontrolü
src/content.js         İçerik yükleme, öğrenci paketini temizleme, cevap denetimi
src/state.js           Oyuncular, takımlar, oyun durumu, sıralama
src/views.js           İstemcilere giden görünüm paketleri
src/rounds.js          Tur yaşam döngüsü, puanlama, iptal, sıfırlama
src/reveal.js          Üç aşamalı sıralama gösterimi, rozetler, final
src/scoring.js         Puan formülü
public/index.html      Öğrenci ekranı
public/teacher.html    Öğretmen paneli
public/js/render.js    CSS 3D çizim (açınım, küp, yapı, görünüş ızgarası)
public/js/stations.js  Üç istasyonun görev ekranları + inşa ızgarası
public/js/screens.js   Sonuç sahnesi, sıralama, final
public/js/minigames.js Bekleme mini oyunları
public/js/fx.js        Ses + konfeti + sayaç animasyonu
public/js/app.js       Öğrenci istemcisi
data/spatial.json      Tüm içerik (üretilmiş + doğrulanmış)
tools/                 İçerik üreticisi, geometri kitaplığı, duman testi
```

---

## `data/spatial.json` şeması

JSON yorum desteklemediği için şema burada belgelenir.

```jsonc
{
  "version": 1,
  "stations": [ { "id": "acinim", "name": "Açınım Avcısı", "emoji": "📦", "desc": "…" } ],
  "ladder": { "e": "i", "i": "c", "c": "c" },   // erken bitirene verilecek üst katman
  "groups": {
    "e": {                       // "grup" alanı: e | i | c (gerekirse p)
      "grup": "e",
      "tasks": { "acinim": [ /*12*/ ], "dondur": [ /*12*/ ], "kopyala": [ /*12*/ ] },
      "star":  [ { "id": "star-e-1", "station": "acinim", "prompt": "…" } ]
    },
    "i": { … }, "c": { … }
  }
}
```

### Ortak görev alanları

| Alan | Açıklama |
|---|---|
| `id` | `acinim-c-7` (katman harfi içerir → öğrenciye **gitmez**) |
| `station` | `acinim` \| `dondur` \| `kopyala` |
| `kind` | `net2cube` \| `cube2net` \| `validity` \| `view` \| `hidden` \| `build` |
| `tier` | `e` \| `i` \| `c` (öğrenciye **gitmez**) |
| `timeLimit` | saniye |
| `prompt`, `hint` | ekranda görünen metinler |
| `options` | tam 4 seçenek (inşa görevlerinde yok) |
| `answer` | doğru seçeneğin indeksi (öğrenciye **gitmez**) |
| `explain` | öğretmen için gerekçe (öğrenciye **gitmez**) |

### Türlere özel alanlar

```jsonc
// yüz nesnesi: s = glif, c = zemin rengi, p = doku kimliği (renk körlüğü için)
"net":  { "w": 4, "h": 3,
          "cells": [[2,0],[0,1],…],          // 6 hücre, (x,y), y yukarı
          "faces": [ {"s":"🍎","c":"#ffd9e0","p":"nokta"}, … ] },  // cells ile aynı sırada
"cube": { "front": {…}, "top": {…}, "right": {…} },                // görünen üç yüz
"options": [ {"type":"cube","cube":{…}} | {"type":"net","net":{…}}
           | {"type":"grid","cols":3,"rows":3,"grid":[[0,1,1],…]}
           | {"type":"number","value":8} ],
"structure": { "cells": [[x,y,z],…], "box": {"w":4,"d":4,"h":3},
               "spin": "y" | "xy", "view": "top" | "front" | "right" },
"build": { "box": {…}, "mode": "2d" | "iso", "cellCount": 9 },
"target": [[x,y,z],…]        // inşa görevinin hedefi (ekranda zaten görünür)
```

Eksen sözleşmesi: `x` sağa, `y` derinlik (uzaklaşan), `z` yukarı.
Üstten görünüm = (x, y), önden = (x, z), sağdan = (y, z).

---

## İçeriğin matematiksel doğruluğu

Görevler elle yazılmadı; `tools/` altındaki geometri kitaplığıyla **üretildi ve
doğrulandı**. `npm run content` çıktısı:

```
✅ data/spatial.json yazıldı
   Grup başına 12 görev × 3 istasyon × 3 grup = 108 görev
   1285 bağımsız doğrulama geçti (katlama, izdüşüm, temas yüzü).
   Geçerli açınım: 11 / geçersiz çeldirici havuzu: 24
```

* **Açınım geçerliliği** — Tüm 6 hücreli poliominolar üretilir (35 serbest
  heksomino), her biri küp ızgara üzerinde **yuvarlanarak** katlanır. Altına gelen
  6 küp yüzü farklıysa açınım geçerlidir. Sonuç: tam olarak **11 geçerli**,
  24 geçersiz. `c` katmanının "küp oluşturmaz" çeldiricileri bu 24'lük havuzdan
  gelir — yani gerçekten geçersizdirler, ve `c` katmanı 11 geçerli açınımın
  **tamamını** en az bir kez gösterir (üretimde şart koşulur).
* **Küp seçenekleri** — Bir (ön, üst, sağ) üçlüsünün mümkün olup olmadığı, küpün
  **24 dönme durumunun tamamı** denenerek belirlenir. Doğru seçenek en az bir
  dönmeyle elde edilir; üç çeldiricinin **hiçbiri** hiçbir dönmeyle elde edilemez
  (ör. iki yüzü yer değiştirmek ayna görüntüsü üretir — döndürmeyle asla oluşmaz).
  "Küpü oluşturan açınım hangisi?" sorusunda da çeldirici açınımların o üçlüyü
  üretemediği tek tek denetlenir, böylece **ikinci bir doğru cevap oluşamaz**.
* **Görünüşler** — Doğru seçenek yapının gerçek izdüşümüdür; çeldiriciler ya
  başka bir yönden bakışıdır ya da 1-2 hücre farklıdır, dördü de birbirinden farklıdır.
* **Temas yüzü** — "Kaç yüz görünmez?" cevabı, komşu küp çiftleri sayılarak
  bulunur (her çift 2 yüz gizler).
* Üretimden sonra tüm görevler, üreticiden **bağımsız** bir doğrulayıcıdan geçer
  (açınımlar tekrar katlanır, izdüşümler tekrar hesaplanır); tek bir tutarsızlıkta
  dosya yazılmaz.

**Bilinçli sadeleştirme:** Yüzlerin kendi içindeki dönüklüğü (bir emojinin küp
üzerinde yan yatması) yok sayılır — semboller daima dik çizilir. Sorular yalnız
**hangi yüzün nerede olduğunu** sorar; bu haliyle tüm cevaplar tektir ve
doğrulama eksiksizdir.

---

## Kabul ölçütleri karşılığı

| Ölçüt | Karşılığı |
|---|---|
| 60fps akıcı döndürme | Yalnız kapsayıcının `transform`'u animasyonlanır (`will-change: transform`), düzen/boyama tetiklenmez; blok sayısı ≤9 |
| Renk körlüğü | Glif + doku + renk birlikte; ızgara ve blok yüzleri taramalı; düğmelerde ikon + metin |
| `c` çeldiricileri doğrulanmış | Geçersiz açınımlar 24'lük hesaplanmış havuzdan; her seçenek üretim sonrası bağımsız olarak yeniden katlanarak sınanır |
