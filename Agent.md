# Hexplan: Ajan Rehberi

37 altıgen odalı 3D bulmaca oyunu. Three.js + TypeScript + Vite; masaüstü paketi Tauri. Arayüz Türkçedir.
Depo: https://github.com/karmaqq/hexplan

## 1. Çalışma kuralları

**Bağlamı koru**
- Başlangıçta yalnız bu dosyayı oku. Projeyi "tanımak için" dosya açma, hepsini asla tek seferde okuma.
- Görevi aşağıdaki haritada bul, yalnız ilgili dosyaları aç. Gerektikçe genişlet.
- Büyük dosyada (`Character`, `Inventory`, `Room05`, `RoomBuilder`, `Hud`, `Menu`, `Level.md`) önce sembolü ara, sonra ilgili aralığı oku.
- Okuma: `node_modules`, `dist`, `src-tauri/target`, `src-tauri/icons`, lock dosyaları kapsam dışıdır.

**Asla tahmin etme**
- Küçük değişiklikte bile, değiştireceğin kodu ve onu kullanan yerleri oku (sembol adını `Src/` içinde ara).
- Dosyalara erişemiyorsan (sohbet penceresi), kod yazmadan önce gereken dosyaları haritadan seç ve kullanıcıdan adlarıyla iste. Görmediğin kodu uydurma.
- Değişikliği ilgili dosyanın üzerinde yap; paralel kopya ya da ikinci sürüm üretme. Çevredeki stile uy.
- Harita ile kod çelişirse kod doğrudur. Dosya ekler, silersen ya da sorumluluk taşırsan haritayı güncelle.

**Doğrula**
- `npx tsc --noEmit` ve `npm run build`. Geliştirme sunucusu: `npm run dev`.
- Kullanılmayan yerel tanımlar ve parametreler için `npm run check:unused`.
- Otomatik test yoktur (`npm test` yer tutucudur); davranış tarayıcıda denenir. Çalıştıramadıysan bunu açıkça söyle.

## 2. Yapı kuralları

- Klasör ve dosya adları büyük harfle başlar (`Core`, `RoomKit.ts`). Araçların adını zorunlu tuttuğu dosyalar (`index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`) hariçtir.
- Kod dosyalarında yorum satırı yazılmaz; açıklama bu belgeye gider.
- Dosyalar ortalama 500-600 satır hedefler, 1000 satırı geçmez. Yeni küçük parça ayrı dosya açmaz, kategorisinin dosyasına eklenir.
- Her odanın tek dosyası vardır: `Rooms/RoomXX.ts`. Ortak üretilen odalar numaralarını adda taşır (`Room08_12_14_18`, `Room13_23`).
- Dosya içi sıra: sabitler ve tipler, yardımcılar, kurucular, dışa açılan modül.

## 3. Harita (`Src/`)

**Core: çekirdek, mekanik, ses**
- `Core/App.ts`: giriş noktası (`index.html` bunu yükler), `installPauseGate` ve `new App()`; renderer, sahne, ışıklar, sistem kurulumu, kare döngüsü, otomatik kayıt, FPS. İlk kareden önce compileAsync ile sahne programlarını hazırla, tuval dokularını küçük gruplarla yükle ve yarık hedefini bir kez çiz.
- `Story/OutcomeCamera.ts`: yakın kapı bakışları, uzak sonuç çekimleri ve geçici giriş kilidi. Oda kimliği korunur, RoomBuilder.preview hedef odanın ışıklarını ve animasyonunu günceller.
- `Core/Route.ts`: ana rota hedefi (`goal`), sıradaki oda (`nextRoom`) ve kapı önündeki üçlü yön okları. Rota ya da bayrak değişirse burayı ve `Level.md` Döngü tablosunu güncelle.
- `Core/World.ts`: `CONFIG`, `ROOM_DEFS`, `ROOM_FOCUS`, hex ızgara, `WorldState`, havuz ölçüleri; `DOORS` tablosu (kapı ve bayrakların tek kaynağı), sapma numarası, `reachable`; kalıcı ilerleme, `ItemId`, `SPAWNS`, kayıt ve sıfırlama.
- `Core/Doors.ts`: mekanik sözleşmesi, kayar panel ve lazer kapı, kilit sistemi (`RULES`), 29–30 için `clockwork` dişli sinematiği, 11 ve 21 kapılarının sürgü ve kol modelleri, 7-20, 20-19, 19-7 kanatlı kapıları.
- `Core/Hazards.ts`: elektrik çarpması (`RoomPlayerState.electrocute()`), ölüm/yeniden doğma ve yakalanma sahnesi (`die()`, `maul`). Oyun içinde ışık ekleme ya da gizleme (shader derlemesi takılma yapar).
- `Story/Finale.ts`: final sinematiği (gerçek sahneyi çizer, `userData.ceiling` tavanlarını açar) ve tekrar izleme. İniş kamerası Story/Intro.ts içindeki ortak iniş ve bakış bölümüne aktarılır. Karakter seçimi yalnız ilk giriştedir. glassDoor girişte, merkezde ve uçuşta kullanılır.
- `Core/SoundBank.ts`: ses sentez tarifleri (ses dosyası yoktur). `Core/SoundSystem.ts`: çalma, karışım, yankı.

**Player**
- `Player/PlayerCamera.ts`: oyuncunun ortak durumu (alanlar), kamera, nişan, UV ışığı, karakter görünümü.
- `Player/PlayerMovement.ts`: zıplama tamponu, hareket, duruş, merdiven tırmanışı, çarpışma, gürültü.
- `Player/PlayerController.ts`: girdi, `update` döngüsü, dinlenme, ışınlanma, elektrik çarpması kamerası, bot izi (`BootTrail`), dışa açık arayüz. Kalıtım: `PlayerCamera` → `PlayerMovement` → `PlayerController`.
- `Player/Character.ts`: prosedürel karakter, animasyon, jestler.
- `Player/Seal.ts`: Mührü yakalama ve iki kapının okuyucu animasyonları. Sol avuç modeli yalnız sinematik sırasında görünür. Temas anı `quarantine.impact` ile 9. odanın sayacına aktarılır.
- `Player/Prism.ts` Işık Çekirdeğinin beyaz merkezi ve halesi, standart ve fiziksel malzemelerde yüzey yönü ve mesafeye göre renk dağılımı. `Inventory.update` eldeki, hareket eden, yerdeki veya 29’daki `installed-prism` konumunu aktarır.
- `Player/Inventory.ts`: ortak eşya parçaları, UV fener, kulaklık ve diğer eşya modelleri; envanter (`ItemSystem`), al ve at, sandık, birleştirme, slot çubuğu (Q, 1-4, F).

**Rooms**
- `Rooms/RoomView.ts`: oda merkezinde düz görüş hatları, kapı yakınında genişleyen görünür oda kümesi, kapalı duvarların gerisindeki dekoru eleme, sabit altı ışık yuvası ve finalde tüm odaları açma.
- `Rooms/RoomKit.ts`: oda sözleşmesi (`RoomRuntime`, `RoomModule`, `Box`, `RoomPlayerState`), kapı zamanlaması, döndürülmüş kutu çarpışması, karartma ve sis (`setZone`), merdiven (`createLadder`), tek malzemeli hareketli koniler (beacon), ortak örneklemeli çizim (batchDecor), sera bitkileri (garden), oda yardımcıları (`createRoomKit`, `addBox`, `finalizeTheme`).
- `Rooms/RoomArchitecture.ts`: tavan taşıyıcıları, ortak geometri ve malzeme, görev durumuna bağlı örnek renkleri. Tavan grubu final için `userData.ceiling` taşır.
- `Rooms/RoomFloor.ts`: oda işlevine göre zemin malzemesi, döşeme biçimi, hareket tepkileri ve tavan vurgu rengi. 2, 13 ve 24 kendi yüzeylerini kurar.
- `Rooms/RoomBuilder.ts`: aktif oda kaydı (`MODULES`, oda ekle/sil yalnız burada); zemin, duvar, sütun, tavan, kapı açıklığı, çarpışma.
- `Room00`: merkez halka, fener kaidesi, ışınlanma panosu (kurulu bilgisi `RoomBuilder` kaydından).
- `Room01`: UV ile görünen şifre panosu.
- `Room02`: yankı pisti, 24 ile ortak dalga zemini (echoFloor), kulaklık ödülü (`LAYOUT`).
- `Room03`: toz fırtınası, sessizlikte beliren iz.
- `Room04`: atölye ve tezgâh.
- `Room05`: kazan dairesi dekoru, şalter panosu, zemin kapağı, sigorta bölmesi, kulaklıkla dinleme avı (`LAYOUT`, delikli zemin).
- `Room06`: sapma bulmacası, kaideler, tabelalar, portallar, sapma alanı ve görsel efektler.
- `Room07`: sabit merkez lambası, en az 6 saniye aralıklı tırmalama sesi, pençe izleri, bekçinin notu. Kirişler `RoomArchitecture` içinde.
- `Room08_12_14_18`: ortak sandık odası (arayüzü `Player/Inventory.ts`).
- `Room09`: karantina düğmesi, süreli gaz tehdidi (`always`: oyuncu uzaktayken de güncellenir).
- `Room10`: hidrolik pres, tüp kırılması, basınç, sigorta takma ve şalter animasyonu (`game.fuseIn`).
- `Room13_23`: piranha havuzu ve asit çukurlu vana köprüsü (erime, karantina şalteri), basamak taşları (`poolStones`).
- `Room19`: açık tavanlı teras, örneklemeli ampul dizisi, hayalet modu, 32, giriş ve finalle ortak uzay shader’ı (createDome).
- `Room20`: kör bekçi yaratığı (model, animasyon, yapay zekâ), envanter taşı, enkaz duvarı.
- `Room21` Terkedilmiş Hücre. İki kapı yönünde döndürülmüş çarpışma kutuları, örneklenmiş demirler ve iskeletler, sabit meşale ışıkları ve hücre akslarına oturan kemerler. Tabela boşluğu `PLATE_W`, `PLATE_H` ve `PLATE_LIFT` ile belirlenir. Çıtırtı yalnız meşaleye yaklaşınca çalar ve 16 saniye bekler. Müzik `SoundSystem` içinde.
- `Room22`: mühür arşivi, çekirdek resimleri, üçüncü not.
- `RoomShell`: basit odaların ortak kurucusu (`make`, `note`, `archivePage`), çekirdek listesi, `has`/`set` bayrak yardımcıları.
- `Room11_36`: küçük hikâye odaları (11, 15-17, 26, 28, 34-36), duvar silueti, gölge pozu geçmişi, sera bankı, camlı dolap, terminal, sapma yarığı.
- `Room24_25`: Ses Çekirdeği, bas hoparlörleri, gürültü göstergesi, presler ve pres şalteri.
- `Room27`: UV izi, ip, açılır tavan kutusu ve tek seferlik vana düşüşü.
- `Room29`: çekirdek kaideleri (nişanla seçim), su kanalı, sabit ses kaidesi ve çevreyi aydınlatan prizma. X ekseninde Su, Işık, Ses sırası kullanılır. Kayıt bayrakları sırasıyla `core0`, `core2`, `core1` olarak korunur. Zemin hatları `RoomFloor` içindedir. Dolu kaidelerde `Prompt.labelOnly` tuş ipucunu gizler.
- `Room30_33`: aynalar, odalar arası ışınlar, zehirli sera sayacı, ışıksız dik altın mercek, tepesi açık kubbe ve son not. İki hat etkinleşince isik bayrağı ters üçgen eşyayı görünür yapar. Eşyanın tek modeli Player/Inventory.ts içindedir.

**UI**
- `UI/Hud.ts`: imleç kipi (`cursorMode`, `setMenuOpen`, `setChestOpen`, `initCursor`; başka dosya pointer lock çağırmaz), nişan şekli, kısa uyarı, "Ad (E)" yazısı, sağ alt bilgi (`Hud`), geliştirici paneli (`GuiPanel`), ışınlanma panosu (petek harita, üzerine gelinen oda bilgisi).
- `UI/Hud.ts` ayrıca envanter simgeleri (`renderIcons`), tezgâh malzeme listesi ve geri sayım (`createCountdown`).
- `UI/Menu.ts`: oyuncu ayarları (`SETTING_GROUPS`), karakter ve nişan önizlemesi, ESC menüsü ve `installPauseGate`.

**Kök**
- `index.html`: sağ alt bilgi iskeleti (`#dev-info`), ESC menüsü CSS'i, tuş yardımı.
- `vite.config.ts`, `tsconfig.json`, `package.json`: derleme ve komutlar.
- `araclar.mjs`: komutlar (derleme, zip, yorum temizliği, önizleme). `panel.mjs`: proje durumu paneli, araçlar yalnız buradan ve VS Code görevlerinden çalışır; oda, eşya ve açık iş bilgisini `Core/World.ts`, `Rooms/RoomBuilder.ts` ve `Level.md`'den okur, bu biçimler değişirse paneli de güncelle.
- `src-tauri/`: masaüstü kabuğu.
- `Level.md`: tek tasarım belgesi. "Boş" odadaki ve "yok" işaretli özellikler kodda değildir.

## 4. Görevden dosyaya

| Görev | Bak |
|---|---|
| Oda ekleme | `Rooms/RoomXX.ts` (RoomModule export) + `Rooms/RoomBuilder.ts` `MODULES`. |
| Oda silme | `MODULES` kaydını kaldır. |
| Kapı, bağlantı | `Core/World.ts` (`DOORS`, `EDGE_MODES`), `Level.md` |
| Kilit koşulu | `Core/World.ts`, `Core/Doors.ts` (`RULES`) |
| Eşya | `Core/World.ts`, `Player/Inventory.ts`, `PlayerCamera.holdStyle` |
| Hareket | `Player/PlayerMovement.ts`, `CONFIG.player` |
| Kamera, nişan | `Player/PlayerCamera.ts`, `CONFIG.player` |
| Merdiven | `Rooms/RoomKit.ts`, odanın `ladders` dizisi, `Character.ts` (`applyLadder`, `applyLadderTop`) |
| Animasyon, jest | `Player/Character.ts`, `SoundSystem.action` |
| Ses | `Core/SoundBank.ts`, `Core/SoundSystem.ts`, `CONFIG.audio` |
| Geliştirici paneli, sağ alt bilgi | `UI/Hud.ts`, `index.html`, `Core/World.ts` |
| ESC menüsü, ayarlar | `UI/Menu.ts`, `Core/App.ts` (`setPaused`) |
| İmleç, ESC, sandık imleci | `UI/Hud.ts` (kip), `UI/Menu.ts` (ESC tuşu), `Player/Inventory.ts` (sandık E veya ESC) |
| Tuş | `PlayerController`, `Inventory`, `Core/Doors.ts`, `SoundSystem` dinleyicileri ve `index.html` `#help` |
| Ölüm / yeniden doğma | `Core/Hazards.ts`, oda içinden `player.die()` |

## 5. Sessizce bozulan bağlantılar

- 24 yalnız 25’e bağlıdır. 26’daki parkur bitince `golge`, 25’te şalter inince `pres` açılır. Ses Çekirdeğinin kaynağı 24’tür. Eski 26 merkezindeki yerden alınmamış nesne yüklemede taşınır. 24’teki eski kayıtlarda pres ve gölge kilitleri, 25’tekilerde gölge kilidi açılır.
- Çekirdek ve vana için `createItemModel` kullanılır. Su ve ses yüzeyleri ortak oyun saatini kullanır. Ses Çekirdeği sürekli ses üretmez. 29’a dişliyle girildiğinde kapı açılana kadar rota 30’u gösterir. 29’da uyarılar tüm elde taşınan yuvaları tarar, takma işlemi seçili eşyaya bakar.
- 35’te yarık kapalıyken ikinci çizim yapılmaz. Açık önizleme 192 × 192 ve en az 180 ms aralıklıdır. Bölge sisinin üst sınırı `CONFIG.world.wallHeight` değeridir.
- Yeni bağlantıları test ederken 7–18 lazerini, 8’den kilitli hücreye bakışı, 29’da kayıt sonrası açık dişliyi ve 32 kubbesindeki ışınları iki kamera kipinde kontrol et.

- **Tanımlı olmak çalışmak değildir.** Bir mekanik `Core/App.ts` içinde kurulup güncellenmiyorsa etkisizdir. Bir oda `Rooms/RoomBuilder.ts` `MODULES` kaydında yoksa o oda boşaltılmış sayılır (geometri kurulmaz); oda dosyası tek başına yetmez.
- `Core/World.ts` içindeki her kapı bayrağının `Core/Doors.ts` `RULES` girdisi olmalıdır; yoksa açılışta hata verir.
- Oda grubu oda merkezine konur (içi yerel koordinat), `obstacles` kutuları ise dünya koordinatındadır. `rot` taşıyan kutunun `x/z/w/d` değerleri kendi döndürülmüş eksenindedir (`Rooms/RoomKit.ts`).
- Tırmanma yalnız odanın `ladders` dizisindeki merdivenlerden yapılır (önünde Boşluk, W çıkar, S iner; tepede merdiven ağzında S); kutu kenarına tırmanılmaz, asılınmaz. Kapalı merdivende `active: false` olur.
- Odanın etkileşim yazısı `RoomRuntime.prompt()` ile verilir.
- `RoomModule.openSky` tavanı kaldırır ve dış kenarları korkuluk yapar (yankı listesi: `SoundSystem` `OPEN_SKY`); `unlitCeiling` tavan ışık halkasını kurmaz.
- Kilit sistemi kuralında `manual` varsa kapı E ile açılmaz; bayrağı oda `game.openLocks`'a yazar (`manual` metni kapıda ipucu olarak görünür). Mühürlü geçitler `muhur3` ve `muhur10` ile ayrı kaydedilir. Karantina başarısı `kasa` ile izlenir. `ItemSystem.collectSeal` mührü boş yuvaya veya 22’de yere bırakır. Kapı kontrolü `slots` üzerinden yapılır. İkinci okuyucuda `muhur` tamamlanır ve eşya tüketilir. Karantinanın geçici durumu `World.ts` `quarantine` nesnesidir, kayda girmez.
- Yeni odalar `RoomKit.createTheme` (petek, düz renk) parçalarıyla kurulur; gerçekçi doku kullanılmaz. `station` karakteri yürütür, varınca `arrive` çağrılır.
- Odadaki E düzenekleri `RoomKit.createUse` ile kurulur.
- `RoomPlayerState.hold()` envanter dışı nesneyi ele verir; `game.selected = -1` yapılmalıdır. `rest()` oyuncuyu yatırır (kamera göğe bakar).
- `Box.pit` > 0 zeminde boşluktur (zemin deliği `RoomModule.floor` ile). Düzenek başında `RoomPlayerState.station` + `act` birlikte kullanılır. `game.selected === -1` eller boş demektir.
- Boşluk basılı tutulunca zıplama yinelenir. Eğikken Boşluk alçak ve sessiz zıplamadır (gürültü ve darbe üretmez).
- Eğilme yalnız C iledir; tavan altında eğik kalınır.
- `RoomBuilder` üretici sonucundan yalnız `group`, `obstacles`, `update`, `dispose` kullanır; `focus` ve `surface` okunmaz.
- `PlayerController` engel dizisini referansla tutar ve `App.obstacles` her karede doldurulur. `setObstacles`'a kopya verilirse kilit engelleri oyuncuya ulaşmaz.
- Ölüm genel servistir (`Core/Hazards.ts`); odalar `RoomPlayerState.die(neden)` çağırır (neden ve mesajı `DEATHS` tablosunda), ölüm mantığını kendi içinde tutmaz.
- Sahne nesnesi adları sözleşmedir: `teleport-board` (Room00, PlayerController).
- Köprü tarifi World.BRIDGE_COST içindedir. 5. sürüm 3 ve 4. sürüm kayıtlarını kabul eder. 3. sürümdeki eski eşya ve geçit adlarını dönüştürür.
- Sera teması exposed ile 17’deki dolabı açar. Asma kilit sinematikte düşer, sonraki girişlerde ve kayıt yüklenince zemindeki son pozuyla kurulur. Bot alınınca suited, 31–32 geçidini açar. Üç çekirdek 34’te terminali etkinleştirir. Görev oku değişir, terminal bildirimi veya kamera kesmesi yapılmaz. kol34 hem kapsül inişini hem dönüş yarığını açar.
- Debug menüsünde tek `god-mode` anahtarı (`debug.god`) uçuşu (Boşluk/C), çarpışmasız geçişi ve ölümsüzlüğü birlikte açar. Fare normal bakış ayarlarını kullanır.
- Oda 5'teki sigorta `SPAWNS`'tan gelir ama `Player/Inventory.ts` `update` içinde `game.hatchOpen` olmadan gizli kalır; kapak yeri (`LAYOUT.kapak`) ile `SPAWNS` konumu (0, -3) aynı olmalı.
- Işınların parlak merkezi ve akışı `lightRibbon`, temas parlaması `glint` ile çizilir. Yansıma yönü `reflect` üzerinden hesaplanır. Işın bayrakları: `ray30` (30 çıkışı), `ray1` (31 aynası), `ray2` (33). Vana: `vana` (takılı), `drain` (çevrildi).
- `always` olmayan oda RoomView içindeki yakın odalarda, ikinci kapıda ve devam eden düz görüş hatlarında güncellenir. Çıkılan oda son bir güncelleme alır; kayıtlı durum `build` sırasında da doğru kurulmalı.
- Havuz odaları `POOL_ROOMS` ile belirlenir (zemin ve fizik); eşya atma `poolStones` kullanır.
- Kayda eklenen alan `fresh()` içine yazılır; uyumsuz değişiklikte `VERSION` artırılır. Var olan kayıt kendi `pickups` listesini korur, `SPAWNS`'a eklenen eşya o kayıtta görünmez.
- Kayıtlı panel ayarları `CONFIG`'i ezer. `applyStoredWorldSizes` değerleri Türkçe kontrol etiketiyle okur; etiket değişirse kayıtlı ölçü okunmaz.
- `CONFIG` içindeki her değer kodda okunur ve panelde vardır; tek istisna `debug.devPanel` (panelin kendisini gizler, bilerek panelde yok). Yeni `CONFIG` anahtarı eklenince `GuiPanel` içine de kontrolünü ekle; yoksa panelden düzenlenemez.
- Her ayar uygulaması `App.applyConfig()` üzerinden geçer (pozlama, çözünürlük, gölge, görüş açısı, ışık, sis, yardım yazısı, nişan). Yeni bir görüntü ayarı için ayrı uygulama yolu yazma, buraya ekle.
- Dünya geometrisini değiştiren `CONFIG.world` anahtarları `WORLD_BUILD_KEYS` listesindedir; yeni biri eklenirse buraya da yaz, yoksa sıfırlama dünyayı yeniden kurmaz.
- Üç ayrı kayıt vardır ve birbirine dokunmaz: oyun ilerlemesi (`hexplan-save`), geliştirici paneli (`hexplan-gui`), oyuncu seçimleri (`hexplan-settings`). Öncelik: kod varsayılanı < panel kaydı < oyuncu seçimi. Ölüm, çıkış, otomatik kayıt ve oyunu sıfırlama ayar kayıtlarını silmez.
- "Varsayılana dön" (ESC menüsü ve panel) `App.resetSettings()` çağırır: `DEFAULT_CONFIG`'e döner, `hexplan-settings` ve `hexplan-gui` silinir, ilerleme korunur. `DEFAULT_CONFIG` modül yüklenirken alınır; `CONFIG`'i yükleme sırasında elle değiştirme.
- **İmleç kipi üçtür:** oyun (kilitli), sandık (serbest, oyun sürer), menü (serbest, oyun durur). Açık sandıkta ESC önce sandığı kapatır. M ses kısayolu Core/App.ts içinde oyuncu tercihine kaydedilir. Kilit kaybında menü açılması yalnız pencere odaktayken olur; Alt-Tab oyunu durdurmaz ve menüyü açmaz, kilit sonraki tık/tuşla geri alınır. ESC'nin hem tuş hem kilit olayı olarak gelmesi `cursorExitAge()` ile tek sayılır.
- Dolu çantayla başarısız alımda boş göz varsa oklar en yakın sandığa yönelir. Bir yuva boşalınca normal hedef geri gelir. Sandık otomatik açılmaz: menzilde "Sandık (E)" yazısı çıkar, E açar ve kapatır, menzilden çıkınca, oda değişince ya da yakalanınca kapanır. Sandık açıkken imleç serbesttir (`setChestOpen`).
- Geliştirici paneli (lil-gui) yalnız ESC menüsü açıkken görünür (`body.menu-open`).
- ESC menüsü sabit boyutludur (`.pause-panel` yükseklik kilitli); sayfa uzunsa yalnız içerik kayar. Arayüz sekmesi ilk sekmedir; karakter adı ve renkleri `CONFIG.player` üzerinden `App.applyConfig` ile modeli yeniler.
- ESC menüsü oyunu durdurur: `App.setPaused` benzetimi, oyun saatini ve sesi durdurur, çizim sürer. Menü açıkken oyun tuşları `installPauseGate` ile yutulur; `Core/App.ts` sonunda `new App()` öncesinde kurulur, sırası bozulmasın. Menüye geliştirici aracı koyma; onlar lil-gui panelindedir.
- Oda adı, kapı sayısı ve FPS yalnız sağ alttaki düz metindedir ve Debug ayarlarından kapanır. Oyuncuya oda adı, ışınlanma panosu ve etiketleri göstermemek için yayında `debug.showRoomInfo`, `debug.showFps`, `debug.teleport`, `debug.devPanel`, `world.showLabels` kapatılır.