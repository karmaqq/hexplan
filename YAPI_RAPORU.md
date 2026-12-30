# Hexplan — Yapı Haritası ve Modülerlik Revizyonu

Ajanlar bu dosyayı baştan sona okumaz. `AGENTS.md` yönlendirmesiyle yalnızca ilgili başlığa `rg -n "<başlık>" YAPI_RAPORU.md` ile gelir.

## İçindekiler

| Bölüm | Satır araması |
|---|---|
| Ölçüm ve katman sözleşmesi | `## Geçiş öncesi ölçüm`, `## Katman sözleşmesi` |
| Oda indeksi (0–36) | `## Oda indeksi` |
| Birleşecek sistemler | `## Birleşecek sistemler` |
| Ayrılacak sistemler ve veri tek kaynağı | `## Ayrılacak sistemler` |
| Hedef klasör düzeni | `## Hedef klasör düzeni` |
| Import/export zinciri | `## Import ve export zinciri` |
| Blood devri | `## Blood devri` |
| Uygulama fazları | `## Uygulama fazları` |
| Koruma kuralları | `## Koruma kuralları` |

## Ölçüm

| Alan | Dosya | Satır |
|---|---:|---:|
| `Src/` | 68 | 24.398 |
| `dev/` + `dev/game/` | 21 | 9.744 |
| `hex_core/` Blood kaynağı | 7 | 1.512 |
| `src-tauri/src/` | 3 | 191 |
| **Toplam kaynak** | **99** | **~35.881** |
| `Level.md`, `dev/prompt.md`, `Agent.md` | 3 | ~66 KB |

Yorum satırları: `Src/` 0, `dev/` 7, `src-tauri/src/` 1, `hex_core/` 0. Hedef: 0.

İçe aktarma merkezleri (hub): `Core/World` 50, `Rooms/RoomKit` 37, `UI/Hud` 17, `Core/Bindings` 12, `Tools` 11 referans. Tek bir oda dosyası bu hub'lar yüzünden dolaylı olarak tüm dünyayı çekiyor.

## Katman sözleşmesi

| Katman | Sorumluluk | Okuma önceliği |
|---|---|---|
| `hex_core/*.blood` | Statik veri, hex ızgarası, kapı/rota kararı, başlangıç durumu, kayıt göçü, C ABI | 1 |
| `src-tauri/src/` | Blood C ABI kaydı, trap denetimi, IPC, pencere ve izinler | 2 |
| `Src/Core/` | Dünya durumu, kural yürütme (geçiş), rota sunumu, ses, açılış döngüsü | 3 |
| `Src/Player/`, `Src/Rooms/`, `Src/Story/`, `Src/UI/` | Karakter, Bekçi, envanter, oda sahneleri, sinematik, arayüz | 4 |
| `dev/` | Derleme, panel, metin kataloğu, bağımlılık ağacı, oyun içi araçlar | İstenirse |

Kural her zaman Blood'da aranır; TS yalnızca sunum ve henüz devredilmemiş canlı durum içindir.

## Oda indeksi

Oda numarasından tema dosyasına eşleme. `RoomCore.ts` içindeki `getRoomModule` kayıt listesini ilk kullanımda doğrular.

| Oda | Tema dosyası | Oda | Tema dosyası |
|---:|---|---:|---|
| 0 | `Src/Rooms/RoomsFoundation.ts` | 19 | `Src/Rooms/RoomsHazards.ts` |
| 1 | `Src/Rooms/RoomsFoundation.ts` | 20 | `Src/Rooms/RoomsHazards.ts` |
| 2 | `Src/Rooms/RoomsFoundation.ts` | 21 | `Src/Rooms/RoomsHazards.ts` |
| 3 | `Src/Rooms/RoomsFoundation.ts` | 22 | `Src/Rooms/RoomsHazards.ts` |
| 4 | `Src/Rooms/RoomsFoundation.ts` | 23 | `Src/Rooms/RoomsHazards.ts` |
| 5 | `Src/Rooms/RoomsFoundation.ts` | 24 | `Src/Rooms/RoomsMechanisms.ts` |
| 6 | `Src/Rooms/RoomsFoundation.ts` | 25 | `Src/Rooms/RoomsMechanisms.ts` |
| 7 | `Src/Rooms/RoomsFoundation.ts` | 26 | `Src/Rooms/RoomsFinale.ts` |
| 8 | `Src/Rooms/RoomsChests.ts` | 27 | `Src/Rooms/RoomsMechanisms.ts` |
| 9 | `Src/Rooms/RoomsHazards.ts` | 28 | `Src/Rooms/RoomsFinale.ts` |
| 10 | `Src/Rooms/RoomsHazards.ts` | 29 | `Src/Rooms/RoomsMechanisms.ts` |
| 11 | `Src/Rooms/RoomsHazards.ts` | 30 | `Src/Rooms/RoomsFinale.ts` |
| 12 | `Src/Rooms/RoomsChests.ts` | 31 | `Src/Rooms/RoomsFinale.ts` |
| 13 | `Src/Rooms/RoomsHazards.ts` | 32 | `Src/Rooms/RoomsFinale.ts` |
| 14 | `Src/Rooms/RoomsChests.ts` | 33 | `Src/Rooms/RoomsFinale.ts` |
| 15 | `Src/Rooms/RoomsFinale.ts` | 34 | `Src/Rooms/RoomsFinale.ts` |
| 16 | `Src/Rooms/RoomsFinale.ts` | 35 | `Src/Rooms/RoomsFinale.ts` |
| 17 | `Src/Rooms/RoomsFinale.ts` | 36 | `Src/Rooms/RoomsFinale.ts` |
| 18 | `Src/Rooms/RoomsChests.ts` |  | |

## Birleşecek sistemler

Bir sistemin parçaları tek dosyada toplanır; alt başlık veya yorumla bölünmez.

| Mevcut dosyalar | Hedef dosya | Tema |
|---|---|---|
| `Core/SoundBank.ts`, `Core/SoundSystem.ts`, `Core/SpatialAudio.ts` | `Core/Audio.ts` | Sesin tamamı |
| `Core/Doors.ts`, `Core/Hazards.ts` | `Core/Rules.ts` | Kilit geçişi, tehlike, ölüm, karantina (Blood devri için tek kapı) |
| `Core/Route.ts`, `Core/RouteHologram.ts` | `Core/Route.ts` | Rota sunumu |
| `Core/Bindings.ts`, `Player/PlayerController.ts`, `Player/PlayerMovement.ts`, `Player/PlayerCamera.ts` | `Player/Controller.ts` | Girdi → hareket → kamera |
| `Player/Character.ts`, `Player/CharacterBody.ts` | `Player/Character.ts` | **Oyuncu karakteri** (Bekçi ile ayrı) |
| `Player/KeeperModel.ts`, `Player/KeeperAnimation.ts` | `Player/Keeper.ts` | **Bekçi** (Oyuncu ile ayrı) |
| `Player/Inventory.ts`, `Player/ItemModels.ts`, `Player/Seal.ts`, `Player/Prism.ts` | `Player/Inventory.ts` | Eşya, çanta, sandık, mühür, prizma ışığı |
| `Rooms/RoomKit.ts`, `Rooms/RoomBuilder.ts` | `Rooms/RoomCore.ts` | Oda modül sözleşmesi, `MODULES`, etkileşim ve kurulum |
| `Rooms/RoomShell.ts`, `Rooms/RoomFloor.ts`, `Rooms/RoomArchitecture.ts`, `Rooms/RoomView.ts`, `Rooms/ConvexCollider.ts` | `Rooms/RoomGeometry.ts` | Kabuk, zemin, dekor, görünürlük, çarpışma |
| `Rooms/Room05Models.ts`, `Rooms/Room10Models.ts`, `Rooms/IndustrialModels.ts` | `Rooms/RoomModels.ts` | Endüstriyel model fabrikaları |
| `Rooms/Room00–07` | `Rooms/RoomsFoundation.ts` | Çekirdek, UV, duvar, arşiv, atölye, frekans, sapma, tırmalama |
| `Rooms/Room08_12_14_18.ts` | `Rooms/RoomsChests.ts` | Sandık odaları |
| `Rooms/Room09.ts`, `Room10.ts`, `Room11.ts`, `Room13_23.ts`, `Room19–22` | `Rooms/RoomsHazards.ts` | Karantina, basınç, mühür, havuz, açık tavan, Bekçi, hücre, arşiv, vana |
| `Rooms/Room24_25.ts`, `Room27.ts`, `Room29.ts` | `Rooms/RoomsMechanisms.ts` | Gürültü, pres, gölge, ana mekanizma |
| `Rooms/Room30_31_32_33.ts`, `Rooms/Room15_16_17_26_28_34_35_36.ts`, `Rooms/MirrorPath.ts` | `Rooms/RoomsFinale.ts` | Ters yüz, eşik kolu, aynalar, optik katman, zehirli sera, terminal, yarıklar, son boşluk |
| `Story/Director.ts`, `Story/Context.ts`, `Story/View.ts`, `Story/Capsule.ts` | `Story/Director.ts` | Sinematik akış |
| `Story/Intro.ts`, `Story/Finale.ts`, `Story/Lessons.ts`, `Story/OutcomeCamera.ts` | `Story/Scenes.ts` | Sahne içerikleri |
| `UI/Hud.ts`, `UI/Menu.ts`, `UI/Display.ts` | `UI/UI.ts` | HUD, imleç durumu, menü |
| `dev/araclar.mjs`, `dev/terminal.mjs`, `dev/code-plans.mjs`, `dev/function-count.mjs` | `dev/araclar.mjs` | Komut merkezi + `harita` |
| `dev/dependency-view.mjs`, `dev/dependency-view.css` → `dev/panel-ui.mjs` | `dev/panel-ui.mjs` | Panel arayüzü ve bağımlılık görünümü |
| `dev/dependency-tree.mjs` | `dev/panel.mjs` | Panelin bağımlılık çözümleyicisi |
| `dev/prompt.mjs`, `dev/prompt-sources.mjs`, `dev/prompt.test.mjs`, `dev/dependency-tree.test.mjs` | `dev/prompt.mjs`, `dev/testler.test.mjs` | Metin kataloğu ve testler |

`Src/Tools.ts` (25 satır) `#local-tools` sınırı olarak ayrı kalır.

## Ayrılacak sistemler

| Karışım | Ayrım |
|---|---|
| `Rooms/RoomKit.ts` içindeki oda/kapı/kural verisi ile oda kurulum kodu | Sabit veri `hex_core/data.blood`, kurulum `Rooms/RoomCore.ts` |
| `Core/World.ts` içindeki sabitler (`CHEST_ROOMS`, `SEAL_KEYS`, `BAG_SIZE`) | Tek tanım `hex_core/data.blood`; TS yalnızca Blood'dan okur |
| `Core/Defaults.json`, `App.applyConfig`, `WORLD_BUILD_KEYS` | Ayar varsayılanı `Defaults.json`, uygulama `Core/App.ts` |
| Oda adlandırması (ID aritmetiği: `Room15_16_17_26_28_34_35_36`) | Bulmaca temasına göre 5 oda dosyası + tek oda indeksi |
| Oda kaydı ve tema dosyaları | `RoomCore.getRoomModule` tek kayıt noktası; oda modülü kendi tema dosyasında bütün |
| `dev/game/*.local.ts` ile yayın kodu | `*.local.ts` yalnız `#local-tools` üzerinden, yayın derlemesi dışında |

### Veri tek kaynağı örneği: prompt kataloğu

`dev/prompt.mjs` içindeki `sourceRules` ve `sourceGroups` tabloları kaynak dosyalarını, kategorileri, metin alanlarını ve özel çıkarım kurallarını tanımlar. Katalog bu tablolardan üretilir. `prompt` komutu ve panel, düzenlemeleri aynı kaynak eşlemeleriyle koda geri yazar.

```text
hex_core/data.blood  ── tek statik veri kaynağı (oda, kapı, eşya, kural, sabit)
Src/Core/Defaults.json ── ayar varsayılanı
dev/prompt.mjs ─────── metin kaynak bildirimi → dev/prompt.md
Level.md             ── insan okuru için seviye sözleşmesi (doğrulama referansı)
```

`node dev/araclar.mjs harita` kaynak dosyalarını `AGENTS.md` ve oda indeksinde arar. `--denetle` çözülemeyen proje bağlantılarını da denetler ve eksik varsa hata koduyla çıkar. Katalog testleri metin çıkarma, kategori ve kaynağa geri yazma davranışını doğrular.

## Güncel klasör düzeni

Geçişten sonra harita kapsamında 46 kaynak dosya var. Oyuncu karakteri ve Bekçi ayrı dosyalardadır.

```text
AGENTS.md                  # ~55 satır resepsiyonist
YAPI_RAPORU.md             # bu dosya: tablo indeksi + oda indeksi + revizyon planı
Level.md                   # seviye sözleşmesi (varsayılan okunmaz)
index.html
hex_core/
  package.blood data.blood grid.blood route.blood state.blood lib.blood tests.blood
  hex_core.dll hex_core.lib hex_core.h hex_core.wasm
src-tauri/src/
  lib.rs hex_core.rs main.rs
Src/
  Core/   App.ts World.ts Rules.ts Route.ts Audio.ts CoreBridge.ts Defaults.json
  Player/ Controller.ts Character.ts Keeper.ts Inventory.ts
  Rooms/  RoomCore.ts RoomGeometry.ts RoomModels.ts
          RoomsFoundation.ts RoomsChests.ts RoomsHazards.ts
          RoomsMechanisms.ts RoomsFinale.ts
  Story/  Director.ts Scenes.ts
  UI/     UI.ts Game.css
  Tools.ts
dev/
  araclar.mjs panel.mjs panel-ui.mjs prompt.mjs prompt.md testler.test.mjs
  game/ Dev.local.ts StoryScenes.local.ts StoryViewer.local.ts ModelViewer.local.ts
```

## Import ve export zinciri

Veri ve çağrı akışı

```text
hex_core (Blood) ← src-tauri (Rust ABI) ← Src/Core ← Src/{Player,Rooms,Story,UI} ← Src/Core/App.ts
```

- `Core/World.ts` yalnızca Blood verisini okur ve durum tutar; oda dosyalarına bağımlı değildir.
- Oda temaları `RoomCore.ts` sözleşmesini kullanır. Ortak model ve geometri yardımcıları `RoomModels.ts` ile `RoomGeometry.ts` içindedir. `RoomCore.ts` tema listelerini ilk oda sorgusunda bir araya getirir.
- `Core/App.ts` kompozisyon köküdür. Katmanlar App üzerinden çalışma nesnelerini alır ve App türünü `import type` ile kullanabilir.
- Her tema dosyası tek bir dışa aktarım yüzeyi sunar; `export *` ve yeniden dışa aktarma zinciri kullanılmaz.
- `dev/araclar.mjs duzelt` import yol doğruluğunu, `harita` erişilebilirliği denetler.

## Blood devri

| Sıra | Taşınacak kural | Hedef | Önce sabitlenecek test |
|---:|---|---|---|
| 1 | Statik oda, kapı, eşya, sabitler | `hex_core/data.blood` | `hex_core/tests.blood` graf ve veri denetimi |
| 2 | Kapı bayrağı, mühür, karantina geçişi | `hex_core/route.blood`, `state.blood` | geçiş/erişilebilirlik testleri |
| 3 | Eşya sayımı, çanta/sandık, kayıp eşya onarımı | `hex_core/state.blood` | eşya ve onarım testleri |
| 4 | Kayıt göçü ve doğrulama | `hex_core/state.blood` | sürüm dönüşümü testleri |

Her adımda önce Blood testi yazılır, sonra TS giriş noktası Blood'a bağlanır ve kullanılmayan TS uygulaması silinir. Tarayıcı önizlemesinin aynı akışı çalıştırdığı ayrıca denetlenir.

## Uygulama fazları

| Faz | İş | Doğrulama |
|---|---|---|
| 0 | `AGENTS.md` resepsiyonist, `YAPI_RAPORU.md`, 11 yorum satırı temizliği, `araclar.mjs` içine `harita` komutu | `node dev/araclar.mjs yorum --dry`, `npx tsc --noEmit` |
| 1 | Import/export sadeleştirme, sabitlerin `data.blood` tek kaynağına çekilmesi (davranış değişmez) | `npx tsc --noEmit`, `npm run build`, panel bağımlılık ağacı |
| 2 | `Src/` tema birleştirmeleri, `MODULES` kaydı ve `AGENTS.md` + oda indeksi güncellemesi | her birleştirme sonrası `tsc`, `build`, `core:build` |
| 3 | `dev/` araç birleştirmesi ve katalog kaynak kurallarının `prompt.mjs` içinde toplanması | `node --test dev/*.test.mjs`, CLI, panel ve 350 katalog kaydının karşılaştırması |
| 4 | Kural mantığının Blood'a kademeli devri, TS'in incelmesi | `npm run core:build`, `cargo test`, masaüstü + tarayıcı eşdeğerliği |
| 5 | Kılavuz yönlendirmesi ve ölü bağlantı denetimi | `harita --denetle`, tam doğrulama zinciri |

Faz 0 doğrulandı. Faz 1'de TypeScript, kayıt sürümü, çanta ve sandık kapasitesi ile mühür konumunu `hex_core/data.blood` üzerinden okuyor. Blood ve TypeScript sandık odalarını oda tablosundan, mühür anahtarlarını kural tablosundan türetiyor. Blood bu listeleri derleme sırasında üretir. `hex_core/package.blood` Windows DLL derlemesinde kullanılan Blood 0.0.26 sürümünü sabitler.

Faz 2 sonunda kaynak dosya sayısı 99’dan 54’e düştü. 37 oda beş tema dosyasından tek kayıt noktasına bağlandı.

Faz 3 tamamlandı. Araç, panel ve katalog birleşimlerinden sonra `harita` 46 kaynak dosyanın tamamını kılavuzlarda buldu. 350 katalog kaydının metni, kategorisi, kimliği, sırası ve kaynak konumları geçiş öncesi çıktıyla birebir eşleşti. Birleşik test dosyasının adı, mevcut `node --test dev/*.test.mjs` komutunu korumak için `testler.test.mjs` oldu.

Panelde **Proje → Harita**, CLI ile aynı `sourceMap` çıktısını gösterir. Pencerede kılavuz kapsamı, eksik dosya filtresi ve dosya veya sembol araması bulunur.

Faz 4 tamamlandı. Oda düzeni, rota, kayıt göçü ve eşya onarımı aynı Blood kaynağına bağlandı. Tarayıcı WebAssembly modülünü, Tauri açılış ve rota için Rust IPC üzerinden Windows DLL'sini kullanır. Canlı envanter ve kapı işlemleri iki istemcide de senkron WebAssembly çağrısıyla uygulanır. TypeScript kamera, animasyon, ses, temas ve karantina zamanlayıcısını yönetir. Oda senaryolarındaki şalter ve bulmaca tetikleyicileri tema modüllerinde durur.

### Faz 4 kural ve test sözleşmesi

| Kural | Beklenen davranış | Test yüzeyi |
|---|---|---|
| Oda düzeni ve rota | 37 odanın dizilişi sabittir. Eşya, doğru taraf, mühür, sapma ve geçici karantina ilk adımı etkiler. | Blood graf ve geçiş testleri, Rust FFI, Vite WebAssembly |
| Kapı ve karantina | Reddedilen kapı işlemi eşyayı korur. Geçerli açılış eşyayı en fazla bir kez tüketir. Karantina ödülü oda 22'de bir kez verilir ve dolu çantada zemine bırakılır. | Blood canlı işlem testleri |
| Çanta, sandık ve tezgâh | Köprü sandığa girmez. Takas iki yuvayı birlikte günceller. Tezgâh seçili uygun parçayı önce kullanır. Son mühür tek yük tüketir. | Blood canlı işlem testleri |
| Ölüm ve eşya kurtarma | Ulaşılabilen ve ziyaret edilmiş güvenli odalar arasından sandıklar öncelik alır. Taş ölümde dağıtılan eşyalara eklenmez. Eksik zorunlu eşyalar kayıt açılırken bir kez onarılır. | Blood kurtarma ve kayıt tekrar yükleme testleri |
| Kayıt uyumu | v3 ve v4 kayıtları v5'e taşınır. Geçersiz oda veya eksik bulmaca dizileri onarılır. Geçici karantina alanları kayda alınmaz. Büyük kayıt çıktısı iki hedefte de okunur. | Blood kayıt testleri, Rust FFI ve Vite taşıma testi |

Faz 5 tamamlandı. `harita --denetle` 46 kaynak dosyanın kılavuz yönlendirmesini ve 184 bağımlılık bağlantısını doğruladı. Oda indeksi 0–36 aralığını eksiksiz kapsıyor. `duzelt` değişiklik önermedi.

## Koruma kuralları

- Çizim döngüsü WebView'da kalır; açılışta tek IPC ile ızgara ve kayıt yüklenir, aynı anda tek rota isteği çalışır, eski rota sonucu uygulanmaz.
- Blood dışa açılan işlevlerde `@export` ve C uyumlu türler; Rust her çağrıdan sonra trap kodunu ve mesajını okur, bellek çağrılan tarafta kalır.
- `App.obstacles` referansı korunur; çarpışma kutuları dünya koordinatındadır, `RoomView` kapalı mekânda görüş dışı dekoru eler.
- Karantinanın geçici alanları kayda girmez; yeni kayıt alanı uyumsuz değişiklikte sürüm dönüşümü ister.
- `UI.ts` tek imleç durum makinesidir: `play` kipinde kilit yeniden denenir, `menu` ve `chest` kiplerinde bırakılır.
- Kaynak dosyalarda yorum yoktur; açıklama `AGENTS.md`, `Level.md` ve bu dosyadaki tablolardadır.
