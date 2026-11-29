# ENV.2 — Đồng hồ thế giới và hiển thị môi trường

Bản QA ở nhánh `fix/env2-world-clock`, tách từ `main@12e8d0c`. Dùng bản sao save cho mỗi lượt. Save gốc chỉ được đọc để sao chép.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-fix-env2-world-clock'
$olwSource = 'C:\Users\admin\Downloads\Our_little_world\.dev-lan-state.json'
$env:OLW_DEV_LAN_STATE_FILE = '.dev-lan-state-inv2-env2-owner-' + [guid]::NewGuid().ToString('N') + '.json'
[IO.File]::Copy((Resolve-Path -LiteralPath $olwSource), (Join-Path $PWD.Path $env:OLW_DEV_LAN_STATE_FILE), $false)
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '0'
$env:VITE_OLW_PHYSICAL_INVENTORY = '0'
$env:OLW_FARM_DEV_FAST_GROW = '0'
$env:OLW_ADMIN_ORIGIN = 'http://127.0.0.1:5182'
$env:OLW_ADMIN_USERNAME = 'quan-tri-olw'
$olwAdminSecret = Read-Host 'Mật khẩu quản trị riêng (ít nhất 16 ký tự)' -AsSecureString
$env:OLW_ADMIN_PASSWORD_HASH = ConvertFrom-SecureString $olwAdminSecret -AsPlainText | node scripts/hash-world-admin-password.mjs
Remove-Variable olwAdminSecret
if (-not $env:OLW_ADMIN_PASSWORD_HASH) { throw 'Chưa thiết lập được mật khẩu quản trị.' }
npm run host:couple -- --host 0.0.0.0 --port 5182 --strictPort
```

Nếu dùng save INV.2 đã nghiệm thu, sửa `$olwSource` thành đường dẫn save đó và đặt cả hai cờ kho thành `1` trước khi khởi chạy. Mở hai hồ sơ trình duyệt và chọn Mây, Nắng. Mở bảng điều hành ở tab thứ ba. [Game](http://127.0.0.1:5182/) · [Admin](http://127.0.0.1:5182/?admin=1)

1. So sánh lịch và giờ hai máy. Mở lịch mobile để xem chi tiết. Ngày trong mùa, mùa, năm và giờ hiện cùng nhau.
2. Trong Điều hành trực tiếp, đặt 15, 60 hoặc 360 phút mỗi ngày. Ở tốc độ 1×, một ngày tiến đủ 24 giờ game trong thời gian đó. Đặt giờ gần 24:00 để thấy sang ngày và về 00:00 cùng lúc. Tốc độ 0,5× kéo dài thời gian thực gấp đôi, 2× rút còn một nửa.
3. Đặt tốc độ 0 và thử chỉnh thời lượng ngày trước khi chạy lại. Cả hai HUD giữ giờ tại điểm dừng. Thao tác đặt giờ giữ ngày hiện tại. Đổi mùa bắt đầu ngày 1 của mùa đã chọn và giữ giờ nếu bỏ trống trường giờ. Cây và thời hạn thời tiết tạm vẫn tính theo thời gian thực.
4. Ở Xem thử, đặt 12:00, chọn trời quang rồi cầu vồng. Quan sát cầu vồng nhỏ, mờ dần trong khoảng 10 giây. Đổi lại trời quang rồi cầu vồng lúc 22:00 để kiểm tra điều kiện ánh sáng. Trong game, chuyển bản đồ hoặc tải lại khi đang có cùng thời tiết để kiểm tra hiệu ứng không phát lại. Thử trồng hoặc thu hoạch rồi dùng dụng cụ khác ngay, đồng thời kiểm tra đi bộ và qua cổng.
5. Khởi động lại host trên cùng bản sao. Ngày và cấu hình tiếp tục từ trạng thái đã lưu. Đối chiếu tiến độ cây, ví và kho. Thử thu cùng một luống từ hai máy để kiểm tra chỉ một giao dịch được nhận.

Save cũ có epoch bằng 0 vì dùng mặc định thời tiết tính từ Unix epoch. Migration Dev LAN v1 lưu mốc lịch hợp lệ đã có, hoặc ngày tạo thế giới. Nếu cả hai thiếu, dùng thời điểm chuyển đổi. Nó sửa ngày/năm từ mốc này, giữ mùa và ngày trong mùa hiện tại, và giữ khóa thời tiết cùng bộ đếm chăm vật nuôi. Các điều kiện trước khi chuyển đổi vẫn được dùng cho tiến độ cây lịch sử. Save mới bắt đầu ngày 1, Mùa Xuân. Hiệu ứng cầu vồng độc lập với thưởng và tốc độ cây.

Đã kiểm tra 34 ca Vitest mục tiêu, gồm ma trận 15/60/360 phút ở 0×, 0,5×, 1× và 2×, tiến độ cây, sức chứa và chống nhận thưởng trùng. Bốn ca Playwright qua, gồm đồng bộ qua nửa đêm và sang mùa, Admin và khởi động lại, cùng ca avatar trên Chromium desktop và cấu hình iPhone 16 Pro Max. Bản sao từ backup save thật qua migration v1 và đối soát cây, kho, ví. Typecheck qua trong build, production guard qua, lint giữ ba cảnh báo Fast Refresh có sẵn.

Supabase Cloud vẫn cần runtime đồng bộ thế giới riêng. Kiểm thử chủ dự án trên Safari/PWA thật vẫn còn chờ.
