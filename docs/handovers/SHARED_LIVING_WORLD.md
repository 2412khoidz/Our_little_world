# NET.2 · Hợp đồng thế giới sống dùng chung

ENV.0–1 có thể nhập kiểu `LivingWorldEnvironment` từ `src/shared/world/livingWorldState.ts` và dùng dữ liệu giả lập ngay. Các trường sau độc lập với Phaser, React và bản đồ đang xem.

| Trường | Ý nghĩa |
| --- | --- |
| `serverNowMs` | Thời gian Unix tính bằng mili giây do máy chủ lấy mẫu. |
| `worldEpochMs` | Mốc lịch nông trại trong save. Giá trị 0 là mốc của save LAN hiện tại. |
| `hour`, `night` | Giờ Việt Nam dạng số thập phân và cờ đêm theo chế độ ánh sáng của nhà. |
| `lightMode` | Chế độ chung `auto`, `day` hoặc `night`. Snapshot cũ và fixture thiếu trường này dùng `auto`. |
| `calendarDay`, `dayOfSeason`, `year`, `season` | Ngày tuyệt đối, ngày trong mùa, năm và mã mùa từ lịch nông trại. |
| `weatherId`, `weatherKind`, `weatherIntensity` | Mã thời tiết nông trại, nhóm hiển thị và mật độ từ 0 đến 1. |
| `wet` | Điều kiện ẩm của thời tiết theo luật nông trại. |

~~~ts
const testRain: LivingWorldEnvironment = {
  serverNowMs: 1_800_000_000_000,
  worldEpochMs: 0,
  hour: 19.5,
  night: true,
  calendarDay: 45,
  dayOfSeason: 17,
  year: 1,
  season: 'summer',
  weatherId: 'rain',
  weatherKind: 'drizzle',
  weatherIntensity: 0.56,
  wet: true,
};
~~~

Đọc `environment` từ snapshot đã phục hồi. Có thể nội suy hình ảnh theo giờ máy chủ trong lúc chờ mẫu kế tiếp. Thay đổi mùa, thời tiết và luật gameplay lấy từ giá trị máy chủ gửi. Dev LAN gửi cả chế độ ánh sáng do máy chủ lưu. Hai người cùng thấy hiệu lực khi một người chọn chế độ mới.

## Thực thể và vận chuyển

- Khai báo bộ điều khiển bằng `LivingEntityController<Context>` và đăng ký với `LivingEntityRegistry.register`. Mỗi bộ điều khiển giữ ID ổn định, bản đồ và logic hành vi. Có thể cung cấp `restore(saved)` để kiểm tra và áp dụng trạng thái từ checkpoint. Bộ điều khiển nhận bước thời gian cùng vị trí người chơi đã được máy chủ chấp nhận. Phaser nội suy hình ảnh từ kết quả.
- `LivingWorldFrame` là ảnh chụp đầy đủ của một bản đồ. `LivingWorldDelta` mang epoch, số thứ tự gốc và dữ liệu thêm, cập nhật hoặc xóa. Áp dụng delta khi thế giới, bản đồ, epoch và số thứ tự gốc đều khớp. Khi chuỗi thiếu, lấy lại snapshot qua cơ chế đồng bộ hiện có.
- `LivingWorldEvent` chứa ID ổn định và giới hạn hiệu lực. Sự kiện còn hiệu lực có thể xuất hiện trong snapshot cho người đến sau. Vitals, sở hữu, giao dịch và tồn kho tiếp tục đi qua API ghi dữ liệu hiện có.
- `LivingWorldCheckpoint` là mốc save có phiên bản. Mỗi lần khởi động tạo epoch mới. Vị trí được phục hồi cho thực thể còn tồn tại và đúng loại. Phản ứng ngắn hạn, kết nối và khóa chăm mèo chỉ có hiệu lực trong phiên runtime.

## Phối hợp với ENV

Dùng fixture trên để phát triển ENV.0–1 độc lập. Khi nối vào app, truyền `environment` tới bộ trình bày ENV và kiểm chứng đồng hồ, mùa và thời tiết với nông trại trên hai thiết bị. Công việc hình ảnh và hiệu ứng mùa thuộc bước tích hợp ENV.


## Chạy QA

Worktree dùng nhánh `fix/shared-living-world` trên M0.2 đã nghiệm thu ở `2a2419c`. Save `.dev-lan-state-inv2-net2-1-qa.json` có sẵn Mây, Nắng, Quýt, gà Lúa và vịt Bắp. Save nằm ngoài Git. Có thể tạo bản QA mới bằng `node scripts/seed-net2-qa.mjs .dev-lan-state-inv2-net2-lan2.json`.

~~~powershell
Set-Location C:/Users/admin/Downloads/OLW-fix-shared-living-world
$env:OLW_DEV_LAN_STATE_FILE = '.dev-lan-state-inv2-net2-1-qa.json'
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PHYSICAL_INVENTORY = '1'
npm run host:couple -- --port 5173 --strictPort
~~~

Mở hai cửa sổ dùng hai hồ sơ riêng hoặc hai thiết bị cùng Wi-Fi. Chọn Mây và Nắng. Đi tách đường từ nhà ra vườn. Khi Mây chơi 3D với Quýt, Nắng có thể sang bản đồ khác và Quýt vẫn ở bên Mây. Thoát menu để Nắng có thể chăm tiếp. Tại nông trại, cả hai thử vuốt ve cùng một con gà và chăm Lúa hoặc Bắp, sau đó tắt kết nối một thiết bị rồi mở lại.

## NET.2.1 · Quýt đi cùng người chơi

Quýt giữ người đang theo khi qua cổng hoặc chọn khu vực trong Khám phá. Nếu người đang theo mất kết nối hoặc Quýt đang nghỉ riêng, Quýt ở lại bản đồ của mình. Một lần đăng nhập lại ở bản đồ khác không tính là chuyến đi. Khi đến đích, máy chủ chọn điểm đáp theo va chạm của mèo. Nếu vùng cạnh đích bị chắn, chuyến đi thử điểm vào mặc định của bản đồ.

Nút mèo ở cạnh nút cảm xúc. Có thể kéo nút, đổi kích thước và độ đậm trong bố cục dọc/ngang. Gọi từ cùng bản đồ dùng đường đi của Quýt. Gọi từ bản đồ khác đưa Quýt tới điểm an toàn gần người gọi. Hai người dùng chung thời gian chờ 8 giây. Phiên chăm 3D đang mở khóa lệnh gọi và giữ Quýt ở bản đồ chăm sóc.

Để phối hợp với ENV, dùng `environment.hour` và `environment.lightMode` cho lớp ánh sáng. Lấy `night`, mùa và thời tiết từ snapshot của máy chủ. Không lấy chế độ ánh sáng từ bộ nhớ riêng của trình duyệt khi chơi Dev LAN.

## Giới hạn vận hành

- Dev LAN chạy hành vi ở bước 50 ms và phát trạng thái theo bản đồ mỗi 250 ms. WebSocket gửi delta giữa các snapshot. Kết nối chậm bỏ qua khung đang dồn hàng. Client ẩn tạm dừng nhận khung sinh vật. SSE dùng snapshot định kỳ.
- Một phiên chăm Quýt giữ ưu tiên theo người chăm cùng bản đồ. Menu mở khi Quýt đến đủ gần. Rời bản đồ hoặc mất phiên sẽ giải phóng quyền chăm. Tiến độ chăm và kho vẫn dùng dữ liệu đã lưu. Các đề xuất tự hành của mèo chưa thay thế các RPC chăm nuôi và tiêu thụ hiện có.
- Checkpoint hiện dùng save JSON nguyên tử của máy chủ LAN. Vị trí được lưu định kỳ 30 giây hoặc khi cả phòng rời. Sau khi khởi động lại, nhịp hành vi tự hành khởi tạo lại từ vị trí đã lưu. Vị trí người chơi đến từ relay LAN đã đóng dấu. Việc xác thực chuyển động đầy đủ thuộc mốc riêng.
- Supabase và local preview chưa dùng runtime này. Chưa kiểm chứng iPhone Safari/PWA và mạng ngoài LAN. Khi tích hợp ENV, nối đúng cùng một `LivingWorldEnvironment` và kiểm tra mùa, ngày, mưa và giờ ở ranh giới đổi ngày.

Các kịch bản tự động nằm ở `tests/e2e/net2-shared-living-world.spec.ts`, `tests/e2e/net2-pet-care-menu.spec.ts` và `tests/server/livingWorldSync.test.ts`. Bài WebSocket đối chiếu thực thể và sự kiện cùng số thứ tự của hai phiên.


## Kết quả kiểm thử

- Hai bài NET.2 qua trên Chromium desktop. Một bài đối chiếu trạng thái và sự kiện hai phiên WebSocket, một bài kiểm tra độc quyền menu chăm Quýt trong hai cửa sổ thật.
- Hai bài M0.2 qua trên Chromium mô phỏng iPhone 16 Pro Max với save QA riêng. Bài ruộng cảm ứng dùng `OLW_FARM_DEV_FAST_GROW=0` để cây non không chín trong lúc trình duyệt khởi động.
- Kiểm thử tập trung qua cho snap/delta và checkpoint, vị trí vật nuôi, giao dịch kho INV.2, câu cá, điều hướng mèo, tạo worktree và precache. Lint và build (gồm TypeScript) qua.
- Full Vitest chạy một lần. Hai suite Canvas 2D cũ vẫn lỗi dưới jsdom. Các lỗi ở precache, tạo worktree và sprite chuồng được kiểm tra lại theo nhóm sau khi có build và sửa bộ lọc hiển thị. Bài `pet-care-closeup` cũ vẫn vấp assertion biến thể art trên cả `2a2419c` và nhánh NET.2.


## Kiểm thử NET.2.1

- Ba bài hai phiên WebSocket qua, gồm chuyển cổng, đi cùng lúc đến các đích khác nhau, chuỗi chuyển nhanh qua cửa hàng, gói trùng, kết nối lại, gọi Quýt và quyền chăm. Bài lưu vật nuôi đối chiếu ID, trạng thái và vị trí từ checkpoint sau khi chạy lại máy chủ LAN.
- Hai bài hai cửa sổ Chromium qua với INV.2. Bài HUD dùng nút Khám phá thật, so sánh chế độ ánh sáng với hai tùy chọn cục bộ khác nhau và kiểm tra nút gọi ở desktop, mobile dọc/ngang, cả bố cục mặc định lẫn bố cục tùy chỉnh.
- Lint, TypeScript và build qua. Thiết bị iPhone thật vẫn chờ nghiệm thu.
