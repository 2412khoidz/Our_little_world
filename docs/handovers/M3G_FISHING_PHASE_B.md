# M3g-B — Trình bày câu cá cho production

## Bản nguồn và nhánh

| Mốc | Commit |
| --- | --- |
| Phase A được báo lần trước | 167a73281f6a29c4c7d6ae785ea98e737dbb4398 |
| Checkpoint thay đổi hard mode v7 chủ dự án đã duyệt | adb18dcd7d5d841aff44261370830fae9ac4f66a |
| origin/main lúc tạo worktree | 2a2419c49cee4cfd481958e4a9d48c0f12107825 |
| Điểm xuất phát Phase B sau khi chuyển Phase A và v7 | fff3a0d77a81a858ec95b2b3fc41cea66c280d0e |
| Commit triển khai cuối Phase B | 4dbbc6cec180d98b8c76639bd0530c64cadb5d21 |

Nhánh feat/m3g-b-fishing-production-art, worktree C:/Users/admin/Downloads/OLW-feat-m3g-b-fishing-production-art. Nhánh Phase A cũ được dùng để checkpoint những file được duyệt. Worktree mới được tạo từ origin/main qua script của repo trước khi chuyển hai commit Phase A sang. Diff với fff3a0d của src/shared/fishing/progression, src/server/fishing, prototypes/fishing và bộ policy kiểm thử Phase A trống. Bản này vẫn ở nhánh riêng.

## Chạy nghiệm thu

Từ worktree Phase B:

    npm exec -- vite --config prototypes/fishing-production/vite.config.mts

Mở [bàn nghiệm thu local](http://127.0.0.1:4401/prototypes/fishing-production/) và chọn một trong năm lượt cố định. Ca Hai chặng dùng chung một cá và canvas khi đổi cơ chế. Tùy chọn Nắng dùng để kiểm lại avatar và cách cầm trái. Các lựa chọn này thuộc harness DEV và được gỡ khỏi màn hình khi vào lượt câu. Module sản phẩm chỉ nhận lượt đã cấp; đồ họa không tạo hoặc thay đổi loài, seed, độ khó, thứ tự chặng hoặc kết quả.

    npm exec -- playwright test -c prototypes/fishing-production/playwright.config.mts
    npm exec -- vite build --config prototypes/fishing-production/vite.config.mts --outDir "$env:TEMP/olw-m3gb-bundle"

Build thứ hai tạo ES module và CSS có thể gắn riêng. Vite build kiểm cả đồ thị import để loại fixtures, sandbox và mã authority máy chủ. Main app hiện phát hành luồng câu RC3. M3g-C sẽ tích hợp module này vào world và mount theo ID lượt câu.

## Hợp đồng tích hợp M3g-C

- Host gọi authority Phase A để nhận FishingEncounter hợp lệ, giữ một bản encounter bất biến và dùng ID lượt làm React key. Host duy trì clock và chỉ cho view đọc snapshot đã có qua readState.
- onAction nhận nhấn/thả và onAim nhận toạ độ steer lượng tử 0 đến STEER_SCALE. Host dồn input theo tick hiện hành và gửi/replay theo cách của authority. View vẽ local từ state và không có tác vụ mạng.
- onRelease trung hòa input khi kết thúc, mất pointer capture, đổi hướng màn hình, mất focus, đóng hoặc unmount. onCancel được gọi ngay để host chốt hủy, lưu độ bền đã mòn và nhả khóa di chuyển của world. onClose dùng để tháo view sau tín hiệu kết quả hoặc nhịp hồi ngắn. Các hàm host nên idempotent.
- Reconnect tải snapshot hợp lệ và giữ cùng ID. Tăng syncEpoch khi bơm snapshot để bỏ input đang giữ và tránh phát lại âm sự kiện. Với đoạn tick lùi, view cũng tự nhả input. Quyền resume, thời gian chờ và hoàn tất đúng một lần do server/host đảm nhiệm.
- Truyền AvatarConfig, Facing8 và avatarSheet đã ghép nếu world có sẵn để tránh ghép lại. Icon theo SKU dùng trong atlas. Việc nối icon vào túi, nhật ký, replay hoàn tất, lưu độ bền và trả thưởng giao dịch theo M3g-C chưa được ghép.

M3g-B vẽ chung pond, stream, coast và underwater bằng canvas, panel OLW 9-slice và lớp HUD cập nhật tối đa 30 lần/giây. Camera, scene, yếu tố hiếm và âm thanh chỉ đọc trạng thái. 11 loài dùng icon và bốn khung bơi riêng từ Coast, Beach & Fishing; thêm đạo cụ cầu gỗ, đá, rong, san hô, tia và bọt từ cùng gói. Farm & Ranch Life cung cấp splash và M3e cung cấp phao, bọt và gợn. [Độ phủ art](../art/M3G_FISHING_ASSET_COVERAGE.md) · [Nguồn, đường dẫn và giấy phép](../art/M3G_FISHING_DONOR_PROVENANCE.md).

## Số đo

Chromium Windows, đo 120 khoảng rAF liên tiếp khi vào lượt và đang ở trạng thái cầm cần. Desktop 1100×820, viewport cảm ứng giả lập 430×932. Dùng cùng máy và trình duyệt cho cả prototype Phase A và module. Số heap là JS used heap của trang DEV, gồm Vite, React và integration harness; không có bộ nhớ texture GPU. Đây là quan sát trên Windows cho màn hình tần số 60 Hz.

| Mẫu | Trung vị / p95 | JS used heap | PNG được tải |
| --- | --- | --- | --- |
| Phase A v7 prototype | 16,7 / 16,7 ms | 2,93 MB | 16 |
| Phase B desktop | 16,7 / 16,7 ms | 24,17 MB | 5 |
| Phase B cảm ứng giả lập | 16,7 / 16,7 ms | 24,24 MB | 5 |

Module có 4 PNG dùng trong canvas và 1 PNG panel CSS, thêm 1 canvas avatar đã ghép khi host chưa cấp sheet. Atlas mới là 13.569 byte PNG và 54.945 byte JSON thô; cả hai nằm ngoài precache và được tải khi mount. Library tách riêng có 159,70 kB JS (44,71 kB gzip) và 14,58 kB CSS (3,78 kB gzip), đã external React. Đây là ngân sách cả library tách riêng, bao gồm cả phần OLW dùng chung. Entry JS của bản main không import module và chi phí khi M3g-C ghép vào world cần đo lại. Chi phí heap của trang DEV tăng khoảng 21 MB so với trang prototype thuần TS. Chưa có số heap hoặc frame time trên thiết bị thật hay profile trận chiến kéo dài.

Bằng chứng nằm ở C:/Users/admin/Downloads/OLW-M3g-B-evidence. Có một contact sheet bảy khung, một video lượt Thư giãn từ cầm cần tới bắt cá và một ảnh dọc Ghìm dây. Video dùng renderer thật với lượt cố định qua harness. Playwright không thay thế kiểm trên iPhone Safari.

## Kết quả kiểm và điểm còn mở

- 51 test focused pass, gồm authority/replay, mô phỏng năm kiểu, hard-mode v7, atlas và hồi quy UI câu cá. Hai bài đo cân bằng mở theo OLW_M3G_BALANCE cũng pass khi chạy với timeout 30 giây.
- Playwright 13 pass, 3 ca dành riêng desktop được skip trên profile cảm ứng. Suite bao phủ cả năm kiểu, kiểm hai bảng màu avatar thực tế, ảnh và âm thanh thiếu vẫn chơi được, dọn rAF và listener sau ba lần mount/close, touchcancel, đổi chặng và nhả nút khi nhận lại snapshot.
- Hai hồi quy Chromium donor economy hai client và farming co-op pass trên luồng world hiện hành. Typecheck ứng dụng và harness, lint, build ứng dụng và library, guard công khai và kiểm private assets pass. Lint báo ba cảnh báo Fast Refresh có sẵn ở GlobalViewportContext. Atlas dựng lại cho SHA-256 trùng khớp từng tệp.
- Suite Vitest toàn repo chạy với một worker cho 1.047 test pass, hai test opt-in skip và hai suite lỗi kế thừa từ jsdom thiếu Canvas 2D. Hai suite là donorCabacosRenderDetect.test.ts và pydewFarmDonorRender.test.ts, đã ghi trong AGENTS.md. Không dùng kết quả này để xác nhận iPhone hoặc máy chủ thật.
- Pose tay, cẳng tay và thân trên Cozy Human dùng cùng sprite nhân vật và overlay theo điểm cầm. Còn thiếu pose chuyên dụng từng khung ở bốn hướng, khung quay đầu cá riêng và phê duyệt cảm quan của chủ dự án. Cá hồi sen dùng mẫu salmon và chép vàng dùng dragon koi từ donor. Thiết bị Safari iPhone thật và đồng bộ lượt M3g với Supabase vẫn chưa nghiệm thu.
