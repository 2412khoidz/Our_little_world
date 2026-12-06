# Bàn giao câu cá V21

V21 tiếp nối V20 tại `873c9dc5ae59add45e2b094658334678d1e56bc1` trên nhánh `feat/m3g-c1-2-fishing-escape-balance`. Nhánh chứa `origin/main` tại `67cf29cd9741ec5d74b372dd784bb7d6101ac9ed`. Lượt V20 đã lưu tiếp tục dùng luật mô phỏng V20. Luật giao dịch ví bên dưới áp dụng từ bản cập nhật này.

## Cá, tiền và dụng cụ

- Bắt được cá thì ghi cá vào ba lô hoặc Đồ giữ hộ, đồng thời cập nhật XP và Sổ cá. Bán cá qua giao dịch INV.2 tại chợ hoặc thùng hàng mới cộng xu. Cá cũ đã được trả xu khi bắt vẫn giữ dấu giao dịch cũ để tránh trả xu lần hai.
- Mồi giun là vật phẩm trong ba lô. Bộ khởi đầu có 8 con nhận một lần. Quầy bán 5 con giá 5 xu. Mồi giả dùng được 4 lượt, ít hút cá hiếm, giá mở khóa 80 xu gồm một mồi và giá mua lại 16 xu/mồi. Mồi đã mua theo đơn vị trừ tồn kho, mồi đã mở khóa theo lượt trừ giá hiện trên màn hình khi quăng.
- Máy chủ trừ phí mồi bột 3 xu lúc quăng, trả số dư cho giao diện và giữ nguyên khoản trừ nếu người chơi hủy. Thử lại cùng mã lượt không trừ thêm. Dây và lưỡi hao khi câu, với mức hao phụ thuộc sức cá và sức ép lên cần, kể cả khi lượt đã quăng kết thúc do hủy hoặc hết hạn.
- Khi mở cửa sổ câu, game chọn phẩm chất cao nhất đang dùng được, sau đó ưu tiên cấp đồ và tình trạng. Cần tự chọn phải có dây tương thích. Mồi tính phí theo lượt cần đủ xu. Người chơi vẫn được đổi bộ trước khi quăng.

## Địa điểm và giao diện

- Thư giãn chỉ gặp cá Thường. Thời gian thu bằng cần gỗ khoảng 9 giây và giảm với tốc độ thu dây cao hơn. Cá cạn sức ở Ghìm dây ngừng giật, ở Ghìm hướng ngừng đổi hướng và giảm sức kéo.
- Ao nông trại thiên về cá chép và lượt nhẹ. Suối phía Đông thiên về cá hồi suối, cá trê, Ghìm hướng và Ghìm dây. Giữ vị trí tương tác cũ, mở rộng lòng hai ao và kiểm ô phao trên máy chủ. Đường câu phải tiếp tục trong nước sau khi đi qua bờ.
- Bác Lộc ở Rừng thông hướng dẫn vùng nước, chăm dụng cụ và bán cá. Ngoại hình dùng avatar OLW hiện có. Quyền phân phối asset Teamobi trong thư mục được cung cấp chưa được xác minh. Điểm câu mới chờ đợt mở rộng bản đồ.
- Cảnh ngang dùng khung hình nhân vật nhìn về phía dây câu. PC mở khung câu rộng mặc định và có chế độ mở rộng. Điện thoại dùng toàn màn hình khi minigame bắt đầu, nút tròn cho thao tác giữ/thả, analog ngang cho Ghìm hướng và analog hai trục cho Dẫn lưỡi.

## Chơi thử và kiểm chứng

[Mở world qua Wi-Fi](http://192.168.0.173:4485/?extended-world=1) · [Mở trên máy host](http://127.0.0.1:4485/?extended-world=1)

Lệnh và tên save playtest giữ như [V20](./M3G_FISHING_V20.md#chạy-thử). Cấu hình playtest này dùng Dev LAN, phần tích hợp Supabase giữ phạm vi như V20.

- Vitest tập trung xác nhận ví chỉ đổi khi bán và không trả tiền lặp, mồi bột trừ đúng phí, hao đồ qua khởi động lại, điểm phao hợp lệ, lịch sử V20, hồ cá khác nhau và NPC nằm trên ô đi được. Suite rộng trước lần bổ sung kiểm tra NPC có 1.111 ca qua. Hai suite donor Canvas vẫn lỗi sẵn vì jsdom thiếu Canvas 2D.
- Playwright chạy world với PC, hai client và Chromium cảm ứng. Ca cảm ứng theo LAN HTTP kiểm tra API UUID vắng mặt, nút giữ/thả và analog trong hai chiều xoay màn hình. Cập nhật 06/12/2026. Chủ dự án xác nhận V21 và vòng nghiệm thu thiết bị thật đã duyệt. Không có số liệu chi tiết theo thiết bị trong bàn giao này.
- Typecheck, lint, build và các guard production, asset riêng tư đã chạy qua.
