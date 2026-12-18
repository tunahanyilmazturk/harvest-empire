# Ekonomi ve Dengeleme

Tüm sayılar veri dosyalarındadır; mantık dosyalarında sabit değer yoktur.
- Ürünler: `src/data/products.ts` · Binalar: `src/data/buildings.ts` · Aşamalar: `src/data/stages.ts` · Genel ayarlar: `src/data/config.ts` · Mağaza: `src/data/shop.ts` · Görevler: `src/data/quests.ts`
- Formüller: `src/game/economy.ts` (saf fonksiyonlar)

## Formüller
- **Geliştirme maliyeti** (seviye L'den n seviye): `base · g^(L-1) · (g^n − 1)/(g − 1)`
- **MAKS:** `n = ⌊log(gold·(g−1)/first + 1) / log g⌋`
- **Üretim:** parti/döngü = `seviye × çıktıÇarpanı(kilometre taşları)`; döngü süresi = `temel / (hızÇarpanı × yöneticiHızı)`
- **İşleme:** girdi stoğu yetersizse kısmi parti çalışır (tam sayı parti).
- **Depo kapasitesi:** `(temel + seviyeBaşı·(L−1)) × kilometreTaşı × yönetici`; Ambar = ham, Depo = işlenmiş, ürünler kapasiteyi paylaşır.
- **Kamyon:** kapasite `(12 + 8·(L−1)) × kTaşı`, sefer `10 sn / hız`; satış yarı yolda (pazarda) gerçekleşir.
- **Satış fiyatı:** `temelFiyat × pazarÇarpanı × aşamaÇarpanı × (1 + başak·0,02) × bonus`
- **Pazar çarpanı:** `(1 + 0,06·(L−1)) × kTaşı × yönetici`
- **"Fazlası" yedeği:** ürünü tüketen her bina için `girdi × parti × 2`
- **XP eşiği:** `30 · seviye^1,55`
- **Miras:** `⌊50 · √(turKazancı / 1e9)⌋`, asgari tur kazancı 1Mn

## Ürünler
| Ürün | Kategori | Temel fiyat | Varsayılan satış |
| --- | --- | --- | --- |
| Buğday | ham | 1 | Fazlası |
| Un | işlenmiş | 3,6 | Fazlası |
| Ekmek | işlenmiş | 17 | Sat |
| Süt | ham | 60 | Fazlası |
| Peynir | işlenmiş | 420 | Sat |
| Elma | ham | 2.600 | Fazlası |
| Meyve suyu | işlenmiş | 15.000 | Sat |
| Yün | ham | 2.600 | Fazlası |
| İplik | işlenmiş | 10.000 | Fazlası |
| Kazak | işlenmiş | 52.000 | Sat |
| Domates | ham | 90.000 | Fazlası |
| Konserve | işlenmiş | 650.000 | Sat |
| Şeker Pancarı | ham | 500.000 | Fazlası |
| Şeker | işlenmiş | 3.200.000 | Fazlası |
| Pasta | işlenmiş | 18.000.000 | Sat |

## Binalar
| Bina | İnşa | Gel. tabanı | Büyüme | Tarif | Döngü | İşçi | Yönetici (sv) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Buğday Tarlası | başta | 12 | 1,16 | → 4 buğday | 5 sn | 60 | 3B (25) |
| Ambar | başta | 25 | 1,18 | kap. 60 +40/sv | – | – | 2,5B (15) |
| Değirmen | 120 | 60 | 1,17 | 2 buğday → 1 un | 4 sn | 500 | 20B (25) |
| Fırın | 1,2B | 500 | 1,18 | 3 un → 1 ekmek | 6 sn | 5B | 200B (25) |
| Depo | başta | 60 | 1,18 | kap. 40 +30/sv | – | – | 6B (15) |
| Nakliye | başta | 30 | 1,18 | kap. 12 +8/sv | 10 sn | 200 | 8B (25) |
| Pazar | başta | 200 | 1,22 | fiyat +%6/sv | – | – | 15B (10) |
| İnek Ahırı (A2) | 40B | 900 | 1,18 | 2 buğday → 1 süt | 6 sn | 60B | 2,4Mn |
| Mandıra (A2) | 150B | 5B | 1,19 | 4 süt → 1 peynir | 8 sn | 250B | 10Mn |
| Elma Bahçesi (A3) | 3Mn | 50B | 1,19 | → 2 elma | 8 sn | 5Mn | 200Mn |
| Meyve Suyu (A3) | 10Mn | 120B | 1,20 | 3 elma → 1 su | 10 sn | 20Mn | 800Mn |
| Koyun Çiftliği (A3) | 400Mn | 1,5Mn | 1,19 | → 2 yün | 9 sn | 400Mn | 15Mr |
| İplik Fabrikası (A3) | 2Mr | 6Mn | 1,20 | 2 yün → 1 iplik | 8 sn | 1,5Mr | 60Mr |
| Tekstil Atölyesi (A3) | 8Mr | 20Mn | 1,20 | 3 iplik → 1 kazak | 12 sn | 6Mr | 250Mr |
| Sera (A4) | 25Mr | 2Mn | 1,19 | → 2 domates | 10 sn | 40Mr | 1,5Tn |
| Konserve Fabrikası (A4) | 80Mr | 5Mn | 1,20 | 3 domates → 1 konserve | 12 sn | 150Mr | 6Tn |
| Şeker Pancarı Tarlası (A4) | 5Tn | 400Mn | 1,20 | → 2 pancar | 10 sn | 8Tn | 40Tn |
| Şeker Fabrikası (A4) | 15Tn | 1,2Mr | 1,21 | 3 pancar → 1 şeker | 12 sn | 25Tn | 150Tn |
| Pastane (A4) | 40Tn | 4Mr | 1,21 | 2 şeker + 4 süt → 1 pasta | 14 sn | 60Tn | 500Tn |

(B = bin, Mn = milyon, Mr = milyar, Tn = trilyon)

**Kilometre taşları (üretim):** 10: hız×2 (görünüm 1), 25: hız×2 (görünüm 2), 50: üretim×2 (görünüm 3), 100/150/200: üretim×2, 250: üretim×3.
Depo, kamyon ve pazarın kendi merdivenleri vardır (buildings.ts).

## Aşamalar
| Aşama | Gerekli tur kazancı | Kalıcı kâr |
| --- | --- | --- |
| 1 Aile Çiftliği | 0 | ×1 |
| 2 Modern İşletme | 60B | ×1,25 |
| 3 Üretim Tesisleri | 40Mn | ×1,5 |
| 4 Endüstriyel Kompleks | 300Mr | ×2 |
| 5 Tarım İmparatorluğu | 1 katrilyon | ×3 (prestij gerektirir) |

## Tempo hedefleri (test botu ile doğrulanır)
`npm test` içindeki açgözlü bot sürekli aktif oynar (her saniye dokunur, en ucuz geliştirmeyi alır). Güncel sonuç:
- Aşama 2 ≈ 29 dk · Aşama 3 ≈ 59 dk · Aşama 4 ≈ 3,4 sa · Aşama 5: 8 saatte ulaşılamaz (prestij şart); 8 saatte tur kazancı ≈ 607 Tn, Aşama 4 ≈ 3,0 sa (v0.5: 595 Tn, v0.1: 1,5 Tn · v0.2: 48 Tn sebze zinciriyle · v0.3: 159 Tn liman ve ihracatla · v0.4: ≈ 210 Tn sözleşmelerle · v0.5: şeker zinciriyle). Bot sabit bir rastgele tohumla çalışır, sipariş ve sözleşme teklifleri her koşuda aynıdır. Tohum değişince sonuç ≈ 440–750 Tn arasında oynar.
- v0.2'den itibaren bot, açılmış ve "erişilebilir" (fiyatı tur kazancının yarısından az) bir bina varsa ona para biriktirir; gerçek oyuncu davranışına daha yakın.
Gerçek oyuncu daha yavaş ve idle oynar; bu değerler alt sınırdır. Test, Aşama 2'nin 5–60 dk, Aşama 3'ün 4 saat içinde olmasını ve sebze zincirinin kurulmasını zorunlu tutar — dengelemeyi değiştirirken testleri çalıştırın.

## Yün zinciri dengesi (v0.6)
- İlk deneme (yün 6B, iplik 28B, kazak 200B; inşa 80Mn/250Mn/1Mr) Aşama 4'ü 3,4 saatten 2,1 saate çekti ve Aşama 5'i 7,9 saatte açtı. Fiyatlar ≈ %60–75 düşürüldü, inşa maliyetleri 5–8 kat artırıldı.
- Sonuç (sabit tohumlu bot): Koyun Çiftliği 1,2 sa, İplik Fabrikası 1,3 sa, Tekstil 1,6 sa; Aşama 4 ≈ 3,0 sa; 8 saatte ≈ 607 Tn.
- Bot gerçek oyuncudan hızlıdır (sürekli dokunur, en ucuzu alır); gerçek oyuncuda zincir Aşama 3'ün ortasına yayılır.

## Şeker zinciri dengesi (v0.5)
- İlk deneme (pancar 1,2Mn, şeker 8Mn, pasta 45Mn; inşa 0,6/2/6 Tn) botu 6,4 saatte Aşama 5'e taşıdı, bu da "Aşama 5 prestij ister" kuralını bozdu. Fiyatlar ≈ %60 düşürüldü, inşa ve geliştirme maliyetleri 3–10 kat artırıldı.
- Sonuç (sabit tohumlu bot): Liman 4,5 sa, Pancar Tarlası 5,3 sa, Şeker Fabrikası 6,1 sa, Pastane 6,7 sa. 8 saatte ≈ 595 Tn, Aşama 5 (1 katrilyon) ulaşılamıyor.
- Pasta, katma değer oranı en yüksek ürün (girdi ≈ 6,4Mn → 18Mn, ×2,8). Bu yüzden zincirin sonundaki pahalı Pastane'ye ulaşmak hedef olur.

## Liman ve ihracat (v0.3)
| Bina | İnşa | Gel. tabanı | Büyüme | Kapasite | Sefer | İşçi | Yönetici (sv) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Liman (A4, Nakliye gerekir) | 120Mr | 3Mn | 1,18 | 150 +60/sv | 40 sn | 200Mr (Kaptan) | 8Tn (25), fiyat ×1,25 |

- **İhracat fiyatı:** `satışFiyatı × talep(ürün, zaman) × limanÇarpanı`
- **Talep:** 1800 sn'lik pencerelerde hash ile `0,15 + 0,95·h` aralığında ×1,15–×2,1; son %25'te bir sonraki pencereye doğrusal geçiş. Ülke de aynı hash ile seçilir.
- **Liman çarpanı:** `(1 + 0,01·(L−1)) × yönetici`. İlk sürümde +%2/sv idi; 8 saatlik tempo testinde 258 Tn üretip pazarı gereksiz kıldığı için +%1'e indirildi.
- **Kilometre taşları:** 10: hız ×1,5 (görünüm 1) · 25: kapasite ×2 (görünüm 2) · 50: hız ×1,5 + kapasite ×2 (görünüm 3) · 100: ×3 · 150/200: ×2.
- **Gemi kapasitesi:** `(150 + 60·(L−1)) × kTaşı × Büyük Kasalar (+%50/sv)`.
- **Kaptan:** hazır yük ≥ kapasitenin %60'ı veya 8 sn bekleme → yola çıkar.
- Pazardaki satış fiyatına göre ihracat ortalama ≈ ×1,6–×2,6 öder ama yalnızca "İhraç" işaretli ürünler için ve gemi kapasitesiyle sınırlıdır; kamyon/pazar hâlâ ana kanal olarak kalır.

## İhracat sözleşmeleri (v0.4)
Ayarlar: `CONFIG.contracts` (`src/data/config.ts`), üretim: `makeContract` (`src/game/progression.ts`).
- **Teklif:** en fazla 2, 15 dk geçerli, 90 sn'de bir yenilenir; ilk teklif liman kurulduktan 20 sn sonra.
- **Süre:** 20–40 dk (dakikaya yuvarlanır).
- **Miktar:** `max(20, min(üretimHızı × süre × U(0,30–0,55), gemiKapasitesi × (süre / sefer) × 0,5))`. Üretim tarafı oyuncunun yetişebileceği, gemi tarafı taşıyabileceği miktarı sınırlar.
- **Altın ödülü:** `miktar × satışFiyatı × ortalamaTalep(1,625) × limanÇarpanı × 1,0 × Sadık Müşteriler`; ödeme anında seri çarpanı uygulanır: `1 + 0,1 × min(seri, 5)`. Ödül, ürünlerin normal ihracat satış gelirinin üstüne eklenir (toplamda ≈ ihracat fiyatının iki katı).
- **Elmas:** 4–7.
- **Başarısızlık:** ceza yok, yalnızca seri sıfırlanır ve ürünün eski satış modu geri gelir.
- Tempo botu her teklifi kabul ediyor; 8 saatlik koşuda ≈ 10–14 sözleşme tamamlıyor ve ≈ 16–24 Tn sözleşme ödülü alıyor.

## Miras Mağazası
| Geliştirme | Etki | Seviye maliyetleri (Altın Başak) |
| --- | --- | --- |
| Başlangıç Sermayesi | Tura 500 / 20B / 1Mn / 50Mn / 2Mr altınla başla | 3, 8, 25, 80, 250 |
| Sadık Çalışanlar | İnşa edilen binanın işçisi bedava | 12 |
| Geniş Ambarlar | Depolama +%50 / sv | 4, 9, 20, 45, 100 |
| Büyük Kasalar | Kamyon kapasitesi +%50 / sv | 4, 9, 20, 45, 100 |
| Sadık Müşteriler | Sipariş ödülü +%30 / sv | 5, 12, 30, 70 |
| Gece Bekçisi | Çevrimdışı sınır +2 sa / sv | 6, 15, 40 |

İlk miras genelde Aşama 3 civarında (40Mn tur kazancı ≈ 10 başak) yapılır: ilk tur Başlangıç Sermayesi + bir depolama/kamyon seviyesi alır; ikinci-üçüncü turda Sadık Çalışanlar erken oyunu otomatikleştirir. Harcama kâr bonusunu düşürmez (bkz. GAME_DESIGN.md).

## Darboğaz tasarımı
- Ortak depolar: ham ürünler Ambar'ı paylaşır (buğday, süt, elma) → depo geliştirmesi şart.
- Buğday hem değirmene hem ahıra gider → seviye dengesi önemli.
- Kamyon kapasitesi birim bazlıdır; çok sayıda ucuz ürün (buğday) kamyonu tıkayabilir → satış modlarıyla yönetilir.
- Panel her binada üretim/tüketim hızını ve stoğu gösterir; oyuncu darboğazı görebilir.

## Siparişler ve görev ödülleri
- Sipariş miktarı ≈ üretici binanın 45–135 sn'lik üretimi; ödül = miktar × güncel fiyat × 2,4; %25 şansla 2–4 elmas; 10 dk süre; boş slot 45 sn'de dolar.
- Günlük görev altın ödülü ≈ en iyi binanın 4 dakikalık değeri; elmas 5–8.

## Gelecek gelir modeli ilkeleri (uygulanmadı)
- Elmas her zaman oynayarak kazanılabilir kalır; satın alma sadece hızlandırır.
- İçerik kilidi, ganimet kutusu, zorunlu reklam yok; ödüllü reklamlar isteğe bağlı (örn. çevrimdışı ×2).
