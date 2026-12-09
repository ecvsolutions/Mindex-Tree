# Phiên bản & cập nhật (append-only)

## Mô hình

- Mỗi mục có chuỗi phiên bản `v1, v2, …`. v1 nằm trong thân văn bản; các bản sau nằm ở phần "Cập nhật bổ sung" cuối file, mỗi khối mở đầu bằng `<!-- @kb-break -->`.
- Thuộc tính: `at` = thời điểm ghi vào kho (tự động, có múi giờ); `eff` = ngày có hiệu lực (theo văn bản sửa đổi); `status` = `current` | `amended` | `repealed`; `src` = văn bản căn cứ; `note` = ghi chú ngắn; `patch=1` = bản vá trường.
- `read` mặc định: phiên bản cao nhất của mục **và của từng mục con**, ghép vào đúng vị trí, đánh dấu `⟳ thay vN`. Mục con được `add` sau → in ở cuối với nhãn "+ Bổ sung".
- `--asof D`: với mỗi mục chọn phiên bản cuối có `eff` (hoặc ngày `at` nếu thiếu `eff`) ≤ D. Dùng cho "quy định tại thời điểm…".
- `--v N` xem đúng bản N; `--history` liệt kê; `--all-versions` in tất cả; `--no-latest` in nguyên trạng ban đầu.
- `ledger.json` lưu hash từng (id, v) lần đầu thấy; `verify` báo nếu nội dung cũ bị sửa. Muốn chấp nhận thay đổi thủ công (chỉ ở giai đoạn dựng kho, ví dụ rút gọn): `kb seal <doc-id>`.

## Chọn thao tác

| Thông tin mới | Làm gì |
|---|---|
| Sửa một khoản/điểm/đoạn | `update <id> --text "…" --eff … --src …` |
| Sửa nhiều khoản trong một điều | `update <id-điều> --file …` với toàn văn điều mới (khoản con tự nhận id cũ + phiên bản mới; khoản mới có id mới) |
| Bãi bỏ | `update <id> --status repealed --src … --note …` (nội dung cũ vẫn tra được bằng `--v 1`) |
| Bổ sung điều/khoản mới | `add --parent <id-cha> --type dieu --num 5a --text …` |
| Sửa trường dữ liệu bảng (trạng thái, người xử lý, hạn) | `update <id> --set "Trường=giá trị"` (bản vá, gộp đè khi đọc) |
| Bản ghi mới | `add --parent <id-nhóm> --set …` hoặc `--doc <doc-id>` |
| Văn bản thay thế toàn bộ | `ingest` doc id mới; cập nhật `_doc.md` văn bản cũ: `status: het-hieu-luc`, `desc: Thay thế bởi <id mới> từ <ngày>`; `kb index` |
| Văn bản hợp nhất mới (đã gộp các sửa đổi) | Ưu tiên `update` theo từng điều có thay đổi để giữ lịch sử; nếu thay đổi quá nhiều thì ingest doc id mới như trên |
| Sai sót khi nhập liệu (ghi nhầm) | `update` với `--note "đính chính nhập liệu"`; không sửa trực tiếp |

## Quy tắc cho agent

1. Trước khi cập nhật: `read <id>` để chắc đúng mục và xem bản hiện hành. Văn bản sửa đổi thường ghi rõ "sửa đổi khoản 2 Điều 5" → chuyển ngay thành id.
2. Luôn ghi `--src` (số hiệu văn bản sửa đổi) và `--eff` nếu có ngày hiệu lực khác ngày nhập.
3. Thông tin không chắc chắn (tin đồn, dự thảo) → không ghi vào nhóm chính thức; nếu cần, để ở nhóm `du-thao/` với `status` trong `_doc.md`.
4. Nhiều cập nhật cùng lúc: lần lượt từng lệnh `update` (mỗi lệnh tự index lại); xong thì `verify`.
5. Không xoá file, không sửa dòng anchor. Muốn "dọn" kho → `backup` rồi hỏi người dùng.
