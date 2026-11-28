# M0.2 — Điều khiển và ruộng cảm ứng

## Mở save QA

Save đã tạo trong worktree `.dev-lan-state-inv2-m02-qa-20261129.json`. Lệnh dưới tạo lượt chơi mới với dữ liệu giả lập, giảm thời gian chờ khi muốn thử lại các ô còn nguyên.

```powershell
Set-Location 'C:\Users\admin\Downloads\OLW-feat-mobile-touch-controls'
$qaName = '.dev-lan-state-inv2-m02-play-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff') + '.json'
$env:OLW_FARM_DEV_FAST_GROW = '0'
node scripts/seed-mobile-touch-qa.mjs $qaName
$env:OLW_DEV_LAN_STATE_FILE = Join-Path $PWD.Path $qaName
$env:OLW_DEV_LAN_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PHYSICAL_INVENTORY = '1'
$env:VITE_OLW_PRIVATE_ART = '1'
npm.cmd run host:couple -- --host 127.0.0.1 --port 4396 --strictPort
```

Mở [QA local](http://127.0.0.1:4396/?extended-world=1), chọn Nắng hoặc Mây rồi đi đến Đồng ruộng. Khi thử qua Wi-Fi nội bộ, dùng `--host 0.0.0.0` và mở `http://<IPv4-máy-Windows>:4396/?extended-world=1` trên điện thoại. Đây là phiên DEV cho QA.

Cả hai người có cuốc, bình tưới, hạt lúa mì và phân hữu cơ ở bốn ô nhanh đầu. Dãy phía nam của ruộng chính có:

| Ô (x, y) | Dùng để thử |
| --- | --- |
| (16–17, 19) | Đất trống để cuốc bằng chạm, giữ hoặc kéo |
| (18–19, 19) | Đất đã cuốc để bón phân và gieo |
| (20, 19) | Bắp cải chưa tưới |
| (21, 19) | Lúa mì đã chín để thu hoạch |
| (23, 19) | Đất trống để thử tự đi lại gần rồi cuốc |

- Chọn cần nổi và cần cố định. Di chuyển nhẹ, thử chéo, dùng ngón thứ hai trên ruộng, rồi mở menu hoặc xoay màn hình khi đang giữ.
- Trong **Tùy chỉnh điều khiển**, kéo và chỉnh kích thước/độ đậm. Lưu bố cục khác nhau cho hai hướng màn hình, mở lại trang, thử Hủy và Mặc định.
- Chạm đất ngoài tầm để đi lại gần. Dùng thao tác giữ/kéo trên các ô trong tầm và thử hủy khi ngón tay còn trên màn hình. Kiểm tra nút tương tác, thanh nhanh, ba lô và mời trao đổi.

Cần nổi dùng phép dịch tâm và giới hạn tọa độ từ [Phaser Toolkit `0291de2`](https://github.com/renatocassino/phaser-toolkit/blob/0291de27d1cde451432d1decc084efbe180919da/packages/phaser-virtual-joystick/src/joystick.ts), giữ input DOM và vector analog của OLW. [Giấy phép MIT](MOBILE_TOUCH_PHASER_TOOLKIT_LICENSE.txt). Bố cục và quyền sở hữu pointer tham khảo [OmniPad `c91b382`](https://github.com/omnipad-js/OmniPad/tree/c91b38286a1dc3c37dbd42dc519e119e40e10a49) (MIT). Bộ chỉnh dùng React và CSS của OLW, không cần gói Phaser bổ sung.
