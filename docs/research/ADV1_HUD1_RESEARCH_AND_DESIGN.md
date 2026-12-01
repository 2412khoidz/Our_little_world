# OLW — ADV.1 + HUD.1 Research, Audit & Architecture Specification

**Ngày lập:** 2026-12-01  
**Workspace mục tiêu:** `Our Little World` (bản tích hợp M0.3 + INV.2 + M3g trên `feat/integrate-m03-inv2-m3g`)  
**Trạng thái:** Nghiên cứu + Thiết kế + Prototype tương tác độc lập (**CHƯA sửa code gameplay ADV.1/HUD.1** — chờ chủ dự án duyệt prototype trước khi triển khai).

---

## Mục lục
- [A. Nghiên cứu mã nguồn tham khảo (Direct Source Audit)](#a-nghiên-cứu-mã-nguồn-tham-khảo-direct-source-audit)
- [B. Kiểm toán hiện trạng Our Little World & Phân tích rủi ro](#b-kiểm-toán-hiện-trạng-our-little-world--phân-tích-rủi-ro)
- [C. Kiến trúc ADV.1 — Japanese Visual Novel Presentation Engine](#c-kiến-trúc-adv1--japanese-visual-novel-presentation-engine)
- [D. Đặc tả HUD.1 — Desktop Adaptive Hotbar (Vị trí thích ứng theo avatar)](#d-đặc-tả-hud1--desktop-adaptive-hotbar-vị-trí-thích-ứng-theo-avatar)
- [E. Danh mục tài nguyên còn thiếu & Phương án Fallback](#e-danh-mục-tài-nguyên-còn-thiếu--phương-án-fallback)
- [F. Checklist nghiệm thu & Kế hoạch triển khai theo Milestone](#f-checklist-nghiệm-thu--kế-hoạch-triển-khai-theo-milestone)

---

## A. Nghiên cứu mã nguồn tham khảo (Direct Source Audit)

Toàn bộ các kho mã nguồn dưới đây được kiểm tra trực tiếp trên cấu trúc tệp và mã nguồn gốc tại GitHub (không chỉ đọc README). Quy tắc bản quyền được tuân thủ nghiêm ngặt: **chỉ rút trích mô hình kiến trúc và thiết kế sạch (clean-room TypeScript)**, tuyệt đối không sao chép mã nguồn từ các kho có giấy phép copyleft hoặc hạn chế phân phối lại.

| # | Kho mã nguồn | Branch & Commit SHA | Giấy phép | Tệp mã nguồn đã đọc/kiểm tra | Áp dụng cho OLW | Loại bỏ / Không dùng |
|---|---|---|---|---|---|---|
| 1 | `OpenWebGAL/WebGAL` | `main` @ `10e76365491ce09a8fa222bab4b9c9cf3c04b6ed` | `MPL-2.0` | `packages/webgal/src/Core/controller/gamePlay/{nextSentence.ts,autoPlay.ts,fastSkip.ts,scriptExecutor.ts,runScript.ts,startContinueGame.ts,stopAllPerform.ts,strIf.ts}`<br>`packages/webgal/src/Core/gameScripts/{say.ts,choose,changeBg,changeFigure.ts,changeFigureDiff.ts,setTransition.ts,setTransform.ts,setComplexAnimation.ts,bgm.ts,vocal,miniAvatar.ts,setTextbox.ts,filmMode.ts,setVar.ts,jumpLabel.ts}`<br>`packages/webgal/src/Stage/TextBox/{IMSSTextbox.tsx,TextBox.tsx,TextBoxFilm.tsx,concatTextLines.ts,textbox.module.scss,types.ts}` | - Mẫu **Click 1 settle / Click 2 advance** trong `nextSentence.ts` (`preForward(continueAfterSettling)` với 3 lớp bảo vệ: `lockSceneWrite`, `hasBlockingNextPerform()`, `hasUnsettledNonHoldPerform()` gọi `settleNonHoldPerforms` thay vì nhảy câu ngay).<br>- Bộ điều phối `autoPlay.ts` (`switchAuto`/`stopAuto`, `autoInterval`/`autoTimeout`).<br>- Phân lớp textbox kiểu Nhật (`IMSSTextbox.tsx`, `TextBoxFilm.tsx` cho chế độ điện ảnh).<br>- Tách lệnh trình diễn (`changeBg`, `changeFigure`, `setTransition`, `setTransform`) khỏi dữ liệu rẽ nhánh (`choose`, `setVar`, `jumpLabel`). | - Không dùng engine PixiJS + Redux toàn cục của WebGAL (xung đột với Phaser 4 + React state của OLW).<br>- Không dùng parser `.txt` kiểu WebGALScript hay Steam bindings (`callSteam.ts`).<br>- Không copy file MPL-2.0 để tránh nghĩa vụ công bố file-level copyleft — viết mới 100% TypeScript. |
| 2 | `ShikemokuMK/tyranoscript` | `master` @ `4868f30bca2d9bfdfd8239d9d1471e0ce7381730` | Custom STRIKEWORKS Freeware (`LICENCE.txt`: dùng làm game miễn phí, **cấm phân phối lại mã nguồn TyranoScript**) | `tyrano/plugins/kag/{kag.tag_camera.js,kag.layer.js,kag.key_mouse.js,kag.tag_audio.js,kag.tag.js,kag.parser.js,kag.menu.js}` | - Tư duy hệ tọa độ camera gốc tâm `(0, 0)` trong `kag.tag_camera.js` (`zoom`, `x`, `y`, `time`, `rotate`, tùy chọn `from_x/y/zoom/rotate`, phân lớp `base` vs sprite `layer 0+`, cờ `wait` và bắt buộc có `reset_camera` để không lệch khung hình).<br>- Tách lớp sân khấu `kag.layer.js` (nền -> đứng nhân vật -> khung chữ -> lựa chọn). | - **Cấm tuyệt đối sao chép code** do điều khoản giấy phép STRIKEWORKS.<br>- Không dùng tag parser KAG hay DOM jQuery cũ. |
| 3 | `Monogatari/Monogatari` | `develop` @ `01b090ab80485882800fc9e046d0f4b42d5a7050` | `MIT` | `src/lib/{Action.ts,AudioPlayer.ts,ElementAudioPlayer.ts,animations.ts,typing-utils.ts}`<br>`src/components/{text-box,type-writer,character-sprite,choice-container,dialog-log,quick-menu,settings-screen,centered-dialog,visual-novel}` | - Tách rõ từng UI component chuyên biệt: `text-box`, `type-writer`, `character-sprite`, `choice-container`, `dialog-log`, `quick-menu`, `settings-screen`.<br>- `typing-utils.ts`: xử lý hiển thị chữ từng bước có thể dừng/hoàn tất sạch.<br>- `AudioPlayer.ts`: phân kênh BGM / SFX / Voice độc lập âm lượng. | - Không dùng Web Components / Shadow DOM hoặc hệ thống lưu IndexedDB riêng của Monogatari (OLW lưu tiến trình trong backend `WorldBackend` + local NPC state). |
| 4 | `renpy/renpy` | `master` @ `e4e42df4ca0033b5a04ce55513ce61a83a3778ae` | `MIT` (`sphinx/source/license.rst`) | `renpy/display/{predict.py,transform.py,transition.py,movetransition.py,behavior.py,ime.py,layout.py,screen.py,viewport.py}` | - `predict.py`: cơ chế **predictive preloading** ảnh/sprite kế tiếp trước khi người chơi bấm sang thoại tiếp theo (cực kỳ quan trọng cho mobile 4G/Wi-Fi).<br>- Theo dõi tập `seenNodeIds` để **Skip Read** chỉ tua đoạn đã đọc và tự dừng tại câu mới hoặc lựa chọn.<br>- `transform.py` / `transition.py`: ATL transform (ease pan/zoom/alpha crossfade).<br>- `ime.py`: tôn trọng bộ gõ IME hệ thống. | - Không dùng Python/Pygame/SDL2 runtime hay ngôn ngữ `.rpy`. |
| 5 | `a544jh/WebVn` | `master` @ `80977d830d4b91622f458b228855c3f7e0729fb8` | `ISC` (`package.json`) | `src/{AppShell.ts,Renderer.ts,reactRenderer,domRenderer,assetLoaders,yamlParser,chrome,core,types}` | - Kiến trúc tách rạch ròi **`core` VM (pure TypeScript) + `Renderer` interface + `reactRenderer` + `assetLoaders`**. Phù hợp 100% với ranh giới `src/shared/` (thuần TS) ↔ `src/features/` (React UI) của OLW. | - Không dùng `yamlParser` hoặc `domRenderer` trực tiếp vì OLW định nghĩa script typed TypeScript có kiểm tra type lúc build. |
| 6 | `aedenthorn/StardewValleyMods` | `master` @ `df1b23959255efda4aa8bb95a646f11536a3caf2` | `GPL-3.0` (copyleft — **CHỈ học ý tưởng, không copy code**) | `ImmersiveToolbar/{CodePatches.cs,Methods.cs,ModConfig.cs,ModEntry.cs}`<br>`DialogueDisplayFramework/{CodePatches.cs,DialogueDisplayData.cs,ModConfig.cs,ModEntry.cs}`<br>`StardewVN/{CodePatches.cs,Data,Menus,Methods.cs,ModConfig.cs,ModEntry.cs}`<br>`CustomToolbar` | - `StardewVN`: chứng minh cách biến hội thoại nông trại top-down thành lớp Visual Novel có chân dung đứng, nền mờ & menu điều khiển nhanh mà không phá vỡ game loop gốc.<br>- `ImmersiveToolbar`: nguyên tắc tự động dời/thu gọn thanh công cụ khi vùng chân màn hình bị che hoặc theo ngữ cảnh sử dụng. | - **Cấm tuyệt đối copy code GPL-3.0**; toàn bộ implementation trong OLW viết bằng TypeScript sạch dưới MIT/internal repo. |
| 7 | `zeroichi666/wice` | `master` @ `cb4bf16cac15246bd857c5cbbcd2732b8b482e21` | Chưa khai báo License / All Rights Reserved | `.gitignore, README.md, backend, frontend` (React 18 + Phaser 3 + TS + Vite + Zustand + Laravel 11) | - Quan sát mô hình phân tách client React+Phaser và server-authoritative transaction cho multiplayer. | - Không tham khảo/sao chép code vì không có giấy phép mở. |

---

## B. Kiểm toán hiện trạng Our Little World & Phân tích rủi ro

### 1. Kiểm toán hệ thống hội thoại hiện tại (`NpcDialogueOverlay.tsx` & `npcDialogueRegistry.ts`)
Qua kiểm tra trực tiếp `src/features/npc/NpcDialogueOverlay.tsx` (427 dòng) và `src/shared/npc/npcDialogueRegistry.ts` (1181 dòng):

- **Tác dụng hiện tại:**
  - Hỗ trợ 7 NPC đã có hồ sơ tại `NPC_PROFILES`: **`bac_hai`** (*Bác Hai — Chủ vườn & Tiệm hạt giống*), **`co_lan`** (*Cô Lan*), **`chu_tu`** (*Chú Tư*), **`be_na`** (hiển thị *Bé An*), **`ong_minh`**, **`thi_truong`**, **`bac_loc`**.
  - Có `selectHadesDialogueLine()` chọn câu thoại theo ngữ cảnh (`mapId`, `affinity`, `errandStatus`, `talkCount`, `seenLineIds`), có hệ thống errand (`makeErrandNodes`) và handoff action (`open_seed_shop`, `open_shipping`, `open_workshop`, v.v.).
  - `NpcDialogueOverlay.tsx` (dòng 37–120) dùng `NpcPixelPortrait` vẽ `<svg viewBox="0 0 24 24" width={72} height={72}>` dạng block pixel nhỏ; `requestAnimationFrame` chạy hiệu ứng gõ chữ `charsPerMs = 0.095` (dòng 203).
- **Khoảng trống lớn khiến "chưa giống Japanese ADV / eroge":**
  1. **Bố cục giống hộp menu chức năng:** Chân dung 72×72 quá nhỏ đặt cạnh card thông thường, không có **standing sprite / bust bán thân** ở sân khấu (Left/Center/Right), không có chiều sâu nền/blur thế giới hay hiệu ứng cánh hoa/nắng chiều.
  2. **Thiếu điều khiển chuẩn VN:** Không có **Backlog** (lịch sử thoại), **Auto**, **Skip Read** (chỉ tua đoạn đã đọc), **Hide UI** (ngắm nhân vật/cảnh), **Config** (tốc độ chữ, độ trễ Auto, âm lượng BGM/SFX/Voice riêng).
  3. **Thiếu trình diễn đa tầng & camera choreography:** Hiện chỉ có `fullText.slice(...)` + 1 lớp `choices`; chưa có chuỗi đa câu thoại liên hoàn có biểu cảm đổi theo từng câu, biến kịch bản (`storyVars`), điều kiện rẽ nhánh thật, hay pan/zoom/fade sân khấu.
  4. **Side-effect gắn chặt lúc mở UI:** Dòng 150–151 của `NpcDialogueOverlay.tsx` gọi `recordNpcConversation(...)` và `saveNpcRelationshipState(...)` ngay trong `useState` initializer khi mở modal — nếu đưa thẳng vào ADV replay/Backlog/branch mới mà không tách lớp Runner/Handoff sẽ dễ ghi trùng hoặc kích hoạt giao dịch sai thời điểm.
  5. **Gõ chữ cắt chuỗi theo `.length` UTF-16 (`fullText.slice` / `Math.floor`):** Có nguy cơ cắt ngang tổ hợp dấu hoặc surrogate pair (emoji/ký tự đặc biệt) nếu không tách theo **grapheme cluster (`Intl.Segmenter`)**.

### 2. Kiểm toán thanh Hotbar Desktop hiện tại (`desktopHud.ts` & `useDesktopHotbarPosition.ts`)
Qua kiểm tra trực tiếp `src/shared/viewport/desktopHud.ts` (41 dòng), `src/features/home/DesktopHud.tsx`, `src/features/home/WorldClockHud.tsx`, và `src/features/home/useDesktopHotbarPosition.ts` (132 dòng):

- **Đã có sẵn nền tảng tốt:**
  - `DESKTOP_HUD_STORAGE_KEY = 'olw:desktop-hud:v1'` lưu `scale` (`0.85 | 1 | 1.15 | 1.3`) và `hotbar` (`'auto' | 'top' | 'bottom'`).
  - `HOTBAR_SWITCH_DELAY_MS = 180` tạo độ trễ chống nhấp nháy.
  - `useDesktopHotbarPosition.ts` đã khóa chuyển vị trí trong lúc giữ chuột (`pointers.size`), giữ phím (`keys.size`) hoặc đang kéo (`dragging`).
  - `desiredHotbarPosition(position, avatar, bottomBar)` đang so sánh va chạm trực tiếp theo hộp chữ nhật `bottomBar` với `margin = position === 'bottom' ? 12 : 38`.
- **Điểm cần nâng cấp trong HUD.1:**
  1. **Ngưỡng theo hộp cố định chưa trực quan bằng % chiều cao viewport (`y >= 72%` chuyển lên trên, `y <= 38%` về lại dưới):** Khi zoom thay đổi (`1×–3×`) hoặc người chơi đi sát rìa dưới không hẳn trùng ngay `bottomBar` nhưng bị thanh hotbar làm vướng tầm nhìn ruộng/ao dưới cùng, quy tắc % viewport + hysteresis kết hợp va chạm hộp sẽ ổn định hơn hẳn.
  2. **Thiếu ma trận khóa ngữ cảnh đầy đủ:** Hiện mới khóa theo `pointers/keys/dragging` + `blocked`. Cần khóa rõ khi: **đang hover chuột lên hotbar**, **đang mở ADV dialogue**, **đang mở modal khác**, **đang dùng công cụ**, hoặc **ở chế độ mobile layout**.
  3. **Hiệu ứng đổi chỗ & tránh va chạm Top HUD / Clock:** Chuyển vị trí chỉ được **fade + trượt sát mép tương ứng** (`top` trượt từ mép trên, `bottom` trượt từ mép dưới — tuyệt đối không bay băng qua giữa màn hình), tôn trọng `prefers-reduced-motion`, và phải né `WorldClockHud` / `desktop-hud__left` ở đỉnh màn hình.

### 3. Phân tích rủi ro & Biện pháp kiểm soát
| Rủi ro | Nguyên nhân gốc | Biện pháp bắt buộc trong ADV.1 & HUD.1 |
|---|---|---|
| **Rủi ro #1: Đứng game / block partner trong Multiplayer** | Tạm dừng toàn thế giới khi người chơi đang đọc VN dài. | **Non-blocking local stage:** Trong chế độ *Solo*, partner vẫn tự do di chuyển/tưới cây ngoài thế giới; `WorldScene` chỉ tạm khóa input di chuyển cục bộ (`paused`), vẫn nhận sync presence/world state. Chế độ *Couple* tùy chọn mời cùng xem cảnh quan trọng mà không ép đồng bộ nếu partner từ chối. |
| **Rủi ro #2: Lặp lại / sai lệch giao dịch gameplay** | Shop, thùng gom, trừ xu, cộng vật phẩm hoặc cập nhật errand bị chạy lại khi xem Backlog, bật Auto hoặc Skip. | **Strict Side-Effect Isolation:** `AdvRunner` chỉ phát ra `AdvHandoffIntent` thuần dữ liệu (VD: `{ type: 'open_seed_shop', npcId: 'bac_hai', discountTag }`) tại node kết thúc hoặc khi bấm xác nhận. Lớp `WorldBackend` chỉ thực thi transaction **1 lần duy nhất** khi người dùng chủ động xác nhận handoff, **không bao giờ** bên trong renderer, backlog, auto hay skip. |
| **Rủi ro #3: Cắt dấu Tiếng Việt & lỗi bộ gõ Telex** | Cắt `.slice(0, n)` trên UTF-16 code units; hotkey `Space/1..9/H` nuốt phím khi đang gõ text. | Tách chuỗi bằng `Intl.Segmenter('vi', { granularity: 'grapheme' })` (có `[...text]` fallback). Toàn bộ phím tắt ADV & Hotbar bỏ qua sự kiện khi `e.isComposing || e.keyCode === 229` hoặc focus nằm trong `<input>/<textarea>`. |
| **Rủi ro #4: Nặng tải trên iPhone / mạng di động** | Tải toàn bộ portrait hi-res và audio trước khi cần dùng. | Chỉ preload đúng nhân vật + biểu cảm của **node hiện tại + 1 bước nhìn trước**; dùng lazy `import()` và asset nhẹ tối ưu WebP/SVG. |

---

## C. Kiến trúc ADV.1 — Japanese Visual Novel Presentation Engine

### 1. Sơ đồ phân tách module (Pure TS ↔ React UI ↔ WorldBackend)
```
src/shared/adv/                  (Thuần TypeScript, 0 phụ thuộc DOM/React/Phaser)
  ├── advTypes.ts                (AdvScript, AdvNode, AdvChoice, AdvCondition, AdvCameraCue, AdvHandoffIntent)
  ├── advRunner.ts               (State machine thuần: step, settleOrAdvance, evaluateCondition, history, seenNodes)
  ├── advGrapheme.ts             (Intl.Segmenter Vietnamese grapheme slicer)
  └── scripts/bacHaiEvening.ts   (Kịch bản chuẩn cho Bác Hai — pilot đầu tiên)

src/features/adv/                (React Presentation Layer + WebAudio/Asset Preloader)
  ├── AdvStageModal.tsx          (7 lớp render tách biệt, quick menu, keyboard/touch shortcuts)
  ├── AdvPortraitLayer.tsx       (Standing bust trái/giữa/phải, crossfade biểu cảm, fallback badge nếu thiếu ảnh)
  ├── AdvDialogueBox.tsx         (Glassmorphism hộp thoại phong cách FAVORITE/Yuzusoft/SAGA PLANETS + furigana-free Vietnamese)
  ├── AdvBacklogModal.tsx        (Nhật ký thoại read-only, audit-safe)
  ├── AdvConfigDrawer.tsx        (Text speed, Auto delay, BGM/SFX/Voice volume, Quick/ADV/Cinematic tier)
  └── advAudioController.ts      (Độc lập kênh BGM / SFX / Voice blip)

Handoff Boundary (App / Interaction Layer)
  └── onHandoff(intent: AdvHandoffIntent) -> Chỉ thực thi 1 lần qua WorldBackend (open_seed_shop, open_shipping, accept_errand...)
```

### 2. Kiến trúc 7 lớp hiển thị (Visual Stack)
1. **Lớp 1 — World Backdrop & Dimmer:** Ảnh chụp/lớp thế giới game hiện tại được làm mờ nhẹ (`backdrop-filter: blur`) + phủ tông hoàng hôn/buổi tối dịu mắt.
2. **Lớp 2 — Camera Transform Container:** Biến đổi khung cảnh + nhân vật theo hệ tọa độ tâm `(0, 0)` lấy cảm hứng từ TyranoScript (`panX`, `panY`, `zoom`, `fade`, `reset` mượt mà).
3. **Lớp 3 — Portrait Stage:** Tối đa 3 vị trí (`left`, `center`, `right`). Nhân vật đang nói sáng rõ & nhích nhẹ scale (`1.0 → 1.03`), nhân vật im lặng dịu sáng (`brightness(0.76) saturate(0.85)`). Hỗ trợ 5 biểu cảm (`warm`, `happy`, `curious`, `surprised`, `shy`) crossfade mượt; nếu thiếu asset ảnh thật sẽ tự hiện **Placeholder SVG + huy hiệu cảnh báo rõ ràng** (không vỡ layout).
4. **Lớp 4 — Atmospheric VFX:** Hạt sáng hoàng hôn / cánh hoa bay nhẹ (tắt tự động khi bật `prefers-reduced-motion`).
5. **Lớp 5 — Dialogue Glass Box:** Nền kính kem ấm / rượu vang dịu mang hơi hướng FAVORITE / Yuzusoft / SAGA PLANETS, viền chỉ vàng góc cổ điển, nameplate nổi bật kèm vai trò NPC, chấm hoa/lông vũ nhấp nháy cuối dòng.
6. **Lớp 6 — Quick Controls Bar:** `Nhật ký (Backlog)` · `Tự động (Auto)` · `Tua đã đọc (Skip Read)` · `Ẩn khung (Hide UI)` · `Cài đặt (Config)` · `Cấp độ trình diễn (Quick / ADV / Cinematic)` · `Đóng`.
7. **Lớp 7 — Choice Overlay & Isolated Handoff:** Lựa chọn rẽ nhánh hiển thị chính giữa/dưới rõ ràng trên cả Desktop & Mobile; các hành động mở tiệm / giao hàng kích hoạt modal Handoff độc lập.

### 3. Hai trục chế độ linh hoạt
- **3 cấp độ trình diễn:**
  - **Quick:** Khung thoại gọn, hiện chữ nhanh, bỏ qua hiệu ứng camera — phù hợp mua nhanh hạt giống hằng ngày.
  - **ADV (Mặc định):** Đầy đủ chân dung bán thân, biểu cảm, hiệu ứng gõ chữ click-1 hoàn tất / click-2 sang câu, Backlog/Auto/Skip.
  - **Cinematic:** Mở rộng tỷ lệ khung điện ảnh (thanh letterbox nhẹ), bật camera pan/zoom + hạt sáng môi trường cho các đoạn tâm tình hoặc sự kiện cặp đôi.
- **2 ngữ cảnh chơi:**
  - **Solo (Mặc định multiplayer không chặn):** Chỉ người chơi cục bộ xem ADV; bạn đồng hành vẫn đi lại bình thường.
  - **Couple (Sự kiện cặp đôi):** Hiện huy hiệu trạng thái bạn đồng hành ("Nắng đang ở cạnh vườn"), cho phép cùng đọc kịch bản chung nhưng vẫn đảm bảo không khóa cứng client còn lại.

---

## D. Đặc tả HUD.1 — Desktop Adaptive Hotbar (Vị trí thích ứng theo avatar)

### 1. Máy trạng thái & Ngưỡng kích hoạt
- **Chế độ mặc định (Dynamic = Bật):**
  - Trạng thái khởi đầu: **`BOTTOM`** (thanh công cụ neo cạnh dưới, chừa `14px` lề).
  - Tính tỷ lệ vị trí Y tâm/chân avatar cục bộ trên viewport canvas chuẩn hóa `avatarYRatio ∈ [0, 1]` (`0` là mép trên, `1` là mép dưới).
  - **Chuyển `BOTTOM` → `TOP`:** Khi `avatarYRatio >= 0.72` (**72%** chiều cao viewport) giữ ổn định tối thiểu `dwellMs` (`180–250ms`).
  - **Trở lại `TOP` → `BOTTOM`:** Khi `avatarYRatio <= 0.38` (**38%** chiều cao viewport) giữ ổn định tối thiểu `dwellMs` (`180–250ms`).
  - **Vùng đệm Hysteresis (`38% < avatarYRatio < 72%`):** Giữ nguyên vị trí hiện tại để triệt tiêu hoàn toàn hiện tượng rung/giật khi người chơi đứng ở giữa màn hình hoặc qua lại mép ngưỡng.
- **Chế độ cố định (Dynamic = Tắt):** Cho phép chọn cứng **Trên (`top`)** hoặc **Dưới (`bottom`)**, lưu vào `localStorage` (`olw:desktop-hud:v1`).

### 2. Điều kiện khóa chuyển chỗ (`LOCKED` — đóng băng ngay lập tức)
Thanh hotbar **tuyệt đối không đổi vị trí** khi bất kỳ cờ khóa nào sau đây bật:
1. Đang kéo/thả vật phẩm trong túi đồ hoặc thanh công cụ (**Drag/Drop**).
2. Đang thi triển hành động/dùng công cụ (**Tool Use**: vung cuốc, tưới nước, quăng cần).
3. Con trỏ chuột đang nằm trên thanh hotbar (**Hotbar Hover**).
4. Đang mở hội thoại **ADV Dialogue** hoặc bất kỳ hộp thoại **Modal** nào.
5. Người chơi đang giữ phím/chuột di chuyển chủ động (kế thừa từ `useDesktopHotbarPosition.ts` để thanh không nhảy ngay dưới tay đang thao tác).
6. Giao diện ở **Mobile mode** (mobile dùng bố cục điều khiển riêng đã giải xung đột bởi `mobileHudLayout.ts`).

### 3. Quy tắc chuyển động & Né va chạm
- **Edge-only swap (chỉ trượt/mờ tại mép, KHÔNG băng qua tâm màn hình):** Khi đổi từ `BOTTOM` sang `TOP`, thanh ở dưới fade-out + dịch chuyển nhẹ xuống dưới (`translateY(0 → +14px), opacity(1 → 0)`), sau đó neo thẳng vào đỉnh và fade-in từ mép trên (`translateY(-14px → 0), opacity(0 → 1)`).
- **`prefers-reduced-motion`:** Đổi vị trí tức thì với fade nhẹ `<= 80ms` hoặc không dịch chuyển.
- **Né Top HUD & World Clock:** Vị trí `TOP` căn giữa với `max-width` chừa an toàn hai bên cho `desktop-hud__left` và `WorldClockHud` bên phải (hoặc tự xếp gọn bên dưới hàng trạng thái trên màn hình desktop hẹp `<= 1024px`).

---

## E. Danh mục tài nguyên còn thiếu & Phương án Fallback

| Hạng mục | Hiện trạng trong repo | Thiếu cho ADV.1 đầy đủ | Phương án Fallback tức thời (Zero-blocker) |
|---|---|---|---|
| **Standing busts / Chân dung bán thân (7 NPC + 2 người chơi)** | Chỉ có 72×72 pixel SVG (`NpcPixelPortrait`) và sheet pixel 16px di chuyển. | Mỗi nhân vật cần tối thiểu bộ bán thân rõ nét kích thước UI (512–900px) với **5 biểu cảm**: `warm`, `happy`, `curious`, `surprised`, `shy`. | Dùng **Inline SVG/Canvas vector bust phân lớp** (trong prototype đã dựng đủ 3 nhân vật × 5 biểu cảm) + badge cảnh báo rõ ràng cho sprite chưa có art cuối cùng. |
| **CG sự kiện đặc biệt cặp đôi** | Chưa có CG minh họa cảnh đêm/lễ hội. | 3–5 tranh CG 16:9 cho các mốc sự kiện cặp đôi. | Lớp Backdrop + Camera zoom vào cảnh pixel thế giới thực kết hợp hạt sáng & filter màu ấm. |
| **Khung trang trí & Huy hiệu VN** | Đang dùng CSS/wood border 9-slice của nông trại (`panel_wood.png`). | Bộ khung ADV bán trong suốt chỉ vàng & hoa văn góc riêng cho ADV mode. | Xây bằng thuần CSS gradient + vector SVG góc (nhẹ ~0 KB request mạng). |
| **Âm thanh thoại (Voice blip) & SFX VN** | Đã có `gameAudioManager` và nhạc nền local (`public/assets/private-audio/`). | Voice tone riêng theo từng NPC (trầm cho Bác Hai, trong trẻo cho Mây/Cô Lan) + SFX mở nhật ký/lựa chọn. | Bộ tổng hợp **WebAudio pentatonic + tone blip** nhẹ, tôn trọng nút tắt/chỉnh âm lượng riêng. |

---

## F. Checklist nghiệm thu & Kế hoạch triển khai theo Milestone

### Checklist nghiệm thu Prototype (trước khi duyệt code thật)
- [ ] Giao diện ADV mang không khí ấm áp, lãng mạn, giàu chi tiết của Japanese VN (FAVORITE / Yuzusoft / SAGA PLANETS) nhưng hòa hợp màu sắc ấm của OLW.
- [ ] Click 1 hoàn tất câu đang gõ → Click 2 mới sang câu tiếp theo; tách chữ tiếng Việt không lỗi dấu.
- [ ] Đủ **Backlog**, **Auto**, **Skip Read** (dừng ở câu chưa đọc & lựa chọn), **Hide UI**, **Config**.
- [ ] Đủ 3 cấp **Quick / ADV / Cinematic** và toggle **Solo / Couple**.
- [ ] Shop Handoff hoạt động tách biệt, **Side-Effect Audit Counter = 0** trong suốt quá trình mở Backlog/Auto/Skip.
- [ ] Responsive hoàn chỉnh trên Desktop, Mobile Landscape và Mobile Portrait.
- [ ] Adaptive Hotbar chuyển chính xác tại ngưỡng `72%` / `38%`, giữ yên trong vùng hysteresis và đóng băng khi bật bất kỳ lock nào, animation không bay ngang giữa màn hình, lưu `localStorage` ổn định.

### Kế hoạch triển khai theo Milestone (sau khi chủ dự án duyệt prototype)
1. **Milestone ADV.1a — Lõi máy trạng thái & Thí điểm Bác Hai:**
   - Xây `src/shared/adv/` (unit test đầy đủ grapheme + state transitions + side-effect isolation + Skip Read).
   - Xây `src/features/adv/` với đầy đủ Quick/ADV/Cinematic, Backlog, Auto, Skip, Hide, Config và pilot kịch bản **Bác Hai** (handoff `open_seed_shop`, `open_shipping`, errand).
2. **Milestone ADV.1b — Mở rộng 6 NPC còn lại & Bộ chân dung bán thân:**
   - Chuyển đổi toàn bộ `NPC_PROFILES` (`co_lan`, `chu_tu`, `be_na`, `ong_minh`, `thi_truong`, `bac_loc`) sang hệ script ADV có rẽ nhánh và camera cues; gắn artwork chính thức khi bộ artist hoàn thiện.
3. **Milestone HUD.1 — Nâng cấp Adaptive Hotbar trên `useDesktopHotbarPosition.ts`:**
   - Bổ sung ngưỡng `38% / 72%` kết hợp kiểm tra va chạm thực tế, khóa hover/modal/ADV/tool-use, edge-only transition + `prefers-reduced-motion`, UI cài đặt bật/tắt dynamic & trên/dưới.
