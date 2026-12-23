# Sổ calo (nhiều người dùng)
Project mới, tách hẳn bản cũ.

## 1. Supabase
Tạo **project mới**, mở SQL Editor, chạy `supabase.sql`. Lấy Project URL và Secret key.
Không cần chỉnh gì ở mục Authentication (app tự quản lý tài khoản).

## 2. GitHub và Vercel
Tạo repo **mới** (Private), upload nội dung thư mục này, giữ nguyên `api`, `lib`, `public`.
Import vào Vercel (Framework: Other), thêm 3 biến:

| Tên | Giá trị |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SECRET_KEY` | Secret key |
| `APP_SECRET` | Chuỗi ngẫu nhiên từ 32 ký tự. Đổi chuỗi này thì mọi người phải đăng nhập và lưu lại key Gemini |

## 3. Mỗi người dùng
1. Mở link, bấm **Đăng ký**.
2. Cài đặt: nhập thể trạng, dán key Gemini riêng, tạo mã Shortcut.
3. Shortcut giống bản cũ, đổi URL thành `https://<tên-app-mới>.vercel.app/api/active` và dùng mã của chính mình.

## Quên mật khẩu
Chủ app chạy trong SQL Editor (thay tên và mật khẩu tạm từ 8 ký tự):

    update public.users set pass_hash = 'tam:MatKhauTam123', failed_logins = 0, locked_until = null
    where username = 'tennguoidung';

Người đó đăng nhập bằng mật khẩu tạm rồi đổi trong Cài đặt.
