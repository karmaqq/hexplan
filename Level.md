# PETEK: Oyun ve Seviye Belgesi

Tek tasarım belgesi. Kapıların tek kaynağı `Src/Core/World.ts`; buradaki kapı satırları o tabloyla aynı olmalıdır.

## Oyun
37 altıgen odalı tesis. Oyuncu tüpten düşer, tesisin söndüğünü görür. Üç çekirdeği (Su, Ses, Işık) 29'daki mekanizmaya takıp 0'daki platforma döner.

Hikâye yalnız mekânla anlatılır: bekçi, gözleri alınan eski ekip üyesidir. Dört not parçası 7, 15, 22 ve 33'tedir.

## Temel kurallar
- Ekranda görev yazısı yok; hedefi sahne anlatır (ışık, ses, kablo).
- E etkileşim, G eşya atma, Q kulaklık, Shift koşu, C eğilme.
- Gürültü: 0 durma, 1 eğilme, 2 yürüme, 3 koşu, 4 darbe.
- 2 envanter yuvası ve 4 gözlü ortak sandık. Sal sandığa girmez. UV fener, kulaklık ve bot yuva harcamaz.
- Ölümde 0'da doğulur; taşınan parçalar gezilmiş güvenli bir odaya düşer. Açılan kapılar kalıcıdır.
- Kapılar: açık; panel (E, kendiliğinden kapanır); lazer (1,2 sn yanar, 1,8 sn söner; yanmadan 0,4 sn önce titrer; yanarken eşikten geçen ölür, eğilmek ve zıplamak kurtarmaz); tek yön; kilit (bir kez açılınca kalıcı).
- Sapma tabelası gerçek numaranın bir sonrakini gösterebilir.
- Ritim: gergin odadan sonra sakin oda. Önce kilidi göster, sonra anahtarı.

## Eşyalar
| Eşya | Bulunduğu | Şart | Kullanıldığı | Kodda |
|---|---|---|---|---|
| UV fener | 0 | yok | 1, 27, 30, 33 | var |
| Kulaklık | 2 | ses parkuru | 5, 26 | var |
| Odun, halat, çivi | 16, 19, 10 | yok | 4 (sal) | var |
| Sal | 4 | üç parça | 13→29 | var |
| Sigorta | 5 | frekans düzeneği | 10 | var |
| Mühür | 22 | karantina | 3→11, 10→11 | var |
| Dişli | 25 | güç | 29 | var |
| Bot (koşu x1,5) | 17 | 29'da dişli takılı | 31 | var |
| Vana kolu | 27 | UV | 23 | var |
| Su Çekirdeği | 13 | vana + sal | 29 | var |
| Ses Çekirdeği | 26 | kulaklık + mühür | 29 | var |
| Işık Çekirdeği | 32 | 30 ve 33 aynaları | 29 | var |

## Döngü
| Perde | Hedef | Rota | Dünyadaki değişim | His |
|---|---|---|---|---|
| 1. Uyanış | Aletleri öğren | 0 → 1 → 2 → 3 | Kulaklık yeni ses katmanı açar | Merak |
| 2. Geçiş | Sal yap, hedefi gör | 16 (odun), 19 (halat, 36 üzerinden), 10 (çivi), 4, 13 → 29 | Üç boş yuva görülür | Hedef |
| 3. Güç | Tesisi uyandır | 5 (sigorta) → 10 → 23 → 9 → 22 (mühür) | Işıklar ve kasa kapıları açılır | Telaş, aydınlanma |
| 4a. Su | Havuzu boşalt | 27 (vana kolu) → 23 → 13 → 29 | 29'da su kanalı akar | Ustalık |
| 4b. Ses | Gölgeyi yen | 11 → 26 → 25 (dişli) → 24 → 10 → 29 | 30 açılır, 17 güçlenir | Gerilim |
| 5. Işık | İki ışını birleştir | 17 (bot) → 30 → 31 → 32 → 33 → 32 | 29'da son yuva yanar | Hayranlık |
| Final | Eve dön | 29 → 0 | Aşağıda | Büyük ölçek |

4a ve 4b istenen sırayla oynanır. Final yolu 33 → 34 → 35 portalından geçer.

**Final:** 0'daki platform kapsülle yükselir, tavanlar açılır ve gerçek 37 oda değişmiş haliyle görünür; ufukta başka petekler ve kapsüller belirir, ayrılınan merkeze yeni bir Atlas iner. Tamamlanan oyunda ESC menüsünden tekrar izlenir. 19'daki gökyüzü deseni bunun habercisidir.

Zemindeki renkli petek noktalar sıradaki ana rota kapısını gösterir: kahve sal, sarı güç, kırmızı mühür, mor ses, mavi su, açık sarı ışık, beyaz dönüş. Sıra: öğrenme, sal, güç, mühür, ses, su, ışık, final.

## Önerilen rota

Zemindeki noktalar bu sırayı izler; otomatik benzetimde 37 odanın tamamına uğranır.

- Öğrenme: 0 → 1 → 2 → 3
- Sal: 6, 15, 16 (odun) → 4 → 14 (sandıktan çivi) → 4 → 18 → 7 → 20 → 19 (halat) → 4 → 13 → 29
- Güç: 36 → 5 (sigorta) → 10
- Mühür: 9 → 23 → 22 → 21 → 8 → 11
- Ses: 12 → 26 → 12 (çekirdeği sandığa bırak) → 25 (dişli, iki el) → 29
- Su: 24 → 14 → 28 → 27 → 23 → 13 → 29
- Işık: 17 (bot) → 30 → 31 → 32 → 33 → 32 → 29
- Final: 33 → 34 (terminal) → 35 (portal) → 0

Zorunlu kurallar: yeni oyunda çivi sandıkta başlar; dişli boş çantayla alınır; sera botsuz geçilmez; final için yedek terminal çalıştırılmış olmalı.

## Ritim
Her tehlikeli odadan sonra bir sandık odası, 3, 15, 19 veya 21 gibi sakin bir alan bulunur. Önce kilit gösterilir, sonra anahtar.

## Odalar
Durum: **Kurulu** = oda modülü var. **Boş** = yalnız kapılar ve varsa yer eşyası; kural hedeftir. Kurulu odalardaki yeni ayrıntılar da henüz hedeftir.

### 0. Çekirdek (Kurulu)
- **Kapılar:** 1 (açık), 2 (açık), 3 (açık), 4 (açık), 5 (açık), 6 (sapma)
- **Kural:** Güvenli merkez, doğuş ve final. Üç çekirdeği 29’a takıp merkez platformuna dönünce kapsül diğer peteklerin üzerinde yükselir.
- **Kazanım:** UV feneri
- **His:** Merak, sonra dönüş

### 1. UV Kaydı (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 6 (açık), 7 (açık), 8 (panel), 18 (açık)
- **Kural:** UV ile panoda dört haneli kod belirir.
- **Kazanım:** 5 için kod
- **His:** İlk keşif

### 2. Dinleyen Duvar (Kurulu)
- **Kapılar:** 0 (açık), 1 (açık), 3 (açık), 8 (panel), 10 (lazer)
- **Kural:** Gürültü düzeylerini sırayla uygula. Hatalı adım baştan.
- **Kazanım:** Kulaklık
- **His:** Dikkat

### 3. Toz Arşivi (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 4 (açık), 10 (açık), 11 (kilit: Mühür), 12 (açık)
- **Kural:** Kıpırdamazsan toz çöker, 11'e giden mühür izi görünür.
- **Kazanım:** İpucu
- **His:** Nefes, erken merak

### 4. Atölye (Kurulu)
- **Kapılar:** 0 (açık), 3 (açık), 5 (açık), 13 (açık), 14 (açık)
- **Kural:** Tezgâhta odun + halat + çivi.
- **Kazanım:** Sal
- **His:** Hazırlık

### 5. Kör Frekans (Kurulu)
- **Kapılar:** 0 (açık), 4 (açık), 6 (açık), 14 (panel), 15 (açık), 16 (açık)
- **Kural:** Kulaklıkla şalter, vana ve şifre panelini istenen sırayla bul ve çöz; panel 1’deki kodu ister. Her çözüm ayrı kaydedilir, üçü bitince sigorta kapağı açılır. Delikli zemine düşen ölür.
- **Kazanım:** Sigorta
- **His:** İlk gerçek sınav

### 6. Sapma Halkası (Kurulu)
- **Kapılar:** 0 (sapma), 1 (açık), 5 (açık), 16 (açık), 17 (açık), 18 (açık)
- **Kural:** Üç kaideyle sapmış tabelaları düzelt. İsteğe bağlı.
- **Kazanım:** Sapma kuralı
- **His:** Şüphe

### 7. Tırmalama Boşluğu (Kurulu)
- **Kapılar:** 1 (açık), 18 (açık), 19 (kilit: 19 tarafından), 20 (tek yön çıkış)
- **Kural:** 20'den tırmalama sesi gelir. Bekçinin notu (1. parça) burada; okunursa 19'un gökyüzünde petek deseni belirginleşir.
- **Kazanım:** Uyarı, hikâye
- **His:** Tekinsizlik

### 8. Sandık Odası (Kurulu)
- **Kapılar:** 1 (panel), 2 (panel), 21 (kilit: 21 kolu)
- **Kural:** Ortak sandık. 21 kolu ile kestirme açılır.
- **Kazanım:** Depo
- **His:** Sığınak

### 9. Karantina (Kurulu)
- **Kapılar:** 10 (kilit: Güç (10 tarafından, sigorta)), 22 (kilit: Karantina (9/23, güç gerekir)), 23 (açık)
- **Kural:** Güç varken düğme 20 sn başlatır. 23 şalterini indirip 22'ye yetiş.
- **Kazanım:** Kasa kapıları
- **His:** Telaş

### 10. Basınç Panosu (Kurulu)
- **Kapılar:** 2 (lazer), 3 (açık), 9 (kilit: Güç (10 tarafından, sigorta)), 11 (kilit: Mühür), 24 (kilit: Güç (10 tarafından, sigorta))
- **Kural:** Güç kapalıyken iki saniye kesintisiz durmak öldürür. Hareket sayacı sıfırlar. Sigorta ve şalterin zorunlu animasyonlarında sayaç durur.
- **Kazanım:** Güç, çivi
- **His:** Baskı, sonra güç dalgası

### 11. Mühür Eşiği (Kurulu)
- **Kapılar:** 3 (kilit: Mühür), 10 (kilit: Mühür), 12 (kilit: 11 sürgüsü), 26 (açık)
- **Kural:** Mühürle girilir. Duvarda 26'nın kuralını öğreten zararsız, 3 sn gecikmeli bir gölge; 12 sürgüsü buradan açılır.
- **Kazanım:** Kestirme, ders
- **His:** Ürperti

### 12. Sandık Odası (Kurulu)
- **Kapılar:** 3 (açık), 11 (kilit: 11 sürgüsü), 27 (panel)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 13. Balıklı Havuz (Kurulu)
- **Kapılar:** 4 (açık), 14 (açık), 29 (kilit: Sal (13 tarafından))
- **Kural:** Kıyısız havuzda zıplama ve eğilme parkuru isteğe bağlıdır. 1. evre: salla 29 kapısına geç (geçitte sal simgesi ve yerleştirme çerçevesi). 2. evre: 23'te vana çevrilince su tamamen çekilir, balıklar dipte ölür ve taşlarla aynı yükseklikte yol çıkar. Boş çukura düşen ölür. Merkez taştan çekirdek alınır.
- **Kazanım:** Su Çekirdeği
- **His:** Korku, sonra zafer

### 14. Sandık Odası (Kurulu)
- **Kapılar:** 4 (açık), 5 (panel), 13 (açık)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 15. Sığınak Sera (Kurulu)
- **Kapılar:** 5 (açık), 16 (açık)
- **Kural:** Tehlikesiz, sıcak ışıklı temiz sera; bank ve bekçinin 2. not parçası. 31 ile aynı yerleşimi kullanır.
- **Kazanım:** Hikâye
- **His:** Huzur

### 16. Yankı Odası (Kurulu)
- **Kapılar:** 5 (açık), 6 (açık), 15 (açık)
- **Kural:** Oyun efektleri 0,36 sn arayla sönerek yankılanır. Ölüm yok; 26'nın habercisi.
- **Kazanım:** Odun
- **His:** Oyunbaz tedirginlik

### 17. Ekip Dolabı (Kurulu)
- **Kapılar:** 6 (açık), 18 (açık), 35 (açık)
- **Kural:** Dolap güçsüzken camından bot görünür. 29'da dişli dönünce açılır. Ekip askılarından biri boştur (bekçinin yeri).
- **Kazanım:** Bot
- **His:** Özlem, sonra ödül

### 18. Sandık Odası (Kurulu)
- **Kapılar:** 1 (açık), 6 (açık), 7 (açık), 17 (açık), 35 (sapma), 36 (panel)
- **Kural:** Ortak sandık.
- **Kazanım:** Depo
- **His:** Sığınak

### 19. Açık Tavan (Kurulu)
- **Kapılar:** 7 (kilit: 19 tarafından), 20 (yalnız geliş), 36 (açık)
- **Kural:** Manzara, teleskop, dinlenme. Her çekirdekten sonra gökyüzünde bir iz daha yanar.
- **Kazanım:** Halat
- **His:** Ferahlık

### 20. Kör Bekçi (Kurulu)
- **Kapılar:** 7 (yalnız geliş), 19 (tek yön çıkış)
- **Kural:** Sese gelen yaratık. Eğil, taşla uzaklaştır, 19 kapısından çık. İsteğe bağlı.
- **Kazanım:** Hikâye
- **His:** Dehşet, sonra acıma

### 21. Sessiz Çeper (Kurulu)
- **Kapılar:** 8 (kilit: 21 kolu), 22 (açık)
- **Kural:** Bulmaca yok; duvarda ekibin gün çetelesi. Kol 8'e kestirme açar.
- **Kazanım:** Kestirme
- **His:** Yalnızlık

### 22. Mühür Arşivi (Kurulu)
- **Kapılar:** 9 (kilit: Karantina (9/23, güç gerekir)), 21 (açık), 23 (kilit: Karantina (9/23, güç gerekir))
- **Kural:** Üç çekirdek resimle anlatılır; mühür kaidede. Bekçinin 3. not parçası.
- **Kazanım:** Mühür, hedef
- **His:** Aydınlanma

### 23. Vana Köprüsü (Kurulu)
- **Kapılar:** 9 (açık), 22 (kilit: Karantina (9/23, güç gerekir)), 24 (lazer)
- **Kural:** Dar köprüler, düşen ölür. Karantina şalteri; sonradan vana kolu yuvaya takılır, ardından vana ayrıca çevrilir ve 13 boşalır.
- **Kazanım:** 13'ün 2. evresi
- **His:** Dönüş, ustalık

### 24. Gürültü Odası (Kurulu)
- **Kapılar:** 10 (kilit: Güç (10 tarafından, sigorta)), 23 (lazer), 25 (kilit: 25 pres şalteri)
- **Kural:** Gürültü göstergesi yürürken ve koşarken dolar, eğilirken boşalır; dolarsa ölüm.
- **Kazanım:** Geçiş
- **His:** Nefes tutma

### 25. Pres Hattı (Kurulu)
- **Kapılar:** 24 (kilit: 25 pres şalteri), 26 (kilit: 26 tarafından)
- **Kural:** 26 tarafından girilir. Presler uyarıp hızla iner, altında kalan ölür. Ortadaki pres şalteri 24 kapısındaki parmaklığı kaldırır.
- **Kazanım:** Dişli
- **His:** Aksiyon

### 26. Gölge Odası (Kurulu)
- **Kapılar:** 11 (açık), 25 (kilit: 26 tarafından)
- **Kural:** Gölge hareketlerini 1,65 sn gecikmeyle tekrarlar. Bir plakadan diğerine geç. Gölgenle iki plakaya aynı anda basınca Ses Çekirdeği açılır.
- **Kazanım:** Ses Çekirdeği
- **His:** Kendi geçmişinden kaçma

### 27. Ters Yüz Boşluk (Kurulu)
- **Kapılar:** 12 (panel), 28 (kilit: 28 kolu)
- **Kural:** Eşyalar ve ters bakım istasyonu tavanda asılıdır. UV izleri gizli bölmeyi gösterir; kaideden açılınca vana kolu taşıyıcıyla iner.
- **Kazanım:** Vana kolu
- **His:** Yabancılık

### 28. Eşik Kolu (Kurulu)
- **Kapılar:** 27 (kilit: 28 kolu), 29 (açık)
- **Kural:** 29 tarafından girilir. Ortadaki basınç plakası 27’ye kestirmeyi açar.
- **Kazanım:** Kestirme
- **His:** Kısa soluk

### 29. Ana Mekanizma (Kurulu)
- **Kapılar:** 13 (kilit: Sal (13 tarafından)), 28 (açık), 30 (kilit: Dişli (29 tarafından))
- **Kural:** İlk gelişte üç boş kaide ve eksik dişli görülür. Dişli 30'u açar ve 17'ye güç verir. Her kaide yalnız kendi çekirdeğini alır; bakınca adı ve durumu görünür.
- **Kazanım:** Final
- **His:** Hedef, büyüme

### 30. Gizli Katman (Kurulu)
- **Kapılar:** 29 (kilit: Dişli (29 tarafından)), 31 (açık)
- **Kural:** İki aynayı E ile 15° adımlarla çevirip ışını sera kapısından geçir.
- **Kazanım:** 1. ışın
- **His:** Ustalık

### 31. Zehirli Sera (Kurulu)
- **Kapılar:** 30 (açık), 32 (açık)
- **Kural:** 15'in bozulmuş ikizi. 6 sn zehir sayacı. Ortadaki aynayla 30'dan gelen ışını 32'ye yönlendir; kilitlenince en az 4 sn çıkış payı kalır. Girişte bot izleri.
- **Kazanım:** 32'ye geçiş
- **His:** Tanıdık yerin bozulması

### 32. Seyir Cebi (Kurulu)
- **Kapılar:** 31 (açık), 33 (açık)
- **Kural:** Cam kubbeden petek görünür. Işınlar ortadaki ışık camında toplanır; ilk ışınla plazma belirir, ikisi birleşince cam yükselir.
- **Kazanım:** Işık Çekirdeği
- **His:** Hayranlık, kalma isteği

### 33. Dış Hücre (Kurulu)
- **Kapılar:** 32 (açık), 34 (lazer)
- **Kural:** Ortadaki aynayla ikinci ışını 32 kapısından geçir. Lazeri kolla. Işıklı levhada sapma kuralı ve son not parçası.
- **Kazanım:** 2. ışın
- **His:** Uzaklık

### 34. Yedek Terminal (Kurulu)
- **Kapılar:** 33 (lazer), 35 (kilit: 34 terminali)
- **Kural:** 33'teki duvar yazısı okununca yedek terminal çalıştırılır; ekran 35 kilidinin açıldığını gösterir. İsteğe bağlı.
- **Kazanım:** 35 kestirmesi
- **His:** Zekâ ödülü

### 35. Geri Çağırma (Kurulu)
- **Kapılar:** 17 (açık), 18 (sapma), 34 (kilit: 34 terminali), 36 (açık)
- **Kural:** E ile mor yarık açılır; içinden yürüyen merkeze çıkar. İsteğe bağlı.
- **Kazanım:** Hızlı ulaşım
- **His:** Rahatlama

### 36. Son Boşluk (Kurulu)
- **Kapılar:** 18 (panel), 19 (açık), 35 (açık)
- **Kural:** Takılan her çekirdek için duvarda bir çizgi yanar.
- **Kazanım:** İlerleme hissi
- **His:** Sessiz sayım

## Değişiklik denetimi
1. Her kapı iki komşu oda arasındadır ve 37 oda ulaşılabilirdir.
2. İsteğe bağlı odalar yapılmadan oyun bitirilebilir.
3. Bir eşya, kendi açtığı kapının ya da geçtiği tehlikenin arkasında olamaz (bot 31'den önce).
4. Dönüşsüz odanın (20) içeriden çıkışı vardır.
5. Hiçbir eylem oyunu bitirilemez yapmaz.
6. Sesle çözülen bulmacanın görsel, renkli ipucunun şekil karşılığı vardır.

## Açık işler
- Odalar temel haldedir: görseller, sesler ve süreler geliştirilecek.
- 7, 19, 20 ve 22'deki yeni ayrıntılar (not parçaları, gökyüzü izleri) henüz kodda yok.
