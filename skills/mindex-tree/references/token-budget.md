# Tiết kiệm token

## Khi đọc (mọi kho)

Thứ tự từ rẻ đến đắt:

1. `INDEX.md` gốc/nhóm (vài chục dòng) → INDEX văn bản (mục lục; khoản/điểm đã ẩn).
2. `kb find "…" --limit 5 --no-snippet` → chỉ id + tiêu đề + vị trí.
3. `kb read <id> --depth 0` → thân mục + danh sách id con.
4. `kb read <id>` (toàn mục, cắt ở `readMax` dòng, mặc định 400).
5. Đọc cả file content.md: tránh, trừ khi cần rà soát toàn văn.

Mẹo: hỏi về một điều cụ thể → `read <doc> "điều N"` luôn, bỏ qua INDEX. Hỏi so sánh nhiều văn bản → `find --type dieu` theo từ khoá rồi chỉ đọc các id trúng.

## Khi dựng kho: rút gọn (fidelity `condensed` / `outline`)

Chỉ áp dụng cho tài liệu không đòi nguyên văn. Quy trình:

1. `ingest … --fidelity condensed` (vẫn nạp nguyên văn, có `sl` trỏ về nguồn).
2. Mở `content.md`, với **mỗi** anchor viết lại phần thân ngay dưới nó. Không xoá/sửa/di chuyển dòng anchor, không gộp hai mục.
3. `kb seal <doc-id>` → `kb verify`.

Giữ lại (bắt buộc):

- Con số, tỷ lệ, tiền, đơn vị đo; ngày, thời hạn, tần suất.
- Chủ thể và trách nhiệm (ai phải làm gì), chữ "không được", "phải", "chỉ khi", "trừ trường hợp".
- Điều kiện, ngoại lệ, chế tài, mức xử phạt.
- Mã hiệu, số hiệu văn bản dẫn chiếu, tên biểu mẫu.

Lược bỏ:

- Căn cứ ban hành, lời mở đầu, kính gửi, nơi nhận, chữ ký (trừ khi cần biết người ký).
- Câu lặp ý, liệt kê văn phong ("nhằm góp phần…", "tạo chuyển biến tích cực…").
- Giải thích hiển nhiên.

Dạng viết gọn nên dùng: câu ngắn hoặc gạch đầu dòng `- Ai: … · Làm gì: … · Hạn: …`. Ví dụ:

```
Gốc (52 từ): "Văn phòng UBND xã chủ trì, phối hợp với các ban, ngành, đoàn thể tổ chức triển khai thực hiện Kế hoạch này; định kỳ hằng quý tổng hợp, báo cáo kết quả thực hiện về UBND xã (qua Văn phòng) trước ngày 20 của tháng cuối quý để theo dõi, chỉ đạo."
Gọn (18 từ): "- Văn phòng chủ trì triển khai, phối hợp các ban ngành. Báo cáo quý trước ngày 20 tháng cuối quý."
```

Mức `outline`: mỗi mục 1 dòng "nội dung chính + từ khoá", ví dụ `Thủ tục cấp lại thẻ: hồ sơ, lệ phí 50.000đ, 5 ngày làm việc.`

## Ước lượng

1 dòng tiếng Việt khoảng 20 đến 30 token. INDEX văn bản 100 Điều khoảng 3k token; `read` một Điều trung bình khoảng 200 đến 600 token. Văn bản `condensed` thường giảm 40 đến 70%.
