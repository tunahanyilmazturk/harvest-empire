# Varlıklar ve Lisanslar

Bu projede **harici 3D model, doku, görsel veya ses dosyası kullanılmamıştır.**

| Varlık | Kaynak | Lisans |
| --- | --- | --- |
| Tüm 3D modeller (binalar, liman, kargo gemisi, şeker, yün, balık ve kahvaltı zincirleri, köprüler, tren istasyonu, yük treni, raylar ve hemzemin geçit, ördekler, nilüfer ve sazlar, nehir sandığı, koyunlar, arılar, Osmanlı konağı, karakterler, hayvanlar, araçlar, ağaçlar, arazi, bölge manzaraları: yel değirmeni, oduncu kulübesi, geyikler, göl, kayıklar, yelkenli, gözetleme kulesi, bağ evi, peri bacaları, sıcak hava balonları, şelale, dağ evi, deniz feneri, balıkçı tekneleri, kazıklı kulübeler, akbalıkçıllar, mermer vinci, antik sütunlar, zeplin, bölge zinciri binaları: ayçiçeği tarlası, kavurma evi, kestane bahçesi, şekerci, ördek çiftliği, erişte evi, çay bahçesi ve fabrikası, pekmezhane, çömlek atölyesi, alabalık çiftliği, dondurmacı, tuzla, pirinç değirmeni, mermer atölyesi, maden suyu tesisi, dağlar, tünel ağızları, depo yükleme rampaları, kepenk kapılar, forkliftler, palet rafları, tahıl olukları, kurutucu, bina arabaları, römorklar ve geliştirme parçaları, girdi çuvalları, "Yol ver" levhaları, trafik lambaları ve dur çizgileri, köylüler: çiftçi, yazmalı kadın, bastonlu yaşlı, çocuk, sepet ve şemsiye; sohbet balonu metinleri; istasyon yük rampası, peron kasaları, istasyon forkliftleri ve kamyonetler; rıhtım kasaları ve liman kamyonetleri; kasaya göre büyüyen kamyonet gövdeleri; yeşil boyalı sokak ve trafik lambaları; Bekir Amca portresi; köylü istek balonu ve teşekkür sözleri; ot öbekleri ve çiçek kümeleri, boş arsa kazıkları ve plan panosu, depo ve garaj tabelaları; yükleme ekranı manzarası: güneş, bulutlar, kuşlar, yel değirmeni, ahır, tepeler ve traktör) | `src/render/models/*`, `src/render/world/*` (`World.ts`, `river.ts`, `railway.ts`, `regions/*`) içinde kodla prosedürel üretildi | Proje kodu (proje sahibine ait) |
| Toz bulutları ve fiziği | `src/render/Effects.ts` – prosedürel geometri ve kod | Proje kodu |
| Çimen detay dokusu, lamba ışık halkası | `src/render/world/terrain.ts`, `World.ts` – çalışma anında canvas'ta prosedürel çizilir | Proje kodu |
| Görüntü sonrası işleme (renk düzenleme shader'ı, temas gölgesi shader'ı) | `src/render/PostFX.ts`, `src/render/contact.ts` – projeye özgü; bloom/AO/çıktı geçişleri Three.js örneklerinden (MIT) | Proje kodu / MIT |
| Sis perdesi (bulut shader'ı), "SATILIK" tabelası, göl/deniz/havuz suyu ve şelale shader'ları | `src/render/world/regions/veil.ts`, `lake.ts`, `water.ts`, `falls.ts` – kodla üretilir, tabela yazısı canvas'ta çizilir | Proje kodu |
| Su, köpük, şelale ve su buğusu (v0.42) | `src/render/water.ts` – shader | Proje kodu |
| Çiftlik meydanı, sokak tabelaları (v0.44) | `src/render/world/village.ts` – prosedürel | Proje kodu |
| Mevsim renkleri, kar, uçuşan yapraklar (v0.47) | `src/render/flakes.ts`, `surface.ts`, `shaders.ts` – shader | Proje kodu |
| Yağmur, sıçrama, su birikintisi, gökkuşağı (v0.46) | `src/render/rain.ts`, `surface.ts` – shader | Proje kodu |
| Gece ışık haritası, farlar, ateş böcekleri (v0.43) | `src/render/lightField.ts`, `fireflies.ts` – shader | Proje kodu |
| Ağaç, çalı ve eğrelti modelleri (v0.41) | `src/render/foliage.ts` – kodla üretilen geometri | Proje kodu |
| Zemin malzemeleri: kaya, kum, kar, toprak, traverten, çeltik (v0.40) | `src/render/world/ground.ts` – shader ile prosedürel | Proje kodu |
| Harita çizimi (v0.39, v0.63) | `src/ui/mapArt.ts` – kodla çizilen SVG | Proje kodu |
| Türkiye ve komşu ülke sınırları (v0.63) | `src/ui/turkiye.ts` – [Natural Earth](https://www.naturalearthdata.com/) 1:10m verisinden sadeleştirildi (npm `world-atlas` üzerinden) | Kamu malı (public domain) |
| Simge yapılar: Boğaz köprüsü, Kız Kulesi, Galata, Mevlana, Nemrut, Efes ve diğerleri (v0.63) | `src/render/world/regions/landmarks.ts`, `istanbul.ts` – kodla üretilen, sadeleştirilmiş özgün modeller | Proje kodu |
| Kapılar, dişliler, bantlar, bayraklar, su ve duman (v0.38) | `src/render/models/machines.ts` – kodla üretilir | Proje kodu |
| Animasyonlar ve el aletleri (v0.37) | `src/render/models/motion.ts`, `characters.ts` – kodla üretilir, hazır animasyon verisi yok | Proje kodu |
| İnsan, hayvan ve araç modelleri (v0.36) | `src/render/models/rig.ts`, `characters.ts`, `vehicles.ts`, `rail.ts`, `port.ts` – kodla üretilir; amblemler (başak, kar tanesi) projeye özgü | Proje kodu |
| Yol ağı ve yol yüzeyleri (v0.35) | `src/render/world/roadMesh.ts` – shader'da hesaplanır, doku dosyası yok | Proje kodu |
| Yüzey desenleri ve ağaç biçimleri (v0.34) | `src/render/surface.ts`, `src/render/foliage.ts` – kodla üretilir, doku dosyası yok | Proje kodu |
| Shader'lar (başak, su ve akıntı izi, gökyüzü, yaprak) | `src/render/shaders.ts` – projeye özgü | Proje kodu |
| UI ikonları | `src/ui/icons.ts` – elle yazılmış SVG | Proje kodu |
| Ses efektleri, müzik ve doğa sesleri (kuş, böcek, inek, koyun, arı, martı, rüzgâr, nehir, yağmur), bina sesleri `workshop.ts` | `src/audio/` – besteci `music.ts`, karışım `ambience.ts`, enstrümanlar `synth.ts`; WebAudio ile çalışma anında sentezlenir | Proje kodu |
| Favicon / manifest ikonu | `public/favicon.svg` – elle yazılmış SVG | Proje kodu |
| Ülke bayrakları (ihracat) | `src/data/countries.ts` – üç renkli soyut şeritler, resmi bayrak tasarımı/simgesi kullanılmaz | Proje kodu |
| Yazı tipi: Fredoka | [@fontsource/fredoka](https://fontsource.org/fonts/fredoka) (npm), tasarım: Milena Brandão | SIL Open Font License 1.1 |

## Yazılım bağımlılıkları
| Paket | Kullanım | Lisans |
| --- | --- | --- |
| three | 3D render | MIT |
| @fontsource/fredoka | Yazı tipi dosyaları | OFL-1.1 (font), MIT (paket) |
| vite (geliştirme) | Derleme | MIT |
| typescript (geliştirme) | Tip denetimi | Apache-2.0 |
| tsx (geliştirme) | Test çalıştırıcı | MIT |
| @types/three, @types/node (geliştirme) | Tip tanımları | MIT |
| playwright (yalnızca e2e testi; ortamda önceden kurulu) | Tarayıcı testi | Apache-2.0 |

## Yeni varlık eklerken
Harici bir varlık eklenirse bu tabloya kaynak bağlantısı, yazar ve lisansıyla birlikte eklenmelidir. Yalnızca ticari kullanıma izin veren lisanslar (CC0, CC-BY, MIT, OFL vb.) kabul edilir; CC-BY için oyun içi künye gerekir.
