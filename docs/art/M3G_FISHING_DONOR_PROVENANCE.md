# M3g-B — Nguồn gốc và giấy phép tài nguyên

## Nội dung tích hợp

| Nội dung | Nguồn đã kiểm | Tích hợp và quyền phân phối |
| --- | --- | --- |
| 11 icon, 44 khung bơi và 23 khung cảnh | CoastBeachFishing_v1.0.zip, CoastBeachFishing/06_Fish/Icons và Swim. Kiểm kích thước, alpha, hướng và liên kết giữa icon và dải bơi bằng ảnh thực tế. | Cắt vào m3g-fishing.png; chỉ phân phối cùng game. LICENSE.txt trong ZIP cho phép sử dụng thương mại/cá nhân và sửa đổi, ghi công tự nguyện, cấm phân phối file hoặc gói độc lập. [Trang nhà phát hành](https://michelclauwaertgmailcom.itch.io/coast-beach-fishing-16x16-pixel-art-asset-pack-free) |
| Splash cá nhảy | FarmRanchLife_v1.0.zip trong OLW_assets/items&farm, FarmRanchLife/10_Effects/fish_jump_32x16_4f.png. Đã trích và kiểm cả bốn khung. | Ghép thẳng vào atlas M3g. LICENSE.txt trong ZIP cho phép sửa đổi và game thương mại/cá nhân, không chia sẻ file/gói độc lập. [Trang nhà phát hành](https://michelclauwaertgmailcom.itch.io/farm-ranch-life-free-16x16-top-down-pixel-art-asset-pack) |
| Mặt nước, gợn, phao và bọt | ranch-fishing.png/json đang dùng ở M3e. Phao bobber_float, bobber_bite và fishing_spot_bubbles từ Farm & Ranch Life; panel_water từ Cabacos; water_ripple từ Tidefall Phaser. | Dùng lại atlas đã có qua ranchActionAtlas.ts. Điều khoản và credit giữ cùng atlas và từng donor. [Credits](../../public/assets/farming/CREDITS.md) |
| Ngoại hình và môi trường | Cozy Human: private-unified/avatars.png và trình ghép worldAvatarCanvas.ts. Lau sậy và hoa súng: unified/world-props.png. | Dùng lại renderer và quyền phân phối hiện có của OLW. Build công khai dùng ngoại hình dự phòng hợp lệ do hệ thống avatar hiện tại cung cấp. Các file nguồn mua hoặc riêng tư nằm ngoài Git. |
| UI và âm thanh | FishingModalFrame và panel_wood của UI hiện hành; gameAudioManager.ts với bộ clip sẵn có. | Dùng lại từ OLW. Không thêm file âm thanh hoặc bộ UI bên thứ ba. |

Nguồn Coast có bộ Hero Creator dưới 09_Pack11_Fishing_Layers, gồm Rod/rod_bamboo_adult.png và Example_Heroes/hero_fisher_fishing.png (128×768). Farm & Ranch Life cũng có dải cast/reel/catch vẽ sẵn. Hình thể và điểm tay của hai gói khác Cozy Human, vì vậy thiết kế tách tay và cần OLW tham khảo pose donor. Gói Coast do tác giả công bố có dùng hỗ trợ AI trong khâu tạo sprite.

## Kiểm kê local và các gói art đã xem

Đạo cụ Coast được trích từ 02_Water_Shore_Animated/Sea_Rocks, 03_Docks_Harbour/Pier và Props, 10_Beach_Life_Props/Driftwood, 11_Underwater/Coral, Kelp_Plants và Light_Bubbles. Manifest ghi từng tên tệp và ô, gồm dải bốn khung cho rong, cỏ nước, tia và bọt. Dải nguồn cùng atlas với cá.

Đã rà OLW_assets, fishing_asset, demo_e, items&farm, public/assets/private-unified, atlas và script hiện hành. Thư mục asset-candidates không hiện diện tại root worktree. Trong fishing_asset, đã mở các sprite 16px trong Sunnyside v2.1, gồm UI/rod alt.png (16×14), icon cá 11×11 và tư liệu Aseprite đi kèm. Dáng nhân vật không thay được từng lớp Cozy Human và chọn atlas Coast vì có đúng các loài. fishing_free.zip có global.png 64×64 nhưng điều khoản bản local giới hạn phi thương mại và cấm phân phối lại. Sprout Sorry Early Access có Ocean Pack/fishing animation side/back/front.png (1536×288) và strip cá 240×16; nhân vật được ghép sẵn và không xác nhận được quyền tích hợp bản Early Access.

| Nguồn tra cứu theo danh sách | Kết quả tuyển chọn |
| --- | --- |
| [Shubibubi Cozy People](https://shubibubi.itch.io/cozy-people), [Cozy Fishing](https://shubibubi.itch.io/cozy-fishing) | Không tìm thấy bản pack trong thư viện gửi kèm. Nếu có bản được cấp phép, ưu tiên so mẫu tay cầm và khuỷu với Cozy Human. |
| [Sunnyside](https://danieldiggle.itch.io/sunnyside), [Playswap](https://playswap.itch.io/cozy-fishing-kit), [Riclmbr](https://riclmbr.itch.io/pixel-cozy-fishing-467-pixel-art-fishing-assets-fish-gear-tiles-ui) | Sunnyside đã kiểm gói local. Playswap và Riclmbr không có bản gốc local đã xác thực. Lợi ích tiềm năng là grip, plug-in công cụ và đồ họa cảnh bờ. |
| [OnePixelMore](https://onepixelmore.itch.io/fishing), [Fishing Cove Crew](https://animalsanmore.itch.io/fishing-cove-crew), [Gridwright](https://gridwright.dev/packs/pixel-art-fish-fishing-sprites-16x16-32x32-rods-ui/) | Nguồn công khai để đối chiếu. Sprite runtime đã đủ theo catalog Coast nên không nhập thêm nội dung, không suy ra quyền từ ảnh xem trước. |
| [Coast, Beach & Fishing](https://michelclauwaertgmailcom.itch.io/coast-beach-fishing-16x16-pixel-art-asset-pack-free), [Free Fishing Pixel Art Pack](https://free-game-assets.itch.io/free-fishing-pixel-art-pack), [Pixel Farming FX](https://yuzukikaku.itch.io/pixel-farming-fx-vol1), [Cozy Lands](https://amo-qaq.itch.io/cozy-lands-tileset) | Tải ZIP Coast bằng tùy chọn tải miễn phí của nhà phát hành. Chọn atlas cá Coast và splash Farm & Ranch Life đã có giấy phép kiểm chứng. |
| [Farmer left/right](https://cecixp.itch.io/2d-farmer-sprites-leftright-18x18), [LPC Hand Tools](https://opengameart.org/content/lpc-hand-tools), [Fishing Game Free Sample](https://leckie1989.itch.io/kit-fishing-game-free-sample), [Cozy Catch](https://gushlabs.itch.io/cozy-catch), [Sinigang Fishing](https://sinigangs.itch.io/pixel-fishing-assets) | Đối chiếu pose, công cụ và hiệu ứng theo trang upstream. Chưa có bộ khung đã kiểm quyền và vừa tỉ lệ Cozy Human để ghép. Không nhập. |

## Code và kỹ thuật

| Donor và phiên bản | Phần đã xem | Phân loại và quyền |
| --- | --- | --- |
| [fish-gen](https://github.com/JacobKulberg/fish-gen/tree/0faa79003ca50a7d422b618cb59179d9834094f1) | fishgen/cli.py, kinds.py, animation.py, export.py và raster.py; tạo fish preset và xuất khung. | MIT code. Ứng viên offline nếu cần hình cá sen riêng. Khung Coast đã phủ toàn bộ loài, không dùng generator hoặc output của nó. |
| [Cozy Pixel Godot Demos](https://github.com/aquumgifts/cozy-pixel-godot-demos/tree/de3aed76c936da9d89930382e78d377b19aef9a1) | demos/fishing.gd. | MIT code. Tham chiếu trạng thái, không nhập Godot hoặc art. |
| [Fishing Frenzy](https://github.com/kofkdk/fishing-frenzy/tree/f3939a3f9855104abd55fdf9f465acd52da65c79) | src/assets/sprites, nguồn sprite sandbox Phase A. | Không tìm thấy giấy phép code/art upstream đủ rõ. Atlas M3g-B dùng asset Coast có giấy phép. |
| [Gone Fishing](https://github.com/SkyWalker541/Gone-Fishing/tree/6249be9a878aa7801849002f8ac95c256ff91b53), [Hooked](https://github.com/cnrasili/Hooked/tree/58c5e08b10e33b79da2d2c8dba62deeda567e1b4) | Logic đồng bộ trạng thái hình ảnh từ cây mã nguồn. | Chỉ tham chiếu. Không chuyển code hoặc art. |
| [PixelAngler](https://github.com/Absolute536/PixelAngler/tree/1a26ba3d317823d6b8439e962ceb230495819aea) | scripts/game_mechanism/FishingLine.cs; README nguồn âm thanh. | Không nhập code C# hoặc art. Hai clip reel và dây được đối chiếu theo từng giấy phép Freesound. SFX có sẵn trong OLW được chọn. [Reel](https://freesound.org/people/we_are_borg/sounds/716634/) · [Dây](https://freesound.org/people/SteveMeli/sounds/547862/) · [Kenney](https://kenney.nl/assets/interface-sounds) |
| [Unity3D Fishing Rod Motion](https://github.com/Kevin-Kwan/Unity3D-FishingRodMotion/tree/1bb595e544e84772923aaf4c5ec810b506f8b2d4) | Assets/Scripts/SpringAttempt.cs và VerletLine.cs. | MIT code. Dùng tham khảo đường cong và điểm đầu/cuối. OLW lấy lực căng có sẵn và vẽ một đường Bézier. |
| [Universal LPC](https://github.com/sanderfrenken/Universal-LPC-Spritesheet-Character-Generator/tree/675e21e04aaff8486a3a24e09573b3d5af9d28b9) | Dữ liệu layer và thứ tự ghép. | GPLv3 code; art có giấy phép/ghi công theo từng lớp. Dùng làm tham chiếu chọn điểm ghép, không nhập. |
| [Fishing System](https://github.com/urcades/fishing-system/tree/354b7047a3afea25b7d2b097d69af204248f6087), [Fishing Examples](https://github.com/urcades/fishing-examples/tree/45164db5db7c5f689dc3c50bae54354cb00d5944), [Chill Fishing](https://github.com/cristianjeffries/chill-fishing/tree/2c35441c0d1fb51242c0cc5718c7f1970151425c) | src/dynamics.ts (moveAxis); phép so sánh Rust/WASM; game.js (createChillReelReady, lực/ma sát). | Giữ phần diễn giải/chuyển MIT đã có ở Phase A và notice kèm thư mục vendor. Phase B không thêm logic vật lý hoặc chuyển tài nguyên. [Biên bản Phase A](../handovers/M3G_FISHING_PHASE_A.md) |

## Dựng lại atlas

Chạy từ repo với Pillow trong môi trường tác giả, truyền thư mục OLW_assets/items&farm và đường dẫn bản ZIP miễn phí đã tải hợp lệ.

    python scripts/pack-farming-atlases.py --m3g-fishing-only --source-dir "C:/Users/admin/Downloads/OLW_assets/items&farm" --coast-archive "<đường dẫn CoastBeachFishing_v1.0.zip>"

Đầu ra là atlas PNG và JSON đã ghép cho OLW. Thư viện phát hành không chứa ZIP, file gốc hoặc dependency sinh sprite.
