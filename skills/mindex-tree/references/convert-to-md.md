# Đưa tài liệu bất kỳ về Markdown có cấu trúc

Mục tiêu: một file `.md` UTF-8 (NFC) trong đó **mỗi đơn vị tri thức bắt đầu ở đầu dòng** bằng dấu hiệu cấu trúc mà profile nhận ra được (`Chương I`, `Điều 5.`, `1.`, `a)`, `I.`, `1.1.`, `#`…), hoặc là **bảng Markdown** cho dữ liệu dạng danh sách.

Luôn giữ file gốc để ingest kèm `--raw <file gốc>` (được copy vào `_sources/raw/`).

## 1. Chọn cách chuyển theo định dạng

Kiểm tra công cụ trước (`which pandoc pdftotext libreoffice tesseract`; `python3 -c "import fitz"`). Thiếu thì cài (`pip install --break-system-packages pymupdf markitdown`, `apt`/`npm` tuỳ môi trường) hoặc dùng skill đọc file sẵn có (pdf, docx, xlsx) nếu agent có.

| Nguồn | Cách ưu tiên | Ghi chú |
|---|---|---|
| `.docx` | `pandoc in.docx -t gfm --wrap=none -o out.md` | Giữ tiêu đề, bảng. Hoặc `markitdown in.docx`. |
| `.doc`, `.odt`, `.rtf` | `libreoffice --headless --convert-to docx in.doc` rồi như .docx | |
| PDF có lớp chữ | `pdftotext -layout in.pdf out.txt` hoặc PyMuPDF (`page.get_text()`) | Kiểm tra: nếu text rỗng/vô nghĩa → PDF scan. |
| PDF scan / ảnh | `tesseract trang.png out -l vie` (cần gói `tesseract-ocr-vie`); PDF → ảnh: `pdftoppm -r 300 -png in.pdf p` | Hoặc agent tự đọc ảnh (vision) từng trang và chép lại. Bắt buộc soát số liệu sau OCR. |
| `.xlsx`, `.xls` | Python/openpyxl/pandas → CSV từng sheet → `kb csv2md sheet.csv --out sheet.md` | Mỗi sheet một bảng; dòng tiêu đề đặt ở hàng đầu; gộp ô (merged) phải điền lại giá trị. |
| `.csv` | `kb csv2md in.csv --out out.md` (tự nhận `,` hoặc `;`) | |
| HTML | `pandoc in.html -t gfm --wrap=none` | Bỏ menu, footer trước khi ingest. |
| Google Docs/Sheets, Notion… | Xuất về docx/csv/md qua connector hoặc người dùng tải về | |
| Văn bản dán vào chat | Ghi thẳng ra `.md` | |

## 2. Chuẩn hoá

```
node kb.mjs normalize out.md --out clean.md
```

Lệnh này: chuẩn Unicode NFC (PDF tiếng Việt hay ra dạng tổ hợp → tìm kiếm sai), bỏ dòng chỉ có số trang / "Trang x/y", nối dòng bị ngắt giữa câu (dòng sau bắt đầu bằng chữ thường và không phải dấu hiệu cấu trúc), gộp dòng trống thừa.

Sau đó **tự soát bằng mắt** 2 đến 3 đoạn và `kb detect clean.md`. Sửa tay trong bản chuẩn hoá những lỗi hay gặp:

- Header/footer lặp mỗi trang (tên cơ quan, "CÔNG BÁO", số trang dạng khác) → xoá.
- `Điều 5` bị tách khỏi tên điều sang dòng sau → nối lại `Điều 5. Tên điều`.
- Khoản/điểm bị dính vào dòng trước (`... như sau: 1. Abc`) → xuống dòng trước `1.`.
- Bảng PDF bị vỡ thành các dòng rời → dựng lại thành bảng Markdown, hoặc giữ dạng danh sách `- **Cột**: giá trị`.
- Chú thích, dấu `*` của OCR, ký tự lạ (`ﬁ`, `­`).

## 3. Thêm cấu trúc khi văn bản không có sẵn

Văn bản không có Điều/I./1. rõ ràng (biên bản, email, ghi chú, tài liệu kỹ thuật):

- Thêm tiêu đề Markdown `#`, `##`, `###` theo ý nghĩa: mỗi tiêu đề là một đơn vị tri thức có thể tra cứu riêng. Profile `markdown-headings` sẽ tạo id từ tiêu đề.
- Kích thước hợp lý một đơn vị: 3 đến 40 dòng. Đoạn quá dài → chia nhỏ bằng tiêu đề con.
- Tiêu đề phải mang nghĩa ("Thủ tục cấp lại thẻ") — id và kết quả `find` dựa vào nó.
- Dữ liệu dạng danh sách đối tượng (công việc, hồ sơ, nhân sự, tài sản, thủ tục…) → chuyển thành **bảng Markdown** có cột mã (Mã/ID/Số hiệu) và cột phân nhóm (Loại/Phòng ban/Lĩnh vực) để dùng profile `task-list`/`org-directory` hoặc profile bảng tự định nghĩa.

## 4. Một văn bản chứa nhiều văn bản

Quyết định ban hành kèm Quy chế, Nghị định kèm Phụ lục… → tách thành nhiều file và ingest thành các doc id riêng (`qd-15-2026` và `qd-15-2026-quy-che`), ghi quan hệ trong `desc` của `_doc.md`. Phụ lục dạng bảng → file riêng, profile bảng.

## 5. Lưu ý chất lượng

- Không tóm tắt ở bước chuyển đổi. Rút gọn (nếu cần) làm sau khi ingest, dưới anchor (xem SKILL.md mục fidelity).
- Ghi lại công cụ đã dùng và các chỗ đã sửa tay vào phần thân `_doc.md` (ghi chú), để người sau biết độ tin cậy (ví dụ "OCR trang 3 đến 7, đã soát số liệu").
