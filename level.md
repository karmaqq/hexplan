# PETEK — Seviye Tasarım Belgesi (v1)

Bu belge motordan ve koddan bağımsızdır. Seviye tasarımcıları ve tasarım ajanları için tek başvuru kaynağıdır. Tema adı ve anlatı ayrıntıları değiştirilebilir; **kapılar, bağımlılıklar ve değişmez kurallar** ancak Bölüm 9'daki denetimler yeniden yapılarak değiştirilir.

## 0. Tek paragrafta oyun
Küçük bakım robotu NOVA, 37 altıgen odalı bir tesisin merkezinde uyanır. Üç çekirdek (Su, Ses, Işık) dağılmıştır. NOVA ışık, ses, hareket ve su kurallarını öğrenip çekirdekleri ana mekanizmaya taşır. Merkez platformu yükselince bu peteğin, çok daha büyük bir peteğin tek hücresi olduğu görülür.

## 1. Tasarım ilkeleri
1. **Yazısız öğretim.** Kural önce güvenli yerde gösterilir, sonra sınanır, en son başka kuralla birleştirilir.
2. **Önce kilidi gör, sonra anahtarı bul.** Her büyük kapı ve düzenek, çözümünden önce en az bir kez görülür.
3. **Kilitlenme yok.** Hiçbir eylem oyunu bitirilemez hale getiremez.
4. **Ölüm ilerlemeyi silmez.** Açılan kapı, tamamlanan adım ve takılan parça kalıcıdır.
5. **Ritim.** Gergin odanın ardından sakin oda gelir.
6. **Boş oda bilinçlidir.** Her boş odanın bir duygu ya da ipucu işi vardır.

## 2. Evrensel kurallar
- **Hareket:** yürü, koş, eğil, zıpla, merdiven tırmanma, etkileşim (E), at, fener.
- **Gürültü:** 0 durma · 1 eğilme · 2 yürüme · 3 koşu · 4 darbe.
- **Envanter:** UV fener ve kulaklık üstte takılı taşınır, yuva harcamaz. Parçalar için 4 yuva vardır. Sal büyük eşyadır: elde taşınır, sandığa girmez.
- **Ölüm:** Merkezde (0) doğulur. Taşınan parçalar ve çekirdekler, daha önce gezilmiş, tehlikesiz ve şu an gidilip **dönülebilen** bir odaya (öncelik: sandık odaları) bırakılır; oda numarası bildirilir.
- **Kayıt:** Bayraklar anında kaydedilir. Tehlike odasında oyundan çıkmak ölüm sayılır.
- **Renk dili:** turkuaz = etkileşim · sarı = depo · kırmızı = tehlike · mor = sapma ve UV · mavi/mor/sarı yuvalar = çekirdekler.

## 3. Harita
0 merkez; 1–6 birinci halka; 7–18 ikinci halka; 19–36 üçüncü halka, hepsi saat yönünde. Kapı yalnız geometrik komşular arasında olabilir. Aşağıda listelenmeyen her komşu kenar **duvardır**.

| Bölge | Odalar | İşlev |
|---|---|---|
| Yuva | 0–6 | öğretim |
| Ev halkası | 7, 8, 14–20 | toplama ve ilk parçalar |
| Basınç kanadı | 9, 10, 21–25 | güç, mühür, dişli |
| Derin kanat | 11–13, 26–29 | gölge, su, mekanizma |
| Işık kanadı | 30–36 | aynalar, kod, manzara |

## 4. Eşya ve anahtarlar
| Şey | Nerede bulunur | Ön koşul | Nerede kullanılır | Zorunlu |
|---|---|---|---|---|
| UV fener | 0 | yok | 1, 27, 29, 30, 33 | evet |
| Kulaklık | 2 | ritim | 5, 26 | evet |
| Odun | 16 | yok | 4 | evet |
| Halat | 19 | yok | 4 | evet |
| Çivi | 10 | yok | 4 | evet |
| Sal | 4 | odun+halat+çivi | 13 | evet |
| Sigorta | 5 | kulaklık | 10 | evet |
| Mühür | 22 | karantina | 3–11, 10–11 | evet |
| Vana kolu | 27 | UV | 23 | evet |
| Dişli | 25 | güç | 29 | evet |
| Su Çekirdeği | 13 | vana+sal | 29 | evet |
| Ses Çekirdeği | 26 | kulaklık+mühür | 29 | evet |
| Işık Çekirdeği | 32 | iki ayna | 29 | evet |
| Dolap kodu | belirlenecek | belirlenecek | 17 | hayır |
| Sessiz tabanlık | 17 | kod | 24 ve gizlilik | hayır |
| Çapa | 35 | terminal | hızlı ulaşım | hayır |

Tek kullanımlık her parçanın **tek bir tüketim yeri** vardır; yanlış yerde harcanamaz.

## 5. Altın yol (adım adım)
**Perde 1 — Öğren (0–6, 16, 19)**
1. 0: UV feneri al.
2. 1: kodu oku (5'teki panel için gerekli).
3. 2: ritmi çöz, kulaklığı al.
4. 3: tozda mühür izini gör. 6: sapma kuralını öğren.
5. 16: odun. 19: halat (1 → 7 → 19).

**Perde 2 — Güç (10, 4, 5)**

6. 10: çiviyi al, panoyu ve lazerleri gör.
7. 4: salı yap. 13'te dipteki ışığı gör.
8. 5: gömülü sesi bul, sigortayı al.
9. 10: sigortayı tak; 9 ve 24 yolları açılır.

**Perde 3 — Mühür (9, 23, 22)**

10. 9 → 23 → 22: karantina koşusu, mühür. 21 → 8 kestirmesini aç.

**Perde 4 — Üç çekirdek**

11. 3 → 12 → 27: UV ile vana kolu.
12. 23: vanayı çevir. 13: **Su Çekirdeği**.
13. 3 → 11: 12 sürgüsünü aç, 26'ya in: **Ses Çekirdeği**, 25'ten çık.
14. 24 → 25: dişli (26'dan çıkarken de alınabilir).
15. 13 → 29: salla geç, dişliyi tak, 30 açılır.
16. 30 → 31 → 32: aynalar, **Işık Çekirdeği**.

**Perde 5 — Yükseliş**

17. 29: üç yuvayı doldur. 0: platforma bas. Son.

**İsteğe bağlı:** 17 tabanlık · 20 bekçi · 28 kestirmesi · 33 → 34 → 35 terminal ve çapa · 36.

## 6. Bağımlılık grafiği
```mermaid
flowchart LR
  UV --> Vana[Vana kolu 27]
  Kulaklik[Kulaklık 2] --> Sigorta[Sigorta 5] --> Guc[Güç 10]
  Guc --> Muhur[Mühür 9-23-22]
  Guc --> Disli[Dişli 25]
  Odun --> Sal
  Halat --> Sal
  Civi --> Sal[Sal 4]
  Vana --> Bosalt[Vana 23]
  Guc --> Bosalt
  Bosalt --> Su[Su Çekirdeği 13]
  Sal --> Su
  Muhur --> Ses[Ses Çekirdeği 26]
  Sal --> Mek[Mekanizma 29]
  Disli --> Mek
  Mek --> Ayna[Aynalar 30-31] --> Isik[Işık Çekirdeği 32]
  Su --> Son
  Ses --> Son
  Isik --> Son[Final 29 → 0]
```

## 7. Odalar

### Oda 0 — Çekirdek (Merkez)
*Güvenli merkez · Ders: Yön duygusu, dönülecek ev*

- **Kapılar:** 1 (açık) · 2 (açık) · 3 (açık) · 4 (açık) · 5 (açık) · 6 (sapma (mor tabela))
- **İlk izlenim:** Altı kapılı sakin salon. Zemin altıya bölünmüş, üç dilimde sönük birer yuva ışığı (Su, Ses, Işık).
- **Mekanik:** Harita yüzeyi (yalnız gezilen odaları çizer). Yeniden doğuş noktası. Finalde asansör platformu.
- **Adımlar:** 1) UV fenerini kaidesinden al. 2) 1–5 kapılarını serbestçe dene. 3) Mor tabelalı 6 kapısını fark et (tabela "1" yazar, arkası 6). 4) Finalde platforma bas.
- **Kazanım:** UV fener. Sonda: oyun bitişi.
- **Hata ve sıfırlama:** Burada hiçbir tehlike yok, hiçbir zaman da olmaz.
- **Tasarımcı notu:** Üç sönük yuva oyunun hedefini yazısız söyler; her çekirdek alındığında biri yanar.

### Oda 1 — Görünmeyen Kayıt
*Öğretici bulmaca · Ders: UV ışığı gizli katmanı açar*

- **Kapılar:** 0 (açık) · 2 (açık) · 6 (açık) · 7 (açık) · 8 (panel (E)) · 18 (açık)
- **İlk izlenim:** Karartılmış oda, tek pano. Panoda sıradan bir not: "8".
- **Mekanik:** UV ile beliren yazı. Işık konisi ve yüzeye bakış açısı önemli.
- **Adımlar:** 1) Feneri yak. 2) Panoyu tara, dört haneli kod belirir. 3) Zeminde sandık simgesine giden UV ok izini gör (8'e panel kapı).
- **Kazanım:** 5'teki şifre panelinin kodu (şimdilik sabit: 4180).
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Kod zorunlu: 5'teki sigorta bu kodsuz alınamaz. 17 için ayrı bir kod sonra belirlenecek.

### Oda 2 — Dinleyen Duvar
*Ses bulmacası · Ders: Kendi gürültün bir girdidir*

- **Kapılar:** 0 (açık) · 1 (açık) · 3 (açık) · 8 (panel (E)) · 10 (aralıklı lazer)
- **İlk izlenim:** Adımlarla dalgalanan ses ölçer zemin, merkezde kaide, parkur kaidede başlar ve kaidenin önünde biter.
- **Mekanik:** Altı ses düzeyi (durma 0, eğilme 1, yürüme 2, koşu 3, zıplama 4, düşme 5); her birinin kendi dalga rengi var. Parkur boş kaidede E ile yükselir; bitince ya da odadan çıkılınca iner. Kulaklık kaidedeyken başlatılamaz; alındıktan sonra parkur yeniden oynanabilir.
- **Adımlar:** 1) Tünelden eğilerek geç. 2) Seyrek oklarda yürü. 3) Sık oklarda koş. 4) Bariyerden zıpla. 5) Merdivenle kuleye çık, atla. 6) Kaidenin önünde ayakta, kıpırdamadan bekle. Her adım bitiş dairesinde tamamlanır.
- **Kazanım:** Kulaklık (takılı gezilir, slot harcamaz).
- **Hata ve sıfırlama:** Yürüme ya da koşu yolunda yanlış düzeyde kalınırsa yalnız o adım sıfırlanır.
- **Tasarımcı notu:** 2 numaradaki lazerli 10 kapısı erkenden görünür: sonra açılacak bir kestirmenin vaadi.

### Oda 3 — Toz Arşivi
*Nefes ve ipucu · Ders: Durmak da bir eylemdir*

- **Kapılar:** 0 (açık) · 2 (açık) · 4 (açık) · 10 (açık) · 11 (kilitli: Mühür (22)) · 12 (açık)
- **İlk izlenim:** Havada asılı toz, sünger kaplı duvarlar. Mühürlü büyük kapı (11).
- **Mekanik:** Hareket tozu kaldırır; 3 sn kıpırdamayınca toz çöker ve ayak izleri görünür.
- **Adımlar:** 1) Dur. 2) İzlerin mühürlü kapıya ve oradaki mühür yuvasına gittiğini gör. 3) İkinci, silik izin 12'ye gittiğini fark et.
- **Kazanım:** Bilgi: mühür gerekecek; 12 üzerinden arka yol var.
- **Hata ve sıfırlama:** Darbe izleri hemen siler.
- **Tasarımcı notu:** Zorunlu değil, ama 11 ve 26'yı önceden hazırlar.

### Oda 4 — Atölye
*Birleştirme merkezi · Ders: Parçalar uzaktan toplanır, tek yerde birleşir*

- **Kapılar:** 0 (açık) · 3 (açık) · 5 (açık) · 13 (açık) · 14 (açık)
- **İlk izlenim:** Tezgâh, duvarda eksik parçaların siluetleri.
- **Mekanik:** Tarif panosu: odun + halat + çivi = sal. Konan parça geri alınmaz ama kalıcı sayılır.
- **Adımlar:** 1) Siluetlere bak. 2) Parçaları getirdikçe tezgâha koy. 3) Üçü tamamlanınca sal oluşur. 4) Salı al.
- **Kazanım:** Sal (büyük eşya: elde taşınır, koşulamaz, sandığa girmez).
- **Hata ve sıfırlama:** Parçalar ölümde kaybolmaz.
- **Tasarımcı notu:** Oda 13'e kapısı var; oyuncu havuzu görüp geri gelsin.

### Oda 5 — Kör Frekans
*Dinleme avı · Ders: Görünmeyeni kulakla bul*

- **Kapılar:** 0 (açık) · 4 (açık) · 6 (açık) · 14 (panel (E)) · 15 (açık) · 16 (açık)
- **İlk izlenim:** Boş bir geçit gibi. Kulaklıksız hiçbir şey yok.
- **Mekanik:** Konumlu ses: yaklaştıkça güçlenir, bakışa göre sağa sola kayar. Kendi adımın sinyali bastırır. Toz titreşimi görsel karşılığıdır.
- **Adımlar:** 1) Kulaklığı tak (Q), izi dinle, 2 sn kıpırdama. 2) Gizli şalteri kaldır. 3) Gizli vanayı sağa iki tur çevir. 4) Yerden çıkan panele oda 1'in UV şifresini gir. 5) Kapağı E ile aç; sigortayı kenardan al. Bölmeye düşen 3 sn elektriğe çarpılır ve ölür.
- **Mekân:** Loş kazan dairesi; borular, kazan, panolar, titreyen ledler.
- **Kazanım:** Sigorta.
- **Hata ve sıfırlama:** Darbe veya çıkış ilk noktaya döndürür.
- **Tasarımcı notu:** İşitme engeli için toz titreşimi tek başına çözüme yetmeli.

### Oda 6 — Sapma Halkası
*İsteğe bağlı · Ders: Sapma onarılabilir*

- **Kapılar:** 0 (sapma (mor tabela)) · 1 (açık) · 5 (açık) · 16 (açık) · 17 (açık) · 18 (açık)
- **İlk izlenim:** Tüm oda bozuk: 6 mor tabela yanlış ve belirsiz numara gösterir, her kapıda mor portal var.
- **Mekanik:** 3 kaide, her biri karşılıklı 2 kapıya bağlı. E ile aday numara çifti değişir. Bozuk kapıdan içeriden geçen, komşu olmayan bir odaya atılır.
- **Kademeler:** 0 kaide: sapma tüm odada · 1: kaide hizasına çekilir · 2: merkez altıgen · 3: merkezde süzülen altıgen yüzlü mor cep evren küresi (etkileşimi sonra).
- **Geri bildirim:** Çözülen kaidenin 2 tabelası yeşile döner, portalları kapanır, başarı sesi çalar; uğultu her kademede sakinleşir.
- **Hata ve sıfırlama:** Merkeze çöken dalga çözülmemiş kaideleri başa sarar.
- **Tasarımcı notu:** 34'te kullanılacak sapma kuralının (saat yönünde bir sonraki numara) öğretimi için artık burada örnek levha yok; ayrıca ele alınmalı.

### Oda 7 — Tırmalama Boşluğu
*Uyarı odası · Ders: Tehlikeyi girmeden önce duy*

- **Kapılar:** 1 (açık) · 18 (açık) · 19 (açık) · 20 (tek yön, çıkış)
- **İlk izlenim:** Boş, loş. Bir duvarın arkasından tırmalama.
- **Mekanik:** Yalnız ses ve iz. 20'nin kapısı tek yönlüdür; kapı kanadında yalnız bu taraftan mandal vardır. Tırmalama duvarın arkasından aralıklarla gelir, odada koşmak sıklaştırır; her tırmalamada toz dökülür ve izler parlar. 19 kapısından sıcak ışık ve yaprak sızar.
- **Adımlar:** 1) Dinle. 2) Yerdeki kazınmış "koşma, eğil, fırlat" simgelerini oku. 3) 19'a ya da 20'ye karar ver.
- **Kazanım:** Yaratık odasının kuralı.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Tek yönlü kapı gören oyuncu bunun geri dönülmez olduğunu görselden anlamalı.

### Oda 8 — Sandık A
*Paylaşımlı depo · Ders: Bir sandığa koyduğun her sandıktan çıkar*

- **Kapılar:** 1 (panel (E)) · 2 (panel (E)) · 21 (kilitli: 21 kolu)
- **İlk izlenim:** Sıcak ışık, sarı sandık, arkada sürgülü parmaklık (21).
- **Mekanik:** Sandık ağı (8, 12, 14, 18), 8 yuva. Büyük eşyalar girmez.
- **Adımlar:** 1) Bir eşya koy. 2) Başka sandıkta aynı eşyayı gör. 3) 21 kolu çekildiyse kestirmeyi kullan.
- **Kazanım:** Lojistik.
- **Hata ve sıfırlama:** Sandık içeriği ölümden etkilenmez.
- **Tasarımcı notu:** Zorunlu kullanım yok; ölüm öncesi sigorta ve planlama aracı.

### Oda 9 — Karantina
*Zamanlı rota · Ders: Süre sen başlatınca işler*

- **Kapılar:** 10 (kilitli: Güç (10)) · 22 (kilitli: Karantina koşusu (9)) · 23 (açık)
- **İlk izlenim:** Kırmızı kule, büyük düğme, camın ardında 22'deki mühür.
- **Mekanik:** Düğme 30 sn karantina başlatır: 23'e kapı açık kalır, 22 kasası süre içinde açılabilir.
- **Adımlar:** 1) Düğmeye basmadan 23'teki yolu yürüyerek keşfet. 2) Düğmeye bas. 3) 23'e koş, dar köprüdeki şalteri indir. 4) Süre bitmeden 22'ye gir.
- **Kazanım:** Kasa kapıları (9–22, 22–23) kalıcı açılır.
- **Hata ve sıfırlama:** Süre biterse kapılar kapanır ve merkezde uyanırsın.
- **Tasarımcı notu:** Süre, hatasız koşudan en az %40 fazla olsun.

### Oda 10 — Basınç Panosu
*Zincirin kalbi · Ders: Durman gerekir ama durmak öldürür*

- **Kapılar:** 2 (aralıklı lazer) · 3 (açık) · 9 (kilitli: Güç (10)) · 11 (kilitli: Mühür (22)) · 24 (kilitli: Güç (10))
- **İlk izlenim:** Dolan basınç çubukları, üç adımlı sigorta panosu, yerde çivi.
- **Mekanik:** Durdukça basınç 4 sn'de dolar, hareketle 2 sn'de boşalır. Dolarsa savrulursun; aynı girişte üçüncüsü ölümdür.
- **Adımlar:** 1) Çivi kutusunu yürürken al. 2) Panel kapağını aç (E basılı 1,5 sn). 3) Dolaş, boşalt. 4) Sigortayı tak. 5) Dolaş. 6) Kolu indir.
- **Kazanım:** Güç: 10→9 ve 10→24 ışınları kalıcı kapanır. Çivi.
- **Hata ve sıfırlama:** Tamamlanan adım kalıcıdır.
- **Tasarımcı notu:** Bir adım asla 4 sn'den uzun durma istemesin.

### Oda 11 — Mühür Kapısı
*Eşik · Ders: Geri dönüşü olmayan seçim*

- **Kapılar:** 3 (kilitli: Mühür (22)) · 10 (kilitli: Mühür (22)) · 12 (kilitli: 11 sürgüsü) · 26 (tek yön, çıkış)
- **İlk izlenim:** Ağır kapı, mühür yuvası, ötede karanlığa inen tek yönlü geçit (26). Yanda kol (12).
- **Mekanik:** Kalıcı kestirme kolu; tek yön kapı.
- **Adımlar:** 1) Mühürle gir. 2) 12 kolunu çek. 3) Sandığa hazırlık yap. 4) 26'ya gir (kulaklık takılı).
- **Kazanım:** 12 kestirmesi.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** 26 girişinde "buradan dönülmez, ama içeride bir çıkış var" hissi ver: karşıda uzak, kapalı bir ikinci kapı görünsün.

### Oda 12 — Sandık B
*Depo ve arka yol · Ders: Haritada ikinci yol vardır*

- **Kapılar:** 3 (açık) · 11 (kilitli: 11 sürgüsü) · 27 (panel (E))
- **İlk izlenim:** Sarı sandık, camlı panel kapı (27), 11'e sürgü.
- **Mekanik:** Sandık ağı, E ile kayan panel.
- **Adımlar:** 1) 3'ten gel. 2) 27 panelini aç. 3) 11 sürgüsü açıldıysa mühür yolunu kullan.
- **Kazanım:** 27'ye erişim.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** 27'ye erken erişim serbest; vanayı kullanmak için güç gerektiğinden sıra bozulmaz.

### Oda 13 — Balıklı Havuz
*İki fazlı oda · Ders: Aynı oda iki farklı bulmaca*

- **Kapılar:** 4 (açık) · 14 (açık) · 29 (kilitli: Sal)
- **İlk izlenim:** Kızıl gözlü balıklar, karşıda 29 kapısı. Dipte parlayan mavi şey.
- **Mekanik:** Faz 1: sal köprü olur. Faz 2: vana sonrası su boşalır, dibe inilir.
- **Adımlar:** 1) İlk ziyarette dipteki ışığı gör. 2) Salı suya bırak, 29'a geç. 3) 23'teki vanadan sonra dön. 4) Merdivenle in, Su Çekirdeğini al.
- **Kazanım:** Su Çekirdeği.
- **Hata ve sıfırlama:** Suda 2,8 sn çırpınma ölümdür; boşalınca balıklar giderlerden kaybolur.
- **Tasarımcı notu:** Sal boşalmadan sonra da asma yol olarak kalmalı; 29 bağlantısı kopmamalı.

### Oda 14 — Sandık C
*Depo · Ders: Havuza yakın ikmal*

- **Kapılar:** 4 (açık) · 5 (panel (E)) · 13 (açık)
- **İlk izlenim:** Sarı sandık, ıslak zemin, havuz sesi.
- **Mekanik:** Sandık ağı.
- **Adımlar:** 1) Sal yapmadan önce havuza bu taraftan da bak. 2) Gerekirse eşya bırak.
- **Kazanım:** Lojistik.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Camdan 13'ün dibi görünsün.

### Oda 15 — Sera
*Sığınak · Ders: Durmak ödüllendirilir*

- **Kapılar:** 5 (açık) · 16 (açık)
- **İlk izlenim:** Yeşil, sıcak, müzikli tek oda.
- **Mekanik:** Not köşesi: defter açılır. UV ile yapraklarda sandık ağının şeması görünür.
- **Adımlar:** 1) Otur. 2) Defteri doldur. 3) İstersen UV ile şemayı oku.
- **Kazanım:** Sandık ağı ipucu.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Müzik yalnız burada ve 31'de; 31'de bozulmuş hali çalar.

### Oda 16 — Yankı Odası
*Toplama · Ders: Ses geri döner*

- **Kapılar:** 5 (açık) · 6 (açık) · 15 (açık)
- **İlk izlenim:** Boş, güçlü yankı, köşede odun.
- **Mekanik:** Her adım 1 sn sonra tekrarlanır: 26'nın gölge fikrinin ilk tohumu.
- **Adımlar:** 1) Odunu al. 2) Yankını dinle.
- **Kazanım:** Odun.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Yankı burada zararsız; 26'da aynı fikir bulmaca olur.

### Oda 17 — Ekip Dolabı
*İsteğe bağlı ödül · Ders: Eski bilgiyi yeni yerde kullan*

- **Kapılar:** 6 (açık) · 18 (açık) · 35 (açık)
- **İlk izlenim:** Dört kadranlı dolap, ileride sönük portal halkası (35).
- **Mekanik:** Kod kilidi.
- **Adımlar:** 1) Dolap kodunu gir (1'deki koddan farklı; kaynağı belirlenecek). 2) Tabanlıkları al.
- **Kazanım:** Sessiz tabanlık: eğilme 0, yürüme 1 gürültü sayılır (açılıp kapatılabilir).
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Tabanlık 24'ü kolaylaştırır ama 2'yi bozmamalı; bu yüzden kapatılabilir.

### Oda 18 — Sandık D
*Depo ve kavşak · Ders: Üst halkaya açılan yüz*

- **Kapılar:** 1 (açık) · 6 (açık) · 7 (açık) · 17 (açık) · 35 (sapma (mor tabela)) · 36 (panel (E))
- **İlk izlenim:** Sarı sandık, mor tabelalı 35 kapısı.
- **Mekanik:** Sandık ağı, sapma tabelası, panel kapı (36).
- **Adımlar:** 1) Mor tabelayı kuralla çöz. 2) 35'e bak.
- **Kazanım:** Lojistik.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Sapma kuralının ilk gerçek sınavı.

### Oda 19 — Açık Tavan
*Manzara · Ders: Yukarı bak*

- **Kapılar:** 7 (açık) · 20 (kilitli: 20 kapağı) · 36 (açık)
- **İlk izlenim:** Alacakaranlık gök, rüzgâr, kamp ateşi. Ortadaki makara masada sarılı halat. Doğu üç kenar korkuluklu manzara.
- **Mekanik:** Gökte sönük petek deseni: finalin habercisi. Teleskop (E) deseni halka halka parlatır; uzanma yatağı (E) göğe bakarak dinlendirir. 20 kepengi kapalıyken kapı ağzında yaratığın soluğu duyulur.
- **Adımlar:** 1) Halatı al. 2) Gökteki deseni gör.
- **Kazanım:** Halat.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Desen dikkatli oyuncuya bu yapının yalnız bir hücre olduğunu fısıldar.

### Oda 20 — Kör Bekçi
*İsteğe bağlı kapan · Ders: Gürültüyle yönlendir*

- **Kapılar:** 7 (tek yön, yalnız giriş) · 19 (kilitli: 20 kapağı)
- **İlk izlenim:** Yuvasında uyuyan kör yaratık, 19 kapısında zincirli kepenk.
- **Mekanik:** Yaratık sese gider: eğilme yalnız 2 m'den, yürüme 15 m'den duyulur; koşu ve darbede saldırır. Kemik döşeli yamalar eğilmeyi de duyurur. Taş yığınından taş alınır (E), nişana fırlatılır (G). Duyulan her ses zeminde halka olarak görünür.
- **Adımlar:** 1) Eğil. 2) Taşı karşı köşeye at. 3) Zinciri çek (gürültülü; üç çekiş). 4) Her çekiş arasında yine taş at. 5) Kepenkten 19'a çık.
- **Kazanım:** Geliştirici defteri (hikâye; okununca 19'un göğünde kendi hücren yanar) ve 19 bağlantısı.
- **Hata ve sıfırlama:** Yakalanırsan merkezde uyanırsın; taşlar yeniden doğar.
- **Tasarımcı notu:** Silah yok; çözüm gözlem. Zorunlu hiçbir şey burada olmaz.

### Oda 21 — Sessiz Çeper
*Kestirme · Ders: İçeriden açılan yol*

- **Kapılar:** 8 (kilitli: 21 kolu) · 22 (açık)
- **İlk izlenim:** Çıplak oda, tek kol.
- **Mekanik:** Kalıcı kestirme.
- **Adımlar:** 1) 22'den gel. 2) Kolu çek; 8 açılır.
- **Kazanım:** Kasadan sandığa kısa yol.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Nefes odası; hiçbir şey ekleme.

### Oda 22 — Mühür Arşivi
*Ödül kasası · Ders: Koşunun karşılığı*

- **Kapılar:** 9 (kilitli: Karantina koşusu (9)) · 21 (açık) · 23 (kilitli: Karantina koşusu (9))
- **İlk izlenim:** Raflar, ortada mühür. Duvarda çekirdek çizimleri.
- **Mekanik:** Kayıt duvarı: üç çekirdeğin yerini resimle gösterir.
- **Adımlar:** 1) Mührü al. 2) Duvarı oku (mavi: su altı, sarı: ayna, mor: gölge). 3) 21 üzerinden dön.
- **Kazanım:** Mühür (kalıcı anahtar).
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Oyunun orta noktası; hedef burada netleşir.

### Oda 23 — Vana Köprüsü
*Uzak etki · Ders: Bir odadaki eylem başka odayı değiştirir*

- **Kapılar:** 9 (açık) · 22 (kilitli: Karantina koşusu (9)) · 24 (aralıklı lazer)
- **İlk izlenim:** Dar köprü, altında boru hattı; borular 13 yönüne gider.
- **Mekanik:** Karantina şalteri ve kolu eksik vana. Aralıklı lazer (24).
- **Adımlar:** 1) Karantina koşusunda şalteri indir. 2) Sonra vana kolunu tak. 3) Çevir; boruların sesi 13'e doğru ilerler.
- **Kazanım:** 13 boşalır.
- **Hata ve sıfırlama:** Köprüden düşen suya düşer, ölür.
- **Tasarımcı notu:** Boru çizgisini 23'ten 13'e kadar ışıkla takip ettirebilirsin.

### Oda 24 — Gürültü Odası
*Gizlilik · Ders: Her ses sayaç doldurur*

- **Kapılar:** 10 (kilitli: Güç (10)) · 23 (aralıklı lazer) · 25 (açık)
- **İlk izlenim:** Titreşen dev diyaframlar.
- **Mekanik:** Yürüme ve darbe sayacı doldurur, eğilmek boşaltır.
- **Adımlar:** 1) Eğilerek geç. 2) Yüksek eşiği zıplamadan dolaş.
- **Kazanım:** 25'e erişim.
- **Hata ve sıfırlama:** Sayaç dolarsa ölüm.
- **Tasarımcı notu:** 2'de öğretilen düzeylerin sınavı.

### Oda 25 — Pres Hattı
*Hareket sınavı · Ders: Burada durulmaz*

- **Kapılar:** 24 (açık) · 26 (kilitli: Gölge çözüldü (26))
- **İlk izlenim:** İnip kalkan presler, karşı uçta dişli. İleride kapalı kapı (26).
- **Mekanik:** Durdukça tavan alçalır; presler ritimlidir.
- **Adımlar:** 1) Ritmi kapıdan izle. 2) Kesintisiz geç. 3) Dişliyi yürürken al. 4) Dön.
- **Kazanım:** Dişli.
- **Hata ve sıfırlama:** Ezilme ölümdür; dişli alınmışsa güvenli odaya taşınır.
- **Tasarımcı notu:** 24'te yavaşlık, 25'te hız: art arda ters kural.

### Oda 26 — Gölge Odası
*Zirve bulmacalarından · Ders: Geçmişteki sen yardımcındır*

- **Kapılar:** 11 (tek yön, yalnız giriş) · 25 (kilitli: Gölge çözüldü (26))
- **İlk izlenim:** İki zemin plakası, aralarında cam, ikinci kapı kapalı.
- **Mekanik:** Gölge kaydı: kulaklıktaki sinyalle 8 sn hareketin kaydedilir, sonra yankın aynen tekrarlar. Gölge plakaya basabilir, ses de çıkarır.
- **Adımlar:** 1) Kaydı başlat, sol plakaya yürü, bekle. 2) Gölge plakada dururken sağ plakaya geç. 3) Açılan bölmede ikinci tur: gölge gürültü yapıp ses kilidini açsın, sen sessizce çekirdeği al.
- **Kazanım:** Ses Çekirdeği; 25 kapısı açılır.
- **Hata ve sıfırlama:** Kayıt istenildiği kadar yinelenir. Vazgeçmek için "tahliye" kolu (ölüm sayılır).
- **Tasarımcı notu:** Eski "zombi kapanı"nın yerine; ölüm zorunlu çıkış olmaktan çıktı.

### Oda 27 — Ters Yüz Boşluk
*Saklı parça · Ders: Işığı boş yere de tut*

- **Kapılar:** 12 (panel (E)) · 28 (kilitli: 28 kolu)
- **İlk izlenim:** Bomboş. 28'in kilidi camdan görünür.
- **Mekanik:** UV ile görünen gizli bölme.
- **Adımlar:** 1) Feneri duvarlarda gezdir. 2) El izini bul, bölmeyi aç. 3) Vana kolunu al.
- **Kazanım:** Vana kolu.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** 3'teki silik iz buraya işaret eder.

### Oda 28 — Eşik Kolu
*Kestirme · Ders: Döngüyü kapat*

- **Kapılar:** 27 (kilitli: 28 kolu) · 29 (açık)
- **İlk izlenim:** Büyük kol, 27 tarafında parmaklık.
- **Mekanik:** Kalıcı kestirme.
- **Adımlar:** 1) 29'dan gel. 2) Kolu çek.
- **Kazanım:** 12–27–28–29 yolu; havuzu atlayarak mekanizmaya dönüş.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Finale dönüşü kısaltır.

### Oda 29 — Ana Mekanizma
*Final düzeneği · Ders: Öğrendiğin her şey bir arada*

- **Kapılar:** 13 (kilitli: Sal) · 28 (açık) · 30 (kilitli: Dişli takılı (29))
- **İlk izlenim:** Dev çark, eksik dişli, üç yuva: mavi, mor, sarı.
- **Mekanik:** Aşama 1: dişli takılır, çark 30 kapısını açar. Aşama 2: her çekirdek yuvasının kendi küçük sınavı vardır.
- **Adımlar:** 1) Dişliyi tak. 2) Üç çekirdeği topla. 3) Su yuvası: akan kanalı doğru yöne çevir. 4) Ses yuvası: 2'nin ritmini tersten yap. 5) Işık yuvası: UV'yi aynadan yuvaya düşür. 6) Merkeze dön.
- **Kazanım:** Merkez platformu etkinleşir.
- **Hata ve sıfırlama:** Takılan çekirdek kalır.
- **Tasarımcı notu:** Yeni kural öğretme; yalnız bilinenleri birleştir.

### Oda 30 — Gizli Katman
*Işık zinciri 1 · Ders: Işık yön değiştirir*

- **Kapılar:** 29 (kilitli: Dişli takılı (29)) · 31 (açık)
- **İlk izlenim:** Karanlık, dönen ayna, duvarda soluk ışın izi.
- **Mekanik:** UV demeti aynadan yansır.
- **Adımlar:** 1) UV ile yol işaretlerini gör. 2) Aynayı çevirip demeti 31 kapısının üstündeki alıcıya düşür.
- **Kazanım:** Birinci ışın hattı.
- **Hata ve sıfırlama:** Ayna istenildiği kadar çevrilir.
- **Tasarımcı notu:** Fener eldeyken ayna çevrilebilsin diye ayna E ile kademeli döner.

### Oda 31 — Solmuş Sera
*Işık zinciri 2 · Ders: Sığınak da bozulur*

- **Kapılar:** 30 (açık) · 32 (açık)
- **İlk izlenim:** 15'in kopyası, soluk ve bozuk müzik.
- **Mekanik:** İkinci ayna; kurumuş sarmaşık gölge yapar.
- **Adımlar:** 1) Sarmaşığı kökünden kes (kolu çevir). 2) Aynayı hizala.
- **Kazanım:** İkinci ışın hattı.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** 15 ile birebir yerleşim; fark hissettirsin.

### Oda 32 — Seyir Cebi
*Ödül ve manzara · Ders: Bütünü gör*

- **Kapılar:** 31 (açık) · 33 (açık)
- **İlk izlenim:** Cam kubbe, tüm petek aşağıda.
- **Mekanik:** Gelen iki ışın kubbede birleşip çekirdek yuvasını açar.
- **Adımlar:** 1) Odaları tepeden gör (gezilmeyenler karanlık). 2) Işık Çekirdeğini al.
- **Kazanım:** Işık Çekirdeği.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Oturulacak bir sıra koy; oyuncu acele etmesin.

### Oda 33 — Dış Hücre
*Kod yarısı · Ders: Kenarda saklı bilgi*

- **Kapılar:** 32 (açık) · 34 (aralıklı lazer)
- **İlk izlenim:** Dar, rüzgârlı, lazerli 34 kapısı.
- **Mekanik:** UV ile duvar yazısı.
- **Adımlar:** 1) UV ile kodun ilk yarısını oku. 2) Lazer ritmini kollayıp geç.
- **Kazanım:** Kod yarısı A.
- **Hata ve sıfırlama:** Lazere değmek ölümdür.
- **Tasarımcı notu:** Yarım kod olduğu görselden anlaşılsın (iki boş hane).

### Oda 34 — Yedek Terminal
*Bilgi sentezi · Ders: Sapma kuralını uygula*

- **Kapılar:** 33 (aralıklı lazer) · 35 (kilitli: Terminal (34))
- **İlk izlenim:** Ekranda kısmi harita ve mor harflerle ikinci kod yarısı.
- **Mekanik:** Terminal; sapma kuralıyla yazılmış haneler.
- **Adımlar:** 1) Mor haneleri 6'daki kuralla düzelt. 2) 33'ün yarısıyla birleştirip gir. 3) 35 kapısı ve halka açılır.
- **Kazanım:** Tam harita, 35 kestirmesi.
- **Hata ve sıfırlama:** Yanlış girişte bekleme yok, tekrar dene.
- **Tasarımcı notu:** Deftersiz oyuncu için iki yarı ekranda saklanır.

### Oda 35 — Geri Çağırma Halkası
*Hızlı ulaşım · Ders: Kendi işaretini bırak*

- **Kapılar:** 17 (açık) · 18 (sapma (mor tabela)) · 34 (kilitli: Terminal (34)) · 36 (açık)
- **İlk izlenim:** Mor portal halkası.
- **Mekanik:** Çapa: tek bir güvenli odaya işaret koy; halka seni oraya, işaret seni halkaya götürür.
- **Adımlar:** 1) Etkinleşmiş halkadan çapayı al. 2) İstediğin odaya bırak.
- **Kazanım:** Çapa (kalıcı, sınırsız).
- **Hata ve sıfırlama:** Tuzak ve tehlike odalarına konamaz.
- **Tasarımcı notu:** Eski "nadir, tükenen portal eşyası" kaldırıldı; tükenen eşya kilitlenme ve istifçilik üretir.

### Oda 36 — Son Boşluk
*Sessizlik · Ders: Hiçbir şey de bir şeydir*

- **Kapılar:** 18 (panel (E)) · 19 (açık) · 35 (açık)
- **İlk izlenim:** Ses yutan beyaz oda. Ayak sesi yok.
- **Mekanik:** Tek özellik: toplanan her çekirdek için duvarda bir çizgi belirir.
- **Adımlar:** 1) Dur. 2) Çizgileri say.
- **Kazanım:** İlerleme hissi.
- **Hata ve sıfırlama:** Yok.
- **Tasarımcı notu:** Buraya eşya, bulmaca, yazı ekleme.

## 8. Atılanlar ve değişenler
| Eski fikir | Karar | Neden |
|---|---|---|
| 26 zombi kapanı, çıkış yalnız ölüm | Gölge Odası | Zorunlu ölüm bulmaca değildir |
| 20 çıkışsız yaratık odası | İsteğe bağlı, 19'a kapaklı | Risk alanın bir ödülü ve çıkışı olmalı |
| 23'te ikinci piranha havuzu | Vana köprüsü | Tekrar yerine odalar arası etki |
| Tükenen portal eşyası | Sınırsız çapa | Sıra atlatma ve istifleme riski |
| Çanta (+2 yuva) | Kaldırıldı | Takılı aletlerle 4 yuva yetiyor |
| 17 ödülü | Sessiz tabanlık | Koda anlamlı bir karşılık |
| Rastgele sapma | Sabit, öğrenilebilir kural | Rastgele yalan yalnız yorar |
| 10'da yalnız "durma" baskısı | Üç adımlı pano | Gerilim amaca bağlanır |
| Belirsiz final | Üç çekirdek + yükseliş | Oyunun bir sonu olmalı |

## 9. Değişmez kurallar (ajanlar için denetim listesi)
Bir oda, kapı ya da eşya değiştirilirse hepsi yeniden sınanır:
1. Her kapı iki komşu oda arasındadır.
2. 37 odanın tamamına ulaşılabilir.
3. Zorunlu eylemler, isteğe bağlılar hiç yapılmadan sona götürür.
4. Zorunlu eylemlerin geçerli her sırası sona ulaşır.
5. Dönüşü olmayan her odanın (20, 26) içeriden bir çıkışı ya da tahliyesi vardır.
6. Bir parça, kendi açtığı kapının arkasında bulunamaz.
7. Sandık ağı ve çapa hiçbir kilidi atlatamaz (ikisi de oyuncuyu daha önce gidilmemiş yere götürmez).
8. Sesle çözülen her bulmacanın görsel karşılığı, renge dayanan her ipucunun şekil karşılığı vardır.

## 10. Açık kalan kararlar (prototiple sınanmalı)
- 9'un süresi, 10'un dolma hızı, 24'ün sayaç eşiği.
- 26'da gölge kaydı süresi (öneri 8 sn) yeterli mi?
- 30–32 ışık zinciri fazla yürüyüş istiyorsa 28 benzeri bir kestirme eklenmeli.
- Hedef oynanış süresi (öneri: ilk bitiriş 2–3 saat); gerçek süre oyun testi olmadan bilinemez.

## 11. Makine okunur veri
Kapı tipleri: A açık, P panel, L aralıklı lazer, S sapma, T tek yön (ilk odadan ikinciye), K kilitli.
```yaml
doors: # [oda, oda, tip, gereken_bayrak]
  - [0, 1, A, null]
  - [0, 2, A, null]
  - [0, 3, A, null]
  - [0, 4, A, null]
  - [0, 5, A, null]
  - [0, 6, S, null]
  - [1, 2, A, null]
  - [1, 6, A, null]
  - [1, 7, A, null]
  - [1, 8, P, null]
  - [1, 18, A, null]
  - [2, 3, A, null]
  - [2, 8, P, null]
  - [2, 10, L, null]
  - [3, 4, A, null]
  - [3, 10, A, null]
  - [3, 11, K, muhur]
  - [3, 12, A, null]
  - [4, 5, A, null]
  - [4, 13, A, null]
  - [4, 14, A, null]
  - [5, 6, A, null]
  - [5, 14, P, null]
  - [5, 15, A, null]
  - [5, 16, A, null]
  - [6, 16, A, null]
  - [6, 17, A, null]
  - [6, 18, A, null]
  - [7, 18, A, null]
  - [7, 19, A, null]
  - [7, 20, T, null]
  - [8, 21, K, kol21]
  - [9, 10, K, guc]
  - [9, 22, K, kasa]
  - [9, 23, A, null]
  - [10, 11, K, muhur]
  - [10, 24, K, guc]
  - [11, 12, K, kol11]
  - [11, 26, T, null]
  - [12, 27, P, null]
  - [13, 14, A, null]
  - [13, 29, K, sal]
  - [15, 16, A, null]
  - [17, 18, A, null]
  - [17, 35, A, null]
  - [18, 35, S, null]
  - [18, 36, P, null]
  - [19, 20, K, kacis20]
  - [19, 36, A, null]
  - [21, 22, A, null]
  - [22, 23, K, kasa]
  - [23, 24, L, null]
  - [24, 25, A, null]
  - [25, 26, K, ses_cek]
  - [27, 28, K, kol28]
  - [28, 29, A, null]
  - [29, 30, K, disli]
  - [30, 31, A, null]
  - [31, 32, A, null]
  - [32, 33, A, null]
  - [33, 34, L, null]
  - [34, 35, K, kol34]
  - [35, 36, A, null]
actions: # {oda, gerekenler, kazanılan, zorunlu}
  - {room: 0, needs: [], gives: uv, required: true}
  - {room: 1, needs: [uv], gives: kod, required: true}
  - {room: 2, needs: [], gives: kulaklik, required: true}
  - {room: 16, needs: [], gives: odun, required: true}
  - {room: 19, needs: [], gives: halat, required: true}
  - {room: 10, needs: [], gives: civi, required: true}
  - {room: 4, needs: [odun, halat, civi], gives: sal, required: true}
  - {room: 5, needs: [kulaklik, kod], gives: sigorta, required: true}
  - {room: 10, needs: [sigorta], gives: guc, required: true}
  - {room: 9, needs: [guc], gives: kasa, required: true}
  - {room: 22, needs: [kasa], gives: muhur, required: true}
  - {room: 21, needs: [], gives: kol21, required: false}
  - {room: 11, needs: [muhur], gives: kol11, required: false}
  - {room: 27, needs: [uv], gives: vana_kolu, required: true}
  - {room: 23, needs: [vana_kolu, guc], gives: bosaltma, required: true}
  - {room: 13, needs: [bosaltma, sal], gives: su_cek, required: true}
  - {room: 26, needs: [kulaklik, muhur], gives: ses_cek, required: true}
  - {room: 28, needs: [], gives: kol28, required: false}
  - {room: 25, needs: [guc], gives: disli, required: true}
  - {room: 30, needs: [uv, disli], gives: ayna1, required: true}
  - {room: 31, needs: [ayna1], gives: ayna2, required: true}
  - {room: 32, needs: [ayna2], gives: isik_cek, required: true}
  - {room: 33, needs: [uv], gives: yarim_a, required: false}
  - {room: 34, needs: [yarim_a], gives: kol34, required: false}
  - {room: 35, needs: [kol34], gives: capa, required: false}
  - {room: 17, needs: [dolap_kodu], gives: taban, required: false}
  - {room: 20, needs: [], gives: kacis20, required: false}
  - {room: 29, needs: [su_cek, ses_cek, isik_cek, disli], gives: cekirdek, required: true}
  - {room: 0, needs: [cekirdek], gives: SON, required: true}
```