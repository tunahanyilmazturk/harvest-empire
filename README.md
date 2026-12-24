# Bereket Vadisi

Tarayıcıda çalışan, gerçek 3D, stilize bir **idle çiftlik tycoon** oyunu. Küçük bir buğday tarlasıyla başlarsın; değirmen, fırın, ahır, mandıra, meyve bahçesi ve fabrikalarla dünyanın en büyük tarım şirketlerinden birini kurarsın. Büyüdükçe Türkiye'nin gerçek yerlerine açılırsın: Kapadokya, Efes, Nemrut, Uludağ, Van Gölü, Bodrum ve Boğaz köprüsüyle İstanbul. Haritanın ortasında ise kendi şehrin büyür: belediye, pazar, cami, karakol, itfaiye, okul, hastane ve evler.

- Motor: **Three.js r187 (WebGL)** + **TypeScript 7** + **Vite 8 (Rolldown)**
- Tüm 3D modeller prosedürel olarak kodla üretilir; tüm sesler WebAudio ile sentezlenir (harici varlık dosyası yok).
- Mobil, tablet ve masaüstü; dokunmatik + fare + klavye.

## Hızlı başlangıç

Gereksinim: Node.js 20.19+ veya 22.12+ (Vite 8'in alt sınırı).

```bash
npm install
```

```bash
npm run dev
```

Tarayıcıda `http://localhost:5173` adresini aç. Aynı ağdaki telefondan test için terminalde yazan "Network" adresini kullan.

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Geliştirme sunucusu (anında yenileme) |
| `npm run build` | Tip kontrolü + üretim derlemesi (`dist/`) |
| `npm run preview` | Derlenmiş sürümü `http://localhost:4173` üzerinde sunar |
| `npm test` | Oyun mantığı testleri (Node, tarayıcı gerekmez): formüller, üretim zinciri, çevrimdışı kazanç, kayıt/göç, görevler, prestij, Miras Mağazası, liman, ihracat ve sözleşmeler, balık, yün, şeker ve kahvaltı zincirleri, nehir sandığı ve iki turlu ekonomi tempo botu, yol ağının binalardan ve nehirden geçmediğini doğrulayan harita testleri, kavşakta yol verme, trafik lambaları, yürüyen köylüler ve sohbet balonları, tren ve gemi yükleme turları, kamyonet geliştirmeleri, besteci ve doğa sesi testleri (160 test, ~20 sn) |
| `npm run test:quick` | Uzun ekonomi simülasyonu olmadan oyun mantığı testleri (~2 sn) |
| `npm run test:browser` | Tarayıcı testi tek komutla: derler, sunucuyu açar, Playwright testini çalıştırır, kapatır (~2,5 dk) |
| `npm run test:e2e` | Yalnızca Playwright testi (sunucu açıkken; `npm run preview`) |
| `npm run test:all` | Hepsi |
| `npm run typecheck` | Yalnızca TypeScript kontrolü |

`dist/` klasörü tamamen statiktir (göreli yollar); herhangi bir statik barındırmaya (Netlify, GitHub Pages, itch.io HTML5, S3...) olduğu gibi yüklenebilir.

## Nasıl oynanır

Yükleme sırasında vadinin sabahı ve oyun ipuçları görünür. Hikâye ana şehir Çınarkent'te bir akşam başlar: Şükrü Dede'nin mektubu gelir, ertesi sabah eski kamyonetle şehirden çıkıp Bereket Köyü'ne varırsın. Ardından **Bekir Amca** ilk adımları birlikte yaptırır: basılacak yer spot ışığıyla ve okla gösterilir, ekranın parçaları tanıtıldıkça açılır. Sonrasında sol üstteki **görev kartı** her zaman sıradaki işi söyler; karta dokununca ("Göster") kamera ilgili binaya gider ve ok basılacak düğmeyi gösterir. Hikâye altı bölümdür ve 91 görev içerir. Eğitim Ayarlar'dan yeniden başlatılabilir. Çiftliğine istediğin ismi verebilirsin; adı avludaki tabelada görünür.

1. Tarladaki **baloncuğa** dokunarak olgun buğdayı topla.
2. Nakliye binasındaki **Gönder** baloncuğuyla kamyonu yola çıkar: kamyon Ambar'ın rampasında yüklenir, pazara gidip satar → altın kazan. İşleyen binalar girdilerini kendi arabalarıyla üreten binadan getirir (değirmenin arabası tarladan buğday alır); uzaktaki binaların arabasına panelden motor ve römork geliştirmesi al. Takıldığında bir köylüye dokun, sana ne yapman gerektiğini söyler. Başında istek balonu olan köylü biraz ürün istiyor: depoda varsa balona dokun, bahşişi al. Ambar ve Depo panelinden rampa, forklift, raf ve soğuk oda/kurutucu modülleri al, ürün başına rezerv bırak. **Nakliye Merkezi**'nde (alt menü) filoyu beş kamyona büyüt, kamyonları pikaptan soğutmalı tıra yükselt, Aşama 3'te şehir haline daha iyi fiyata gönder ve kasaba esnafının teslimat isteklerini karşıla.
3. Binalara dokun → **Geliştir** (×1 / ×10 / MAKS), **İşçi al** (otomasyon), **Yönetici al** (bonus).
4. Değirmen → un, Fırın → ekmek. İşlenmiş ürün çok daha değerli.
   **Kasaba Pazarı**'na dokun: tezgâh aç, gözde ürünleri kolla, pazar 10. seviyeye gelince şenliği başlat.
5. **Depo** menüsünden her ürün için satış modunu seç: *Sat*, *Fazlası* (işleyen binaların ihtiyacından artanı sat), *Tren* (istasyon kurulunca), *İhraç* (liman kurulunca), *Tut*.
   Aşama 3'te **Tren İstasyonu**'nu kur: yük treni "Tren" işaretli ürünleri şehre götürüp pazardan %40 pahalıya satar; geçerken hemzemin geçidin bariyerleri iner.
6. Aşamalar ilerledikçe ahır, mandıra, nehir kıyısında balıkçı iskelesi → balık tütsühanesi, elma bahçesi, meyve suyu tesisi, koyun çiftliği → iplik fabrikası → tekstil atölyesi (yün → kazak), sera ve konserve fabrikası açılır; dünya görsel olarak değişir. Aşama 4'ün sonunda nehrin karşı yakasına **şeker zinciri** kurulur: pancar → şeker → pasta (Pastane şekerin yanında süt de ister).
7. Aşama 4'te **Liman**ı kur: Depo'da ürünleri *İhraç* olarak işaretle, kargo gemisi onları ülke talebine göre çok daha yüksek fiyata yurt dışına satar. Liman panelindeki ihracat panosu hangi ülkenin ne istediğini ve fiyatın yükselip düştüğünü gösterir. Panodaki **ihracat sözleşmelerini** kabul et: istenen miktarı süre dolmadan gemiye yükle, ekstra altın ve elmas kazan; art arda başarı ödülü büyütür.
8. Aşama 5'te kuzeydeki **Kahvaltı Vadisi** açılır: arılık (bal), zeytinlik → zeytinyağı fabrikası, ve hepsini fırının ekmeği ve mandıranın peyniriyle birleştirip dünyaya kahvaltı sepeti gönderen **Kahvaltı Konağı**.
9. **Haritayı büyüt:** vadinin çevresindeki dört bölge (Konya Ovası, Küre Dağları, Van Gölü, Ayder Yaylası) sis perdesinin ardında bekler. Kilitli bölgenin tabelasına ya da alt menüdeki **Harita** düğmesine (**M**) dokun, aşaması gelince altınla satın al: her bölge kalıcı kâr bonusu ve elmas verir, kamera yeni araziye uçar. **Aşama 6**'da dış halkadaki sekiz bölge (Manisa Bağları, Nemrut Dağı, Düden Şelalesi, Uludağ, Bodrum, Edirne Çeltikleri, Afyon Ocakları, Pamukkale) açılır; her biri önce bitişik iç bölgelerin alınmasını ister. Her bölgenin kendi binaları var: Ova'da ayçiçeği ve çekirdek, ormanda kestane şekeri, gölde ördek yumurtası ve erişte, yaylada çay; dış halkada her bölgede bir imza binası (pekmez, çömlek, alabalık, dondurma, deniz tuzu, pirinç, mermer, maden suyu). Onların da ötesinde 12 **uzak toprak** (Ağrı Dağı, Mardin, İstanbul…) kalıcı ayrıcalıklar verir. **Gez** düğmesiyle her toprağı satın almadan görebilirsin.
10. **Miras yatırımı** (Çiftlik Evi) ile yeniden başla, kalıcı kâr bonusu (Altın Başak) kazan; başaklarını **Miras Mağazası**'nda kalıcı geliştirmelere harca.
11. Kuşak hedeflerinden ve yatırımdan kazandığın **Nazar Boncuğu** ile Mağaza'daki **süs çarşısından** vadini süsle.
11. Vadide gün batar, gece pencereler ve sokak lambaları ışık saçar, ara sıra yağmur yağar (yalnızca görsel; Ayarlar'dan kapatılabilir).
    Grafik kalitesi Ayarlar'dan değişir; tek seferlik denemek için adrese `?quality=low|medium|high` ekle.

Kontroller: sürükle = gez, tekerlek/iki parmak = imlecin olduğu yere yakınlaştır, çift dokunuş = o noktaya yakınlaş, sağ tık sürükle/iki parmak çevirme = döndür. Sağ kenardaki düğmeler: yakınlaştır/uzaklaştır, 45° döndür, tüm çiftliği göster, harita. Bina panelinde ‹ › ile binalar arasında gez; Geliştir'i basılı tutarak art arda geliştir; telefonda paneli aşağı sürükleyerek kapat. Klavye: WASD/oklar (basılı tut), Q/E döndür, +/- yakınlaştır, H tüm çiftlik, M harita, [ ] önceki/sonraki bina, Esc kapat. Pencerelerdeki kuralların ayrıntısı "Nasıl çalışır?" bağlantısının arkasındadır.

## Mobil / masaüstü paketleme (gelecek)

Mimari, tarayıcı API'lerini `src/platform/` arkasında soyutlar:
- **Android/iOS:** Capacitor ile `dist/` sarmalanır; `StorageAdapter` Capacitor Preferences ile, `MonetizationProvider` mağaza faturalandırmasıyla değiştirilir.
- **Masaüstü:** Tauri veya Electron ile `dist/` sarmalanır.

Ayrıntılar: [ARCHITECTURE.md](ARCHITECTURE.md), [ROADMAP.md](ROADMAP.md).

## Belgeler

- [GAME_DESIGN.md](GAME_DESIGN.md) – oyun tasarımı ve mekanikler
- [ECONOMY.md](ECONOMY.md) – ekonomi formülleri ve dengeleme değerleri
- [ARCHITECTURE.md](ARCHITECTURE.md) – teknik mimari, klasörler, nasıl genişletilir
- [ROADMAP.md](ROADMAP.md) – planlanan özellikler
- [CHANGELOG.md](CHANGELOG.md) – sürüm geçmişi
- [ASSETS.md](ASSETS.md) – görsel/ses varlıkları ve lisanslar
