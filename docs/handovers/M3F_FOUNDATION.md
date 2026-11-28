# M3f.0 — Bàn giao Foundation & Authority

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
