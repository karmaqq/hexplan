# Hexplan çalışma rehberi

Hexplan, Türkçe arayüzü olan 37 odalı bir 3D bulmaca oyunudur. Oda, eşya, kapı ve ilerleme sözleşmeleri [Level.md](Level.md) içindedir.

## Katmanlar

| Katman | Sorumluluk |
|---|---|
| Blood 0.0.26, `hex_core/` | Oyun verileri, hex ızgarası, rota kararı, başlangıç durumu ve kayıt dönüşümleri. Yeni saf oyun kuralları burada uygulanır. |
| Rust ve Tauri, `src-tauri/` | Blood C ABI, IPC, pencere, yerel işletim sistemi ve Windows paketi. Oyun kuralları Blood'da tanımlanır. |
| TypeScript ve Three.js, `Src/` | Çizim, sahne, fizik ve kamera, animasyon, ses sentezi, klavye/fare, Türkçe arayüz ve tarayıcı önizlemesi. |

Canlı envanter, kilit etkileşimi, ölüm, karantina, oda bulmacaları ve kayıt yazma mevcut TypeScript girişlerinden çalışır. Bunları taşırken önce davranışı sabitleyen test yaz, sonra gerçek giriş noktasını Blood'a bağla ve kullanılmayan uygulamayı kaldır. Tarayıcı önizlemesinin aynı akışı çalıştırdığını ayrıca denetle.

## Çalışma sırası

1. Görevi aşağıdaki tablodan bul. Büyük dosyada önce `rg -n` ile sembolü ara, ilgili aralığı ve çağıranları oku. `Src/` dosyalarını topluca açma. `node_modules`, `dist`, `src-tauri/target`, `src-tauri/icons` ve lock dosyaları kaynak incelemesi dışında kalır.
2. Blood için `~/.config/opencode/skills/blood/SKILL.md` oku. Yardımcı yazmadan önce `blood pkg search <konu>` ve `blood map --sig <sembol>` çalıştır. Sürüm 0.0.26'dır. Blood komutlarını art arda çalıştır.
3. Değişikliği mevcut giriş noktasında yap. Kullanılan yardımcıları birleştir, çağrısız taslakları kaldır. Kaynak dosyalarına yorum ekleme. Oyun kuralı değişirse `Level.md`, sorumluluk değişirse bu rehber güncellenir.
4. Yol, kilit, eşya veya kayıt değişikliğinde `Level.md` denetimlerini çalıştır. Graf testi fiziksel geçişleri ve oyun içi süreleri tek başına kapsamaz.

## Dosya tarifleri

| İş | Giriş noktası |
|---|---|
| Oda, geçit ve eşya verisi | `hex_core/data.blood` içindeki `ROOM_DEFS_JSON`, `DOORS_TABLE`, `RULES_JSON`, `SPAWNS_JSON` ve `BRIDGE_COST_JSON`. Oda kimliği, kapı yönü ve bayrakları `Level.md` ile eşleşir. |
| Izgara ve rota | `hex_core/grid.blood` komşuları ve kenarları, `route.blood` hedefi ve ilk kapıyı hesaplar. `Core/Route.ts` okları çizer ve önizleme rotasını yürütür. |
| Kayıt | `hex_core/state.blood` başlangıç durumunu, v3/v4 → v5 dönüşümünü ve eşya onarımını yürütür. `Core/World.ts` yerel depoya erişir ve v5 kaydı yazar. `hexplan-save`, `hexplan-settings` ve JSON alan adları uyumluluk sözleşmesidir. |
| C ABI ve IPC | `hex_core/lib.blood` açılış ve rota uçlarını dışa açar. `src-tauri/src/hex_core.rs` yabancı iş parçacığını kaydeder, trap'i denetler ve sonucu IPC'ye verir. Komut kaydı `src/lib.rs`, izinler `build.rs` ve `capabilities/default.json` içindedir. Web çağrıları `Core/CoreBridge.ts` üzerinden geçer. |
| Açılış ve çizim | `Core/App.ts` dünyayı kurar ve yükleme bitince döngüyü otomatik başlatır. `Rooms/RoomView.ts` oda görünürlüğünü, `RoomBuilder.ts` sahne ve çarpışmayı yönetir. |
| Yeni oda ve düzenek | `Rooms/RoomXX.ts` içinde `RoomModule` ve `RoomRuntime` kullan. Odayı `RoomBuilder.MODULES` listesine ekle. Etkileşimler `RoomKit.createUse`, uyarılar `prompt()`, merdivenler `ladders` üzerinden bağlanır. |
| Kapı ve eşya etkileşimi | `Core/Doors.ts`, `Player/Inventory.ts`, `Player/Seal.ts`, `Rooms/Room08_12_14_18.ts`. Her kapı bayrağının kuralı bulunur. `manual` bayraklarını oda değiştirir. İki çanta yuvası ve dört ortak sandık gözü korunur. |
| Klavye, fare ve arayüz | `Core/Bindings.ts`, `Player/PlayerController.ts`, `UI/Hud.ts`, `UI/Menu.ts`. `Hud.ts` tek imleç durum makinesidir: `play` kipinde kilit sürekli yeniden denenir, `menu` ve `chest` kiplerinde kilit bırakılır. ESC menüyü yönetir ve açık sandığı önce kapatır; menüden veya sandıktan dönüşte tıklama gerekmeden kilitlenir. Tauri `center_cursor`, kilit kalkınca ve odak geri gelince imleci pencerenin iç alanında ortalar. |
| Tehlike ve hikâye | `Core/Hazards.ts` ölüm ve yeniden doğmayı, `Room09.ts` karantina sayacını yönetir. Oda olayları `player.die(neden)` çağırır. `Story/` sinematikleri ve kamera geçişlerini yürütür. |
| Ayar ve ses | `Core/Defaults.json` varsayılanları, `App.applyConfig()` uygulamayı, `WORLD_BUILD_KEYS` dünya yenilemesini tanımlar. `SoundBank.ts`, `SoundSystem.ts`, `SpatialAudio.ts` ses katmanıdır. |
| Yerel araçlar | `dev/araclar.mjs` derleme ve önizleme, `dev/panel.mjs` proje durumu, `dev/panel-ui.mjs` panel arayüzüdür. `dev/prompt.mjs` oyun metinlerini `dev/prompt.md` ile eşitler. Oyun içi araçlar `dev/game/` altındadır ve oyuna yalnız `#local-tools` girişinden (`dev/game/Dev.local.ts`) bağlanır. `*.local.ts` geliştirme araçları yayın derlemesinin dışındadır. Panel kapı ve oda tablolarını Blood kaynağından okur. |

## Çalışırken koru

- Çizim döngüsündeki görevler WebView'da kalır. Açılış bir IPC çağrısıyla ızgarayı ve kayıt durumunu yükler. Yükleme adımları çizim karesi beklemeden ilerler. Rota, ilgili alanlar değiştiğinde istenir. Aynı anda tek rota isteği çalışır. Oda veya girdiler değiştiğinde eski sonuç uygulanmaz.
- Pahalı işleri ölçerken başlangıç süresi, kare süresi ve IPC sayısını ayrı kaydet. Sabit veriyi bir kez hazırla. Yeniden hesaplamayı değişen girdiye bağla. Yeni tampon, iş parçacığı veya önbelleği ölçülen maliyet gerektiriyorsa ekle.
- Blood dışa açılan fonksiyonlarda `@export` ve C uyumlu türler kullanır. Rust, dilimler için adres ve uzunluğu geçirir. Her çağrıdan sonra trap kodunu ve mesajını okur. Durum çağıranın sahip olduğu bellekte kalır. Bir FFI çağrısının iş parçacığı kaydı ve temizliği aynı iş parçacığında yapılır.
- Karantinanın geçici alanları kayda girmez. Oyuncunun mevcut eşya listesi eski kayıttan gelir. Yeni kayıt alanına varsayılan değer, uyumsuz değişikliğe sürüm dönüşümü ekle.
- `App.obstacles` dizisinin referansını koru. Geometri oda merkezine göre, çarpışma kutuları dünya koordinatlarında kurulur. `RoomView` kapalı mekânda görüş dışı oda dekorunu ve kabuğunu eler. Açık alan, hayalet ve final görünümü tam sahneyi kullanır. Sürekli çalışması gereken oda `always` kullanır.
- 24 yalnız 25’e bağlıdır. 26 gölge kilidini, 25 presi açar. Eski Ses Çekirdeği konumu kayıt dönüşümünde 24’e taşınır. 5’te sigorta kapak açılınca görünür. 29’da kaideler Su, Işık, Ses sırasındadır ve kayıt bayrakları `core0`, `core2`, `core1` olarak kalır.
- 31’de ilk zehir teması 17’deki bot dolabını açar. Bot 32’ye geçişi sağlar. Aynalar için `Rooms/MirrorPath.ts` ve `ray30`, `ray1`, `ray2` bayraklarına bak. Üç çekirdek 34 terminalini etkinleştirir. `kol34` dönüş yarığını açar.
- ESC menüsü benzetimi ve sesi durdurur. Sandık açıksa dünya çalışır. Göreli fare yakalandığında merkez nişangâhı görünür. Menü, sandık ve okuyucu sistem imlecini bırakır; `play` kipine dönünce kilit arka planda yeniden denenir ve ilk oyuncu girdisi beklemeden kurulur. Tarayıcı sistem imlecini yeniden konumlandıramadığı için bırakma konumunu tarayıcı belirler. Yükleme biter bitmez kayıtlı veya varsayılan karakterle oyun başlar.
- Story Viewer tarifleri `dev/game/StoryScenes.local.ts` içindedir. `StoryViewer.local.ts` yeni sahneyi geçici kayıtlı iframe'de başlatır, ana oyun çizimini durdurur ve tamamlanan görüntüyü boyutu sınırlı önbellekte döngüye alır. Önizleme oyun açılış ısıtmasını ve HUD simgesi üretimini atlar. Pencere kapatılınca ana oyun çizimi sürer.

## Oyun metinleri

- Panel, `Src/` altındaki TypeScript arayüz çıkışlarını ve `index.html` metinlerini tarar. Etkileşim başlıkları ve koşulları, bildirimler, notlar, menü alanları ve cihaz ekranları kendi kullanım yerine göre sıralanır. Yeni bir metin eklerken ilgili alanı veya mevcut gösterim işlevini kullan. Yeni bir gösterim işlevi veya veri biçimi eklenirse `dev/prompt-sources.mjs` içinde oyuncuya gösterdiği argümanı ya da alanı ve kategorisini tanımla.
- Blood verisinden oyun içindeki oda tabelaları ve kapı koşulları alınır. `ROOM_DEFS_JSON.note` panelin oda açıklamasıdır. Konsol mesajları, fırlatılan hatalar ve açılış/ayar istisnaları katalog dışında kalır.
- Panel açıkken liste kaynak değişikliklerini otomatik algılar. `dev/prompt.md` dosyasını yenilemek ve düzenlemelerini uygulamak için panelde **Prompt** düğmesini kullan. Dinamik değerlerin yerini `[]` veya numaralı parantezler gösterir. Araç denetimini `node --test dev/prompt.test.mjs` ile çalıştır.

## Bağımlılık ağacı

- Paneldeki **Bağımlılık ağacı** Git’in tanıdığı yerel kaynak dosyalarını tarar. `dev/dependency-tree.mjs` yerel içe aktarmaları, tür bağlantılarını, Tauri çağrılarını, yerel arayüzü ve Blood paket simgelerini çözümler. Yeni kaynak dosyaları pencere açıkken yeniden tarandığında görünür.
- `dev/dependency-view.mjs` dosya gruplarını dallarda, yerel çekirdeği ve ortak anahtar dosyaları köklerde gösterir. Seçilen dosyanın kullandığı ve onu kullanan dosyalar gerçek yönleriyle işaretlenir. Önem hesabı bir inceleme ölçüsüdür. Çalışma sırasında üretilen dosya yolları ve çözümlenemeyen bağlantılar dosya ayrıntısında belirtilir.

## Derleme ve doğrulama

Windows ortamında Blood 0.0.26, LLVM 23.1.7, MSVC, Windows SDK, Rust, Node ve npm kullanılır. Blood, clang ve lld-link terminalden erişilebilir olmalıdır. Proje kökünde:

```powershell
blood --version
npm run core:build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
npx tsc --noEmit
npm run build
npm run tauri:build
```

`npm run core:build` sırasıyla `blood check`, `blood test` ve `blood build hex_core --emit cdylib --emit-header hex_core.h -o hex_core.dll` çalıştırır. Blood kaynak değişikliğinden sonra bu adımı tekrarla. Bağımlılık önbelleği boşsa `hex_core/` içinde `blood pkg fetch` çalıştır. Üretilen DLL ve içe aktarma kütüphanesini Cargo kullanır. Windows kurulum çıktısı NSIS paketidir.

## VS Code önizleme

- VS Code'da yalnız iki düğme vardır: **Panel** ve **Önizle**. **Panel** VS Code dışında kendi penceresinde açılır. **Önizle** sunucuyu arka planda başlatıp oyunu doğrudan VS Code tarayıcısında açar; sekme kapandıktan 15 dakika sonra sunucu kendiliğinden durur. Diğer tüm araçlar panelin içindedir.
- Paneldeki **Geliştir** düğmesi veya `npm run tauri:dev` aynı Vite sunucusunu kullanarak yerel WebView2 penceresini açar. Blood DLL ve Rust IPC bu pencerede etkindir. Panel, önizleme açıkken otomatik tür ve derleme denetimlerini bekletir.
- Çizim çözünürlüğü her ortamda ekranın `devicePixelRatio` değeridir; otomatik ölçekleme yoktur. Yerel geliştirme sayacı FPS, çizim çağrısı ve etkin DPR’yi gösterir.
- Masaüstü testinde otomatik açılışı, kayıt yüklemeyi, fare kamerasını, merkezden imleç bırakmayı, ESC ve sandık kiplerini, rota değişimini ve ilgili oda akışını kontrol et. FPS ölçümlerini aynı oda, pencere boyutu ve grafik ayarıyla karşılaştır. Çalıştırılamayan doğrulamayı sonuçta belirt.
