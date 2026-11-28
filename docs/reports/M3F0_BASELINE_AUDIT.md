# M3f.0 — Baseline audit

## Baseline và phạm vi

Ngày 29/11/2026; `main=origin/main=2a2419c49cee4cfd481958e4a9d48c0f12107825` lúc fetch, working tree sạch; `npm run assets:private:verify` pass. Worktree `feat/m3f-foundation` tạo bằng `npm run worktree:new`. M3d/M3e và INV2 đã được tích hợp lịch sử vào baseline; `docs/MASTER_ROADMAP.md` và `NEXT_MISSIONS.md` còn một số trạng thái RC3 cũ, ưu tiên commit và owner acceptance, không tự sửa roadmap. M3g `167a732` có uncommitted work, không chỉnh. R1.2 `756b0c7` ở nhánh research, chưa có toàn bộ trong main.

## Tăng trưởng: đã tái hiện

`buildFarmSnapshot` → `projectFarmPlots` (`src/shared/farming/serverApply.ts:52`, `farmGrowthClock.ts:36`) → `computeEffectiveCropCycle` (`deepCropSimulation.ts:313`). Hàm chọn weather/season, sprinkler và phân tại `nowMs` rồi `projectFarmPlots` chia toàn bộ `nowMs - plantedAtMs` cho duration hiện tại. `farmWorldClockBridge.ts` cung cấp presentation/recommendation theo lịch, không tích lũy tiến độ. Fixed-world test:

- Carrot trồng tại 24,250,909 ms; ngay trước mốc 25,200,000 ms, ready=true/progress=1000/ETA=25,069,091; tại mốc ready=false/progress=878/ETA=25,330,909. Mùa khác làm chậm là chủ ý; **cây đã chín lại chưa chín** là hành vi xác nhận, cần owner quyết định sửa.
- Ranh giới thời tiết tại 2,700,000 ms: progress 1000→800, duration 540,000→900,000. Tháo sprinkler cùng timestamp cũng giảm progress. Tưới/phân muộn tính lại toàn chu kỳ; test xác nhận cách tính, chưa kết luận ý đồ từng bonus.
- `crops.ts:getCropDefinition` ưu tiên legacy; tomato legacy không regrow dù `deepCropSimulation.ts:191` định nghĩa 3 lượt regrow. Test trồng/thu domain trả ô trống; đây là mâu thuẫn dữ liệu/UX cần owner xác minh đường chơi. Blueberry (deep registry) regrow test pass. Không thay production.
- Test clock lùi clamp về 0, timeScale, 365 ngày offline cây còn và ready tại thời điểm đọc. Chưa chứng minh tích phân điều kiện lịch sử hoặc đồng bộ clock server.

## Authority / inventory — audit tĩnh và test hiện có

Dev LAN `devLanFarmRoute.ts` dùng optional idempotency key, farmVersion, broadcast; `devLanDeepFarmHandlers.ts` xử lý deep state. Test hiện có bao gồm hai người lần lượt chăm, stale version, retry deep, offline/reconnect mô phỏng. `rc31InventoryCoop.test.ts` kiểm tra full recipient, swap, capacity của nhiều route bằng harness; không đồng nghĩa đã test cạnh tranh harvest thật qua mạng hoặc crash rollback bền vững cho mọi action. E2E `farming-co-op.spec.ts` dùng hai client Dev LAN; chưa đo thời gian đồng bộ hoặc xung đột thu hoạch đồng thời.

Supabase `20261127000400_inventory_workshop_receipts.sql:58–220` dùng khóa world `FOR UPDATE`, farmVersion optional, receipt optional và cập nhật inventory trong transaction SQL. Cùng key gặp receipt trả response đã lưu (`104–110`); tại đoạn này không kiểm actor/request hash trước return dù có tính `v_req` — **rủi ro replay khác payload theo static inspection**, chưa chạy SQL để kết luận exploit/parity. Harvest `188–199` dựng ô empty sau thu, trong khi Dev LAN gọi `harvest` có regrow; divergence mã tĩnh, chưa kiểm runtime Cloud. Deep action có lock và receipt tại 227–283; hoa/cây/xưởng có nhánh riêng. Chưa chứng minh rollback/capacity, concurrent, restart và reconnect trong Cloud.

INV2 `src/shared/inventory/physicalInventory.ts:12–22,168–180` lưu metadata JSON, instanceId/durability và ngăn stack cá thể; Dev LAN `devLanPhysicalInventoryRoute.ts:175–183,227–240,312–315` lưu `v015.physicalInventory` và xử lý rollback tại route. `devLanBackend.ts` cung cấp `inventory.physical`; `supabaseBackend.ts` chưa thấy adapter physical tương ứng. Không chứng minh gene/lineage qua crop→inventory→plant/gift hay Cloud; không tạo inventory song song.

## Benchmark (thông tin, không phải ngưỡng ship)

Windows x64, Node v24.18.0, Intel i9-13900HX, 32 luồng; `tests/unit/m3fFoundationAudit.test.ts`, 10 warmup + 100 vòng, 184 plot, 23 sprinkler iridium trên ô tilled và 161 crop giả lập; synthetic fixture chưa chứng minh vị trí hợp lệ trên map thật. Một lần đo: projection 2.893 ms, snapshot 2.564 ms, quét coverage toàn grid 1.392 ms, mutation `till` thành công trên farm rỗng 0.0047 ms; farm JSON 22,792 bytes, snapshot JSON 69,592 bytes. Thời gian trung bình cục bộ có thể dao động và không phải percentile hay đo network; snapshot không phải toàn bộ world save. Chưa đo hai-client sync latency, mutation harvest/capacity, thiết bị di động, CPU thấp hay đồng thời thực. Quét bậc hai hiện hữu nhưng chưa đủ chứng cứ chậm người dùng để tối ưu.

## Kết quả kiểm tra

- Focused: 7 file, 46 test pass; file M3f riêng 10 pass, bao gồm benchmark (characterization hiện trạng).
- `npm run lint` pass 0 lỗi, 3 warning baseline React refresh; `npm run typecheck` và `npm run build` pass sau sửa kiểu test. Playwright desktop: `farming-co-op` 1 pass; `rc31-coop` 3 skip; không đo latency.
- `npm run test` chạy cùng build/typecheck: 212 file pass, 4 file fail; 1,002 test pass, 4 fail. Hai suite donor Canvas jsdom fail như giới hạn repo. `initFeatureWorktree` 2 timeout và `swPrecache` 2 fail khi build chưa xong; rerun hai file sau build: 4 test pass. Không tuyên bố full suite pass.
- Rerun `npm run test` sau build: 213 file pass, 3 fail (hai suite Canvas jsdom và một test initFeatureWorktree timeout 5 giây); 1,005 test pass, 1 fail. File initFeatureWorktree đã pass khi chạy riêng cùng swPrecache, không coi full suite là pass.
- Chưa chạy full E2E, SQL local/Cloud, kiểm tra iPhone/Android vật lý hoặc Cloudflare tunnel. Chưa có test race harvest đồng thời thật, rollback lỗi lưu, retry payload khác trên SQL và phép đo 2-client sync. NO-GO M3f.1 production cho tới khi gate trong handover được đáp ứng.
