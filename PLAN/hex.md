# Deneysel Oyun Tasarım Planı (v0.6 — Güncel Plan)

## 1. Fikirsel Çerçeve
- **Sıfır kodla tasarım:** Koddan önce kurallar, sınırlar ve katman geçişleri netleştirilir.
- **Diegetik sessizlik:** Arayüzde uzun açıklama metinleri bulunmaz; negatif alan korunur. Kurallar ve sistem dökümleri `README` / `AGENT.md` dosyasında kalır.
- **Dürüst tavan yanılsaması:** Oyuncu bir aşamada tamamlandığını sandığı yapının aslında daha büyük bir sistemin tek parçası olduğunu keşfeder; üst katmanlarda birim, darboğaz ve kural seti değişir.
- **Dualite kırılımı:** İki kutuplu eksenler (sıcak/soğuk, gece/gündüz vb.) tek başına omurga olmaz; sapma, sürtünme ve üçüncü hâllerle bozulur.
- **Mantıkla aşma:** Karakterin doğrudan zarar vererek çözemediği engeller; gözlem, eşya birleşimi ve mekanik okuma ile aşılır.

## 2. Harita ve Asimetrik Bağlantı Mimarisi
- **37 odalı bal peteği:** Saat yönünde merkezden sağa akan numaralandırma; **0** merkez, **1–6** (1. halka), **7–18** (2. halka), **19–36** (3. halka).
- **Komşuluk ≠ Kapı:** Yan yana duran her altıgende kapı bulunmaz; duvarların bir kısmı kapalı/sağır kalır. Çapraz kenar geçişleri desteklenir.
- **Kapı çeşitliliği:**
  - **Tek kapılı / kapan odalar:** Bilinçli istisna; doğrudan geri dönüş kapısı yoktur veya tek bir geçişten çalışır.
  - **Geçit / koridor odaları:** Seçili rotaları bağlayan asimetrik kapılar.
  - **Tam kavşaklar:** 0. oda gibi gerçek 6 kapılı (veya 4–6 kapılı) düğümler.
- **Başlangıç ve 0. oda:** Boş başlangıç konumundan kısa bir bilgilendirme sonrası 0. odaya çıkış; kapılar arkadaki oda bilgisini verir.
- **Görev kilitli kapılar:** Belirli koşul/görev tamamlandığında açılan geçişler.
- **Kapı bilgisi sapması:** Başlangıçta güvenilir görünen numaralar ilerleyen aşamalarda kayabilir veya bağlam değiştirebilir.

## 3. Envanter ve Lojistik
- **Hızlı erişim HUD:** 4 slotluk aktif envanter.
- **Çanta:** +2 ek slot (toplam 6 taşıma kapasitesi).
- **Paylaşımlı sandık ağı:** Sarı köşe odaları (**8, 12, 14, 18**); birindeki eşyaya diğerlerinden erişilir.
- **Defter:** Oyuncunun oda işlevlerini, kapı yönlerini ve kendi yorumlarını serbestçe yazdığı not alanı.

## 4. Ölüm ve Kurtarma (Dağıtılmış Keep Inventory)
- **Diriliş:** Ölüm sonrası 0. odada doğuş.
- **Uyarı:** Eşyaların taşındığı oda numarasını veren kısa bildirim.
- **Hedef seçim:** `hedef_oda != ölüm_odası` ve `hedef_oda ∈ keşfedilmiş_odalar`. Mümkünse paylaşımlı sandık odaları ve aktif imha/durulamayan odalar dışlanır.
- **Eşya yığını:** Eşyalar kalıcı silinmez; hedef odada toplanabilir yığın olarak tutulur.

## 5. Işınlanma ve Portal
- **Işınlanma odası:** Sabit, koşullu veya tek yönlü sıçrama noktası (35).
- **Portal aracı:** Çok nadir, sınırlı kullanımlı eşya; envanter slotu tüketir, şarjı bitince işlevsizleşir ve hedef odadaki aktif tehlikeleri iptal etmez.

## 6. Duygusal Sarkaç (Tekinsiz ve Sığınak Odalar)
- **Tekinsiz odalar:** Görsel/işitsel baskı ve belirsizlikle hızlı karar ve çıkış zorlar.
- **Sığınak / rahat odalar:** Sıcak/sakin atmosfer ve defter/envanter toparlama hissiyle çıkmak istememe etkisi yaratır; zaman/ilerleme maliyeti veya geç aşamalardaki ince bozulmalarla dengelenir.

## 7. Görselleştirme ve Araçlar
- **2D İzin Editörü:** Saat yönü 37-hex harita, kenar kapı izinleri (`closed`, `two-way`, `one-way`, `locked`, `drift`), JSON/MD dışa aktarım.
- **3D Model (`hex37_3d.html`):** Three.js tabanlı etkileşimli 37-hex sahne; rol renkleri, sandık ağı çizgileri, açık tavan çerçeveleri ve oda inceleme paneli.

## 8. Oda Tipleri ve Güncel Dağılım (0–36)
- **0:** Merkez / Başlangıç (6 kapılı nötr çıkış)
- **1:** UV Şifre (UV fener ile yazı)
- **2:** Ses Odası (sese duyarlı tetik)
- **3:** Boş (sessiz alan)
- **4:** Atölye (odun, çivi / sal)
- **5:** Kulaklık (kulaklık zorunlu)
- **6:** Sapma Sinyali (ilk numara kayması)
- **7:** Boş (sahte şüphe)
- **8:** Sandık A (paylaşımlı sandık ağı)
- **9:** Güvenlik (30 sn imha riski)
- **10:** Baskı (durulamayan oda)
- **11:** Görev Kapısı (koşulla açılır)
- **12:** Sandık B (paylaşımlı sandık ağı)
- **13:** Pirana Havuz (sal ile geçiş)
- **14:** Sandık C (paylaşımlı sandık ağı)
- **15:** Botanik Sera (sığınak adayı)
- **16:** Boş (yankı odası)
- **17:** Çanta/Ekip (+2 slot çanta)
- **18:** Sandık D (paylaşımlı sandık ağı)
- **19:** Açık Tavan (dış hava/ışık)
- **20:** İğrenç Yaratık (tek kapılı kapan)
- **21:** Boş (sessiz çeper)
- **22:** Arşiv (kilitli kayıt)
- **23:** Pirana (yüksek risk)
- **24:** Ses — Yüksek (gürültü cezası)
- **25:** Basınç (hızlı çıkış)
- **26:** Zombi (tek kapılı kapan)
- **27:** Boş (psikolojik boşluk)
- **28:** Eşik Kapısı (görev kilitli)
- **29:** Mekanizma (çoklu sinerji)
- **30:** UV Gizli (gizli katman)
- **31:** Sera II (bozulmuş sığınak)
- **32:** Seyir Ceb (çıkmak istememe)
- **33:** Boş (dış hücre)
- **34:** Yedek Terminal (kısmi harita)
- **35:** Işınlanma (sıçrama eşiği)
- **36:** Boş (son boşluk)

## 9. Eşya ve Sinerji Çekirdeği
- **UV fener:** Gizli yazıları görünür kılar.
- **Odun + çivi → Sal:** Piranalı havuz geçişi.
- **Kulaklık:** Ses/akustik odalar için zorunlu ekipman.
- **Çanta:** +2 slot.
- **Portal aracı:** Çok nadir, sınırlı kullanımlı sıçrama eşyası.

## 10. Netleştirilecek Sonraki Maddeler
- Tema/atmosfer seçimi.
- Tek kapılı kapanların (20, 26) kaçış ve çıkış koşulları.
- Güvenlik odasındaki (8) 30 saniyelik imhanın kalıcılık/reset kuralı.
- Kopuk ada (ulaşılamayan oda) doğrulaması ve üst ölçek dönüşümü.

## 11. Oda Tasarımları

### Oda 2 — Dinleyen Duvar (öneri, kodda)
- **Yer:** Düzenek odanın tek kapısız duvarında (9'a bakan yüz).
- **Gürültü seviyeleri:** 0 sessiz, 1 eğilerek, 2 yürüme, 3 koşu, 4 darbe (zıplama, iniş, kafa çarpma, yığılma).
- **Merhamet:** Fren ve duvar çarpması darbe sayılmaz.
- **Sıra:** 1 → 3 → 0 → 4. Seviye 1,2 sn, sessizlik 1,5 sn tutulur.
- **Sıfırlanma:** Zamansız zıplama/yığılma, yanlış seviyede 2,5 sn'den uzun kalma veya odadan çıkma başa döndürür. Sessiz beklemek sıfırlamaz.
- **Ödül:** Kaideden kulaklık yükselir (Oda 5 için). Alma işlemi envanter gelince eklenecek.

### Oda 3 — Sessiz Alan (öneri, kodda)
- **Amaç:** Oda 2 sonrası nefes alma yeri; bulmaca ve ödül yok.
- **Görünüm:** Kapı yanlarında akustik sünger, havada asılı toz.
- **Sessizlik:** Durunca toz çöker; 3 sn sonra kilitli 11 kapısına giden iz belirir (7 sn’de tamamlanır).
- **Bozulma:** Darbe veya odadan çıkma hemen, hareket hızla siler.

### Oda 5 — Kör Frekans (öneri)
- **Yer:** Zemin. Odanın altı yüzünde de kapı var (0, 4, 6, 14, 15, 16), duvar düzeneği sığmaz.
- **Kulaklıksız:** Oda sıradan ve sessiz bir geçit.
- **Kulaklıkla:** Dış sesler boğulur, zeminden bir uğultu gelir. Yaklaştıkça güçlenir, bakış yönüne göre sağ/sol kulağa kayar.
- **Gürültü:** Yürürken kendi adımın sinyali bastırır. Eğilerek yürürken zayıf, dururken net duyulur.
- **Sıra:** Kaynağın üstünde 2 sn kıpırdamadan durulur; kaynak başka noktaya kaçar. Üç nokta.
- **Sıfırlanma:** Darbe (zıplama, düşme, çarpma) veya odadan çıkma ilk noktaya döndürür.
- **Görsel karşılık:** Kulaklık takılıyken kaynağa yakın toz titreşir; ses kapalıyken de zorlukla çözülebilir.
- **Ödül:** Zemin kapağı açılır, sigorta yükselir.

### Oda 10 — Baskı (öneri)
- **Yer:** Sigorta paneli tek kapısız duvarda (23'e bakan yüz).
- **Kural:** Oyuncu durdukça duvardaki basınç çubukları dolar, hareket ettikçe boşalır. Dolma 4 sn, boşalma 2 sn.
- **Ceza:** Çubuklar dolarsa oyuncu geri savrulur; aynı girişte üçüncüsü öldürür.
- **Panel:** Üç ayrı işlem (kapağı aç, sigortayı tak, kolu indir), her biri E'yi 1,5 sn basılı tutmak. Yapılan adım kalıcıdır; araya koşup basınç boşaltılır.
- **Çivi:** Yerdeki çiviler hareket halinde alınabilir.
- **Ödül:** 10→9 ve 24→23 ışınları kapanır, basınç kalıcı olarak durur.