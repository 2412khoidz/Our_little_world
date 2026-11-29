# ENV.1b — Môi trường bốn mùa và ánh sáng

**OWNER APPROVED** ngày 29/11/2026 tại `2c391ddcf480996a459300df262824ff71d4ae36`. Chủ dự án đã duyệt chất lượng mùa, thời tiết và ánh sáng. Giữ nguyên phần trình bày đã duyệt khi tích hợp.

Prototype DEV có bốn mùa ở Nông trại, Làng, Rừng, Vườn và Bãi biển. Bốn mùa đổi ngay trên lớp hiển thị. Hè dùng atlas Cabacos gốc. Xuân thêm tán hoa và cánh hoa. Thu có lá vàng, cam và lá rơi. Đông dùng nền tuyết, hai mẫu cây rụng lá, cây lá kim phủ sương và tuyết vẽ khớp trên mái nhà, nhà kính và giếng. Ao giữ mặt nước để hoạt ảnh và ngữ cảnh câu cá vẫn khớp.

Chi phí bổ sung 0₫. Tài nguyên lấy từ OLW và thư viện đã có trên máy.

## Mở playtest

PowerShell, từ máy Windows phát triển.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-feat-seasonal-environment'
npm ci
npm run assets:private:verify
npm run dev:env
```

Mở [prototype DEV](http://127.0.0.1:5178/?extended-world=1&env-preview=1). Với save mới, dùng nút tạo cặp đôi thử nghiệm rồi chọn một người. Vào **Nông trại**, mở **Mùa & thời tiết · DEV** và đổi mùa, giờ, thời tiết, cường độ hoặc mức hiệu ứng. Giá trị khởi đầu là Xuân, 12:00 và trời quang. Trên màn hình nhỏ, mức Nhẹ là mặc định. Thanh **Giờ** chỉnh ánh sáng trực tiếp. Chọn **Luôn ban ngày**, **Luôn ban đêm** hoặc **Theo giờ thật** trong menu **Ánh sáng** để chuyển lại sang lựa chọn của menu.

- Thử Xuân 06:00, Hè 12:00, Thu 18:30 và Đông 22:00. Quan sát mép ao, tán cây, tuyết trên mái và cửa sổ sáng khi trời tối.
- Chọn Mưa cường độ 25% rồi 100%, sau đó Mưa giông. Kiểm tra hạt mưa, vũng nước, gợn bắn và chớp dịu. Chọn Gió lớn, Tuyết, Sương mù và Cầu vồng để xem các hiệu ứng còn lại.
- Đứng yên khi đổi mùa và kiểm tra vị trí nhân vật. Di chuyển và dùng ruộng như thường. Đi vào Nhà khi đang mưa và quay lại Nông trại.
- Đổi giữa Nhẹ, Đầy đủ và Tắt hạt. Tắt hạt giữ ánh sáng và lớp ảnh theo mùa. Âm nền thời tiết theo âm lượng hiệu ứng của trò chơi và chỉ phát sau tương tác.

## Kết nối trạng thái NET.2

`WorldEnvironmentRenderer.update(state, quality, deltaMs)` nhận `WorldEnvironmentPresentation` gồm `season`, `hour` dạng giờ thập phân, `lightMode` tùy chọn, `weatherId` và `weatherIntensity` trong khoảng 0–1. Dùng cùng mã mùa `spring | summer | fall | winter` và mã thời tiết hiện có của Webfarmville. Hợp đồng hiển thị chấp nhận thêm `fog` nếu nguồn gọi cung cấp. Mưa nhẹ và mưa nặng hạt là cùng mã `rain` ở hai mức cường độ.

Có thể truyền trực tiếp snapshot `LivingWorldEnvironment` của NET.2 vào renderer khi tích hợp. Render có nội suy ánh sáng và thời tiết giữa các snapshot. Đồng hồ trong vòng lặp Phaser chỉ phục vụ chuyển động hạt, ánh đèn và nhịp chớp cục bộ. Bảng DEV dùng snapshot mock cố định có thể chỉnh bằng tay. Chất lượng, hạt, âm nền, vũng nước và tuyết tích là trình bày cục bộ.

Lớp Cabacos hiện có đổi texture bằng `Tileset.setImage`. Tile ID, chiều atlas và thứ tự lớp giữ nguyên. Cửa ra vào, va chạm, cao độ, cây trồng, nội thất và vị trí không lấy dữ liệu từ renderer. Bản mùa được tải theo yêu cầu và ghép đúng ô từ PNG nhỏ. Chuyển mùa hoặc rời Nông trại giải phóng texture cũ. Lượt tải chậm bị vô hiệu hóa khi người chơi đã chọn mùa khác hay rời bản đồ. Tài nguyên mùa không thuộc danh sách PWA precache.

### Thứ tự tích hợp đề xuất cho Project Coordinator

1. Dùng NET.2 `4ce68f2` và NET.2.1 `422e455` làm phía nguồn trên worktree tích hợp riêng. Sau đó áp dụng ENV đã duyệt tại `2c391dd` và xử lý các điểm giao trong `App.tsx`, `worldClock.ts`, `WorldScene.ts` và `eventBus.ts`.
2. Trong chế độ shared, chuyển snapshot `LivingWorldEnvironment` đã được NET.2 kiểm tra world/epoch/sequence vào Phaser. Dùng trực tiếp `hour`, `lightMode`, `season`, `weatherId` và `weatherIntensity` từ cùng một snapshot cho cả HUD và renderer. Giữ snapshot hợp lệ gần nhất khi reconnect trong cùng world. Khi đổi world, đợi snapshot của world mới và bỏ trạng thái cũ. Không suy giá trị từ đồng hồ máy hoặc tính lại luật thời tiết trong chế độ shared.
3. Trong bản chơi shared, dùng `WorldEnvironmentRenderer` đã duyệt với snapshot đó. Một scene chỉ chạy một luồng chiếu sáng và thời tiết. Giữ luồng fallback hiện hành cho backend chưa có snapshot shared. Giữ lựa chọn chất lượng và hạt hiệu ứng ở từng thiết bị.
4. Giữ bảng và override sau `import.meta.env.DEV` cùng `?env-preview=1`. Thanh giờ, mùa và thời tiết DEV chỉ thay đổi cách vẽ của tab đó. Trong chế độ shared, menu Ánh sáng gửi `world_light` qua NET.2 và chờ snapshot xác nhận. Giữ sự kiện local của ENV cho luồng hiện hành ở backend chưa có authority và cho override DEV cục bộ, không phát preview lên mạng.
5. Chạy kiểm thử tập trung trên hai client với đồng hồ hoặc múi giờ hệ điều hành khác nhau. So sánh năm trường trên khi đổi ngày hoặc mùa, đổi ánh sáng từ một client, đi qua các map khác nhau và reconnect. Kiểm tra một tab DEV và một tab thường để xác nhận override chỉ có tác dụng cục bộ. Chạy lại các ca ENV đã có trên bản tích hợp và kiểm tra production loại bảng DEV.

Ở nhánh ENV hiện tại, mùa và thời tiết đã duyệt vẫn được mở trong preview DEV. Các bước trên là phần việc của bản tích hợp. Chưa có kết quả kiểm thử authority hai client cho ENV + NET.2.1.

### Nguồn triển khai

- Mượn cách thay đúng các RGB trong dải màu từ mẫu Colbydude. Dùng Pillow để thay theo GID và nhóm hình thay vì đổi toàn bộ bảng màu lúc chạy. [Phaser palette swapping example](https://github.com/Colbydude/phaser-3-palette-swapping-example)
- Dùng API đổi texture tại chỗ được minh họa trong ví dụ Phaser 4. Đối chiếu cách giữ chỉ mục giữa các mùa với bộ LPC Revised. [Phaser Examples](https://github.com/phaserjs/examples) · [Ví dụ đổi Tileset Phaser 4](https://phaser.io/oss/examples/v4.1.0/tilemap/view/switching-tilesets) · [LPC Revised](https://opengameart.org/content/lpc-revised-fully-configured-4-seasons-tilesets-for-tiled-map-editor)
- Dùng lại độ dày và tốc độ hạt mưa từ PyDew trong OLW. Giữ mã thời tiết Webfarmville ở biên dữ liệu. Luật lịch và thời tiết Webfarmville nằm ở lớp gameplay hiện hành.

## Kiểm kê thư viện OLW_assets

Đã duyệt 109 tệp trên toàn cây thư mục, gồm nhóm `assets` (54), `demo_e` (12), `fishing_asset` (4), `items&farm` (28), `minigames` (2) và 9 tệp ở gốc. Hai ZIP Sunnyside v2.1 ở `demo_e` và `fishing_asset` có cùng SHA-256. Các nhóm UI, người chơi, cá, vật phẩm và minigame có đóng góp thấp cho mục tiêu cảnh quan nên chỉ kiểm kê ở cấp gói.

| Tài nguyên | Kích thước và độ phủ | Giấy phép và lựa chọn |
| --- | --- | --- |
| Cabacos đang dùng trong OLW | `ts_map.png` 1024 × 1024, ô 16 × 16. Có sẵn GID cỏ, bờ ao, đường, cây, hoa, hàng rào. | Dùng atlas đã vendored, kèm thông báo MIT của Phaser Studio trong thư mục donor. Giữ cách tô bóng và biên pixel của bản đồ. |
| Hollowmere đang dùng trong OLW | Nhà 160 × 216, nhà kính 192 × 152, giếng 64 × 64. | Dùng sprite hiện có. Tuyết là mặt nạ mới vẽ theo từng mái. Repo kèm MIT của Robin Trepte. |
| `puny-autumn.png` | Tấm 336 × 368, lưới 16 px, cây và tán lá Thu. | CC0, có thể dùng cho bộ cảnh mới. Kích thước lưới phù hợp, dải màu và nét viền khác Cabacos. [Puny Autumn](https://opengameart.org/content/puny-autumn) |
| `snowy_tileset_zaph.png` | Tấm RGBA 256 × 256, lưới 16 px là ứng viên. Có chủ đề tuyết. | Chưa xác nhận được phép phân phối theo đúng tệp. Giữ ở thư viện địa phương. |
| Pixel Farm Seasons Vol. 2 | ZIP có 13 thành phần mỗi mùa, native 16 px và bản 64 px. Mùa Đông có ao đóng băng. | LICENSE trong ZIP cho phép dự án cá nhân và thương mại, hạn chế phân phối lại file asset rời. Hình dạng bờ ao và footprint khác Cabacos. [Pixel Farm Seasons Vol. 2](https://reodesuxz.itch.io/free-pixel-farm-seasons-tileset-vol-2-16x16) |
| ZIP LPC Revised và năm PNG rời | Tất cả 2048 × 2048. TSX có ô 32 × 32. Bốn atlas địa hình cùng cấu trúc và một atlas công trình riêng. | Bản tổng hợp dùng OGA-BY và cần ghi công theo nguồn thành phần. Dùng làm mẫu cấu trúc. Phối trực tiếp 32 px với Cabacos 16 px sẽ đổi mật độ pixel. [LPC Revised và credits](https://opengameart.org/content/lpc-revised-fully-configured-4-seasons-tilesets-for-tiled-map-editor) |
| Farm & Ranch Life | Gốc 16 px, có đường viền bốn mùa, 10 loại cây ăn quả với giai đoạn nở hoa và mùa Đông, 9 sprite công trình tuyết. | LICENSE trong ZIP cho phép dùng/chỉnh trong sản phẩm, giữ gói gốc ngoài repo. Kiến trúc nông trại có thể dùng dữ liệu này ở các vùng sau khi khớp footprint. [Farm & Ranch Life](https://michelclauwaertgmailcom.itch.io/farm-ranch-life-free-16x16-top-down-pixel-art-asset-pack) |
| PyDew, Tuxemon | PyDew có hiệu ứng mưa và donor map; Tuxemon rừng dùng ô 16 px và nhiều atlas. | Tái sử dụng thông số PyDew đã có trong OLW. Tuxemon giữ danh mục license theo file và dùng cho lộ trình phủ mùa của rừng. [PyDew](https://github.com/artemn0va/pydew-valley) · [Tuxemon](https://github.com/Tuxemon/Tuxemon) |
| Sprout Lands, Sunnyside | Sprout có mặt cỏ, bờ nước, nhà và cây tông pastel; Sunnyside v2.1 có đồ trang trí, động vật, cây trồng. Cả hai hợp nền 16 px khi chọn frame đúng kích thước. | Sprout Basic miễn phí cho phi thương mại và yêu cầu ghi công theo trang tác giả. Sunnyside cho phép dùng trong trò chơi miễn phí và thương mại theo điều khoản tác giả. Giữ nguyên cách dùng sẵn có của OLW. [Sprout Lands](https://cupnooble.itch.io/sprout-lands-asset-pack) · [Sunnyside World](https://danieldiggle.itch.io/sunnyside) |

### Hạng mục tài nguyên còn thiếu

- Các bộ bờ sông và dốc tương ứng cho Làng, Rừng, Bãi biển và Vườn cần mapping theo từng donor. Nguồn tham khảo miễn phí cho bố cục hoặc phần bổ sung sau đối chiếu giấy phép. [LPC Revised](https://opengameart.org/content/lpc-revised-fully-configured-4-seasons-tilesets-for-tiled-map-editor) · [Pixel Farm Seasons Vol. 2](https://reodesuxz.itch.io/free-pixel-farm-seasons-tileset-vol-2-16x16)
- Tán màu Thu, cành trơ và mái tuyết khớp nhà riêng của các khu còn lại cần vẽ đúng kích thước và đường viền. [Puny Autumn CC0](https://opengameart.org/content/puny-autumn) · [Farm & Ranch Life miễn phí](https://michelclauwaertgmailcom.itch.io/farm-ranch-life-free-16x16-top-down-pixel-art-asset-pack)

## Kiểm thử tập trung

```powershell
npm run assets:environment -- --check
npx vitest run tests/unit/worldEnvironmentPresentation.test.ts
$env:PLAYWRIGHT_PORT = '4187'
npm run test:e2e -- tests/e2e/seasonal-environment.spec.ts
```

Khi thay art, chạy `npm run assets:environment` bằng Python có Pillow. Lệnh tái tạo atlas từ nguồn Cabacos đã có và trích một số mẫu thực vật từ Pixel Farm Seasons cùng Farm & Ranch Life trong thư viện OLW_assets. Các file sinh ra được lưu cùng mã nguồn để npm ci và Vite có thể chạy trực tiếp. Kiểm tra hình ảnh bằng playtest chủ dự án. Đo hiệu năng, âm thanh và Safari/PWA iPhone thật còn chờ kiểm tra trên thiết bị.

ENV.1a dùng một CanvasTexture nhân màu theo từng bản đồ và những nguồn sáng đặt tại đèn, mái hiên và cửa sổ. Màu vùng nước lấy từ lớp biển, ao và ô sông trong map. Các mức thời tiết DEV giữ nguyên khi đổi bản đồ. Lệnh chạy dùng save ENV riêng và đặt cờ kho vật lý INV.2 về 0 trong tiến trình Vite.

Playwright ENV.1a đạt 4/4 trên Chromium desktop và cấu hình giả lập iPhone 16 Pro Max. Bài kiểm thử đo pixel nước, ánh sáng, mùa và hiệu ứng thời tiết trực tiếp từ framebuffer. Chất lượng mỹ thuật và âm thanh trên thiết bị thật chờ chủ dự án nghiệm thu.

## ENV.1b — Ánh sáng

Ở 3692f56, menu Ánh sáng cập nhật đồng hồ và HUD nhưng bảng DEV vẽ theo trạng thái mock riêng. Bài kiểm tra cũ chỉ kéo thanh DEV. Bài kiểm tra tái hiện bằng nút Luôn ban đêm đo được độ sáng vùng giữa cảnh vẫn khoảng 170/255 trên bản cũ. Hai đường hiển thị hiện dùng cùng lightmap nhân màu theo tọa độ bản đồ. HUD và hạt thời tiết vẽ sau lightmap. Ở mỗi bản đồ, lightmap chỉ cập nhật kết cấu khi độ sáng thay đổi. Giờ, thời tiết và mùa giữ dữ liệu trình bày thích hợp với hợp đồng NET.2.

Atlas đèn `night-lights.png` lấy năm khung đèn đồng 9 × 14 từ karsiori, ba khung đuốc từ Reactorcore và tám khung đom đóm 16 × 16 từ SpritePilot. Cả ba nguồn dùng CC0. Mặt nạ cửa sổ dựng từ sprite nhà và quán Hollowmere hiện có. Lửa trại dùng chu kỳ lửa có sẵn của OLW. [karsiori](https://karsiori.itch.io/free-pixel-art-lantern-pack) · [Reactorcore](https://opengameart.org/content/lamps-lights-n-torches) · [SpritePilot](https://spritepilot.com/free-game-assets/weather)

```powershell
python scripts/generate-night-lighting-art.py --check
npm run test:e2e -- tests/e2e/environment-lighting.spec.ts tests/e2e/seasonal-environment.spec.ts
```
