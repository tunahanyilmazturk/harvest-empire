# Teknik Mimari

## Teknoloji seçimi ve gerekçesi
| Karar | Neden |
| --- | --- |
| **Three.js r187 (WebGL)** | Gölgeler `PCFShadowMap` (r18x'te PCF varsayılan olarak yumuşak, `shadow.radius` ile ayarlanır; `PCFSoftShadowMap` kaldırıldı). Kurulum gerektirmeden tarayıcıda gerçek 3D; gölge, instancing, özel shader; mobilde iyi performans. Unity/Unreal ortamda yok ve web çıktısı ağır. |
| **TypeScript 7** | Yerel (Go) derleyici, çok daha hızlı tip denetimi. Büyük, uzun ömürlü kod tabanında tip güvenliği; veri şemaları derleme zamanında doğrulanır. |
| **Vite 8** | Hızlı geliştirme, statik `dist/` çıktısı; Capacitor/Tauri ile doğrudan paketlenebilir. Paketleyici Rolldown: Three.js ayrı parçaya `build.rolldownOptions.output.codeSplitting.groups` ile ayrılır (eski `manualChunks` nesne biçimi artık desteklenmiyor). |
| **Prosedürel modeller** | Lisans riski yok, indirme boyutu küçük, her bina seviyeye göre koddan yeniden üretilebilir. |
| **DOM tabanlı UI** | Her ekran yoğunluğunda keskin metin, erişilebilirlik (odak, klavye), hızlı iterasyon. |
| **WebAudio sentezi** | Ses dosyası/lisans yok; küçük boyut. |

## Katmanlar
```
data/      İçerik ve denge değerleri (saf veri)          ← tasarımcılar burada çalışır
core/      Olay yolu, sayı biçimleme, hash               ← bağımlılıksız yardımcılar
game/      Durum, ekonomi, simülasyon, görevler, Game     ← render/UI bilmez; Node'da test edilir
save/      Sürümlü kayıt, göçler, normalizasyon
platform/  Depolama ve gelir modeli soyutlamaları        ← platforma özgü kod buraya
render/    Three.js sahne, dünya, modeller, efektler      ← durumu OKUR, asla değiştirmez
ui/        HUD, paneller, modallar, dünya üstü katman     ← yalnızca Game eylemleri çağırır
audio/     Prosedürel ses
main.ts    Önyükleme, döngü, otomatik kayıt, yaşam döngüsü
```
Bağımlılık yönü: `data ← game ← (render, ui, save)`. `game/` asla `render/` veya `ui/` içe aktarmaz.

## Modüler yapı (v0.15)
Proje büyüdükçe tek dosyalar bölündü. Her klasörün bir giriş dosyası (`index.ts` ya da orkestratör) dışa aktarır; dışarıdan yalnızca o içe aktarılır.
```
data/
  buildings/        milestones.ts (ortak kilometre taşı tabloları) + zincir başına dosya:
                    homestead, dairy, fish, fruit, wool, veggie, sugar, breakfast, transport
                    index.ts sırayla birleştirir → BUILDINGS, BUILDING_MAP
  regions.ts        harita bölgeleri (REGIONS, REGION_MAP, HOME_REGION, WORLD)
game/
  systems/          context.ts (SimContext, addStat, earnGold, addXp, checkStage)
                    production.ts · fleet.ts · rail.ts · port.ts
  simulation.ts     orkestratör: simulate + fastForward, sistemleri yeniden dışa aktarır
  actions/          host.ts (ActionResult, GameHost) · logistics.ts · regions.ts
  Game.ts           eylem cephesi: tek satırlık delegeler + kayıt/çevrimdışı/olaylar
render/
  scene/            context.ts (SceneContext, FrameInfo) · FleetView · RailView · RiverTraffic
  GameScene.ts      renderer, binalar, seçim; görünümlere delege eder
  world/            World.ts · terrain.ts (yükseklik, gürültü, bölge karışımı) · ground.ts (zemin ağı ve malzemesi) · roads.ts (veri)
                    roadMesh.ts · railway.ts · river.ts
    regions/        shared.ts (dağıtım/instancing yardımcıları, `windowsAround` gece pencereleri) · water.ts (elips su shader'ı)
                    plains · forest · lake · highland (v0.15)
                    vineyard · canyon · falls · peak · coast · paddy · quarry · springs (v0.16)
                    wild (dağlar, tüneller) · veil.ts (sis perdesi) · index.ts (RegionLayer)
ui/                 HUD · BuildingPanel · Modals · Overlay · Toasts · UI
                    ekran içerikleri: logistics.ts · contracts.ts · regions.ts
```
Kural: yeni bir sistem/görünüm/ekran kendi dosyasında yazılır, orkestratöre (simulation.ts, Game.ts, GameScene.ts, Modals.ts) yalnızca bir çağrı satırı eklenir.

## Harita bölgeleri (v0.15)
- Veri: `data/regions.ts`. `rect` arazi dikdörtgeni [minX, minZ, maxX, maxZ], `view` sahip olunduğunda kamera hedef aralığı, `sign` tabela/etiket noktası, `scenery` manzara kurucusunun anahtarı.
- Durum: `state.regions: string[]` (Ana Vadi hariç sahip olunanlar); `createRunState` sıfırlar. Kayıt v11 (göç adım 10 alanı ekler ve hikâye görev dizinini kaydırır), `normalize` listeyi temizler.
- Mantık: `game/actions/regions.ts` (`regionBlocker`, `buyRegion`, `cameraBounds`), `economy.regionProfitMult`, `progression` içinde `regions` görev hedefi ve bina bölge kilidi. Olay: `regionBought`.
- Render: `terrain.ts` yüksekliği bölge dikdörtgenlerinin yumuşak ağırlıklarıyla karıştırır (her manzaranın kendi yükseklik profili, dışarıda dağlar), göl çanağını, rayların ve şehir yolunun yarmalarını ve tünel alınlarını oyar. `World` araziyi 4×4 parça olarak kurar. `RegionLayer` her bölgenin manzarasını ve perdesini tutar; sahip olunmayan bölgenin manzarası gizlidir (draw call tasarrufu). `RegionVeil.reveal(animate)` perdeyi kaldırır. `GameScene` `regionBought`'ta perdeyi açar, kamera sınırlarını genişletir ve `lookAtRegion` ile uçar.
- v0.16: `RegionDef.requires` bitişik olunması gereken bölgeleri listeler (yoksa Ana Vadi). `regionBlocker` aşamadan sonra eksik komşuyu döndürür ("Önce X alınmalı"); perde her gerekli komşunun sınırına çit ve bulut koyar, tabela ilk sınıra bakar. Körfez suyu manzaranın değil `RegionLayer`'ın parçasıdır (yaban şeridine taşar), `water.ts` göl/deniz/havuz/kaplıca tonlarıyla elips su üretir. `terrain.ts` körfez çanağını, şelale havuzunu ve basamaklı mermer ocağını oyar; `terrace()` basamaklı profiller verir. Kayıt v12 (göç adımı 11 boştur).
- UI: `Overlay` kilitli bölgelere tabela çizer, `ui/regions.ts` harita penceresinin içeriği (SVG harita, kartlar), alt menüde Harita düğmesi ve rozet, M kısayolu.

## Mahalleler ve yeni vadi düzeni (v0.44)
- Veri: `data/districts.ts` → `DISTRICTS` (ad, renk, binalar, tabela noktası; bölgeler de birer mahalle). Çiftlik penceresi (`ui/farm.ts`), panelin önceki/sonraki sırası ve dünyadaki tabelalar aynı listeyi kullanır. Yeni bina eklerken buraya da yazılmalı (test eksik binayı yakalar).
- Yollar: `render/world/roads.ts` cadde ve sokak sabitlerini (`WEST_X`, `EAST_X`, `STREET_Z`...) ve adlandırılmış yolları dışa verir; kamyon rotaları, lambalar ve elektrik hattı bunlardan türetilir.
- Dünya: `render/world/village.ts` → meydan (`buildSquare`, `SQUARE`) ve `DistrictSigns`.
- Çiftliğin adı (v0.50): `state.farmName` (boş: henüz yok). `game/farmName.ts` → `cleanFarmName` tek temizleme noktasıdır (`renameFarm`, `normalize`, önizleme); HTML'de anlamı olan karakterleri attığı için ad arayüzde doğrudan basılabilir. Kayıt sürümü değişmedi, eksik alanı `normalize` doldurur. Avlu tabelası: `World.setFarmName`.
- `CONFIG.saveKey` oyunun ilk adını taşır (`harvest-empire.save`) ve değişmemelidir; değişirse bütün kayıtlar kaybolur.
- Kayıt v22 (v0.49): görev sırası yine değişti; `V21_QUESTS` dondurulmuş sıradır, iki geçiş de `reorderStory` kullanır.
- Kayıt v21: görev sırası değişti. `migrations.ts` eski sırayı `V20_QUESTS` olarak dondurur; ilk alınmamış görevden devam edilir, ileride kalan alınmış görevler `quests.skip` listesine yazılır ve `claimMainQuest` onları atlar (`questDone`). Sıra yeniden değişirse aynı yol izlenir: eldeki sıra dondurulur, yeni göç eklenir.
- `progression.dockOpen` alt menüde hangi düğmelerin göründüğüne karar verir.

## Bölge zincirleri (v0.17)
- Veri: `data/buildings/regional.ts` → `REGIONAL` (iç halkanın 8 binası, zincirler `plains/forest/lake/highland`) ve `SIGNATURE` (dış halkanın 8 binası, zincir `signature`, `sig()` yardımcı kurucusu). `def.region` bina kilidini bölgeye bağlar (`isUnlockable`). Ürünler `data/products.ts`, görev hedefi `signatures` (`progression.SIGNATURE_IDS`), istatistik `produced_signature`. Kayıt v13 (göç adım 12 hikâye dizinini kaydırır).
- Render: modeller `render/models/farmRegional.ts` ve `farmSignature.ts`. `terrain.padHeight(id)` bölge binasının parselini doğal yükseklikte düzler (vadi binaları 0'da); `GameScene` kökü bu yüksekliğe koyar, alınmamış bölgedeki binaları `hidden` görünümüyle gizler ve seçimden çıkarır. `CameraController.heightAt` kamera hedefini arazinin yüksekliğine yumuşakça taşır. `regions/shared.blockedLand` bina parsellerinin çevresine manzara koymaz.

## Veri akışı
1. `main.ts` her karede `game.tick(dt)` çağırır (dt ≤ 0,25 sn).
2. `simulation.ts` binaları, kamyonu, aşama/XP'yi ilerletir; olayları `EventBus` üzerinden yayınlar (`collected`, `sold`, `upgraded`, `stageUp`...).
3. `GameScene` her karede durumu okur (bina durumu, ilerleme, kademe) ve olaylara efektle tepki verir.
4. `UI` 10 Hz'de HUD/paneli, 2 Hz'de modalları günceller; dünya katmanı her karede.
5. Oyuncu eylemleri yalnızca `Game` metotlarıyla yapılır (`upgrade`, `hire`, `collect`, `dispatchTruck`, `deliverOrder`...) ve `{ ok, reason }` döner.

## Tek simülasyon, üç kullanım
`simulate(ctx, dt)` canlı oyun, **çevrimdışı ilerleme** (`fastForward`) ve **zaman atlaması** için aynıdır. Büyük `dt` değerlerinde her bina kendi döngülerini sınırlı bir döngüyle işler, bu yüzden 8 saatlik çevrimdışı hesap ~20.000 adımda doğru sonuç verir (test: canlı ile çevrimdışı farkı < %5).

## İhracat simülasyonu (v0.3)
- `game/economy.ts`: `exportDemand(ürün, nowMs)` ve `exportCountry` saf, hash tabanlı fonksiyonlardır (durum tutmaz) → canlı oyun, çevrimdışı hesap ve testler aynı değeri görür. `exportPrice`, `shipCapacity`, `shipTripTime`, `exportableAmount` (yalnızca "İhraç" modundaki ürünler, yedek korunur).
- `game/simulation.ts`: `dispatchShip` (en yüksek ihracat fiyatından yükler, değeri sabitler), `advanceShip` (kaptan otomasyonu, sefer ilerlemesi, satışta `sellShipCargo`). `simulate` kamyondan sonra gemiyi ilerletir.
- Olaylar: `shipDepart`, `shipSold`, `shipReturn` (UI sesi, toast, uçan altın).
- Render: `models/port.ts` liman modelini ve `makeShip(tier)` gemisini üretir; `GameScene` gemiyi limandan nehir boyunca güneye uzanan bir eğri üzerinde, kamyondaki yumuşatma ile hareket ettirir ve `shipWorldPos` ile etiket konumunu verir.

## İhracat sözleşmeleri (v0.4)
- Durum: `contracts { offers[], active, nextOfferAt, seq, streak }`; `ContractState` aktifken `expiresAt` son tarihtir, `shipped` tüm miktarın gemide olduğunu, `prevMode` eski satış modunu tutar.
- Teklif üretimi `Game.housekeeping` içinde (siparişler gibi, `Math.random`), kabul/vazgeçme `Game.acceptContract/abandonContract`.
- Yükleme, son tarih kontrolü ve ödeme `simulation.ts` içindedir (`dispatchShip`, `simulate`, `sellShipCargo` → `completeContract`/`failContract`), bu yüzden çevrimdışı hesap ve zaman atlaması sözleşmeleri de doğru işler.
- Olaylar: `contractOffer`, `contractAccepted`, `contractDone`, `contractFailed`. Kart HTML'i `ui/contracts.ts` içinde, liman paneli ve Siparişler ekranı ortak kullanır.

## Nakliye (v0.14)
- Veri: `data/logistics.ts` (araç sınıfları, filo yuvaları, rotalar, şoförler, müşteriler), `CONFIG.logistics`, `rail_station` binası (`kind: 'station'`, `rail` alanı), ürünlerde `cold`.
- Durum: `fleet: VehicleState[]` (`{id, cls, route, job, phase, t, waited, cargo, cargoValue}`), `train` (kamyonla aynı şekil), `deliveries {list, nextAt, seq}`. Eski `truck` alanı v9→v10 göçüyle `fleet[0]` oldu.
- Ekonomi (`economy.ts`): `vehicleCapacity`, `vehicleTripTime`, `vehiclePrice`, `nextFleetSlot`, `trainCapacity`, `trainTripTime`, `railPriceMult`, `trainPrice`, `railableAmount`.
- Simülasyon (`simulation.ts`): `dispatchVehicle`/`dispatchTruck`, `startDelivery`, `advanceVehicle` (müdür teslimatları önce alır, şoför otomatik gönderir), `dispatchTrain`/`advanceTrain`. Hepsi `simulate` içinde → çevrimdışı ve zaman atlaması da filo ve treni işler. İstek üretimi `progression.makeDelivery`, panosu `Game.deliveryBoard` (yalnızca çevrimiçi).
- Olaylar: `truckDepart/sold/truckReturn` artık kamyon `id`'si ve rota taşır; yeni `deliveryRequest/Done/Missed`, `vehicleBought/Upgraded`, `trainDepart/Sold/Return`.
- Render: `render/railway.ts` (balast, instanced travers ve raylar; `terrainHeight` ray yatağını düzleştirir), `models/rail.ts` (istasyon, `makeTrain`, `makeCrossing`), `roads.ts` içinde şehir yolu (ROADS[15]), istasyon girişi (ROADS[16]), `CITY_ROUTE` ve `CROSSING`. `GameScene` her kamyon için ayrı görünüm tutar (park yeri, sağ şerit, geçitte bekleme), treni ve bariyerleri yönetir.
- UI: `ui/logistics.ts` (Nakliye Merkezi sekmeleri), `Modals` içinde `logistics` ekranı, Depo'da "Tren" modu, Overlay'de kamyon başına yük etiketi ve tren etiketi.

## Kamyon turu ve depo modülleri (v0.20)
- Veri: `TRUCK_TRIP` (`data/logistics.ts`: `travel`, yükleme/yanaşma/boşaltma süreleri, `legs` bacak oranları), `STORAGE_MODULES` ve `KEEP_STEPS` (`data/storage.ts`).
- Durum: `VehicleState` = `{phase, t, stops, stop, sub, plan, cargo, ...}`; `phase` ∈ `idle | toDock | queue | loading | out | unloading | back`. `t` mevcut aşamadaki süre, `stops` uğranacak depolar, `sub` yükleme içindeki adım (0 geri yanaşma, 1 yükleme, 2 çıkış), `plan` ayrılan yük. `GameState.storage` (tur başına modül kademeleri) ve `keep` (ürün başına rezerv, mirasta korunur).
- Ekonomi (`economy.ts`): `dockOf`, `dockCount`, `loadSeconds`, `racksMult`, `storagePriceMult`, `nextModule`, `keepAmount`, `legTime`, `stopsFor`, `vehicleRoundTrip`. Satış/tren/ihraç miktarları rezervi düşer.
- Simülasyon (`systems/fleet.ts`): `dispatchVehicle` yükü planlar (`freeToShip` başka kamyonların ayırdığını çıkarır), `advanceVehicle` aşama makinesi; rampa sayısı doluysa `queue`. Olaylar `truckDocked/Loaded/Queued`, `moduleBought`. Eylemler `actions/storage.ts` (`buyModule`, `setKeep`). `game/trip.ts` turu oyuncuya anlatan etiket ve ilerlemeyi üretir (UI ve durum çubuğu kullanır).
- Render: `render/world/truckPaths.ts` (saf, test edilebilir) her bacak için yol noktaları üretir: garajdan geri çıkış, rampaya geri yanaşma, rampadan çıkış, pazar/şehir, dönüşte üç noktalı dönüş. `render/scene/truckMotion.ts` → `LegPath`: her bacak için ivme/fren/yanal ivme sınırlı hız profili (ileri-geri geçiş) çözer ve simülasyon zamanını mesafeye çevirir; böylece kamyon simülasyonla aynı anda varır ama arada gerçekçi hızlanır. `FleetView` rampa atar, kuyruk ve takip mesafesini sınırlar, geçitte bekletir, gövde yatışını hesaplar. Bacak oranları çizilen yolların uzunluğundan ölçüldü; bir test %12 içinde tuttuğunu denetler.
- Modeller: `farmCore.ts` Depo/Ambar `ViewInfo.storage` (`docks`, `bays`, `mods`) ile kapıları, lambaları, forkliftleri, oluk akışını, rafları ve modül parçalarını sürer; `mergeStatic` probu `storage` bilgisini de değiştirerek bu parçaları hareketli tutar. `makeTruck` yük kolilerini ve arka kapıları `setLoad/setDoors` ile açığa verir.

## Bina arabaları ve yol grafı (v0.21)
- Yol grafı (`render/world/roadGraph.ts`, saf): `resolveRoads()` + `TRACKS` (bölge sahnesindeki izler) en fazla 1,5 birim arayla düğümlere bölünür; aynı noktalar birleşir, başka bir yola değen yol ucu o yolun en yakın düğümüne bağlanır, aynı bina avlusuna giren uçlar birbirine bağlanır. `gateOf(id)` binaya en yakın düğüm ve bina kenarına kısa yol, `routeBetween(a, b)` Dijkstra ile kapıdan kapıya rota (önbellekli). Yola 8 birimden uzak binalar (Karlı Zirve) için rota "arazi üstü" sayılır: düz mesafe × 1,35, çizilmez.
- Durum: `BuildingState.input` (kapıdaki girdi yığını) ve `cart` (`{phase: idle|out|load|back|unload, t, src, cargo}`).
- Simülasyon (`systems/carts.ts`): `cartSource`, `cartSources`, `cartLeg`, `cartRound`, `cartCapacity`, `inputLimit`, `advanceCart`. `simulate` her işleyen binada önce arabayı, sonra üretimi ilerletir; `production.tryStartCycle` yalnızca `input`'tan tüketir. Mal kaynakta yüklenince depodan (ya da işçili üreticinin bekleyen çıktısından) düşer, boşaltınca yığına eklenir. `economy.sellReserve` tüketici başına bir araba yükü bırakır. Olay: `cartDepart`.
- Oyun katmanı mesafeleri `render/world/roadGraph.ts`'ten alır (saf veri modülü, Three.js yok); simülasyon ve sahne aynı rotayı kullanır.
- Render: `scene/CartView.ts` her işleyen binanın arabasını rota üzerinde `LegPath` hız profiliyle sürer, sağ şeride kaydırır, aynı yöndeki arabayla mesafe bırakır, aynı kaynakta sıraya dizer; kapıda girdi yığını çuvalları. `models/characters.ts` → `makeCart`. `FleetView.roadGround` köprü ve tünel yüksekliğini paylaşır. `roadMesh.ts` iki yönlü yol çizgileri.
- UI: `trip.cartStatus`, bina panelinde araba satırları, Overlay'de eksik girdi yığına göre.
- v0.22 geliştirmeler: `CART_UPGRADES` (`data/carts.ts`), `BuildingState.cartUp {speed, cap}`, `cartSpeed`, `cartSupply`, `nextCartUpgrade` (`systems/carts.ts`), eylem `actions/carts.ts` → `Game.buyCartUpgrade`, olay `cartUpgraded`, görev hedefi `cartUpgrades`. `cartLeg` artık durumu alır (motor hızı). Panelde `BuildingPanel.updateCart` (ayrı `cartSup`/`cartMods` kapları, `data-act="cartup"`). `makeCart().userData.setTier(speed, cap)` römork boyunu, ikinci römorku ve motor parçalarını açar. Göç 16→17 hikâye konumunu `V16_QUESTS` sırasıyla eşler (v13 göçü de bu sıraya yazar).
- v0.23 kavşaklar: `render/world/junctions.ts` (saf) çözülmüş yollardan kavşakları bulur: bir binaya girmeyen yol ucu başka bir yola 1,4 birimden yakınsa kavşak noktasıdır, 3 birimden yakın noktalar tek kavşak olur. `Junction {x, z, r, through, stems}`; `priority`, `yields`, `roadAt`, `yieldSigns()` (levha yerleri). `scene/junctionControl.ts` → `JunctionControl` (GameScene'de tek örnek, `FleetView` ve `CartView`'e verilir): her karede `begin(dt)`, araç kavşak kutusuna adım atmadan önce `allow(key, x0, z0, x1, z1, yaw)` sorar, sonra `report(...)` ile yerini bildirir. Kararı önceki karenin konumlarıyla verir; paralel yöndekileri ve duranları yok sayar, `MAX_WAIT` (3,5 sn) sonra geçirir. Geri vitesteki kamyonlar ve zaman atlamaları sorulmaz. Levhalar `World.buildYieldSigns`.
- v0.24 trafik lambaları: `Junction.arms` (`walkOut` ile kavşağa giren her yol kolu: nokta, kavşağa yön, faz) ve `phases` (aynı eksendeki kollar ile ana yolun iki kolu aynı faz). `armAt` aracın geldiği kol. `JunctionControl.signals` (GameScene'de `stage >= SIGNAL_STAGE` = 4) açıkken `allow` yalnızca kolun lambası yeşilse ve kavşağın içinde başka yönden geçen yoksa izin verir. `stepSignals` (her `begin`'de) trafiğe göre faz değiştirir: `SIGNAL {minGreen 4, maxGreen 10, yellow 1,2, allRed 0,8, maxWait 20}`. `light(junction, arm)` lamba rengini verir; `World.updateSignals` lamba malzemelerini yalnızca renk değişince değiştirir. `World.buildSignals` direkleri ve dur çizgilerini kurar; `setStage` lamba ve levha gruplarını Aşamaya göre açıp kapatır. `STOP` 1,5: araç merkezi kavşak kutusunun 1,5 birim önünde durur.
- v0.25 köylüler: `scene/PeopleView.ts` (GameScene'de, `JunctionControl` ile). Köylüler Ana Vadi'deki kurulu binalar arasında `routeBetween` rotalarını `LegPath` ile yürür. `render/world/sidewalk.ts` (saf): `nearestRoad`, `onCarriageway`, `sidewalkOffset` (yol kenarı + `KERB` 0,5). Rotanın kapıya yakın ilk ve son 2,5 birimi geçiş sayılmaz. Yola adım atarken `JunctionControl.vehicleComing` ile beklenir (`KERB_WAIT` 6 sn). Yoldaki köylü `walker(x, z)` ile bildirilir, araçlar `walkerAhead` ile durur (`FleetView`, `CartView`). `villagerCount(stage, built, night)`, `MAX_VILLAGERS` 24. Model: `models/characters.ts` → `makeVillager(style, seed)` (`farmer | scarf | elder | kid`, sepet, şemsiye), `poseWalk`, `poseIdle`; `makeWorker` artık `'none'` şapka alıyor. Kameradan 120 birimden uzak köylüler çizilmez.
- v0.27 tren yükleme turu: `data/logistics.ts` `RAIL_FEED`. Durum `train {phase: idle|loading|out|back, t, waited, cargo, cargoValue, platform, feeders: FeederState[]}`; `FeederState {phase: idle|out|load|back|unload, t, src: 'silo'|'warehouse'|null, cargo}`. `game/systems/railFeed.ts` (saf): `feederCount`, `feederCapacity`, `feederLeg` (yol grafındaki `routeBetween` uzunluğu), `platformTotal`, `feederWork`, `advanceFeeders`, `trainLoadTime`, `feederLabel`. `rail.ts`: `advanceTrain` önce kamyonetleri ilerletir; `dispatchTrain` peron malını vagona alıp `loading` aşamasına geçer, `boardPlatform` yükleme sırasında gelen malı da bindirir, `trainLoading(state)` süreyi verir. Kayıt v18 (göç 17: boş peron, kamyonet yok; `normalize` aşama, peron ve kamyonetleri doğrular). Render: `scene/FeederView.ts` (kamyonetler `makeTruck(0)` ile, sağ şerit, `JunctionControl` anahtarları `f0..f3`, aynı anda çıkan iki kamyonetten sonraki bekler, istasyon önünde sıralı park), `RailView` yük rampası (6 palet × 3 kasa, peron doluluğu ve yüklenen mal), iki forklift ve yükleme sırasında dolan vagonlar; bariyer yalnızca `out`/`back` aşamasında iner.
- v0.28 gemi yükleme turu: kamyonet mantığı `game/systems/yard.ts` içinde iki terminal için ortak (`TerminalId = 'rail_station' | 'port'`). Terminal tablosu: `yard(s)`, `capacity`, `speedUp`, `amount`, `price`, `first` (liman: aktif sözleşme ürünü). Dışa açık fonksiyonlar: `feederCount/feederCapacity/feederLeg(s, id, …)`, `platformTotal(s, id)`, `terminalCapacity`, `wanted`, `feederWork`, `advanceFeeders(ctx, id, dt)`, `boardPlatform(ctx, id, cargo)` (binenleri döndürür), `trainLoadTime`, `feederLabel(f, id)`. `ShipState` artık `YardState`'i genişletiyor (`platform`, `feeders`) ve `loading` aşaması var. `port.ts`: `dispatchShip` rıhtım malıyla yüklemeyi başlatır; `boardShip` sözleşme sayımını ve ülke seçimini yapar; `shipLoading(state)`; `shipDepart` olayı yükleme bitince gelir. Kayıt v19 (göç 18). Render: `FeederView` terminal parametresi alır (liman park yerleri liman yerel koordinatlarında, kavşak anahtarları `p0..`). `QuayView` rıhtım kasalarını çizer. `ViewInfo.loading` limanda vinci, istasyonda yüklemeyi bildirir. `RiverTraffic` gemiyi yüklenirken doldurur.
- v0.34 maliyet (yazılımsal çizim, 800×500, aynı sahne): çizim çağrısı değişmedi (~5.100→5.240, AO açık). Yüksek kalitede üçgen sayısı iki katı (0,75→1,54 milyon), kare süresi yaklaşık %40 arttı. Gerçek ekran kartında ölçülmedi.
- v0.33 görsel cila: `World.buildVegetation` ot öbeklerini (5 ince koni tek geometride, `makeSwayMaterial` ile iki renk) ve çiçek kümelerini (sap + 3 baş, köşe rengiyle tek geometri, renk başına bir `InstancedMesh`) yerleştirir; kümeler `vnoise` yüksek olan yerlerde öbeklenir. Adet kaliteye göre 3200 / 1700 / 0. `constructionSite(r, locked)` kilitli arsada şerit zemin, kazık, ip, çiçek ve pano çizer. `PAL.asphalt` (bina avluları) açık beton tonuna, `roadMesh` asfalt paleti bir ton açığa çekildi.
- v0.32 köylü istekleri: durum `requests {active: VillagerRequest | null, nextAt, seq}` (`VillagerRequest {id, name, style, product, amount, gold, gems, expiresAt}`), `CONFIG.requests`. `progression.makeRequest` (ürün kurulu üreticilerden, isim `REQUEST_NAMES[style]`), `Game.villagerRequest(now)` `housekeeping` içinde (duvar saati, çevrimdışı yok), `Game.deliverRequest()` / `canDeliverRequest()`. Olaylar `requestNew`, `requestDelivered`, `requestMissed`. Kayıt v20 (göç 19: boş istek; `normalize` geçersiz isteği siler). `normalize.fill` artık `null` varsayılanın içine inmiyor (sandık/sözleşme/istek olan kayıtlar çöküyordu). Render: `PeopleView.askerWalker(onScreen)` isteği aynı tipte, ekranda ve kameraya yakın bir köylüye verir, ekrandan çıkarsa devreder; o köylü durur, sohbet etmez, istek bitince `THANKS` / `GAVE_UP` söyler (`lastAsk` ödül yazısının yeri). `GameScene.requestWorldPos`, `isRequestVillager`, `requestEndPos`. `Overlay.requestTag` (`bubble request-tag`, stok yeterliyse `ready` ile zıplar; `collect` sınıfını kullanmaz ki bina baloncuğu sorguları karışmasın). `UI.answerRequest`: teslim edilebiliyorsa teslim, değilse Siparişler. `Modals` Siparişler'in üstünde `requestHtml`; `HUD` rozeti isteği de sayar.
- v0.31 eğitim ve yükleme: `Tutorial` adımlarında `now` (panel/pencere açıkken kısa satır), `compact` sınıfı ve ilerleme noktaları. `Guide`: görev bitince görev kartı görünmüyorsa (telefonda panel altında, `opacity: 0`) panelin kapatma düğmesini gösterir; eğitim sırasında (`spotlight`) açık pencerenin kapatma düğmesini de gösterir. Yükleme ekranı `index.html` içinde saf HTML/SVG/CSS; ipuçlarını döndüren küçük satır içi betik `window.__loaderTips` aralığını kurar, `main.ts` yükleyiciyi kaldırırken durdurur. `#loader-fill` ve `#loader-text` kimlikleri aynı kaldı.
- v0.30 arayüz: `ui/dom.ts` içinde `howto(key, lead, more)` tek satırlık ipucu + "Nasıl çalışır?" düğmesi üretir (`data-act="howto"`); açık anahtarlar modül içi bir `Set`'te tutulur, böylece `setHTML` yeniden çizse de açık kalır. `Modals.handle` ve `BuildingPanel.act` bu eylemi ortak olarak işler (`toggleHowto`).
- v0.29 kamyonet geliştirmeleri: `YARD_UPGRADES` (`data/logistics.ts`, Motor `speed` ve Kasa `cap`). Kademe binanın mevcut `cartUp` alanında (`buildings.rail_station/port.cartUp`), bu yüzden yeni durum ve kayıt göçü yok. `yard.ts`: `yardTier(s, id, kind)`, `feederCapacity` Kasa çarpanıyla, `feederLeg` Motor çarpanıyla; `yardSupply(s, id)` tedarik oranı; `nextYardUpgrade(s, id, kind)`. Eylem `buyYardUpgrade(g, id, kind)` (`actions/logistics.ts`), olay `yardUpgraded`. `BuildingPanel.yardHtml(id)` istasyon ve liman bölümlerine eklenir. `FeederView` Kasa kademesine göre kamyonet modelini değiştirir (`BED_MODEL`), yoldaki kamyonetin yerini koruyarak.
- v0.26 sohbet: `game/chatter.ts` (saf): `farmTips(state)` öncelik sıralı ipuçları (`focus` bina), `villagerLine(state, ctx)` dokununca ipucu, yoksa yer, hava, gece, yeni bina (`built` olayı) ve tipe göre satır. Bina ve ürün adları yalnızca yalın halde kullanılır, Türkçe ek tahmin edilmez. `PeopleView.say(i, tap)`, `speeches()`, `heads()`; kendiliğinden sohbet 5–12 sn'de bir, kameradan 60 birim içinde, en fazla 2 balon. `GameScene.pickVillager` (ekranda başa 22 px), `villagerSay`, `villagerSpeech`. `UI` dokunmada önce köylüye bakar. `Overlay` 4 `chat-tag` balonu çizer (ghost + tuval; `dom.wrapLines` satır böler, çizici satır başına bir metin çizer). İpucu balonu tıklanabilir (`pointer-events: auto`) ve `onSelect(focus)` ile paneli açar.

## Durum modeli (`game/state.ts`)
`GameState` tamamen JSON-serileştirilebilir. Önemli alanlar: `buildings[id] {built, level, worker, manager, progress, running, batches, pending}`, `inventory`, `sell` (all/surplus/export/none), `fleet` (v0.14, eskiden `truck`), `train`, `deliveries`, `ship` (v0.3: `{phase, t, waited, cargo, cargoValue, country}`), `run` (tur kazancı), `prestige` (`tokens` toplam kazanılan, `spent`, `perks`), `quests`, `stats` (ömür boyu), `orders`, `boosts`, `shop`, `settings`, `flags`.

## Kayıt sistemi (`save/`)
- Zarf: `{ v, savedAt, checksum, data }`; checksum veri bütünlüğünü doğrular.
- Her kayıtta önceki birincil kayıt **yedek** slota kopyalanır; bozuk birincil → yedekten yüklenir.
- `migrations.ts`: sürüm N'den N+1'e saf dönüşümler; asla silinmez. v2→v3: araya eklenen 3 hikâye görevi için `mainIndex` kaydırılır (oyuncu bulunduğu görevde kalır). v3→v4: liman görevleri için `mainIndex ≥ 28` ise +2. v4→v5: sözleşme görevi için `mainIndex ≥ 30` ise +1, `ship.contract` eklenir. v5→v6: şeker zinciri görevleri için `mainIndex ≥ 31` ise +4. v6→v7: yün zinciri görevleri için `mainIndex ≥ 23` ise +4. v7→v8: Aşama 5 görevleri sona eklendi (kayma yok); "İlk Miras" görevi Aşama 5 öncesine taşındığı için `28 ≤ mainIndex ≤ 38` ise −1; başaklar yeni prestij formülüne oranla dönüştürülür. v9→v10: tek kamyon `fleet[0]` olur (sınıfı depo seviyesine göre), görevler için `mainIndex ≥ 24` ise +4, `15–23` ise +2. Basamaklar sırayla çalışır, eski bir kayıt her eklenen görev için doğru kaydırılır.
- `normalize()`: yeni eklenen binalar/ürünler/alanlar için eksik değerleri varsayılanla doldurur → içerik güncellemeleri eski kayıtları bozmaz.
- Otomatik kayıt 15 sn + sekme gizlenince + `pagehide`/`beforeunload`'da senkron kayıt.
- Dışa/içe aktarma (base64) Ayarlar'da.
- `StorageAdapter` arayüzü: bulut kayıt veya Capacitor Preferences buraya takılır.

## Render (`render/`)
- `GameScene`: renderer, ışıklar (yarıküre + gölgeli güneş; güneş kamerayı takip eder, gölge alanı yakınlaştırmaya göre ayarlanır), bina görünümleri, kamyon, seçim halkası, picking.
- **Yollar:** `roads.ts` yalnızca veridir (yol orta çizgileri, genişlikler, kamyon rotası, nehir eğrisi). Render bilmediği için Node testleri tarafından okunur. `roadMesh.ts` ağı tek mesh olarak çizer (ayrıntı aşağıda, v0.35): saydam, `depthWrite: false`, `renderOrder` −1000 (su −2000). Yüzey aşamaya göre değişir (toprak <2, taş 2–3, asfalt ≥4). `clearance(x, z)` bir noktanın en yakın yol kenarına uzaklığını verir: ağaç, saz ve yol kenarı süsleri bununla yoldan uzak tutulur. `tests/run.ts` "Map" testleri hiçbir yolun bir binanın çekirdeğinden geçmediğini, her binaya bir yolun ulaştığını ve nehri yalnızca köprünün geçtiğini doğrular. Bina konumu ya da yol değişince bu testler çalıştırılmalı.
  - **Taban alanları (v0.11):** her `BuildingDef` en yüksek kademedeki yerel taban alanını `footprint` (minX, minZ, maxX, maxZ) olarak taşır. `roads.ts` bunlardan döndürülmüş kutular (`FOOTPRINTS`) kurar; `footprintDistance` işaretli uzaklık, `nearestFootprint` en yakın binayı verir. Tarayıcı testi her modelin bu alana sığdığını ölçer: modeli büyütürken taban alanı da güncellenmeli.
  - **Bağlanma:** `resolveRoads()` (önbellekli) her yol ucunu inceler. Uç başka bir yolun yakınındaysa kavşaktır; değilse `CONNECT_REACH` içindeki en yakın binaya bağlanır: binanın kenarına ve `TUCK` kadar içine nokta eklenir, uç `into` alanına yazılır. `roadMesh` şeritleri `nearestFootprint(p).d < −TUCK` olan yerde keser, böylece yol binanın dış kenarının hemen altında biter.
  - **Uç türleri:** `tee` (başka yolun ortasına değen uç), `node` (birden çok ucun buluştuğu nokta), `open`, `building`, `water`. Yan yolların yüzey katmanı ana yoldan sonra çizilir. T uçlarının yüzeyi ana yolun yarı genişliği içinde kırpılır. Düğüm kavşaklarında kollar en geniş kolun yarı genişliğinde kesilir ve kol uçlarının köşelerinin dışbükey zarfı düz yüzeyle doldurulur. Yalnızca açık uçlara yuvarlak yama konur.
  - `World.terrainHeight` taban alanlarının 3,5 birim çevresinde yüksekliği yumuşakça sıfıra indirir (nehir oyulmasından önce).
- `world/river.ts` (v0.13): `River` sınıfı nehrin her şeyini taşır: su şeridi, kıyı kayaları ve çakılları (instanced, tohumlu rastgele, her yüklemede aynı), saz öbekleri ve kamışlar (sallanma malzemesi), nilüferler, aşamaya göre köprü, ördekler, sıçrayan balık ve su halkaları, kıyıdaki balıkçı. `World.setStage` köprüyü aşama eşiğinde yeniden kurar (`wood` <3, `stone` 3, `grand` ≥4). Köprüler yüzlerce taş ve korkuluktan oluşur; `Batch` bunları malzeme başına tek mesh'te birleştirir. Tüm köprüler aynı güverte profilini (`deckTop`) kullanır, `bridgeDeckY` kamyonun yüksekliğini verir.
  - Su shader'ı (`makeWaterMaterial(genişlik)`) metre cinsinden çalışır: kenara uzaklıktan derinlik rengi, akıntı çizgileri (nehrin her yerinde tek hızda; farklı hızlar deseni zamanla kılcal çizgilere böler), kıyı köpüğü, pırıltılar ve `uObs` dizisindeki (x, z, yarıçap; en çok 24) engellerin çevresinde köpük ve akış yönünde (+z) iz. Engeller: köprü ayakları, sudaki kayalar, ördek annesi (hareketli) ve `GameScene.waterside()` ile kurulu iskele/liman kazıkları. Su şeridi arazinin oyulduğu bölgeden geniştir; kıyı çizgisini arazinin suyu kestiği yer oluşturur.
  - Nehir sandığı: `Game.riverCrate` (housekeeping içinde) sandığı planlar, çıkarır ve süresi dolunca kaldırır; durum `state.river`. `GameScene.updateCrate` sandığı `crateProgress()` ile akıntı boyunca taşır, köprüde orta kemerden geçirir. `Overlay` sandığın üstüne dokunulabilir bir etiket koyar.
- `World`: arazi (gürültülü yükseklik + köşe renkleri), nehir (`river.ts`), yollar (`roadMesh`), kasaba, instanced ağaç/çalı/taş/çiçek, bulutlar (kameraya yaklaşınca ya da bakış hattına girince saydamlaşır), kuşlar, aşamaya bağlı dekor grupları.
- `models/`: `ModelFactory(tier, stage, quality) → { group, anchorY, update(t, dt, info) }`. Kayıt defteri `models/index.ts`. Bina verisi modele `model` anahtarıyla bağlanır. Model yeniden kurulunca `GameScene.disposeModel` modele özel geometri/malzemeleri serbest bırakır; `geom.ts` ve `materials.ts` önbelleğindeki ortak kaynaklara (`isSharedGeometry`/`isSharedMaterial`) dokunmaz. **Kural:** önbellekten gelen geometri veya malzeme asla değiştirilmez (ör. `cone()` geometrisini döndürmek bütün koni kullanan modelleri bozar); farklı bir şekil gerekiyorsa yeni geometri oluşturulur (bkz. `farmBreakfast.ts` `hipRoof`).
- `PostFX`: karenin son görünümü.
  - Düşük kalite: düz `renderer.render`.
  - Orta: `EffectComposer` çalışır. Sahne HalfFloat ve 4× MSAA hedefe çizilir. Ardından eşikli bloom (yalnızca gece açık), `OutputPass` (ton eşleme + sRGB) ve `HarvestGrade` gelir. `HarvestGrade` ekran uzayında doygunluk, ayrık ton, S eğrisi ve kenar karartması uygular.
  - Yüksek: ek olarak RenderPass'ten sonra yarım çözünürlüklü `GTAOPass` çalışır. AO'nun normal geçişi her materyali yok saydığı için seçim silindirleri (`registerPicker`) bu geçiş boyunca gizlenir. `watch()` ilk iki dakikada kare süresini izler ve sürekli yavaşlıkta AO'yu kapatır.
  - `setMood(night, rain)` bloom gücünü ve renk düzenlemeyi atmosfere bağlar.
- `contact.ts`: temas gölgeleri. Tek bir birim dörtgen ve paylaşılan `ShaderMaterial` kullanılır; her gölge bir instance'tır. Shader, köşeleri yuvarlatılmış bir kutuyu instance ölçeğinden okunan sabit dünya biriminde yumuşak kenarla çizer.
  - `contactShadows(model)`, model kurulurken zemine değen katı parçaları bulur: yükseklik > 0,8, taban < 0,45, ince direkler ve büyük zemin plakaları hariç.
  - `treeShadows` ağaç ve çalılar içindir.
  - Geometri ve materyal paylaşılır; `disposeModel` onlara dokunmaz.
- Su (`render/water.ts`, v0.42, testli): `makeWaterMaterial` (nehir) ve `stillWater` (göl, körfez, havuz) ortak bir GLSL gövdesini kullanır: derinlik rengi, ışık ağları, yansıma, köpük, bulut gölgesi. `stillWaterGeometry` her ışında araziyi sorup gerçek kıyıyı bulur; `aShore` kıyıya metre, `aOpen` başka suya açılma payıdır. Suda duran nesneler `obstacles` listesiyle verilir (x, z, yarıçap; oyun sürerken değişebilir). `fallMaterial` ve `sprayMist` şelale içindir. Işık ağı yalnızca sığda, köpük yalnızca kıyıda hesaplanır; düşük kalitede ağ, yansıma ve bulut yoktur. Nehir gölden önce çizilir ve göl ağzında dalgalanmaz, yoksa göl yüzeyini deler.
- Yükleme ekranı (v0.48): `index.html` içinde saf HTML/SVG ve satır içi betik, stil `ui/loader.css`. Betik kaydı yalnızca karşılama için okur (`farmGuess`; aşama adları ve mevsim süresi veriyle aynı olmalı, birim testi denetler), asıl yükleme `SaveManager`'da. `main.ts` ekranı `window.__loader` ile sürer (`go`, `text`, `started`, `fail`, `leave`). Hareketler yalnızca `transform`/`opacity` kullanır ki sahne kurulurken takılmasın. v0.31'deki `__loaderTips` kaldırıldı.
- Mevsimler (v0.47): `data/seasons.ts` saf ve testli; `seasonAt` mevsimi, `seasonLook` görünüm ağırlıklarını (`spring`, `autumn`, `snow`, `cold`, `melt`) `stats.playSeconds`'ten hesaplar. `GameScene` bunları `atmosphere.season`'a verir, `Atmosphere` `uSeason`'a yazar. Gölgelendiriciler `SEASON_GLSL` (`snowCover`, `snowTone`, `seasonGrass`) kullanır; `patchSeason` düşük kalitede de ekler. Bitkiler `makeSwayMaterial`'ın `kind` değeriyle ayrılır: `tree`, `leaf`, `evergreen`, `crop`, `indoor`. `render/flakes.ts` kar tanesi, taç yaprağı ve yaprak bulutudur. Yağış `cold` ile kara döner; ses ve ıslaklık yalnızca `atmosphere.liquid`'i görür.
- Yağmur (`render/rain.ts`, v0.46): `Atmosphere` yağış miktarını `uRain`, zeminin ıslaklığını `uWet` (`wetStep`, testli) olarak yazar. `Streaks` kamera hedefinin çevresindeki kutuda düşen damlalar (yalnızca köşe gölgelendirici), `Splashes` araziye konan sıçramalar, `Rainbow` yağmur sonrası yay. Islak görünüm `surface.ts` içindeki `RAIN_GLSL` ile gelir (`puddle`, `puddleLight`, `rainRings`); zemin, yol, çatı ve kaplamalar kullanır, su yalnızca halkaları alır. Düşük kalitede ıslaklık yoktur. `atmosphere.strikes` artınca `AudioManager` 1–3 sn sonra gök gürültüsü çalar.
- Gece ışığı (`render/lightField.ts`, v0.43, testli; kalite ≥ Orta): `LightField` kameranın baktığı yerin çevresini (120–480 m) tepeden 512² bir ışık haritasına çizer. Lambalar ve camlar yarım saniyede bir sahneden toplanır (`meshGlows`, mesh başına önbellekli; `PAL.glass` / `PAL.yellow` + emissive ile tanınır), farlar her kare `userData.beam` taşıyan nesnelerden okunur. Alfa kanalı ışığın yüksekliğini taşır. `patchClouds` kullanan bütün malzemeler ve su, haritayı `nightLight(dünya konumu)` ile okur; gündüz gücü 0 olduğu için atlanır. Düşük kalitede eski ışık lekeleri kalır.
- `render/fireflies.ts`: kamera hedefi çevresinde ateş böcekleri; yalnızca çimende doğar, `LightField.extra` ile zemini aydınlatır. `regions/shared.ts` › `roadLamps` ve `lantern` bölge ışıklarını koyar.
- Bitkiler (`render/foliage.ts`, v0.41, testli): `crownGeometry`, `pineGeometry` (isteğe bağlı kar), `cypressGeometry`, `willowGeometry`, `trunkGeometry` (kök, eğim, dallar), `birchTrunkGeometry` + `birchBark()`, `fernGeometry`. Yaprağın açıklığı, tonu ve üstündeki kar `uv` içinde taşınır, `makeSwayMaterial` okur; doku yoktur. Yeşil olmayan yapraklar için (çiçek) üçüncü parametre `leaves`. Düşük kalitede hepsi basit koni ve küredir.
- Zemin (`world/ground.ts`, v0.40, testli): `groundAt` her nokta için çimen rengini, altındaki çıplak zeminin rengini, ne kadar göründüğünü ve türünü (kaya, kum, kar; kalanı toprak) verir. Shader aradaki kenarı gürültüyle çizer ve her türe kendi dokusunu verir; düşük kalitede desenler kapalıdır.
  - 8×8 karo; dik bölgeler ince, yalnızca dağ olan karolar kaba. Farklı sıklıktaki komşuların arasını karoların etek şeridi kapatır.
  - Traverten havuzları ve çeltikler ayrı model değildir: `springsStep` / `paddyStep` düzgün bir "basamak numarası" verir, shader suyu ve setleri bu sayının kesrinden çizer. `springsWet` / `paddyWet` suyun nerede olabileceğini, `paddyPlot` pirincin nereye dikileceğini söyler (shader ile aynı sınırlar).
- `surface.ts` (v0.34): `applySurface(material, kind)` paylaşılan Lambert malzemeye `onBeforeCompile` ile yüzey deseni ekler (`roof`, `boards`, `plaster`, `stone`, `paving`, `steel`, `wood`, `metal`, `glass`, `curtain`…).
  - Desen nesne uzayındaki konumdan hesaplanır; birleştirilen parçalarda bozulmaz, hareketli parçalarla birlikte gider. `fwidth` ile çizgiler pikselden inceleşmeden söner.
  - `materials.ts` rengi yüzeye eşler (`MATERIAL_OF`); `box()` duvar ve avlu boyundaki kutularda `wallSurface()` sonucunu kullanır. Elle seçmek için `mat(renk, { surface })`.
  - `userData.surface` taşıyan malzemeler `mergeStatic` için güvenlidir; başka `onBeforeCompile` yamaları birleştirilmez.
  - `patchClouds` bulut gölgesini yüzeylere, zemine, yollara ve yapraklara ekler; şiddeti ve gökyüzü renkleri `globalUniforms` içindedir, `Atmosphere` günceller.
  - `setSurfaceQuality(q)` ilk model kurulmadan çağrılmalıdır (`GameScene` kurucusu). 0'da yamalar, pahlar ve öbekli ağaçlar kapalıdır.
- `world/roadMesh.ts` (v0.35): bütün yol ağı tek mesh ve tek çizim çağrısıdır.
  - Yolların çevresi 0,5 m'lik hücrelerle örtülür. Her köşe, birleşik yol alanının kenarına işaretli uzaklığı (`aField.x`) ve onun gradyanını taşır. Birleşen yollar yumuşak minimumla (`smin`) kaynaşır, köşeler böyle yuvarlanır.
  - `aInfo` = yol boyunca konum, enine konum, işaret solması, ana yol mu. Her hücre tek bir yola aittir; yoksa çizgiler kavşakta karışır. `aZebra` = en yakın yaya geçidine uzaklık.
  - Shader uzaklıktan yüzey, bordür ve kenarı çıkarır; normali eğerek bordüre ve tekerlek izine kabartma verir. Aşama değişince yalnızca shader değişir.
  - Bina yakınında yol 0,05 m'ye iner, avlu levhası (≥0,1 m) üstünü kapatır. Zemin `polygonOffset` ile geride durur.
- `ui/mapArt.ts` (v0.39, testli): harita ekranının resmi (SVG). `landSvg` duran resim, `liveSvg` üstündeki hareketli katman; ayrı oldukları için arazi yeniden boyanmaz. Yol, nehir ve bina yerleri oyunun kendi verisinden gelir; yeni bölgeye `GROUND`, `FLOOR`, `MARKS` ve `SCATTER` kaydı eklenir. `ui/regions.ts` iğneleri ve kartı kurar. Pencerelerde `parts()` her bölümü yalnızca değişince yeniler.
- `models/machines.ts` (v0.38, testli): binaların hareketi. Her model bir `Machinery` kurar, ona parça ekler (`door`, `gears`, `belt`, `vent`, `stir`, `agitator`, `flag`, `vane`, `spray`, `gauge`, `hoist`) ve kendi `update`'inin başında `fx.update(t, dt, info)`, `onCollect`'te `fx.collect` çağırır. Dönen her şey `fx.clock` ile ilerler (hız `fx.power` ile yumuşar); kare başına sabit artış yazılmaz. `userData.moving` işaretli parçaları `mergeStatic` birleştirmez. Düşük kalitede yalnızca süs olan parçalar durur ve binayla birleşir. Tarayıcı testi her binayı 30 saniye çalıştırıp ayak izinden taşan parça arar.
- `models/motion.ts` (v0.37, yalnızca `three`'ye bağlı, testli): insan ve hayvan hareketleri.
  - Pozlar (`poseWalk`, `poseIdle`, `poseTalk`, `poseWave`, `poseWork`, `poseSit`, `poseCycle`) zamanın ya da gidilen yolun saf fonksiyonudur. Ortak bir taslak pozu doldurur, `apply` kemiklere uygular. Mod değişince 0,3 sn'de yumuşar. Kalça, alttaki ayak yere basacak kadar iner.
  - `Job` işçinin işidir; `characters.ts` içindeki `equip(worker, job)` aleti de verir. Yeni iş: `Job`'a ad, `poseWork`'e bir `case`, gerekiyorsa `equip`'e alet.
  - `hold` uzun aleti sağ ele, `hang` asılı eşyayı (sepet, kova) ele, `wear` bir şeyi gövdeye bağlar. Figüre doğrudan `add` edilen parça gövdeyle eğilmez.
  - `patrol(w, points, speed, pause, face?)`: noktaların y'si zemindir, `face` çalışırken bakılan yön.
- `bakeRig` (`models/rig.ts`): figürü kemik başına tek ağırlıklı bir `SkinnedMesh`e toplar. Geometri önbellekte ortaktır, iskelet kopya başınadır (`disposeModel` atar). `mergeStatic` kemikleri her zaman hareketli sayar.
- `scene/truckMotion.ts`: `steerAngle` ön teker açısını, `trail` römorkun yönünü verir.
- `models/rig.ts` (v0.36): hareket eden figürlerin kiti. `characters.ts` (insanlar, hayvanlar) ve `vehicles.ts` (kamyon, traktör, araba, forklift, konteyner, kasa) bunu kullanır; tren ve gemi de.
  - `bake(key, parts)` birlikte hareket eden parçaları tek mesh'e katlar; renkler köşelerde durur, hepsi `paintMaterial()` malzemesini paylaşır. Cam ve lambalar gece ışıması için kendi malzemesinde kalır. Geometri anahtara göre önbellektedir: anahtar, sonucu değiştiren **her** değeri içermelidir.
  - Eklemler `joint(x, y, z, …)` gruplarıdır. `userData` sözleşmesi aynıdır: `legs`, `arms`, `head`, `wheels`, `setLoad`, `setDoors`, `setTier`.
  - Ayrıntı kaliteye bağlıdır: orta ve düşükte küçük parçalar atılır, yuvarlaklar daha az dilimlidir. Tekerlekler gölge atmaz.
- `geom.ts` (v0.35): `box()` yerdeki büyük levhaları avlu geometrisine çevirir (`groundSlab`; orta ve yüksek kalite), `leanRoof()` tek yöne eğimli çatı üretir.
- `foliage.ts` (v0.34): `crownGeometry(r, sy, seed)` öbekli taç, `pineGeometry(r, h, base, lite)` katmanlı çam. Taçta başka öbeğin içinde kalan üçgenler atılır, normaller tacın merkezinden dışarı bakar.
- `shaders.ts`: başak (büyüme + rüzgâr + renk geçişi, tek draw call), meyve büyümesi, yaprak sallanması, su, gökyüzü.
- `Atmosphere`: gün-gece ve yağmur. Anahtar karelerden gökyüzü, sis, güneş/ay rengi-yönü, ortam ışığı; gece pencere (cam malzemeleri) ve lamba ışıması, yıldız noktaları, kameraya bağlı geri dönüştürülen yağmur çizgileri, ışıksız su shader'ı için `uLight`. Oyun durumunu okumaz/değiştirmez.
- `Effects`: havuzlanmış instanced parçacıklar (sikke, tane, ışıltı, toz, konfeti) ve halka efekti — çalışma zamanında bellek ayırma yok.
  - `DustPool` (v0.11): düz gölgeli toz bulutları. Her bulut hız, sürtünme (exp(−2,4·dt)), kaldırma, rüzgâr sürüklenmesi ve zemin sınırıyla basit fizik izler; büyüyüp saydamlaşarak söner. Kapasite kaliteye göre 320/200/90. `wheelDust(konum, yön, hız, renk, ölçek)` ile beslenir.
  - `GameScene.updateTruck` kamyonun kat ettiği yola göre yüzeye bağlı (asfalt/köprü, parke, toprak) süspansiyon sallantısı ve toz oranı uygular; yağmur tozu bastırır. Model `dusters` listesi verirse (`BuildingModel.dusters`, ör. traktör) `updateDusters` onların hareketinden toz üretir.
- `CameraController`: kaydırma/yakınlaştırma/döndürme, sınırlar; dokunmatik çoklu parmak desteği. Her şey bir hedef poza (goal) yumuşakça yaklaşır. Yakınlaştırma imlecin altındaki zemin noktasını (y=0 düzlemine ışın) yerinde tutar. Atalet px/sn cinsinden, kare hızından bağımsız. `zoom`/`rotate` (45° adım)/`home` UI düğmeleri için. `flyTo(x, z, mesafe, ekranOfseti)`, hedef noktayı ekran merkezinden verilen piksel kadar uzağa yerleştirir: `UI.freeArea()` panelin kapladığı alanı ölçer (yan kart / alt sayfa) ve binayı boş alanın ortasına koyar.
- **Kalite seviyeleri** (Düşük/Orta/Yüksek/Otomatik): piksel oranı, antialias, görüntü sonrası işleme (Orta: renk + gece bloom, Yüksek: + AO), gölge haritası boyutu, arazi çözünürlüğü, bitki yoğunluğu, başak yoğunluğu, parçacık havuzu. Otomatik tespit + düşük FPS uyarısı.

## Ses (`audio/`)
- `music.ts` saf veridir (Node testleri okur). `composeBar(ölçü, ruh hali, yoğunluk, tohum)` bir ölçünün notalarını verir: pad, bas, arpej, melodi (gündüz `lead`, gece `bell`), kick, shaker. 8 ölçülük cümle bir akor yürüyüşünü iki kez çalar; melodi cümle başına seçilen 2 ölçülük ritim motifinden türer, güçlü vuruşlarda akor sesine oturur, her üçüncü cümlede susar. Yoğunluk çiftliğin aşamasıdır. `moodFor(gece, yağmur)` ruh halini seçer.
- `ambience.ts` saf bir karışım fonksiyonudur: kamera hedefi, uzaklık, gece ve yağmurdan rüzgâr, nehir (`riverX`'e uzaklık), kuş, cırcır böceği ve en yakın hayvan kaynaklarının düzeylerini hesaplar.
- `workshop.ts` (v0.45) bina sesleri: `VOICE_OF` her binaya bir ses verir (test eksik binayı yakalar), `workshopMix` çalışan binalardan duyulacak en fazla üç farklı sesi seçen saf fonksiyon, `playVoice` bir sesin 1–2 saniyelik cümlesi. `AudioManager.update` cümleleri `REPEAT` aralıklarıyla tekrarlar (çevre veriyolu); `playBuilding` dokunmada çalar (efekt veriyolu). `measureVoice` düzeyleri tarayıcı testinde ölçer.
- `synth.ts` WebAudio grafiğini ve enstrümanları kurar; `BaseAudioContext` aldığı için aynı kod `OfflineAudioContext`'te de çalışır. Grafik: müzik → yağmurda kapanan alçak geçiren filtre → kısma (duck) → sıkıştırıcı; efektler (isteğe bağlı stereo konum) ve doğa sesleri ayrı veriyollarında; müzik ve efektler üretilmiş bir yankıya gönderilir.
- `AudioManager` 120 ms'de bir çalışan ve 0,7 sn ileriyi `ctx.currentTime` ile planlayan bir zamanlayıcıyla ölçüleri çalar (sekme gizliyken bağlam askıya alınır). Ruh hali ve tempo yalnızca cümle başında değişir. `update(dt, kare)` her karede doğa seslerini uygular; `main.ts` kareyi atmosfer, kamera ve kurulu hayvan binalarından üretir. `play(ad, pan)` efektleri çalar: altın ve geliştirme tekrarları pentatonik gamda yükselir. `selfTest()` müzik, tüm efektler ve doğa seslerini çevrimdışı işleyip tepe/RMS/kırpılma bildirir; tarayıcı testi bunu kullanır.
- Ses düzeyleri ayarlarda (`musicVol`, `sfxVol`, `ambVol`, 0..1) saklanır ve karesel bir eğriyle uygulanır. Yeni alanlar kayıt yüklenirken `normalize` ile varsayılanlarla dolar; kayıt sürümü değişmedi.

## UI (`ui/`)
- **Dünyaya bağlı etiketler** (balon, tabela, uyarı, kamyon/gemi rozeti, öğretici oku) tek bir tuvale (`.label-canvas`) çizilir (v0.12.2).
  - Her etiketin HTML öğesi düzeni ve tıklamayı sağlamaya devam eder, ama görünmezdir (`.ghost`, opaklık 0). `dom.placeAt` onu her karede yerleştirir ve konumunu `_pos` olarak saklar.
  - `labelPaint.paintLabel` öğeyi içeriği, sınıfı, piksel oranı ya da yazı tipi değiştiğinde bir kez bit eşleme olarak çizer. Hesaplanmış stilleri ve öğe/yazı kutularını okuyarak arka planı, köşeli kenarlığı, gölgeyi, balon kuyruğunu (`::after`), SVG simgeleri (`currentColor` yazı rengiyle değiştirilir) ve yazıları çizer.
  - `Overlay.draw` bit eşlemleri her karede kesirli konumda tuvale koyar. Etiket durunca tam cihaz pikseline oturur, böylece dururken keskindir. Zıplama, sallanma ve ok animasyonları kodla yeniden üretilir (CSS animasyonları hayalet öğelerde kapalıdır).
  - Neden: DOM kutularını her karede piksel altı adımlarla kaydırmak bazı tarayıcılarda yazı ve kenarlıkların yeniden çizilmesine ya da piksele oturmasına yol açıyor, kamera hareketinde titreme olarak görünüyordu. Tam piksele yuvarlamak da (v0.11) etiketi birkaç kare dondurup zıplatıyordu. Tuvaldeki bit eşlem yalnızca yeniden örneklenir ve sahneyle birlikte kayar.
  - Uçan "+N" yazıları DOM'da kalır: kısa ömürlüdürler ve kamerayı izlemezler.
- `HUD`, `BuildingPanel`, `Modals`, `Overlay`, `Toasts`, `UI` (birleştirici).
- **Yönlendirme (v0.19):**
  - `Guide.ts` mevcut hikâye görevi için sıradaki dokunuşu her karede çözer: `{ world: binaId }` (ok tuvalde, `Overlay.guideTarget`) ya da `{ el }` (DOM halkası ve ok). Bina hedefleri önce dünyada, panel açılınca paneldeki düğmede (`PANEL_BUTTON`); pencere akışları alt menü → sekme → düğme (`MODAL_FLOWS`). İlk hikâye görevlerinde kendiliğinden, sonra "Göster" ile açılır. `spotlight` açıkken hedef dışında ekran kararır (`box-shadow` deliği, tıklamayı engellemez).
  - `Tutorial.ts`: mektup ve 9 adım. `opens` alanı ekran parçalarını (`HudPart`) adımlara bağlar; `HUD.shows` ve `Overlay.showsSign` buradan sorar (`shows`, `showsSign`). Büyümüş çiftlikte yeniden başlatılırsa (`replay`) hiçbir şey gizlenmez. Biten görevin ödülünü `onClaim` ile kendisi alır. Görev adımları ilgili görev geçilince, bilgi adımları düğmeyle ilerler. Bilgi adımlarında `Guide.override` hedefi seçiciyle verir. Durum `state.tutorial` (`intro`, `step`, `done`); prestijde sıfırlanmaz.
  - `game/nextStep.ts` (saf, testli): `questCost` görevin sıradaki adımının altın bedeli, `earnStep` elle altın kazandıran dokunuş (`harvest`, `ship` ya da bekle). `Guide` ve `Tutorial` ikisini de kullanır.
  - `QuestPop.ts`: görev tamamlama kartı. `Modals` 'chapter' ekranı bölüm kartıdır; Hikâye sekmesi bölümleri gösterir.
  - `game/questHint.ts`: görev ipucu, görevin `hint` alanı ya da hedef türünden üretilir; durum verilirse kilit nedenini ve aşama için kalan kazancı söyler (saf fonksiyon, testli).
  - Bölümler `data/quests.ts` → `CHAPTERS` (`from`: ilk görev kimliği); `progression.chapterOf` / `chapterRange` / `questReached`. Hikâye konumuna bağlı açılışlar (nehir sandığı, teslimatlar) artık görev kimliğiyle tanımlı (`CONFIG.riverCrate.fromQuest`, `logistics.deliveryFromQuest`).
- `onTapAction`: `data-act` delegasyonu; canlı güncellenen listelerde parmak altındaki buton yeniden çizilse bile dokunuş kaybolmaz.
- `icons.ts`: el yapımı SVG ikon seti.
- `hud.css` (v0.49): ekran çatısı (tabela, menü rafı, görev kartı, Bekir Amca'nın kartı, mektup, pencere yerleşimi, sekmeler). Telefon düzenleri üstteki değişkenleri (`--dock-h`, `--board-h`) değiştirir. `#ui.dock-window`: menü çubuğundan açılan pencere; çubuk karartmanın üstünde kalır.
- `styles.css`: tasarım token'ları (`--ink`, `--wheat`, `--meadow`...), duyarlı yerleşim (telefon alt sayfa / masaüstü yan kart / yatay mod), `prefers-reduced-motion`.

## Nasıl genişletilir
### Yeni üretim zinciri (ör. sebze → konserve, şeker → pasta)
Tarifler birden fazla girdi alabilir (`recipe.inputs` dizisi). Simülasyon en kıt girdiye göre parti sayısını hesaplar; panel her girdiyi ayrı gösterir, `inputRate(state, id, productId)` girdi başına tüketimi verir. Örnek: `models/farmSugar.ts`, `data/buildings/sugar.ts` içindeki `patisserie`. Zinciri bir bölgeye koymak için binalara `region: 'forest'` ver ve konumu o bölgenin `rect`'i içinde seç (test kontrol eder). Hayvanlı bina örneği: `models/farmWool.ts` (koyunlar `wander` ile dolaşır, yün `makeGrowMaterial` ile döngüye bağlı kabarır).
1. `data/products.ts`: `tomato`, `canned` ürünlerini ekle (kategori, fiyat, ikon, varsayılan satış).
2. `ui/icons.ts`: ikonları ekle.
3. `data/buildings/<zincir>.ts` (yeni dosyaysa `data/buildings/index.ts`'e ekle): `greenhouse` (tarif: → domates) ve `cannery` (domates → konserve) ekle; `stageRequired`, maliyetler, işçi/yönetici, `model`, `position`.
4. `render/models/`: iki `ModelFactory` yaz, `models/index.ts`'e kaydet.
5. İsteğe bağlı: `data/quests.ts`'e görev, başarım ekle; `render/world/roads.ts`'te yol bağlantısı (`npm test` yolun binalardan geçmediğini doğrular).
6. `npm test` → tempo botu yeni zinciri otomatik kullanır.
Kayıt göçü gerekmez: `normalize()` yeni binaları ekler.

### Yeni bölge
1. `data/regions.ts`: `REGIONS`'a kayıt ekle (`rect` diğerleriyle çakışmamalı, `view`, `sign`, aşama, fiyat, bonus, renk; iç halkanın dışındaysa `requires` ile kenar paylaştığı bölgeler). Gerekirse `WORLD.size`'ı büyüt, `RAIL_END`/`ROAD_TUNNEL_X` dağ halkasında kalsın.
2. `render/world/regions/<ad>.ts`: `(ctx: SceneryContext) => SceneryBuild` yaz (yardımcılar `shared.ts`'te: `scatter`, `instanced`, `drapedRect`...), `index.ts` içindeki `BUILDERS`'a kaydet.
3. `render/world/terrain.ts`: `sceneryHeight` içinde yükseklik profili, `ground.ts` içindeki `groundAt`'te renk ve zemin türü.
4. İsteğe bağlı görev (`goal: { type: 'regions' }`) ve başarım eşiği. Kayıt göçü gerekmez.
5. `npm test` (çakışma, kilit, tempo) ve tarayıcı testi.

### Yeni oyun sistemi
`game/systems/<ad>.ts` içinde `advanceX(ctx, dt)` yaz, `simulation.simulate` içinde çağır (çevrimdışı ve zaman atlaması otomatik işler). Oyuncu eylemleri `game/actions/<ad>.ts`'e, `Game.ts`'e tek satırlık delegeler. Görünümü varsa `render/scene/<Ad>View.ts` (`SceneContext` alır, `update(frame)`), `GameScene`'den çağrılır.

### Çok oyunculu / bulut / sezon
- `Game` eylemleri deterministik ve `{ok, reason}` döndürür → sunucu doğrulamasına uygun.
- `StorageAdapter` → bulut kayıt; `EventBus` → analiz/telemetri; `GameState.flags` ve `stats` → etkinlik/sezon ilerlemesi.

## Performans notları
- Paylaşılan geometri ve malzeme önbellekleri (`geom.ts`, `materials.ts`).
- Instancing: başaklar, ağaçlar, çalılar, çiçekler, sazlar, elmalar, parçacıklar.
- Dünya üstü DOM katmanı yalnızca değişen metni yazar (`setText`/`setHTML`).
- Sekme gizliyken render durur; geri dönüldüğünde çevrimdışı hesap yapılır.
- Bilinen sınırlama: GPU'suz ortamlarda (yazılımsal WebGL) FPS düşüktür; Düşük kalite önerilir.

- **Statik birleştirme (v0.18, `render/models/mergeStatic.ts`):** `probeDynamic` bir modelin `update()` fonksiyonunu birçok durumda oynatır, konumu, görünürlüğü ya da malzemesi değişen her nesneyi hareketli sayar. `mergeParts` kalan ağları en yakın hareketli ataya (yoksa köke) malzeme, gölge ayarı ve öznitelik kümesine göre `mergeGeometries` ile birleştirir. InstancedMesh, saydam ya da shader malzemeler, `onBeforeCompile` kullanan (sallanma/büyüme) malzemeler, `renderOrder` ve morph öznitelikli ağlar atlanır. Bina modellerinde temas gölgelerinden sonra, bölge manzaralarında kurulumdan sonra çalışır. `?merge=0` kapatır; `?renderScale=` piksel oranını çarpar.

## Test
- `tests/run.ts` (Node): formüller, zincir, depo doluluğu, çevrimdışı=canlı, kayıt/yedek/bozulma, göç (v1→v12), harita bölgeleri (çakışma, satın alma, aşama ve komşu kilidi, sıfırlama), balık zinciri, nehir sandığı, görev, prestij, Miras Mağazası etkileri, liman ve ihracat (talep, gemi, çevrimdışı kaptan), ihracat sözleşmeleri, yün zinciri, şeker zinciri (iki girdili tarif), tempo botu (sabit tohumlu `Math.random`, tekrarlanabilir).
- `tests/e2e.cjs` (Playwright): gerçek tarayıcıda hasat → görev ödülü → sefer → panel → geliştirme → işçi → tüm menüler → gün-gece anahtarı → Miras satın alma → liman paneli, İhraç modu ve gemi gönderme → Siparişler ekranından sözleşme kabulü → nehir sandığına dokunma → harita penceresinden bölge satın alma (perde kalkar, kamera sınırı genişler) → köşe bölgesinin eksik komşuyu sorması ve satın alınması → her modelin en üst kademede taban alanına sığması.
- Tarayıcı testi mektubu geçer, eğitimde ekranın boş kaldığını, tarlanın ışıkla gösterildiğini, ilk ödülün kendiliğinden verildiğini ve kamyon adımını doğrular, sonra eğitimi atlar.
- Hız: tarayıcı testi Düşük kalitede ve `?renderScale=0.5` ile çalışır (yazılım GPU'sunda ~21 kare/sn; Orta kalitede tam çözünürlükte ~3). `E2E_QUALITY=medium` ve `E2E_SCALE=1` görüntü sonrası işlemeyi de dener. `tests/e2e-run.cjs` boş bir portta `vite preview` açar ve kapatır. `npm run test:quick` tempo botunu atlar.
- Araç yolları (`FleetView`) `CatmullRomCurve3.getPointAt` ile mesafeye göre örneklenir; `getPoint` kontrol noktası sırasına göre ilerlediği için uzun aralıklarda (köprü) araç hızlanıyordu.
