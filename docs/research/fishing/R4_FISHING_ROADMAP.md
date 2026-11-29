# R4 — Lộ trình sau M3g-C

Xác minh origin/main ngày 29/11/2026 là 12e8d0c7fece8a3d1b5b79f8edd875fb3fa5ed10. Nghiên cứu trên worktree feat/m3g-c-fishing-world-integration tại 6398f13959cdd595e2ca9e5134fcc519eb70ff00. Worktree C chưa chứa main mới. Đọc source hai baseline riêng bằng Git, chỉ thêm tài liệu nghiên cứu. Các mốc dưới đây là đề xuất, chưa triển khai hoặc hứa phát hành.

## 0. Khép M3g-C trước khi mở tiến trình

| Biên tích hợp | Mã đang có và việc cần chốt |
| --- | --- |
| **NET.2/2.1** | Main có b89494b và 8597489. DevLanLivingWorld ở server, livingWorldDelta.ts cho snapshot/delta, devLanWsHub.mjs cấp frame theo map và đọc getActivePlayerPosition cho inventory world. Dùng phiên thành viên, tọa độ có độ mới, map và collision/placement để kiểm điểm nước; cần test sai vị trí và tường. Frame living world 250 ms là tham chiếu cho hoạt ảnh quan sát. Input người câu đi theo channel riêng. [NET.2 và ENV](https://github.com/2412khoidz/Our_little_world/blob/12e8d0c7fece8a3d1b5b79f8edd875fb3fa5ed10/docs/handovers/NET2_ENV_M3F_ADMIN.md) |
| **ENV** | Main có c097e3c và 0affdf1. worldRules.createWorldConditionSource(world, epoch, history)(nowMs) cấp season, hour, weather id, intensity tùy override và rulesVersion. Lấy snapshot khi cast để replay ổn định qua chuyển trời/ADMIN.1. Map rain/storm → rain, còn lại → clear cho v7/v8 theo quy tắc adapter được test; không suy mưa từ kind drizzle vì bucket hiện gồm snow. Lấy day/dusk/night theo ngưỡng sáng chính thức khi tích hợp. Chỉ sau version mới mới dùng thêm intensity, có mặc định rõ lúc không override. [worldRules.ts](https://github.com/2412khoidz/Our_little_world/blob/12e8d0c7fece8a3d1b5b79f8edd875fb3fa5ed10/src/shared/world/worldRules.ts) |
| **INV.2** | Main có physical inventory và runPhysicalRequest cho Dev LAN. SupabaseBackend vẫn dùng inventory_get dạng số lượng và chưa có adapter physical tương đương. M3g-C có resolvePhysicalFishingLoadout và transaction contract. Thiếu đăng ký kho/slot chính thức ở các backend đích, quyền đặt trước rod/line/hook/bait, bộ SKU/shop, capture vào journal và một giao dịch lưu cùng receipt. Đảm bảo move/sell/trade/repair đồng thời tuân reservation và phần thưởng dư vào kho giữ hộ. [Phase C](../../handovers/M3G_FISHING_PHASE_C.md) · [INV.2](../../reports/INV2_PHYSICAL_INVENTORY.md) |
| **ADMIN.1** | Main 351ce3d có API điều hành relay, phiên admin riêng, revision, audit và phục hồi. Thử môi trường trong tab preview hoặc fixture có quyền; fixture chỉnh seed/loài tách khỏi production. Vượt quyền quản trị player vẫn không thể ghi dữ liệu encounter. Nếu sau này cho chỉnh tuning thật, dùng allowlist, revision, validate và audit, chỉ có hiệu lực khi mở lượt mới. [ADMIN.1](https://github.com/2412khoidz/Our_little_world/blob/12e8d0c7fece8a3d1b5b79f8edd875fb3fa5ed10/docs/handovers/NET2_ENV_M3F_ADMIN.md#admin1) |
| **Determinism** | Nối start/checkpoint/resume/cancel vào authority C. Hạn 96 thay đổi mỗi request và 90 giây lease hiện hành. Giữ engine fixed tick, identity/seed/slot/revision khóa khi mở. Reconnect cùng ID, receipt chịu retry, mỗi kết quả có đúng một debit/credit. Full snapshot hoặc delta thế giới không ghi đè input replay. Cập nhật môi trường hoặc visual ngoài vòng simulation. |

Chốt nền bằng ca bắt từ world thật, thay đổi thời tiết giữa chừng, mất mạng/reload, đầy ba lô, cancel, crash retry, hai người cùng câu và hai session thao tác vật phẩm. NET.2 Cloud và giao dịch Supabase/INV.2 production vẫn là phụ thuộc. Có thể đánh giá adapter Dev LAN riêng một cách trung thực; nghiệm thu production cần đúng backend phát hành. Giữ riêng mobile dry-run của Phase B/C. Mã hiện tại chưa xác nhận quyền lợi cấp thưởng M3g đang chạy thật.

## 1. M3g-D1 — Đọc lực và làm quen trên điện thoại

Giá trị 5/5, công thấp–trung bình, tăng chi phí thấp. Giữ đủ năm mode, window v7/v8 và snapshot replay. Thử từng thay đổi gồm tay/cần hướng tải, phao rỉa so với cắn, cá đổi mặt, cue cảnh báo và tiếng đứt dây. Thử A/B để người chơi nhận biết báo trước và kết quả khi tắt âm hoặc che thanh bằng ngón tay. Ca kiểm iPhone Safari/PWA và Android Chrome thật, ngang/dọc/đổi hướng và reconnect. Chỉ làm thêm quỹ đạo nhắm điểm nước sau khi adapter kiểm tile/tầm/đường nhìn. [Vật lý và tiêu chí hiệu năng](R4_PHYSICS_AND_VISUALS.md)

## 2. M3g-D2 — Ghi kỷ lục và chuyên môn hóa bộ câu

Giá trị 4/5, công trung bình, runtime thấp. Dùng receipt lưu cá đã thấy, số bắt, firstCatch, max length/weight có sẵn, habitat đã khám phá. Dùng xu và shop chung để bộc lộ trade-off của cần/dây/lưỡi, bảo trì sau sự cố theo luật đã chốt. Ưu tiên service sửa cần hoặc một recipe tích hợp crafting, tránh sim kinh tế riêng. Trang bị mới ít SKU và mỗi SKU có tình huống mạnh/yếu. Test thu đúng một reward, record mới đúng, rollback sạch, trade/repair không đổi bout đang active và giữ nguồn overflow. Kỷ lục và mastery dẫn đến trang trí hoặc recipe, không áp lực daily. [So sánh tiến trình](R4_GAMEPLAY_COMPARISON.md)

## 3. M3g-D3 — Môi trường có dấu hiệu và một loài hiếm đặc trưng

Giá trị 4/5, công trung bình–cao, runtime thấp nếu giới hạn một nhóm nhỏ. Thử trên một habitat trước. Bổ sung một dấu đàn nhìn được từ bờ, pool theo mùa, giờ và thời tiết từ world clock và khoảng thời gian thân thiện. Sau khi có dữ liệu, version hóa một profile Dẫn lưỡi có tò mò/né mồi quá nhanh, sau đó chuyển Ghìm dây cho một cá lớn. Không mở thêm mode. Dùng fixture chỉ rõ niche, token sighting và quy tắc timeout. Đo tỷ lệ bắt trung vị theo thiết bị + đồ, thời lượng trận, hao mòn, tỷ lệ thấy cá theo cửa sổ và việc người chơi hiểu vì sao cá lẩn. Ở cùng điều kiện, hai người cùng thấy dấu đàn; không tranh tài nguyên độc quyền.

## 4. M3g-D4 — Không gian chung, khi có nhu cầu

Giá trị 3/5, công trung bình–cao, runtime thấp nếu dùng cùng snapshot. Thử khoe một cá từ journal tại bờ hoặc một bể nhỏ gắn với trang trí hiện có. Quyết định bể là bản trưng bày hay giữ một item instance trước khi làm. Chia sẻ phát hiện tự nguyện; cả hai vẫn chơi được khi người kia offline. Không đồng bộ UI cá nhân. Mở thêm hợp tác sau khi phải kiểm ngân sách đường dây hai người, giới hạn particle/audio và hai client/reconnect.

### Dừng ở đâu

Không thêm leaderboard, streak, auto-fishing/offline reward, mua weather, cạn đàn vĩnh viễn hoặc gate bắt buộc người thứ hai có mặt. Không ép tăng rank chỉ để mới có thể bắt bằng bộ đang dùng. Hoãn mutation phức tạp, reel/accessory riêng, boids và 3D, netcode khác, ép dùng gamepad hoặc haptic. Chỉ mở mục tiếp theo khi mục trước có đủ số liệu và người chơi đồng ý với mức công sức. [Shortlist](R4_REUSE_SHORTLIST.md)
