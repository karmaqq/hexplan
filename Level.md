# PETEK: Oyun ve Seviye Belgesi

Tek tasarım belgesi. Kapı satırları `hex_core/data.blood` içindeki `DOORS_TABLE` ile aynı olmalıdır.

## Oyun
37 altıgen odalı tesis. Oyuncu tüpten düşer, tesisin söndüğünü görür. Üç çekirdeği (Su, Ses, Işık) 29'daki mekanizmaya takar, 34’teki terminali çalıştırır ve 0’daki platforma döner.

Bekçi, gözleri alınan eski ekip üyesidir. 7, 11, 15, 22 ve 33. odalardaki notlar isteğe bağlıdır.

## Temel kurallar
- Oyun yükleme bittiğinde kayıtlı veya varsayılan karakterle otomatik başlar. Karakter adı ve renkleri ESC menüsünden düzenlenir. İlk oyun girdisi fareyi kamera için yakalar ve merkez nişangâhını gösterir. Menü ve sandıkta sistem imleci serbest kalır. Masaüstü uygulaması imleci pencerenin merkezinden bırakır. ESC menüyü açar ve kapatır, sandık açıksa önce sandığı kapatır. Menü veya sandıktan oyuna dönünce, ESC bırakılınca ya da pencere odağı geri gelince fare tıklama gerekmeden yeniden kilitlenir; kilit isteği başarısız olursa arka planda yeniden denenir.
- Hareketli yeşil koniler alınabilir eşyaları, mavi koniler etkileşim noktalarını gösterir. Özel düzeneklerde renk ilgili ışığı veya şalteri izler.
- E etkileşim, G eşya atma, Q kulaklık, Shift koşu, C eğilme.
- Gürültü: 0 durma, 1 eğilme, 2 yürüme, 3 koşu, 4 darbe.
- 2 envanter yuvası ve 4 gözlü ortak sandık. Köprü sandığa girmez. UV fener, kulaklık ve bot yuva harcamaz.
- Ölümde 0'da doğulur; taşınan parçalar gezilmiş güvenli bir odaya düşer. Açılan kapılar kalıcıdır.
- Kapılar: açık; panel (E, kendiliğinden kapanır); lazer (1,2 sn yanar, 1,8 sn söner; yanmadan 0,4 sn önce titrer; yanarken eşikten geçen ölür, eğilmek ve zıplamak kurtarmaz); tek yön; kilit (bir kez açılınca kalıcı).
- Sapma tabelası gerçek numaranın bir sonrakini gösterebilir.
- Ritim: gergin odadan sonra sakin oda. Önce kilidi göster, sonra anahtarı.

## Eşyalar
| Eşya | Bulunduğu | Şart | Kullanıldığı | Kodda |
|---|---|---|---|---|
| UV fener | 0 | yok | 1, 27, 30, 33 | var |
| Kulaklık | 2 | ses parkuru | 5 | var |
| Odun, halat, çivi | 3/14/15/16, 18/19, ortak sandık | yok | 4 (köprü) | var |
| Köprü | 4 | 4 odun, 2 halat, 1 çivi | 13→29 | var |
| Sigorta | 5 | frekans düzeneği | 10 | var |
| Mühür | 22 | karantina | 3→11, 11→10, 11→12 | var |
| Dişli | 25 | 26’daki gölge parkuru | 29 | var |
| Bot (koşu x1,5) | 17 | 31’de zehre maruz kalındı | 31 | var |
| Vana kolu | 27 | UV | 23 | var |
| Su Çekirdeği | 13 | vana + köprü | 29 | var |
| Ses Çekirdeği | 24 | 25’teki pres şalteri | 29 | var |
| Işık Çekirdeği | 32 | 30 ve 33 aynaları | 29 | var |

UV varsayılanları 4,0 parlaklık, 4,5 m menzil ve 0,75 radyan açıdır. Hayalet modunda uzay tüm odaların dışında görünür. Oda sisi tavan yüksekliğinde biter.

## Döngü
| Perde | Hedef | Rota | Dünyadaki değişim | His |
|---|---|---|---|---|
| 1. Uyanış | Aletleri öğren | 0 → 1 → 2 → 3 | Kulaklık yeni ses katmanı açar | Merak |
| 2. Geçiş | Köprüyü kur | 3 ve 14 → 4 → 6, 16 ve 15 → 4 → 7, 20, 19, 36 ve 18 → ortak sandık → 4 → 13 → 29 | Tezgâh teslimatları saklar | Merak |
| 3. Güç | Tesisi uyandır | 5 → 10 → 9 → 23 → 22 | Q ile kulaklığı tak, sigortayı bul | Telaş |
| 4. Ses | Gölgeyle iş birliği yap | 21 → 8 → 11 → 26 → 25 → 24 → 25 → 29 | Dişli 30’u açar | Gerilim |
| 5. Su | Havuzu boşalt | 28 → 27 → 0 → 27 → 23 → 13 → 29 | Suyun altındaki hazine açığa çıkar | Şaşkınlık |
| 6. Sera | Zehri tanı | 30 → 31 → 17 → 31 | İlk temasta bot dolabı açılır | Keşif |
| 7. Işık | İki ışını birleştir | 31 → 32 → 33 → 32 → 29 | Son çekirdek mekanizmaya bağlanır | Hayranlık |
| Final | Kapsülü çağır | 29 → 30 → 31 → 32 → 33 → 34 → 35 → 0 | Terminalde iniş, merkezde kalkış | Büyük ölçek |

Tablo önerilen hedefleri gösterir. Aradaki bağlantı odaları oyuncunun bulunduğu yere ve açtığı kapılara bağlıdır. Önceden tamamlanan adımlar atlanır. Üç çekirdek ve çalışan terminal gerekir. Tüm odaları gezmek veya yarığı kullanmak gerekmez.

**Final:** 0’daki kapsül tavan açıklığından yükselir. Tesla hattı ve üç çekirdek robotların yörünge aynasını besler. Oda 32’nin ışını aynadan Dünya’ya döner ve Dünya parçalanır. Kapsül merkeze döner. Oyuncu tavan açıklığından iner, kapsülden çıkar ve kapsül yukarı çekilir. Yeni döngü karakter seçimi olmadan başlar.

Yol noktaları sıradaki kapıyı gösterir. Açık mavi öğrenmeyi, kahverengi köprüyü, sarı gücü, kırmızı mührü, mor sesi, mavi suyu, açık sarı ışığı ve beyaz terminal veya dönüş hedefini belirtir.

Masaüstünde hedefi ve sıradaki kapıyı `hex_core/route.blood` hesaplar. Rota girdileri değişince çekirdek çağrılır. Yön oklarının çizimi `Src/Core/Route.ts` içindedir.

## Rota kararları ve geri dönüşler

| Durum | Oyuncuya gösterilecek hedef |
|---|---|
| Ses parkuru bitti, kulaklık kaidede | 2’de kal. E ile alındığında sıradaki hedefe geç. |
| Köprü malzemesi elde | Boş yuva varsa eksik parçaları birlikte topla. Malzemelerle dolduğunda 4’e dön. Eşya sığmadığında okları izleyip en yakın ortak sandıkta yer aç. Bir yuva boşalınca oklar tekrar görev rotasını gösterir. Çivi de oradadır. |
| Köprü kuruldu, 29 henüz görülmedi | 13’ten karşıya geç. Sigorta zaten eldeyse 10’a git. |
| Karantina başladı | 12 saniye içinde 23’teki asit boşluğunu atla, şalteri indir ve 22’deki mühre koş. Gaz akışı mühür yuvaya değdiğinde kesilir. |
| Ses Çekirdeği elde | Boş yuva varsa 25’te dişliyi de al. İki yuva doluysa önce 29’a teslim et. |
| Oyuncu 31’e botsuz girdi | Hemen 17’deki botları göster. Botsuz 32’ye geçiş kapalıdır. |
| Vana başa düştü | 27’ye dön. Yerdeki kolu alıp 23’e götür. Tak ve ayrıca çevir. |
| Su çekildi | Doğrudan 13’teki hazineye git. Kazdıktan sonra çekirdeği 29’a taşı. |
| Eşya ölümde yere düştü | Kayıttaki güncel odayı kullan. Sandığa bırakılan eşya için erişilebilir ortak sandığı göster. |
| İkinci ışın 32’ye ulaştı | Üst mercekten göğe ışın çıkar ve altında çekirdek belirir. Çekirdeği 32’den alıp 29’a götür. |
| Üç çekirdek takıldı | 34’teki terminali kullanarak 0’a kapsül çağır. |
| Üç çekirdek takılıyken terminal 34’te çalıştı | 35’te yarığı aç ve içinden geç. Merkezde platformun ortasına yaklaş. |

### Rota denetimi

- Tek yönlü geçitleri ters yönde kullanma. Kör Bekçi odasını kestirme yapma. Botsuz seraya yalnızca sera hedeflendiğinde gir.
- Bir kapı kilitliyse açma yönünü kontrol et. Yol noktaları odalar arasındaki yönü gösterir. Oda içindeki işlemi nesne üzerindeki işaret anlatır.
- Kayıt yüklenirken eksik çiviyi boş sandık yuvasına geri koy. Sandık doluysa 10’daki yedek konumu kullan. Mevcut bir çiviyi çoğaltma.
- Masaüstü kaydının yüklenmesi ve v3/v4 dönüşümleri Blood çekirdeğinden geçer. `hexplan-save` anahtarı ve v5 JSON alan adları kullanılır.
- Ölüm, yarım görev ve erken teslim senaryolarında hem hedefi hem de ilk kapıyı denetle. Fiziksel geçişleri, süreyi ve görünürlüğü oyun içinde ayrıca doğrula.

## Zemin ve oda kimliği

2. odanın ses parkurunda hareketin kaynağı ve şiddeti dalgalarla görünür. Diğer odalarda desen, odada yapılacak işi veya çevrenin niteliğini anlatır. Kapı yönünü küçük hareketli rota noktaları gösterir.

| Odalar | Zemin dili ve oyunla ilişkisi |
|---|---|
| 0, 28, 29 | Merkezde altı yönü bağlayan ışık hatları, eşikte basınç plakasını çevreleyen halkalar, mekanizmada her çekirdek için ayrı bir hat. |
| 1, 5, 34 | UV altında belirginleşen devreler, kapağa merkezlenen frekans izleri ve terminal hazır olduğunda aydınlanan bağlantılar. |
| 3, 4, 13 | Toz tabakası, tezgâh çevresinde aşınmış sıcak ahşap ve metal bağlantılı iskele tahtaları. |
| 6, 35, 36 | Sapmış dilimler, yarığın çevresinde spiral ve son boşlukta geniş aralıklı koyu petekler. |
| 7, 20, 21 | Tırnak izleri, yuvanın çevresinde koyu kızıl çizikler ve çetele izleri. |
| 8, 12, 14, 18, 17 | Depolarda sandığa göre hizalanan taşıma şeritleri. Dolapta güç gelince aydınlanan sarı servis alanı. |
| 9, 10, 23, 25 | Karantina uyarısı, basınçla içeri ilerleyen sıcak renkler, asit üstünde ızgaralı geçit ve preslerin gerçek ezme sınırını gösteren halkalar. |
| 11, 26, 27 | Gölge odalarında ikili hatlar. Ters düzende UV ile belirginleşen çapraz izler. |
| 15, 31 | Aynı yaprak damarı deseni. Sığınakta su yeşili, zehirli serada sarı yeşil. |
| 16, 24 | Yankıda hareketten yayılan sönümlü dalgalar, 24’te 2 ile aynı zeminde bas hoparlörlerinden çıkan dalgalar. |
| 19, 22, 32 | Gökyüzü gözlem çizgileri, mühür çevresinde altıgen işlemeler ve kubbenin altında ışınlarla aydınlanan yörüngeler. |
| 30, 33 | Ayna düzeneğini çevreleyen üçgen kesimler. Birinci hatta camgöbeği, ikinci hatta kehribar. |

## Duvar ve tavan tasarımları

| Oda | İç yüzler ve tavan | Görevle bağlantı |
|---|---|---|
| 0 | Radyal taşıyıcılar, kapsül açıklığının çevresinde iki çember | Üç çekirdek birleşince merkez aydınlanır. |
| 1, 5, 34 | Okuyucu çizgileri, frekans kanalları ve terminal rafları | 5’te kesik halkalar, 34’te çapraz devre hatları kullanılır. |
| 2, 16, 24 | Ses çubukları, yankı halkaları ve kalın akustik kanatlar | 2 ve 16’da ses şiddeti vurguları değiştirir. 24’te mevcut ses göstergeleri açık kalır. |
| 3, 4 | Eğik toz katmanları ve ahşap atölye makasları | Atölye tavanı teslim edilen malzemelerle kademeli aydınlanır. |
| 6, 35, 36 | Kaymış altıgenler, dönerek açılan halka dizisi ve ince eş merkezli hatlar | Sapmanın farklı evreleri görünür. |
| 7, 20, 21 | 7’de paralel kirişler ve sabit lamba, 20’de yuvaya kıvrılan kaburgalar, 21’de hücre hizasında taş kemerler | 7 ve 21’de ışık şiddeti sabittir. |
| 8, 12, 14, 18 | Sandık kasnağı gibi çapraz kuşaklar ve ambar kirişleri | A, B, C, D sırasıyla bir, iki, üç ve dört şeritle işaretlenir. |
| 9, 10, 25 | Tahliye panjurları, basınç halkası ve ağır pres traversleri | Karantina süresi ve güç bağlantısı mimari vurgulara yansır. |
| 11, 26 | Tonoz çizgileri ve ikiye ayrılan asimetrik paneller | Öğretici gölge duvarı ve gerçek çift plaka alanı ayrı kalır. |
| 13, 23 | Su kotu işaretleri, iskele bağlantıları ve asit hattının boruları | Su tahliye edilince havuzun serin rengi kehribara döner. |
| 15, 31 | Aynı sera kemerleri ve yaprak biçimli tavan kafesi | Sığınak ve zehirli sera renkleri farklıdır. |
| 17, 19 | Dolap ızgaraları ve açık teras korkulukları | Dolap enerjiye tepki verir. Terasta yıldızlar ve asılı ampuller görünür. |
| 22, 29 | Arşivde mühür işlemeleri, mekanizmada üç renkli dağıtım kolları | Her çekirdek kendi hattını yakar. |
| 27, 28 | Ters asılı parçalar ve basamaklı eşik çerçeveleri | Ortadaki ip ve vana düzeneğinin çevresi açık kalır. |
| 30, 32, 33 | Zıt yönlü prizma kirişleri, kubbe çevresinde dış çember | Aynalar kilitlendikçe iki hat ve kubbe ayrı ayrı aydınlanır. |

## Ritim
Her tehlikeli odadan sonra bir sandık odası, 3, 15, 19 veya 21 gibi sakin bir alan bulunur. Önce kilit gösterilir, sonra anahtar.

## Odalar
Durum: **Kurulu** = oda modülü var. **Boş** = yalnız kapılar ve varsa yer eşyası; kural hedeftir. Kurulu odalardaki yeni ayrıntılar da henüz hedeftir.

### 0. Çekirdek (Kurulu)
- **Kapılar:** 1 (açık), 2 (açık), 3 (açık), 4 (açık), 5 (açık), 6 (sapma)
- **Kural:** Güvenli merkez, doğuş ve final. Üç çekirdeği 29’a takıp 34’teki terminali etkinleştirdikten sonra merkez platformuna dönünce kapsül diğer peteklerin üzerinde yükselir.
- **Kazanım:** UV feneri
- **His:** Merak, sonra dönüş

### 1. UV Kaydı (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 6 (açık), 7 (açık), 8 (panel), 18 (açık)
- **Kural:** UV ile panoda dört haneli kod belirir.
- **Kazanım:** 5 için kod
- **His:** İlk keşif

### 2. Dinleyen Duvar (Kurulu)
- **Kapılar:** 0 (açık), 1 (açık), 3 (açık), 8 (panel), 10 (lazer)
- **Kural:** Gürültü düzeylerini sırayla uygula. Hata parkuru sıfırlar. Bariyeri geçip merdivenden platforma tırman. Zemine sert iniş yapınca parkur kapanır. Kulaklığı kaideden al.
- **Kazanım:** Kulaklık
- **His:** Dikkat

### 3. Toz Arşivi (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 4 (açık), 10 (açık), 11 (kilit: Mühür), 12 (açık)
- **Kural:** Kıpırdamazsan toz çöker, 11'e giden mühür izi görünür.
- **Kazanım:** İpucu
- **His:** Nefes, erken merak

### 4. Atölye (Kurulu)
- **Kapılar:** 0 (açık), 3 (açık), 5 (açık), 13 (açık), 14 (açık)
- **Kural:** Tezgâha 4 odun, 2 halat ve 1 çivi koy. Malzemeler tek tek teslim edilebilir.
- **Kazanım:** Köprü
- **His:** Hazırlık

### 5. Kör Frekans (Kurulu)
- **Kapılar:** 0 (açık), 4 (açık), 6 (açık), 14 (panel), 15 (açık), 16 (açık)
- **Kural:** Kulaklıkla şalter, vana ve şifre panelini istenen sırayla bul ve çöz; panel 1’deki kodu ister. Oda 29’a ilk geçişten sonra dönünce kulaklık öğreticisi gösterilir. Ses, hedefe yaklaştıkça hızlanır. Hedefin yakınında 1,2 saniye kalınca görünür. Her çözüm ayrı kaydedilir ve üçü bitince sigorta kapağında görev simgesi belirir. Zeminin ortasındaki Tesla bobinine dokunmak elektrik çarpmasına yol açar. Kapağı açıp sigortayı alınca bobin söner.
- **Kazanım:** Sigorta
- **His:** İlk gerçek sınav

### 6. Sapma Halkası (Kurulu)
- **Kapılar:** 0 (sapma), 1 (açık), 5 (açık), 16 (açık), 17 (sapma / ekip dolabı parmaklığı), 18 (açık)
- **Kural:** Anomali alanında yere paralel süzül. Üç kaideyle sapmış tabelaları düzelt. Her kaide alanı daraltır, sonuncusu süzülmeyi bitirir. Kaideleri çözmek isteğe bağlıdır.
- **Kazanım:** Sapma kuralı
- **His:** Şüphe

### 7. Tırmalama Boşluğu (Kurulu)
- **Kapılar:** 1 (açık), 18 (lazer), 19 (kilit: 19 tarafından), 20 (tek yön çıkış)
- **Kural:** 20’den aralıklı metal yırtılma sesi gelir. Bekçinin notu (1. parça) burada; okunursa 19'un gökyüzünde petek deseni belirginleşir.
- **Kazanım:** Uyarı, hikâye
- **His:** Tekinsizlik

### 8. Sandık Odası (Kurulu)
- **Kapılar:** 1 (panel), 2 (panel), 21 (kilit: 21 kolu)
- **Kural:** Ortak sandık. 21 kolu ile kestirme açılır.
- **Kazanım:** Depo
- **His:** Sığınak

### 9. Karantina (Kurulu)
- **Kapılar:** 10 (kilit: Güç (10 tarafından, sigorta)), 22 (kilit: Karantina (9/23, güç gerekir)), 23 (açık)
- **Kural:** Tüpleri cam kılıflar çevreler. Güç verildikten sonra düğme 9, 23 ve 22’nin ortak zehirli gaz hattını 12 saniyeliğine geri sayıma alır. Şalter arşive geçişi açar. Mühür zamanında basılmazsa bu odalara gaz salınır. Durmak sayacı hızlandırmaz.
- **Süre hesabı** Yaklaşık 62,7 m koşu, 1,4 sn şalter, 0,94 sn mühür ve yaklaşık 0,45 sn hızlanma payı. Botsuz koşu 7,7 m/sn ile 10,9 sn, yürüyüş 4,4 m/sn ile 17 sn sürer. Bunlar rota tahminidir.
- **Kazanım:** Kasa kapıları
- **His:** Telaş

### 10. Basınç Panosu (Kurulu)
- **Kapılar:** 2 (lazer), 3 (açık), 9 (kilit: Güç (10 tarafından, sigorta)), 11 (kilit: Mühür)
- **Kural:** Güç kapalıyken iki saniye kesintisiz durmak öldürür. Hareket sayacı sıfırlar. Sigorta ve şalterin zorunlu animasyonlarında sayaç durur.
- **Kazanım:** Güç
- **His:** Baskı, sonra güç dalgası

### 11. Mühür Eşiği (Kurulu)
- **Kapılar:** 3 (kilit: Mühür), 10 (kilit: Mühür), 12 (kilit: Mühür), 26 (açık)
- **Kural:** Üç kapı birer yük tüketir. Son yükte mühür kaybolur. Merkezdeki kitap gölge, üç çekirdek ve tutulma hakkında ipuçları verir.
- **Kazanım:** Kestirme, ders
- **His:** Ürperti

### 12. Sandık Odası (Kurulu)
- **Kapılar:** 3 (açık), 11 (kilit: Mühür), 27 (demir parmaklık, 27 tarafından açılır)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 13. Balıklı Havuz (Kurulu)
- **Kapılar:** 4 (açık), 14 (açık), 29 (kilit: Köprü (13 tarafından))
- **Kural:** İskelede 29'a giden boşluğu köprüyle kapat. Sabit engelin altından iki yönde eğilerek geç. 23’te vana çevrilince kum açığa çıkar. İskele altındaki direklerin arasından geçip hazinenin önünde kaz ve Su Çekirdeği’ni al.
- **Kazanım:** Su Çekirdeği
- **His:** Korku, sonra zafer

### 14. Sandık Odası (Kurulu)
- **Kapılar:** 4 (açık), 5 (panel), 13 (açık)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 15. Sığınak Sera (Kurulu)
- **Kapılar:** 5 (açık), 16 (açık)
- **Kural:** Bitkilerin yerleşimi 31 ile aynıdır. Ahşap bank ve bekçinin ikinci notu burada bulunur.
- **Kazanım:** Hikâye
- **His:** Huzur

### 16. Yankı Odası (Kurulu)
- **Kapılar:** 5 (açık), 6 (açık), 15 (açık)
- **Kural:** Oyun efektleri 0,36 sn arayla sönerek yankılanır. Ölüm yok; 26'nın habercisi.
- **Kazanım:** Odun
- **His:** Oyunbaz tedirginlik

### 17. Ekip Dolabı (Kurulu)
- **Kapılar:** 6 (sapma / ekip dolabı parmaklığı), 18 (31’de zehre ilk temasla), 35 (31’de zehre ilk temasla)
- **Kural:** Botlar camın arkasında, askı boştur. Asma kilit açılınca yere düşer, hafifçe sekip dolabın önünde kalır. 31’de zehre ilk temasta dolap ve 17’nin üç girişi (6, 18, 35) açılır; öncesinde odaya girilemez. Botları önden al. Sapma etkinken 6’daki çıkış rastgele bir odaya götürür. Botlar zehirli seradaki güvenli süreyi uzatır.
- **Kazanım:** Bot
- **His:** Özlem, sonra ödül

### 18. Sandık Odası (Kurulu)
- **Kapılar:** 1 (açık), 6 (açık), 7 (lazer), 17 (31’de zehre ilk temasla), 35 (açık), 36 (panel)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 19. Açık Tavan (Kurulu)
- **Kapılar:** 7 (kilit: 19 tarafından), 20 (yalnız geliş), 36 (açık)
- **Kural:** Manzara, teleskop, dinlenme. Her çekirdekten sonra gökyüzünde bir iz daha yanar.
- **Kazanım:** Halat
- **His:** Ferahlık

### 20. Kör Bekçi (Kurulu)
- **Kapılar:** 7 (yalnız geliş), 19 (tek yön çıkış). 19 kapısı içeriden E ile açılır.
- **Kural:** Düz geçitteki gevşek ızgaralar ses çıkarır. Amber zemin ışıkları siperlerin önünden dolaşan sessiz yolu gösterir. Eğilerek ilerle veya siperlerin arasından bir taş fırlat. Taş isteğe bağlıdır ve üç taş yığınından yeniden alınabilir.
- **Karşılaşma:** Bekçi sesi duyunca nefesini keser ve dinler. Sıçramadan önce yönünü belirler. Sıçrayış sırasında rota değişmez ve siperler geçişini keser. Iskaladığında toparlanırken kaçış için zaman kalır. 19 kapısının alçak servis eşiğine geldiğinde oyuncu güvendedir.
- **Kazanım:** Hikâye
- **His:** Dehşet, sonra acıma

### 21. Terkedilmiş Hücre (Kurulu)
- **Kapılar:** 8 (kilit: 21 kolu), 22 (açık)
- **Kural:** 22’den girip merkezden geçen dar koridoru izle. Paslı parmaklıkların ardında iskeletler, kaseler ve çeteleler bulunur. Sakin ezgiye yalnız meşaleye yaklaşınca hafif bir çıtırtı eşlik eder. Not yoktur. Kapalı metal kapı yalnız 21’den açılır.
- **Kazanım:** Kestirme
- **His:** Yalnızlık

### 22. Mühür Arşivi (Kurulu)
- **Kapılar:** 9 (kilit: Karantina (9/23, güç gerekir)), 21 (açık), 23 (kilit: Karantina (9/23, güç gerekir))
- **Kural:** Mühre yaklaşınca karakter sıçrar, mührü yakalar ve yere inerken yuvaya bastırır. Kalan süre 2,6 saniye ekranda kalır. Mühür bir eşya yuvasına girer. Çanta doluysa kaidenin yerinde kalır. G ile bırakılır, E ile alınır ve ortak sandıkta saklanabilir. Üç çekirdek resimle anlatılır. Bekçinin üçüncü notu ayrı bir kürsüde okunur.
- **Kazanım:** Mühür, hedef
- **His:** Aydınlanma

### 23. Vana Köprüsü (Kurulu)
- **Kapılar:** 9 (açık), 22 (kilit: Karantina (9/23, güç gerekir))
- **Kural:** Şalter önündeki boşluğu atla. Şalter inince dönüş köprüsü yükselir ve 22 açılır. Sonradan vana kolunu takıp vanayı çevirerek 13’ü boşalt.
- **Kazanım:** 13'ün 2. evresi
- **His:** Dönüş, ustalık

### 24. Gürültü Odası (Kurulu)
- **Kapılar:** 25 (kilit: 25 pres şalteri)
- **Kural:** Koşu anında, kesintisiz yürüyüş 1,5 saniye sonra ölüm tetikler. Eğilerek merkezdeki çekirdeği al ve 25’e geri dön.
- **Kazanım:** Ses Çekirdeği
- **His:** Nefes tutma

### 25. Pres Hattı (Kurulu)
- **Kapılar:** 24 (kilit: 25 pres şalteri), 26 (kilit: 26 tarafından)
- **Kural:** 26 tarafından girilir. Her dünyada şalter, dişli ve geçişler boş bırakılarak presler dağıtılır. 43 pres en geniş boşluklara yerleşir. Zemindeki yarı saydam altıgenler preslerle birlikte yeşil, sarı ve kırmızı yanar. Presler hızla iner, altında kalan ölür. Şalter hareketi tamamlanınca kamera 24 kapısındaki parmaklığın yükselişini gösterir.
- **Kazanım:** Dişli
- **His:** Aksiyon

### 26. Gölge Odası (Kurulu)
- **Kapılar:** 11 (açık), 25 (kilit: 26 gölge plakaları)
- **Kural:** Gölge hareketleri 4 sn gecikmeyle tekrarlar. İki mor plakayı eşleştir. Engeli aş, alçak kirişin altına eğil ve son halkada zıpla. Parkurun yönü kurulumda değişebilir. Gölge önceki hedefteyken sonraki hareketi tamamla.
- **Kazanım:** 25’e geçiş
- **His:** Kendi geçmişinden kaçma

### 27. Ters Yüz Boşluk (Kurulu)
- **Kapılar:** 12 (demir parmaklık, ilk kez 27 tarafından açılır, sonra iki yönlü), 28 (kilit: 28 kolu)
- **Kural:** UV ile zemindeki üç izi ara. İpe asılınca üçüncü sert çekiş kapağı açar ve tavandaki kutudan düşen vana ilk seferde oyuncuyu öldürür. Yeniden doğunca 29 ve 28 üzerinden 27’ye dönerek vanayı al.
- **Kazanım:** Vana kolu
- **His:** Yabancılık

### 28. Eşik Kolu (Kurulu)
- **Kapılar:** 27 (kilit: 28 kolu), 29 (açık)
- **Kural:** 29 tarafından girilir. Ortadaki basınç plakası 27’ye kestirmeyi açar.
- **Kazanım:** Kestirme
- **His:** Kısa soluk

### 29. Ana Mekanizma (Kurulu)
- **Kapılar:** 13 (kilit: Köprü (13 tarafından)), 28 (açık), 30 (kilit: Dişli (29 tarafından))
- **Kural:** İlk gelişte üç boş kaide ve eksik dişli görülür. Dişli çantadaysa oklar önce 30 kapısını gösterir. Dişli yuvaya konur, hidrolikle içeri oturur. Çarklar ve iki yüzlü döner mekanizma çalışırken kapı yana kayar. Ortadaki kaide Işık Çekirdeğini alır. Su ve Ses çekirdekleri iki yanda yer alır. Dolu kaidede yalnızca çekirdeğin adı görünür. Boş kaidede durum ve E tuşu gösterilir. Çantadaki her çekirdeğin boş kaidesi yanıp söner. Su kanalı doldurur, Ses Çekirdeğinin mor hattı sabit kalır, Işık Çekirdeği kaidenin çevresini gökkuşağı renkleriyle aydınlatır.
- **Kazanım:** Final
- **His:** Hedef, büyüme

### 30. Gizli Katman (Kurulu)
- **Kapılar:** 29 (kilit: Dişli (29 tarafından)), 31 (açık)
- **Kural:** İki aynayı E ile 15° adımlarla çevirip ışını sera kapısından geçir. Işının içindeki parlak akış ilerleme yönünü gösterir. Işık ulaşan aynanın merkezinde parlar.
- **Kazanım:** 1. ışın
- **His:** Ustalık

### 31. Zehirli Sera (Kurulu)
- **Kapılar:** 30 (açık), 32 (açık; botsuz zehirden geçilemez)
- **Kural:** 15 ile ortak cam bölmenin ardındaki iskeletler düşüşte görünür. Zehir süresi, tam oda genişliğini koşma süresine 0,95 sn eklenerek hesaplanır. Ortadaki aynayı çevirip 32’ye koş.
- **Kazanım:** 32'ye geçiş
- **His:** Tanıdık yerin bozulması

### 32. Seyir Cebi (Kurulu)
- **Kapılar:** 31 (açık), 33 (açık)
- **Kural:** 31 ve 33’ten gelen ışınlar tabanı yatay altın üçgenin iki kenarına vurur. Mercek kendiliğinden parlamaz. İki ışın da gelince tepeden çıkan ışın kubbenin çemberle çevrili açıklığından geçer. Altında beyaz merkezli, ters üçgen Işık Çekirdeği belirir ve alınabilir. Renkli ışığın menzili elde ve yerde 4,8 m, orta kaidede 7,2 m’dir. Elde ve yerde renkler çevredeki yüzeylere yayılır, uzaklaştıkça solar. Eşya seçimi kaldırılınca eldeki ışık söner.
- **Kazanım:** Işık Çekirdeği
- **His:** Hayranlık, kalma isteği

### 33. Dış Hücre (Kurulu)
- **Kapılar:** 32 (açık), 34 (lazer)
- **Kural:** E ile beş kaide aynasını altı konum arasında döndür. Yüksekteki üç sabit ayna ışını otomatik yansıtır. Işın sekiz aynadan yansıyarak 32’deki merceğe ulaşır. 30–33 arasındaki etkin ışınlara temas eden karakter anında küle dönüşür.
- **Kazanım:** 2. ışın
- **His:** Uzaklık

### 34. Yedek Terminal (Kurulu)
- **Kapılar:** 33 (lazer), 35 (kilit: 34 terminali)
- **Kural:** Üç çekirdek 29’da takılınca görev oku terminale yönelir. Hazır bilgisi yalnız terminalin kendi ekranında görünür. Terminali kullanınca kapsül merkeze iner ve 35’e geçiş açılır.
- **Kazanım:** 35 kestirmesi
- **His:** Zekâ ödülü

### 35. Geri Çağırma (Kurulu)
- **Kapılar:** 17 (31’de zehre ilk temasla), 18 (açık), 34 (kilit: 34 terminali), 36 (açık)
- **Kural:** İki ışın 32’ye ulaştığında kaide yükselir. Terminal etkinleşince E ile mor yarık açılır. İçinden geçen oyuncu Oda 0’da kapsülün dışında belirir. İsteğe bağlı.
- **Kazanım:** Hızlı ulaşım
- **His:** Rahatlama

### 36. Son Boşluk (Kurulu)
- **Kapılar:** 18 (panel), 19 (açık), 35 (açık)
- **Kural:** Takılan her çekirdek için duvarda bir çizgi yanar. Merkezde unutma dileğini içeren bir not vardır.
- **Kazanım:** İlerleme hissi
- **His:** Sessiz sayım

## Değişiklik denetimi
1. Her kapı iki komşu oda arasındadır ve 37 oda ulaşılabilirdir.
2. İsteğe bağlı odalar yapılmadan oyun bitirilebilir.
3. Bir eşya, kendi açtığı kapının ya da geçtiği tehlikenin arkasında olamaz (bot dolabı 31’e ilk temasta açılır ve 32’ye geçmeden önce erişilebilir).
4. Dönüşsüz odanın (20) içeriden çıkışı vardır.
5. Hiçbir eylem oyunu bitirilemez yapmaz.
6. Sesle çözülen bulmacanın görsel, renkli ipucunun şekil karşılığı vardır.

## Açık işler
Henüz uygulanmamış tasarım ayrıntıları ve oyuncu doğrulamaları [plan.md](plan.md) dosyasında izlenir.
