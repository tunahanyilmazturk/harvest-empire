# Ekonomi ve Dengeleme

Tüm sayılar veri dosyalarındadır; mantık dosyalarında sabit değer yoktur.
- Ürünler: `src/data/products.ts` · Binalar: `src/data/buildings.ts` · Aşamalar: `src/data/stages.ts` · Genel ayarlar: `src/data/config.ts` · Mağaza: `src/data/shop.ts` · Görevler: `src/data/quests.ts`
- Formüller: `src/game/economy.ts` (saf fonksiyonlar)

## Formüller
- **Geliştirme maliyeti** (seviye L'den n seviye): `base · g^(L-1) · (g^n − 1)/(g − 1)`
- **MAKS:** `n = ⌊log(gold·(g−1)/first + 1) / log g⌋`
- **Üretim:** parti/döngü = `seviye × çıktıÇarpanı(kilometre taşları)`; döngü süresi = `temel / (hızÇarpanı × yöneticiHızı × Usta Eller)`
- **İşleme:** girdi stoğu yetersizse kısmi parti çalışır (tam sayı parti).
- **Depo kapasitesi:** `(temel + seviyeBaşı·(L−1)) × kilometreTaşı × yönetici`; Ambar = ham, Depo = işlenmiş, ürünler kapasiteyi paylaşır.
- **Kamyon:** kapasite `(12 + 8·(L−1)) × kTaşı`, sefer `10 sn / hız`; satış yarı yolda (pazarda) gerçekleşir.
- **Satış fiyatı:** `temelFiyat × pazarÇarpanı × aşamaÇarpanı × (1 + başak·0,02) × bonus`
- **Pazar çarpanı:** `(1 + 0,06·(L−1)) × kTaşı × yönetici`
- **"Fazlası" yedeği:** ürünü tüketen her bina için `girdi × parti × 2`
- **XP eşiği:** `30 · seviye^1,55`
- **Miras:** `⌊8 · √(turKazancı / 1e12)⌋`, asgari tur kazancı 20Mr (v0.7; eskisi `⌊50 · √(…/1e9)⌋`)

## Ürünler
| Ürün | Kategori | Temel fiyat | Varsayılan satış |
| --- | --- | --- | --- |
| Buğday | ham | 1 | Fazlası |
| Un | işlenmiş | 3,6 | Fazlası |
| Ekmek | işlenmiş | 17 | Sat |
| Süt | ham | 60 | Fazlası |
| Peynir | işlenmiş | 420 | Sat |
| Balık | ham | 140 | Fazlası |
| Tütsülenmiş Balık | işlenmiş | 760 | Sat |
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
| Bal | ham | 60.000.000 | Fazlası |
| Zeytin | ham | 40.000.000 | Fazlası |
| Zeytinyağı | işlenmiş | 260.000.000 | Fazlası |
| Kahvaltı Sepeti | işlenmiş | 1.300.000.000 | Sat |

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
| Balıkçı İskelesi (A2) | 400B | 9B | 1,18 | → 1 balık | 5 sn | 600B | 24Mn |
| Balık Tütsühanesi (A2) | 1,5Mn | 30B | 1,19 | 3 balık → 1 tütsülenmiş | 9 sn | 2,2Mn | 80Mn |
| Elma Bahçesi (A3) | 3Mn | 50B | 1,19 | → 2 elma | 8 sn | 5Mn | 200Mn |
| Meyve Suyu (A3) | 10Mn | 120B | 1,20 | 3 elma → 1 su | 10 sn | 20Mn | 800Mn |
| Koyun Çiftliği (A3) | 400Mn | 1,5Mn | 1,19 | → 2 yün | 9 sn | 400Mn | 15Mr |
| İplik Fabrikası (A3) | 1,2Mr | 6Mn | 1,20 | 2 yün → 1 iplik | 8 sn | 1,5Mr | 60Mr |
| Tekstil Atölyesi (A3) | 5Mr | 20Mn | 1,20 | 3 iplik → 1 kazak | 12 sn | 6Mr | 250Mr |
| Sera (A4) | 25Mr | 2Mn | 1,19 | → 2 domates | 10 sn | 40Mr | 1,5Tn |
| Konserve Fabrikası (A4) | 80Mr | 5Mn | 1,20 | 3 domates → 1 konserve | 12 sn | 150Mr | 6Tn |
| Şeker Pancarı Tarlası (A4) | 5Tn | 400Mn | 1,20 | → 2 pancar | 10 sn | 8Tn | 40Tn |
| Şeker Fabrikası (A4) | 15Tn | 1,2Mr | 1,21 | 3 pancar → 1 şeker | 12 sn | 25Tn | 150Tn |
| Pastane (A4) | 40Tn | 4Mr | 1,21 | 2 şeker + 4 süt → 1 pasta | 14 sn | 60Tn | 500Tn |
| Arılık (A5) | 150Tn | 20Mr | 1,20 | → 2 bal | 10 sn | 250Tn | 1,5Kn |
| Zeytinlik (A5) | 400Tn | 50Mr | 1,20 | → 3 zeytin | 12 sn | 600Tn | 3Kn |
| Zeytinyağı Fabrikası (A5) | 1,2Kn | 150Mr | 1,21 | 3 zeytin → 1 zeytinyağı | 12 sn | 2Kn | 10Kn |
| Kahvaltı Konağı (A5) | 4Kn | 500Mr | 1,21 | 2 bal + 1 yağ + 4 peynir + 6 ekmek → 1 sepet | 16 sn | 6Kn | 30Kn |

(B = bin, Mn = milyon, Mr = milyar, Tn = trilyon, Kn = katrilyon)

**Kilometre taşları (üretim):** 10: hız×2 (görünüm 1), 25: hız×2 (görünüm 2), 50: üretim×2 (görünüm 3), 100/150/200: üretim×2, 250: üretim×3.
Depo, kamyon ve pazarın kendi merdivenleri vardır (buildings.ts).

## Aşamalar
| Aşama | Gerekli tur kazancı | Kalıcı kâr |
| --- | --- | --- |
| 1 Aile Çiftliği | 0 | ×1 |
| 2 Modern İşletme | 60B | ×1,25 |
| 3 Üretim Tesisleri | 40Mn | ×1,5 |
| 4 Endüstriyel Kompleks | 300Mr | ×2 |
| 5 Tarım İmparatorluğu | 1,5 katrilyon (v0.15'e kadar 1 katrilyon) | ×3 (prestij gerektirir) |
| 6 Tarım Hanedanı (v0.16) | 1 kentilyon | ×4 (üçüncü tur ve sonrası) |

## Tempo hedefleri (test botu ile doğrulanır)
`npm test` içindeki açgözlü bot sürekli aktif oynar (her saniye dokunur, en ucuz geliştirmeyi alır). Güncel sonuç:
- v0.51: Aşama 2 ≈ 47 dk · Aşama 3 ≈ 81 dk · Aşama 4 ≈ 3,2 sa; ikinci turda Aşama 5 ≈ 2 sa; üçüncü turda Aşama 6 ≈ 2 sa. (Bot hikâye ödüllerini almaz; görevleri izleyen oyuncu daha hızlıdır.)
- Eski sürümler: Aşama 2 ≈ 29 dk · Aşama 3 ≈ 59 dk · Aşama 4 ≈ 3,4 sa · Aşama 5: 8 saatte ulaşılamaz (prestij şart); 8 saatte tur kazancı ≈ 607 Tn, Aşama 4 ≈ 3,0 sa (v0.5: 595 Tn, v0.1: 1,5 Tn · v0.2: 48 Tn sebze zinciriyle · v0.3: 159 Tn liman ve ihracatla · v0.4: ≈ 210 Tn sözleşmelerle · v0.5: şeker zinciriyle). Bot sabit bir rastgele tohumla çalışır, sipariş ve sözleşme teklifleri her koşuda aynıdır. Tohum değişince sonuç ≈ 440–750 Tn arasında oynar.
- v0.2'den itibaren bot, açılmış ve "erişilebilir" (fiyatı tur kazancının yarısından az) bir bina varsa ona para biriktirir; gerçek oyuncu davranışına daha yakın.
Gerçek oyuncu daha yavaş ve idle oynar; bu değerler alt sınırdır. Test, Aşama 2'nin 5–60 dk, Aşama 3'ün 4 saat içinde olmasını ve sebze zincirinin kurulmasını zorunlu tutar — dengelemeyi değiştirirken testleri çalıştırın.

## Bölge dengesi (v0.15)
| Bölge | Aşama | Fiyat | Kâr | Elmas |
| --- | --- | --- | --- | --- |
| Nehir Ötesi Ovası | 2 | 750B | ×1,05 | 5 |
| Çam Ormanı | 3 | 500Mn | ×1,08 | 10 |
| Göl Kıyısı | 4 | 3Tn | ×1,10 | 15 |
| Yayla | 5 | 10Kn | ×1,12 | 25 |
- Bonuslar çarpılır (dördü birden ≈ ×1,38) ve `globalProfitMult` içinde `regionProfitMult` olarak uygulanır. Değerler `src/data/regions.ts`.
- Fiyatlar, aşamaya girildiğinde oyuncunun birkaç–on dakikalık geliri olacak şekilde seçildi; bonus bu bedeli tur içinde rahatça geri öder.
- Bonuslar ilk turda Aşama 5'e prestijsiz ulaşmayı mümkün kılıyordu (bot 7,75 sa). Bunu korumak için Aşama 5 eşiği 1,5 katrilyona çıkarıldı.
- Tempo botu bir bölgeyi fiyatı altınının %20'si veya altındaysa alır: Aşama 2 29,0 dk · Aşama 3 56,8 dk · Aşama 4 2,59 sa (önce 2,75) · ilk turda Aşama 5 yok · ikinci turda Aşama 5 1,73 sa (önce 2,04).

## Bölge zincirleri dengesi (v0.17)
| Bina | Bölge | Aşama | Kurulum | Ürün (fiyat) |
| --- | --- | --- | --- | --- |
| Ayçiçeği Tarlası | Ova | 2 | 2,5M | ayçiçeği (140) |
| Çekirdek Kavurma Evi | Ova | 2 | 8M | kavrulmuş çekirdek (900) |
| Kestane Bahçesi | Orman | 3 | 5B | kestane (4,5K) |
| Kestane Şekercisi | Orman | 3 | 16B | kestane şekeri (26K) |
| Ördek Çiftliği | Göl | 4 | 40T | ördek yumurtası (550K) |
| Erişte Evi | Göl | 4 | 120T | erişte (3M; 2 yumurta + 4 un) |
| Çay Bahçesi | Yayla | 5 | 25Kd | çay yaprağı (220M) |
| Çay Fabrikası | Yayla | 5 | 80Kd | çay (1,5B) |
| Pekmezhane | Bağ | 6 | 100Kn | pekmez (20B) |
| Çömlek Atölyesi | Peri Bacaları | 6 | 300Kn | çömlek (50B) |
| Alabalık Çiftliği | Şelale | 6 | 1Sk | alabalık (120B, soğuk) |
| Dondurmacı | Zirve | 6 | 2Sk | dondurma (300B, soğuk; 6 süt + 2 şeker) |
| Tuzla | Körfez | 6 | 6Sk | deniz tuzu (700B) |
| Pirinç Değirmeni | Çeltik | 6 | 15Sk | pirinç (1,6T) |
| Mermer Atölyesi | Ocak | 6 | 45Sk | mermer (4T) |
| Maden Suyu Tesisi | Travertenler | 6 | 120Sk | maden suyu (10T, soğuk) |
- İç zincirler aynı aşamanın vadi zincirinden pahalı ama daha az verimli başlar: oyuncu bölgeyi aldıktan sonra yatırım yapacak bir yer bulur, ama tempo kaymaz. İmza binaları geliştirme tabanı kurulum/5000, büyüme 1,21.
- Tempo testi (sabit tohum): 1. tur Aşama 4 168,7 dk (zincirsiz 155,4), 2. tur Aşama 4 49,5 dk ve Aşama 5 104,5 dk (51,5 / 103,8). İlk denemelerde fiyatlar yüksekti ve ikinci tur Aşama 5'e 70 dakikada ulaşıyordu; her zincir yaklaşık 5 dakika kazandırıyordu, fiyatlar ve maliyetler buna göre ayarlandı.

## Aşama 6 ve dış halka dengesi (v0.16)
| Bölge | Gerekli komşular | Fiyat | Kâr | Elmas |
| --- | --- | --- | --- | --- |
| Bağ Tepeleri | Ova, Göl | 60Kn | ×1,06 | 30 |
| Peri Bacaları | Ova, Yayla | 200Kn | ×1,08 | 35 |
| Şelale Vadisi | Orman, Göl | 600Kn | ×1,10 | 40 |
| Karlı Zirve | Orman, Yayla | 1,5Sk | ×1,12 | 45 |
| Mavi Körfez | Ova | 4Sk | ×1,15 | 50 |
| Çeltik Basamakları | Göl | 10Sk | ×1,18 | 60 |
| Mermer Ocağı | Orman | 30Sk | ×1,20 | 70 |
| Beyaz Travertenler | Yayla | 80Sk | ×1,25 | 80 |
- Hepsi Aşama 6'da açılır. Sekizi birlikte ≈ ×2,9, iç halkayla birlikte ≈ ×4.
- Eşik seçimi (8 saatlik bot deneyi, tur başına): 1. tur 1,1Kd, 2. tur 3e19, 3. tur 5e22 (ilk saatte 3e21), 4. tur 4e24. 1 kentilyonluk eşik ikinci turda ulaşılamaz, üçüncü turda yaklaşık 2 saatte gelir.
- Fiyatlar Aşama 6'ya girildiğinde birkaç dakikalık gelirle başlıyor; dış halka sonraki turların harcama hedefi.
- Açgözlü bot her şeyi harcadığı için geç bölgeye hiç para biriktiremiyordu. Bot artık fiyatı 10 dakikalık gelirden azsa geç bölge için birikim yapıyor ve parası yetince alıyor; iç bölgelerde %20 kuralı aynı.
- Sonuç (sabit tohum): ilk iki tur değişmedi (Aşama 4 2,59 sa; ikinci turda Aşama 5 1,73 sa, Aşama 6 yok). Üçüncü turda Aşama 6 2,12 sa, bir saat sonra 5 bölge. Test, Aşama 6'nın 5 saat içinde gelmesini ve dörtten fazla bölge alınmasını zorunlu tutar.

### Uzak topraklar (v0.60, Aşama 6)
| Bölge | Gerekli komşular | Fiyat | Kâr | Elmas | Ayrıcalık |
|---|---|---|---|---|---|
| Lavanta Tepeleri | Bağ Tepeleri, Mavi Körfez | 200Sk | ×1,25 | 90 | +%15 sipariş ödülü |
| Balon Vadisi | Peri Bacaları, Mavi Körfez | 500Sk | ×1,25 | 100 | +%10 kamyon hızı |
| Antik Kent | Bağ Tepeleri, Çeltik Basamakları | 1.2Sp | ×1,25 | 110 | +2 sa çevrimdışı süre |
| Flamingo Sazlığı | Şelale Vadisi, Çeltik Basamakları | 3Sp | ×1,25 | 120 | +%15 depo alanı |
| Kale Tepesi | Şelale Vadisi, Mermer Ocağı | 7Sp | ×1,3 | 130 | +%10 satış fiyatı |
| Rüzgâr Sırtı | Karlı Zirve, Mermer Ocağı | 16Sp | ×1,3 | 140 | +%10 üretim hızı |
| Buzul Gölü | Karlı Zirve, Beyaz Travertenler | 40Sp | ×1,3 | 150 | +%20 depo alanı |
| Yanardağ | Peri Bacaları, Beyaz Travertenler | 100Sp | ×1,3 | 170 | +%15 üretim hızı |
| Mercan Adaları | Lavanta Tepeleri, Antik Kent | 250Sp | ×1,35 | 200 | +%25 sipariş ödülü |
| Vaha Çölü | Balon Vadisi, Yanardağ | 600Sp | ×1,35 | 220 | +%15 kamyon hızı |
| Dev Ağaçlar | Flamingo Sazlığı, Kale Tepesi | 1.5Ok | ×1,35 | 240 | +4 sa çevrimdışı süre |
| Yıldız Tepesi | Rüzgâr Sırtı, Buzul Gölü | 4Ok | ×1,4 | 300 | +%20 satış fiyatı |
- Fiyatlar 80Sk'dan sonra her adımda yaklaşık 2–3 kat artar; dördüncü ve sonraki turların hedefidir.
- On ikisi birlikte ≈ ×24; bütün harita ≈ ×96. Ayrıcalıklar şehir hizmetleriyle toplanır (`cityPerk`).

## Bina arabaları (v0.21)
- **Sürüş:** 5 birim/sn; tek yön süresi = yol uzunluğu ÷ 5. Yükleme 1,4 sn, boşaltma 1 sn. Tur = Σ kaynaklar (2 × tek yön + 2,4 sn).
- **Yük (v0.22):** girdi başına max(2 çevrimlik girdi, tüketim/sn × 24 sn × römork çarpanı); yığın sınırı 2 yük. **Tedarik** = yük ÷ (tüketim × tur), en fazla %100.
- **Geliştirmeler (v0.22):** Motor hız ×1 / 1,3 / 1,65 / 2,1 / 2,6 / 3,2, fiyat = sonraki seviye fiyatı × 2 / 5 / 12 / 30 / 75. Römork yük ×1 / 1,5 / 2,1 / 3 / 4,2 / 6, fiyat × 1,5 / 4 / 10 / 25 / 60. Temel tedarik: dokuma %56, konserve %76, pastane %52, erişte evi %32, konak %36, dondurmacı %16; diğerleri %100. Konak: iki geliştirme 1. kademede %51, 2. kademede %88, motor 3 + römork 2 ile %100. Tempo botu (tedarik %100 altındaki binalara, fiyat altının %30'undan azsa en ucuz geliştirme): Aşama 4 194 dk, 8 saatte 782 Tn. Araba, yığında yarım yükten fazla boşluk olan ve stoğu bulunan en boş girdiyi almaya çıkar; bulamazsa 3 sn sonra yeniden dener.
- **Kavşakta yol verme (v0.23):** yalnızca görüntü. Kamyon ve araba sürelerini simülasyon belirler; kavşakta bekleyen araç sonra hızlanıp turuna yetişir. Tempo ve kazanç değişmez. Trafik lambaları (v0.24, Aşama 4) ve yolu geçen köylüler için duran araçlar (v0.25) için de aynısı geçerli. Köylü sohbet balonları (v0.26) yalnızca bilgi verir, ödül vermez.
- **Etkisi:** bol stokta binalar teorik hızın ~%97'sinde çalışır (kayıp yalnızca ilk tur ve boşaltma anları). Tempo botu: Aşama 4 193 dk (önce 191), 8 saatte 683 Tn (önce 715), ikinci turda Aşama 5 2,0 sa (önce 1,86). İlk denemede kamyonlar ara ürünleri araba gelmeden sattığı için kazanç 6 kat düşüyordu; "Fazlası" yedeği bir araba yüküne çıkarılarak giderildi.
- **Örnek rota uzunlukları:** değirmen ← tarla 16, fırın ← değirmen 22, mandıra ← ahır 5,5, konak ← mandıra 89, erişte evi ← değirmen 128, dondurmacı ← ahır (arazi üstü) ~157.

## Kamyon turu ve depo modülleri (v0.20)
- **Tur süresi:** her bacak = oran × (Nakliye sefer süresi ÷ 2 ÷ sınıf hızı × rota) × `travel` (0,62). Oranlar: garaj→Ambar 1,23, garaj→Depo 0,55, depolar arası 0,76, Ambar→pazar 1,73, Depo→pazar 1,05, Ambar→şehir 0,85, Depo→şehir 0,92. Bunlara rampaya yanaşma 1,2 sn, yükleme (dolu kamyon) 2,6 sn ÷ (1 + 0,5·forklift), çıkış 0,9 sn ve boşaltma 1,2 sn eklenir. Tek depolu pazar turu eski sefer süresine yakın tutuldu; tempo botu testi sınırlar içinde geçiyor.
- **Modüller:** fiyat = binanın o seviyedeki geliştirme fiyatı × çarpan (rampa ×12, forklift ×8, raf ×10, soğuk oda/kurutucu ×15). Kademeler bina seviyesiyle açılır: rampa 10/40, forklift 5/20/50/100, raf 15/35/75/150, özel 25/60/120.
- **Etkiler:** rampa sayısı 1 + kademe; yükleme hızı ×(1 + 0,5·kademe); kapasite ×(1 + 0,25·kademe); Soğuk Oda soğuk ürünlerde +%10/kademe, Kurutma Ünitesi soğuk olmayan ham ürünlerde +%8/kademe (satış fiyatına çarpan).
- **Rezerv:** %0/10/25/50; satış, tren ve ihracat bu payın üstündekini alır. İşleyen binalar etkilenmez.
- **Teslimat:** eksik malla 25 sn sonra gidilir; ödül × (teslim edilen ÷ istenen), elmas yalnızca tam teslimde.

## Nakliye dengesi (v0.14)
- **Filo:** kamyon kapasitesi = Nakliye kapasitesi × sınıf çarpanı; sefer = Nakliye sefer süresi ÷ sınıf hızı × rota (teslimatta ×1,2). Fiyat = pazar fiyatı × rota çarpanı × (soğuk ürün ve soğutmalı tır ise ×1,3). Değerler `src/data/logistics.ts` ve `CONFIG.logistics` içinde.
- Kamyon yuvaları (Nakliye sv 10/25/50/100) ve sınıf fiyatları, o seviyeye gelindiğinde oyuncunun birkaç dakikalık geliriyle alınabilecek şekilde seçildi. Kapasite oyun boyunca nadiren darboğaz olduğundan filonun asıl katkısı şehir rotası ve soğuk zincir fiyatlarıdır.
- **Teslimat:** miktar = ürün üretim hızı × 60–180 sn (en az 3, en büyük kamyonun %50–90'ı ile sınırlı); ödül = miktar × pazar fiyatı × 1,8–2,4.
- **Tren:** kapasite (400 + 120·(sv−1)) × kilometre taşı × miras kamyon çarpanı; fiyat = pazar × 1,4 × (1 + 0,005·(sv−1)). Sefer 40 sn ÷ hız.
- **Tren yükleme turu (v0.27, `RAIL_FEED`):** kamyonet sayısı 2 (+1 kademe 2'de, +1 kademe 3'te). Kamyonet yükü = ⌈tren kapasitesi × 0,35⌉. Tek yön süresi = yol uzunluğu ÷ (8 × istasyon hız çarpanı); Ambar 46,8, Depo 54,7 birim, yani başta ≈ 5,9 ve 6,8 sn. Yükleme ve boşaltma 1'er sn. Peron en fazla bir tren kapasitesi alır; yoldaki kamyonetler hesaba katılır (yola çıkan tam yük sayılır), böylece peron taşmaz. Kamyonet ancak boş yer bir kamyonet yükünün dörtte birinden fazlaysa yola çıkar. Tren yüklemesi 3 + 4 × doluluk sn. Başta iki kamyonet ≈ 14 sn'de bir tren yükünün %70'ini getirir, tren turu ≈ 45 sn; peron tren dönene kadar dolmuş olur. Limanda da aynısı geçerli (v0.28): kamyonet yükü ⌈gemi kapasitesi × 0,35⌉, tek yön Depo 39, Ambar 63,1 birim (başta ≈ 4,9 ve 7,9 sn), hız liman hız çarpanıyla artar, gemi yüklemesi 3 + 4 × doluluk sn. Sözleşme ürünü kamyonetlerde ve gemiye binişte önce gelir. Tempo botu gemiyi de Kaptan kuralıyla gönderiyor. Aşama 1–4 süreleri aynı. Sonraki kazanç sözleşmelerin rastgeleliğine çok bağlı: tohum 20261218 / 777 / 4242 için 8 saatte 1,1 Kd / 623 Tn / 707 Tn, eski kodda 624 / 721 / 889 Tn. Ortalama ≈ 810 Tn ve ≈ 745 Tn, yani aynı aralıkta. Tren için: tempo botu artık treni Makinist kuralıyla kaldırıyor (%60 ya da kamyonetler boşta): 8 saatte ≈ 792 Tn (önce 782), ikinci turda Aşama 5 121,2 dk (önce 121,3).
- **Kamyonet geliştirmeleri (v0.29, `YARD_UPGRADES`):** temel kamyonet yükü ⌈kapasite × 0,10 × Kasa çarpanı⌉ (önce 0,35). Kasa çarpanı 1 / 1,4 / 1,9 / 2,5 / 3,2 / 4; Motor hız çarpanı 1 / 1,3 / 1,65 / 2,1 / 2,6 / 3,2 (tek yön süresi buna bölünür). Fiyat = bina seviye maliyeti × kademe çarpanı: Motor 2 / 5 / 12 / 30 / 75, Kasa 1,5 / 4 / 10 / 25 / 60. Tedarik = (n × kamyonet yükü ÷ tur süresi) ÷ (kapasite ÷ (sefer süresi + 7 sn yükleme)); tur süresi = 2 × ortalama tek yön + 2 sn. Başta 2 kamyonet ≈ %64, 3 ≈ %96, 4 ≈ %129. Tempo botu tedarik %100'ün altındayken en ucuz geliştirmeyi (altının ≤ %30'u) alıyor: varsayılan tohumda Aşama 4 194,4 dk, 8 saatte ≈ 779 Tn.
- **Köylü istekleri (v0.32, `CONFIG.requests`):** her 90–180 sn'de bir (yalnızca oyun açıkken). Miktar = max(3, üretim hızı × 20–40 sn); bahşiş = max(40, miktar × satış fiyatı × 3); %25 ihtimalle 1–2 elmas; 180 sn bekler. Saatte en fazla ≈ 27 istek; tipik değer bir siparişin ⅙'sı kadar, gelire etkisi küçük (aktif oyuncuya ≈ %1–3). Tempo botu istekleri kullanmıyor, süreler değişmedi.
- **v0.33:** yalnızca görsel; ekonomi sayıları değişmedi.
- **v0.34:** yalnızca görsel; ekonomi sayıları değişmedi.
- **v0.35, v0.36, v0.37, v0.38, v0.39, v0.40, v0.41, v0.42, v0.43:** yalnızca görsel; ekonomi sayıları değişmedi.
- **v0.44 (yeni vadi düzeni):** fiyatlar ve süre formülleri değişmedi, ama araba ve kamyonet yolları yeni yol uzunluklarını kullanır. Tek yön: istasyon Ambar 46,3 / Depo 46,7 birim (önce 46,8 / 54,7), liman Ambar 69,4 / Depo 69,8 (önce 63,1 / 39). Mandıranın süt yolu uzadı (5 → 23), dokuma atölyesininki kısaldı (101 → 20). Tempo botu: ilk tur Aşama 2 47,4 dk, Aşama 3 80,7 dk, Aşama 4 194,5 dk (önce 47,4 / 80,6 / 194,4); ikinci turda Aşama 5 130,4 dk (önce 120,8), 8 saatlik kazanç ≈ 636 Tn (önce 779). İkinci turdaki fark sözleşme rastgeleliğini de içerir. Hikâye sırası maliyete göre düzenlendi; ödüller aynı.
- **v0.49:** ilk bölümün görev sırası değişti, `q_sellmode` 3. bölüme taşındı (ödül 10 elmas). Yalnızca eğitimin önerdiği dokunuşlarla değirmen parası (120 altın) sıfırdan, görev ödülleri sayılmadan yaklaşık 3,5 dakikada birikir. Bina ve ürün fiyatları aynı.
- **v0.47:** mevsimler yalnızca görsel ve ses; ekonomi sayıları değişmedi.
- **v0.46:** yalnızca görsel ve ses; ekonomi sayıları değişmedi.
- **v0.45:** yalnızca ses; ekonomi sayıları değişmedi.
- **v0.30, v0.31:** yalnızca arayüz, eğitim ve görsel cila; ekonomi sayıları değişmedi.
- Tempo botu (sabit tohum) artık filoyu büyütüyor, kamyonları yükseltiyor, çift numaralı kamyonları şehre gönderiyor, kazak, tütsülenmiş balık ve pastayı trene veriyor: Aşama 2 29,0 dk · Aşama 3 56,8 dk (önce 57,6) · Aşama 4 2,75 sa (önce 2,98) · 8 saatte ≈ 783 Tn (önce 527) · ikinci turda Aşama 5 2,04 sa (önce 3,07). Tüm değerler test sınırları içinde; ilk tur ≈ 223 Altın Başak veriyor.

## Balık zinciri ve nehir sandığı (v0.13)
- Balık zinciri Aşama 2'nin sonuna konur (iskele 400B, tütsühane 1,5Mn). Tütsülenmiş balığın katma değeri ≈ ×1,8 (3 × 140 → 760); peynirden (≈ ×1,75) biraz iyi, elmadan önce Aşama 3'e geçişi hızlandıran ikinci bir gelir kolu.
- Tempo botu (sabit tohum): Aşama 2 29,0 dk · Aşama 3 57,6 dk (önce 58,7) · Aşama 4 2,98 sa · 8 saatte ≈ 527 Tn · ikinci turda Aşama 5 3,07 sa. Bot zinciri kurar (iskele ≈ sv 120, tütsühane ≈ sv 107).
- **Nehir sandığı:** altın = max(60, gelir/sn × 90), %20 ihtimalle 2–5 elmas; her 150–300 sn'de bir, 60 sn görünür. Sürekli oynayan biri için ≈ saatte 16 sandık ≈ 24 dk'lık ek gelir ve ≈ 11 elmas. Değerler `CONFIG.riverCrate` içinde.

## Prestij ve Aşama 5 dengesi (v0.7)
- Tempo botu artık iki tur oynuyor: 8 saatlik ilk tur → yatırım → en ucuz miras geliştirmelerini al → ikinci tur.
- Eski formül 607 Tn'lik ilk tura ≈ 39.000 başak (+%77.900 kâr) veriyordu; ikinci turda Aşama 5 3,6 dakikada geliyordu. Yeni formül aynı tura ≈ 197 başak (+%394, ≈ ×5) veriyor.
- Sonuç (sabit tohumlu bot, ikinci tur): Aşama 2 3,7 dk · Aşama 3 16 dk · Aşama 4 1,7 sa · Aşama 5 3,1 sa · Arılık 3,2 sa · Zeytinlik 3,4 sa · Zeytinyağı 3,6 sa · Konak 3,8 sa.
- İlk başak ≈ 16Mr tur kazancında gelir (Aşama 3 sonu). Hikâyenin "İlk Miras yatırımı" görevi bu yüzden Aşama 5'ten hemen önceye taşındı.
- Kahvaltı sepetinin katma değeri ≈ ×3,5 (girdi ≈ 380Mn → 1,3Mr). Peynir ve ekmek fiyatı bu ölçekte önemsizdir; asıl kısıt, oyunun başındaki binaların yeterince ekmek ve peynir üretebilmesidir.
- Test kuralları: ilk tur 100–400 başak verir, ikinci turda Aşama 5 1,5–6 saat arasında gelir ve vadinin tamamı kurulur.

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

- **İhracat fiyatı:** `satışFiyatı × talep(ürün, zaman) × limanÇarpanı × Dünya Markası`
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
| Usta Eller (v0.7) | Tüm üretim hızı +%10 / sv | 25, 60, 150, 400, 1.000, 2.500 |
| Dünya Markası (v0.7) | İhracat fiyatı +%15 / sv | 20, 50, 120, 300, 750 |
| Köklü Çiftlik (v0.58) | Tura değirmen, sonra fırınla başla | 10, 30 |
| Boncuk Ustası (v0.58) | Yatırımdan gelen boncuk +%10 / sv | 15, 40, 100, 250 |

İlk miras genelde Aşama 4 sonunda, 8 saatlik bir turdan sonra (≈ 600 Tn ≈ 200 başak) yapılır: ilk tur Başlangıç Sermayesi + bir depolama/kamyon seviyesi alır; ikinci-üçüncü turda Sadık Çalışanlar erken oyunu otomatikleştirir. Harcama kâr bonusunu düşürmez (bkz. GAME_DESIGN.md).

## Nazar Boncuğu (v0.58)
- Veriler: `src/data/heritage.ts`. Yatırım: `⌊(4 · aşama² + 5 · log10(turKazancı / 20Mr)) · (1 + 0,05 · (rütbe − 1)) · (1 + 0,10 · Boncuk Ustası)⌋`.
- Kuşak hedefleri: 14 hedef, tur başına en çok 430 boncuk; aşama 4'te biten bir tur en çok 220 boncuk hedef, ≈ 85 boncuk yatırım getirir.
- Rütbe eşikleri (toplam kazanılan boncuk): 0, 60, 180, 400, 800, 1.400, 2.200. Yeni rütbe `rütbe × 10` elmas verir.
- Çarşının tamamı ≈ 2.055 boncuk; hedef, 5–7 kuşakta tamamlanmasıdır.

## Kasaba Pazarı (v0.61)
- Pazar rotası fiyatı = satış fiyatı × (1 + 0,06 × tezgâh seviyesi) × gözde (1,5) × şenlik (2). Değerler `data/market.ts` içinde `MARKET`.
- Tezgâh ücreti = ilk ücret × 30^seviye. İlk ücret: Fırıncı 400, Sütçü 40B, Balıkçı 80B, Kuruyemişçi 150B, Manav 3Mn, El İşi 20Mn. n. seviye için pazar 5n. seviyede olmalı; en çok 8 seviye (+%48).
- Gözde ürün: pazar 5. seviyeden sonra, 5 dakikalık pencereler; 3–5 çeşit üretimde bir, 6 ve üstünde iki ürün. Zamandan hesaplanır, kayda yazılmaz.
- Şenlik: pazar 10. seviyeden sonra, 90 sn sürer, bittikten 10 dk sonra yeniden başlatılabilir. Boşaltma şenliğe denk gelen sefer iki kat öder.
- Tempo botu (altının en çok %40'ıyla tezgâh açar): ilk turda Aşama 4 177 dk (v0.60: 195), ikinci turda Aşama 5 138 dk (v0.60: 128).

## Şehir merkezi (v0.59)
- Veriler: `src/data/city.ts`. Seviye fiyatı: 2,5B, 10B, 200B, 1,5Mn, 800Mn, 7Mr, 3Tn, 30Tn, 2e16, 8e17, 5e21, 1e23 (bina ağırlığıyla çarpılır). Belediye her aşamada 2 seviye izin verir, diğer binalar belediyeyi geçemez.
- Vergi = satış × konut seviyesi × %1 × mutluluk (en çok %12). Mutluluk %40'tan başlar; her hizmetin seviyesi konutlarınkine yetişince %100 olur.
- Seviye başına katkı: Ana Pazar +%1 fiyat, Cami +10 dk çevrimdışı, Karakol +%2 kamyon hızı, İtfaiye +%4 depo, Okul +%5 sipariş, Hastane +%1 üretim hızı.
- Acil durum: 220–380 sn'de bir, yalnızca oyun açıkken; 50 sn'lik gelir (en az 200 altın), %35 ihtimalle 1 elmas. Kaçırmanın cezası yoktur.
- Tempo botu şehri de kurar (altının en çok yarısıyla); ikinci turda Aşama 5 ≈ 107 dk (alt sınır 90).

## Darboğaz tasarımı
- Ortak depolar: ham ürünler Ambar'ı paylaşır (buğday, süt, elma) → depo geliştirmesi şart.
- Buğday hem değirmene hem ahıra gider → seviye dengesi önemli.
- Kamyon kapasitesi birim bazlıdır; çok sayıda ucuz ürün (buğday) kamyonu tıkayabilir → satış modlarıyla yönetilir.
- Panel her binada üretim/tüketim hızını ve stoğu gösterir; oyuncu darboğazı görebilir.

## Siparişler ve görev ödülleri
- Sipariş miktarı (v0.51) = ayrılabilir üretimin 30–70 sn'si; ayrılabilir üretim = üretim − çiftlikteki binaların tükettiği, en az üretimin üçte biri. Ödül = miktar × güncel fiyat × 2,4; %25 şansla 2–4 elmas; 10 dk süre; boş slot 60 sn'de dolar.
- **Hikâye temposu (v0.51):** görevleri sırayla izleyen, 3 sn'de bir hamle yapan benzetimde (3 tohum) siparişler görevi ≈ 16–17 dk, Aşama 2 görevi ≈ 17–18 dk, peynir ≈ 27–29 dk, Aşama 3 görevi ≈ 42–45 dk, Tekstil ≈ 86–100 dk, Aşama 4 görevi ≈ 153 dk. Aynı benzetim sipariş boyu düzeltilmeden önce "3 sipariş" görevinde 40 dk – 4 sa takılıyordu.
- Günlük görev altın ödülü ≈ en iyi binanın 4 dakikalık değeri; elmas 5–10. "Ürün sat" günlüğü üretimin 200 sn'sini ister (üretim günlüğünün üçte biri), çünkü ürünün bir kısmı zincirdeki binalara gider.
- Yeni hikâye görevleri (v0.19) çoğunlukla davranış öğretir (satış modu, sandık, günlük, başarım, kamyon geliştirme); ödülleri çevrelerindeki görevlerle aynı ölçekte, ekonomi temposunu değiştirmez (tempo botu hikâye ödüllerini almaz).

## Gelecek gelir modeli ilkeleri (uygulanmadı)
- Elmas her zaman oynayarak kazanılabilir kalır; satın alma sadece hızlandırır.
- İçerik kilidi, ganimet kutusu, zorunlu reklam yok; ödüllü reklamlar isteğe bağlı (örn. çevrimdışı ×2).
