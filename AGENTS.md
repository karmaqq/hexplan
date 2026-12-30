# Hexplan — Ajan Resepsiyonu

37 odalı 3D bulmaca. Veri ve kurallar Blood (`hex_core/`), C ABI ve IPC Rust (`src-tauri/`), çizim ve etkileşim TypeScript (`Src/`). Giriş: `index.html` → `Src/Core/App.ts`.

## Protokol

1. Sorununu yalnızca aşağıdaki tablodan eşleştir; başka klasör tarama, toplu dosya okuma, tahmini arama yapma.
2. Sembolü `rg -n "<sembol>" <dosya>` ile bul, yalnızca o aralığı oku. Sembol bilinmiyorsa `rg -n "^export " <dosya>`.
3. Okuma sırası: `hex_core/data.blood` → `hex_core/*.blood` → `Src/` → `src-tauri/src/`. Kural Blood'da, sunum TS'te.
4. Kaynağa yorum ekleme. Değişikliği tek giriş noktasında yap, çağrısız taslağı sil.
5. Okuma dışı: `node_modules`, `dist`, `src-tauri/target`, `src-tauri/icons`, `src-tauri/gen`, `*.lock`, `hex_core/*.dll|lib|h`, `dev/prompt.md`, `Level.md`, `YAPI_RAPORU.md` (satır hedefi verilmedikçe).
6. Seviye sözleşmesi `Level.md`, oyun metinleri `dev/prompt.md`, oda indeksi ve modülerlik planı `YAPI_RAPORU.md`; bunları yalnızca ilgili satır için `rg -n` ile sorgula.

## Yönlendirme

| İş / belirti | Dosya | Sembol / anahtar |
|---|---|---|
| Oda, kapı, eşya, kural verisi | `hex_core/data.blood` | `ROOM_DEFS_JSON`, `DOORS_TABLE`, `RULES_JSON`, `SPAWNS_JSON`, `BRIDGE_COST_JSON`, `VERSION` |
| Hex ızgara, kenarlar, kapı ayrıştırma | `hex_core/grid.blood` | `world_layout`, `parse_door`, `doors`, `reachable`, `create_all_edges` |
| Hedef ve ilk kapı kararı | `hex_core/route.blood` | `goal`, `next_room`, `passable`, `exits_for`, `need_room` |
| Başlangıç durumu, kayıt göçü, eşya onarımı | `hex_core/state.blood` | `fresh`, `load_state`, `overlay`, `fit_storage`, `respawn`, `restore_lost` |
| Blood C ABI uçları, graf testleri, paket | `hex_core/lib.blood`, `hex_core/tests.blood`, `hex_core/package.blood` | `hex_core_bootstrap`, `hex_core_route`, `OpenDoorGraph` |
| Rust FFI, trap, IPC, izinler | `src-tauri/src/hex_core.rs`, `src-tauri/src/lib.rs`, `src-tauri/build.rs`, `src-tauri/capabilities/default.json` | `hex_core_bootstrap`, `hex_core_route` |
| Açılış, ana döngü, yapılandırma | `Src/Core/App.ts` | `applyConfig`, `WORLD_BUILD_KEYS` |
| Dünya durumu, kapı tablosu, sabitler | `Src/Core/World.ts`, `Src/Core/Defaults.json` | `DOORS`, `CONFIG`, `CHEST_ROOMS`, `BAG_SIZE`, `game` |
| Web ↔ Blood köprüsü | `Src/Core/CoreBridge.ts` | `coreCall`, `coreData`, `coreNumber`, `hasCore` |
| Kapı bayrağı, kilit, tehlike, ölüm | `Src/Core/Rules.ts` | `createLockSystem`, `createDeathSystem`, `manual` |
| Rota okları ve hologram | `Src/Core/Route.ts` | `routeReader`, `createHologram` |
| Ses tarifleri, uzamsal ses, oynatma | `Src/Core/Audio.ts` | `SoundSystem`, `SpatialAudio`, `RECIPES` |
| Envanter, çanta, sandık, mühür | `Src/Player/Inventory.ts` | `ItemSystem`, `createItemModel`, `lightSurfaces`, `prismHeart` |
| Girdi, hareket, kamera | `Src/Player/Controller.ts` | `PlayerController`, `matchesAction` |
| Oyuncu karakteri | `Src/Player/Character.ts` | `CharacterModel` |
| Bekçi | `Src/Player/Keeper.ts` | `createKeeper`, `KeeperPose` |
| Oda kaydı, kurulum, etkileşim | `Src/Rooms/RoomCore.ts` | `getRoomModule`, `RoomModule`, `RoomRuntime`, `createUse` |
| Oda geometrisi, çarpışma, görünürlük, modeller | `Src/Rooms/RoomGeometry.ts`, `Src/Rooms/RoomModels.ts` | `RoomView`, `ConvexCollider`, `createFrequencyDoor` |
| Belirli bir oda (0–36) | `YAPI_RAPORU.md` → **Oda indeksi** | oda numarasından dosyaya tek satır |
| İmleç, ESC, menü, HUD | `Src/UI/UI.ts`, `Src/UI/Game.css` | `cursorMode`, `PromptView`, `PauseMenu` |
| Hikâye ve sinematik | `Src/Story/Director.ts`, `Src/Story/Scenes.ts` | `Director`, `Intro`, `playFinale`, `LESSONS`, `OutcomeCamera` |
| Araç komutları, terminal, dosya planları | `dev/araclar.mjs` | `COMMANDS`, `ALIASES`, `harita`, `yorum`, `duzelt` |
| Panel ve bağımlılık ağacı | `dev/panel.mjs`, `dev/panel-ui.mjs` | `runPanel`, `dependencyTree`, `PANEL_HTML`, `createDependencyView` |
| Metin kataloğu ve araç testleri | `dev/prompt.mjs`, `dev/testler.test.mjs` | `sourceRules`, `listPrompts`, `syncPrompts`, `editPrompt` |
| Oyun içi geliştirme araçları | `dev/game/Dev.local.ts`, `dev/game/StoryScenes.local.ts`, `dev/game/StoryViewer.local.ts`, `dev/game/ModelViewer.local.ts` | `#local-tools` |

## Doğrulama

`hex_core/package.blood` ile sabitlenen Blood 0.0.26 sürümünü kullan. Windows'ta LLVM ve MSVC gereksinimleri için [Blood Windows kılavuzuna](https://github.com/anomalyco/blood/blob/v0.0.26/docs/windows-bootstrap.md) bak.

`npm run core:build` · `cargo test --manifest-path src-tauri/Cargo.toml` · `npx tsc --noEmit` · `npm run build`

Geliştirme araçları için `node --test dev/*.test.mjs` ve `node dev/araclar.mjs harita` komutlarını çalıştır.
