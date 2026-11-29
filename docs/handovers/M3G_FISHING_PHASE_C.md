# M3g-C — LAN HTTP, cân bằng và hợp đồng world

## Baseline

Worktree C:/Users/admin/Downloads/OLW-feat-m3g-c-fishing-world-integration, nhánh feat/m3g-c-fishing-world-integration. Không merge vào main.

| Thành phần | Commit đã kiểm |
| --- | --- |
| origin/main và điểm tạo worktree | 2a2419c49cee4cfd481958e4a9d48c0f12107825 |
| RC3 nội bộ, nằm trong main | 3a03812486867623c79441f6451aa9817477a5f5 |
| Inventory Authority Hotfix | 5be8de5505b38c14d6e904f828880bdec85fa08a |
| INV.2 nhánh gốc và merge | 89916dbb3c69fe4d58a67d09dea37db769182902, 337b068 |
| M3d / M3e merge | 5b8ce18 |
| Phase A hard mode v7 đã duyệt | adb18dcd7d5d841aff44261370830fae9ac4f66a |
| Phase B gốc, sau bàn giao | 2c7b35f2ae03c0bb480ed36db1669d3769d9ffbd |
| Sau khi chuyển A và B vào worktree C | 8fbb4c9bbea6e4c25f59f971beed1acae8102ff4 |
| Commit triển khai LAN HTTP, cân bằng, cảm ứng và hợp đồng | d1f317e97f02d2763a05615d3245edaad6b6e630 |

## Chơi thử qua Wi-Fi

Mở [preview M3g trên LAN](http://192.168.1.231:4403/prototypes/fishing-production/) trên Chrome Android hoặc Safari iPhone kết nối cùng Wi-Fi với máy Windows. URL trả HTTP 200 từ máy chủ. Sau khi IP Wi-Fi đổi, dùng địa chỉ mới của máy. Lệnh chạy lại từ worktree C.

    npm exec -- vite --config prototypes/fishing-production/vite.config.mts --host 0.0.0.0 --port 4403

Preview dùng cùng FishingProductionView với Phase B. Các nút chọn lượt cố định nằm ngoài view và chỉ có ở Vite DEV. Thử Ghìm dây hoặc Bám cá để kiểm giữ/thả khi xoay màn hình. Trong Dẫn lưỡi, bàn rê nằm ngoài cảnh. Màn hình ngang đặt bàn rê cạnh cảnh. Chạm hủy, mất focus, đổi hướng hoặc nhận snapshot mới nhả input đang giữ. Cách rê trực tiếp trên canvas và phím mũi tên vẫn được hỗ trợ.

App.tsx hiện mở ChillFishingModal khi người chơi dùng entrypoint câu RC3. Chill và Tension dùng chung createFishingCastId. Fallback lấy entropy bằng crypto.getRandomValues và đặt bit UUID v4/variant. UUID dùng làm khóa thử lại yêu cầu quăng, được giữ trên lỗi kết nối như trước. Authority M3g trên Node tiếp tục sinh ID lượt và seed bằng node:crypto. Hai ứng dụng dùng ID theo hai vai trò riêng.

## Độ khó

Lượt M3g v8 rộng vùng an toàn hơn 18% tương đối ở Ghìm dây và Bám theo cá, sau clamp của v7. Ví dụ Cần câu gỗ với cá hồi sen trong Bám theo cá đi từ xấp xỉ 3,75% lên 4,43% toàn thanh. Tất cả cần và rarity nhận cùng hệ số. Test so theo tám cần và nhiều rarity. M3g còn replay v7 theo bề rộng cũ. Các cơ chế khác, công thức thiết bị, nảy/trôi, hao mòn, sinh loài và hồ sơ chặng giữ theo Phase A. Bản cân bằng áp dụng vào M3g, còn bản sửa ID đã đi vào cả giao diện câu cũ của world.

## Hợp đồng world và trạng thái phụ thuộc

- WorldScene sử dụng target từ mainGameInteractables, interactionResolver và policy của hệ thống tương tác hiện hành. Câu cũ trong App được nối với donorDevLanClient và devLanDonorRoute. Dev LAN có hàng đợi giao dịch vật phẩm thật ở devLanServerPlugin và các bộ edit INV.2. FishStart/FishResolve cũ và bộ sync animation thuộc RC3.
- SupabaseBackend đang gọi inventory_get/inventory_transfer_quality theo dòng số lượng, chưa có PhysicalInventoryBackend, kiểm tra vị trí server cho cast M3g hoặc giao dịch session/reservation/receipt. Shop và catalog hiện có một phần trang bị; các SKU dây/lưỡi và phần lớn bậc cần M3g chưa có đủ SKU/cơ chế bán trong cả hai backend. Vòng đời người chơi và world còn cần chốt nguồn thời tiết/giờ thực tế, mục tiêu cast có kiểm tường và tầm ném.
- worldFishingService.ts chấp nhận cast, checkpoint, resume và cancel theo schema chặt. Actor và giờ đến từ adapter máy chủ. Lượt mới yêu cầu giữ trang bị trước khi sinh, gắn reservation với session ID rồi lưu khóa cast. Checkpoint chỉ nhận chuỗi thay đổi input theo tick, giới hạn 96 thay đổi mỗi request và kiểm replay theo đồng hồ máy chủ. Bên gọi không thể gửi loài, seed, độ khó hoặc kết quả. Cùng cast ID và yêu cầu trả đúng lượt đã lưu. Payload khác với cast ID cũ bị từ chối. Yêu cầu cùng người chơi khi đang có lượt trả lại lượt đó. Cooldown bốn giây tính từ lúc mở theo Phase A.
- physicalFishingLoadout.ts tra ID stack thật trong ba lô của actor, cần đang ở hàng nhanh, mục đã giữ, condition và sức chịu dây. Cần mới chưa có metadata condition khởi đầu theo catalog M3g; cần đã ghi condition lấy đúng giá trị đã lưu. Bước này trả hồ sơ tải và danh sách slot để transaction giữ. Chưa gắn lên các đường mua, sửa, trade hoặc chuyển slot.
- Expire sau 90 giây theo authority, dựa trên giờ server. Hoàn tất, hủy, hết hạn dẫn đến một settlement key theo encounter. Hủy hoặc hết hạn giữ hao mòn đã xác nhận ở checkpoint cộng hao mòn quăng và không phát cá. Sau reconnect resume cùng ID. Chính sách tiêu hao mồi hiện từ BAITS; dây/lưỡi hỏng lấy theo outcome. Bước hợp nhất phải dùng giao dịch thật để lưu wear và reward, chuyển cá vào overflow khi đầy, cập nhật journal, tiêu hao mồi, nhả đồ đã giữ và ghi receipt đúng một lần. Kiểm thử contract chạy trên adapter test để xác nhận lượt và receipt lặp. Nó chưa xác nhận nguyên tử khi mất điện, server restart, đổi thiết bị hoặc hai thao tác inventory đồng thời.

**M3g-C world còn bị chặn.** Chưa đăng ký endpoint hoặc đổi luồng J sang M3g vì thiếu giao dịch vật phẩm và hồ sơ vị trí dùng được trên backend đích. Chưa có M3g production shop/journal/reward, hoạt ảnh đối tác hoặc nghiệm thu co-op thực. Bản build hiện chạy world RC3 với sửa LAN HTTP và cung cấp preview M3g có cân bằng/cảm ứng mới. M3g-D sẽ cần dữ liệu tỷ lệ thắng theo thiết bị và rank, tỷ lệ hao cần, thời gian bắt, và số đo bộ nhớ/frame-time sau khi ghép vào world.

## Kiểm chứng

- 60 Vitest tập trung pass, gồm fallback và thử lại cùng ID ở hai modal world, 8 cần × 5 hồ sơ độ hiếm, replay v7/v8, authority và hợp đồng physical.
- Playwright mở host qua địa chỉ LAN HTTP. Trình duyệt báo isSecureContext false và crypto.randomUUID undefined. Lượt câu RC3 trong app thật gửi yêu cầu start và nhận HTTP 2xx, dùng entry mở modal test sẵn có. Hai ca preview cảm ứng pass ở 430×932 và 932×430, có touch thật từ CDP, kiểm hold/release, touchcancel, rê ngoài HUD và trang không cuộn. Chưa thử phần cứng Android hoặc iPhone.
- Hồi quy hai client RC3 donor economy pass. Typecheck, lint, build, public production guard và private asset verification pass. Lint có ba cảnh báo Fast Refresh có sẵn. Không chạy full suite trong đợt này. Hai lỗi Canvas/jsdom kế thừa đã ghi trong bàn giao Phase B.
- Có một ảnh landscape ở C:/Users/admin/Downloads/OLW-M3g-C-evidence/mobile-landscape.png. Chưa đo hiệu năng world tích hợp M3g vì endpoint và giao dịch còn thiếu. Các con số Phase B chỉ dùng cho preview đã đo trước đó.
