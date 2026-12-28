# Hexplan oynanış düzeltmeleri

## Açılış, iniş ve ortak gökyüzü

- Karakter seçimi önizlemesinde karakterin **ekranda kapladığı alanı**, aynı pencere boyutunda karakter özelleştirme ekranına yaklaştır. Baş ve ayaklar kadrajda kalsın.
- Oyuncu **Oyuna Başla** dediğinde seçim ekranındaki karakterin çevresinde tüp kapansın. Kapanır kapanmaz karakter ve tüp birlikte aşağı insin. Kamera inişi kesmeden takip etsin ve oyun dünyası düşüş sırasında görünmeye başlasın. Tüp Oda 0’ın merkezinde zemine kadar gelsin. Karakter yere bastıktan sonra tüp tek başına yukarı çıksın ve kontrol oyuncuya geçsin.
- Karakter seçimi, giriş introsu, balkon görünümleri (özellikle Oda 19’un terası) ve final aynı dış dünyanın gökyüzünü kullansın. Ufuk, gök cisimleri ve genel görünüm sahneler arasında tutarlı olsun. Dış evreni gökyüzü olarak göster.

**Kabul ölçütü:** Başlat düğmesine basıştan yere inişe kadar tüp ve karakter kesintisiz izlenebiliyor. Araya harita görüntüsü, bekleme veya havada kaybolan tüp girmiyor.

## Öğretici, hareket ve eşya kullanımı

| Konu | Değişiklik |
| --- | --- |
| İlk adımlar | WASD tuşlarını klavye dizilimindeki gibi W üstte, A S D altta göster. Tamamlanmayı yön tuşlarının listesine bağlama. Biraz gerçek hareket yeterli olsun. Oyuncu S’ye basmadan da öğreticiyi geçebilsin. |
| Eşya alma | Fener için ayrı görev yerine ortak **Eşyaları E ile al** öğreticisini kullan. İlk fener alınca tamamla. Diğer eşyalar için öğreticiyi tekrar açma. |
| Yürüme | **Sakin adımlarla ilerle**. |
| Koşma | **Koşarak halkaya ilerle**. |
| Eğilme | **Eğilerek halkaya ilerle**. C tuşu kendi tuş göstergesinde kalsın. |
| Zıplama | Öğreticideki turuncu hex işaretini kaldır. |
| Tırmanma | **Merdivene tırman**. |
| Kulaklık | **Kulaklığı al** görevini ve buna ait bilgi uyarısını kaldır. Kulaklık normal eşya etkileşimiyle alınabilsin. |

- **UV feneri:** F ile açılan UV’nin hedefini kameranın bakışından al ve karakterin öne bakan yerel eksenine göre yatay ve dikey olarak sınırla. Oyuncu öndeki zemine, tavana ve iki yana UV tutabilsin. Arkaya bakınca fener arkayı aydınlatmasın ve öne dönsün. Fener modeli, tutuş animasyonu ve ışın aynı sınırlı yönü izlesin. Açıları oynarken ayarla.
- **İki elle taşınan dişli:** Konumu ve açısı iki elli tutuşa ve gövde pozuna bağlı olsun. Ayakta durma, eğilme ve doğrulma sırasında eller dişliyle temasını korusun.
- **İlk sandık açılışı:** Yeni süreçte ilk açılışın etkileşimden animasyonun ilk karesine kadar geçen süresini ikinci açılışla karşılaştır. Varsa tetik sırası, ilk model veya malzeme hazırlığı, shader derlemesi ve ilk ses başlatma maliyetini ölçerek gecikmenin kaynağını bul. İlk etkileşimde gözle görülür duraklama kalmasın.

## Odalar 1–13

### Oda 1 — Şifre paneli

- Panelde **Panel 5 Şifre Kaydı** yazsın. Altındaki **Sandık --> A8** bilgisini kaldır.
- UV’yi burada tavan, zemin, iki yan ve arka bakış sınırıyla dene. Aydınlanan nokta fenerin eldeki yönüyle örtüşsün.

### Oda 3 — Toz

- Zemin tozu, havadaki toz tamamen yere inmeden belirmeye başlasın. Kayboluş ve yeniden belirme zamanlarını inişin biraz önüne ve sonuna yay.
- Her iki geçişi de kademeli görünürlükle yap. Oyuncu izi görebilmek için her denemede bütün toz döngüsünü beklemesin.

### Oda 4 — Tezgâhta sal birleştirme

- Birleştirme kamerasını masanın karşı tarafına al. Masa ön planda, karakter masanın arkasında ve yüzü kameradan görülecek açıda olsun. Birleştirme hareketi de kadrajda kalsın.

### Oda 5 — Sesle keşif

- Oyuncu hareket ederken yakınlık sesi kesilmesin. Vana, şalter ve gizli şifre kutusunun açığa çıkma koşulundan durma zorunluluğunu kaldır. Kulaklıkla yürüyerek doğru mesafeye gelen oyuncu üç hedefi de keşfedebilsin.

### Oda 6 — Sapma anomalisi

- Odaya girince **Sapma Anomalisi** başlığını ve **Anomaliyi çözmediğin sürece kapılar seni farklı yerlere götürür** açıklamasını göster.
- Sapma çözülünce merkezdeki efekt için kamera sinematiği tetikleme. Çözüm ve kapıların normal davranışına dönmesi oynanış içinde gerçekleşsin.

### Oda 10 — Basınç platformu

- Dairesel uyarı şeridini merkez hexlerinin üstünde okunacak kadar yükselt. Daire boyunca şerit döşeme tarafından örtülmesin ve üst üste binen yüzey titremesi oluşmasın.

### Oda 11 — Gölge uyarısı

- Duvardaki gölge siluetini kaldır. Notta süre bilgisi vermeden **Gölgen seni takip edecek ama sakın çarpma** yaz.

### Oda 13 — Havuz, sal ve boşaltma sonrası sandık

- Suya bakan ve ana duvar hizasının içinde duran siyah iç havuz duvarlarında çakışan yüzeyleri ayır. Ahşap parkur ayaklarının üst yüzünü yürüyüş döşemesinin altına al veya üstten görünmeyecek biçimde bitir. İki bölgeyi de farklı mesafelerden ve eğik bakışta, su doluyken ve boşken kontrol et.
- Sal yerleştirme noktasındaki siyah zeminli dairesel sal simgesini kaldır. Kapı tarafındaki **Sal Geçidi (E)** etkileşimini engelin önünde oyuncunun yürüyerek ulaşabildiği son noktaya, salın konacağı yere taşı. Yazı ile etkileşim menzili aynı noktayı işaret etsin.
- Su çekildikten sonra görülen sandığın gövdesini, açılan kapağını ve iç hacmini modelle. **Sandığı aç** yazısını sandığın hemen üstüne, **Çekirdeği al** yazısını çekirdeğin hemen üstüne sabitle. İlgili diğer etkileşim yazıları da bağlı oldukları nesneye yakın dursun.

## Karantina ve demir parmaklıklar

### Oda 9 → Oda 23 → Oda 22

- Karantina süresini mevcut değere göre **2 saniye** uzat. Her denemede aynı süreyi uygula ve geri sayımı bu değerden başlat.
- Yönlendirmeyi ekranın üstünde tek satır hâlinde, büyük, kalın, kırmızı ve tamamı büyük harflerle göster. Alt öğretici kutusundan karantina yönlendirmesi verme. Metin yalnızca ilgili olay gerçekleşince değişsin.

| Olay | Üst uyarı |
| --- | --- |
| Oda 9’da karantina düğmesine basıldı | **23. ODAYA GİT** |
| Oda 23’e girildi | **ŞALTERİ AÇ** |
| Oda 23’te şalter açıldı | **22. ODAYA GİT** |
| Oda 22’ye ulaşıldı veya deneme sona erdi | Üst uyarıyı temizle. |

- Oda 22’ye girerken çıkan yüksek sesi geçişte çalışan ses tetiklerinden izle. Kaynağın kapı, karantina veya başka bir olay olduğunu doğrula ve o geçişteki yüksek sesi kaldır.

### Yukarı açılan demir parmaklıklar

- Kapalı parmaklıkların üstüne ve altına yatay demir ekle. Alt demir, kapı yükselirken hareketli grubun en alt kenarında kapıyla birlikte çıksın.
- Yükselişin yüksek sesini ve hareket sonunda gelen metalik **tın** sesini kaldır.
- Oda 21–8 arasındaki şalterli kapı yükselirken duvarın dışına taşmasın. Hareketi açıklığın içinde başlayıp duvarın içindeki üst yuvada tamamla. Kapalı ve kısmen açık konumu iki odadan da kontrol et.

### Oda 21 — Sessiz Çeper

- Bağlamı zayıf **212** bilgisini anlaşılır bir notla değiştir. Önerilen metin **Burada kalanlar geçen her gün için duvara bir çizik atmış. Bir gün saymayı bırakmışlar.**

### Oda 23 — Vana kolu

- Vana kolu kaideye yukarıdan insin ve kaidenin üstünde yere paralel, yatay biçimde otursun. Karakterin elleri kolu üstten hizalasın ve yuvasına birlikte bıraksın. Sonraki vana çevirme etkileşimini koru.

## Gölge, presler ve gürültü

### Oda 26 — Gölgeyle iş birliği

- İlk eşzamanlı plaka aşamasında oyuncu ve gölge ayrı noktalarda durunca Oda 25’e açılan kapı açılsın. Ses Çekirdeği bu aşamada ortaya çıkmasın.
- Ardından birkaç kısa iş birliği aşaması ekle. Önerilen sıra, gölge bir plakayı tutarken oyuncunun karşı konuma geçmesi, alçak engelden eğilerek geçmesi ve son olarak belirlenen yere zıplayıp gölgenin gecikmeli hareketiyle ikinci bir tetikleyiciyi tamamlaması. Her aşamada sıradaki konum ve hareket mekân üzerinde anlaşılır olsun.
- Ses Çekirdeği ancak son aşama tamamlandığında belirsin. Oyuncunun ilk kapı açıldıktan sonra ayrılıp geri dönerek parkuru tamamlayabildiğini doğrula.

### Oda 25 — Pres Hattı

- Şalterin yüzünü Oda 26’dan giren oyuncuya çevir.
- Pres sayısını artır ve presleri odanın geneline dağınık yerleştir. Zemindeki kırmızı, yeşil ve sarı hex uyarılarını kaldır. Preslerin iniş konumu ve zamanlaması yukarıdan, pres hareketinden okunabilsin. Yerleşimde geçilebilir bir rota bırak.

### Oda 24 — Gürültü Odası

- Oyuncu koşarak girerse veya içeride koşmaya başlarsa ölüm tepkisi anında tetiklensin. Kesintisiz normal yürüyüşte eşik yaklaşık **1,5 saniye** olsun. Eğilerek sessiz geçiş mümkün kalsın.
- Algılama, sesli darbe, işitsel ve görsel dalga ile ölüm animasyonunu aynı tetik etrafında senkronla. Koşma ölümünü dolan bir göstergeye veya tamamlanması beklenen dalga animasyonuna bağlama.
- Ayak altındaki dalgaları Oda 2’deki gibi daire olarak çiz. Hareket türlerinin renkleri, mavi, sarı ve yeşil tonları dâhil, Oda 2’yle eşleşsin.

## Odalar 27–35

### Oda 27 — Ters Yüz Boşluk

- Tavandaki ters yerleşimli eşyaların gölgeleri zemine düşmesin. Zemine UV tutulduğunda yalnızca istenen üç hex işareti görünsün. Çubukları ve diğer UV izlerini kaldır. İp etkileşimi erişilebilir kalsın.
- İp çekişini elin ipe uzanması, kavraması, ipin çekişle birlikte hareket etmesi ve gevşemesi okunacak şekilde düzenle. Tavan kutusunun tepkisini çekişin sonuna bağla.

### Oda 29 — Çekirdek kaideleri

- Oyuncu bir çekirdek taşırken odaya girdiğinde, çekirdeğin eşleştiği kaidenin üstündeki hexin içi düzenli biçimde yanıp sönsün. Eşleşme nişan alınmasına bağlı olmasın.
- Doğru çekirdek yerleştirilince yanıp sönmeyi bitir. Çekirdek bırakılır veya taşınan çekirdek değişirse vurguyu mevcut duruma göre güncelle.

### Odalar 31–33 — Botlar, aynalar ve Seyir Cebi

- **Oda 31, Soğmuş Sera:** Bot izlerini sağ ve sol ayak, topuk ve taban dişleri okunacak biçimde yenile. Bot modelinin altındaki beyaz tabanı kaldır veya botun diğer malzemeleriyle uyumlu hâle getir.
- **Oda 31:** Aynayı E ile her basışta bir adım döndür. Dönüş animasyonu ve kamera sinematiğini kaldır. Arka arkaya E basılabilsin ve zehir süresi ayna etkileşiminin tamamında işlemeye devam etsin. Aynayı hizalama, zehir sayacına örtük bekleme veya süre uzatması eklemesin.
- **Oda 33 ve Oda 32:** Oda 33’te ayna ikinci ışını Oda 32’ye doğrulturken sinematik oynatma. Işın durumunu kaydet ve ilgili sinematiği, koşulları tamamlandıktan sonra oyuncu Oda 32’ye girdiğinde tetikle.

### Oda 35 — Oda 0’ı gösteren portal

- Açık portalın içinden, çıkış noktasına göre Oda 0’ın gerçek görünümü ve mavi zemini seçilebilsin. Oda görüntüsünde hafif dalgalanma, portal kenarlarında mor renk ve yumuşak gradyan geçişi kullan.
- Oyuncu yüzeye yürüdüğünde portalın içinden geçiş animasyonuna girsin ve gösterilen noktada Oda 0’a çıksın. Önizleme, kamera geçişi ve varış yönü tutarlı olsun.

## Final ve yerde anında sıfırlama

- Oyuncu yükselirken ve inerken finaldeki tavan öğeleri küçülmesin. Oyuncu odasının çevresini yüksek duvarlı, tavanı kapalı, içi boş ve aynı mimari ölçülerde hex odalar sarsın. Kamera nereye bakarsa baksın görünür ufka kadar hexler devam etsin. Ekran kenarında harita sınırı veya boşluk görünmesin. Görüşü çevreleyen tekrar eden geometri kullanılabilir.
- Finalin yükselme evresinden sonraki **ilk zemin temasında**, oynanış verisini o anda sıfırla. Temas olayı tek sefer çalışsın. Bekleme, kararma, ana menü, karakter seçimi veya açılış tüpünün yeniden oynatılması araya girmesin. Oyuncu aynı oyun akışında Oda 0’ın başlangıç konumunda kontrolü anında geri alsın.
- Sıfırlamayı yeni oyunla aynı başlangıç durumu üzerinden yap. Oda ilerlemeleri, kapı ve bulmaca bayrakları, eşya ve sandık içerikleri, envanter, kaideler, tehlikeler, sayaçlar, öğretici işaretleri ve rota hedefi baştan yüklensin. Eski oynanış kaydı ve bekleyen final olayları geri gelmesin. Karakter seçimi ve kullanıcı ayarları oturum tercihleri olarak korunsun.

**Kabul ölçütü:** Tamamlanmış bir oyunda finalden inerken ilerleme yere dokunana kadar sürer. Temas gerçekleştiği anda oda, envanter ve görev durumu yeni oyunun ilk anına döner ve oyuncu Oda 0’da hareket edebilir. Hemen çıkıp tekrar açınca eski tamamlanmış ilerleme yüklenmez. Sonraki normal iniş ve zıplamalar yeniden sıfırlama tetiklemez.

## Uygulama ve doğrulama sırası

1. Ortak oyuncu hareketi, fener nişanı, tutuş, öğretici, etkileşim yazıları ve kapı düzeltmelerini yap. İlk sandık gecikmesini yeni süreçte ölç.
2. Oda düzeltmelerini numara sırasıyla doğrula. Karantinayı başarı, zaman aşımı ve tekrar deneme akışlarıyla; gölgeyi kapı ve çekirdeğin ayrı açılma anlarıyla; gürültüyü koşarak giriş, içeride koşmaya başlama, yaklaşık 1,5 saniye yürüme ve eğilerek geçişle dene.
3. Açılış, ortak gökyüzü, Oda 35 portalı ve finalin kamera geçişlerini birlikte doğrula. Final inişini tamamla ve sıfırlanan oyunda hareket, fener alma ve oda geçişini yeniden dene.
4. Uygulama sonrasında proje kontrollerini (`npx tsc --noEmit`, `npm run build`) ve değişen sahnelerde oynanış doğrulamasını çalıştır.


## TAM METİN 

Bu proje masa üstündeki hexplan projesine ait düzeltmeler içeriyor. Ben şimdi oynayarak sırasıyla adım adım gördüğüm hataları sana söyleyeceğim

oyun açılışında karakter seçim ekranında karakterimiz küçük gözüküyor. Nereden baksan karakter özelleştirme ekranı kadar boyutu olması gerekiyor.

Başta dediğim zaman karakter bir tüpe konuluyor ve dünyaya doğru birazcık iniyor. Daha sonra tüp kayboluyor, harita gözüküyor ve karakter sıfırıncı ortaya düşüyor. Bu kötü geçişli bir animasyon. Karakter seçtikten sonra, oyuna başla dediğimde, karakter seçim ekranında karakterin tüpek kapatılmalı. Kapatılıp direkt odaya inene kadar aşağı tüple beraber gelmeli. Tüp karakter indikten sonra geri yukarı kendisi çıkmalı. Bu süreçte karakter seçim ekranıyla dünyaya düşüşüm arasında pek bir vakit ve görsel şey geçmeyecek. Yani direkt aşağı iner inmez, karakter bas dediğimde kapanıp aşağı düşerken ben dünyayı görmeye başlayacağım. Arka planda gözüken dünya, balkonda gözüken dünya, 19. numaralı odadaki balkonlu, teraslı odadaki dünya ile orada gördüğüm gökyüzüyle seçim ekranı ve giriş introsundaki gökyüzü aynı dünya olacak. Bu gökyüzü finalde de olacak. Yani dünyanın dışındaki evren gerçek olacak ama çizilmeye gerek yok. Sadece gökyüzü olarak kalacaklar

İlk öğretici ilk adımlar öğretisinde WASD yatay olmayacak ve hepsine basmam istenmeyecek. Yani işte birazcık basarım böyle, yürürüm, ufak tefek sağ sol yaparım ileri geri. O öğretici gider, illa S'ye basıp geri gideceksin diye bir şart koşmasın bana o öğretici. Daha sonra Feneri al görevine, oyunun genel eşya alma göreviyle aynı göreve bağla. Fener al görevini kaldır. eşyaları E ile al diye bir şey olsun, öğretici olsun. Bu sadece ilk başta fener için olsun. Başka da bunun öğreticisi gelmesin

Birinci odaya girdiğimde panelde panel 5 şifre kaydı yazmasını istiyorum. Aşağıdaki sandık A8 bilgisini sil. Burada F'ye bastığımda UV ışını sadece fenerin baktığı yöne ışık tutuyor. Benim mouse'umun olduğu yöne değil. Yani karakterimle tavana baktığımda tavana da UV tutabilmem, yere baktığımda yere de UV tutabilmem lazım. Ve bunun için elimdeki fener animasyonunda fenerin yön değiştirmesi lazım. Ama tabii ki de belli bir açı kadar. Yani karakterinin baktığı ön yüze doğru. Yani ben karakterim bir tarafa dururken arkama bakıyorum mouse'la diye fener arkaya dönüp arkayı ışıtmayacak. Öne dönecek kendi kendine. Belli bir açıyla etrafıma yukarı aşağı sağ sol bakabilmem lazım

Eğilme görevinin tanımı, eğilerek halkaya ilerle yazsın. C ile eğil yazmasın. Zaten tuş olarak C tuşu gösteriliyor. Eğilmek, sessizce halkaya ilerle demek. Yürümenin tanımında da sakin adımlarla ilerle yazsın. Koşmak bilgisinde de koşarak ilerle yazsın. Zıplama yerinde turuncu hex'i kaldır. Tırmanmanın bilgisinde merdivene tırman yazsın sadece. Kulaklığı al görevini iptal edebiliriz. Kulaklığı al diye bir info çıkmasın

6 Üçüncü odada zemindeki tozların kaybolma ve ortaya çıkma süresini tamamen toz yere düşünce değil, biraz önce, biraz sonra yapalım. Ve zamanla belirsin. Böyle bir anda belirip bir anda kaybolmasın. Tüm süreci beklemeyeyim her seferinde. Altıncı odaya girdiğim zaman bana şöyle bir uyarıda bulunsun: Anomali, yok sapma anomalisi, altındaki bilgi açıklamasında da anomaliyi çözmediğin sürece kapılar seni farklı yerlere götürür yazsın. Ve burada sapma anomalisini altıncı odada çözünce merkezdeki bu animasyon yoğunluğuna sinematik gelmesin. Beşinci odadaki seslerin yoğunlaştığı yere gittiğimde hareket ediyor olmam sesi kesmesin. Yani yürürken de eğer bir şeyin yanına gerçekten yaklaşırsam o vana, şalter ve gizli şifre kutusu açılsın. Buna yürüme engeli olmasın Tezgâhtaki birleşme animasyonu kamera tam diğer taraftan çeksin böyle, karşımdan çeksin beni. Önümde masa olsun, beni ön yüzümden çeksin sinematik o salı birleştirme sahnesi. Arkamdan çekmesin, tamam mı? İlk sandık açılma animasyonunda bir gecikme var, ondan sonra yok. Bunu araştırıp çözmeni istiyorum. Şimdi geldik en sıkıntılı odaya. On üçüncü odada bu havuzdaki, iskeledeki, havuzun kenarındaki duvarlar ve iskelenin ayaklarının üstten gözüken kare kısımları titriyor. Bunları çöz. Bu odada iki şey titriyor, tamam mı? Birincisi kenardaki iç suyun çarptığı duvarlar. Normal duvarlardan daha içerideler. Duvar line hizasında değiller, siyah duvarlar. Onlar titriyor. İkincisi de burada benim üzerinde yürüdüğüm tahta parkurun ayakları parkurun yüzeyiyle sıfıra sıfır aynı yükseklikte olduğu için bir parkur bir ayaklar gözüküyor. Bu da titremeye neden oluyor. Sonra burada salı koyduğum yerin üstündeki yerde siyah arka planlı daire, sal sembolü olan bir şey var. Bunu kaldır. Sonra sal geçidi E yazan yerde kapı tarafında bunu salın koyacağım yerine getir, ön tarafına, yani engelin ön tarafına koy. Gidebildiğim son noktaya koy yani Demir parmaklıklı kapılar yukarıya doğru açılırken çok yüksek bir ses çıkarıyor. Bunu çıkarmasın ve o parmaklıkların altında yatay bir tane daha demir olsun kapının altında ve üstünde olsun başlangıçta. Kapı yukarı kalkarken alt taraflarında demir yatay bir şekilde en altlarında olsun o yükselen kapıda. Ve bu oda 10, basınç odasındaki daire kırmızı siyah, işte turuncu siyah zemin, merkezdeki hexlerin altında kalıyor. O çizgileri daha üste çekmeni istiyorum şeridi. Sonra, bak burada bir prompt değişikliği. Burada artık öğreticiden değil, başka bir şeyden istiyorum. Karantina düğmesine bastığımda aşağıdaki öğretici kısmında değil, ekranın üst tarafında kırmızı büyük harflerle, kalın büyük, kepsak açık uppercase harflerle bana ne yapacağımı söylesin. Karantina düğmesine basıyorum ya, 23 numaraya, yok 23. odaya git yazsın. Gidince şalteri aç yazsın. Şalteri açınca da 22. odaya git yazsın. Tamam mı? Bu uyarılar üst tarafta büyük, sade, tek başına, olayların yaptıkça gelişen bir şekilde yap. Aşağı info kutusunu kullanma bunun için. Ve süreyi iki saniye daha uzat. Bu odaya geçince, 22 numaralı odaya geçince bir ses çıkıyor. Bu ses nedir? Sesli çeperin ya da karantinanın kapısı mı açılıyor bilmiyorum. Yüksek bir ses çıkıyor, kaldır. Sessiz çeperdeki 212 infosu çok anlamsız geliyor bana. Bunu not, daha iyi bir şey yazsın burada. Anlaşılmıyor bu not. Sonra oda 21'le oda 8 arasındaki kapıdaki Şalter kapı yukarı kalktığı zaman duvarın dışında kötü bir animasyonla gözükmesin. Aynı şekilde bu demir parmaklık olduğu için demir parmaklığın altına ve üstüne demir ekleyeceksin. Ve o demir kapılardan açılma sesinden sonra tın diye bir ses çıkmayacak. O da 11'deki duvardaki gölgeyi kaldır, hiç gerek yok. Notta da saniyeleri yazma. Gölgen seni takip edecek ama sakın çarpma yazsın. Gölge odasındaki oyunu birazcık uzatalım. Ben bir yerde durup, o bir yerde durunca kapı açılsın. Ama daha sonra buradaki ses çekirdeğinin çıkması için birkaç parkur daha yapalım, birlikte yapalım. Ben bir yere geçeyim o tutsun, ben bir yerden eğileyim, sonra ben bir yere zıplayayım, o bir şey yapsın. Öyle öyle en sonunda ses çekirdeği çıksın, tamam mı? Sonra o da 25'teki şalterin yüzünü bana döndür. Yani kapıdan girince, gölge odasından girince göreceğim şekilde durayım. Sonra buradaki presleri, pres baskılarını odanın geneline yay. Ve aşağıda kırmızı, yeşil, sarı hexler olmasın. Hexleri ben izleyeyim yukarıdan presleri. Odanın genelinde olsun, dağınık, daha çok olsun sayısı. 24. odadaki ses eşiğini çok daha fazla kıs eğer koşma sesi duyarsa direkt patlayayım. Yürüme sesini de birazcık duyarsa işte bir buçuk saniye kadar yürüdüğümü duyarsa o zaman patlayayım. Tüm animasyonları, seslerin senkronu, dalgaların gelişini buna göre ayarla. Bir buçuk saniye yürümek, infaz, direkt koşarak girmek, odada koşmak direkt ölüm. Ses direkt patlatacak kafamı. Ve ayağımın altındaki dalgalar hex şeklinde çıkmayacak. O da 2'deki gibi daire bir dalga çıkacak. Hareketlerimin renkleri o da 2'deki gibi olacak. Renklerin maviliği, sarılığı, yeşilliği falan. Dişli elimdeyken eğildiğimde dişlinin pozisyonu değişmiyor. Diğer eşyalar elimle birlikte değişiyor ama dişliyi iki elimle tutma animasyonunu kontrol etmeni istiyorum. Dişli havada olduğu yerde kalıyor. Elime göre, bedenime göre açısı değişmeli onun da. Ayrıca elimde bir tane çekirdek varken oda 29'a girersem oradaki kaidelerden hangisindeki çekirdek elimdeyse o kaide parlasın. Üstündeki hex'in içi yanıp yanıp sönsün sürekli. Ben üstüne çekirdeği koyana kadar. İstesin onu. Oda 31 soğmuş seradaki bot ayak izlerine daha gerçekçi ayak izleri yap ve botun modelindeki aşağıdaki beyaz tabanı kaldır, değiştir. Soğmuş seradaki zehir süresini aynayı döndürme süremde durdurma, süre devam etsin. Aynanın dönüş animasyonunu kaldır ama. Yani o sinematiği kaldır. Aynayı döndüreyim E, E, E basayım böyle. Animasyon, sinematik girmesin ama zehir süresi durmasın o sırada. Aynı şekilde oda 33'teki aynayı seyirci evi odasındaki ışına tuttuğumda sinematik girmesin. Sadece bu odaya, oda 32'ye girdiğimde animasyon devreye girsin. Ters yüz odasındaki tavandaki gölgeler zemine düşmesin, yani tavandaki materyaller, malzemeler gölgesi yere düşmesin. Ve yerde UV ışınını yaktığımda sadece birdeki üç hexleri gözüksün. Başka çubuklar, şeyler gözükmesin. İpi çekme animasyonunu da daha iyi yapalım. Oda 23'teki banayı kaideye direkt üst tarafından takalım. Ön tarafından değil, animasyonu da buna göre düzenle. Bana kaidenin üstüne yatay takılacak, yere paralel şekilde. Karakter animasyonu da buna uygun olarak düzenlenecek. Su çekildikten sonra oda 13'e geldiğimde sandığın modeli daha iyi olacak, içi falan olacak yani. Ve sandığın üstünde çıkan tüm promptlar havada kalıyor. Sandığın direkt üstünde çıkmasını istiyorum. Çok üstünde kalıyor, tavana yakın bir şekilde. Çekirdeği al, sandığı aç gibisinden çıkan promptların hepsi yukarıda kalıyor. Bunları sandığın ve çekirdeğin üstüne getir. oda 35'te açılan portal bana gideceğim yeri göstersin. Oda 0'ın gideceğim yerini göstersin. Yani bu portalın içinde mor kenarlar böyle filtre düşün, işte fade efekti, kenar gradyanlar. Mor olsun ama portalın içinden dalgalanan bir 0, oda 0'ın mavi zeminini falan göreyim, odayı göreyim tamam mı? Direkt gittiğimde de o animasyonun içine gireyim. Ve oyunun finalinde tavan ögeleri küçülmesin, tamam mı? Etrafındaki hexler her zaman gözüksün ve hexler yüksek duvarlara sahip olsun. Tamam mı? Ve hexler sınırsız olsun. Yani kamera kenarında şey gözükmesin, boşluk gözükmesin. Ekran tamamen hex dolu olsun. Ve hexlerin her biri benim odam gibi olsun, boş oda olsun hepsi. Ama üstleri kapalı olsun, hepsinin tavanı kapalı olsun. Yüksek duvarlı ve tavanı kapalı hexler benim oyumun etrafını saracak. Ve yukarı çıkıp geri indiğim an oyun o an sıfırlanacak. Beni ana menüye, karakter seçim ekranına atmayacak. Oyunun tüm odaları, verileri o an sıfırlanacak. Ben tekrar indiğim anda. Yani yapılan her şey, tüm her şey ben sanki oyunun en başında başlat tuşuna basmışım gibi ilk sıfır anında olduğu gibi oyun kendini sıfırlayacak

bu planı uygun biçimde analiz ederek plan.md içine yaz Ben orada final sahnesinden yere iner inmez oyun kendini sıfırlayacak. Tamam mı?

## Oynanış testi sonrası düzeltmeler

- Açılışta kapsül seçim ekranından itibaren açık görünür. Başlatınca kabuk kapanır, aşağı iniş aynı sahnede hızlanır ve zemine yaklaşırken frenler. Karakter yere indikten sonra kabuk açılır ve yukarı çıkar.
- Birinci şahısta fenerin ekrandaki konumu ve açısı sabittir. UV, nişangâh merkezinden geçen görüş doğrultusunda ilerler. Panel 5’in kalın kasası ve ayakları çarpışmalıdır.
- Zıplama açıklaması **Engelleri zıplayarak geç**. Sapma uyarısı ekranın üstünde altı saniye kalır. Oda 6–17 geçidi sapma sırasında rastgele hedefe gönderir. Sapma çözülünce botlar alınana kadar parmaklık geçidi kapatır.
- Oda 5, sera ve atölye yolunda kulaklık görevi göstermez. Oda 29’a ilk girişte kaideler kısa bir çekimde görünür. Dönüşte kulaklık görevi çıkar. Her sesli hedefin yakınında hareket hâlinde veya durarak 1,2 saniye kalınca hedef açığa çıkar.
- Halat rotası Oda 0 → Görünmeyen Kayıt → 18 → 36 → 19. Karantina alarmı geri sayımla birlikte saniyede en fazla bir kez çalar.
- Ortak sandıkta serbest nişangâh imleci kullanılır ve eşya tutulunca imleç değişir. Zemin okları sandığa bakar. Çivi modeli, oyuncu sandık odasına ulaşınca kapağın açılmasından önce hazırlanır. Sandık kamerası karakteri gizlerken sahnedeki UV ışık düğümünü korur.
- Oda 13’te çöken iskelelerin ayakları döşemenin altında kalır. Merdivenli sahanlık iskelelerin üç kenarına oturur. Balıklar takip sona erince, o anda toplandıkları yerden dışarıya dağılır.
- Oda 11’de sandık geçidi açılınca rota doğrudan Oda 26’ya döner. Oda 26’nın bitmemiş parkuru yeniden girişte sıfırlanır. Zeminde gölgenin ve oyuncunun hedefleri ayrı gösterilir. Açılan kapı ve kazanılan çekirdek korunur.
- Oda 27’nin ipucu **Saklı Şeyler** başlığıyla **Yerde gizli bir şey var** der. Üç geniş iz odaya yayılır ve sadece UV ışığının değdiği yüzey görünür. Karakter iki eliyle ipe asılır, yukarı bakar ve üç kez çeker. Kapak üçüncü sert çekişte açılır ve vana düşer.
- Oda 13’te kamera havuz zemininin altına sızmaz ve tahliye sonunda parkur üzerindeki engel tavanın üstüne çekilir. Karakterin bot tabanı koyudur.
- Oda 35 portalının mor kenarı incedir. Görüntü önceden hazırlanır ve ana sahneden daha düşük sıklıkta güncellenir. Oda 0’da kapsülün dışında varılır. Final **Oyunu bitir (E)** ile başlar.
- Finalin yükselişinde mevcut haritanın tüm odaları açık çatıyla görünür. Diğer haritalar ve oda atmosferleri kadraja girmez. İlk zemin temasında yeni döngü başlar.
