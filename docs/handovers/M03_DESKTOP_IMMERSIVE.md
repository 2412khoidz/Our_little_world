# M0.3 — HUD máy tính và tương tác trong thế giới

Nhánh `feat/m03-desktop-world-first` tách từ `origin/main` ở `67cf29c`. Chờ chủ dự án nghiệm thu.

- Canvas chiếm toàn bộ khung chơi. Góc trái có vị trí, người thương và các nút nhỏ. Góc phải gom ngày, mùa, năm, giờ, thời tiết và xu chung bằng biểu tượng pixel có sẵn. Thẻ lịch dùng viền nâu và nền giấy lấy cảm hứng từ bộ giao diện Hải Tặc Tí Hon trong thư viện tham khảo Team Mobi, dựng bằng CSS của OLW.
- **Menu → Cài đặt** lưu kích thước HUD (85–130%), vị trí thanh vật phẩm và âm lượng trên trình duyệt. Chế độ **Tự động** dùng vùng thật của thanh dưới và vị trí nhân vật sau khi camera render. Thanh chờ 180 ms trước khi đổi vị trí và cần khoảng cách xa hơn để quay xuống. Nhấn phím chọn ô, giữ chuột, kéo đồ, mở hộp thoại, trang trí và chăm Quýt đều giữ vị trí đang dùng.
- Biểu tượng toàn màn hình và F11 dùng quyền sở hữu của màn chơi khi trình duyệt hỗ trợ. Escape hoặc bấm lại để trở về cửa sổ. Nếu trình duyệt giữ phím F11, trình duyệt tự xử lý phím đó.
- **Mời người thương** ở góc HUD khi nhà còn chỗ và luôn có trong Menu. Trên máy host, chọn **Mời người thương → Link mời từ xa và mã QR** để mở luồng chia sẻ HTTPS hiện có, kể cả khi nhà đã có đủ hai người. Trong bản DEV, `Ctrl+Shift+K` hoặc `?dev-tools=1` mở công cụ cho host. Trong đó có Spike 0 Lab, K6, thử xưởng/câu cá, V0.3, chẩn đoán, đổi vai và đặt lại save DEV. `Ctrl+Shift+D` mở K6 và `Ctrl+Shift+N` mở chẩn đoán trực tiếp.

## Kiểm kê lối vào gameplay

Các lối tắt chơi hiện có vẫn truy cập được. Khi thay một lối tắt, kiểm tra tuyến đi bộ và thao tác tại chỗ trên từng cấu hình hỗ trợ tính năng đó.

| Lối tắt | Đích vật lý hiện có hoặc cần bổ sung |
| --- | --- |
| Nhà, Vườn, Đồng ruộng, Khám phá | Có cửa Nhà ↔ Vườn và cổng từ Vườn đến Đồng ruộng/Làng. Các tuyến Làng, Rừng, Bãi biển và cửa hàng có cổng riêng tùy cấu hình bản đồ. Cần kiểm tra toàn bộ tuyến tương ứng với danh sách Khám phá trước khi thu gọn lối tắt. |
| Ngoại hình, Trang trí | Tủ đồ đặt trong Nhà mở chỉnh ngoại hình. Cần một điểm mở chế độ trang trí trong Nhà/Vườn trước khi thay nút Trang trí. |
| Ba lô | Vật dụng người chơi, mở bằng I hoặc thanh nhanh. Kho chung INV.2 tại tủ lạnh trong Nhà có phạm vi tương tác riêng. |
| Bé mèo, Học chung, Hộp thư | Tương tác với Quýt, bàn học trong Nhà và hộp thư ở Vườn (hoặc hiên ở Meadowbrook). Đối chiếu đủ tính năng của trang Bé mèo, luồng học và thư trước khi thay lối tắt. |
| Xưởng chế biến | Máy ở Đồng ruộng và lối vào tại tiệm bánh mở phần tương ứng. Menu vẫn có bảng xưởng tổng hợp. |
| Hoa & vườn cây, Chăn nuôi, Đơn đặt hàng | Cây và vật nuôi đã có tương tác tại chỗ. Vẫn cần điểm vào đủ tính năng của bảng Hoa & vườn cây và Chăn nuôi. Cần bảng đơn hàng hoặc NPC nhận đơn ở Làng. |
| Câu cá | Có điểm câu tại ao Đồng ruộng, cầu Vịnh Hải Âu, ao hoặc suối Meadowbrook tùy cấu hình bản đồ và backend. Lối thử mở trực tiếp chuyển vào công cụ DEV. |
| Bi-a | Cần bàn bi-a hoặc NPC mở đủ luồng chọn chế độ, mời bạn chơi và quay lại. Menu và lời mời của người thương tiếp tục mở Bi-a. |
| Mời người thương, Cài đặt và hướng dẫn cài app | Tiện ích ngoài gameplay tiếp tục ở HUD/Menu. |

## Playtest chủ dự án

Dùng PowerShell tại worktree M0.3. Lệnh tạo một save riêng có dụng cụ, các luống thử và Quýt.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-feat-m03-desktop-world-first'
$playtestSave = '.dev-lan-state-inv2-m02-m03-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff') + '.json'
$env:OLW_FARM_DEV_FAST_GROW = '0'
node scripts/seed-mobile-touch-qa.mjs $playtestSave --with-living-world
$env:OLW_DEV_LAN_STATE_FILE = Join-Path $PWD.Path $playtestSave
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PRIVATE_ART = '1'
npm.cmd run host:couple -- --host 127.0.0.1 --port 4397 --strictPort
```

1. Mở [bản QA local](http://127.0.0.1:4397/). Dùng Chrome/Edge ở 1280×720, 1920×1080 và 2560×1600. Kiểm tra HUD ở 100% và 130%, xem ngày/mùa/giờ/thời tiết/xu và trạng thái người thương. Thử đổi âm lượng rồi tải lại.
2. Đi theo mép dưới ở một vùng camera đã chạm giới hạn bản đồ. Đi qua giữa sau đó dạt sang bên hoặc lên trên. Thử di chuyển quanh ngưỡng, giữ chuột trên một ô, chọn 1–9, nhấn riêng Shift để đổi hàng và dùng I để kéo/chuyển đồ trong ba lô. Kiểm tra món đang cầm và số lượng qua lúc thanh đổi chỗ. Thử cả hai vị trí cố định.
3. Bật toàn màn hình, đi qua cổng Nhà ↔ Vườn và qua Đồng ruộng. Mở/đóng ba lô, câu cá tại ao, mở/đóng Bi-a và chăm Quýt. Dùng Escape hoặc nút thu nhỏ, kiểm tra lại camera và thao tác chuột. Lặp với F11.
4. Mở hai phiên riêng với Mây và Nắng. Kiểm tra kết nối, tên vùng, Quýt, luống cây, đồng hồ và xu. Để thử iPhone cùng Wi-Fi, chạy host với `--host 0.0.0.0` rồi mở địa chỉ Network Vite in ra. Kiểm tra HUD dọc/ngang, tùy chỉnh M0.2 và thao tác chạm/giữ/kéo ở ruộng. Bảng quản trị dùng [quy trình ADMIN.1](NET2_ENV_M3F_ADMIN.md#admin1).

## Kiểm chứng

- Playwright Chromium kiểm tra 1280×720, 1920×1080 và 2560×1600 với thanh nhanh thường và INV.2. Kiểm tra ngưỡng, giữ phím/chuột, Shift, kéo/chuyển chồng đồ, đổi bản đồ, F11/Escape, camera và quyền toàn màn hình khi mở/đóng ba lô, câu cá, Bi-a và chăm Quýt.
- Kiểm tra tập trung qua cho M0.2 với save tốc độ thường, NET.2 hai phiên và quyền chăm Quýt, đồng hồ ENV.2, ADMIN.1 điều hành/xem thử, farming co-op, hai chế độ câu cá và vòng mở/đóng Bi-a 10 lần.
- 35 kiểm thử Vitest tập trung qua. Typecheck, lint (3 cảnh báo Fast Refresh có sẵn), build, production guard và kiểm tra 15 asset riêng qua.

Safari/PWA trên iPhone thật, Supabase Cloud và nghiệm thu bằng tay trên Windows Chrome/Edge còn chờ chủ dự án.
