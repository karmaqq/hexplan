# Hexplan — Ajan Resepsiyonu

37 odalı 3D bulmaca. Veri ve kurallar Blood (`hex_core/`), C ABI ve IPC Rust (`src-tauri/`), çizim ve etkileşim TypeScript (`Src/`). Giriş: `index.html` → `Src/Core/App.ts`.

## Protokol

Arşivden çalışıyorsan ve kökte `tarif.md` varsa önce onu oku: o dosya paylaşılan zip’in tarifidir (istek, hedef satırlar, bağımlılık zinciri, zip dışında kalanlar) ve başlangıç noktasıdır.

1. Sorununu yalnızca aşağıdaki tablodan eşleştir; başka klasör tarama, toplu dosya okuma, tahmini arama yapma.
2. Sembolü `rg -n "<sembol>" <dosya>` ile bul, yalnızca o aralığı oku. Sembol bilinmiyorsa `rg -n "^export " <dosya>`.
3. Okuma sırası: `hex_core/data.blood` → `hex_core/*.blood` → `Src/` → `src-tauri/src/`. Kural Blood'da, sunum TS'te.
4. Kaynağa yorum ekleme. Değişikliği tek giriş noktasında yap, çağrısız taslağı sil.
5. Okuma dışı: `node_modules`, `dist`, `src-tauri/target`, `src-tauri/icons`, `src-tauri/gen`, `*.lock`, `hex_core/*.dll|lib|h|wasm`, `dev/prompt.md`, `Level.md`, `YAPI_RAPORU.md` (satır hedefi verilmedikçe).
6. Bu çalışma ağacında güncel yol haritası `plan.md`, oda yönlendirmesi aşağıdaki **Oda indeksi** bölümündedir. Arşivde varsa `Level.md`, `dev/prompt.md` ve `YAPI_RAPORU.md` dosyalarını ilgili satır için `rg -n` ile sorgula.

## Yönlendirme

| İş / belirti | Dosya | Sembol / anahtar |
|---|---|---|
| Oda, kapı, eşya, kural verisi | `hex_core/data.blood` | `ROOM_DEFS_JSON`, `DOORS_TABLE`, `RULES_JSON`, `SPAWNS_JSON`, `BRIDGE_COST_JSON`, `VERSION` |
| Hex ızgara, kenarlar, kapı ayrıştırma | `hex_core/grid.blood` | `world_layout`, `parse_door`, `doors`, `reachable`, `create_all_edges` |
| Hedef ve ilk kapı kararı | `hex_core/route.blood` | `goal`, `next_room`, `passable`, `exits_for`, `need_room` |
| Başlangıç, kayıt, envanter, kilit işlemi, eşya kurtarma | `hex_core/state.blood` | `fresh`, `load_state`, `normalize_progress`, `fit_storage`, `restore_lost`, `inventory_action`, `recovery_rooms` |
| Blood C ABI uçları, graf ve kural testleri, paket | `hex_core/lib.blood`, `hex_core/tests.blood`, `hex_core/package.blood` | `hex_core_bootstrap`, `hex_core_route`, `hex_core_inventory`, `hex_core_rooms`, `OpenDoorGraph` |
| Rust FFI, trap, IPC, izinler | `src-tauri/src/hex_core.rs`, `src-tauri/src/lib.rs`, `src-tauri/src/main.rs`, `src-tauri/build.rs`, `src-tauri/capabilities/default.json` | `hex_core_bootstrap`, `hex_core_route` |
| Açılış, ana döngü, yapılandırma | `index.html`, `Src/Core/App.ts` | `applyConfig`, `WORLD_BUILD_KEYS` |
| Dünya durumu, kapı tablosu, sabitler | `Src/Core/World.ts`, `Src/Core/Defaults.json` | `DOORS`, `CONFIG`, `CHEST_ROOMS`, `BAG_SIZE`, `game` |
| Rota okları ve hologram | `Src/Core/Route.ts` | `routeReader`, `createHologram` |
| Vite WebAssembly ve Tauri IPC köprüsü | `Src/Core/CoreBridge.ts` | `prepareCore`, `bootstrapCore`, `routeCore`, `coreInventory`, `coreRooms` |
| Kapı bayrağı, kilit, tehlike, ölüm | `Src/Core/Rules.ts` | `createLockSystem`, `createDeathSystem`, `manual` |
| Ses tarifleri, uzamsal ses, oynatma | `Src/Core/Audio.ts` | `SoundSystem`, `SpatialAudio`, `RECIPES` |
| Envanter, çanta, sandık, mühür | `Src/Player/Inventory.ts` | `ItemSystem`, `createItemModel`, `lightSurfaces`, `prismHeart` |
| Girdi, hareket, kamera | `Src/Player/Controller.ts` | `PlayerController`, `matchesAction` |
| Oyuncu karakteri | `Src/Player/Character.ts` | `CharacterModel` |
| Bekçi | `Src/Player/Keeper.ts` | `createKeeper`, `KeeperPose` |
| Oda kaydı, kurulum, etkileşim | `Src/Rooms/RoomCore.ts` | `getRoomModule`, `RoomModule`, `RoomRuntime`, `createUse` |
| Oda geometrisi, çarpışma, görünürlük, modeller | `Src/Rooms/RoomGeometry.ts`, `Src/Rooms/RoomModels.ts` | `RoomView`, `ConvexCollider`, `createFrequencyDoor` |
| Belirli bir oda (0–36) | Aşağıdaki **Oda indeksi** | oda numarasından dosya ve sembole tek satır |
| Kapsül modeli, başlangıç, yörünge ve dönüş | `Src/Story/Director.ts`, `Src/Story/Scenes.ts`, `Src/Rooms/RoomsFoundation.ts`, `Src/Rooms/RoomsHazards.ts` | `buildCapsule`, `CAPSULE_HATCH_YAW`, `Intro`, `playFinale`, `buildHubRoom`, `earthCenter` |
| Anomali ve portal geçişi | `Src/Rooms/RoomsFoundation.ts`, `Src/Rooms/RoomsFinale.ts`, `Src/Core/App.ts`, `Src/Core/World.ts` | `createDoorLinks`, `riftSurface`, `riftRoom`, `riftEntry`, `crossRift`, `sessionVisited` |
| İmleç, ESC, menü, HUD | `Src/UI/UI.ts`, `Src/UI/Game.css` | `cursorMode`, `PromptView`, `PauseMenu` |
| Saha defteri, keşfedilen hedefler ve eşya kayıtları | `Src/UI/Journal.ts` | `JournalView`, `entries` |
| Hikâye ve sinematik | `Src/Story/Director.ts`, `Src/Story/Scenes.ts` | `Director`, `Intro`, `playFinale`, `LESSONS`, `OutcomeCamera` |
| Çekirdek ve ayna hizalama vuruşları | `Src/Story/Records.ts` | `ALIGNMENT_BEATS` |
| Araç komutları, terminal, dosya planları | `dev/araclar.mjs` | `COMMANDS`, `ALIASES`, `harita`, `yorum`, `duzelt` |
| Panel, harita ve bağımlılık ağacı | `dev/panel.mjs`, `dev/panel-ui.mjs`, `dev/araclar.mjs` | `runPanel`, `sourceMap`, `refreshSourceMap`, `dependencyTree`, `createDependencyView` |
| Zip arşivi, dosya seçimi, arama ve token hesabı | `dev/zip.mjs`, `dev/zip-ui.mjs` | `catalog`, `search`, `writeZip`, `openZip` |
| Sembol sözlüğü, `tarif.md`, kod önizlemesi | `dev/sozluk.mjs` | `dictionary`, `matchSymbols`, `symbolDetail`, `recipe` |
| Metin kataloğu ve araç testleri | `dev/prompt.mjs`, `dev/testler.test.mjs` | `sourceRules`, `listPrompts`, `syncPrompts`, `editPrompt` |
| Oyun içi geliştirme araçları | `Src/Tools.ts`, `dev/game/Dev.local.ts`, `dev/game/StoryScenes.local.ts`, `dev/game/StoryViewer.local.ts`, `dev/game/ModelViewer.local.ts` | `#local-tools` |

## Oda indeksi

| Oda | Dosya | Sembol |
|---|---|---|
| 0 | `Src/Rooms/RoomsFoundation.ts` | `buildHubRoom` |
| 1 | `Src/Rooms/RoomsFoundation.ts` | `buildRoom01Uv` |
| 2 | `Src/Rooms/RoomsFoundation.ts` | `buildRoom02` |
| 3 | `Src/Rooms/RoomsFoundation.ts` | `buildRoom03Dust` |
| 4 | `Src/Rooms/RoomsFoundation.ts` | `buildRoom04Workshop` |
| 5 | `Src/Rooms/RoomsFoundation.ts` | `room05` |
| 6 | `Src/Rooms/RoomsFoundation.ts` | `createDoorLinks` |
| 7 | `Src/Rooms/RoomsFoundation.ts` | `buildRoom07` |
| 8 | `Src/Rooms/RoomsChests.ts` | `buildChestRoom` |
| 9 | `Src/Rooms/RoomsHazards.ts` | `buildQuarantineRoom` |
| 10 | `Src/Rooms/RoomsHazards.ts` | `buildPressureRoom` |
| 11 | `Src/Rooms/RoomsHazards.ts` | `room11` |
| 12 | `Src/Rooms/RoomsChests.ts` | `buildChestRoom` |
| 13 | `Src/Rooms/RoomsHazards.ts` | `buildPiranhaPool` |
| 14 | `Src/Rooms/RoomsChests.ts` | `buildChestRoom` |
| 15 | `Src/Rooms/RoomsFinale.ts` | `make(15` |
| 16 | `Src/Rooms/RoomsFinale.ts` | `make(16` |
| 17 | `Src/Rooms/RoomsFinale.ts` | `make(17` |
| 18 | `Src/Rooms/RoomsChests.ts` | `buildChestRoom` |
| 19 | `Src/Rooms/RoomsHazards.ts` | `buildRoom19` |
| 20 | `Src/Rooms/RoomsHazards.ts` | `buildRoom20` |
| 21 | `Src/Rooms/RoomsHazards.ts` | `room21` |
| 22 | `Src/Rooms/RoomsHazards.ts` | `buildSealArchive` |
| 23 | `Src/Rooms/RoomsHazards.ts` | `buildValveBridge` |
| 24 | `Src/Rooms/RoomsMechanisms.ts` | `noiseRoom` |
| 25 | `Src/Rooms/RoomsMechanisms.ts` | `pressRoom` |
| 26 | `Src/Rooms/RoomsFinale.ts` | `shadowRoom` |
| 27 | `Src/Rooms/RoomsMechanisms.ts` | `invertedRoom` |
| 28 | `Src/Rooms/RoomsFinale.ts` | `make(28` |
| 29 | `Src/Rooms/RoomsMechanisms.ts` | `maintenanceLocker` |
| 30 | `Src/Rooms/RoomsFinale.ts` | `firstLine` |
| 31 | `Src/Rooms/RoomsFinale.ts` | `room31` |
| 32 | `Src/Rooms/RoomsFinale.ts` | `lightPocket` |
| 33 | `Src/Rooms/RoomsFinale.ts` | `secondLine` |
| 34 | `Src/Rooms/RoomsFinale.ts` | `terminal` |
| 35 | `Src/Rooms/RoomsFinale.ts` | `riftRoom` |
| 36 | `Src/Rooms/RoomsFinale.ts` | `make(36` |

## Doğrulama

`hex_core/package.blood` ile sabitlenen Blood 0.0.26 sürümünü kullan. `core:build` DLL ve WebAssembly çıktısını üretir. LLVM araçlarına `wasm-ld` dahildir. Windows gereksinimleri için [Blood Windows kılavuzuna](https://github.com/anomalyco/blood/blob/v0.0.26/docs/windows-bootstrap.md) bak.

`npm run core:build` · `cargo test --manifest-path src-tauri/Cargo.toml` · `npx tsc --noEmit` · `npm run build`

Geliştirme araçları için `node --test dev/*.test.mjs` ve `node dev/araclar.mjs harita --denetle` komutlarını çalıştır.
