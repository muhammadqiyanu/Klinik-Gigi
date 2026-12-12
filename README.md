# Klinik Gigi Qiyanu — Reservasi & Manajemen Antrean Klinik Gigi

Aplikasi web full-stack untuk reservasi jadwal dokter gigi, pemilihan multi-tindakan perawatan, pembayaran di klinik maupun QRIS, serta pemantauan antrean secara real-time menggunakan Server-Sent Events (SSE).

## Teknologi

- Frontend: React 18, TypeScript, Vite, Tailwind CSS, Lucide Icons
- Backend: Python, FastAPI, SQLAlchemy, PyMySQL, JWT (pyjwt), bcrypt (passlib)
- Database: MySQL / MariaDB
- Real-Time: Server-Sent Events (/api/queue/live)

## Cara Menjalankan Lokal

### 1. Backend (backend-python)
Pastikan MySQL aktif, salin `.env.example` menjadi `.env`, sesuaikan kredensial database, lalu jalankan:
cd backend-python
pip install -r requirements.txt
python main.py

### 2. Frontend (frontend-react)
Salin `.env.example` menjadi `.env` (default `VITE_API_BASE_URL=http://localhost:8080/api`), lalu jalankan:
cd frontend-react
npm install
npm run dev

## Akun Demo Staf (Lokal / Seeder Awal)

- Email: `admin@klinikgigiqiyanu.id`
- Kata Sandi: `admin123`