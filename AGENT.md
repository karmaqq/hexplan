# Hexplan: Ajan Rehberi

37 altıgen odalı 3D bulmaca oyunu. Three.js + TypeScript + Vite; masaüstü paketi Tauri. Arayüz ve kod yorumları Türkçedir.
Depo: https://github.com/karmaqq/hexplan

## 1. Çalışma kuralları

**Bağlamı koru**
- Başlangıçta yalnız bu dosyayı oku. Projeyi "tanımak için" dosya açma, hepsini asla tek seferde okuma.
- Görevi aşağıdaki haritada bul, yalnız ilgili dosyaları aç. Gerektikçe genişlet.
- Büyük dosyada (`PlayerController`, `character`, `inventory`, `RoomBuilder`, `mechanics`, `interface`, `level.md`) önce sembolü ara, sonra ilgili aralığı oku.
- Okuma: `node_modules`, `dist`, `src-tauri/target`, `src-tauri/icons`, lock dosyaları kapsam dışıdır.

**Asla tahmin etme**
- Küçük değişiklikte bile, değiştireceğin kodu ve onu kullanan yerleri oku (sembol adını `src/` içinde ara).
- Dosyalara erişemiyorsan (sohbet penceresi), kod yazmadan önce gereken dosyaları haritadan seç ve kullanıcıdan adlarıyla iste. Görmediğin kodu uydurma.
- Değişikliği ilgili dosyanın üzerinde yap; paralel kopya ya da ikinci sürüm üretme. Çevredeki stile uy.
- Harita ile kod çelişirse kod doğrudur. Dosya ekler, silersen ya da sorumluluk taşırsan haritayı güncelle.

**Doğrula**
- `npx tsc --noEmit` ve `npm run build`. Geliştirme sunucusu: `npm run dev`.
- Otomatik test yoktur (`npm test` yer tutucudur); davranış tarayıcıda denenir. Çalıştıramadıysan bunu açıkça söyle.

## 2. Harita (`src/`)

**Çekirdek**
- `main.ts`: `App`'i başlatır.
- `core/App.ts`: renderer, sahne, ışıklar, sistemlerin kurulumu, kare döngüsü, otomatik kayıt, FPS.
- `core/world.ts`: `CONFIG` (ayarlar), `ROOM_DEFS`, `ROOM_FOCUS`, hex ızgara matematiği, `WorldState`, havuz ölçüleri.
- `core/level.ts`: `DOORS` tablosu (kapı ve bayrakların tek kaynağı), sapma numarası, `reachable`, fener kaidesi konumu. Three.js içermez.
- `core/GameState.ts`: kalıcı ilerleme, `ItemId`, yer eşyaları `SPAWNS`, kayıt ve sıfırlama.

**Dünya ve odalar**
- `world/RoomBuilder.ts`: zemin, duvar, sütun, tavan, kapı açıklığı, çarpışma; oda modülünü `rooms/index.ts` üzerinden yükler.
- `world/zones.ts`: odaya özel karartma ve sis (`setZone`, sis shader yaması); yalnız o altıgenin içinde etkili. Oda havası için genel ışık ya da `scene.fog` değiştirme.
- `world/doors.ts`: kayar panel kapı ve lazer geçidi.
- `rooms/types.ts`: oda sözleşmesi (`RoomRuntime`, `RoomModule`, `Box`, `RoomPlayerState`).
- `rooms/index.ts`: aktif oda modüllerinin tek kaydı. Oda ekle/sil yalnız burada.
- `rooms/shared.ts`: basit oda yardımcıları (`createIsolatedGroup`, `addBox`, `finalizeTheme`).
- `rooms/doorMath.ts`, `rooms/boxMath.ts`: kapı zamanlaması, döndürülmüş kutu çarpışması (saf).
- `rooms/room00Hub.ts`: merkez halka, fener kaidesi, ışınlanma panosu.
- `rooms/room01UvCode.ts`: UV ile görünen şifre panosu.
- `rooms/room02Sound.ts`: yankı pisti (eğil, yürü, koş, zıpla, düş, bekle), dalga zemini, merkez kaide, kulaklık ödülü. Yerleşim dosya başındaki `LAYOUT`'ta.
- `rooms/room03Dust.ts`: toz fırtınası, sessizlikte beliren iz.
- `rooms/room04Workshop.ts`: atölye ve tezgâh görselleri.
- `rooms/room05Frequency.ts`: kulaklıkla dinleme avı: takılı kulaklıkla (`game.headsetOn`) duvar/zemin izleri, iz -> pano -> şalter (E) üç aşaması, delikli zemin (`RoomModule.floor`). Yerleşim dosya başındaki `LAYOUT`'ta.
- `rooms/room05Decor.ts`: kazan dairesi dekoru, led ve lambalar. `rooms/room05Devices.ts`: şalter panosu, zemin kapağı ve sigorta bölmesi.
- `rooms/room06Drift.ts`: sapma bulmacası (3 kaide, `game.driftNodes`), dalga savurması ve portal ışınlaması. `room06Fx.ts`: kademeli sapma alanı, dalga, zerreler, cep evren küresi. `room06Anchors.ts`: kaideler. `room06Doors.ts`: oda içi 6 tabela, mor portallar, damarlar.
- `rooms/room07Scratch.ts`: tırmalama sesi, toz, pençe izleri, kazınmış kural, bekçinin notu.
- `rooms/roomChest.ts`: 8/12/14/18 ortak sandık odası; sandık arayüzü ve sürükle bırak `inventory.ts`.
- `ui/notice.ts`: kısa uyarı.
- `rooms/room31Poison.ts`: zehirli sera; botsuz geçilemez (sabitler `core/level.ts`).
- `rooms/room13_23Piranha.ts`: havuz, basamak taşları, korkuluk, balıklar.
- `rooms/room19Sky.ts`: açık tavanlı teras (ateş, yatak, teleskop, manzara). `room19Dome.ts`: gökyüzü ve dev petek shader'ı.
- `rooms/room20Keeper.ts`: kör bekçi yapay zekâsı, envanter taşı (E), enkaz duvarı, yakalama. `keeperCreature.ts`: yaratık modeli ve animasyonu.

**Mekanikler (genel, oda-bağımsız)**
- `mechanics/types.ts`: mekanik sözleşmesi ve bağlamı.
- `mechanics/lockSystem.ts`: kilitli/tek yön kapılar, bayraklı geçişler.
- `mechanics/electricShock.ts`: elektrik çarpması (kilit, titreme, akım, süre sonunda ölüm); odalar `RoomPlayerState.electrocute()` ile tetikler. Oyun içinde ışık ekleme ya da gizleme (shader derlemesi takılma yapar).
- `mechanics/dungeonDoor.ts`: tek taraftan açılan kanatlı kapılar, 7-20, 20-19, 19-7 (mantığı `lockSystem`).
- `mechanics/deathSystem.ts`: ölüm/yeniden doğma servisi ve yakalanma sahnesi (`RoomPlayerState.maul`). Oda kendi içinde `player.die()` ile tetikler.

**Oyuncu, arayüz, ses**
- `player/PlayerController.ts`: girdi, hareket, çarpışma, merdiven, kamera, nişan, UV ışığı, gürültü seviyesi.
- `player/movementRules.ts`: zıplama tamponu (saf).
- `world/ladders.ts`: merdivenin tamamı (tip, bulma, tırmanış yolu, görsel). Odalar `createLadder` ile kurar.
- `player/character.ts`: prosedürel karakter, animasyon, jestler, kulaklık takma jesti.
- `player/inventory.ts`: envanter (`ItemSystem`), al ve at, sandık, tezgâhta birleştirme, slot çubuğu (Q, 1-4, F).
- `items/items.ts`: toplanabilir eşya modelleri; `items/kit.ts` ortak parçalar; `items/uvLamp.ts` UV fener; `items/headset.ts` kulaklık modeli ve tak/çıkar.
- `ui/interface.ts`: sağ alt bilgi yazısı (`Hud`), geliştirici paneli (`GuiPanel`, lil-gui), ışınlanma panosu dokusu.
- `ui/settings.ts`: oyuncunun ESC menüsünde göreceği ayarların tek tanımı (`SETTING_GROUPS`) ve oyuncu seçimlerinin kaydı.
- `ui/pauseMenu.ts`: ESC menüsü ve `installPauseGate` (menü açıkken oyun tuşlarını yutar).
- `ui/prompt.ts`: "Ad (E)" etkileşim yazısı.
- `ui/cursor.ts`: imleç kilidinin ve oyun/sandık/menü kipinin tek sahibi (`cursorMode`, `setMenuOpen`, `setChestOpen`, `initCursor`). Başka hiçbir dosya `requestPointerLock`/`exitPointerLock` çağırmaz.
- `ui/crosshair.ts`: nişan şeklinin tek kaynağı (oyun nişanı ve önizleme ikisi de kullanır). `ui/preview.ts`: Arayüz sekmesinin sol sütunu (ad çubuğu, canlı karakter, nişan önizlemesi).
- `audio/SoundBank.ts`: seslerin sentez tarifleri (ses dosyası yoktur). `audio/SoundSystem.ts`: çalma, karışım, yankı.

**Kök**
- `index.html`: sağ alt bilgi iskeleti (`#dev-info`), ESC menüsü CSS'i, tuş yardımı.
- `vite.config.ts`, `tsconfig.json`, `package.json`: derleme ve komutlar.
- `src-tauri/`: masaüstü kabuğu. `kur.mjs`: ilk kurulum betiği.
- `level.md`: tek tasarım belgesi (kurallar, eşyalar, rota, odalar). "Boş" odadaki ve "yok" işaretli özellikler kodda değildir.

## 3. Görevden dosyaya

| Görev | Bak |
|---|---|
| Oda ekleme | `rooms/roomXX*.ts` (RoomModule export) + `rooms/index.ts` kaydı. `ROOM_DEFS`/`ROOM_FOCUS` oda verisi içindir; kurulum modülden gelir. |
| Oda silme | `rooms/index.ts` kaydını kaldır (dosya kalabilir/istenirse silinebilir). |
| Kapı, bağlantı | `core/level.ts`, `core/world.ts` (`EDGE_MODES`), `level.md` |
| Kilit koşulu | `core/level.ts`, `mechanics/lockSystem.ts` (`RULES`) |
| Eşya | `core/GameState.ts`, `items/*`, `player/inventory.ts`, `PlayerController.holdStyle` |
| Hareket, kamera | `PlayerController.ts`, `movementRules.ts`, `CONFIG.player` |
| Merdiven | `world/ladders.ts`, odanın `ladders` dizisi, `character.ts` (`applyLadder`, `applyLadderTop`) |
| Animasyon, jest | `character.ts`, `SoundSystem.action` |
| Ses | `SoundBank.ts`, `SoundSystem.ts`, `CONFIG.audio` |
| Geliştirici paneli, sağ alt bilgi | `ui/interface.ts`, `index.html`, `core/world.ts` |
| ESC menüsü, oyuncu ayarları | `ui/pauseMenu.ts`, `ui/settings.ts`, `ui/preview.ts`, `core/App.ts` (`setPaused`) |
| İmleç, ESC, sandık imleci | `ui/cursor.ts` (kip), `ui/pauseMenu.ts` (ESC tuşu), `player/inventory.ts` (sandık E) |
| Tuş | `PlayerController`, `inventory`, `mechanics`, `doors`, `SoundSystem` dinleyicileri ve `index.html` `#help` |
| Ölüm / yeniden doğma | `mechanics/deathSystem.ts` (genel servis), oda içinden `player.die()` çağrısı |

## 4. Sessizce bozulan bağlantılar

- **Tanımlı olmak çalışmak değildir.** Bir mekanik `App.ts` içinde kurulup güncellenmiyorsa etkisizdir. Bir oda `rooms/index.ts` kaydında yoksa o oda boşaltılmış sayılır (geometri kurulmaz); oda dosyası tek başına yetmez.
- `level.ts` içindeki her kapı bayrağının `mechanics/lockSystem.ts` `RULES` girdisi olmalıdır; yoksa açılışta hata verir.
- Oda grubu oda merkezine konur (içi yerel koordinat), `obstacles` kutuları ise dünya koordinatındadır. `rot` taşıyan kutunun `x/z/w/d` değerleri kendi döndürülmüş eksenindedir (`boxMath.ts`).
- Tırmanma yalnız odanın `ladders` dizisindeki merdivenlerden yapılır (önünde Boşluk, W çıkar, S iner; tepede merdiven ağzında S); kutu kenarına tırmanılmaz, asılınmaz. Kapalı merdivende `active: false` olur.
- Odanın etkileşim yazısı `RoomRuntime.prompt()` ile verilir.
- `RoomModule.openSky` tavanı kaldırır ve dış kenarları korkuluk yapar (yankı listesi: `SoundSystem` `OPEN_SKY`); `unlitCeiling` tavan ışık halkasını kurmaz.
- `lockSystem` kuralında `manual` varsa kapı E ile açılmaz; bayrağı oda `game.openLocks`'a yazar.
- `RoomPlayerState.hold()` envanter dışı nesneyi ele verir; `game.selected = -1` yapılmalıdır. `rest()` oyuncuyu yatırır (kamera göğe bakar).
- `Box.pit` > 0 zeminde boşluktur (zemin deliği `RoomModule.floor` ile). Düzenek başında `RoomPlayerState.station` + `act` birlikte kullanılır. `game.selected === -1` eller boş demektir.
- Boşluk basılı tutulunca zıplama yinelenir. Eğikken Boşluk alçak ve sessiz zıplamadır (gürültü ve darbe üretmez).
- Eğilme yalnız C iledir; tavan altında eğik kalınır.
- `RoomBuilder` üretici sonucundan yalnız `group`, `obstacles`, `update`, `dispose` kullanır; `focus` ve `surface` okunmaz.
- `PlayerController` engel dizisini referansla tutar ve `App.obstacles` her karede doldurulur. `setObstacles`'a kopya verilirse kilit engelleri oyuncuya ulaşmaz.
- Ölüm genel servistir (`mechanics/deathSystem.ts`); odalar `RoomPlayerState.die()` çağırır, ölüm mantığını kendi içinde tutmaz.
- Sahne nesnesi adları sözleşmedir: `reward-headset` (room02, inventory), `teleport-board` (hub, PlayerController).
- Oda 5'teki sigorta `SPAWNS`'tan gelir ama `inventory.ts` `update` içinde `game.listenSolved` olmadan gizli kalır; kapak yeri (`LAYOUT.kapak`) ile `SPAWNS` konumu (0, -3) aynı olmalı.
- Havuz odaları `POOL_ROOMS` ile belirlenir (zemin ve fizik); eşya atma `poolStones` kullanır.
- Kayda eklenen alan `fresh()` içine yazılır; uyumsuz değişiklikte `VERSION` artırılır. Var olan kayıt kendi `pickups` listesini korur, `SPAWNS`'a eklenen eşya o kayıtta görünmez.
- Kayıtlı panel ayarları `CONFIG`'i ezer. `applyStoredWorldSizes` değerleri Türkçe kontrol etiketiyle okur; etiket değişirse kayıtlı ölçü okunmaz.
- `CONFIG` içindeki her değer kodda okunur ve panelde vardır; tek istisna `debug.freeCam` (okunmaz, panelde "etkisiz" yazar) ve `debug.devPanel` (panelin kendisini gizler, bilerek panelde yok). Yeni `CONFIG` anahtarı eklenince `GuiPanel` içine de kontrolünü ekle; yoksa panelden düzenlenemez.
- Her ayar uygulaması `App.applyConfig()` üzerinden geçer (pozlama, çözünürlük, gölge, görüş açısı, ışık, sis, yardım yazısı, nişan). Yeni bir görüntü ayarı için ayrı uygulama yolu yazma, buraya ekle.
- Dünya geometrisini değiştiren `CONFIG.world` anahtarları `WORLD_BUILD_KEYS` listesindedir; yeni biri eklenirse buraya da yaz, yoksa sıfırlama dünyayı yeniden kurmaz.
- Üç ayrı kayıt vardır ve birbirine dokunmaz: oyun ilerlemesi (`hexplan-save`), geliştirici paneli (`hexplan-gui`), oyuncu seçimleri (`hexplan-settings`). Öncelik: kod varsayılanı < panel kaydı < oyuncu seçimi. Ölüm, çıkış, otomatik kayıt ve oyunu sıfırlama ayar kayıtlarını silmez.
- "Varsayılana dön" (ESC menüsü ve panel) `App.resetSettings()` çağırır: `DEFAULT_CONFIG`'e döner, `hexplan-settings` ve `hexplan-gui` silinir, ilerleme korunur. `DEFAULT_CONFIG` modül yüklenirken alınır; `CONFIG`'i yükleme sırasında elle değiştirme.
- **İmleç kipi üçtür:** oyun (kilitli), sandık (serbest, oyun sürer), menü (serbest, oyun durur). Kilit kaybında menü açılması yalnız pencere odaktayken olur; Alt-Tab oyunu durdurmaz ve menüyü açmaz, kilit sonraki tık/tuşla geri alınır. ESC'nin hem tuş hem kilit olayı olarak gelmesi `cursorExitAge()` ile tek sayılır.
- Sandık otomatik açılmaz: menzilde "Sandık (E)" yazısı çıkar, E açar ve kapatır, menzilden çıkınca, oda değişince ya da yakalanınca kapanır. Sandık açıkken imleç serbesttir (`setChestOpen`).
- Geliştirici paneli (lil-gui) yalnız ESC menüsü açıkken görünür (`body.menu-open`).
- ESC menüsü sabit boyutludur (`.pause-panel` yükseklik kilitli); sayfa uzunsa yalnız içerik kayar. Arayüz sekmesi ilk sekmedir; karakter adı ve renkleri `CONFIG.player` üzerinden `App.applyConfig` ile modeli yeniler.
- ESC menüsü oyunu durdurur: `App.setPaused` benzetimi, oyun saatini ve sesi durdurur, çizim sürer. Menü açıkken oyun tuşları `installPauseGate` ile yutulur; `main.ts` içinde `new App()` öncesinde kurulur, sırası bozulmasın. Menüye geliştirici aracı koyma; onlar lil-gui panelindedir.
- Oda adı, kapı sayısı ve FPS yalnız sağ alttaki düz metindedir ve Debug ayarlarından kapanır. Oyuncuya oda adı, ışınlanma panosu ve etiketleri göstermemek için yayında `debug.showRoomInfo`, `debug.showFps`, `debug.teleport`, `debug.devPanel`, `world.showLabels` kapatılır.