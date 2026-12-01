# Bàn giao câu cá V20

Các thay đổi sau playtest nằm trong [bàn giao V21](./M3G_FISHING_V21.md).
Bản tích hợp dùng `OLW_Fishing_scene_v20.html` làm nguồn về gameplay, animation, âm thanh và kinh tế. Hai JSON đi kèm là dữ liệu QA và benchmark tham chiếu. Worktree `C:/Users/admin/Downloads/OLW-feat-m3g-c1-2-fishing-escape-balance`, nhánh `feat/m3g-c1-2-fishing-escape-balance`, baseline `f21b2cacbe5a72eeca6c4717f02ed14abbb58296`, `origin/main` `67cf29cd9741ec5d74b372dd784bb7d6101ac9ed`.

## Lượt câu và cách chơi

- Server sinh bốn kiểu Thư giãn, Ghìm hướng, Ghìm dây và Dẫn lưỡi. Gặp cá và nối chặng theo V20. Các lượt cũ v7–v11 có thể tiếp tục theo phiên bản đã lưu. Nhà và môi trường lấy từ world, tầm nước kiểm theo ô thật.
- Ghìm hướng dùng trái/phải hoặc A/D và hai nút giữ trên điện thoại, đồng thời nhận rê ngang trên mặt nước. Ghìm dây dùng giữ/thả, sức cá, tín hiệu giật, chùng, quá tải và giũ lưỡi. Dẫn lưỡi có hai phần nhử cá và nâng dần. Hoạt ảnh phía người chơi giữ avatar hiện tại và đồng bộ với kết quả máy chủ. Hiệu ứng nước, fanfare, cue cá hiếm và thẻ cá được chuyển từ HTML. PCM dùng lại bản phối của người dùng từ âm thanh OLW MIT, tải lười. [Nguồn âm thanh](../../public/assets/audio/CREDITS.md)
- Xác suất toàn nhóm Sử thi tối đa 12% và Huyền thoại tối đa 1,5% sau khi lọc bộ đồ và độ sâu. Cần nước sâu dùng tốc độ thu 1,06. Điểm khóa ngưỡng, trọng số và công thức lấy từ V20.
- Mã Ghìm dây thích ứng từ đoạn V19/V20 có notice MIT cho littensy và BridgeMind. [Điều khoản MIT](../../src/shared/fishing/progression/LICENSE-V19-TENSION)
- Replay v20 có giới hạn 180 giây để bao cả chặng Ghìm hướng và phiên giữ đồ 195 giây. Tổng hạn các kiểu khác là 135 giây như HTML. Tuần suất checkpoint giữ mức cũ. Client không gửi loài, seed, phần thưởng hay kết quả bắt.

## Kinh tế và lưu trữ

- Ao làng mở cấp 1, Suối phía Đông cấp 3, Gull Bay cấp 7. XP, mốc cấp, thưởng lần đầu bắt loài và yêu cầu ba nhóm cần cuối tuân theo V20.
- Quầy dụng cụ hiển thị giá và điều kiện chưa đạt. Cần được mua dưới dạng instance vật lý. Dây và lưỡi mới mua có thể thay theo phí V20 nếu mất hoặc hỏng, bộ cơ bản và sửa cần gỗ miễn phí. Cần hỏng giữ nguyên instance. Sửa cần nước sâu đã hao 35% tốn 168 xu.
- Mồi mua ở quầy là quyền dùng với phí V20 theo lượt. Mồi giun miễn phí được chọn mặc định. Tồn kho mồi mua từ trước vẫn dùng được theo từng đơn vị đã trả tiền, với mồi giả vật lý có bốn lượt bền. Quăng thành công tính phí một lần. Hủy, hết hạn và gửi lại cùng mã không hoàn hoặc trừ lặp.
- Ví dùng chung của nhà, XP, điều kiện sở hữu và tiến độ cá tính theo từng thành viên. Khi bắt thành công, thưởng xu V20 và cá vật lý cùng được ghi vào một lần save, cùng với XP và đồ hao. Cá đã trả xu vẫn giữ được trong kho và Sổ cá, có đánh dấu để tránh bán nhận xu lần hai. Cá từ các lượt trước giữ cơ chế cũ. Sổ cá hiện tại và đồ đã sở hữu được giữ, XP nghề V20 bắt đầu theo lượt mới.
- Mọi thay đổi ví, đồ và kết quả chạy qua hàng đợi INV.2. Lỗi lưu đĩa hoàn tác cả giao dịch. Hủy và mất kết nối không cấp thưởng. Quầy từ chối giao dịch đồ câu qua endpoint mua hạt giống cũ.

## Chạy thử

[Bản world trên máy hiện tại](http://127.0.0.1:4485/?extended-world=1) · [Wi-Fi nội bộ](http://192.168.0.173:4485/?extended-world=1)

Bản này dùng relay Dev LAN và save playtest hiện có. Bật `OLW_DEV_LAN_PHYSICAL_INVENTORY=1`, `VITE_OLW_PHYSICAL_INVENTORY=1`, chỉ định `OLW_DEV_LAN_STATE_FILE=.dev-lan-state-inv2-m3gc12-playtest.json` rồi chạy `npm run dev -- --host 0.0.0.0 --port 4485 --strictPort`. Chưa hợp nhất main và chưa bật gameplay này cho Supabase production.

## Kiểm chứng

- Đối chiếu trực tiếp HTML trên Chromium với module trong repo. 24 chuỗi trạng thái ở bốn kiểu và 64 lượt sinh cá tự nhiên ở Gull Bay khớp, gồm thời gian cắn, trình tự chặng, hao cần, kết quả và xu tính từ lượt.
- Vitest có 1.109 ca qua và 2 ca bỏ qua. Hai suite donor Canvas cũ (`donorCabacosRenderDetect.test.ts`, `pydewFarmDonorRender.test.ts`) vẫn lỗi Canvas 2D trong jsdom. Ca riêng V20 kiểm trần xác suất cho hơn 2.000 tổ hợp hợp lệ, mở khóa, lặp giao dịch, sửa đúng instance, mồi không trừ hai lần và rollback ví/XP/cá khi lỗi lưu.
- Playwright world qua 3 ca gồm tương tác desktop, hai client và Chromium cảm ứng mở qua HTTP. Chạy thêm ca desktop xác nhận UI mua lưỡi giá 20 xu, trạng thái khóa và sửa cần gỗ giá 0 xu. Chưa kiểm trên điện thoại thật.
- Lint, typecheck, build, production guard và private asset guard qua. Bản production giữ cách cô lập V20 khỏi Supabase cho đến khi tích hợp backend thật. Các mốc 132/267 phút là báo cáo bot của HTML nguồn. Chưa đo lại trên world với ví chung và việc di chuyển đến quầy.
