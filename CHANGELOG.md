# Değişiklik Günlüğü

Biçim: [Keep a Changelog](https://keepachangelog.com/tr/1.1.0/), sürümleme: SemVer.

## [0.1.1] – 2026-12-17
### Değişti
- Bağımlılıklar en güncel sürümlere yükseltildi: three 0.170 → 0.187, @types/three 0.170 → 0.187, vite 6.4 → 8.4 (Rolldown paketleyici), typescript 5.9 → 7.0 (yerel derleyici), @types/node 22 → 26. @fontsource/fredoka 5.3.1 ve tsx 4.23 zaten günceldi.
- `vite.config.ts`: Rolldown'da kaldırılan `manualChunks` nesne biçimi yerine `rolldownOptions.output.codeSplitting.groups` ile Three.js ayrı parçada tutuluyor.
- Gölgeler: kaldırılan `PCFSoftShadowMap` yerine `PCFShadowMap` (r18x'te yumuşak örnekleme; mevcut `shadow.radius` korunuyor). Konsol uyarısı giderildi.
- `package.json`: `engines.node` alanı eklendi (^20.19.0 || >=22.12.0).

### Doğrulandı
- Özel shader yamalarının (başak, büyüme, yaprak, su, gökyüzü) dayandığı shader parçaları r187'de mevcut; görsel çıktı değişmedi.
- 14/14 mantık testi, tarayıcı smoke testi ve geç oyun görsel kontrolü hatasız/uyarısız.

## [0.1.0] – 2026-12-17
### Eklendi
- Vite + TypeScript + Three.js proje iskeleti; statik derleme, PWA manifesti, favicon.
- Prosedürel 3D vadi: arazi, akan nehir ve köprü, yollar, kasaba evleri, instanced ağaç/çalı/çiçek/saz, bulutlar, kuşlar, rüzgâr.
- 12 bina ve 4 görsel kademe: Çiftlik Evi, Buğday Tarlası, Ambar, Değirmen, Fırın, Depo, Nakliye, Kasaba Pazarı, İnek Ahırı, Mandıra, Elma Bahçesi, Meyve Suyu Tesisi; inşaat alanları.
- Animasyonlu işçiler, inekler, traktör, kamyon; dönen değirmen, tüten bacalar, şişeleme hattı.
- Üretim simülasyonu (tarifler, partiler, ortak depolar, kamyon lojistiği), satış modları (Sat/Fazlası/Tut).
- İşçi (otomasyon) ve yönetici (bonus) sistemi; kilometre taşları; ×1/×10/MAKS geliştirme.
- 5 çiftlik aşaması, dünya dekorunun aşamaya göre değişmesi, kutlama ekranı.
- 26 ana görev, günlük görevler, 9 kademeli başarım, sipariş panosu, oyuncu seviyesi/XP.
- Elmas mağazası: zaman atlaması, kâr ×2, gece vardiyası; çevrimdışı kazanç ×2.
- Miras (prestij) ve Altın Başak kalıcı bonusu.
- Çevrimdışı kazanç (gerçek süre, sınırlı, aynı simülasyon), sekme dönüşü hesaplaması.
- Sürümlü, checksum'lı kayıt + yedek slot + göç + normalizasyon; dışa/içe aktarma; sıfırlama.
- Profesyonel mobil UI: HUD, görev takipçisi, dock, bina paneli, modallar, bildirimler, dünya üstü baloncuklar, uçan sayılar, öğretici ok.
- Prosedürel ses efektleri ve üretken ambiyans müziği; ayarlar.
- Kalite seviyeleri ve otomatik tespit; düşük FPS uyarısı.
- Node test paketi (14 test, ekonomi tempo botu dahil) ve Playwright duman testi.
