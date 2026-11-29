# M3g-C — Câu cá trong thế giới OLW

**C1 chơi được trên Dev LAN. C2 Cloud đang chờ các phụ thuộc bên dưới.**

## Baseline và commit

Worktree `C:/Users/admin/Downloads/OLW-feat-m3g-c-fishing-world-integration`, nhánh `feat/m3g-c-fishing-world-integration`.

| Mốc | Commit đã kiểm |
| --- | --- |
| HEAD lúc tiếp tục sau R4 | `6398f13959cdd595e2ca9e5134fcc519eb70ff00` |
| Checkpoint R4 trước rebase | `0a92a471b8af06ab2dcb1b3b3f8bd70d9b46459e` |
| origin/main sau fetch | `12e8d0c7fece8a3d1b5b79f8edd875fb3fa5ed10` |
| R4 sau rebase, baseline trực tiếp của C1 | `7edb1bc6f7bc8f07f44fa10d83b00464816bcf9a` |
| Triển khai và kiểm thử C1 | `867d966b26bd7d574a6eabc6e74e45d5c0d8b02f` |

Main chứa RC3.2 `3a03812`, Inventory Hotfix `5be8de5`, INV.2 `337b068`, M3d/M3e `5b8ce18`, NET.2/2.1 `b89494b`, ENV `c097e3c` và `0affdf1`, actor Phaser trên server `8597489` và ADMIN.1 `351ce3d`. INV.2 ở baseline là cổng Dev LAN. Phase A v7 `ec68fed`, trình bày Phase B `11c5d88` và bản LAN HTTP/v8 `a0893f1` nằm trên nhánh C1 sau rebase. R4 ở commit riêng. Lịch sử M3g-C chưa được hợp nhất vào main.

## Chơi thử

Mở [OLW qua Wi-Fi](http://10.172.185.128:4404/?extended-world=1) hoặc [OLW trên máy host](http://127.0.0.1:4404/?extended-world=1). Máy host đã tạo nhà Dev LAN thử nghiệm với save riêng. Hai người dùng danh tính Mây và Nắng tương ứng.

1. Trong nhà, mở **Ba lô** và chọn **Nhận dụng cụ cơ bản**. Nếu cần câu đã ở Kho nhà, đưa cần vào hàng nhanh. Cầm cần bằng ô hàng nhanh tương ứng.
2. Tới **Đồng ruộng**, bờ ao phía trên bên phải. Ô bờ ao đã kiểm thử là `(51,11)`. Dùng **J** hoặc nút **Câu cá** trên màn hình cảm ứng.
3. Kiểm tra dây, lưỡi, mồi rồi chọn **Quăng cần**. Máy chủ tìm ô nước hợp lệ gần nhất, xác định loài và mở đúng trò. Câu xong có thể quay lại bờ và mở **Sổ cá** từ màn chọn đồ câu.
4. Khi tải lại hoặc mất kết nối, trở lại điểm câu và mở lại trong vòng 90 giây tính từ lúc quăng. Hủy bằng nút **Đóng** hoặc **Esc** sẽ chốt hao mòn. Hai người có thể đứng cùng bờ và câu độc lập.

Chạy lại từ worktree C bằng PowerShell.

```powershell
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY='1'
$env:VITE_OLW_PHYSICAL_INVENTORY='1'
$env:OLW_DEV_LAN_STATE_FILE='.dev-lan-state-inv2-m3gc-playtest.json'
npm run dev -- --host 0.0.0.0 --port 4404 --strictPort
```

Dùng IPv4 Wi-Fi hiện tại nếu địa chỉ máy host thay đổi. Quy trình LAN HTTP dùng ID từ `fishingCastId.ts`, có UUID v4 từ `crypto.getRandomValues()`. Seed và ID encounter tiếp tục do Node sinh; cast ID của trình duyệt chỉ dùng để thử lại cùng yêu cầu.

## C1 — Đường tích hợp và giao dịch

- `MainGameInteractionLayer → App → DevLanFishingModal → FishingProductionView`. World dùng điểm câu và hệ thống xử lý J/cảm ứng hiện có. Module M3g tải theo nhu cầu. Luồng câu legacy được khóa trên relay INV.2 đã bật C1; build Cloud giữ các chốt DEV hiện có.
- `devLanWsHub.getActivePlayerPosition → devLanFishingSite`. Máy chủ kiểm map và vị trí từ movement đã nhận trong 8 giây, bán kính tương tác, lớp nước, tầm theo thuộc tính cần và đường đi của dây qua lưới collision. Có ao Meadow, suối ở rừng và vịnh. `devLanFishingSite` chụp giờ, mùa và thời tiết từ `worldRules` lúc quăng. Mưa và giông map thành rain, các loại còn lại kể cả tuyết thành clear. Mốc ngày 07–21, chạng vạng 21–23, đêm 23–05. Khoảng chuyển sáng 05–07 dùng giá trị `dusk` tương thích enum M3g.
- `GET/POST /api/dev-lan/fishing?worldId=… → worldFishingService → progressionAuthority`. GET lấy đồ câu, journal và lượt đang mở. POST nhận cast, checkpoint, resume hoặc cancel, với schema từ chối loài, mode, seed, kết quả và chỉ số máy khách gửi thêm. Cùng cast ID và payload trả đúng lượt cũ. Một người có tối đa một lượt hoạt động. C1 gửi tối đa 96 thay đổi input trong mỗi checkpoint, với nhịp gửi khoảng 350 ms. Replay vẫn fixed tick và meta đồng bộ đối tác chỉ phát khi đổi pha hoặc chốt kết quả.
- `devLanWorldFishing → physicalQueue → saveDb`. Gắn lượt với món thật trong INV.2 trên cả rod instance và ID stack/slot của dây, lưỡi và mồi. Cùng hàng đợi với move, trade và các thao tác kho. Khi chốt, receipt, wear, tiêu hao, cá nhận được, số lượt bắt và ngày bắt đầu tiên được lưu trong một lần ghi file tạm rồi đổi tên. Commit lỗi hoàn tác bản nháp trong bộ nhớ. Receipt theo encounter ID giữ nguyên qua thử lại và restart. Cá dư đi vào **Đồ giữ hộ**.
- Lease 90 giây giữ nguyên. Khi reload, dùng tick cuối máy chủ đã nhận. Khi hủy, client cố gửi checkpoint còn chờ trước khi chốt. Các tick chưa được xác nhận khi mất mạng có thể mất; hao mòn khi quăng và wear đã xác nhận được chốt. Nếu không gửi được yêu cầu hủy, có thể quay lại cùng lượt. Hết lease được quét tại yêu cầu câu/kho kế tiếp và không phát cá. Cooldown từ lúc quăng là 4 giây. Hủy một lượt vẫn có hao mòn hoặc mất mồi tiêu hao theo quy tắc authority hiện có.
- Hiệu ứng world dùng renderer Phaser và sự kiện WS sẵn có, đồng bộ người câu, map, ô nước và pha. Năm lối chơi, replay v7, độ rộng vùng xanh v8 tăng 18% ở Ghìm dây và Bám cá, xác suất loài, nhiều pha, độ bền và art Phase B dùng lại từ trước.

## C1-HF — Lấy cần và chọn bộ đồ câu

- Nếu kéo cần từ Kho nhà lên ô đang có dụng cụ cơ bản gắn với Ba lô, cần vào ô đã chọn và dụng cụ cũ dời sang một ô trống trong Ba lô. Tủ vẫn yêu cầu đứng đúng tầm, các ô khóa vẫn bị chặn. Nếu hết chỗ, dọn một ô hoặc lấy cần vào một ô trống.
- Màn chuẩn bị chọn cần, dây, lưỡi và mồi từ các chồng thật trong Ba lô. Cần đang cầm được ưu tiên. Chọn cần trong màn này cũng dùng được khi cần nằm ở hàng Ba lô khác. Mồi giun mặc định vẫn dùng được theo quy tắc C1. Độ khó, tầm quăng, hao mòn và phần thưởng dùng cùng logic C1.
- `PixelItemSlot` dùng CSS `nuvora-sl` sẵn có, nhận SKU qua `CatalogSkuIcon` hoặc art riêng của thiết bị gọi, số lượng và trạng thái chọn/khóa. Picker và chỉ số riêng của câu cá nằm trong module fishing. Cùng hợp đồng này có thể dùng cho kho, cửa hàng và chế tạo khi các giao diện đó được duyệt.
- Trong worktree `C:\Users\admin\Downloads\OLW-fix-m3g-c1-hf`, chạy các dòng PowerShell phía trên với tên save riêng mới dạng `.dev-lan-state-inv2-m3gc-hf-*.json`. Nếu muốn thử save cũ, sao chép file trước. Vào nhà, lấy cần từ tủ rồi nhận bộ cơ bản nếu thiếu dây/lưỡi. Ra bờ ao, mở màn chuẩn bị bằng J hoặc nút cảm ứng, chọn bốn ô và quăng thử.

C1-HF qua 41 ca Vitest mục tiêu và một ca Playwright cảm ứng. Build, typecheck và production guard qua. Safari/PWA trên iPhone thật vẫn chờ chủ dự án nghiệm thu.

## Kiểm chứng

- **56 test Vitest tập trung** qua, gồm authority, năm mode, replay v7/v8 và tỷ lệ 18%, UUID, giới hạn vị trí, thời tiết giữa lượt, nhận thưởng khi đầy túi, giữ slot, hai actor, hủy/hết hạn và idempotency. Test relay thật chặn ghi file tạm ngay khi chốt một catch, restart rồi gửi lại replay; cuối cùng có đúng một cá, một lần trừ độ bền và một mục nhật ký.
- **3 ca Playwright C1 qua IP Wi-Fi**. Desktop kiểm bấm J với đồ thật, hai client cùng câu, WebSocket gửi đúng ô nước, reload và từ chối ép seed. Chromium cảm ứng kiểm dọc/ngang, giữ chạm, touchcancel, thoát input, HUD còn trong viewport, không cuộn và một lượt đi tới kết quả cá thoát. Trình duyệt thật của bài test báo `isSecureContext=false` và không có `crypto.randomUUID`. Chưa nghiệm thu trên iPhone Safari/PWA hoặc Android phần cứng. Còn 4 ca hồi quy world controls phù hợp thiết bị đã chạy qua gồm J, hotbar/WASD, gamepad và nút cảm ứng.
- Typecheck trong production build, lint, production build, production guard và private asset verify đều qua. Lint báo ba cảnh báo Fast Refresh có sẵn. Build còn cảnh báo chunk lớn. Full suite chưa chạy trong đợt tập trung này. Hai suite Canvas/jsdom kế thừa được ghi ở Phase B.
- Đo nhanh 90 khung Chromium tại cùng khu ao, mỗi cấu hình đo một lần. p95 là **33,4 ms** khi đứng trong world và **33,4 ms** khi hai client cùng câu. Heap client được lấy qua CDP lần lượt **37,0 MiB** và **37,6 MiB**. Số đo phụ thuộc máy, GC và mức tải. Chưa đo độ ổn định bộ nhớ qua nhiều vòng, thiết bị thật hoặc các tổ hợp đông hiệu ứng. Kết nối thêm tối đa khoảng 2,9 checkpoint HTTP mỗi giây trên mỗi người đang câu, cộng sự kiện đổi pha và giao dịch. Không thêm asset.

## C2 — Cloud và nghiệm thu còn lại

- `supabaseBackend.ts` đang dùng `inventory_get` và các RPC tồn kho theo số lượng. Cần adapter `PhysicalInventoryBackend` với slot, instance, condition, quyền sở hữu, dự trữ và overflow tương đương INV.2; các thao tác move/trade/sell/repair phải tra cùng reservation. Chưa có adapter hoặc migration tương ứng trên main.
- Cần dịch vụ cloud xác thực actor/room theo phiên Supabase, lấy vị trí và collision từ cùng nguồn thẩm quyền multiplayer và snapshot ENV từ giờ, mùa và thời tiết chính thức. Supabase Realtime hiện không cung cấp relay NET.2/2.1 Dev LAN như một runtime cloud cho câu cá.
- Cần lưu bền active encounter, replay/checkpoint, cast trùng và settlement trong giao dịch cloud. Giao dịch phải khóa hồ sơ người câu và món đang giữ, đảm bảo khóa duy nhất cho cast và receipt, đồng thời áp debit, wear, reward, overflow và collection trước commit. Cần RLS/RPC cho đúng thành viên và bộ kiểm thử concurrency, timeout, restart và hai thiết bị. C1 không tạo thêm database hoặc transport để thay thế.
- C1 cung cấp bộ cơ bản từ Ba lô và Mồi giun miễn phí. Catalog bán toàn bộ bậc cần, dây, lưỡi, mồi, dịch vụ thay/sửa thiết bị sau khi hỏng và journal mở rộng còn thiếu. Dữ liệu nhật ký hiện lưu số lượng và thời điểm bắt đầu tiên, màn hình nhẹ hiện số lượng theo loài đã bắt. Còn nghiệm thu thực tế luồng mua gear, hành vi partner đến giữa pha, tất cả mode từ UI world, hao mòn qua nhiều lượt và đo bộ nhớ nhiều vòng.

## Sau M3g-C

| Đợt | Phạm vi đã ghi nhận từ R4 |
| --- | --- |
| M3g-D1 | Quỹ đạo quăng, bobber và cá vùng theo Tideline Fish; cong cần định hướng theo Tidewater; âm thanh CC0 đã xác minh, cue đọc được và đo mobile. |
| M3g-D2 | Kỷ lục chiều dài/cân nặng độc lập, lần bắt đầu tiên và habitat trong journal, chuyên hóa dụng cụ, sửa/craft và kinh tế. |
| M3g-D3 | Thấy đàn cá chung, encounter pool theo ENV, một cá hiếm nhiều pha nổi bật và hành vi versioned. |
| M3g-D4 | Trưng cá/bể cá tùy chọn, chia sẻ khám phá tự nguyện và tương tác nhẹ hai người. |

Xem [lộ trình R4](../research/fishing/R4_FISHING_ROADMAP.md) để biết căn cứ và thứ tự.
