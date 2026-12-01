# Roadmap Tổng quan — Our Little World

> **M3f.0b** đã qua kiểm thử tập trung trên Dev LAN và Postgres cục bộ. M3f.1 vẫn NO-GO production cho tới khi xử lý các điều kiện còn mở tại [bàn giao](handovers/M3F_FOUNDATION.md). Thứ tự triển khai là foundation → cultivation → genetics → economy/mastery → orchard/livestock → shared projects.

**M0.2 — OWNER APPROVED:** Chủ dự án nghiệm thu 25/25, kết luận hoàn hảo, tại commit `ed9801d`. Đã hợp nhất vào main cục bộ. Kiểm chứng iPhone Safari/PWA thật và Supabase Cloud thật vẫn đang chờ. FARM.0 cần xác thực tầm tương tác nông trại tại máy chủ.

*Cập nhật: 27/11/2026 | Canonical Baseline: `main` (`e5de4ac`, release `v0.2.5` + hotfixes đã duyệt)*

Tài liệu này cung cấp cái nhìn nhanh; **nguồn chân lý chi tiết** nằm ở **[MASTER_ROADMAP.md](MASTER_ROADMAP.md)** và danh sách triển khai nằm ở **[NEXT_MISSIONS.md](NEXT_MISSIONS.md)**.

RC3 đang chờ nghiệm thu Dev LAN với Inventory Integrity, Billiards V4.1 và Room Lifecycle Fix, M3d đã duyệt, M3e dành nghiệm thu câu cá thủ công cho M3g, INV.2/INV.2d và R1/R1.1. Tiếp theo là [M3g và kế hoạch FARM.0–FARM.5](NEXT_MISSIONS.md#sau-rc3--deep-fishing-và-deep-farming).

## M0.3 — HUD máy tính và ưu tiên tương tác trong thế giới

Bản triển khai đang chờ chủ dự án nghiệm thu. [Kiểm kê lối vào và đích vật lý](handovers/M03_DESKTOP_IMMERSIVE.md#kiểm-kê-lối-vào-gameplay) ghi rõ lối tắt nào còn cần tuyến đi bộ hoặc tương tác thay thế.

## Bức tranh Tổng thể

| Giai đoạn | Trạng thái | Tóm tắt trọng tâm |
|---|---|---|
| **`v0.2.5` Baseline (`main`)** | `OWNER APPROVED` | Thế giới `16×16` 6 khu vực, Avatar V2, Audio riêng tư, `NET.1.1` WS + `/__share/<token>`, Deep Farming A–G (40 cây, 20 hoa, 12 cây ăn quả, 7 thú nuôi, 84 công thức, 8 xưởng, Order Board, Câu cá), Quýt 2D + Vuena 3D Pet Care, Billiards V2, Couple P0 (`hug`, `hold_hands`), Study Pomodoro, Mailbox, Album ảnh + Hotfix chặn tap nhầm mèo & va chạm 3 gốc cây |
| **`V0.2.x` — Gameplay Foundation** | `IN PROGRESS` | **Canonical RC2 đã duyệt trên `main`:** `M0` Phase 1 Mobile-first HUD, `M1` Billiards V4.1 + fair-start, `M3a` Audit, `M3b` 32 SKU fixes, `M3c–M3c.2` Livestock & Ambient transplant. **Còn lại (`PLANNED`):** tối ưu menu phụ `M0`, **M2 Couple P1** |
| **`V0.2.4` — Home Progression** | `PLANNED` | Cửa hàng nội thất 4 phong cách, mở rộng phòng (bếp, ngủ, học, nhà kính), giữ nguyên đồ & save cũ |
| **`V0.3` — Shared Life** | `PLANNED` | Bếp nấu ăn tương tác co-op (`src/shared/cooking/`), Nhật ký / Wishlist / Lịch hẹn thật (thay Dev prototype), Picnic |
| **`V0.4` — Cinema & Co-op Play** | `PLANNED` *(Cinema UI `BLOCKED` chờ `S0-5b`)* | Benchmark streaming Windows → iPhone 4G không VPN (`S0-5b`), rạp phim tại gia (sync, phụ đề, track âm thanh), nối WS cho Caro / Othello / Battleship / Memory |
| **`V0.5` — Quality & Living World** | `PLANNED` | Đồng bộ mỹ thuật các shop, hành vi NPC sâu hơn, âm thanh môi trường, tối ưu Safari/pin, sao lưu/khôi phục save |
| **`V1.0` — Our Island** | `PLANNED` | Mở rộng làng/biển/rừng, interiors mới, sự kiện theo mùa & tiến trình đảo chung cho 2 người |
| **Cloud / Supabase 24/7** | `DEFERRED` | Tạm hoãn có chủ đích; kiến trúc chính hiện tại là **Windows Dev LAN + Cloudflare Quick Tunnel** |

## Tài liệu Liên quan
- [MASTER_ROADMAP.md](MASTER_ROADMAP.md) — Lộ trình tổng thể & kiểm toán thực trạng đầy đủ.
- [V02_ROADMAP.md](V02_ROADMAP.md) — Chi tiết phần công việc `V0.2` còn lại.
- [NEXT_MISSIONS.md](NEXT_MISSIONS.md) — Danh sách mission tiếp theo (`M0`..`M10`), phân tích song song/tuần tự & donor sẵn có.
- [ASSET_LIBRARY_INVENTORY.md](art/ASSET_LIBRARY_INVENTORY.md) & [ASSET_REUSE_BACKLOG.md](art/ASSET_REUSE_BACKLOG.md) — Kết quả kiểm kê kho tài nguyên `M3a` (`OWNER APPROVED`).
- [PROGRESS.md](PROGRESS.md) — Nhật ký tích hợp & kiểm chứng thực tế.
- [MILESTONE_ACCEPTANCE.md](MILESTONE_ACCEPTANCE.md) — Cổng nghiệm thu Local Playable vs Deferred Cloud.
- [IMPLEMENTATION_BACKLOG.md](IMPLEMENTATION_BACKLOG.md) — Backlog nhiệm vụ chi tiết cho coding agent.
