# Phase 2 · Bộ từ

## Thay đổi

| Tệp | Thay đổi |
| --- | --- |
| `dist/vocabulary-cache.js`, `dist/online-session.js` | IndexedDB lưu cache theo tài khoản và phiên bản schema. Cache cũ được dọn sau khi ghi thành công. localStorage giữ hàng đợi và cài đặt nhỏ. |
| `dist/vocabulary-library.js`, `dist/vocabulary-library-ui.js`, `dist/vocabulary-library.css` | Quản lý bộ, thẻ nhiều bộ, đếm theo level, tìm từ hoặc nghĩa không dấu, lọc và phân trang 50 thẻ. Thêm form chọn bộ và xem trước câu hỏi giới từ. |
| `dist/vocabulary-sync.js`, `dist/app.js`, `dist/online.js` | Nối thư viện với hàng đợi theo tài khoản và phiên bản dòng. Tài khoản ở kho JSON tiếp tục mở sổ tay cũ. |
| `dist/vocabulary-io.js`, `dist/vocabulary-bulk-ui.js`, `docs/vocabulary-import.md` | Xem trước CSV, văn bản và JSON. Nhập theo lô, bổ sung liên kết cho thẻ trùng, rải ngày ôn, tiếp tục lô sau khi đóng tab. Xuất JSON kèm lịch tùy chọn hoặc CSV đã xử lý ô có thể thành công thức. |
| `dist/data/builtin/vocabulary.json` | Thư viện mới đọc 26 thẻ mẫu thuộc 6 chủ đề. |
| `supabase/20261204_vocabulary_library.sql` | Migration riêng cho phiên bản dòng bộ từ, ràng buộc tên, chỉ mục, thao tác nhiều thẻ và truy vấn thư viện. Tìm kiếm dùng GIN trên mảng trigram đã chuẩn hóa Unicode, với PostgreSQL có sẵn. |

## Cách ly tài khoản và kiểm tra có chủ đích

- Ca nhập dữ liệu khách dùng `guest_import`. Ca cách ly giữ riêng `requests_replayed_by_b` và kết quả thực tế của A. Lượt cũ gán lại biến được dùng cho B nên B nhận yêu cầu nhập hợp lệ cho chính tài khoản đó.
- **(a)** B gửi lại nguyên yêu cầu và UUID A từng dùng. Các kết quả là `conflict`, khác biên nhận của A và trùng hình dạng với kết quả khi nhắm vào ID chưa tồn tại. Test thử thêm thao tác sửa và xóa bằng phiên bản hiện tại. Snapshot đầy đủ cùng số thẻ và số bộ của A khớp trước và sau.
- **(b)** Role `authenticated` của B thấy 0 dòng của A ở các bảng thẻ, bộ, liên kết và lịch. Các bảng nội bộ giới hạn quyền đọc. RPC thẻ, trang, tổng quan, kiểm tra trùng và sao lưu chỉ trả dữ liệu thuộc phiên đăng nhập.
- **(c)** A phát lại cùng yêu cầu và nhận đúng biên nhận lần đầu. Snapshot của A và số bản ghi của thẻ vẫn khớp.
- **(d)** A và B dùng cùng UUID cho hai thẻ riêng. Hai lượt phát lại nhận đúng biên nhận của từng tài khoản. Kiểm tra ở cấp cơ sở dữ liệu xác nhận có hai biên nhận và khóa chính `(user_id, operation_id)`.
- Lượt kiểm tra có chủ đích nới điều kiện đọc của `dicta_cards` trong giao dịch của container PostgreSQL 18.6 riêng. `psql` trả mã 3 và báo đúng assert `Isolation (b): B saw A cards via direct RLS read`. Container dùng một lần đã bị hủy. SHA-256 của file test trong worktree khớp trước và sau. Lượt SQL đầy đủ sau đó chạy thành công trên container mới với chính sách gốc.

## Cache và thao tác hàng loạt

- IndexedDB tách bản lưu theo chủ tài khoản và chế độ dữ liệu. Chỉ tải trang được yêu cầu từ máy chủ. Khi IndexedDB bị chặn hoặc đầy, ứng dụng báo tình trạng cache và tiếp tục đọc máy chủ. Khi mất mạng, kết quả chỉ bao gồm các trang đã lưu và thao tác còn chờ. Khi máy chủ xác nhận thao tác, cache loại bỏ các bản ghi hoặc liên kết đã cũ để tránh hiện lại thẻ vừa xóa.
- Lô nhập tối đa 200 thao tác, kèm ngưỡng byte. Mỗi thẻ có UUID thao tác ổn định qua lần mở lại. RPC khóa thao tác theo tài khoản và lưu kết quả theo khóa `(user_id, operation_id)`. Gửi lại cùng yêu cầu trả kết quả đã ghi. Tên chuẩn hóa và danh tính thẻ giúp cùng một bộ nhập lại chỉ bổ sung liên kết cho thẻ trùng. Thẻ trùng giữ lịch ôn tại tài khoản đích.
- IndexedDB lưu kế hoạch và mốc lô đã xác nhận. Mốc chỉ tiến khi toàn bộ lô có kết quả từ máy chủ. Giao dịch kiểm tra ID lô và mốc hiện tại trước khi cập nhật hoặc xóa, vì vậy hai tab không thể ghi đè tiến độ của nhau.

## Kết quả và hiệu năng

- Node **85/85**, kiểm tra cú pháp JavaScript và `git diff --check` đều qua. Toàn bộ SQL qua trên PostgreSQL 18.6. Wrangler 4.171.0 dry-run thành công, đọc 56 tệp tĩnh và đã dọn thư mục tạm.
- Benchmark chạy trên 20.000 thẻ giả lập và 11 bộ trong Docker cục bộ. Số đo là thời gian phía PostgreSQL.

| Thao tác | Thời gian |
| --- | ---: |
| Tổng hợp số thẻ, đến hạn và level theo bộ | 30,600 ms |
| Trang đầu 50 thẻ trong bộ có 2.000 thẻ | 62,642 ms |
| Tìm không dấu và trả 11 kết quả | 20,620 ms |
| Nhập 5.000 thẻ bằng 25 lô | 2,021 giây |
| Dựng 7.820 ID đến hạn | 7,282 ms |

## Kiểm tra staging

1. Dùng staging theo [runbook rollout](VOCAB-ROLLOUT.md). Chạy migration Phase 2 sau các file Phase 1. Kiểm tra tài khoản kho cũ và tài khoản đã chuyển kho đều tải được luyện nghe và lưu tiến độ.
2. Tạo hai bộ rồi thêm một thẻ vào cả hai. Thử chuyển, gỡ, xóa bộ cuối, đưa về **Chưa phân loại**, hoàn tác trong tám giây. Kiểm tra tìm kiếm không dấu, bộ lọc và form giới từ trên bàn phím và điện thoại.
3. Nhập [CSV mẫu](docs/vocabulary-import-example.csv) hoặc [JSON mẫu](docs/vocabulary-import-example.json). Tắt mạng hoặc đóng tab giữa hai lô, mở lại và tiếp tục. Lặp lại với hai tab và hai tài khoản thử. Xuất JSON kèm lịch rồi nhập lại trên một tài khoản thử khác.
4. Đối chiếu quyền qua PostgREST và độ trễ đầu cuối trên staging. Chỉ số hiện tại ghi ở tầng SQL. Phiên ôn cũ lấy dữ liệu qua bản sao xuất, phần này thuộc Phase 3.

## Diff bài test cách ly


Diff từ bản test tại điểm dừng trước đó.

```diff
--- a/tests/sql/vocabulary-library.sql
+++ b/tests/sql/vocabulary-library.sql
@@ -22,1 +22,2 @@
-  replay jsonb;
+  duplicate_import jsonb;
+  deck_removal jsonb;
@@ -25,0 +27,1 @@
+  guest_import jsonb;
@@ -72,1 +74,1 @@
-  replay := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','unused-id','deckIds',jsonb_build_array(a),
+  duplicate_import := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','unused-id','deckIds',jsonb_build_array(a),
@@ -77,1 +79,1 @@
-  result := public.dicta_vocab_library_apply(jsonb_build_array(replay,replay,imported));
+  result := public.dicta_vocab_library_apply(jsonb_build_array(duplicate_import,duplicate_import,imported));
@@ -104,2 +106,2 @@
-  replay := jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',a,'version',1);
-  result := public.dicta_vocab_library_apply(jsonb_build_array(replay,replay));
+  deck_removal := jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',a,'version',1);
+  result := public.dicta_vocab_library_apply(jsonb_build_array(deck_removal,deck_removal));
@@ -113,1 +115,1 @@
-    jsonb_build_object('id',gen_random_uuid(),'kind','deck-restore','deckId',a,'version',2,'dependsOn',replay->>'id'),
+    jsonb_build_object('id',gen_random_uuid(),'kind','deck-restore','deckId',a,'version',2,'dependsOn',deck_removal->>'id'),
@@ -139,1 +141,1 @@
-  replay := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','guest-topic','preserveSchedule',true,
+  guest_import := jsonb_build_object('id',gen_random_uuid(),'kind','import','cardId','guest-topic','preserveSchedule',true,
@@ -141,1 +143,1 @@
-  result := public.dicta_vocab_library_apply(jsonb_build_array(replay));
+  result := public.dicta_vocab_library_apply(jsonb_build_array(guest_import));
@@ -153,2 +155,2 @@
-  replay := jsonb_set(replay,'{id}',to_jsonb(gen_random_uuid()));
-  result := public.dicta_vocab_library_apply(jsonb_build_array(replay,replay));
+  guest_import := jsonb_set(guest_import,'{id}',to_jsonb(gen_random_uuid()));
+  result := public.dicta_vocab_library_apply(jsonb_build_array(guest_import,guest_import));
@@ -162,9 +163,0 @@
-  perform set_config('request.jwt.claim.sub','11150000-0000-4000-8000-000000000002',true);
-  result := public.dicta_vocab_library_apply(jsonb_build_array(create_old,replay));
-  if result->0->>'status' is distinct from 'conflict' or result->1->>'status' is distinct from 'conflict'
-    or public.dicta_vocab_library_card('a-old') is not null
-    or public.dicta_vocab_library_context()->>'cardCount' is distinct from '0'
-    or public.dicta_vocab_library_page()->>'total' is distinct from '0'
-    or public.dicta_vocab_library_duplicates('[{"word":"Apply","note":"Ứng tuyển"}]') is distinct from '[{"duplicateId":null,"similarId":null}]'::jsonb
-    then raise exception 'Library leaked another account’s cards or deck IDs: %', result; end if;
-
@@ -178,0 +172,158 @@
+do $$
+declare
+  owner_a constant uuid := '11150000-0000-4000-8000-000000000001';
+  owner_b constant uuid := '11150000-0000-4000-8000-000000000002';
+  deck_a constant uuid := '11151000-0000-4000-8000-000000000001';
+  missing_deck constant uuid := '11151000-0000-4000-8000-000000000099';
+  shared_id constant uuid := '11153000-0000-4000-8000-000000000001';
+  owner_create jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','create','cardId','isolation-a',
+    'deckIds',jsonb_build_array(deck_a),'value','{"word":"receipt isolation","note":"tài khoản A"}'::jsonb);
+  owner_edit jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','content','cardId','isolation-a',
+    'version',1,'value','{"word":"receipt isolation","note":"chỉ A được sửa"}'::jsonb);
+  owner_delete jsonb := jsonb_build_object('id',gen_random_uuid(),'kind','delete','cardId','isolation-a','version',2);
+  owner_requests jsonb := jsonb_build_array(owner_create,owner_edit,owner_delete);
+  requests_replayed_by_b jsonb := owner_requests;
+  missing_target_requests jsonb := jsonb_build_array(
+    owner_create || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent','deckIds',jsonb_build_array(missing_deck)),
+    owner_edit || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent'),
+    owner_delete || jsonb_build_object('id',gen_random_uuid(),'cardId','nonexistent'));
+  shared_request_a jsonb := jsonb_build_object('id',shared_id,'kind','create','cardId','shared-a',
+    'value','{"word":"first owner","note":"A"}'::jsonb);
+  shared_request_b jsonb := jsonb_build_object('id',shared_id,'kind','create','cardId','shared-b',
+    'value','{"word":"second owner","note":"B"}'::jsonb);
+  owner_receipts jsonb;
+  replay_receipts jsonb;
+  missing_receipts jsonb;
+  current_version_receipts jsonb;
+  before_a jsonb;
+  after_a jsonb;
+  before_cards bigint;
+  before_decks bigint;
+  deck_version integer;
+  context_b jsonb;
+  export_b jsonb;
+  shared_receipt_a jsonb;
+  shared_receipt_b jsonb;
+begin
+  perform set_config('request.jwt.claim.sub',owner_a::text,true);
+  owner_receipts := public.dicta_vocab_library_apply(owner_requests);
+  if jsonb_array_length(owner_receipts) is distinct from 3
+    or exists(select from jsonb_array_elements(owner_receipts) r where r->>'status' is distinct from 'saved') then
+    raise exception 'Isolation fixture: A could not create, edit and delete its own card: %', owner_receipts;
+  end if;
+  -- Restore the card so the cross-owner read and write cases exercise a live row.
+  if public.dicta_vocab_library_apply(jsonb_build_array(jsonb_build_object(
+    'id',gen_random_uuid(),'kind','restore','cardId','isolation-a','version',3)))->0->>'status' is distinct from 'saved' then
+    raise exception 'Isolation fixture: A could not restore its own card';
+  end if;
+  before_a := public.dicta_vocab_export() - 'exportedAt';
+  select count(*) into before_cards from public.dicta_cards where user_id=owner_a;
+  select count(*) into before_decks from public.dicta_decks where user_id=owner_a;
+  select version into strict deck_version from public.dicta_decks where user_id=owner_a and id=deck_a;
+
+  -- (c) A replays the original requests after restoring the card.
+  if public.dicta_vocab_library_apply(owner_requests) is distinct from owner_receipts then
+    raise exception 'Isolation (c): A did not receive its original receipts on replay';
+  end if;
+  if (select count(*) from public.dicta_cards where user_id=owner_a and id='isolation-a') is distinct from 1::bigint
+    or (public.dicta_vocab_export() - 'exportedAt') is distinct from before_a then
+    raise exception 'Isolation (c): A replay duplicated or changed a card or its membership';
+  end if;
+
+  perform set_config('request.jwt.claim.sub',owner_b::text,true);
+  -- (b) Direct table reads run with the same role and account claim as the Data API.
+  if (select count(*) from public.dicta_cards where user_id=owner_a) <> 0 then
+    raise exception 'Isolation (b): B saw A cards via direct RLS read';
+  end if;
+  if (select count(*) from public.dicta_decks where user_id=owner_a) <> 0
+    or (select count(*) from public.dicta_deck_cards where user_id=owner_a) <> 0
+    or (select count(*) from public.dicta_card_schedule where user_id=owner_a) <> 0 then
+    raise exception 'Isolation (b): B saw A decks, memberships or schedules via direct RLS reads';
+  end if;
+  if has_table_privilege('authenticated','public.dicta_vocab_receipts','select')
+    or has_table_privilege('authenticated','public.dicta_vocab_migrations','select')
+    or has_table_privilege('authenticated','public.dicta_vocab_removed_memberships','select') then
+    raise exception 'Isolation (b): authenticated users have direct read access to internal tables';
+  end if;
+  context_b := public.dicta_vocab_library_context();
+  export_b := public.dicta_vocab_export();
+  if public.dicta_vocab_library_card('isolation-a') is not null
+    or public.dicta_vocab_library_page(p_deck=>deck_a)->'cards' is distinct from '[]'::jsonb
+    or public.dicta_vocab_library_page()->>'total' is distinct from '0'
+    or context_b->>'cardCount' is distinct from '0'
+    or exists(select from jsonb_array_elements(context_b->'decks') d where d->>'id'=deck_a::text)
+    or public.dicta_vocab_library_duplicates('[{"word":"receipt isolation","note":"chỉ A được sửa"}]')
+      is distinct from '[{"duplicateId":null,"similarId":null}]'::jsonb
+    or export_b->>'accountId' is distinct from owner_b::text
+    or export_b->'cards' is distinct from '[]'::jsonb
+    or export_b->'memberships' is distinct from '[]'::jsonb
+    or export_b->'schedules' is distinct from '[]'::jsonb then
+    raise exception 'Isolation (b): a read RPC exposed another account’s vocabulary';
+  end if;
+
+  -- (a) Reusing A's exact payload and IDs returns no A receipt or existence signal.
+  replay_receipts := public.dicta_vocab_library_apply(requests_replayed_by_b);
+  missing_receipts := public.dicta_vocab_library_apply(missing_target_requests);
+  if jsonb_array_length(replay_receipts) is distinct from 3
+    or jsonb_array_length(missing_receipts) is distinct from 3
+    or exists(select from jsonb_array_elements(replay_receipts) r where r->>'status' is distinct from 'conflict')
+    or exists(select from jsonb_array_elements(replay_receipts) with ordinality r(receipt, n)
+      where r.receipt is not distinct from (owner_receipts->(r.n::integer-1))
+        or (r.receipt-'id') is distinct from ((missing_receipts->(r.n::integer-1))-'id')) then
+    raise exception 'Isolation (a): B replay returned A receipts or distinguished an existing target: %', replay_receipts;
+  end if;
+  -- Send a current version too, so a missing owner filter cannot be hidden by stale versions.
+  current_version_receipts := public.dicta_vocab_library_apply(jsonb_build_array(
+    owner_edit || jsonb_build_object('id',gen_random_uuid(),'version',4),
+    owner_delete || jsonb_build_object('id',gen_random_uuid(),'version',4),
+    jsonb_build_object('id',gen_random_uuid(),'kind','deck-edit','deckId',deck_a,'version',deck_version,
+      'value','{"name":"cross-account edit"}'::jsonb),
+    jsonb_build_object('id',gen_random_uuid(),'kind','deck-delete','deckId',deck_a,'version',deck_version)
+  ));
+  if jsonb_array_length(current_version_receipts) is distinct from 4
+    or exists(select from jsonb_array_elements(current_version_receipts) r where r->>'status' is distinct from 'conflict') then
+    raise exception 'Isolation (a): B could modify an A card or deck with the current version: %', current_version_receipts;
+  end if;
+  perform set_config('request.jwt.claim.sub',owner_a::text,true);
+  after_a := public.dicta_vocab_export() - 'exportedAt';
+  if (select count(*) from public.dicta_cards where user_id=owner_a) is distinct from before_cards
+    or (select count(*) from public.dicta_decks where user_id=owner_a) is distinct from before_decks then
+    raise exception 'Isolation (a): A card or deck counts changed after B replay';
+  end if;
+  if after_a is distinct from before_a then
+    raise exception 'Isolation (a): B modified or deleted A data';
+  end if;
+
+  -- (d) The same operation UUID can have a distinct, durable receipt per owner.
+  shared_receipt_a := public.dicta_vocab_library_apply(jsonb_build_array(shared_request_a));
+  perform set_config('request.jwt.claim.sub',owner_b::text,true);
+  shared_receipt_b := public.dicta_vocab_library_apply(jsonb_build_array(shared_request_b));
+  if shared_receipt_a->0->>'status' is distinct from 'saved' or shared_receipt_a->0->>'cardId' is distinct from 'shared-a'
+    or shared_receipt_b->0->>'status' is distinct from 'saved' or shared_receipt_b->0->>'cardId' is distinct from 'shared-b'
+    or public.dicta_vocab_library_apply(jsonb_build_array(shared_request_b)) is distinct from shared_receipt_b
+    or public.dicta_vocab_library_card('shared-a') is not null
+    or (select count(*) from public.dicta_cards where user_id=owner_b and id='shared-b') is distinct from 1::bigint then
+    raise exception 'Isolation (d): the shared UUID collided or B received A’s result';
+  end if;
+  perform set_config('request.jwt.claim.sub',owner_a::text,true);
+  if public.dicta_vocab_library_apply(jsonb_build_array(shared_request_a)) is distinct from shared_receipt_a
+    or public.dicta_vocab_library_card('shared-b') is not null
+    or (select count(*) from public.dicta_cards where user_id=owner_a and id='shared-a') is distinct from 1::bigint then
+    raise exception 'Isolation (d): B displaced A’s receipt or card under the shared UUID';
+  end if;
+end $$;
+reset role;
+
+do $$
+begin
+  if (select count(distinct user_id) from public.dicta_vocab_receipts
+    where operation_id='11153000-0000-4000-8000-000000000001') is distinct from 2::bigint
+    or not exists (
+      select from pg_constraint
+      where conrelid='public.dicta_vocab_receipts'::regclass and contype='p'
+        and pg_get_constraintdef(oid)='PRIMARY KEY (user_id, operation_id)'
+    ) then
+    raise exception 'Isolation (d): receipts are not persisted under a composite owner/operation key';
+  end if;
+end $$;
+
```
