# M3g — Hệ thống câu cá và bàn giao Phase A

Cập nhật 27/11/2026 · feat/deep-fishing-progression · RC2 fe1937b7d26db484f5caedc8d93376c82b614bf6.

Phase A có năm cơ chế chơi được trong sandbox DEV, mô phỏng TypeScript 60 tick/giây, bộ sinh lượt và bộ kiểm tra phiên phía server cô lập. Phase B mở khi Inventory Authority Hotfix, M3d và M3e đã được chấp nhận và có trong origin/main. Inventory Hotfix 5be8de5 và farming/fishing visuals ad39c19 có trên nhánh riêng. Lần fetch cuối vẫn trả RC2 trên origin/main.

## Sinh lượt và luồng chuẩn

Người chơi trang bị cần, dây, lưỡi và mồi qua túi đồ. Payload quăng chỉ gồm location và depth. Adapter server xác định world, người câu, điểm tương tác hợp lệ, trang bị, độ bền và thời tiết/lịch thế giới. startFishingSession sinh UUID và seed bằng node:crypto. Payload thêm cá, độ hiếm, kiểu chơi, nhịp vùng vẫy, stamina, seed, độ khó hoặc trang bị giả bị từ chối. Checkpoint chỉ nhận sessionId, throughTick và changes. Endpoint production M3g ở Phase B phải gọi hai cổng này sau xác thực.

RNG tách các kênh loài, cơ chế, kích cỡ, thời điểm cắn và nhịp vùng vẫy. Bước đầu chọn cá theo thủy vực, tầm tới, độ sâu, mồi, môi trường và luck giới hạn. Bước sau chọn kiểu chơi theo tích số trọng số của loài, archetype, rarity, thủy vực, mưa và ánh sáng. Trang bị tác động lên cá có thể gặp qua mồi/tầm tới và lên khả năng vượt thử thách qua chỉ số. Cơ chế do server chọn. Chép ao thiên về thư giãn, koi pastel thiên về chuẩn nhịp, cá trê nghiêng về ghìm dây ở suối.

Tỷ lệ thêm chặng khi có chặng tương thích là common 0%, uncommon 6%, rare 36%, epic 59%, legendary 92%. Ở ao, chuẩn nhịp và bám cá có thể nối nhau. Ở suối, bám cá và ghìm dây có thể nối nhau. Ở vịnh, dẫn lưỡi có thể nối ghìm dây, còn ghìm dây có thể kết thúc bằng nhịp kéo. Hết chặng đầu chưa trả cá. Hao mòn tích lũy. Thất bại ở bất kỳ chặng nào cho 0 cá. Stamina khởi đầu được sinh trong khoảng .84–1 và sức bền theo loài ảnh hưởng tốc độ tiêu hao.

Các hộp chọn loài, kiểu chơi, chặng tiếp, thiết bị, độ bền giả lập và seed ở prototypes/fishing. Fixture kiểm tra import.meta.env.DEV. Production Vite không có entrypoint sandbox.

| Kiểu | Điều khiển | Địa điểm |
| --- | --- | --- |
| Thư giãn | Quăng, đợi phao chìm hẳn rồi giật. Phao rung nhẹ là cá rỉa. | Ao làng |
| Chuẩn nhịp | Chốt tầm ném, chạm khi vạch vào vùng di động. Chuẩn tâm được cộng tiến độ. | Ao làng hoặc chặng cuối Vịnh |
| Bám cá | Giữ để dịch vùng bắt, thả cho vùng trượt lại. Cá có quán tính, tự đổi hướng. | Ao làng, suối Đông |
| Ghìm dây | Giữ để kéo, thả để giảm tải. Các pha cá đổi lực kéo, vùng an toàn và thể lực. | Suối Đông, Vịnh Hải Âu |
| Dẫn lưỡi | Kéo ngón tay hoặc chuột, hoặc dùng mũi tên. Né vật cản, bám một cá và đưa lên mặt nước. | Vịnh Hải Âu |

## Hồ sơ cá và bộ đồ

Bảng chỉ bổ sung mô phỏng lên ID và art canonicalFishRegistry. Chi tiết tốc độ, gia tốc, tần suất và lực bùng ở catalog.ts và fight.ts.

| SKU | Hành vi | Sức kéo / thể lực | Độ sâu | Cỡ cm | Thủy vực |
| --- | --- | --- | --- | --- | --- |
| fish_minnow | Lao nhanh | .09 / .12 | .16 | 4–11 | Ao, suối, ven vịnh |
| carp_pond | Điềm tĩnh | .18 / .26 | .25 | 22–60 | Ao |
| fish_catfish | Chậm, ghì khỏe | .66 / .72 | .48 | 32–77 | Ao, suối |
| fish_bass | Đổi hướng | .38 / .47 | .34 | 19–49 | Ao, suối, ven vịnh |
| donor_trout_stream | Lao nhanh | .42 / .51 | .37 | 18–43 | Suối |
| koi_pastel | Nhịp giả | .37 / .48 | .29 | 25–52 | Ao |
| lotus_trout | Lặn | .58 / .57 | .48 | 26–62 | Ao, suối |
| fish_pike | Bùng sức | .83 / .70 | .57 | 47–105 | Suối |
| fish_puffer | Nhịp giả chậm | .48 / .52 | .48 | 13–40 | Vịnh |
| fish_swordfish | Lặn sâu và nhanh | .98 / .92 | .77 | 85–155 | Vịnh |
| fish_golden_koi | Chu kỳ huyền thoại | .95 / 1 | .70 | 60–100 | Vịnh |

| Cần | Lực | Kiểm soát | Tốc cuốn | Bền | Dẻo | Tầm | Nhạy | Luck | Xu | Cấp dự kiến |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Gỗ | .22 | .43 | .77 | 80 | .35 | .43 | .45 | 0 | 0 | 1 |
| Ngọn nhẹ | .28 | .94 | .89 | 77 | .53 | .55 | .91 | .03 | 185 | 3 |
| Chắc tay | .49 | .62 | .88 | 135 | .66 | .61 | .52 | .01 | 270 | 5 |
| Trúc | .43 | .77 | 1.04 | 104 | .87 | .62 | .72 | .07 | 340 | 6 |
| Tải nặng | .86 | .44 | .83 | 165 | .42 | .72 | .38 | .02 | 490 | 8 |
| Quăng xa | .63 | .72 | 1.11 | 114 | .64 | .96 | .57 | .05 | 620 | 10 |
| Nước sâu | .94 | .61 | 1.17 | 148 | .73 | .87 | .68 | .04 | 870 | 13 |
| Ghép thủ công | .86 | .82 | 1.08 | 128 | .91 | .82 | .79 | .10 | 1150 | 17 |

| Dây | Sức tải | Đàn hồi | Chịu mòn | Lực cần tối thiểu | Giá xu |
| --- | ---: | ---: | ---: | ---: | ---: |
| Thường | .91 | .23 | .42 | 0 | 4 |
| Đàn hồi | 1.02 | .82 | .58 | 0 | 9 |
| Gia cường | 1.14 | .47 | .79 | .35 | 15 |
| Tải nặng | 1.23 | .31 | .92 | .60 | 22 |

| Lưỡi | Cỡ phù hợp cm | Bám | Tầm dưới nước | Giá xu |
| --- | ---: | ---: | ---: | ---: |
| Cá nhỏ | 18 | .46 | .13 | 5 |
| Thường | 44 | .61 | .27 | 7 |
| Cá lớn | 93 | .86 | .51 | 12 |
| Nước sâu | 74 | .77 | .94 | 16 |

| Mồi | Nhân thời gian chờ | Giá xu | Tiêu hao |
| --- | ---: | ---: | --- |
| Giun | 1 | 0 | Luôn có |
| Côn trùng | .89 | 3 | Có |
| Bột | .95 | 3 | Có |
| Tép | .91 | 6 | Có |
| Giả | 1.08 | 28 | Dùng lại |
| Nước sâu | .90 | 8 | Có |

- Ghìm dây v5 dùng vùng xanh cố định trong mỗi lượt. Bề rộng cơ sở theo độ hiếm là .505 / .312 / .168 / .110 / .074. Cộng phần bù theo lực cần rồi trừ .025 × sức cá và chặn ở .045–.78. Pha lặn/vùng cuối tăng lực kéo thay đổi theo cá, dây và độ dẻo của cần. Bám cá lấy .88 × bề rộng này + .035 × kiểm soát cần, chặn ở .055–.48. Chuẩn nhịp giữ công thức bề rộng v4 riêng.
- Hao mòn thêm do quá căng bắt đầu sau .32 giây, tăng dần trong .25 giây tiếp theo theo độ vượt ngưỡng và sức chịu tải của dây. Hao thêm mỗi giây bằng stressRate × (6.2 + 4.8 × sức cá) × (1 − .42 × độ dẻo). Thả dây cho stress hạ khi tải giảm. Đồng hồ dây chùng độc lập. Độ bền 0, stress đứt dây và lực cá bật lưỡi cho kết quả riêng.
- Phase B nối thao tác sửa đúng rod instance và cần mượn không thể bán khi hết cần dùng được.

## Hiệu chỉnh Hard Mode · 28/11/2026

Giữ mục tiêu vùng Ghìm dây của patch A.1b.1. Với sức tham chiếu của cá chép ao, bề rộng là khoảng 50% trên cần gỗ. Koi hoàng kim có khoảng 5% trên cần gỗ, 13.6% trên cần quăng xa và 20% trên cần nước sâu.

- Bám cá giảm độ gắt của các cú đổi hướng và giảm mức mất tiến độ khi trượt vùng bắt. Mẫu 32 seed cá chó sông, cần gỗ cho 31 lần thành công với chính sách điều khiển chủ động và 0 lần với thao tác lặp cố định. Vùng bắt vẫn hẹp theo calibration của patch.
- Ghìm dây ở suối với bộ cơ bản, mẫu Beginner tăng từ 175/512 lên 221/512 so với patch gốc. Ở vịnh với bộ nước sâu, chi phí sửa/dây/lưỡi ước tính cho mẫu Casual giảm từ 14.50 xuống 6.46 xu/lượt. Trong nhóm 128 lượt ép koi huyền thoại một chặng, bộ nước sâu thắng 4/98/125/128 theo bốn mức Beginner/Casual/Experienced/Expert. Các tỷ lệ dùng chính sách mô phỏng, chưa đo trên người chơi.
- Các lệnh benchmark bên dưới chạy lại toàn bộ 12.288 lượt theo hằng số hiện tại. Bảng Phase A gốc tiếp theo là mốc lịch sử. Replay cần cùng phiên bản mô phỏng, nên v5 từ chối replay v4 trở về trước.
- Đưa nút giữ/thả lên trên bảng chỉ số để nút nằm trong viewport 430×932 khi vào Ghìm dây. Có 53 bài kiểm tra tập trung gồm benchmark, 10 Playwright sandbox và 2 E2E hồi quy RC2 pass. Typecheck, lint, build, private assets và production guard pass. Full Vitest có 972 test pass và hai suite Canvas/jsdom đã biết dừng khi khởi tạo. Chưa thử Safari thật.

Bản v6 tiếp tục thu vùng Bám theo cá xuống 1/4 khi dùng cần gỗ với cá rare trở lên. Cá hồi sen ở Ao làng, seed 23, giảm từ khoảng 15% xuống 3,75% toàn thanh. Cùng một vùng được dùng để hiển thị và tính tiến độ. Trong 32 seed cá chó sông, chính sách mô phỏng Expert bắt được 0 lượt bằng cần gỗ và 32 lượt bằng cần chắc tay. Replay v5 dùng luật cũ và bị v6 từ chối.

Bản v7 thu vùng xanh còn một phần tư trên tất cả các cần, loại cá và bộ trang bị trong cả Ghìm dây và Bám theo cá. Replay v6 dùng luật cũ bị từ chối. Với điều khiển mô phỏng có độ trễ, cá huyền thoại có thể quá khó ngay cả với cần nước sâu và cần được chủ dự án playtest.

## Cân bằng Phase A gốc

12.288 lượt từ 4 mẫu kỹ năng × 6 bộ đồ/điểm câu × 512 lượt có cùng cơ chế đầu. Loài và chặng do bộ sinh chuẩn chọn. Mỗi ô là tỷ lệ thành công và xu ròng/phút, trừ mồi và chi phí sửa giả định, cộng 8 giây thao tác giữa lượt. Đây là chính sách tự động có độ trễ và sai lệch giả lập.

| Bộ cảnh | Beginner | Casual | Experienced | Expert |
| --- | ---: | ---: | ---: | ---: |
| Ao · thư giãn | 70% · 42.5 | 90% · 53.5 | 97% · 58.5 | 100% · 60.8 |
| Ao · chuẩn nhịp | 37% · 13.9 | 89% · 70.0 | 96% · 82.4 | 100% · 88.7 |
| Suối · bám cá | 69% · 52.2 | 90% · 70.0 | 97% · 77.4 | 100% · 80.3 |
| Suối · ghìm dây | 70% · 29.0 | 91% · 36.0 | 97% · 38.0 | 100% · 39.0 |
| Vịnh · ghìm dây | 55% · 11.6 | 79% · 51.6 | 98% · 84.3 | 100% · 89.6 |
| Vịnh · dẫn lưỡi | 96% · 47.0 | 98% · 58.2 | 98% · 59.0 | 97% · 57.6 |

- Vịnh ghìm dây có 28 lượt huyền thoại trong mỗi mẫu. Bắt được lần lượt 1 / 9 / 25 / 28. Đây là tỷ lệ có điều kiện trên mẫu cơ chế đầu. Thử riêng 128 lượt legendary một chặng, bộ cần quăng xa/dây thường cho 0 / 18 / 100 / 121 cá, bộ nước sâu/dây tải nặng cho 27 / 118 / 125 / 128 cá. Dẫn lưỡi dễ hơn với cá nông và dao động theo chính sách né vật cản.
- Hao sửa/dây/lưỡi ước tính 0.01–7.73 xu/lượt, mồi 0–8. Hoàn vốn cần nước sâu khi ghìm dây ước tính 9.7–75 phút. XP dự toán 16.5–61.4/phút với 8/12/20/32/60 XP theo độ hiếm và +18 XP khám phá lần đầu.
- Mốc nông trại v021, optimizer, seed 23, ngày 30 là 4.57 xu/phút xoay vòng và 5.75 xu/phút độc canh. Hai mô hình đo thời gian khác nhau, nhưng chênh lệch đủ lớn để giữ gate cân bằng mở. Sàn soft saturation hiện là 70%. Phase B phải kiểm trên cùng đường giá bán và vòng chơi kết hợp. Giá và SKU giao dịch RC2 chưa đổi.

## Tiến trình Phase B

| Cấp | XP lũy kế | Mở khóa hoặc mục tiêu |
| ---: | ---: | --- |
| 1 | 0 | Ao, cần cơ bản, mồi giun |
| 2 | 45 | Ghi khám phá và kỷ lục đầu |
| 3 | 115 | Cần ngọn nhẹ |
| 4 | 220 | Hướng dẫn bám cá, mồi côn trùng |
| 5 | 360 | Suối, cần chắc tay |
| 6 | 560 | Cần trúc, dây đàn hồi |
| 7 | 820 | Thử thách nước chảy |
| 8 | 1120 | Cần tải nặng, dây gia cường |
| 9 | 1500 | Mục tiêu các nhóm hành vi |
| 10 | 1950 | Vịnh nông, cần quăng xa |
| 11 | 2500 | Lưỡi sâu, mồi nước sâu |
| 12 | 3150 | Bộ sưu tập bờ biển |
| 13 | 3890 | Cần nước sâu, vùng vịnh sâu |
| 14 | 4750 | Kỷ lục cá khỏe, mục tiêu theo cơ chế |
| 15 | 5750 | Mốc bộ sưu tập chung |
| 16 | 6910 | Thử thách hoàn thiện sổ |
| 17 | 8240 | Cần ghép thủ công |
| 18 | 9750 | Danh hiệu hoàn thiện nghề câu |

Sổ tay ghi người bắt, SKU, cỡ, cân nặng, điểm câu, lịch, thời tiết và các chặng. Dùng catch ID cho kỷ lục cá nhân/chung, aquarium và cúp M4. Giữ liên kết recipe, kênh bán, đơn hàng, quà và pet feeding đang hỗ trợ từng SKU.

## Phiên, giao dịch và migration

- Giữ một phiên hoạt động cho mỗi worldId và anglerId. Hai người dùng bộ riêng có thể câu đồng thời. Adapter phải khóa phiên cùng rod instance, dây/lưỡi và mồi đã reserve. Retry một lượt còn hoạt động trả cùng UUID/seed, kể cả khi đổi tầm ném.
- Hủy hoặc hết lease 90 giây trả 0 cá và chốt mồi đã reserve, tối đa .06 hao do quăng cùng hao đã ghi nhận qua checkpoint. Cần rất yếu chỉ chịu tối đa nửa số độ bền còn lại cho cú quăng. Điều kiện lượt kế tiếp là sau ít nhất 4 giây tính từ lượt đã quăng. Bắt đầu lượt mới cần đọc lại condition đã commit. Resume dùng UUID cũ, cùng checkpoint. Client gửi nhả nút ở tick tiếp theo để thao tác giữ cũ không chạy khi mở lại. Thời gian mất kết nối không sinh hao mòn.
- Phase B gửi thay đổi input theo lô khoảng 2 giây, chốt khi pause/đóng màn hình và giới hạn client chạy trước checkpoint. Máy chủ tính hao từ input đã xác nhận. Spectator chỉ nhận tín hiệu trạng thái nhẹ. Reducer Phase A tái mô phỏng và trả receipt ổn định fishing:UUID. Dev LAN và Supabase phải áp khóa + unique receipt và chốt cá, mồi, dây/lưỡi, độ bền, XP và journal trong một transaction trước khi broadcast. Phase A chưa nối DB hay realtime.
- Migration dự kiến thêm rod instance giữ owner scope, SKU và durability. Backfill theo ID hàng cũ và thứ tự đơn vị để chạy lại an toàn, giữ đồ đã sở hữu và bộ sưu tập. Đọc được phiên RC2 trong thời gian rollout hoặc kết thúc rõ tối đa một lần. Kiểm thử migration local/cloud sau hợp nhất hotfix.

## Donor xác minh

| Donor và pin | Bằng chứng và tái sử dụng |
| --- | --- |
| [Fishing Examples · 45164db](https://github.com/urcades/fishing-examples/tree/45164db5db7c5f689dc3c50bae54354cb00d5944) | Quăng ở cả 4 ví dụ playground WASM. Conformance WASM và Python qua 12 traces/8.080 tick và bài edge/geometry. Tham khảo vòng đời nibble và replay. |
| [Fishing System · 354b704](https://github.com/urcades/fishing-system/tree/354b7047a3afea25b7d2b097d69af204248f6087) | 9 test package pass sau khi checkout LF để khớp protocol checksum. Tích phân moveAxis từ src/dynamics.ts dùng trong Tracking và Underwater, kèm MIT. |
| [Chill Fishing · 2c35441](https://github.com/cristianjeffries/chill-fishing/tree/2c35441c0d1fb51242c0cc5718c7f1970151425c) | Qua tutorial và quăng. Kiểm game.js có profiles, depth, gear, nhật ký. Dùng lại createChillReelReady cùng lực đẩy, ma sát, nảy và overlap từ bản MIT trong OLW. |
| [Fisch Recreation · c0423a6](https://github.com/littensy/fishing-minigame/tree/c0423a68be55864a6063824fde5319511f647430) | Đọc src/shared/replay.luau và src/server/gameplay/reeling.server.luau cùng cast/lure. Có encode input, simulate, kiểm người gửi và thời gian. Tham khảo hợp đồng. Roblox Studio/Rojo chưa chạy. |
| [Hooked! · 58c5e08](https://github.com/cnrasili/Hooked/tree/58c5e08b10e33b79da2d2c8dba62deeda567e1b4) | Mở game, audit js/game.js, entities.js, input.js. Có dẫn ngang, tải móc, nhiều cá rơi, trash và shop. Checkout thiếu giấy phép. Bản Underwater dùng tích phân MIT của Fishing System cùng logic va và chốt một cá do OLW viết. |
| [Tidefall Phaser · 6a77169](https://github.com/stateloop-connected/source-tidefall-phaser/tree/6a77169d198757413ccd92d310bf655d2f177506) | Chạy browser và 6 unit upstream. Kiểm FishingSystem.js, catalog và biome. Gọi trực tiếp tick/tap từ tidefallFishingFsm.ts của OLW. |
| [Fishing Game · 9ccb039](https://github.com/jm-wltr/fishing-game/tree/9ccb03995c560a27283a031e7f70ec06147a99fe) | Mở Canvas và đọc script.js về cue phao, nước, âm thanh và phản xạ. Tham khảo trình bày. |
| [Tidewater · 4811ba4](https://github.com/WangXP7/tidewater-fish/tree/4811ba48d795197de5621985f404e765c0b7c0ef) | npm test pass gồm thiết bị, cỡ cá, biome, cooler và WebGPU smoke. Xem CatchMinigame.js và FishingRod.js. |
| [Tideline · fbde9b7](https://github.com/lingting-only/tideline-fish/tree/fbde9b760bf35ca3129333b3d5d88c8303fe6603) | Mở trang và đọc biteSystem.js, casting.js, reelMinigame.js cùng gear/location data. Tham khảo tách hệ thống. |

Tension kế thừa quy tắc giữ tăng lực/tiến độ, thả hạ lực và cá tự kéo từ bản MIT canvas-games của OLW. Sandbox dùng 16 PNG Fishing Frenzy hiện có, tổng 6.449 byte. Kho FarmRanchLife local có strip bobber_float_4f, bobber_bite_4f, fishing_spot_bubbles_4f và giấy phép. Artwork M3e được nối sau chấp nhận ở Phase B. Phase A thêm 0 byte art production.

## Chạy sandbox và test

PowerShell:

    Set-Location 'C:\Users\admin\Downloads\OLW-feat-deep-fishing-progression'
    npm ci
    npm exec -- vite --config prototypes/fishing/vite.config.mts --port 4397 --strictPort

Mở [sandbox localhost](http://127.0.0.1:4397/prototypes/fishing/). Vite sandbox không chạy relay và không đọc hay ghi save OLW. Lượt lặp lại dùng seed 23, Vịnh, cá koi hoàng kim, cần nước sâu, dây tải nặng, lưỡi cá lớn và chặng tiếp Chuẩn nhịp. Trường tình trạng có cần nguyên vẹn, còn nửa độ bền và sắp gãy. Save DEV có hai hồ sơ, lối vào từ bản đồ, fullscreen, dữ liệu qua restart và Safari vật lý thuộc Phase B.

    npm exec -- playwright test -c prototypes/fishing/playwright.config.mts
    $env:OLW_M3G_BALANCE='1'
    npm run test -- --run --silent=false tests/unit/deepFishingBalance.test.ts

Playwright sandbox có 9 pass và 3 skip theo project. Kiểm bắt cá thư giãn trên desktop và Chromium mô phỏng iPhone 430×932, hủy touch khi giữ, kéo lưỡi landscape, hai sandbox đồng thời và bắt koi qua ghìm dây rồi chuẩn nhịp. Hai E2E co-op farming/donor RC2 pass. Bộ mô phỏng và lớp authority có 33 test, hai benchmark opt-in pass. Full Vitest có 957 test pass và 2 benchmark skip mặc định. Hai suite Canvas jsdom donor đã biết trong AGENTS.md dừng lúc khởi tạo. Typecheck, lint (0 lỗi, 4 warning RC2), private assets và production guard pass.

Đo Chromium headless tại desktop 1100×820 và mô phỏng iPhone 430×932 cho p95 khoảng cách frame RAF ở sandbox lúc chờ là 16.7 và 16.8 ms. Vòng lặp ghìm cá koi headless trong Chromium có khoảng 57 nghìn tick sau warm-up, trung bình khoảng .0004 ms/tick. Các số này không đại diện cho thiết bị thật hoặc cả overworld. Hai bản build trước/sau correction giữ cùng tên JS theo hash. Prod guard kiểm 7 bundle, và các chuỗi định danh sandbox/override vắng trong dist. Sandbox và bộ mô phỏng chưa nối entrypoint production nên thay đổi Phase A thêm 0 byte vào bundle ứng dụng.

Media local ở C:\Users\admin\Downloads\OLW-M3g-playtest. Có video 26,76 giây của lượt huyền thoại hai chặng, ảnh bắt cá trên portrait và dẫn lưỡi ngang. Nghiệm thu Supabase Cloud, migration, Safari thật và RC3 chờ baseline đã chấp nhận.
