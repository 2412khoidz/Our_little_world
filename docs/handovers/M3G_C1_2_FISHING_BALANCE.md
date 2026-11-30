# M3g-C1.2 — Cân bằng câu cá v9

Bản chơi thử chạy trong thế giới Dev LAN trên nhánh `feat/m3g-c1-2-fishing-escape-balance`. Thông số chờ chủ dự án duyệt qua playtest.

## Baseline và phụ thuộc

| Mốc | Commit |
| --- | --- |
| Main đã fetch trước khi tạo worktree | `67cf29cd9741ec5d74b372dd784bb7d6101ac9ed` |
| Hotfix C1 đã kiểm trên worktree gốc | `9efb54af563a8023803dcef967973985de73399c` |
| Baseline C1/HF đã ghép trên main mới, trước khi sửa cân bằng | `73e2e2b0314c7f91cffc3c08d881c24ecde5d3f7` |
| Triển khai C1.2 và báo cáo mô phỏng | `bc6a39a9742b693aa93df08674686aef87b0faee` |

Worktree `C:/Users/admin/Downloads/OLW-feat-m3g-c1-2-fishing-escape-balance` tạo bằng `worktree:new`, sau đó chuyển commit C1 và HF vào nhánh riêng. Không thấy commit hoặc nhánh C1.1 đã bàn giao trong các ref/worktree đã kiểm. Phần mua của C1.2 dùng Quầy dụng cụ và giao dịch hiện có. Dịch vụ sửa chữa vẫn chờ hợp đồng C1.1. C2 Supabase giữ các phụ thuộc trong [bàn giao C1](M3G_FISHING_PHASE_C.md).

## Cách thử trong world

[Mở OLW qua Wi-Fi](http://10.172.185.128:4485/?extended-world=1). Có save Dev LAN riêng để thử hai danh tính Mây và Nắng.

1. Tại nhà, mở **Ba lô → Nhận dụng cụ cơ bản**. Nếu cần đang trong tủ kho, lấy ra Ba lô. Tới bờ ao Đồng ruộng và dùng **J** hoặc nút **Câu cá**.
2. Chọn đồ câu có thật rồi thử **Tầm ném: gần bờ** và **Tầm ném: xa bờ**. Máy chủ vẫn chọn ô nước hợp lệ, loài và minigame. Ao ở tile `(51,11)` là điểm đã kiểm thử.
3. Thử giữ sai nhịp trong Bám theo cá hoặc thả dây lâu trong Ghìm dây. Khi thấy **Cá sắp tuột**, lấy lại kiểm soát để giảm nguy cơ. Trong Dẫn lưỡi, rê chậm khi cá cảnh giác. Trong Thư giãn, đợi **Cá cắn câu!**.
4. Trong nội thất **Quầy dụng cụ**, đứng gần quầy và bấm **J**. Mua dây đàn hồi hoặc mồi để thử đổi bộ. Ô đứng đã kiểm tự động là `shop_tool (8,9)`. Xem cá đã bắt ở **Sổ cá** trong bảng chọn đồ câu.

Chạy lại bằng PowerShell trong worktree.

```powershell
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY='1'
$env:VITE_OLW_PHYSICAL_INVENTORY='1'
$env:OLW_DEV_LAN_STATE_FILE='.dev-lan-state-inv2-m3gc12-playtest.json'
npm run dev -- --host 0.0.0.0 --port 4485 --strictPort
```

## Audit v8 và quyết định v9

| Mode | Thất bại đã có ở v8 | Luật v9 |
| --- | --- | --- |
| Thư giãn | Giật lúc rỉa mồi hoặc để hết một cửa sổ cắn. Một lần giật đúng sau đó tự lên cá trong 1 giây. | Hai cơ hội cắn thật, nhịp thứ hai cách 54 tick. Giật sớm phải thả tay đợi 42 tick, vẫn có thể sửa lỗi trong cửa sổ. Bỏ cả hai nhịp thì cá thoát. |
| Chuẩn nhịp | Mỗi lần bấm hụt trừ tiến độ, tiến độ rơi về 0 hoặc hết 6 giây thì thua. Một lần bấm hụt khi tiến độ thấp có thể kết thúc ngay. | Giảm phạt lần hụt đầu xuống 45%, tối đa một nửa tiến độ hiện có. Từ lần sau dùng phạt theo hồ sơ cá. Giữ đồng hồ 6 giây của Tidefall. |
| Bám theo cá | Ngoài vùng bị tụt tiến độ. Chỉ khi tiến độ ở 0 liên tục 108 tick mới tuột. Đưa tiến độ nhích lại có thể xóa toàn bộ chuỗi thua. | Ngoài vùng vẫn tụt tiến độ và tăng nguy cơ theo khoảng lệch, đặc tính cá và lực giật. Bám lại giảm nguy cơ, lưỡi phù hợp giữ tốt hơn. Cảnh báo ở 48%, cá thoát ở 100%. Chặng tối đa 24 giây. |
| Ghìm dây | Ngưỡng chùng và quá căng, grace 0,32 giây, tuột khi chùng lâu và tension đủ sâu. Căng quá có hao cần, đứt dây hoặc hỏng lưỡi. Cá có stamina, cảnh báo và cú vùng cuối. | Dùng cùng bộ mô phỏng tension. Nguy cơ tuột tích lũy khi chùng sau grace theo độ chùng, lực giật và độ bám. Lấy lại lực giảm nguy cơ. Quá tải vẫn gây hỏng theo bộ đồ. Chặng tối đa 34 giây. |
| Dẫn lưỡi | Ba lần chạm vật cản làm hỏng lưỡi, cần có thể gãy. Cá bơi qua lưỡi đứng yên có thể tích đủ tiến độ để tự mắc. Các lượt không tiến triển có thể chờ đến 75 giây. | Lưỡi phải có tín hiệu dẫn mồi. Lia nhanh sát cá làm cá cảnh giác và đổi hướng, từ từ hoặc lùi ra giúp hồi. Cá thoát khi cảnh giác đầy. Giữ vật cản và bước nâng lưỡi. Chặng tối đa 26 giây. |

Lượt world mới dùng v9. Lượt đã lưu và replay v7/v8 dùng luật cũ. Mô phỏng fixed tick 60 Hz, giới hạn toàn lượt 75 giây và lease server 90 giây được giữ riêng. Cặp chặng dài nhất có tổng giới hạn fight 60 giây. Khi trình duyệt xác nhận mất mạng hoặc trang vào nền, client dừng bước cục bộ. Sau tải lại, client tiếp tục từ checkpoint máy chủ đã xác nhận, với giới hạn 96 thay đổi input mỗi lần gửi. Cast ID, vật phẩm bị giữ, hao mòn, phần thưởng và receipt vẫn qua transaction C1.

### Vùng xanh

V8 bằng v7 × 1,18. V9 dùng bề rộng v8 × 1,16, với sàn Bám theo cá 4,8% và Ghìm dây 4,9% toàn thanh. Sàn áp dụng cho giá trị sau clamp. Biên công thức v8 Bám theo cá là 1,6225–14,16%, v9 4,80–16,43%. Ghìm dây v8 có floor/cap 1,3275–24,19%, dù đầu vào `safeWidth ≤ 0,78` giới hạn cực đại tới 23,01%. Từ cùng đầu vào, Ghìm dây v9 tối đa 26,69%. Các biên là biên công thức, bề rộng của từng loài/rig thấp hơn tùy hồ sơ.

Ví dụ với seed 23, Cá hồi sen + cần gỗ ở Bám theo cá là 3,75% v7, 4,42% v8 và 5,13% v9. Đây là mẫu đối chứng, điều kiện v9 loại bộ cần gỗ khỏi lượt Cá hồi sen. Cần chắc tay với đúng mồi đạt 8,41% trên mẫu đó. Cá chó sông + cần chắc tay trong Ghìm dây tăng từ 7,34% lên 8,52%, còn koi hoàng kim với cần nước sâu tăng từ 5,89% lên 6,84%. Mô phỏng thử thêm 8%, 16% và 24% trên cùng seed. Mức 16% cải thiện khoảng điều khiển trong các mẫu chính mà vẫn giữ áp lực ở cá hiếm. [Bảng chi tiết](../research/fishing/M3G_C1_2_SIMULATION.md)

## Catalog và luật chọn cá

Tám archetype là `calm`, `zigzag`, `dart`, `tank`, `diver`, `burst`, `trickster` và `legendary`. Cột depth là độ sâu ưa thích, dùng để tính xác suất. Các ngưỡng dựa trên thuộc tính trang bị, sau khi xác thực SKU và điều kiện dây hợp cần.

| SKU | Độ hiếm / archetype | Habitat, depth | Ưa thích | Điều kiện bộ câu v9 |
| --- | --- | --- | --- | --- |
| carp_pond | common / calm | ao .25 | mồi bột | Bộ cơ bản |
| fish_minnow | common / dart | ao, suối, vịnh .16 | giun | Bộ cơ bản, loài dự phòng cố định |
| fish_catfish | uncommon / tank | ao, suối .48 | giun, mưa | Bộ cơ bản |
| fish_bass | uncommon / zigzag | ao, suối, vịnh .34 | mồi giả, hè | Bộ cơ bản |
| donor_trout_stream | uncommon / dart | suối .37 | côn trùng, xuân | Bộ cơ bản |
| koi_pastel | rare / trickster | ao .29 | mồi bột, chạng vạng | Lực cần ≥ .40, độ bám lưỡi ≥ .60 |
| lotus_trout | rare / diver | ao, suối .48 | tép, mưa | Lực ≥ .43, tầm ≥ .58, mồi tép/côn trùng/giả |
| fish_pike | rare / burst | suối .57 | mồi giả, thu | Lực ≥ .48, sức dây ≥ 1.02, độ bám ≥ .60 |
| fish_puffer | epic / trickster | vịnh .48 | tép | Lực ≥ .49, tầm ≥ .60, độ với lưỡi ≥ .50, mồi tép/giả/nước sâu |
| fish_swordfish | epic / diver | vịnh .77 | mồi nước sâu, thu | Lực ≥ .63, tầm ≥ .84, sức dây ≥ 1.14, độ bám ≥ .75, mồi nước sâu/giả |
| fish_golden_koi | legendary / legendary | vịnh .70 | mồi bột, chạng vạng | Lực ≥ .85, tầm ≥ .80, sức dây ≥ 1.14, độ với ≥ .85, mồi bột/nước sâu |

V8 lọc habitat và tầm `depth ưa thích ≤ tầm cần + .10`. Các lớp trọng số rarity lần lượt là 65 / 28 / 9 / 3,1 / 0,25. V8 dùng bình phương hệ số depth, ×1,65 khi hợp flavor, ×1,28 khi khớp điều kiện mùa/giờ/thời tiết và bonus luck trên cá ngoài common. V9 lọc điều kiện trang bị sau habitat và mode hợp lệ. Loài bị loại có trọng số 0. Trọng số hợp lệ dùng cùng hệ số rarity và ENV, lũy thừa depth 1,4, độ vừa cỡ lưỡi `0,82 + 0,24 × fit`, luck cũ, mồi đúng loại ×2,25 hoặc giun ×1,35. Mồi giả trái flavor vẫn ×1,25 với cá dart. Nếu tổng bằng 0 thì chỉ dùng cá bống common hợp habitat. Tầm ném thực tế được lấy từ ô nước máy chủ xác thực.

Mode lấy tích của trọng số archetype × hệ số loài × rarity × habitat × ENV, rồi chuẩn hóa sau lọc. Mưa tăng Tension ×1,2, đêm giảm Underwater ×0,82, suối tăng Tracking ×1,17. Tỷ lệ thêm chặng theo rarity là 0% / 6% / 36% / 59% / 92%, chỉ khi có follow-up tương thích. Ao nối Chuẩn nhịp ↔ Bám cá. Suối nối Bám cá ↔ Ghìm dây. Vịnh nối Dẫn lưỡi → Ghìm dây hoặc Ghìm dây → Chuẩn nhịp. Có bảng trọng số và xác suất cụ thể theo loài/habitat trong báo cáo mô phỏng.

## Trang bị, ví và tiến trình

Cần có lực, điều khiển, nhịp cuốn, độ bền, độ uốn, tầm, độ nhạy và luck. Dây có sức tải, đàn hồi, mức chịu mòn và lực cần tối thiểu. Lưỡi có cỡ cá, độ bám và độ với. Mồi trả phí thay đổi cơ hội hoặc tính tương thích và được tính vào chi phí lượt. Các tác động lúc fight giữ định nghĩa catalog. Chọn trang bị có thể nới quyền tiếp cận rarity và thay đổi cơ hội, species/mode vẫn do server rút.

Quầy dụng cụ trừ ví và cấp stack/instance bằng route mua hiện tại `/farm/buy-seed` và queue INV.2, có kiểm tra đứng gần quầy, số lượng, đủ xu, chỗ trong túi và idempotency. Giá các biến thể lấy catalog M3g. Cần gỗ thay thế có giá 35 xu, bộ đầu tiên vẫn lấy ở nhà. Dây thường 4 xu, lưỡi thường 7 xu. Mồi giun từ thao tác câu có giá 0 và quầy bán đồ câu không bán giun. Không dùng rank để chặn mua.

Với ví đầu 50 xu, bộ miễn phí đủ thử cả năm mode theo habitat. Đường hợp lý lên rare đầu tiên là cần chắc tay 270 xu + dây đàn hồi 9 xu + lưỡi thường. Ở ao starter, policy casual mô phỏng thu ròng 11,40 xu/lượt nên cần khoảng 21 lượt để bù phần chênh 229 xu. Ước tính bỏ qua di chuyển, khâu bán và sai khác giữa người chơi. Tép mở được Cá hồi sen nhưng tốn 6 xu mỗi lượt. Ở vịnh, cần quăng xa hoặc cần nước sâu có đường mua trực tiếp từ hệ thống ví hiện có. Với vịnh mồi sâu, policy casual mô phỏng âm 10,87 xu, còn skilled dương 13,97 xu. Mồi sâu là lựa chọn có chi phí và cần kỹ năng để bù.

## Art và đối chiếu Teamobi

Đã đối chiếu [Asset Browser R3.1](http://127.0.0.1:8891/), README, shortlist, bảng donor, index SQLite và contact sheet. Nguồn local gồm `extracted_assets`, `kpahjavamod`, `ninjaschool`, `HaiTacTiHon` và Avatar. Trong bộ loose scan có lần lượt 233.014, 154, 17.219 và 6.967 ảnh với đuôi phổ biến. Đây là số file theo thư mục, có bản trùng và chưa bao gồm mọi định dạng archive.

| Mục cần | Đối chiếu Teamobi | Bản dùng trong OLW |
| --- | --- | --- |
| Cần `rod_basic`, `rod_bamboo` | Avatar part 442, asset #50364, crop `141,92,17,11` của `res/medium/big/3.png` | Icon nguyên bản theo 8 SKU. Dáng cầm, uốn và dây từ Phase B. |
| Cần chắc/tải nặng và cần cuối | Avatar part 445 crop `142,81,17,11` và part 446 crop `142,70,17,11` của cùng tệp. Có pose offsets, thiếu timing cast/reel đủ xác minh. | Icon mới trong atlas dụng cụ OLW và màu cần Phase B. |
| Cá đủ 11 SKU | Avatar item `res/medium/item/12446.png` #53321 là cá mập trang trí 26×29, chưa có loài hoặc dải bơi dùng được từ bản audit. | Atlas Coast, Beach & Fishing v1.0 đủ 11 icon và 44 khung bơi. Sổ cá dùng cùng atlas khi mở. |
| Dây, lưỡi, mồi | Chưa thấy bộ tương ứng có mapping nguồn và giấy phép trong shortlist. | Bốn cuộn dây, bốn lưỡi và sáu mồi vẽ pixel cho OLW. Ô cơ bản trong bộ chọn giữ icon từ HF. |
| Phao, nước, cast/reel | Ninja có bảng part/offset và KPAH có vùng vẽ 25×25. HTTH có chuỗi layer và asset biển. Bản audit chưa xác nhận chuỗi câu hoặc tải được ánh xạ phao theo event. | Phao, gợn và hiệu ứng từ atlas ranch/Cabacos/Tidefall của OLW. Avatar Phase B giữ nhận diện. |

Ba crop cần và ảnh cá mập đã được đối chiếu trực quan từ sheet R3.1. Các mảnh Teamobi là tài nguyên game được trích xuất. Không tìm được quyền phân phối lại cho các ứng viên câu cá nên chúng được ghi làm tư liệu. Không chép ảnh hoặc code Teamobi vào repo. Gói Coast có `LICENSE.txt` hỗ trợ game cá nhân/thương mại, dùng trong game theo [biên bản Phase B](../art/M3G_FISHING_DONOR_PROVENANCE.md). `fishing_free.zip` có giới hạn sử dụng phi thương mại, Sunnyside local chưa cần thêm asset. Atlas `m3g-tackle.png` do OLW tạo, 128×48, 22 ô 16×16, 1.717 B, dựng lại bằng `scripts/generate-m3g-tackle-icons.py`. Không chuyển hệ thống quỹ đạo, vật lý hoặc hiệu ứng D1 của Tidewater/Tideline vào C1.2.

## Kiểm chứng

- Báo cáo chạy 13 cấu hình habitat/trang bị/ENV × 10.000 seed × 2 version, thêm 48 seed mỗi cấu hình thử vùng và 120 seed mỗi cấu hình chơi. Có đủ policy bất động, lặp, casual, skilled, gần tối ưu; tỷ lệ bắt, thoát, hỏng, p50/p95, mồi và chi phí thay thiết bị quy đổi. [Mô phỏng và bảng xác suất](../research/fishing/M3G_C1_2_SIMULATION.md)
- Ao starter v8/v9 với policy lặp là 26,7%/6,7%. Casual ở ao 80,8%/81,7%, p95 khoảng 61,5/28,1 giây. Vịnh starter bất động giảm từ 5% xuống 0%, còn hai bộ nâng cấp ở vịnh từ 60,8–64,2% xuống 0%. Các số là kết quả policy mô phỏng.
- 80 ca Vitest qua, gồm replay/authority lịch sử, v9, bốn nhóm đồ, shop, bao đồ đầy, gửi lại receipt, logic UI và báo cáo. Giả chỉ số/rarity/rod stack hoặc ID của người khác bị từ chối.
- 7 ca Playwright qua trong hai suite world/INV.2, gồm mua dây trong world, từ chối mua từ xa, thử lại giao dịch, hai client, reload, hủy, Chromium cảm ứng, tạm dừng khi browser offline và thả touch. Chạy lại riêng ca Chromium cảm ứng qua IP Wi-Fi đạt, bao gồm isSecureContext=false và thiếu crypto.randomUUID. Chưa chạy trên thiết bị thật.
- Typecheck, lint, production build, public production guard và verify private asset đều qua. Có ba cảnh báo Fast Refresh cũ và cảnh báo chunk lớn. Bộ test toàn repo chưa chạy. Còn nghiệm thu độ khó, thử chu kỳ sửa chữa với C1.1, Cloud và đo thực tế trên Android/iPhone.

Để dựng lại bảng, chạy `$env:OLW_M3G_C12_REPORT='1'` rồi `npx vitest run tests/unit/fishingV9Balance.test.ts`.

### Hotfix thao tác Kho nhà trên LAN HTTP

Kho nhà và Ba lô dùng chung khóa gửi giao dịch UUID v4 với luồng câu. Khi trình duyệt không có crypto.randomUUID, helper tạo UUID bằng crypto.getRandomValues. Trước hotfix, yêu cầu chuyển cần hoặc nhận bộ cơ bản dừng trong trình duyệt trước khi gửi lên máy chủ. Bài kiểm tra di động giờ mở Kho nhà, chạm Lấy vào ba lô, xác nhận đúng stack/instance, nhận dây và lưỡi qua nút Nhận dụng cụ cơ bản, rồi quăng cần. Ca này tái hiện lỗi với bản cũ và đạt ở bản sửa trên cả Chromium loopback tắt randomUUID và Chromium qua Wi-Fi HTTP. Save chơi thử ở cổng 4485 được giữ lại.

### Cập nhật cân bằng v11

Bản v11 phân vùng xanh và tốc độ thu theo nhóm độ hiếm. Cần, dây và lưỡi phù hợp vẫn hỗ trợ điều khiển và giúp gặp cá hiếm. Cần gỗ mặc định gặp cá thường hoặc ít gặp. Mỗi cấu hình sau chạy 64 seed với policy casual, thời gian là trung vị từ lúc quăng đến khi lượt kết thúc.

| Cá | Cơ chế | v9 | v11 cùng bộ đồ |
| --- | --- | ---: | ---: |
| Cá bống nhỏ | Bám theo cá | 19,7 s | 6,0 s |
| Cá bống nhỏ | Ghìm dây | 24,3 s | 8,8 s |
| Cá trê | Bám theo cá | 28,3 s | 6,8 s |
| Cá trê | Ghìm dây | 37,2 s | 15,4 s |

Cá hiếm trong hai cơ chế này có cú lao, lặn vào chỗ nấp, nhảy hoặc lắc đầu theo hành vi. Người chơi nhận tín hiệu trước khi giữ, thả hoặc thả rồi giữ. Lỡ nhịp lần đầu tụt tiến độ. Lỡ lần thứ hai có thể tuột cá. Bắt cá sau khi xử lý đúng tất cả các cú phản kháng trong lượt nhận phẩm chất Bạc, được giá bán cao hơn 25%. Phiên đã tạo trên v7–v10 giữ logic của phiên bản đã lưu.

Tỷ lệ dưới đây là xác suất cá cắn câu tại Gull Bay trong fixture trời quang, ban ngày, mùa hè. Bộ trong ảnh gồm cần chắc tay, dây thường, lưỡi nước sâu, mồi bột. Đứng ở vị trí khác có thể đổi độ sâu thực tế.

| Bộ và tầm ném | Cá bống nhỏ | Cá nóc | Cá kiếm | Cá chép vàng |
| --- | ---: | ---: | ---: | ---: |
| Bộ trong ảnh, gần bờ trước điều chỉnh | 61,5% | 0% | 0% | 0% |
| Bộ trong ảnh, gần bờ v11 | 20,0% | 18,9% | 0% | 0% |
| Bộ trong ảnh, xa bờ v11 | 11,6% | 52,9% | 0% | 0% |
| Cần nước sâu, dây gia cường, lưỡi nước sâu, mồi sâu, xa bờ | 8,1% | 32,0% | 47,2% | 2,5% |

Mở bảng câu tự chọn món dùng được theo phẩm chất Vàng, Bạc, thường, rồi đến hạng và tình trạng. Dây được chọn trong nhóm tương thích với cần hiện tại. Có thể đổi từng món trước khi quăng. Quầy dụng cụ có hai cần mới cùng hạng và giá 870 xu. Cần rạn san hô thêm 4 điểm phần trăm vùng xanh Ghìm dây, tầm ngắn hơn cần nước sâu. Cần lướt sóng thêm 4 điểm phần trăm vùng xanh Bám theo cá và có tầm xa, đổi lại chịu tải và độ bền thấp hơn cần nước sâu. Hai biểu tượng mới được tạo bằng pipeline OLW đã có.

Mồi giun dùng một lần, nhận 8 con một lần qua nút Nhận dụng cụ cơ bản tại nhà, mua thêm 1 xu/con tại Quầy dụng cụ. Mồi giả giá 16 xu, dùng 4 lượt. Nó hợp cá vược, thời gian chờ cắn lâu hơn mồi tươi và có hệ số thu hút cá hiếm thấp hơn. Mỗi lượt quăng trừ đúng một mồi hoặc một lượt bền, kể cả hủy và hết hạn. Lượt chưa quăng không trừ. Mồi giả cũ trong stack được tách bằng chuẩn hóa túi đồ, mỗi món giữ một bộ lượt bền. Tồn kho riêng và các phiên đang giữ đồ vẫn được đọc khi tải lại.

Đã đọc lại audit Teamobi R3.1 cho mảng biển. Ảnh cá mập Avatar trong shortlist là vật phẩm trang trí, chưa có bộ bơi theo loài và xác nhận quyền đưa vào game. Giữ 11 loài trong đợt cân bằng này. [Shortlist R3.1](http://127.0.0.1:8891/)

Playtest trên [world Dev LAN cổng 4485](http://10.172.185.128:4485/?extended-world=1). Bản này chạy trên nhánh feat/m3g-c1-2-fishing-escape-balance, tiếp nối 6f8fe75. Production Supabase và kiểm tra trên điện thoại thật vẫn cần nghiệm thu riêng.
Kiểm chứng v11 gồm 102 ca Vitest, 3 ca Playwright world, và chạy lại ca cảm ứng qua IP Wi-Fi với isSecureContext=false và thiếu crypto.randomUUID. Bộ kiểm tra bao gồm chọn dây tương thích, đổi món thủ công, hiển thị hai cần ở quầy, lấy cần từ Kho nhà, hai người câu độc lập, xuống mồi sau hủy, hao bốn lượt mồi giả, hết hạn, lưu lỗi, nhận đúng một phần thưởng và replay. Lint, typecheck trong build, production guard và kiểm tra asset riêng đều qua. Lint giữ ba cảnh báo Fast Refresh cũ. Build giữ cảnh báo chunk lớn. Atlas dụng cụ 128×48 giữ nguyên số texture và tăng 149 byte. Phạm vi xác minh là các suite liên quan đến lần cân bằng này.
