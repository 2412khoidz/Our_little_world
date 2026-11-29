# M3f.0 và M3f.0b — Bàn giao Foundation & Authority

## M3f.0b · Sửa nền tảng ngày 29/11/2026

Worktree `feat/m3f-foundation` tiếp tục từ `d6405ad1e7f2fec6c6c6dded2fefd97f9930fa01`. Local `main` và `origin/main` cùng ở `2a2419c49cee4cfd481958e4a9d48c0f12107825` khi kiểm tra. R1.2 vẫn là baseline thiết kế. **M3f.1 vẫn NO-GO production** cho tới khi nghiệm thu authority trên Cloud và thiết bị thật.

### Tăng trưởng và dữ liệu đã lưu

- `buildFarmSnapshot` và `applyFarmAction` cùng dùng `evaluateCropGrowth`. Mốc `growth: { version: 1, atMs, progress }` chia thời gian đã qua theo ngày của lịch nông trại. Thay đổi tưới, phân bón hoặc sprinkler chốt tiến độ với điều kiện cũ trước khi áp dụng điều kiện mới. Cây trái mùa có tốc độ thấp hơn và vẫn tiến tới chín. Cây chín giữ trạng thái tới lần thu hoạch thành công. Cà chua bắt đầu với ba lượt tái sinh, mỗi chu kỳ tái sinh dùng 20 phút cơ sở.
- Dev LAN và local preview chuyển save khi đọc hoặc khi thực hiện thao tác thành công. Dev LAN giữ mức đã hiển thị theo công thức cũ hoặc mức dựng lại cao hơn từ dữ liệu còn có. Migration SQL giữ mức theo công thức SQL cũ tại thời điểm nâng cấp. Save cũ thiếu lịch sử đầy đủ của tưới, phân và sprinkler nên các giá trị lịch sử chỉ có thể được ước lượng. Cả hai đường nâng cấp sửa số lượt của cà chua cũ còn ở chu kỳ trồng đầu. SQL kiểm thử nâng cấp với một cây cà chua đã chín trước migration.
- Lịch phát triển dùng `weatherEpochMs` của save và ngày từ thuật toán lịch chung. Đồng hồ Dev LAN không lùi trong cùng tiến trình. Sau khi khởi động lại, crop dùng mốc đã lưu để chống lùi. Nếu máy chủ bị chỉnh giờ lùi rồi khởi động lại, phần tiến độ mới chỉ được chiếu cho người chơi kể từ mốc cuối có thể chưa được lưu. Đây là ca tích hợp đồng hồ còn mở.

### Giao dịch và hợp đồng NET.2

- Dev LAN khóa giao dịch theo nhà và dùng INV2 vật lý hiện có để giữ metadata. Farm, phần thưởng, kho, ví và receipt được lưu cùng nhau. Từ chối thu hoạch khi kho đích đầy và phục hồi trạng thái khi ghi thất bại. Receipt khớp người chơi, thao tác và payload được trả lại khi thử lại, kể cả sau reconnect hoặc khi người chơi đã rời ô. Khóa trùng nhưng khác người chơi hoặc payload trả lỗi. SQL khóa hàng `worlds` và ghi receipt cùng transaction. Receipt SQL từ trước migration dùng hash yếu hơn và sẽ trả xung đột. Client cần tải lại trạng thái trước khi gửi một thao tác mới.
- Dev LAN kiểm tra `/farm/apply` bằng vị trí bản đồ và tọa độ pixel từ `wsHub.getActivePlayerPosition`, rồi đối chiếu anchor của ô trung tâm trước khi truy cập kho. Đây là cùng nguồn vị trí phiên đang hoạt động mà NET.2 dùng ở `fix/shared-living-world` (`4ce68f2`). Kiểm tra hiện dựa vào gói di chuyển được relay chấp nhận. Xác thực quỹ đạo vẫn thuộc NET.2. API modal `/farm/deep/apply` tiếp tục dùng hợp đồng riêng.
- Khi tích hợp `scripts/devLanServerPlugin.mjs`, giữ một nguồn thời gian đơn điệu cho cả farming và `LivingWorldEnvironment.serverNowMs`. Giữ `worldEpochMs` từ save; hai subsystem cần đồng ý `calendarDay`, `season`, `weatherId` và `wet` qua ranh giới ngày. `farmAuthority.nowMs` và `farmAuthority.playerPosition` là điểm nối trong adapter Node. Kiểm tra range cần thế giới, người chơi đang có phiên xác thực, bản đồ và tọa độ được máy chủ chấp nhận. Nguồn vị trí Cloud cần được xác định trước khi gắn kiểm tra tương đương vào RPC. Hiện Supabase Cloud chưa có hợp đồng này, nên range đang được thực thi trên Dev LAN. Đồng bộ ENV và M3g nằm ngoài bản vá.

### Kiểm chứng và các gate còn mở

- Vitest tập trung qua **56 test** trong 7 tệp. `m3fFoundationAudit.test.ts` bao phủ ranh giới mùa và thời tiết, tưới/phân, thêm và gỡ sprinkler, tái sinh, offline và lùi đồng hồ. `m3fFarmAuthority.test.ts` dùng hai kết nối HTTP/WebSocket để kiểm tra ngoài tầm, tranh thu hoạch 200/409, túi đầy, lỗi ghi save, retry và receipt bền qua restart.
- Bốn bài Chromium desktop qua cho farming co-op, WebSocket reconnect, tái mở kho và giao dịch tranh thu hoạch hoặc đặt xưởng. Một bài Chromium mô phỏng iPhone 16 Pro Max qua cho cuốc, gieo, bón, tưới, thu hoạch bằng touch và tự đi tới phạm vi thao tác. Hai script tạo save QA chạy thành công ở chế độ dòng lệnh. Lint, typecheck và build qua. Chạy bộ kiểm thử tập trung thay cho full Vitest.
- `npm run test:sql` qua trên Postgres cục bộ cho cài mới, nâng cấp save, kiểm tra authority và hai kết nối thu hoạch đồng thời. Chạy lại với `OLW_SQL_TEST_DATABASE_URL` trỏ vào Postgres test cục bộ hoặc disposable. Kiểm thử không bao phủ Cloud, Realtime Cloud hay sức chứa INV2 vật lý trên Cloud.
- Một phép đo Node ở 184 ô, 23 sprinkler, 100 vòng cho trung bình 8,33 ms projection, 7,68 ms snapshot, 1,79 ms coverage và 0,009 ms xử lý thao tác mẫu. Payload fixture khoảng 69,6 kB. Đây là số đo trên máy phát triển, chưa có bằng chứng cần tối ưu. Các capture/visual QA cũ có gọi trực tiếp `/farm/apply` có thể cần cập nhật để thiết lập vị trí trước khi gọi.
- Nghiệm thu còn lại gồm iPhone Safari/PWA thật, Supabase Cloud migration và RPC, range Cloud qua NET.2, hai thiết bị qua ranh giới mùa, và đồng hồ lùi qua restart khi mới chỉ đọc snapshot. Thiết kế M3f.1 nằm trong [đặc tả Strategic Cultivation](../research/farming/17_STRATEGIC_CULTIVATION_SPEC.md).

## M3f.0 · Audit trước bản vá

Baseline `origin/main` và local `main` tại thời điểm tạo worktree: `2a2419c49cee4cfd481958e4a9d48c0f12107825`, nhánh `feat/m3f-foundation`. R1.2 được owner chấp nhận tại `756b0c7afa85cb0c3459e97dbab5b325b3eaed12`; bản nghiên cứu đầy đủ còn ở worktree `research/r1-deep-farming` (main chỉ có R1/R1.1). Không merge main. Phạm vi chủ dự án: M3f.0 foundation, M3f.1 cultivation, M3f.2 genetics, M3f.3 economy/mastery, M3f.4 orchard/livestock, M3f.5 shared projects.

**Quyết định: NO-GO M3f.1 cho production.** Xác nhận snapshot có thể chuyển ready → unready qua mùa/thời tiết, và tomato legacy che regrow data. Cần chủ subsystem sửa và xác minh transaction/version/clock và parity hai backend trước khi thay state. Không khẳng định đã test Supabase Cloud hoặc iPhone thật. Chi tiết, phạm vi test và số đo [báo cáo](../reports/M3F0_BASELINE_AUDIT.md); đặc tả thiết kế [17](../research/farming/17_STRATEGIC_CULTIVATION_SPEC.md).

## Ownership và phụ thuộc

- M3d/M3e visuals được tích hợp `5b8ce18`, INV2 `337b068` và bổ sung RC3.1/3.2 `04c7749`, `3a03812`; M0.2 `0afe000` và nghiệm thu `57f4002` nằm trong baseline. Không đụng visual controllers, atlas, `App.tsx`, `WorldScene.ts` ngoài hợp đồng đã phối hợp.
- M3g `feat/deep-fishing-progression` tại `167a732` có thay đổi chưa commit lúc kiểm tra; giữ riêng equipment, fishing và authority của M3g. Không merge/chỉnh nhánh đó.
- Inventory integrity `5be8de5` / `72270c5`, INV2 là thành phần baseline. Physical Dev LAN có metadata instance/durability; đề xuất gene phải qua owner inventory, không tạo hệ kho song song. Chưa chứng minh hỗ trợ Cloud hay round-trip genotype qua trồng/tặng.
- Thay đổi tăng trưởng đụng `src/shared/farming/{farmGrowthClock,deepCropSimulation,serverApply,crops}.ts` và các RPC SQL tương ứng; phối hợp owner farming/inventory trước khi sửa, đặc biệt qua M3g/INV2. Khuyến nghị hợp đồng progress theo mốc ổn định, chốt tại thay đổi điều kiện, transaction atomic và versioned migration nhưng **chưa thiết kế/phê duyệt bản vá**.

## Repro và điều kiện mở lại gate

`npx vitest run tests/unit/m3fFoundationAudit.test.ts --disableConsoleIntercept`; xem output `M3F_SEASON`, `M3F_WEATHER`, `M3F_BENCH`. Đây là characterization xác nhận hành vi hiện tại, không phải acceptance test kỳ vọng sản phẩm. Sau khi sửa cần thay bằng test monotonic/correctness và bổ sung race thực, retry khác payload, rollback, capacity, save/reconnect riêng Dev LAN/Cloud. Benchmark trên iPhone thật và hai máy thật chỉ sau khi có môi trường phù hợp.

Tài liệu owner test: trồng trước ranh giới mùa, chứng kiến sẵn thu, qua ranh giới xác nhận không mất trạng thái; hai người đồng thời thu đúng một phần thưởng; nghỉ dài ngày, mở lại và thử luân canh không bắt buộc; test iPhone Safari/PWA và Cloud Supabase riêng. Xác định ý đồ late watering/fertilizer (hiện áp toàn chu kỳ) trước khi tuyên bố đó là defect.
