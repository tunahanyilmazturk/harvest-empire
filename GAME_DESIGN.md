# Oyun Tasarımı – Bereket Vadisi

## Vizyon
Bağımlılık yaratmak yerine uzun süre keyifle oynanabilen, her yatırımın **görünür ve hissedilir** olduğu bir çiftlik/işletme oyunu. Oyuncu manuel emekle başlar, otomasyonla büyür, doğru yatırım kararlarıyla (darboğazları çözerek) ilerler.

**Kimlik:** "Tohum paketi" estetiği – kalın mürekkep konturlu, damgalı başlıklı paneller; canlı, stilize low-poly 3D dünya. Ekranın büyük kısmı her zaman etkileşimli 3D çiftliktir. Dünya bir masa dioraması gibi görünür: yumuşak temas gölgeleri modelleri yere oturtur, çimenin dokusu ve renk çeşitliliği vardır, kenarlar hafifçe kararır. Gece sıcak pencere ve lamba ışıkları serin mavi tonla karşıtlık oluşturur.

## Temel döngü
Üret → Hasat et → İşle → Depola → Taşı → Sat → Kazan → Geliştir → Otomatikleştir → Genişlet

| Adım | Oyunda karşılığı |
| --- | --- |
| Üret | Üretim binaları döngü süresince çalışır (tarla, ahır, bahçe, değirmen...) |
| Hasat | Döngü bitince ürün binada bekler; işçi yoksa baloncuğa dokunarak toplanır |
| İşle | İşleme binaları depodaki girdiyi tüketir (2 buğday → 1 un) |
| Depola | Ambar (ham) ve Depo (işlenmiş) ortak kapasite; dolunca üretim durur |
| Taşı | Kamyon depodan pazara gider; kapasite ve sefer süresi geliştirilebilir |
| Sat | Pazar fiyat çarpanı uygular; en değerli ürünler önce yüklenir |
| Otomatikleştir | İşçi = otomatik toplama/sefer; Yönetici = hız/kapasite/fiyat bonusu |

## Üretim zincirleri (v0.2)
1. **Ekmek:** Buğday Tarlası → (buğday) → Değirmen → (un) → Fırın → (ekmek)
2. **Süt ve peynir (Aşama 2):** Buğday → İnek Ahırı → (süt) → Mandıra → (peynir)  — buğday iki zincir arasında paylaşılır, bilinçli bir karar noktası.
3. **Meyve (Aşama 3):** Elma Bahçesi → (elma) → Meyve Suyu Tesisi → (meyve suyu)
3b. **Yün ve tekstil (Aşama 3, v0.6):** Koyun Çiftliği → (yün) → İplik Fabrikası → (iplik) → Tekstil Atölyesi → (kazak). Aşama 3 yaklaşık 2 saat sürüyordu ve tek zinciri vardı; yün zinciri meyve suyundan sonra ikinci bir hedef verir. Koyunlar çayırda dolaşır, yünleri döngüyle kabarır ve toplamadan sonra kısalır; üretim ilerlemesi böylece doğrudan sürüde görülür. Zincir mandıranın güneyindedir.
3c. **Balık (Aşama 2, v0.13):** Balıkçı İskelesi → (balık) → Balık Tütsühanesi → (tütsülenmiş balık). Aşama 2'de tek zincir vardı ve nehir yalnızca bir dekordu; balık zinciri nehri oyunun içine alır ve süt zincirinden sonra ikinci bir hedef verir. Zincir buğday paylaşmaz, kendi başına çalışır. İskele nehrin doğu kıyısındadır (bina verisinde `waterside`: taban alanı nehre uzanabilir); tütsülenmiş balık balığın ≈ 5,4 katına satılır.
4. **Sebze ve konserve (Aşama 4):** Sera → (domates) → Konserve Fabrikası → (konserve). Önceden içerik eklemeyen Aşama 4'e yeni hedef ve gelir katmanı verir. Sera: cam evler, domates sıraları (döngüyle olgunlaşır), açılan çatı havalandırması, yağmur suyu tankı. Fabrika: tuğla bina, pişirme kazanları, kutu bandı, dolan paletler, forklift (kademe 2+).

5. **Şeker ve pasta (Aşama 4, v0.5):** Şeker Pancarı Tarlası → (pancar) → Şeker Fabrikası → (şeker) → Pastane ← (süt). Oyunun ilk iki girdili tarifi: Pastane 2 şeker + 4 süt ile 1 pasta yapar. Süt hem peynire hem pastaya gider, oyuncu ahırı büyütmek ya da mandırayı kısmak arasında seçim yapar. Zincir nehrin doğu yakasına, kasabanın yanına kurulur; Pastane kasabanın bir parçası olur. Aşama 4'ün son büyük yatırımıdır (5–40 Tn) ve ilk turun sonunu doldurur.
6. **İhracat (Aşama 4, v0.3):** Liman, zincir değil ikinci bir **satış kanalıdır**; aşağıya bakın.

Sonraki içerik (Aşama 5) ROADMAP'te.

## Liman ve ihracat (v0.3)
- **Neden:** Geç oyunda tek pazar olunca kararlar azalıyordu. İhracat, "hangi ürünü nerede satayım?" kararını geri getirir ve pazara alternatif bir gelir katmanı ekler.
- **Satış modu "İhraç":** Depo menüsünde (liman kurulunca görünür). Bu ürünleri kamyon taşımaz; limandaki gemi, işleyen binaların ihtiyacı kadar yedek bırakarak yükler.
- **Ülke talebi:** Her ürün 30 dakikada bir rastgele ama deterministik bir ülkeye ve talep çarpanına (×1,15–×2,1) geçer; geçiş pencerenin son %25'inde yumuşaktır. Hash tabanlı olduğu için çevrimdışı simülasyon ve testler aynı sonucu verir. Panodaki ▲/▼ 5 dk sonrasının eğilimini gösterir: oyuncu yükselen ürünü bekletip düşeni hemen yollayabilir.
- **Gemi:** Kamyon gibi çalışır (yükle → yola çık → sat → dön) ama daha büyük kapasite ve daha uzun sefer süresiyle. Değer yükleme anında **sabitlenir**, böylece yoldayken talep düşse bile oyuncu kaybetmez. Önce en yüksek ihracat fiyatlı ürünler yüklenir; geminin bayrağı en değerli yükün ülkesidir.
- **Liman seviyesi:** kapasite +60/sv, ihracat fiyatı +%1/sv; kilometre taşlarında hız ve kapasite artar ve görünüm değişir (döner vinç → portal vinç → ofis ve bayrak → deniz feneri).
- **Otomasyon:** Kaptan (işçi) gemi %60 dolunca ya da 8 sn bekleyince yola çıkar. İhracat Müdürü (yönetici) fiyatı ×1,25 artırır.
- **İhracat sözleşmeleri (v0.4):** Ülkeler süreli büyük teslimat teklif eder (ör. "Japonya, 30 dakikada 4.800 konserve"). Panoda en fazla 2 teklif olur; **aynı anda yalnızca biri** kabul edilebilir. Kabul edilen ürün otomatik "İhraç" moduna geçer ve gemi onu önce yükler. Tüm miktar süre bitmeden gemiye yüklenmelidir; son yük ülkeye varınca altın + elmas ödülü, normal satış gelirinin **üstüne** ödenir. Ardışık başarılar seri bonusu verir (+%10, en fazla ×1,5); süre dolması ya da vazgeçmek seriyi sıfırlar. Bu, ihracatı pasif bir kanaldan aktif bir planlama oyununa çevirir: hangi teklifi alacağını üretim hızına, gemi kapasitesine ve kalan süreye bakarak seçersin. Teklifler yalnızca başka binanın tüketmediği bitmiş ürünlerden gelir, böylece hiçbir zincir aç kalmaz.
- **Bayraklar:** Gerçek ülke bayrakları değil, üç şeritli soyut renk bantlarıdır (ülkeyi çağrıştırır, simge içermez).

## Aşama 5 · Kahvaltı Vadisi (v0.7)
Meyve bahçesinin kuzeyindeki vadi, Aşama 5'in içeriği. İmparatorluğun vitrini: Türk kahvaltısı dünyaya ihraç edilir.
- **Arılık → bal** ve **Zeytinlik → zeytin → Zeytinyağı Fabrikası → zeytinyağı** iki ham kol olarak çalışır.
- **Kahvaltı Konağı:** 2 bal + 1 zeytinyağı + 4 peynir + 6 ekmek → 1 Kahvaltı Sepeti. Oyundaki ilk dört girdili tarif. Oyuncunun ilk saatlerde kurduğu fırın ve mandıra son aşamada yeniden kritik olur; tarla ve ahır seviyeleri tekrar önem kazanır.
- Bir tüketici bina kurulduğunda "Sat" modundaki girdileri otomatik olarak "Fazlası"na geçer, kamyon yeni binayı aç bırakmaz.
- Hikâye vadiyi kurdurur, 250 sepet sattırır, konağı 50. seviyeye çıkarttırır, 10 sözleşme ve 3 miras daha ister. Oyun "bitmez"; döngü miras geliştirmeleriyle sürer.
- Görsel dil: kiremit çatılar, taş duvarlar, cumbalı konak, çınar gölgesi. Akdeniz/Ege tonu, vadinin geri kalanından ayrışır.

## Nehir (v0.13)
- **Su (v0.42):** sığdan derine renk geçişi suyun nerede başladığını uzaktan belli eder; nehir akar, göl durgundur, körfezde dalga kırılır.
- **Ağaçlar (v0.41):** her bölgenin kendi ağacı var ve uzaktan siluetinden tanınır: servi, salkım söğüt, şemsiye çamı, karlı çam, huş, zeytin.
- **Arazi (v0.40):** her bölge uzaktan zemininden tanınır: mermer, kar, kızıl toprak, kum, su basamakları. Bölge sınırları sis gibi değil, doğadaki gibi girintili biter.
- **Harita (v0.39):** büyümenin vitrini. Alınan her toprak buluttan çıkar ve üstünde kurduğun binalar görünür; satılık olanın bulutu aralanır, kilitli olan ne istediğini söyler.
- **Canlı binalar (v0.38):** çalışan bina uzaktan belli olur: çarklar döner, bantlar akar, baca tüter; iş durunca hepsi yavaşlayıp durur. Mal çıkarken kapı açılır. Silo ve deponun doluluğu duvarındaki çubuktan okunur.
- **Hareket (v0.37):** kimin ne yaptığı uzaktan hareketinden okunur: her işin kendi temposu ve aleti vardır. Hareketler sakin ve biraz abartılıdır; boş duran kimse donup kalmaz. Ayak yere basar, kaymaz.
- **İnsanlar ve araçlar (v0.36):** yuvarlak hatlı oyuncak figürler. Kim ne iş yapıyor kıyafetinden anlaşılır (tulum ve hasır şapka = tarla, yelek ve kasket = fabrika, önlük = mutfak). Yüzler güler yüzlüdür. Araçların yükü, sürücüsü ve geliştirmesi uzaktan okunur.
- **Yollar ve avlular (v0.35):** yol, vadinin gelişimini anlatır: toprak iz → taş döşeme → çizgili asfalt ve yaya geçitleri. Hiçbir zemin çimin üstünde kesilmiş kâğıt gibi durmaz; bordürle ya da düzensiz kenarla biter.
- **Görsel dil (v0.34):** elde boyanmış maket havası. Her yüzey neden yapıldığını belli eder (kiremit, tahta, taş, sıva, sac, cam), ama desen renkten baskın çıkmaz ve uzaktan kaybolur. Gölgeler renkli ve okunaklıdır, hiçbir yüz simsiyah kalmaz.
- **Görsel dil (v0.33):** boş alanlar bile "yaşıyor": çayırda ot ve çiçek öbekleri, satın alınmayı bekleyen arsalar ölçülüp kazıklanmış. Endüstriyel binalar gri kutu değil, köy kooperatifi havasında: krem duvar, tuğla kaide, renkli çatı ve resimli tabela.
- **Köylü istekleri (v0.32):** Ara sıra (1,5–3 dk) yürüyen köylülerden biri çiftliğin yaptığı bir üründen biraz ister: üreticinin 20–40 sn'lik üretimi (en az 3). Bahşiş satış fiyatının 3 katı (en az 40 altın), %25 ihtimalle 1–2 elmas. İstek 3 dk bekler. Siparişlerden küçük ama dünyada, bir yüze bağlı: oyuncuyu köylülere bakmaya ve stok tutmaya teşvik eder. Çevrimdışıyken gelmez; un görevinden sonra başlar.
- **Nehir sandığı:** Ara sıra (2,5–5 dk) nehirde bir sandık akar ve 60 sn içinde çiftliğin önünden geçer. Dokunan oyuncu ≈ 90 sn'lik gelir kadar altın, %20 ihtimalle 2–5 elmas alır. Aktif oyuncuyu ödüllendiren, idle dengesini bozmayan küçük bir "şans anı"dır: çevrimdışıyken gelmez, kaçırılırsa kaybolur. İlk 5 hikâye görevi bitince başlar, ilk üç sandıkta bildirim gösterilir.
- **Köprü** çiftliğin büyüdüğünü gösteren bir işarettir: ahşap (Aşama 1–2) → üç kemerli taş (Aşama 3) → fenerli, sancaklı büyük köprü (Aşama 4+).
- **Yaşam:** ördek ailesi, sıçrayan balıklar, kıyıda balıkçı; nilüfer, saz ve kamışlar. Nehir artık vadinin en canlı yeri.

## Nakliye (v0.14)
Lojistik artık tek bir kamyon değil, oyuncunun büyüttüğü bir şirket. Amaç: üretim büyüdükçe "satışı nasıl yaparım" sorusuna her aşamada yeni, anlamlı kararlar eklemek.
- **Filo:** 5 kamyona kadar (Nakliye seviye 1/10/25/50/100, fiyatlar 0 / 1,5B / 40B / 8Mn / 3Mr). Her kamyonun adı olan bir şoförü ve kendi seferi var; şoför (işçi) hepsini otomatik gönderir.
- **Sınıflar:** Pikap ×1 → Kamyonet ×1,6 yük ×1,1 hız (2,5B) → Tır ×2,5 yük ×1,2 hız (400B, Aşama 2) → Soğutmalı Tır (60Mn, Aşama 3): soğuk ürünleri (süt, peynir, balık, tütsülenmiş balık, pasta) ×1,3 fiyata satar. Yükseltme kamyon depodayken yapılır.
- **Rotalar:** Kasaba Pazarı (×1 süre, ×1 fiyat) ve Şehir Hali (Aşama 3, ×1,8 süre, ×1,35 fiyat). Üretim darboğazken şehir daha kârlı; kamyon kapasitesi darboğazken pazar. Karar kamyon başına.
- **Teslimat istekleri:** 6 kasaba esnafı, ürettiğin ürünlerden 1–3 dakikalık üretim kadar ister (en büyük kamyonun %50–90'ına sığacak kadar). Pazar fiyatının ×1,8–2,4'ü ve %30 ihtimalle 2–4 elmas. En fazla 2 istek, 8 dk geçerli, 1–2,5 dk arayla gelir, yalnızca oyun açıkken. Lojistik müdürü istekleri otomatik gönderir; bu, idle oyuncuya da sürekli küçük bir prim verir.
- **Tren İstasyonu (Aşama 3, 25Mn):** ayrı bir satış kanalı. "Tren" modundaki ürünleri yalnızca tren alır (yedek bırakarak), şehirde pazar ×1,4 (+%0,5/seviye) fiyata satar. Kapasite 400 + 120/sv, sefer 40 sn; kilometre taşları kapasite ve hız ekler. Makinist (40Mn) otomatik kaldırır, İstasyon Şefi (1,5Mr, sv 25) ×1,5 hız.
- **Tren yükleme turu (v0.27):** tren malı depodan doğrudan almaz. İstasyonun kamyonetleri (2; seviye 25'te 3, 50'de 4) Ambar'a ve Depo'ya gidip "Tren" ürünlerini (önce şehirde en pahalısı) yükler ve perona boşaltır. Her biri bir tren yükünün %35'ini taşır. Peron bir tren yükü alır. Tren kalkmadan 3–7 sn yüklenir (forkliftler, dolan vagonlar); bu sırada gelen mal da biner. Kamyonetler tren seferdeyken çalışmaya devam ettiği için tempo değişmez; amaç, satışın oyuncuya görünen fiziksel bir zincir olması. Elle "Kaldır" peron ne kadar doluysa o kadarını götürür; balon doluluğu yüzde olarak gösterir, Makinist %60 dolunca ya da 10 sn bekleyince kaldırır.
- **Gemi yükleme turu (v0.28):** liman da trenle aynı şekilde çalışır. Liman kamyonetleri "İhraç" mallarını rıhtıma taşır; aktif sözleşmenin ürünü her zaman önce gelir, böylece sözleşme kendiliğinden öncelik kazanır. Gemi kalkmadan önce vinçle 3–7 sn yüklenir; sözleşme malı gemiye binerken sayılır ve gemi sözleşme ülkesine gider. Amaç, ihracatın da oyuncuya görünen bir zincir olması: depodan rıhtıma, rıhtımdan gemiye.
- **Eğitim ilkesi (v0.31):** Bekir Amca oyuncunun gördüğü ekrana göre konuşur: dünyadayken ne yapılacağını, panel ya da pencere açıkken yalnızca sıradaki dokunuşu söyler; hiçbir zaman açık paneli ya da kapatma düğmesini örtmez. Bir bilgi ancak ilgili olay yaşandıktan sonra anlatılır (altın göstergesi ilk satıştan sonra). Yükleme ekranı bekleme anını çiftliğin havasına sokar ve oyuna dair ipuçları verir.
- **Arayüz ilkesi (v0.30):** pencere önce içeriği gösterir; kuralların uzun açıklaması isteyene "Nasıl çalışır?" ile açılır. Telefonda harita en çok alanı alır: bildirimler ve görev kartı kamera düğmelerini ve çiftliği kapatmaz.
- **Kamyonet geliştirmeleri (v0.29):** kamyonetler başta treni/gemiyi tek turda dolduramaz (2 kamyonet ≈ %64 tedarik). Oyuncu istasyon ve liman panelinden Motor (hız) ve Kasa (yük) alır; tedarik çubuğu farkı gösterir. Seviye ile gelen 3. ve 4. kamyonet de tedariki artırır. Amaç, bina arabalarındaki gibi, lojistiğin kendisinin de yatırım yapılan bir hat olması.
- **Dünya:** raylar vadinin batısından geçer; şehir yolu istasyonun önünden hemzemin geçitle rayları keser. Tren geçerken bariyerler iner, şehre giden kamyonlar bekler. Bu, sistemin oyuncuya "görünen" yüzü.

## Fiziksel nakliye ve depolar (v0.20)
Nakliye artık soyut bir sayaç değil, oyuncunun izleyebildiği bir iş: kamyon garajdan çıkar, Ambar'ın ya da Depo'nun rampasına yanaşır, yüklenir, pazara ya da şehre gidip satar ve döner. Böylece depolar da oyunun bir parçası olur; darboğaz yalnızca üretim ya da kamyon değil, rampa ve forklift de olabilir.
- **Tur:** garaj → rampa (sırada bekleme, geri yanaşma, yükleme) → (gerekirse ikinci depo) → pazar/şehir (boşaltma, ödeme) → garaj. Pazar seferi Ambar'dan, şehir seferi Depo'dan başlar. Mal yalnızca yükleme sırasında depodan çıkar, altın boşaltınca gelir; çevrimdışı simülasyon aynı turu işler.
- **Modüller:** Yükleme Rampası (aynı anda 1–3 kamyon), Forklift (yükleme hızı), Raf Sistemi (kapasite), Soğuk Oda / Kurutma Ünitesi (fiyat primi). Her biri bina seviyesine bağlı kademelerle açılır; böylece "bina geliştir" ile "modül al" arasında anlamlı bir seçim çıkar.
- **Rezerv:** her ürünün bir payını satışa kapatır; işleyen binaların girdisi kamyonlara gitmez.
- **Hissiyat:** sürüş fiziği (hızlanma, fren, viraj, gövde yatışı), rampada sıra, forkliftler, akan tahıl, kasada büyüyen yük. Oyuncu bir kamyonu gözle takip edip "neden geç kaldı" sorusunun cevabını görebilir.

## Bina arabaları ve yol ağı (v0.21)
Binalar birbirine gerçekten bağlı: her işleyen binanın bir arabası var. Araba girdiyi üreten binaya gider, yükler, geri getirir; bina yalnızca kapısındaki yığınla çalışır. Oyuncu bir binanın neden durduğunu yolda görebilir ("araba yolda", "stok yok"), haritanın düzeni de anlam kazanır: yakın binalar hızlı beslenir.
- **Kaynak:** girdiyi üreten en yakın bina (yol mesafesiyle); yoksa ürünün durduğu depo (ham ürün Ambar, işlenmiş ürün Depo). İşçili üretici bitmiş ürününü doğrudan verir.
- **Yük:** binanın 24 sn'lik tam tüketimi × römork çarpanı (en az iki çevrimlik girdi); kapıdaki yığın iki yük alır. Bina büyüdükçe yük de büyür.
- **Yollar:** iki yönlü; araçlar sağdan gider, aynı yönde mesafe bırakır.
- **Kavşakta yol verme (v0.23):** yan yoldan gelen araç ana yoldakine yol verir; kavşağın içinde başka yönden geçen varken herkes bekler; öncelik yoksa önce gelen geçer; en fazla 3,5 sn bekleme. Yan yollarda "Yol ver" levhası.
- **Trafik lambaları (v0.24):** Aşama 4 asfaltıyla gelir ve kasabanın büyüdüğünü gösterir. Lambalar trafiğe göre çalışır: kimse beklemiyorsa yeşil kalır, bekleyen olunca en az 4, en fazla 10 sn sonra sarıya ve kırmızıya döner. Böylece canlılık artar ama araçlar boşuna beklemez.
- **Yürüyen köylüler (v0.25):** kasabanın büyüdüğünü insanlarla gösterir. Köylüler binalar arasında kaldırımdan yürür, kapıda durur, yolu geçmeden araçları bekler; araçlar da yolu geçen köylü için durur. Kalabalık çiftlikle büyür, gece azalır, yağmurda şemsiye açılır. Yalnızca görüntü, ekonomiye etkisi yok.
- **Sohbet balonları (v0.26):** köylüler hem canlılık hem yardım sağlar. Dokunulan köylü oyuncunun o anki darboğazını söyler ve binayı gösterir (eğitimden sonra da süren, oyunun içinden gelen bir ipucu kanalı). Kendiliğinden konuşmalar yalnızca renk katar; seyrek ve kısa tutulur ki ekran kalabalıklaşmasın (en fazla iki balon). Amaç canlılık ve inandırıcılık: araçlar birbirinin içinden geçmez. Yol verme yalnızca görüntüdür, bekleyen araç turuna yetişir; ekonomi değişmez.
- **Araba geliştirmeleri (v0.22):** temel araba her yükte binanın 24 sn'lik tüketimini taşır; tur bundan uzunsa bina bekler. Motor (hız) turu kısaltır, Römork (yük) yükü büyütür. Panel "tedarik %" gösterir. Böylece haritanın düzeni bir karar olur: uzaktaki pastane ya da konak, motor ve römork yatırımı ister; yakın binalar istemez.

## Harita ve bölgeler (v0.15)
Dünya, Ana Vadi'nin çevresinde dört satın alınabilir bölgeye büyüdü. Amaç: "genişle" adımını görünür ve hissedilir kılmak, her aşamaya büyük bir altın harcama hedefi koymak ve gelecekteki zincirlere yer açmak.
- **Bölgeler:** Konya Ovası (güney), Küre Dağları (kuzey, rayların ötesi), Van Gölü (batı), Ayder Yaylası (doğu). Her biri bir aşamada açılır (2/3/4/5), altınla alınır ve kalıcı (tur boyu) kâr bonusu (+%5/8/10/12, çarpımsal) ile bir kerelik elmas (5/10/15/25) verir.
- **Kilitli görünüm:** sis perdesi (iki katmanlı bulut shader'ı ve bulut kümeleri), Ana Vadi sınırında flamalı ip çit ve vadiye bakan "SATILIK" tabelası. Kamera yalnızca sahip olunan bölgelerin üstünde gezer.
- **Satın alma anı:** perde tabeladan dışa doğru dağılır, kamera yeni araziye uçar, konfeti ve fanfar. Bu, oyunun en büyük "ödül" anlarından biri olacak şekilde tasarlandı.
- **Erişim:** dünyadaki tabelalar (ad + fiyat ya da "Aşama N") ve harita penceresi (kuşbakışı harita + bölge kartları). Alınabilir bölge varsa alt menüdeki Harita düğmesinde rozet.
- **Bu sürümde bölgeler manzaralıdır**, üretim binası yoktur. Yeni zincirler `BuildingDef.region` ile bir bölgeye bağlanacak ve bölge alınmadan kurulamayacak.
- **Prestij:** miras yatırımında bölgeler sıfırlanır; her turda yeniden alınması orta ve geç oyuna altın harcama hedefi ekler.

## Aşama 6 ve dış halka (v0.16)
Aşama 5'ten sonra oyunun bir hedefi kalmıyordu ve harita dört bölgede bitiyordu. Aşama 6 (Tarım Hanedanı, 1 kentilyon tur kazancı, kâr ×4) üçüncü tur ve sonrası için hedeftir. Haritayı sekiz bölge daha büyütür.
- **Köşeler** (iki iç bölgeye değer): Manisa Bağları (Ova + Göl), Nemrut Dağı (Ova + Yayla), Düden Şelalesi (Orman + Göl), Uludağ (Orman + Yayla).
- **Dış halka** (tek iç bölgenin ötesi): Bodrum (Ova), Edirne Çeltikleri (Göl), Afyon Ocakları (Orman), Pamukkale (Yayla).
- **Komşu kilidi:** bir bölge yalnızca bitişik olduğu gerekli bölgeler alınmışsa satın alınır. Harita içten dışa doğru açılır, sıra oyuncunun seçimidir. Sis perdesi gerekli komşuların sınırında durur; tabelada ve kartta eksik komşu yazar.
- **Fiyatlar** 60Kn'dan 80Sk'ya harita sırasıyla artar. Bonuslar +%6'dan +%25'e çıkar (on iki bölge birlikte ≈ ×4). Elmaslar 30–80.
- Her bölgenin kendine özgü bir manzarası ve hareketli bir öğesi var: bağ evi, sıcak hava balonları, şelale ve sis, zirve bayrağı ve dağ evi bacası, deniz feneri ve tekneler, akbalıkçıllar, mermer vinci, buharı tüten travertenler.
- Gökyüzünde Aşama 6'nın simgesi olarak şirketin zeplini dolaşır.

## Türkiye (v0.63)
Oyun Türkiye'yi temsil eder: her bölge gerçek bir yerdir ve ilk bakışta tanınan bir simgesi vardır.
- **Simge önce gelir:** her yer tek bir yapıyla ya da manzarayla tanınır (İstanbul'da köprü, Nemrut'ta taş başlar). Diğer ayrıntılar onu destekler, önünü kapatmaz.
- **İki harita:** 3D dünyada bölgeler yine 5×5'lik karededir, çünkü yollar ve kilitler ona göre kuruldu. Harita penceresi ise ülkenin kendisidir; her yer gerçek konumundadır. Batıda yerler sık olduğu için bazıları birkaç kilometre kaydırıldı.
- **Ülke renklenir:** alınmamış toprak harita kâğıdı rengindedir. İlerleme, haritanın renklenmesiyle görünür.
- **Kurgu ve gerçek:** Çınarkent ve Bereket Köyü kurgudur, İç Anadolu'dadır. Yapılar oyunun kendi sadeleştirilmiş yorumudur.
- Bölge kimlikleri (`isles`, `volcano`...) kayıtlar için değişmedi.

## Kasaba Pazarı (v0.61)
Pazar yalnızca bir çarpan değil, oyuncunun karar verdiği bir yerdir. Dört katmanı var:
- **Tezgâhlar:** her ürün altı tezgâhtan birine aittir. Oyuncu hangi zinciri büyütüyorsa o tezgâhı geliştirir; meydandaki görünüşü boş yer, masa, tezgâh ve kulübe diye ilerler.
- **Gözde ürünler:** kısa süreli fırsat. Yalnızca kurulu binaların ürünleri seçilir, sıradaki de görünür, böylece plan yapılabilir.
- **Pazar şenliği:** oyuncunun kendi seçtiği an. Depo doluyken başlatmak en kârlısıdır.
- **Kasa defteri:** bu kuşakta hangi ürünün ne kazandırdığını gösterir.
Bu bonuslar yalnızca kasaba rotasında geçer. Şehir rotası sabit ×1,35 öder ama uzundur; gelişmiş bir pazar şehri geçebilir. Miras yatırımıyla pazar sıfırdan kurulur.

## Uzak topraklar (v0.60)
Harita elmas biçiminde bitiyordu. 12 yeni toprak onu 5×5'lik bir kareye tamamlar; ana şehir tam ortadadır (v0.62), köy hemen yanındaki karededir.
- **Kilit:** Aşama 6 ve iki komşu toprak. Köşelere (İstanbul, Harran, Kaz Dağları, Karakaya Gözlemevi) en son ulaşılır.
- **Ayrıcalık:** kâr çarpanı tek başına toprakları birbirine benzetiyordu. Her uzak toprak şehir hizmetleriyle aynı türden bir yarar da verir; hangisinin önce alınacağı bir karardır.
- **Gez:** uzak hedef görülmeden istenmez. Oyuncu her toprağı baştan gezebilir; üretim durmaz, satın alma yine kilide bağlıdır.
- Bu topraklar şimdilik manzara ve ayrıcalıktır, üretim binaları yoktur.

## Bölge zincirleri (v0.17)
Bölgeler yalnızca kâr bonusu veriyordu, satın aldıktan sonra boş kalıyorlardı. Artık her bölgenin kendi üretimi var. Depo ortak olduğundan bölge binaları diğer zincirler gibi çalışır, yalnızca bölgede durur ve o bölgenin karakterini taşır.
- **İç halka, iki binalık zincirler:** Ova (Aşama 2) ayçiçeği → kavrulmuş çekirdek; Küre Dağları (3) kestane → kestane şekeri; Van Gölü (4) ördek yumurtası + vadinin unu → erişte; Yayla (5) çay yaprağı → çay. Her zincir kendi aşamasında açılan vadi zincirinin yanında ikinci bir yatırım seçeneği olur.
- **Dış halka, imza binaları (Aşama 6):** her bölgede tek, güçlü bir bina: Pekmezhane, Çömlek Atölyesi, Alabalık Çiftliği, Dondurmacı (süt + şeker ister), Tuzla, Pirinç Değirmeni, Mermer Atölyesi, Maden Suyu Tesisi. Hız ×1,5, yönetici 25. seviyede.
- Bina ancak bölgesi alınmışsa kurulabilir; alınmamış bölgede inşaat alanı da görünmez. Görevler her zinciri ve 1/4/8 imza binasını ister.

## Binalar
Her binanın verisi `src/data/buildings/` içindedir (zincir başına bir dosya): maliyet, büyüme oranı, tarif, döngü süresi, kilometre taşları, işçi/yönetici, 3D model anahtarı ve dünya konumu.

- **Seviye:** Üretimi doğrusal artırır (seviye × parti).
- **Kilometre taşları:** 10/25/50/100... seviyelerde hız ×2, üretim ×2 ve **yeni görünüm** (4 görsel kademe). Örn. tarla 2→4→6 parsel + sulama; değirmen ahşaptan taşa, sonra endüstriyele; ambara silolar eklenir; kamyon pikaptan tıra dönüşür.
- **İşçi:** Otomasyon. Üretim binasında ürünü otomatik toplar; nakliyede kamyonu otomatik gönderir.
- **Yönetici:** Belirli seviyeden sonra; hız ×1.5 / kapasite ×1.5 / fiyat ×1.25.

## Çiftlik aşamaları
Bu turda kazanılan toplam altına göre (bkz. ECONOMY.md):
1. Aile Çiftliği – başlangıç; tekerlek izli toprak yollar (kamyon ve traktör toz kaldırır)
2. Modern İşletme – ahır, mandıra; yollar parke taşına döner, yol kenarına sokak lambaları, çiçeklikler; çiftlik evi büyür
3. Üretim Tesisleri – meyve zinciri; elektrik direkleri; çiftlik evi mavi çatılı iki katlı olur
4. Endüstriyel Kompleks – sebze/konserve zinciri; rüzgâr türbinleri, güneş panelleri, asfalt yollar, cam ofis binası
5. Tarım İmparatorluğu – kuzeydeki Kahvaltı Vadisi açılır, Yayla satın alınabilir; harita kenarında dolaşan şirket renklerinde sıcak hava balonu, altın çatılı merkez

Her aşama kalıcı kâr çarpanı verir ve kutlama ekranı gösterir.

## İlerleme sistemleri
- **Görev sırası (v0.44):** bölüm içinde binalar maliyet sırasıyla istenir ve hiçbir görev girdisi olmayan bir binayı istemez (test bunu denetler).
- **Ana görevler (hikâye):** 91 sıralı görev, altı bölümde (v0.19). Her bölüm bir çiftlik aşamasına denk gelir ve aşama göreviyle biter; yeni bölüm Bekir Amca'nın anlattığı bir kartla açılır. Her görevde Bekir Amca'nın "neden" cümlesi ve bir "nasıl" ipucu var (v0.49). "Göster" kamerayı binaya götürür ve basılacak düğmeleri sırayla oklar (bkz. Eğitim ve yönlendirme).
- **Eğitim ve yönlendirme (v0.19, v0.49'da yenilendi):**
  - *Açılış (v0.62):* Çınarkent'te akşam → Şükrü Dede'nin mektubu → kamyonetle köye 19 saniyelik yolculuk → Bekir Amca. Yolculuk aynı zamanda haritayı öğretir: şehir nerede, köy nerede, aradaki yol hangisi. Mektuptan eğitim, yolda yolculuk atlanabilir; hareketi azalt ayarında yolculuk hiç oynamaz.
  - *Çiftliğin adı (v0.50):* oyuncu ilk ekranda çiftliğini sahiplenir. İsim zorunlu değildir (boş bırakılırsa plaka sonra sorar), her an değişir ve miras sonrasında da kalır.
  - *Adım adım eğitim:* ilk beş hikâye göreviyle örülü 9 adım: önce eller (hasat, gönder, geliştir, işe al, değirmen), sonra ekran (menü, harita, görev kartı). Ödülleri Bekir Amca verir. Ekran kararır, hedef spot ışığıyla açılır; oyuncu gerçekten yapar (kendi kendine ilerleyen bir slayt gösterisi değil). Atlanabilir, Ayarlar'dan yeniden başlatılır.
  - *Adım adım açılan ekran:* bir parça ancak tanıtılınca görünür; yeni gelen parça birkaç saniye parlar.
  - *Çıkmaz sokak yok:* altın yetmiyorsa ok basılamayan düğmeye değil, altını kazandıracak dokunuşa (hasat ya da kamyon) gider. Hiçbir hikâye görevi şans beklemez.
  - *Yönlendirme:* ilk hikâye görevlerinde hep açık, sonra "Göster" ile. Hedefi her karede yeniden çözer: bina dünyada mı, paneli açık mı, doğru pencere ve sekme mi? Böylece oyuncu yanlış yere dokunsa da ok bir sonraki doğru adımı gösterir.
  - *İlke:* oyuncuyu kilitlemeyiz. Karartma tıklamayı engellemez; oyuncu istediği an başka bir şey yapabilir.
- **Günlük görevler:** Her gün 3 görev, oyuncunun ekonomisine göre ölçeklenir.
- **Başarımlar:** Kademeli (örn. 1B/100B/10Mn altın), elmas ödüllü.
- **Siparişler:** 3 slot, süreli; pazar fiyatının 2,4 katı ödül, bazen elmas. *Hazırla (v0.51):* oyuncu bir siparişi seçer, o ürün önce siparişe ayrılır (satış ve binalar bekler). Seçim gerçek bir takas: hemen satmak mı, biraz bekleyip 2,4 katını almak mı?
- **Oyuncu seviyesi:** Satılan ürünlerden XP; seviye başına elmas.
- **Miras (prestij):** Bu turda ≥20Mr kazanınca açılır. Altın Başak = ⌊8·√(kazanç/1e12)⌋; her başak +%2 kalıcı kâr. 8 saatlik ilk tur ≈ 200 başak (≈ ×5) verir; ikinci tur ilkinin aşamalarını hızla geçer ve Aşama 5'e yaklaşık 3 saatte ulaşır (v0.7 dengesi).
- **Miras Mağazası (v0.2):** Başaklar kalıcı geliştirmelere de harcanır. Harcamak kâr bonusunu **düşürmez**: bonus kazanılmış tüm başaklardan hesaplanır, mağaza ayrı bir bütçeden (kazanılan − harcanan) çalışır. Böylece "harca mı, sakla mı" ikilemi yerine her yatırım net bir kazanç olur. Geliştirmeler: Usta Eller (+%10 üretim hızı/sv, v0.7), Dünya Markası (+%15 ihracat/sv, v0.7), Başlangıç Sermayesi (5 sv), Sadık Çalışanlar (inşa edilen binanın işçisi bedava), Geniş Ambarlar (+%50 kapasite/sv), Büyük Kasalar (+%50 kamyon/sv), Sadık Müşteriler (+%30 sipariş ödülü/sv), Gece Bekçisi (+2 sa çevrimdışı sınır/sv). Veriler `src/data/legacy.ts`.
- **Nazar Boncuğu ve hane rütbesi (v0.58):** Altın Başak gücü, Nazar Boncuğu görünümü satın alır. Boncuk iki yerden gelir: miras yatırımı ve her kuşakta sıfırlanan 14 kuşak hedefi (ödül kendiliğinden ödenir). Kazanılan toplam boncuk hane rütbesini belirler, harcamak rütbeyi düşürmez. Rütbe çarşının raflarını açar.
- **Ana şehir (v0.62):** oyuncunun geldiği, malını sattığı ve zenginleştikçe geri verdiği yer aynı şehirdir. Köyden ayrı durması iki yeri de güçlendirir: köy küçük ve sıcak kalır, şehir gerçekten büyük görünür. Her bölgeye yolla bağlı olması dünyayı tek parça yapar.
- **Şehir merkezi (v0.59):** ikinci oyun katmanı. Çiftlik para kazandırır, şehir o parayla büyür ve küçük katkılarla geri öder. Tek darboğaz vardır: konutlar büyüdükçe hizmetler de büyümelidir, yoksa mutluluk ve vergi düşer. Acil durumlar oyuncuya yapacak küçük bir iş verir; kaçırınca ceza yoktur. Yatırımdan sonra ilk iki seviye kalır, böylece şehir hiç boşalmaz.
- **Süs çarşısı (v0.58):** Süsler ve görünümler üretimi, fiyatı ya da hızı değiştirmez; oyuncu "güçlü olan" yerine beğendiğini seçer. Aynı yuvadaki ürünler (ör. meydanın ortası, kamyon boyası) sırayla kullanılır. Alınan her şey sonraki kuşaklara kalır. Resme dokunmak ürünü vadide 12 saniye denetir.

## Gün-gece ve hava durumu (v0.2)
- 10 dakikalık döngü: uzun gündüz, altın saat gün batımı, kısa ve okunaklı mavi gece, pembe şafak. Gece pencereler ve sokak lambaları yanar, yıldızlar çıkar, nehir kararır.
- **Yükleme ekranı (v0.48):** oyuncuyu kendi çiftliğine götürür: mevsimi, aşaması ve son ziyareti görünür. Beklemeyi uzatmaz; oyun hazır olunca hemen açılır.
- **Mevsimler (v0.47):** bir yıl 80 dakikalık oyun; yeni oyun ilkbaharda başlar. Mevsimler çiftliği taze tutar ama üretimi ve fiyatları etkilemez. Kışın da çatı renkleri, yollar ve tabelalar seçilir kalmalı.
- **Yağmur (v0.46):** kısa ve sevimli bir olay; gelişi zeminin koyulaşmasıyla, gidişi gökkuşağıyla anlatılır. Tabelalar ve binalar her zaman okunur kalır, üretimi etkilemez.
- **Gece ışığı (v0.43):** serin, soluk ay ışığı ile sıcak lamba ışığı karşıtlığı kurulur; göz önce ışıklı binalara ve farları yanan araçlara gider, yani çalışan yerler gece de okunur. Ateş böcekleri yalnızca açık havada çıkar.
- Ara sıra (4–8 dk'da bir, 50–90 sn) yağmur: gri bulutlar, eğik yağmur çizgileri, kısalan sis, kısılan güneş, hafif yağmur sesi.
- **Yalnızca görseldir**; simülasyona dokunmaz, böylece çevrimdışı hesap ve testler deterministik kalır. Ayarlar'dan kapatılabilir.

## Idle ve çevrimdışı
- Çevrimdışı kazanç gerçek geçen süreye göre (kayıttaki zaman damgası) **aynı simülasyonla** hesaplanır; darboğazlar ve depo dolması dahil. Varsayılan sınır 4 saat, mağazadan +2 saatlik artışlar.
- Sekme gizlenip geri gelince de aynı mekanizma çalışır.

## Premium para birimi (Elmas)
Yalnızca oynayarak kazanılır (görev, başarım, sipariş, seviye). Harcama: zaman atlaması (otomatik üretimin 1/8 saatlik kazancı, simülasyonla hesaplanır), 15 dk ×2 kâr, kalıcı çevrimdışı süre artışı, çevrimdışı kazancı ×2. **Gerçek para ve reklam yok**; altyapı `src/platform/Monetization.ts`.

## Arayüz
- Üst: seviye rozeti (XP halkası), altın + saniyelik gelir, elmas, ayarlar; aktif bonus göstergesi.
- Sol: görev kartı: bölüm, görev, ilerleme sayısı, ipucu (yönlendirme açıkken), Göster / Ödülü al.
- Alt: dock – Çiftlik, Görevler, Siparişler, Depo, Nakliye, Harita (rozetlerle, v0.44). Siparişler ekmek görevinde, Harita 2. aşamada eklenir; yeni oyuncu dört düğmeyle başlar. Mağaza elmas kutusundan, istatistikler Çiftlik penceresinden ya da seviye rozetinden açılır.
- **Çiftlik penceresi (v0.44):** sıradaki aşama ve açacakları, sonra binalar mahalle mahalle. Amaç "şimdi ne eksik?" sorusunu haritayı taramadan yanıtlamak.
- **Vadi düzeni (v0.44):** iki ana cadde, onları kesen düz sokaklar; her sokak tek bir üretim zinciri ve sokak başında adı yazar. Oyuncu bir zinciri tek bakışta hammaddeden ürüne izler.
- Bina paneli: telefonda alt sayfa, masaüstünde sağ kart. Durum, ilerleme, tarif, sonraki seviye önizlemesi, kilometre taşı çubuğu, ×1/×10/MAKS, personel.
- Dünyada: toplama baloncukları, inşaat tabelaları, uyarılar (depo dolu / girdi yok), kamyon yük etiketi, uçan "+N" yazıları.

## Hissiyat (juice)
- **Bina sesleri (v0.45):** çalışan bina duyulur, duran susar; oyuncu yaklaşınca hangi tesisin beklediğini kulağıyla da anlar. En fazla üç ses, müziğin altında kalacak düzeyde.
Toplama/satışta parçacıklar (tahıl, altın sikke), geliştirmede halka ve binanın esneme animasyonu, görsel kademe değişiminde toz bulutu + ışıltı, aşama atlamada konfeti; müziğin tonunda sentezlenmiş, ekrandaki konuma göre duyulan ses efektleri (art arda altın toplamada yükselen ton); çiftlik büyüdükçe katmanlanan, gündüz/gece/yağmura göre değişen müzik; kameranın baktığı yere göre rüzgâr, nehir, kuş, gece böceği ve hayvan sesleri; rüzgârda sallanan başak/ağaçlar, akan nehir, dönen değirmen, tüten baca, dolaşan işçiler ve inekler, hareket eden traktör ve kamyon, kuşlar ve bulutlar.
