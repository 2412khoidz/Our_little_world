# Progress Tracker — Our Little World

> **M3f.0b trên `feat/m3f-foundation` (29/11/2026)** đã sửa tiến độ cây, regrow cà chua, giao dịch thu hoạch và kiểm tra tầm tương tác Dev LAN. Số liệu kiểm thử hai phiên Dev LAN và Postgres cục bộ ở [bàn giao](handovers/M3F_FOUNDATION.md). M3f.1 còn NO-GO production tới khi nghiệm thu range Cloud với NET.2 và iPhone thật.

**M0.2 — OWNER APPROVED:** Chủ dự án nghiệm thu 25/25, kết luận hoàn hảo, tại commit `ed9801d`. Đã hợp nhất vào main cục bộ. Kiểm chứng iPhone Safari/PWA thật và Supabase Cloud thật vẫn đang chờ. FARM.0 cần xác thực tầm tương tác nông trại tại máy chủ.

*Cập nhật lần cuối: 29/11/2026*

## NET.2 × ENV × M3f.0b và ADMIN.1 — QA tích hợp

- Nhánh QA `integration/net2-env-m3f` ở `d0fb935` gồm NET.2.1, ENV.1b và M3f.0b có đồng hồ cây. Dev LAN dùng đồng hồ máy chủ và snapshot chung cho cảnh, HUD và lịch nông trại.
- `integration/net2-env-m3f-admin` thêm tài khoản điều hành riêng, xem thử trong tab và điều hành trực tiếp Dev LAN. Cấu hình có các bản lưu, nhật ký và mốc tăng trưởng cây. Build thường chứa trang điều hành. Runtime NET.2 và API điều hành trên Supabase Cloud vẫn chờ tích hợp.
- Save QA tốc độ thường, lệnh PowerShell và phạm vi nghiệm thu ở [bàn giao tích hợp](handovers/NET2_ENV_M3F_ADMIN.md). Hai nhánh chờ chủ dự án duyệt. Kiểm chứng Safari/PWA trên iPhone thật vẫn đang chờ.

## NET.2.1 — Quýt đi cùng người chơi và ánh sáng chung

- Dev LAN giữ người Quýt đang theo khi qua cổng hoặc Khám phá. Nút mèo cạnh nút cảm xúc cho phép gọi Quýt, có thời gian chờ chung và hỗ trợ tùy chỉnh riêng theo chiều màn hình.
- Máy chủ phát chế độ ánh sáng, giờ, mùa và thời tiết chung. Chủ dự án đã nghiệm thu NET.2 25/27 trước đợt sửa này. [Save QA và hướng dẫn ENV](handovers/SHARED_LIVING_WORLD.md).

## NET.2 — Thế giới sống dùng chung

- Dev LAN phát snapshot/delta theo bản đồ từ một runtime chung. Quýt theo một người tại một thời điểm và giữ quyền chăm theo phiên 3D. NPC, động vật hoang dã và vật nuôi phản ứng với vị trí của cả hai người.
- Đồng hồ, mùa, thời tiết và cường độ dùng cùng lịch với nông trại. ENV.0–1 có thể dùng kiểu dữ liệu và fixture trong [bàn giao NET.2](handovers/SHARED_LIVING_WORLD.md).
- Đã kiểm chứng hai phiên WebSocket cùng nhận trạng thái chuẩn, menu 3D độc quyền trong Chromium và hồi quy M0.2 với HUD tùy chỉnh, kho vật lý và thao tác ruộng cảm ứng. Chưa kiểm chứng Safari/PWA trên iPhone thật và Supabase Cloud.

## ENV.0–1 — Prototype môi trường bốn mùa

- Playtest DEV trên Nông trại với bốn mùa, ánh sáng và thời tiết. Mock cho phép đổi trực tiếp mùa, giờ, thời tiết, cường độ và chất lượng hiệu ứng. Bàn giao tích hợp trạng thái chung chờ NET.2.
- Kiểm kê nguồn miễn phí, lệnh chạy, phạm vi kiểm thử và các hạng mục art còn thiếu nằm trong [bàn giao ENV.0–1](handovers/SEASONAL_ENVIRONMENT.md).
