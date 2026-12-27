# PETEK: Oyun ve Seviye Belgesi

Tek tasarım belgesi. Kapıların tek kaynağı `Src/Core/World.ts`; buradaki kapı satırları o tabloyla aynı olmalıdır.

## Oyun
37 altıgen odalı tesis. Üç çekirdeği (Su, Ses, Işık) 29'daki mekanizmaya tak, 0'daki platforma dön. (Çekirdekler ve final henüz kodda yok.)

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
| Vana kolu | 27 | UV | 23 | yok |
| Su Çekirdeği | 13 | vana + sal | 29 | yok |
| Ses Çekirdeği | 26 | kulaklık + mühür | 29 | yok |
| Işık Çekirdeği | 32 | bot + iki ayna | 29 | yok |

## Ana rota
1. **Öğren:** 0 (UV) → 1 (kod) → 2 (kulaklık).
2. **Topla:** 16 (odun); 1 → 18 → 36 → 19 (halat); 10 (çivi); 4 (sal).
3. **Güç:** 5 (sigorta) → 10 (güç).
4. **Mühür:** 9 → 23 → 22; 21 → 8 kestirmesi.
5. **Su:** 27 (vana kolu) → 23 → 13.
6. **Ses:** 11 → 26 → 25 (dişli).
7. **Mekanizma:** 29'a dişliyi tak: 30 açılır, 17 dolabı çalışır.
8. **Işık:** 30 → 31'de zehri gör → 17'den botu al → 31 → 32.
9. **Final:** 29 → 0.

İsteğe bağlı: 6, 20, 33–35, 36. (19'a 36 üzerinden gidildiği için 20 zorunlu değildir.)

## Odalar
Durum: **Kurulu** = oda modülü var. **Boş** = yalnız kapılar ve varsa yer eşyası; kural hedeftir.

### 0. Çekirdek (Kurulu)
- **Kapılar:** 1 (açık), 2 (açık), 3 (açık), 4 (açık), 5 (açık), 6 (sapma)
- **Kural:** Güvenli merkez, doğuş ve final noktası. Tehlike yok. Oyun tüp sinematiğiyle başlar; oyuncu tavandaki açıklıktan düşer.
- **Kazanım:** UV feneri

### 1. UV Kaydı (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 6 (açık), 7 (açık), 8 (panel), 18 (açık)
- **Kural:** UV ile panoda dört haneli kod belirir.
- **Kazanım:** 5 için kod

### 2. Dinleyen Duvar (Kurulu)
- **Kapılar:** 0 (açık), 1 (açık), 3 (açık), 8 (panel), 10 (lazer)
- **Kural:** Parkurdaki gürültü düzeylerini sırayla uygula. Hatalı adım baştan.
- **Kazanım:** Kulaklık

### 3. Toz Arşivi (Kurulu)
- **Kapılar:** 0 (açık), 2 (açık), 4 (açık), 10 (açık), 11 (kilit: Mühür), 12 (açık)
- **Kural:** Kıpırdamazsan toz çöker, mühür izi görünür.
- **Kazanım:** İpucu

### 4. Atölye (Kurulu)
- **Kapılar:** 0 (açık), 3 (açık), 5 (açık), 13 (açık), 14 (açık)
- **Kural:** Tezgâh: odun + halat + çivi.
- **Kazanım:** Sal

### 5. Kör Frekans (Kurulu)
- **Kapılar:** 0 (açık), 4 (açık), 6 (açık), 14 (panel), 15 (açık), 16 (açık)
- **Kural:** Kulaklıkla kaynağı bul, düzeneği çöz. Delikli zemine düşen ölür. Üçüncü kilit 1'deki kodu ister.
- **Kazanım:** Sigorta

### 6. Sapma Halkası (Kurulu)
- **Kapılar:** 0 (sapma), 1 (açık), 5 (açık), 16 (açık), 17 (açık), 18 (açık)
- **Kural:** 3 kaide ile sapmış tabelaları düzelt. İsteğe bağlı.
- **Kazanım:** Sapma kuralı

### 7. Tırmalama Boşluğu (Kurulu)
- **Kapılar:** 1 (açık), 18 (açık), 19 (kilit: 19 tarafından), 20 (tek yön çıkış)
- **Kural:** Sesle 20'yi haber verir; bekçinin notu burada.
- **Kazanım:** Uyarı

### 8. Sandık Odası (Kurulu)
- **Kapılar:** 1 (panel), 2 (panel), 21 (kilit: 21 kolu)
- **Kural:** Dört oda tek yapının kopyasıdır ve 0 yönüne bakar. Yaklaşınca tek ortak sandık açılır (4 göz, 2x2). Tehlike yok.
- **Kazanım:** Depo

### 9. Karantina (Kurulu)
- **Kapılar:** 10 (kilit: Güç (10 tarafından, sigorta)), 22 (kilit: Karantina (9/23, güç gerekir)), 23 (açık)
- **Kural:** Güç varken düğme 20 sn başlatır (süre gazdan ve duvar ekranından okunur). 23 şalterini indirip 22'ye yetiş; süre dolunca 9 ya da 23'teysen ölürsün.
- **Kazanım:** Kasa kapıları

### 10. Basınç Panosu (Kurulu)
- **Kapılar:** 2 (lazer), 3 (açık), 9 (kilit: Güç (10 tarafından, sigorta)), 11 (kilit: Mühür), 24 (kilit: Güç (10 tarafından, sigorta))
- **Kural:** Hareketsiz kaldıkça basınç dolar (10 sn), yürüyünce boşalır; dolarsa ölüm. Sigortayı tak, sonra kolu indir. 9 ve 24 kapıları yalnız bu kolla açılır.
- **Kazanım:** Güç, çivi

### 11. Mühür Eşiği (Boş)
- **Kapılar:** 3 (kilit: Mühür), 10 (kilit: Mühür), 12 (kilit: 11 sürgüsü), 26 (açık)
- **Kural:** 12 sürgüsü buradan açılır. 26'ya geçiş açık.
- **Kazanım:** Kestirme

### 12. Sandık Odası (Kurulu)
- **Kapılar:** 3 (açık), 11 (kilit: 11 sürgüsü), 27 (panel)
- **Kural:** Dört oda tek yapının kopyasıdır ve 0 yönüne bakar. Yaklaşınca tek ortak sandık açılır (4 göz, 2x2). Tehlike yok.
- **Kazanım:** Depo

### 13. Balıklı Havuz (Kurulu)
- **Kapılar:** 4 (açık), 14 (açık), 29 (kilit: Sal (13 tarafından))
- **Kural:** Sal ile 29'a geç. Vanadan sonra havuz boşalır (henüz yok).
- **Kazanım:** Su Çekirdeği

### 14. Sandık Odası (Kurulu)
- **Kapılar:** 4 (açık), 5 (panel), 13 (açık)
- **Kural:** Dört oda tek yapının kopyasıdır ve 0 yönüne bakar. Yaklaşınca tek ortak sandık açılır (4 göz, 2x2). Tehlike yok.
- **Kazanım:** Depo

### 15. Sığınak Sera (Boş)
- **Kapılar:** 5 (açık), 16 (açık)
- **Kural:** Sakin oda; defter köşesi.
- **Kazanım:** İpucu

### 16. Yankı Odası (Boş)
- **Kapılar:** 5 (açık), 6 (açık), 15 (açık)
- **Kural:** Adımlar 1 sn sonra tekrarlanır.
- **Kazanım:** Odun

### 17. Ekip Dolabı (Boş)
- **Kapılar:** 6 (açık), 18 (açık), 35 (açık)
- **Kural:** Dolap, 29'da dişli dönünce güç alır ve açılır.
- **Kazanım:** Bot

### 18. Sandık Odası (Kurulu)
- **Kapılar:** 1 (açık), 6 (açık), 7 (açık), 17 (açık), 35 (sapma), 36 (panel)
- **Kural:** Dört oda tek yapının kopyasıdır ve 0 yönüne bakar. Yaklaşınca tek ortak sandık açılır (4 göz, 2x2). Tehlike yok.
- **Kazanım:** Depo

### 19. Açık Tavan (Kurulu)
- **Kapılar:** 7 (kilit: 19 tarafından), 20 (yalnız geliş), 36 (açık)
- **Kural:** Manzara, teleskop, dinlenme.
- **Kazanım:** Halat

### 20. Kör Bekçi (Kurulu)
- **Kapılar:** 7 (yalnız geliş), 19 (tek yön çıkış)
- **Kural:** Sese gelen yaratık. Eğil, taşla uzaklaştır, 19 kapısından çık.
- **Kazanım:** Kısa yol, hikâye

### 21. Sessiz Çeper (Boş)
- **Kapılar:** 8 (kilit: 21 kolu), 22 (açık)
- **Kural:** Kol 8'e kestirme açar.
- **Kazanım:** Kestirme

### 22. Mühür Arşivi (Kurulu)
- **Kapılar:** 9 (kilit: Karantina (9/23, güç gerekir)), 21 (açık), 23 (kilit: Karantina (9/23, güç gerekir))
- **Kural:** Sakin oda. Duvar üç çekirdeği resimle gösterir; mühür kaidede.
- **Kazanım:** Mühür

### 23. Vana Köprüsü (Kurulu)
- **Kapılar:** 9 (açık), 22 (kilit: Karantina (9/23, güç gerekir)), 24 (lazer)
- **Kural:** Dar köprüler; düşen ölür. Zikzak koldaki karantina şalteri yalnız sayaç çalışırken işler. Vana yuvası boş (vana henüz yok).
- **Kazanım:** 13'ün 2. evresi

### 24. Gürültü Odası (Boş)
- **Kapılar:** 10 (kilit: Güç (10 tarafından, sigorta)), 23 (lazer), 25 (açık)
- **Kural:** Gürültü sayacı dolarsa ölüm; eğilerek geç. Bot yalnız koşuyu etkiler.
- **Kazanım:** Geçiş

### 25. Pres Hattı (Boş)
- **Kapılar:** 24 (açık), 26 (kilit: 26 tarafından)
- **Kural:** Durursan ezilirsin.
- **Kazanım:** Dişli

### 26. Gölge Odası (Boş)
- **Kapılar:** 11 (açık), 25 (kilit: 26 tarafından)
- **Kural:** 8 sn hareketin kaydedilip tekrarlanır. Tahliye kolu zorunlu.
- **Kazanım:** Ses Çekirdeği

### 27. Ters Yüz Boşluk (Boş)
- **Kapılar:** 12 (panel), 28 (kilit: 28 kolu)
- **Kural:** UV ile gizli bölme.
- **Kazanım:** Vana kolu

### 28. Eşik Kolu (Boş)
- **Kapılar:** 27 (kilit: 28 kolu), 29 (açık)
- **Kural:** Kol 27'ye döngüyü kapatır.
- **Kazanım:** Kestirme

### 29. Ana Mekanizma (Boş)
- **Kapılar:** 13 (kilit: Sal (13 tarafından)), 28 (açık), 30 (kilit: Dişli (29 tarafından))
- **Kural:** Dişliyi tak (30 açılır, 17 dolabı güç alır). Üç çekirdeği yuvalara koy.
- **Kazanım:** Final

### 30. Gizli Katman (Boş)
- **Kapılar:** 29 (kilit: Dişli (29 tarafından)), 31 (açık)
- **Kural:** UV demetini aynayla yönlendir.
- **Kazanım:** 1. ışın

### 31. Zehirli Sera (Kurulu)
- **Kapılar:** 30 (açık), 32 (açık)
- **Kural:** Zehir birikir. Botsuz koşarak bile karşıya varılmaz; botla koşarak (Shift) geçilir. Dışarıda zehir hızla dağılır.
- **Kazanım:** 32'ye geçiş

### 32. Seyir Cebi (Boş)
- **Kapılar:** 31 (açık), 33 (açık)
- **Kural:** İki ışın birleşince yuva açılır.
- **Kazanım:** Işık Çekirdeği

### 33. Dış Hücre (Boş)
- **Kapılar:** 32 (açık), 34 (lazer)
- **Kural:** UV duvar yazısı; lazeri kolla.
- **Kazanım:** Kod yarısı

### 34. Yedek Terminal (Boş)
- **Kapılar:** 33 (lazer), 35 (kilit: 34 terminali)
- **Kural:** Kodu sapma kuralıyla tamamla.
- **Kazanım:** 35 kestirmesi

### 35. Geri Çağırma (Boş)
- **Kapılar:** 17 (açık), 18 (sapma), 34 (kilit: 34 terminali), 36 (açık)
- **Kural:** Çapa: güvenli bir odaya işaret koy.
- **Kazanım:** Hızlı ulaşım

### 36. Son Boşluk (Boş)
- **Kapılar:** 18 (panel), 19 (açık), 35 (açık)
- **Kural:** Toplanan her çekirdek için duvarda çizgi.
- **Kazanım:** İlerleme hissi

## Değişiklik denetimi
1. Her kapı iki komşu oda arasındadır ve 37 oda ulaşılabilirdir.
2. İsteğe bağlı odalar yapılmadan oyun bitirilebilir.
3. Bir eşya, kendi açtığı kapının ya da geçtiği tehlikenin arkasında olamaz (bot 31'den önce).
4. Dönüşsüz odanın (20) içeriden çıkışı vardır.
5. Hiçbir eylem oyunu bitirilemez yapmaz.
6. Sesle çözülen bulmacanın görsel, renkli ipucunun şekil karşılığı vardır.

## Açık işler
- Üç çekirdek, 29 yuvaları, final platformu.
- Vana kolu ve 13'ün boşalması; 5'teki kod girişi.
- 20'de zincir kalktığı için yeni bir gerilim adımı.
- 31'de bot ipucu (kapı yanında bot izi) ve 17'de görünür kapalı dolap.
- Süreler (9: 20 sn, 10: 10 sn, 24, 26, 31) oynanarak ayarlanacak.
