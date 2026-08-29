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

* Öğrenci: `/` → **isim yazmaz, grup seçmez**. Öğretmen paneldeki seti seçince
  ekranda o grubun isim kartları belirir; öğrenci kendi adına dokunup girer
  (bkz. [Sınıf oturumu modeli](#sınıf-oturumu-modeli)). **Oda kodu yok.**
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

## Sınıf oturumu modeli

Öğrenci giriş ekranında **isim yazmaz ve grup seçmez**. Oturumun grubu, öğretmenin
panelden seçtiği sete göre belirlenir; kimlik daima kalıcı listeden gelir.

| Aşama | Öğrenci ekranı |
|---|---|
| Öğretmen henüz set seçmedi | 🧊 Ortam animasyonlu (süzülen küpler), **sayaçsız** bekleme ekranı: “Öğretmenini bekle” |
| Öğretmen grubu seçti | Aynı bağlantıdan, **yenileme gerekmeden** o grubun isim kartlarına döner |
| Öğrenci adına dokundu | Oyuna girer; kartı soluklaşır ve **“🎮 oyunda”** rozeti alır |

* İsim kartları **büyük dokunma hedefleridir**: baş harfli avatar balonu (koddan
  türeyen sabit renk) + isim + durum rozeti. Alınmış kart soluk *ve* kesik
  çerçevelidir *ve* rozet metni taşır — bilgi yalnız renk/solukluk ile verilmez.
* Sunucudan giden pakette **yalnız aktif grubun aktif öğrencileri** vardır. Başka
  grupların isimleri ya da sayısı hiçbir aşamada öğrenci ekranına ulaşmaz; grup
  kodu bile gönderilmez (yalnız görsel tema gider).
* Sunucu istemciye güvenmez: gelen kod, **aktif grubun aktif öğrencisi** değilse
  reddedilir. Alınmış bir karta başkası giremez.
* Öğretmen panelden **🔓 serbest bırak** diyerek kartı yeniden seçilebilir yapar
  (yanlış isme dokunulduğunda).
* Kopan bağlantı: tarayıcıdaki oturum kimliğiyle **sessizce** kaldığı yerden
  devam eder — öğrenci hiçbir şeye yeniden dokunmaz.
* Panelde **🚪 N bekleyen** rozeti, adını henüz seçmemiş açık ekran sayısını gösterir.

> **Karma oturum** (öğrencinin girişte grup seçtiği isteğe bağlı akış) bu oyunda
> uygulanmadı: Uzamsal Atölye tek gruplu sınıf oturumu için tasarlandı.

### Tek grup oturumu

Bir oyun oturumu **tek gruba** aittir. Sahne, lobi ve tüm sayaçlar (“X oyuncu”)
yalnız aktif grubun oyuncularını sayar. Öğretmen oturum ortasında grubu
değiştirirse, eski gruptaki oyuncular sahne dışında kalır:

* Görev almazlar, skor tablosuna ve sayaçlara girmezler; ekranlarında
  “Şu an başka bir grup oynuyor” mesajı belirir.
* Panelde **⚠ Farklı gruptan girenler** başlığı altında ayrı listelenir;
  öğretmen **➡ aktif gruba taşı** ya da **⛔ çıkar** diyebilir.
* Grup değişince takım modu kapatılır ve takımlar dağıtılır (bir oturum tek
  gruba ait olduğu için eski grubun takımları sahnede kalmaz).

### Öğrenci listesi ve misafir

Kimlik kaynağı `data/ogrenciler.json`'dur — **tüm UYCEP Logic oyunlarında aynı
dosya**. Kodlar dönem boyunca sabittir; öğrenci her hafta her oyunda aynı kodu alır.

```jsonc
{
  "_aciklama": "…",
  "guncelleme": "2026-08-29",
  "ogrenciler": [
    { "kod": "E-01", "isim": "Eylül", "grup": "e", "aktif": true }
  ]
}
```

* **Misafir**: Panelden anlık eklenir, `M-01`, `M-02`… kodunu alır ve o oturumluk
  isim kartları arasında görünür. Misafir **indirilen listeye yazılmaz** ve
  **araştırma (kodlu) CSV'sine dahil edilmez**; isimli CSV'de `misafir` sütunuyla
  işaretli olarak durur.
* **Pasifleştirme**: Ayrılan öğrenci silinmez, `aktif:false` yapılır — kaydı ve
  kodu korunur, yalnız giriş kartlarında görünmez.
* Panel değişiklikleri **o oturumda anında** geçerlidir ama diske yazılmaz
  (Render diski kalıcı değildir). Kalıcılık için **⬇ Listeyi İndir** →
  `/teacher/ogrenciler.json` → depodaki dosyanın üzerine koy → push.

---

## Oyun akışı

1. **Hazırlık** — Öğretmen grubu seçer (`e` / `i` / `c`), öğrenciler kendi
   isim kartlarına dokunarak katılır.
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
* **Katılımcı yönetimi** — Öğrenci atma (kısa süre aynı **kodla** giremez), isim
  değiştirme, 🔓 isim kartını serbest bırakma, 🏷 isim kilidi, 🔒 girişleri
  kilitleme, 🙈 isim kartlarını gizleme.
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

## Ölçme ve veri standardı

Her cevap/görev için sunucu **tek bir olay satırı** yazar. Sütun adları UYCEP
Logic'in tüm oyunlarında birebir aynıdır — oyunlar arası birleştirilebilirlik
(ve akademik analiz) buna bağlıdır, bu yüzden **asla değiştirilemez**.

| Sütun | Bu oyunda karşılığı |
|---|---|
| `zaman` | ISO 8601 zaman damgası |
| `oyun` | sabit: `uzamsal-atolye` |
| `set_veya_paket` | **istasyon** kimliği (`acinim` / `dondur` / `kopyala`) |
| `grup` | sınıfın oynadığı grup (`e` / `i` / `c`) |
| `ogrenci_kod` | takma ad (`E-07`) — öğrencinin **adı kayda yazılmaz** |
| `gorev_id` | `data/spatial.json` görev kimliği (ör. `acinim-i-3`) |
| `kategori` | rapor dökümü satırı (ör. `Açınım → Küp`) |
| `chc` | görevin CHC etiketleri, `\|` ile ayrık (ör. `Gv\|Gf`) |
| `zorluk` | görevin katmanı (`e` / `i` / `c`) |
| `sonuc` | `dogru` \| `yanlis` \| `atlandi` |
| `sure_sn` | cevaba kadar geçen süre, 1 ondalık (atlananda boş) |
| `deneme` | bu öğrencinin bu göreve kaçıncı denemesi (1'den başlar) |
| `ipucu_kullanildi` | `1` / `0` |

Kaydedilenler: **tur görevleri**, süresi dolup cevaplanmayanlar (`atlandi`) ve
**tavansız yol** ek görevleri (üst katmandan geldiği için `zorluk` sütununda
üst katman görünür, `deneme` sayacı kendiliğinden artar). Yıldızlı derinlik
görevleri puanlanmadığı için olay kaydına girmez; yanıtları panelde ve karnede
listelenir.

> ⚠️ `ipucu_kullanildi` bu oyunda **her zaman `1`** olur: ipucu görev ekranında
> sürekli açıktır, "ipucunu aç" diye ayrı bir hamle yoktur. Sütun şema
> bütünlüğü için doldurulur; anlamı "görevde ipucu vardı ve öğrenci gördü"
> demektir (ipucusuz bir görev eklenirse `0` yazılır).

### Takma ad (kod)

* Kod **üretilmez**: kalıcı ana listeden (`data/ogrenciler.json`) gelir. Öğrenci
  isim kartına dokunduğu an o koda bağlanır ve her hafta her oyunda aynı kodu alır.
* Öğretmen ismi değiştirse de kod aynı kalır; öğrenci atılsa bile eşleme tabloda
  kalır (kayıttaki kod hep bir isme çözülebilsin diye).
* Misafirler `M-01`, `M-02`… kodunu alır (bkz. [Öğrenci listesi ve misafir](#öğrenci-listesi-ve-misafir)).
* İsim ↔ kod eşlemesi **yalnız öğretmen panelinde** yaşar (Öğrenciler
  tablosundaki `Kod` sütunu). Öğrenci istemcisine giden hiçbir pakette kod,
  eşleme tablosu veya olay kaydı bulunmaz.

### CSV dışa aktarım

Panelde **📈 Ölçme ve raporlar** kartından tek tık. CSV her zaman oturumdaki
**TÜM öğrencileri tek dosyada** içerir.

| Mod | İçerik | Misafir | Kullanım |
|---|---|---|---|
| **Kodlu** | tam olarak standart 12 sütun | **dışarıda** | araştırma / birleştirme |
| **İsimli** | aynı 12 sütun + sonda `ogrenci_ad`, `misafir` | işaretli olarak **içeride** | veli raporu |

Misafir kaydı standardın “CSV'de misafir işaretiyle tutulur **ve araştırma setine
dahil edilmez**” kuralını böyle karşılar: isimli dosyada `misafir=1` sütunuyla
durur, araştırma dosyasına hiç girmez.

İsimli mod standart sütunları **değiştirmez**, sonuna bir sütun **ekler** —
böylece dosya hem veli için okunur kalır hem de araştırma tarafında şema
bozulmadan birleştirilebilir.

Dosya adı standardı: `<oyun>_<grup>_<tarih>.csv` →
`uzamsal-atolye_i_2026-08-26.csv` (isimli modda `…_isimli.csv`).

> **Veri bellekte tutulur.** Render'ın diski kalıcı değildir; sunucu yeniden
> başlarsa oturumun kaydı kaybolur. Oyun finale gelince panelde büyük bir
> **"📥 Ders bitti — raporu indirmeyi unutma!"** hatırlatması belirir.
> "♻ Sıfırla" puanları temizler ama **ölçüm kayıtlarını silmez**.

### Öğrenci Raporu ekranı

Öğrenciler tablosunda **📄 rapor** düğmesi tek ekranlık bir özet açar:

* genel doğruluk yüzdesi, doğru/toplam görev, ortalama süre, en uzun seri
* **kategori bazlı doğruluk dökümü** (oran çubuğu + sayı + yüzde bir arada —
  bilgi asla yalnız renkle verilmez)
* istasyon dökümü, rozetler, ek görevler, yıldızlı görev yanıtları
* önceki oturum CSV'si yüklüyse **"geçen oturuma göre değişim"** satırı

### Yazdırılabilir veli karnesi (A4)

| Düğme | Çıktı |
|---|---|
| Rapor ekranındaki **🖨 Yazdırılabilir rapor (A4)** | tek öğrenci, tek sayfa |
| Ölçme kartındaki **🖨 Tüm Karneleri İndir** | sınıftaki her öğrenci için **bir A4 sayfa**, tek belge |

Karne sade ve veli diline uygundur: kategori adlarının yanında jargonsuz birer
açıklama durur ("Açık kâğıdı zihninde katlayıp hangi kutunun oluştuğunu bulma"),
kademe `e/i/c` yerine **Başlangıç / Gelişim / İleri** diye yazılır ve altta
"bu bir sınav sonucu değildir" notu bulunur. Sayfa tarayıcıda açılır; **Yazdır →
PDF olarak kaydet** ile çıktı alınır. Veli toplantısı öncesi tüm evrak tek
tıkla hazırdır.

### Önceki oturumla karşılaştırma

Ölçme kartındaki **📥 Önceki oturum CSV'sini yükle** ile geçen dersin dosyası
okunur (kodlu da isimli de olur). Eşleştirme önce **koda**, kod tutmazsa
**isme** bakar. Yüklendiğinde hem rapor ekranında hem karnede "geçen oturuma
göre değişim" satırı belirir.

### Gizlilik

Bu bölümdeki hiçbir şey öğrenci ekranında görünmez: kod, olay kaydı, CHC
etiketi, kategori dökümü, karne ve CSV rotalarının tamamı öğretmen çerezi
ister (`/teacher/rapor.csv`, `/teacher/karne`, `/teacher/karneler` → çerezsiz
`403`). Zorluk gizliliği ve sıralama kuralları aynen sürer.

---

## Öğretmen paneli düzeni

Panel açılır-kapanır (akordeon) bölümlerden oluşur; üstü hep sade kalır.
Bölüm başlıkları kapalıyken de tek satırlık özet gösterir.

| Bölüm | Varsayılan | İçerik |
|---|---|---|
| 🎛 **Oyun akışı** | **AÇIK** | Set/grup seçimi, istasyon açma, başlat/duraklat/ilerlet, iptal/sıfırla |
| 📡 **Canlı durum** | **AÇIK** | Skor tablosu, sahnedeki öğrenciler, ⚠ farklı gruptan girenler |
| 📊 Sıralama sahnesi | kapalı | Üç aşamalı sıralama gösterimi |
| 🤝 Takım modu | kapalı | Takım kurma, karıştırma, taşıma |
| 📈 Raporlar ve CSV | kapalı | Dışa aktarım, karneler, önceki oturum (ders bitince kendiliğinden açılır) |
| ⚙ Ayarlar | kapalı | Kilitler, sıralama gizleme, günlük, derinlik görevi yanıtları |
| 🧑‍🎓 **Öğrenci Listesi yönetimi** | kapalı (**en sonda**) | Liste görüntüleme, ekleme/düzenleme/pasifleştirme, misafir, ⬇ Listeyi İndir |

Öğrenci Listesi bölümünde **grup** ve **aktif/pasif/misafir** filtreleri ile
**isim/kod arama kutusu** bulunur.

---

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
src/roster.js          Kalıcı öğrenci listesi (isim ↔ kod), misafir, liste indirme
src/socket-teacher.js  Öğretmen paneli socket olayları
src/measure.js         Ölçme standardı: 12 sütunluk olay kaydı, CSV, öğrenci raporu
src/karne.js           A4 yazdırılabilir veli karnesi (tek / toplu)
public/index.html      Öğrenci ekranı
public/teacher.html    Öğretmen paneli
public/js/render.js    CSS 3D çizim (açınım, küp, yapı, görünüş ızgarası)
public/js/stations.js  Üç istasyonun görev ekranları + inşa ızgarası
public/js/screens.js   Sonuç sahnesi, sıralama, final
public/js/minigames.js Bekleme mini oyunları
public/js/fx.js        Ses + konfeti + sayaç animasyonu
public/js/lobby.js     Sınıf oturumu girişi: bekleme ekranı, ortam animasyonu, isim kartları
public/js/app.js       Öğrenci istemcisi
public/js/teacher.js   Öğretmen paneli kumandası
public/js/teacher-rapor.js  Panelin ölçme/rapor bölümü (CSV, karne, rapor ekranı)
public/js/teacher-liste.js  Panelin Öğrenci Listesi yönetim bölümü
data/spatial.json      Tüm içerik (üretilmiş + doğrulanmış)
data/ogrenciler.json   Kalıcı isim ↔ kod listesi (tüm oyunlarda AYNI dosya)
tools/                 İçerik üreticisi, geometri kitaplığı, duman testi
```

---

## `data/spatial.json` şeması

JSON yorum desteklemediği için şema burada belgelenir.

```jsonc
{
  "version": 1,
  "stations": [ { "id": "acinim", "name": "Açınım Avcısı", "emoji": "📦",
                  "desc": "…", "chc": ["Gv","Gf"] } ],
  // görev türü → ölçme etiketleri (her görev bundan damgalanır; yedek çözüm)
  "taskMeta": { "net2cube": { "chc": ["Gv","Gf"], "kategori": "Açınım → Küp" }, … },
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
| `chc` | CHC etiketleri, ör. `["Gv","Gf"]` (öğrenciye **gitmez**) |
| `kategori` | rapor dökümü satır adı, ör. `Açınım → Küp` (öğrenciye **gitmez**) |

CHC eşlemesi: birincil alan her istasyonda **Gv** (görsel-uzamsal işleme);
ikincil alan görev türüne göre değişir — açınım görevlerinde **Gf** (akıcı akıl
yürütme), görünüş bulmada **Gs** (işlem hızı), gizli yüz saymada **Gq** (nicel
akıl yürütme), yapı kopyalamada **Gsm** (çalışma belleği). Etiketler
`tools/generate-spatial.js` içindeki `TASK_META` tablosundan basılır.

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
   1402 bağımsız doğrulama geçti (katlama, izdüşüm, temas yüzü).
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
| Ölçme standardı | 12 sütunlu olay kaydı sabit adlarla; takma ad; isimli/kodlu tek dosya CSV; öğrenci raporu; tek ve toplu A4 karne — hepsi `node tools/smoke-test.js` içinde sınanır |
| Sınıf oturumu modeli | Öğrenci isim yazmaz/grup seçmez; sayaçsız bekleme → set seçilince yenilemesiz isim kartları; başka grupların isimleri pakete hiç girmez — duman testinde sınanır |
| Misafir | Panelden `M-01`… kodlu anlık ekleme; kalıcı listeye ve araştırma CSV'sine girmez — duman testinde sınanır |
