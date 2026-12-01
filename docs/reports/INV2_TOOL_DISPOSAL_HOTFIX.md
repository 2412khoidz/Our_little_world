# INV.2-HF — Dụng cụ dư và xử lý vật phẩm

## Kiểm tra nguồn gốc

- Baseline `origin/main@67cf29c` chứa INV.2 từ `337b068` và các bước RC3.1/RC3.2 `04c7749`, `3a03812`. `fix/m3g-c1-hf@9efb54a` phục hồi việc lấy và chọn cần câu, kể cả cần ở ngoài hàng đang dùng. Commit đó chưa có chính sách bán hoặc bỏ dụng cụ dư.
- Save tổng canonical đã chứa **hai cần gỗ, hai cuốc cơ bản, hai bình tưới, hai bình nước**, cùng một cuốc đồng và một bình tưới vàng. Dữ liệu gốc chỉ có SKU, số lượng, chủ sở hữu, phẩm cấp và thời điểm. Không thể suy ra từng món là mua hay cấp từ dòng đã cộng gộp.
- Migration tách số lượng cũ thành các ô trang bị riêng, giữ tương ứng từng món và sinh ID ổn định khi nguồn thiếu định danh. Hai save INV.2 được kiểm tra riêng có một cần, một cuốc, một bình tưới trong ba lô và một bình nước trong kho. Các ngăn đã đọc không có ID cá thể trùng.
- Lỗ hổng cấp dư khác nằm ở `pendingStarterTools`. Bản trước chỉ kiểm tra ba lô của người nhận, bỏ qua kho chung và ngăn giữ hộ của họ. Hai người có dụng cụ riêng là hợp lệ. `starterOwner` nhận diện dụng cụ được cấp và `instanceId` nhận diện từng món. Giao dịch mua mới qua quầy Dev LAN mang `metadata.provenance.source = purchase` với các trang bị cá thể.
- Chuyển kho và nhập lối tắt thay chỗ hoặc trừ đúng số lượng từ ô nguồn. Trang bị theo ID chồng là trạng thái hiển thị. Reconnect đọc lại save. Đường cấp, bán và bỏ đi qua khóa phiên bản và biên nhận phát lại của kho vật lý. Không thấy các đường này tự nhân bản cùng ID trong dữ liệu và ca đã kiểm tra.
- Bản trước khóa bỏ/bán toàn bộ SKU thiết yếu và dụng cụ có `starterOwner`, kể cả khi đã có món thay thế.

## Chính sách đã triển khai

- Ưu tiên dụng cụ có sẵn trong ba lô, kho chung hoặc Đồ giữ hộ của chính người chơi. Khi không còn món sử dụng được trong một họ, về nhà dùng **Nhận dụng cụ còn thiếu**. Cách này cũng cứu trường hợp cần duy nhất đã gãy. Dụng cụ của người kia vẫn thuộc ba lô của họ.
- Đứng cạnh tủ để bỏ dụng cụ dư từ kho chung hoặc Đồ giữ hộ. Bỏ tại kho chung phải để lại một món dùng được cùng họ trong kho. Khi xử lý từ ba lô, món thay thế có thể nằm trong ba lô, kho chung hoặc Đồ giữ hộ của chính người chơi. Cần gãy không tính là món thay thế.
- Bán tại chợ từ ba lô. Giá lấy từ catalog, dụng cụ cũ còn dùng được chưa có giá thu hồi nhận 1 xu. Đồ cấp miễn phí và đồ hỏng có giá thu hồi 0 xu. Bán dụng cụ và bỏ vĩnh viễn đều xác nhận theo món đã chọn. Ô khóa, yêu thích hoặc được giữ cho giao dịch được bảo vệ.
- Ô, ID chồng, `instanceId`, phẩm cấp và độ bền của các món còn lại giữ nguyên. Cơ chế cứu dụng cụ chỉ tạo món cơ bản mới khi thiếu, giữ lại món hỏng và có thể bỏ riêng. Giá 0 xu cho món cấp ngăn vòng nhận miễn phí rồi bán. Đợt này chỉ kiểm chứng Dev LAN. M3g-C1-HF vẫn dùng địa chỉ tuyệt đối, ID và kiểm tra độ bền riêng cho cần. Họ cần bảo vệ bao gồm tám SKU M3g. Hai họ dây và lưỡi cũng dùng cùng chính sách khi M3g đăng ký chúng vào catalog.

## Save và nghiệm thu

Save backup `.dev-lan-state-inv2-tool-owner-backup.json` khớp SHA-256 của file canonical. Bản acceptance `.dev-lan-state-inv2-tool-owner-acceptance.json` và file `.dev-lan-state-inv2-tool-owner-reconciliation.json` nằm cục bộ trong worktree. Đối soát giữ **2 thành viên, 50 xu, 363 đơn vị, 64 nhóm trước chuyển đổi**. Lặp migration trên bản đã chuyển trả cùng SHA-256. Một probe riêng đã thử xác nhận bỏ cần trong kho, còn đúng một cần với ID gốc sau tải lại. Bản acceptance vẫn giữ đủ hai cần.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-fix-inv2-tool-disposal'
$fixture = Join-Path $PWD.Path '.dev-lan-state-inv2-tool-owner-acceptance.json'
$play = Join-Path $PWD.Path ('.dev-lan-state-inv2-tool-play-' + [guid]::NewGuid().ToString('N') + '.json')
[IO.File]::Copy($fixture, $play, $false)
$env:OLW_DEV_LAN_STATE_FILE = $play
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PHYSICAL_INVENTORY = '1'
npm.cmd run dev -- --host 127.0.0.1 --port 4435 --strictPort
```

[Mở bản chơi thử](http://127.0.0.1:4435/?extended-world=1). Ở tủ lạnh, chọn một trong hai dụng cụ giống tên, mở **Thao tác khác** rồi thử xác nhận bỏ. Thử chọn món cuối và đọc lời nhắc. Để thử bán, lấy món dư vào ba lô, đến chợ nông sản và dùng **Bán dụng cụ**. Mở lại game để kiểm tra ô và ví sau giao dịch.

## Kiểm tra

- Playwright qua hai ca đồng chơi desktop và viewport iPhone. Hai phiên kiểm tra kho, cấp dụng cụ còn thiếu và trao đổi. Chạy riêng Chromium với bản sao owner đã chứng minh số lượng đổi sau xác nhận và giữ đúng ID qua tải lại.
- HTTP server kiểm tra hai yêu cầu cùng phiên bản chỉ có một thao tác thắng, phát lại sau restart giữ biên nhận, kiểm tra vòng bán, giá và giữ món cuối. Hai người thử bỏ cùng kho với phiên bản cũ và đã làm mới.
- Typecheck, lint và build qua. Lint có ba cảnh báo Fast Refresh sẵn có. Vitest toàn bộ với hai worker chạy qua 1.025 ca, còn hai suite donor cần Canvas 2D trong jsdom.
- Dry-run ghép M3g-C1-HF báo một xung đột tại `devLanStarterTools.ts`. Khi ghép, giữ cấu hình họ dụng cụ tập trung đã gồm cần, dây và lưỡi M3g. Đã áp dụng đúng cách này vào bản ghép tạm ngoài worktree để chạy 29 ca, gồm tuyến câu M3g và kiểm tra thẩm quyền INV.2. Không đổi nhánh nào trong đợt này.
