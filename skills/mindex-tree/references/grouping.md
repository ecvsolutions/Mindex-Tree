# Gom nhóm tri thức

Cây nhóm là "bản đồ" agent đọc đầu tiên. Nhóm tốt giúp agent rẽ đúng nhánh sau 1–2 bước, không phải `find` toàn kho.

## Nguyên tắc

1. **Phân theo câu hỏi người dùng sẽ hỏi**, không phải theo nơi lưu file gốc. Hỏi "quy định về X" → nhóm theo lĩnh vực; hỏi "phòng Y làm gì / ai phụ trách" → nhóm tổ chức; hỏi "việc nào quá hạn" → nhóm công việc.
2. Tối đa 3 cấp nhóm. Mỗi nhóm nên có từ 2 đến 30 văn bản; quá 30 thì chia nhóm con.
3. Mỗi nhóm phải có `title` và `desc` cụ thể, chứa từ khoá (`kb group <path> --title … --desc …`). `desc` là căn cứ để agent chọn nhánh.
4. Tên thư mục: không dấu, gạch nối, ổn định (đổi tên làm hỏng đường dẫn trong INDEX cũ của người dùng).
5. Một văn bản chỉ nằm ở một nhóm. Quan hệ chéo dùng `tags` và `desc` trong `_doc.md`.

## Khung gợi ý cho cơ quan / doanh nghiệp

```
phap-ly/            Văn bản pháp luật bên ngoài
  <linh-vuc>/       dat-dai, thue, lao-dong, thi-dua-khen-thuong, …
noi-bo/             Văn bản nội bộ
  quy-che/          quy chế, nội quy, quy định, điều lệ
  ke-hoach/         kế hoạch, chương trình công tác
  bao-cao/
  huong-dan/        quy trình, hướng dẫn nghiệp vụ, sổ tay
to-chuc/            Cơ cấu tổ chức, phòng ban, nhân sự, chức năng nhiệm vụ
cong-viec/          Danh sách công việc, hồ sơ theo mã / loại / kỳ
bieu-mau/           Mẫu biểu
```

Với dự án phần mềm: `nghiep-vu/`, `quy-tac/`, `api/`, `quyet-dinh/` (ADR), `van-hanh/`.

## Nhận diện tổ chức và nhân sự

Khi nguồn có danh sách phòng ban/nhân sự (bảng hoặc văn bản "chức năng, nhiệm vụ"):

1. Ingest danh sách nhân sự bằng `org-directory` vào `to-chuc/` → mỗi phòng thành nhóm `doc/g-<phong>`, mỗi người một bản ghi.
2. Văn bản "chức năng nhiệm vụ các phòng" → ingest `legal-vn`/`markdown-headings` vào `to-chuc/`, mỗi phòng một mục.
3. Gắn tag phòng ban cho văn bản/công việc liên quan: `_doc.md` → `tags: [dept:tai-chinh, dept:van-phong]`.
4. Nếu kho lớn và chủ yếu phục vụ từng phòng: đổi cấp 1 thành theo phòng (`phong-tai-chinh/quy-che`, …) và để văn bản dùng chung ở `chung/`.
5. Công việc: nhóm cấp 1 theo kỳ (`cong-viec/2026-12`) hoặc theo phòng; trong một văn bản, profile tự nhóm theo cột Loại/Phòng ban.

## Đặt doc id

`<loại viết tắt>-<số>-<năm>` hoặc tên ngắn: `luat-dd-2024`, `nd-102-2024`, `qc-chi-tieu-2026`, `kh-12-2026`, `ns-2026`, `cv-2026-12`. Id phải duy nhất toàn kho và **không đổi** sau khi ingest (id mục đều bắt đầu bằng doc id).
