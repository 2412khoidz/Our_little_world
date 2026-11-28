# M3f.1 — Đặc tả Strategic Cultivation đề xuất

**Trạng thái:** nghiên cứu/spec, chưa triển khai; NO-GO production theo [M3f.0](../../reports/M3F0_BASELINE_AUDIT.md). Owner định hướng M3f.1 trước genetics, economy/mastery, orchard/livestock và shared projects; vườn chung về sau kết nối hệ thống chứ không thay thế gameplay. Các tên/hệ số dưới đây là giả thuyết để thử, không phải luật canonical đã duyệt. Dùng crop SKU, fertilizer, sprinkler, quality, xưởng và inventory hiện có; không tạo nền tảng song song.

## Vòng quyết định

Người chơi có thể trồng đơn loại và thu bình thường; người thích khám phá chọn vị trí/loại, giữ ô trống hoặc thu sớm, và dành nông sản cho một công thức đã có. Mỗi luật có nhãn trên inspect và hình gợi ý cạnh ô, không đòi xem bảng gene hay chăm hàng ngày. A bố trí, B trồng/thu khi rảnh; không cần đồng thời. Không có cây chết, phạt offline hay mất tiến trình khi bỏ qua hệ nâng cao.

### Hai quan hệ khởi đầu — cần playtest, không phải sinh học thực

1. **Lúa mì + cà rốt:** khi hai cây trưởng thành nằm cạnh trực giao tại thời điểm thu một trong hai, cho một **dấu khám phá** của cặp vào sổ chung, mở gợi ý về tuyến `wheat → flour` và `carrot → soup`. Hai loại sản phẩm vẫn bình thường. Dấu được cấp một lần mỗi thế giới cho cặp; không in thêm nguyên liệu, không thưởng mỗi lần đặt lại. Quyết định giữ hai vùng cạnh nhau thay vì dùng toàn bộ diện tích cho một cây; lợi ích là kiến thức và theo dõi, không phải nguồn tiền.
2. **Hoa + cây trồng:** một hoa tương thích đã nở cạnh cây thu hoạch có thể cho một biến thể trình bày/nhãn trong album, không biến đổi SKU hoặc chất lượng. Bố trí ô hoa chiếm diện tích nông sản; giữ hoa để trang trí thay vì hái cho bó. Danh sách loại và visual cụ thể chỉ chốt sau kiểm tra catalog/art và cấp phép. Nếu không có visual/UX được duyệt, hoãn luật này; không thêm nút giả.

Đây là lát cắt đầu tiên để đo người chơi có nhận ra quan hệ, không nên dừng mãi ở hai badge: khi owner thấy thú vị mới thêm cặp có đầu ra/recipe thật được cân bằng, hoặc mở tuyến làm giống ở M3f.2. Không trao thưởng vô hạn cho việc lặp. Nếu hai badge không đủ tạo quyết định hấp dẫn, test thất bại và điều chỉnh trước ship.

### Luân canh

Đất lưu `lastHarvestFamily` sau **thu hoạch thành công**, không dựa vào thời gian vắng. Sau wheat (ngũ cốc), trồng carrot (củ) trên cùng ô cho một **phiếu gợi ý xưởng** một lần trong album nếu hoàn thành vụ mới; tiếp tục wheat vẫn có năng suất như cũ. Hai loại có growth và utility khác, không có chỉ số đất bí mật. Dùng `unknown` cho save cũ; không hồi tố vụ cũ, không cấp lại cho retry. Nếu lịch sử đã được xóa hoặc plot di chuyển, migration phải quy định rõ. Cho phép solo, không mặc định mỗi người một vai.

### Giant tự nguyện, giai đoạn thử sau

Giữ vùng 2×2 cùng loại chín, người chơi chọn **Tạo cây kỷ niệm** sau preview footprint; hoặc thu bốn cây bình thường. Đề xuất giữ snapshot/receipt và hoàn trả/tách an toàn; hình trang trí không cho lợi nhuận cao hơn bốn harvest cơ bản. Không roll mỗi ngày, không tự chiếm lối đi, không yêu cầu hai người online. Chưa chốt phép quy đổi 4 cây thành vật thể có thể di chuyển, asset và quy trình hoàn tác; không ship nếu không bảo toàn vật phẩm hoặc chưa có representation được owner inventory/world duyệt.

## Hợp đồng và hiệu năng

- `CompanionObservation {version, ruleId, plotIds, cropCycleIds, occurredAt}` và `PlotHistory {version, lastHarvestFamily, lastCycleId}` là đề xuất, không tạo thêm inventory. ID cycle phải ổn định và chốt ở authority; snapshot lân cận tại transaction, event unique theo world/rule/cycle. Không tin thông số bonus/client. Hai người thu cùng lúc chỉ một mutation thắng; retry nhận receipt có định nghĩa.
- Dùng grid lookup 4 hàng xóm khi mutation, không scan per-frame. Chốt môi trường/tăng trưởng theo hợp đồng sửa M3f.0 trước, không tính lại quá khứ theo thời tiết hiện tại. State cũ migrate với unknown, SKU cũ không đổi, inventory/SQL transaction tuân theo owner. Sprinkler/tưới/phân/quality vẫn theo luật hiện có; discovery không cộng multiplier chất lượng hoặc làm chậm cây.
- Nếu sau playtest thêm phần thưởng thật, lập bảng lợi nhuận theo horizon, ô, công người, công suất máy và input; không thêm bonus vượt ngưỡng hay vòng vật phẩm vô hạn. Các số R1.2 ở nhánh research chỉ là ví dụ, không là dữ liệu production đã cân bằng.

## Nghiệm thu trước khi mở M3f.1

1. M3f.0 chốt monotonic ready/progress, repair hay migration với Dev LAN + SQL parity; test retry, race, capacity rollback, clock và offline; xác thực Cloud thật.
2. Unit: snapshot neighbor theo ranh giới region, cycle/unique event, rotate unknown, idempotency, old save; không drop/re-award ở retry. Integration: hai client thu cạnh nhau, server restart/reconnect, đầy kho; SQL transaction riêng và Dev LAN.
3. Playtest chủ dự án: casual chỉ trồng/thu, advanced tự tìm hai cặp, A và B chơi khác giờ; họ nói được vì sao chọn vị trí và trade-off, không cần đăng nhập hằng ngày. UI Việt, portrait 430×932 và iPhone Safari/PWA thật. Nếu chỉ thấy huy hiệu thụ động mà không muốn thử lại, chỉnh thiết kế, không coi test tự động pass là vui.
4. Giant chỉ thử sau hợp đồng world/inventory, asset quyền hợp lệ, kiểm tra hoàn tác/collision và nghiệm thu chủ dự án. M3g fishing/INV2/M3d visuals giữ ownership và được tham vấn trước integration.
