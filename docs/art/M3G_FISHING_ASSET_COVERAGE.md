# M3g-B — Độ phủ hình ảnh câu cá

## Nhân vật và trang bị

Khung Cozy Human của OLW giữ nguyên thân, tóc, trang phục, phụ kiện và màu đã tùy chỉnh. Fishing view nhận AvatarConfig hoặc atlas nhân vật đã ghép từ host. Nó vẽ thêm cánh tay, cần và dây lên khung avatar có sẵn bằng Canvas 2D của ứng dụng. Dáng quăng và kéo tham khảo khung Farm & Ranch Life và Coast, Beach & Fishing. Hai bộ khung tham khảo dùng hình thể khác Cozy Human nên cần thêm khung tay theo tỉ lệ OLW để đạt độ phủ pose vẽ tay đầy đủ.

| Nhóm | Trạng thái có trong module | Tài nguyên và giới hạn |
| --- | --- | --- |
| Chuẩn bị và quăng | Cầm cần, lấy đà, thả, phao bay, chạm nước | Khung đứng Cozy Human, bốn góc cần và tay ghép theo điểm cầm, quỹ đạo dây, splash 4 khung Farm & Ranch Life |
| Chờ và mắc câu | Phao nổi, rỉa mồi, cắn, giật cần | Phao và bọt đã có trong ranch-fishing, tín hiệu nhuộm màu và âm thanh theo sự kiện |
| Giao tranh | Cá kéo mạnh, cuốn dây, dây chùng, quá tải, đổi chặng | Tay và cần đổi theo bước mô phỏng, độ cong liên tục, rung nhẹ ở vùng quá tải, sprite cá bơi, dáng cá giữ qua chặng tiếp |
| Kết thúc | Nhấc và khoe cá, sổng cá, dây đứt, cần gãy, hủy, hồi tư thế | Khung cá donor, hiệu ứng splash theo sự kiện, đoạn cần rơi khi gãy, thông báo trạng thái |
| Bờ nước | Ao làng, suối Đông, vịnh ven biển; chế độ dưới nước | Ba bảng màu, nước và gợn donor, lau sậy và hoa súng OLW. Cầu gỗ, đèn, cuội, rong, bong bóng, tia sáng và san hô từ Coast. Biên chướng ngại theo đúng vùng va chạm mô phỏng |

Bốn hướng cardinal dùng khung avatar có sẵn. Điểm cầm tính bằng pixel của canvas gốc, tương đối với chân avatar.

| Hướng | Điểm cầm | Hướng chéo dùng chung |
| --- | --- | --- |
| Phải | (+6, −14) | Chéo phải theo cardinalFromFacing8 |
| Trái | (−6, −14) | Chéo trái theo cardinalFromFacing8 |
| Lên | (+4, −15) | Theo quy tắc cardinal của OLW |
| Xuống | (+5, −13) | Theo quy tắc cardinal của OLW |

Tám SKU cần trong catalog có màu tay cầm, màu thân và chiều dài riêng. Green zone trong Ghìm dây và Bám theo cá lấy trực tiếp hai biên mô phỏng. Điểm đầu cần tính từ cùng tay cầm và cùng tham số cong/rung được dùng làm điểm xuất phát dây. Mỗi khung cá mắc câu có điểm móc trong atlas. Cần và line dựng bằng nét, nên không có ô atlas hoặc mốc rời cho từng mức uốn. Xem fishingAnimation.ts và fishingScene.ts.

## Cá và hiệu ứng

Mỗi SKU có một icon 16×16 phù hợp cho túi đồ/nhật ký và bốn khung bơi donor. Module dùng các khung đó để bơi, vùng hoặc nhấc cá lên. Gương trái/phải và nghiêng thân theo hướng bơi. Atlas chưa có strip quay đầu riêng. Định danh cá sen và chép vàng là biến thể hư cấu trong OLW, được minh họa bằng hình cá donor tương ứng trong bảng.

| SKU M3g | Icon và strip từ Coast, Beach & Fishing v1.0 | Kích thước khung bơi |
| --- | --- | --- |
| carp_pond | carp | 32×24 |
| fish_minnow | minnow | 24×16 |
| fish_catfish | catfish | 40×24 |
| fish_bass | largemouth_bass | 32×24 |
| donor_trout_stream | rainbow_trout | 32×24 |
| koi_pastel | mirror_koi | 32×24 |
| lotus_trout | salmon | 40×24 |
| fish_pike | pike | 40×24 |
| fish_puffer | pufferfish | 24×24 |
| fish_swordfish | swordfish | 48×32 |
| fish_golden_koi | dragon_koi | 48×32 |

Tìm tên tệp đầy đủ, ô atlas, điểm xoay, điểm móc, hướng và thời lượng ở public/assets/farming/m3g-fishing.json. Icon đứng yên. Khung bơi mặc định chạy 105 ms/khung. Dải splash Farm & Ranch Life dùng 4 khung 32×16, 72 ms/khung. Tất cả ô được đọc kiểm tra từ PNG khi chạy test. Viền sáng của cá huyền thoại và âm thanh loại rare lấy từ rarity trên lượt câu đã xác nhận.

## Độ phủ âm thanh và hàng đợi art

Casting, phao chạm nước, rỉa, cắn, giật, bắt đầu kéo, cá vùng, quá tải, đứt dây, gãy cần, bắt cá và hủy dùng SFX/stinger có sẵn trong OLW. Chuyển trạng thái mới kích âm, kèm ngưỡng khoảng cách giữa tiếng. Một số hiệu ứng dùng chung clip như rod và fail. Module dùng cài đặt mute và volume của trình quản lý âm thanh hiện tại.

Hình ảnh đủ để playtest cả năm kiểu. Cần duyệt cảm quan cho tay áo và diện mạo khi nhìn theo bốn hướng, hoạt ảnh quay cá và cá sen nếu muốn màu riêng của OLW hoặc strip riêng. Cần ghép icon với slot túi và nhật ký theo hợp đồng M3g-C. [Nguồn và quyền sử dụng](M3G_FISHING_DONOR_PROVENANCE.md).
