# NET.2 × ENV × M3f.0b và ADMIN.1

## Tích hợp để nghiệm thu

- Main khi tách worktree là `2a2419c`. Thứ tự tích hợp là NET.2.1 `422e455`, ENV.1b `faf6541`, M3f.0b `161eeee` (có giao diện đồng hồ cây). Nhánh `integration/net2-env-m3f` ở `d0fb935b5f9d7372fae99925c521cdfebe0e3783`.
- Xung đột ở `docs/PROGRESS.md`, `src/app/App.tsx` và `src/shared/world/worldClock.ts`. Giữ xác nhận ánh sáng từ máy chủ, panel ENV xem thử trong tab, giao diện đồng hồ cây và luồng gọi Quýt từ NET.2.1.
- Dev LAN dùng cùng đồng hồ máy chủ cho khung thế giới và nông trại. HUD và Phaser đọc giờ, ánh sáng, mùa, kiểu và cường độ thời tiết từ snapshot. Giữ 15 phút thực mỗi ngày lịch, 28 ngày mỗi mùa và tốc độ cây bình thường (1× trong save nghiệm thu).
- Fixture dùng riêng có Quýt, gà Lúa, vịt Bắp, dụng cụ hai nhân vật, luống bắp cải đang lớn và lúa mì thu được ngay. Mỗi lượt tạo bản sao mới.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-chore-net2-env-m3f'
git switch integration/net2-env-m3f
$env:OLW_DEV_LAN_STATE_FILE = '.dev-lan-state-inv2-net2-env-m3f-play-' + [guid]::NewGuid().ToString('N') + '.json'
[IO.File]::Copy((Resolve-Path '.dev-lan-state-inv2-m02-net2-env-m3f-owner.json'), (Join-Path $PWD $env:OLW_DEV_LAN_STATE_FILE), $false)
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PHYSICAL_INVENTORY = '1'
$env:OLW_FARM_DEV_FAST_GROW = '0'
npm run host:couple -- --host 0.0.0.0 --port 5173 --strictPort
```

Mở [Nông trại](http://127.0.0.1:5173/?map=farm) ở hai phiên trình duyệt riêng, chọn Mây và Nắng. Đứng cạnh luống để thử đồng hồ bắp cải và thu lúa mì. So sánh HUD, chuyển nhà–vườn–ruộng, thử gọi/chăm Quýt và tải lại một phiên. Trên thiết bị thứ hai, dùng địa chỉ Network mà Vite in ra. Nếu cần tái tạo fixture, dùng `node scripts/seed-mobile-touch-qa.mjs .dev-lan-state-inv2-m02-net2-env-m3f-owner.json --with-living-world` với `OLW_FARM_DEV_FAST_GROW=0`. Lệnh tạo fixture từ chối ghi đè.

## ADMIN.1

Nhánh `integration/net2-env-m3f-admin` có giao diện quản trị tải theo yêu cầu trong build thường. Dev LAN hỗ trợ hai chế độ bằng tài khoản quản trị riêng. Xem thử chạy cùng renderer ENV trong bản đồ độc lập của tab. Điều hành trực tiếp cập nhật cấu hình qua relay và phát trạng thái đến hai người chơi. Máy chủ yêu cầu origin cấu hình chính xác, phiên quản trị tách khỏi tài khoản game, và phiên bản cấu hình hiện tại khi ghi. Các bản trước giữ trong save để phục hồi thành bản mới, kèm người thao tác và thời điểm. Có thể tải bản sao JSON độc lập của cấu hình và nhật ký. Tốc độ 0 dừng lịch và đồng hồ, cây tiếp tục dùng tiến độ thực theo điều kiện đang có.

Dùng PowerShell 7, ngừng server cũ rồi chạy từ cùng worktree. Tạo bản sao QA mới bằng bốn dòng thiết lập save và INV.2 bên trên. Mật khẩu quản trị cần riêng với tài khoản Mây và Nắng.

```powershell
git switch integration/net2-env-m3f-admin
$env:OLW_ADMIN_ORIGIN = 'http://127.0.0.1:5173'
$env:OLW_ADMIN_USERNAME = 'quan-tri-olw'
$olwAdminSecret = Read-Host 'Mật khẩu quản trị (ít nhất 16 ký tự)' -AsSecureString
$env:OLW_ADMIN_PASSWORD_HASH = ConvertFrom-SecureString $olwAdminSecret -AsPlainText | node scripts/hash-world-admin-password.mjs
Remove-Variable olwAdminSecret
if (-not $env:OLW_ADMIN_PASSWORD_HASH) { throw 'Chưa thiết lập được mật khẩu quản trị.' }
npm run host:couple -- --host 0.0.0.0 --port 5173 --strictPort
```

Mở [bảng điều hành](http://127.0.0.1:5173/?admin=1) đúng origin đã cài. Đổi sang mưa giông ở Xem thử và đối chiếu tab chơi. Trong Điều hành trực tiếp, đặt mùa, giờ và thời tiết tạm thời rồi xem cả hai phiên đổi cùng nhau. Thử trở lại tự nhiên và phục hồi cấu hình trong nhật ký.

## Kiểm tra đã chạy

- Playwright hai client kiểm tra NPC, vật nuôi, Quýt đi qua cổng/gọi lại/quyền chăm, reconnect, ánh sáng, mùa, thời tiết và lịch nông trại. Đồng hồ cây qua trên Chromium desktop và kích thước iPhone 16 Pro Max.
- Vitest kiểm tra bộ điều kiện thế giới, giới hạn tương tác, regrow, tranh chấp thu hoạch, sức chứa và bảo toàn kho INV.2.
- Playwright ADMIN.1 kiểm tra phiên người chơi bị từ chối, xem thử riêng một tab, hai client nhận thay đổi, hết hạn thời tiết, lưu và phục hồi sau restart, bản sao cấu hình và bảo toàn cây, kho, xu.
- Typecheck, lint (3 cảnh báo Fast Refresh có sẵn), build và production guard qua. Chromium mở trang đăng nhập quản trị từ bản build và xác nhận truy cập thông thường không mở panel DEV. Kiểm tra 15 file asset riêng qua.

## Cổng còn chờ

- Chủ dự án duyệt bản QA, cảm nhận mùa/ánh sáng trên iPhone Safari/PWA thật, và kiểm tra kết nối thật.
- Supabase Cloud chưa có runtime NET.2 dùng chung. API điều hành trực tiếp hiện nối với Dev LAN. Trang quản trị có trong bản build thường, còn host tĩnh/Supabase chưa có dịch vụ điều hành nối vào authority Cloud.
- Save và asset riêng nằm cục bộ. Hai nhánh chờ chủ dự án duyệt và chưa được push.