# Hexplan: kapılar, lento çarpışması, karakter ve ses (v3)

## Kapı türleri (oda kenarları)
- **açık**: serbest geçit. Artık lento (baş yüksekliğinde engel) var; zıplayınca içinden geçilmez.
- **tek yön**, **sapma**: önceki gibi.
- **PANEL kapı** (yeni): E ile açılır, duvara kayarak girer. Geçitte biri varken kapanmaz; boşken 2.5 sn sonra kapanır. Kapalıyken panel ve lento geçişi tamamen keser.
- **LAZER** (yeni): üç ışın (diz, bel, baş), 3 sn döngü, 1.2 sn açık. Açıkken ışına değen oyuncu öldürülür (merkeze döner, mevcut ölüm mekaniği). Kapanmadan önce yanıp söner.
- **kilit**: mevcut LockSystem kilitleri (item ya da koşul gerektirir). Kilitli kenarlar aşağıdaki tabloda ayrı sütunda.

## Oda kapı tablosu
| Oda | Ad | Kapılar (komşu:tür) | Kilit (item/koşul) |
|---|---|---|---|
| 0 | Merkez | 6 sapma, 1 açık, 2 açık, 3 açık, 4 açık, 5 açık | - |
| 1 | UV Şifre | 18 açık, 7 açık, 8 PANEL kapı, 2 açık, 0 açık, 6 açık | - |
| 2 | Ses Odası | 1 açık, 8 PANEL kapı, 10 LAZER, 3 açık, 0 açık | - |
| 3 | Toz Odası | 0 açık, 2 açık, 10 açık, 11 açık, 12 açık, 4 açık | 11:mühür |
| 4 | Atölye | 5 açık, 0 açık, 3 açık, 13 açık, 14 açık | - |
| 5 | Kulaklık | 16 açık, 6 açık, 0 açık, 4 açık, 14 PANEL kapı, 15 açık | - |
| 6 | Sapma Sinyali | 17 açık, 18 açık, 1 açık, 0 sapma, 5 açık, 16 açık | - |
| 7 | Boş | 19 açık, 20 tek yön, 1 açık, 18 açık | - |
| 8 | Sandık A | 21 açık, 2 PANEL kapı, 1 PANEL kapı | - |
| 9 | Güvenlik | 22 açık, 23 açık, 10 açık | 10:laser |
| 10 | Baskı | 2 LAZER, 9 açık, 24 LAZER, 11 açık, 3 açık | 9:laser, 11:mühür |
| 11 | Görev Kapısı | 3 açık, 10 açık, 26 tek yön, 12 açık | 3:mühür, 10:mühür, 12:yan kilit |
| 12 | Sandık B | 3 açık, 11 açık, 27 PANEL kapı | 11:yan kilit |
| 13 | Pirana Havuz | 14 açık, 4 açık, 29 açık | 29:sal |
| 14 | Sandık C | 5 PANEL kapı, 4 açık, 13 açık | - |
| 15 | Botanik Sera | 16 açık, 5 açık | - |
| 16 | Boş | 6 açık, 5 açık, 15 açık | - |
| 17 | Çanta/Ekip | 35 açık, 18 açık, 6 açık | - |
| 18 | Sandık D | 35 sapma, 36 PANEL kapı, 7 açık, 1 açık, 6 açık, 17 açık | - |
| 19 | Açık Tavan | 7 açık, 36 açık | - |
| 20 | İğrenç Yaratık | 7 tek yön | - |
| 21 | Boş | 22 açık, 8 açık | 22:yan kilit |
| 22 | Arşiv | 21 açık, 23 LAZER, 9 açık | 21:yan kilit |
| 23 | Pirana | 9 açık, 22 LAZER, 24 açık | 24:laser |
| 24 | Ses (Yüksek) | 10 LAZER, 23 açık, 25 açık | 23:laser |
| 25 | Basınç | 24 açık | - |
| 26 | Zombi | 11 tek yön | - |
| 27 | Boş | 12 PANEL kapı, 28 açık | 28:yan kilit |
| 28 | Eşik Kapısı | 29 açık, 27 açık | 27:yan kilit |
| 29 | Mekanizma | 30 sapma, 13 açık, 28 açık | 30:dişli, 13:sal |
| 30 | UV Gizli | 31 açık, 29 sapma | 29:dişli |
| 31 | Sera II | 32 açık, 30 açık | - |
| 32 | Seyir Ceb | 33 açık, 31 açık | - |
| 33 | Boş | 34 LAZER, 32 açık | - |
| 34 | Yedek Term. | 35 sapma, 33 LAZER | 35:yan kilit |
| 35 | Işınlanma | 36 açık, 18 sapma, 17 açık, 34 sapma | 34:yan kilit |
| 36 | Boş | 19 açık, 18 PANEL kapı, 35 açık | - |

## Diğer değişiklikler
- **Test parkuru kaldırıldı**: oda 0 yalnızca altı açık kenarla kalır. Parkur verisi yalnızca testlerde (`tests/fixtures/parkur.ts`). `src/rooms/parkourLayout.ts` silindi.
- **Çarpışma**: engel kutularına `rot` (dönüş) eklendi; kenar hizalı lento ve paneller bu sayede doğru çarpışır. Tırmanış araması döndürülmüş kutuları atlar.
- **Boy**: 1.72 → 1.84 (model otomatik ölçeklenir).
- **Yürüme**: kollar artık iki yanda aynı genlikte sallanır (önceden biri 0.3, diğeri 1.7 çarpanla sallanıyordu).
- **Anten**: salınımı yaklaşık yarıya indi ve koşarken yavaşlar.
- **Birinci şahıs**: kafa gizlenir; kollar, gövde ve ayaklar görünür.
- **Ses**: her tamponun başına 3 ms giriş yumuşatması (pop yok), efekt kanalında 6 kHz üstü süzülür, hışırtı tarifleri (adım dokusu, kayma, kumaş, atma, tutma) düşük bantta ve daha hafif.

## Nasıl test edilir
- `node --test tests/hareket.test.ts` (29 test) ve `node --test tests/kapilar.test.ts` (18 test).
- Oyunda: bir panel kapıya yaklaşıp E, geçitte bekle; lazer açıkken geçmeyi dene, kapalı pencerede geç.

## Sınırlar
- Üretim ortamında three.js ve tarayıcı yoktu; yalnızca saf mantık testleri ve stub'lı tip denetimi yapıldı. Görsel ve ses sonuçları tarayıcıda kontrol edilmeli.
- Kilitli kapılar (LockSystem) değiştirilmedi.
