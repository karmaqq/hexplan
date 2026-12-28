# HEXPLAN - Bugs found and requested changes (in priority order)

Repository: https://github.com/karmaqq/hexplan
Local Folder: C:\Users\esat0\OneDrive\Masaüstü\hexplan

Status: ⬜ Waiting · 🟨 Half done · ✅ Completed

✅ All 25 changes are implemented. TypeScript checks and the production build passed. In-game verification is still pending.

## CRITICAL: GAME FLOW

### ✅ 1. Terminal and finale

In the finale flow, the terminal (Room 34, "Yedek Terminal") and related steps can be accessed before the third core has been inserted. Inserting all three cores (coreWater, coreSound, coreLight) must be what enables the terminal. The terminal must be used to call the space rocket, and the cinematic of its arrival at the center (Room 0) must play at that moment.

### ✅ 2. Bridge and chest usage

To increase the use of the shared chest, increase both the number of items required and the number of places where they are found.

- The raft (`raft`, "Sal") is now called "bridge" ("Köprü"). Rename it everywhere, including everywhere you can think of in the codebase. Same model design.
- Recipe: 4 wood, 2 rope, 1 nail.
- Spread these items across rooms visited before the bridge is built, consistent with the route, so that the game can never reach a dead end.
- This should make using the chest mandatory.

### ✅ 3. Greenhouse and boots

There are too many tasks between the greenhouse (Room 31, "Solmuş Sera") and the boots (`boots`, Room 17, "Ekip Dolabı"). At the moment the player needs to cross the greenhouse, the game's objective must send them to get the boots. The player should still be poisoned in the greenhouse at least once.

### ✅ 4. Poison greenhouse timer

Optimize the time limit in terms of risk and gameplay. It must be impossible to cross without boots, even at top speed. With boots, it should be only barely possible.

## HIGH: FINALE AND CORE MECHANICS

### ✅ 5. Finale view

In the finale I cannot see any hexes other than my own. The point of the finale used to be seeing them: endless hexes, with other Atlases going in and out just like me. My ceiling should be open and the neighbouring hexes' ceilings closed. Verify these details of the finale against old commits.

### ✅ 6. Held items

Make sure every item held in hand is held correctly in both first-person and third-person view.

### ✅ 7. Frozen character in cinematics

There are moments when a cinematic plays while my character is in frame and appears frozen.

- a) When I enter Room 32 ("Seyir Cebi") from the greenhouse and the light-merge cinematic starts, I am caught frozen in the doorway.
- b) At the end of the game, as I enter the capsule, the trail I left behind while running with the boots is caught on screen.

### ✅ 8. Room 32 cinematic

The cinematic must start at the moment the two beams merge, not when I enter the room. I mentioned a similar problem earlier; done this way, that problem will not happen either.

### ✅ 9. Room 5 ("Kör Frekans")

There must be no yellow objective marker above the hatch. When the time comes, the tutorial path should bring me to this room and ask me to put on the headset with Q.

### ✅ 10. Room 1 floor ("Görünmeyen Kayıt")

The lighting on this floor is different: both the objective markers and the UV light behave differently on it. Remove the smaller black layer inside the room.

## MEDIUM: EXPERIENCE AND CONTENT

### ✅ 11. Laser door death

There is no death animation when passing through the red laser doors. Space the lasers evenly in the doorway. My character must be sliced horizontally in 3 separate places, where the lasers touch. The cut areas glow red: the inner body surfaces are black and their edges are orange-red like heated iron. The pieces fall to the floor, rest for a moment, the screen darkens, and I respawn in Room 0.

### ✅ 12. Pressure death (Room 10)

There is no death animation for pressure. Make the press hydraulic. Move the glass tube from above to underneath the press. When the press crushes it, the tube breaks: add the glass cracking and breaking animation and sounds. Steam comes out of it, spreads through the whole room, creates a shock effect and throws the character into the wall at high speed.

### ✅ 13. Room 10 fuse panel ("Basınç Panosu")

- Update the countdown design in green, orange and red to match the 2-second timer.
- The hex around the socket where the fuse is inserted must blink continuously between red and black (the panel color).
- The hexes above the fuse and the lever must be round warning lamps. While not working, they pulse red, fading in and out.
- When the fuse is inserted, the fuse lamp turns green and the lever lamp turns yellow.
- When the lever is pulled, the lever lamp turns green too.

### ✅ 14. Light puzzle (Rooms 33 and 32)

The beam task in these rooms is very short, and the note there is unrelated to the place. Add different angles to the light puzzle.

### ✅ 15. Noise room ("Gürültü Odası", Room 24)

Its floor must have the same properties as Room 2's ("Dinleyen Duvar"): same texture, same wave type, same colors, circles and so on. Turn the stair-like models at the edges of the room into giant bass speakers, and make the waves come from them.

### ✅ 16. Real outer space

The game must have a real, distant outer space. The world and space seen through the open ceiling of Room 19 ("Açık Tavan"), the background of the customization screen at the start, and the space in the finale's ascent and return sequence must all be the same.

### ✅ 17. Capsule

At both the beginning and the end of the game, the capsule must have a single glass door that opens and closes with a vacuum effect.

### ✅ 18. Notes

Review all the notes in the game and write more logical ones that fit the game flow. Every note must be in capital letters. There is no point in learning a code at the end of the game. Reading notes must not be a task.

### ✅ 19. Death messages (death messages only)

Make them more prominent. They should read as if a narrator is talking to me, typing the message letter by letter with typewriter keystroke sounds, in a humorous tone. Show them in a black panel with sharp corners at the top of the screen. The text should be typed out quickly, within 2-3 seconds.

## LOW: SMALL FIXES

### ✅ 20. Room 13 piranha death ("Balıklı Havuz")

The piranha kill animation takes far too long. Reduce it to 2-3 seconds. It used to be short; I don't understand why it got longer.

### ✅ 21. Dropped items message

Move the "your items were scattered here" message lower. The text must be "Eşyalarını XX. odada bulabilirsin" ("You can find your items in room XX"), where XX is the room number, shown in orange. It stays on screen for 5 seconds.

### ✅ 22. Room 6 anomaly ("Sapma Halkası")

No "?" on any sign, whether inside or outside the room.

### ✅ 23. Skeletons

Put a few skeletons at the edges of the poison greenhouse, having died leaning against the wall. Two are enough.

### ✅ 24. Room 13 chest digging

Turn down the digging sound a little.

## SEPARATE: TESTING TOOL

### ✅ 25. Debug mode

The Debug panel has one `god-mode` switch for flight, collision-free movement and invulnerability. Mouse look stays active during flight. The HUD shows a warning while the mode is active.

## Ek düzenlemeler

### ✅ 26. Sigorta kuyusu ve basınç odası
Kenar desteği, tüp camları, metal kafes ve güç göstergeleri güncellendi.

### ✅ 27. Karantina ve şalterler
Sabit sayaç, gaz uyarısı, atlama parkuru, dönüş köprüsü ve 23 ile 25’in ortak şalter animasyonu eklendi.

### ✅ 28. Mühür ve kapılar
Otomatik yakalama, zemine basma, kalan süre, sol avuç, iki bağımsız okuyucu ve mühür tüketimi eklendi.

### ✅ 29. Etkileşim işaretleri ve ölüm mesajları
İp, su çekirdeği, ekipman dolabı, ışık çekirdeği ve oyuncu adına göre ölüm metinleri düzenlendi.
