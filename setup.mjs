import fs from 'fs';
import path from 'path';

const files = {
  // =========================================================================
  // 1. BACKEND: PYTHON 3.12 + FASTAPI + SQLALCHEMY + MYSQL (LARAGON)
  // =========================================================================
  'backend-python/requirements.txt': `fastapi==0.115.6
uvicorn[standard]==0.34.0
sqlalchemy==2.0.36
pymysql==1.1.1
cryptography==44.0.0
python-dotenv==1.0.1
pyjwt==2.10.1
passlib[bcrypt]==1.7.4
bcrypt==4.0.1
`,

  'backend-python/.env.example': `PORT=8080
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=klinik_gigi_qiyanu_db
JWT_SECRET=klinik_gigi_qiyanu_super_secret_jwt_key_2026
`,

  'backend-python/database.py': `import os
import pymysql
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

load_dotenv()

DB_HOST = os.getenv("DB_HOST", "127.0.0.1")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER", "root")
DB_PASSWORD = os.getenv("DB_PASSWORD", "")
DB_NAME = os.getenv("DB_NAME", "klinik_gigi_qiyanu_db")

def ensure_database_exists():
    conn = pymysql.connect(
        host=DB_HOST,
        port=DB_PORT,
        user=DB_USER,
        password=DB_PASSWORD,
        charset="utf8mb4",
    )
    try:
        with conn.cursor() as cursor:
            cursor.execute(
                f"CREATE DATABASE IF NOT EXISTS \`{DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
            )
        conn.commit()
    finally:
        conn.close()

ensure_database_exists()

DATABASE_URL = f"mysql+pymysql://{DB_USER}:{DB_PASSWORD}@{DB_HOST}:{DB_PORT}/{DB_NAME}?charset=utf8mb4"

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
`,

  'backend-python/models.py': `from datetime import datetime
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    email = Column(String(120), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    role = Column(String(30), default="ADMIN")
    created_at = Column(DateTime, default=datetime.utcnow)

class Doctor(Base):
    __tablename__ = "doctors"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    specialization = Column(String(100), nullable=False)
    photo_url = Column(Text)
    is_active = Column(Boolean, default=True)

class Service(Base):
    __tablename__ = "services"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    category = Column(String(60), nullable=False)
    duration_minutes = Column(Integer, nullable=False)
    price = Column(Float, nullable=False)
    description = Column(Text)
    is_available = Column(Boolean, default=True)

class Appointment(Base):
    __tablename__ = "appointments"
    id = Column(Integer, primary_key=True, index=True)
    booking_code = Column(String(30), unique=True, index=True, nullable=False)
    queue_number = Column(String(15), nullable=False)
    patient_name = Column(String(120), nullable=False)
    patient_phone = Column(String(30), nullable=False)
    patient_age = Column(Integer, default=25)
    complaint_notes = Column(Text)
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    doctor = relationship("Doctor")
    appointment_date = Column(String(20), index=True, nullable=False)
    time_slot = Column(String(15), nullable=False)
    status = Column(String(30), default="PENDING")
    payment_status = Column(String(20), default="UNPAID")
    doctor_notes = Column(Text, default="")
    total_price = Column(Float, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    services = relationship("AppointmentService", back_populates="appointment", cascade="all, delete-orphan")

class AppointmentService(Base):
    __tablename__ = "appointment_services"
    id = Column(Integer, primary_key=True, index=True)
    appointment_id = Column(Integer, ForeignKey("appointments.id"), nullable=False)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False)
    service = relationship("Service")
    price_snapshot = Column(Float, nullable=False)
    appointment = relationship("Appointment", back_populates="services")
`,

  'backend-python/seed.py': `from datetime import datetime
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from models import Appointment, AppointmentService, Doctor, Service, User

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def seed_initial_data(db: Session):
    # 1. Seed Admin Account
    if db.query(User).count() == 0:
        admin = User(
            name="Admin Resepsionis Klinik Gigi Qiyanu",
            email="admin@klinikgigiqiyanu.id",
            password_hash=pwd_context.hash("admin123"),
            role="ADMIN",
        )
        db.add(admin)
        db.commit()
        print("🌱 Seeded Admin: admin@klinikgigiqiyanu.id / admin123")

    # 2. Seed Doctors
    if db.query(Doctor).count() == 0:
        doctors = [
            Doctor(
                name="drg. Nadya Putri, Sp.KG",
                specialization="Spesialis Konservasi & Estetika Gigi",
                photo_url="https://images.unsplash.com/photo-1559839734-2b71ea197ec2?auto=format&fit=crop&w=300&q=80",
                is_active=True,
            ),
            Doctor(
                name="drg. Arya Pratama",
                specialization="Dokter Gigi Umum & Bedah Minor",
                photo_url="https://images.unsplash.com/photo-1612349317150-e413f6a5b16d?auto=format&fit=crop&w=300&q=80",
                is_active=True,
            ),
            Doctor(
                name="drg. Clarissa Wijaya, Sp.Ort",
                specialization="Spesialis Ortodonti (Behel & Aligner)",
                photo_url="https://images.unsplash.com/photo-1594824476967-48c8b964273f?auto=format&fit=crop&w=300&q=80",
                is_active=True,
            ),
        ]
        db.add_all(doctors)
        db.commit()
        print("🌱 Seeded 3 Dokter Gigi")

    # 3. Seed Dental Services
    if db.query(Service).count() == 0:
        services = [
            Service(
                name="Konsultasi & Pemeriksaan Gigi Umum",
                category="Pencegahan",
                duration_minutes=30,
                price=100000,
                description="Pemeriksaan menyeluruh kondisi gigi & gusi menggunakan kamera intraoral.",
                is_available=True,
            ),
            Service(
                name="Scaling & Pembersihan Karang Gigi",
                category="Pencegahan",
                duration_minutes=45,
                price=250000,
                description="Pembersihan plak dan karang gigi menyeluruh dengan ultrasonic scaler + polishing.",
                is_available=True,
            ),
            Service(
                name="Tambal Gigi Estetik (Laser Komposit)",
                category="Tambal",
                duration_minutes=45,
                price=350000,
                description="Penambalan gigi berlubang dengan bahan komposit sewarna gigi asli.",
                is_available=True,
            ),
            Service(
                name="Perawatan Saluran Akar (Endodontik)",
                category="Tambal",
                duration_minutes=60,
                price=650000,
                description="Menyelamatkan gigi yang terinfeksi dalam agar tidak perlu dicabut.",
                is_available=True,
            ),
            Service(
                name="Pencabutan Gigi Dewasa (Tanpa Komplikasi)",
                category="Cabut",
                duration_minutes=30,
                price=300000,
                description="Pencabutan gigi dengan anestesi lokal yang nyaman dan minim nyeri.",
                is_available=True,
            ),
            Service(
                name="Dental Bleaching / Pemutihan Gigi",
                category="Estetika",
                duration_minutes=60,
                price=1200000,
                description="Mencerahkan warna gigi hingga 3-5 tingkat lebih putih dalam 1 kali kunjungan.",
                is_available=True,
            ),
            Service(
                name="Kontrol & Pemasangan Behel Ortodonti",
                category="Estetika",
                duration_minutes=45,
                price=450000,
                description="Perawatan merapikan susunan gigi dan rahang bersama spesialis ortodonti.",
                is_available=True,
            ),
        ]
        db.add_all(services)
        db.commit()
        print("🌱 Seeded 7 Layanan Perawatan Gigi")

    # 4. Seed Sample Appointment
    if db.query(Appointment).count() == 0:
        first_doc = db.query(Doctor).first()
        first_srv = db.query(Service).filter(Service.price == 250000).first()
        if first_doc and first_srv:
            today_str = datetime.now().strftime("%Y-%m-%d")
            sample = Appointment(
                booking_code="KGQ-2026-001",
                queue_number="A-01",
                patient_name="Budi Santoso",
                patient_phone="081234567890",
                patient_age=28,
                complaint_notes="Pembersihan karang gigi rutin 6 bulan sekali",
                doctor_id=first_doc.id,
                appointment_date=today_str,
                time_slot="09:00",
                status="CONFIRMED",
                payment_status="UNPAID",
                total_price=first_srv.price,
            )
            db.add(sample)
            db.commit()
            db.refresh(sample)
            db.add(
                AppointmentService(
                    appointment_id=sample.id,
                    service_id=first_srv.id,
                    price_snapshot=first_srv.price,
                )
            )
            db.commit()
            print("🌱 Seeded 1 Sample Reservasi Hari Ini (KGQ-2026-001)")
`,

  'backend-python/main.py': `import asyncio
import json
import os
from datetime import datetime, timedelta
from typing import List, Optional

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from passlib.context import CryptContext
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from database import Base, SessionLocal, engine, get_db
from models import Appointment, AppointmentService, Doctor, Service, User
from seed import seed_initial_data

load_dotenv()

JWT_SECRET = os.getenv("JWT_SECRET", "klinik_gigi_qiyanu_super_secret_jwt_key_2026")
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

Base.metadata.create_all(bind=engine)
with SessionLocal() as db:
    seed_initial_data(db)

app = FastAPI(title="Klinik Gigi Qiyanu Python FastAPI + MySQL")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==================== SSE REALTIME BROADCASTER ====================
sse_clients: List[asyncio.Queue] = []

async def broadcast_event(event_type: str, payload: dict):
    message = json.dumps({"type": event_type, "payload": payload})
    for queue in list(sse_clients):
        await queue.put(message)

# ==================== PYDANTIC SCHEMAS ====================
class LoginRequest(BaseModel):
    email: str
    password: str

class CreateAppointmentRequest(BaseModel):
    patient_name: str
    patient_phone: str
    patient_age: int = 25
    complaint_notes: str = ""
    doctor_id: int
    appointment_date: str
    time_slot: str
    service_ids: List[int]

class UpdateStatusRequest(BaseModel):
    status: Optional[str] = None
    payment_status: Optional[str] = None
    doctor_notes: Optional[str] = None

class ServiceUpsertRequest(BaseModel):
    name: str
    category: str
    duration_minutes: int
    price: float
    description: str = ""
    is_available: bool = True

# ==================== AUTH HELPER ====================
def require_admin(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized: Token tidak ditemukan")
    token = authorization.replace("Bearer ", "").strip()
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        return payload
    except Exception:
        raise HTTPException(status_code=401, detail="Token tidak valid atau kadaluarsa")

def serialize_appointment(a: Appointment):
    return {
        "id": a.id,
        "booking_code": a.booking_code,
        "queue_number": a.queue_number,
        "patient_name": a.patient_name,
        "patient_phone": a.patient_phone,
        "patient_age": a.patient_age,
        "complaint_notes": a.complaint_notes,
        "doctor_id": a.doctor_id,
        "doctor": {
            "id": a.doctor.id,
            "name": a.doctor.name,
            "specialization": a.doctor.specialization,
            "photo_url": a.doctor.photo_url,
            "is_active": a.doctor.is_active,
        } if a.doctor else None,
        "appointment_date": a.appointment_date,
        "time_slot": a.time_slot,
        "status": a.status,
        "payment_status": a.payment_status,
        "doctor_notes": a.doctor_notes,
        "total_price": a.total_price,
        "created_at": a.created_at.isoformat() if a.created_at else None,
        "services": [
            {
                "id": item.id,
                "service_id": item.service_id,
                "price_snapshot": item.price_snapshot,
                "service": {
                    "id": item.service.id,
                    "name": item.service.name,
                    "category": item.service.category,
                    "duration_minutes": item.service.duration_minutes,
                    "price": item.service.price,
                } if item.service else None,
            }
            for item in (a.services or [])
        ],
    }

# ==================== ROUTES ====================
@app.get("/api/health")
def health():
    return {"status": "ok", "service": "Klinik Gigi Qiyanu Python FastAPI + MySQL"}

@app.post("/api/auth/login")
def login(req: LoginRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == req.email).first()
    if not user or not pwd_context.verify(req.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email atau password salah")

    token = jwt.encode(
        {
            "user_id": user.id,
            "email": user.email,
            "role": user.role,
            "exp": datetime.utcnow() + timedelta(hours=24),
        },
        JWT_SECRET,
        algorithm="HS256",
    )
    return {
        "token": token,
        "user": {"id": user.id, "name": user.name, "email": user.email, "role": user.role},
    }

@app.get("/api/services")
def get_services(db: Session = Depends(get_db)):
    return db.query(Service).order_by(Service.id.asc()).all()

@app.get("/api/doctors")
def get_doctors(db: Session = Depends(get_db)):
    return db.query(Doctor).filter(Doctor.is_active == True).all()

@app.get("/api/slots")
def get_slots(doctor_id: int, date: str, db: Session = Depends(get_db)):
    all_slots = ["09:00", "10:00", "11:00", "13:30", "15:00", "16:30", "18:30", "20:00"]
    booked = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doctor_id,
            Appointment.appointment_date == date,
            Appointment.status != "CANCELLED",
        )
        .all()
    )
    booked_set = {b.time_slot for b in booked}
    return [{"time": s, "available": s not in booked_set} for s in all_slots]

@app.get("/api/queue/current")
def get_current_queue(db: Session = Depends(get_db)):
    today_str = datetime.now().strftime("%Y-%m-%d")
    in_progress = (
        db.query(Appointment)
        .options(joinedload(Appointment.doctor))
        .filter(Appointment.appointment_date == today_str, Appointment.status == "IN_PROGRESS")
        .first()
    )
    waiting_count = (
        db.query(Appointment)
        .filter(
            Appointment.appointment_date == today_str,
            Appointment.status.in_(["PENDING", "CONFIRMED"]),
        )
        .count()
    )
    return {
        "date": today_str,
        "current_serving": serialize_appointment(in_progress) if in_progress else None,
        "waiting_count": waiting_count,
    }

@app.get("/api/queue/live")
async def live_stream(request: Request):
    queue: asyncio.Queue = asyncio.Queue()
    sse_clients.append(queue)

    async def event_generator():
        try:
            yield f"data: {json.dumps({'type': 'CONNECTED'})}\\n\\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {msg}\\n\\n"
                except asyncio.TimeoutError:
                    yield ": ping\\n\\n"
        finally:
            if queue in sse_clients:
                sse_clients.remove(queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")

@app.post("/api/appointments", status_code=201)
async def create_appointment(req: CreateAppointmentRequest, db: Session = Depends(get_db)):
    if not req.patient_name.strip() or not req.patient_phone.strip() or not req.service_ids:
        raise HTTPException(status_code=400, detail="Lengkapi nama pasien, nomor WhatsApp, dan minimal 1 layanan")

    conflict = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == req.doctor_id,
            Appointment.appointment_date == req.appointment_date,
            Appointment.time_slot == req.time_slot,
            Appointment.status != "CANCELLED",
        )
        .first()
    )
    if conflict:
        raise HTTPException(status_code=409, detail="Maaf, jam praktik dokter tersebut baru saja dipesan pasien lain. Silakan pilih jam lain.")

    selected_services = db.query(Service).filter(Service.id.in_(req.service_ids)).all()
    if not selected_services:
        raise HTTPException(status_code=400, detail="Layanan tidak valid")

    total_price = sum(s.price for s in selected_services)
    daily_count = db.query(Appointment).filter(Appointment.appointment_date == req.appointment_date).count()
    queue_num = f"A-{daily_count + 1:02d}"
    booking_code = f"KGQ-{datetime.now().strftime('%m%d')}-{daily_count + 1:03d}"

    new_app = Appointment(
        booking_code=booking_code,
        queue_number=queue_num,
        patient_name=req.patient_name.strip(),
        patient_phone=req.patient_phone.strip(),
        patient_age=req.patient_age,
        complaint_notes=req.complaint_notes.strip(),
        doctor_id=req.doctor_id,
        appointment_date=req.appointment_date,
        time_slot=req.time_slot,
        status="PENDING",
        payment_status="UNPAID",
        total_price=total_price,
    )
    db.add(new_app)
    db.commit()
    db.refresh(new_app)

    for srv in selected_services:
        db.add(
            AppointmentService(
                appointment_id=new_app.id,
                service_id=srv.id,
                price_snapshot=srv.price,
            )
        )
    db.commit()

    full_app = (
        db.query(Appointment)
        .options(joinedload(Appointment.doctor), joinedload(Appointment.services).joinedload(AppointmentService.service))
        .filter(Appointment.id == new_app.id)
        .first()
    )
    serialized = serialize_appointment(full_app)
    await broadcast_event("NEW_APPOINTMENT", serialized)
    return serialized

@app.get("/api/appointments/{code}")
def get_appointment_by_code(code: str, db: Session = Depends(get_db)):
    app_data = (
        db.query(Appointment)
        .options(joinedload(Appointment.doctor), joinedload(Appointment.services).joinedload(AppointmentService.service))
        .filter(or_(Appointment.booking_code == code, Appointment.patient_phone == code))
        .order_by(Appointment.created_at.desc())
        .first()
    )
    if not app_data:
        raise HTTPException(status_code=404, detail="Kode booking atau nomor WhatsApp tidak ditemukan")
    return serialize_appointment(app_data)

# ==================== PROTECTED ADMIN ROUTES ====================
@app.get("/api/admin/appointments")
def admin_get_appointments(status: Optional[str] = None, db: Session = Depends(get_db), _=Depends(require_admin)):
    query = db.query(Appointment).options(
        joinedload(Appointment.doctor),
        joinedload(Appointment.services).joinedload(AppointmentService.service),
    )
    if status and status != "ALL":
        query = query.filter(Appointment.status == status)
    items = query.order_by(Appointment.created_at.desc()).all()
    return [serialize_appointment(a) for a in items]

@app.patch("/api/admin/appointments/{app_id}/status")
async def admin_update_status(app_id: int, req: UpdateStatusRequest, db: Session = Depends(get_db), _=Depends(require_admin)):
    app_data = (
        db.query(Appointment)
        .options(joinedload(Appointment.doctor), joinedload(Appointment.services).joinedload(AppointmentService.service))
        .filter(Appointment.id == app_id)
        .first()
    )
    if not app_data:
        raise HTTPException(status_code=404, detail="Reservasi tidak ditemukan")

    if req.status:
        app_data.status = req.status
    if req.payment_status:
        app_data.payment_status = req.payment_status
    if req.doctor_notes is not None:
        app_data.doctor_notes = req.doctor_notes

    db.commit()
    db.refresh(app_data)
    serialized = serialize_appointment(app_data)
    await broadcast_event("STATUS_UPDATED", serialized)
    return serialized

@app.post("/api/admin/services", status_code=201)
def admin_create_service(req: ServiceUpsertRequest, db: Session = Depends(get_db), _=Depends(require_admin)):
    srv = Service(**req.model_dump())
    db.add(srv)
    db.commit()
    db.refresh(srv)
    return srv

@app.put("/api/admin/services/{srv_id}")
def admin_update_service(srv_id: int, req: ServiceUpsertRequest, db: Session = Depends(get_db), _=Depends(require_admin)):
    srv = db.query(Service).filter(Service.id == srv_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Layanan tidak ditemukan")
    for k, v in req.model_dump().items():
        setattr(srv, k, v)
    db.commit()
    db.refresh(srv)
    return srv

@app.delete("/api/admin/services/{srv_id}")
def admin_delete_service(srv_id: int, db: Session = Depends(get_db), _=Depends(require_admin)):
    srv = db.query(Service).filter(Service.id == srv_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Layanan tidak ditemukan")
    db.delete(srv)
    db.commit()
    return {"deleted": True}

if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8080"))
    print(f"🚀 Klinik Gigi Qiyanu Python FastAPI + MySQL berjalan di http://localhost:{port}")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
`,

  // =========================================================================
  // 2. FRONTEND: REACT 18 + VITE + TYPESCRIPT + TAILWIND CSS
  // =========================================================================
  'frontend-react/package.json': `{
  "name": "klinik-gigi-qiyanu-frontend",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "lucide-react": "^0.468.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.4",
    "autoprefixer": "^10.4.20",
    "postcss": "^8.4.49",
    "tailwindcss": "^3.4.16",
    "typescript": "^5.6.3",
    "vite": "^6.0.3"
  }
}
`,

  'frontend-react/tsconfig.json': `{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true
  },
  "include": ["src"]
}
`,

  'frontend-react/vite.config.ts': `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
});
`,

  'frontend-react/postcss.config.js': `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`,

  'frontend-react/tailwind.config.js': `/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {},
  },
  plugins: [],
};
`,

  'frontend-react/index.html': `<!doctype html>
<html lang="id">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Klinik Gigi Qiyanu — Smart Dental Clinic Booking & Live Queue</title>
  </head>
  <body class="bg-slate-50 text-slate-900 antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,

  'frontend-react/src/index.css': `@tailwind base;
@tailwind components;
@tailwind utilities;
`,

  'frontend-react/src/main.tsx': `import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
`,

  'frontend-react/src/api.ts': `export const API_BASE = 'http://localhost:8080/api';

export interface Doctor {
  id: number;
  name: string;
  specialization: string;
  photo_url: string;
  is_active: boolean;
}

export interface DentalService {
  id: number;
  name: string;
  category: string;
  duration_minutes: number;
  price: number;
  description: string;
  is_available: boolean;
}

export interface Appointment {
  id: number;
  booking_code: string;
  queue_number: string;
  patient_name: string;
  patient_phone: string;
  patient_age: number;
  complaint_notes: string;
  doctor_id: number;
  doctor?: Doctor;
  appointment_date: string;
  time_slot: string;
  status: 'PENDING' | 'CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
  payment_status: 'UNPAID' | 'PAID';
  doctor_notes: string;
  total_price: number;
  services?: { id: number; service_id: number; price_snapshot: number; service?: DentalService }[];
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('kgq_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = \`Bearer \${token}\`;
  }

  const res = await fetch(\`\${API_BASE}\${path}\`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Terjadi kesalahan pada server');
  }
  return data as T;
}
`,

  'frontend-react/src/App.tsx': `import React, { useEffect, useState } from 'react';
import {
  Stethoscope,
  Calendar,
  Clock,
  CheckCircle2,
  UserCheck,
  Search,
  ShieldCheck,
  Sparkles,
  Phone,
  Plus,
  Trash2,
  FileSpreadsheet,
  LogOut,
  BellRing,
  Printer,
  XCircle,
  Play,
  ArrowRight,
  User,
  HeartPulse,
  Award,
  MapPin,
} from 'lucide-react';
import {
  API_BASE,
  Appointment,
  DentalService,
  Doctor,
  apiFetch,
  formatRupiah,
} from './api';

interface PatientProfile {
  name: string;
  phone: string;
  age: string;
}

export default function App() {
  const [view, setView] = useState<
    'home' | 'booking' | 'ticket' | 'patient-login' | 'admin-login' | 'admin'
  >('home');

  // Patient Session State
  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(() => {
    try {
      const saved = localStorage.getItem('kgq_patient_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [pLoginName, setPLoginName] = useState('');
  const [pLoginPhone, setPLoginPhone] = useState('');
  const [pLoginAge, setPLoginAge] = useState('25');

  // Public Data
  const [services, setServices] = useState<DentalService[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(0);
  const [appointmentDate, setAppointmentDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  // Patient Booking Form
  const [patientName, setPatientName] = useState(() => patientProfile?.name || '');
  const [patientPhone, setPatientPhone] = useState(() => patientProfile?.phone || '');
  const [patientAge, setPatientAge] = useState(() => patientProfile?.age || '25');
  const [complaintNotes, setComplaintNotes] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Live Queue & Ticket Lookup
  const [liveQueue, setLiveQueue] = useState<{
    current_serving: Appointment | null;
    waiting_count: number;
  }>({ current_serving: null, waiting_count: 0 });
  const [activeTicket, setActiveTicket] = useState<Appointment | null>(null);
  const [lookupCode, setLookupCode] = useState('');

  // Admin State (Login Staf tetap di tempat semula)
  const [adminToken, setAdminToken] = useState<string>(() => localStorage.getItem('kgq_token') || '');
  const [loginEmail, setLoginEmail] = useState('admin@klinikgigiqiyanu.id');
  const [loginPassword, setLoginPassword] = useState('admin123');
  const [loginError, setLoginError] = useState('');
  const [adminTab, setAdminTab] = useState<'queue' | 'services'>('queue');
  const [adminAppointments, setAdminAppointments] = useState<Appointment[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [adminBanner, setAdminBanner] = useState('');

  // Admin New Service Form
  const [srvName, setSrvName] = useState('');
  const [srvCategory, setSrvCategory] = useState('Pencegahan');
  const [srvDuration, setSrvDuration] = useState('30');
  const [srvPrice, setSrvPrice] = useState('');
  const [srvDesc, setSrvDesc] = useState('');

  // Admin Complete Modal
  const [completingApp, setCompletingApp] = useState<Appointment | null>(null);
  const [doctorNotesInput, setDoctorNotesInput] = useState('');

  const loadInitialPublic = async () => {
    try {
      const [srvList, docList, qInfo] = await Promise.all([
        apiFetch<DentalService[]>('/services'),
        apiFetch<Doctor[]>('/doctors'),
        apiFetch<{ current_serving: Appointment | null; waiting_count: number }>('/queue/current'),
      ]);
      setServices(srvList);
      setDoctors(docList);
      setLiveQueue(qInfo);
      if (docList.length > 0 && !selectedDoctorId) {
        setSelectedDoctorId(docList[0].id);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const loadSlots = async (docId: number, dateStr: string) => {
    if (!docId || !dateStr) return;
    try {
      const data = await apiFetch<{ time: string; available: boolean }[]>(
        \`/slots?doctor_id=\${docId}&date=\${dateStr}\`
      );
      setSlots(data);
      setSelectedSlot('');
    } catch (e) {
      console.error(e);
    }
  };

  const loadAdminAppointments = async () => {
    if (!localStorage.getItem('kgq_token')) return;
    try {
      const list = await apiFetch<Appointment[]>(\`/admin/appointments?status=\${statusFilter}\`);
      setAdminAppointments(list);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadInitialPublic();
  }, []);

  useEffect(() => {
    if (selectedDoctorId && appointmentDate) {
      loadSlots(selectedDoctorId, appointmentDate);
    }
  }, [selectedDoctorId, appointmentDate]);

  useEffect(() => {
    if (adminToken && view === 'admin') {
      loadAdminAppointments();
    }
  }, [adminToken, view, statusFilter]);

  // SSE Live Sync Listener
  useEffect(() => {
    const evtSource = new EventSource(\`\${API_BASE}/queue/live\`);
    evtSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'NEW_APPOINTMENT' || parsed.type === 'STATUS_UPDATED') {
          loadInitialPublic();
          if (selectedDoctorId && appointmentDate) {
            loadSlots(selectedDoctorId, appointmentDate);
          }
          if (localStorage.getItem('kgq_token')) {
            loadAdminAppointments();
          }
          if (parsed.type === 'NEW_APPOINTMENT') {
            setAdminBanner(
              \`Pasien baru mendaftar: \${parsed.payload.patient_name} (\${parsed.payload.queue_number})\`
            );
            setTimeout(() => setAdminBanner(''), 6000);
          }
          setActiveTicket((prev) =>
            prev && prev.booking_code === parsed.payload.booking_code ? parsed.payload : prev
          );
        }
      } catch {
        // ignore ping
      }
    };
    return () => evtSource.close();
  }, [selectedDoctorId, appointmentDate, statusFilter]);

  const toggleService = (id: number) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectedServicesObj = services.filter((s) => selectedServiceIds.includes(s.id));
  const totalEstimatedPrice = selectedServicesObj.reduce((sum, s) => sum + s.price, 0);
  const totalEstimatedDuration = selectedServicesObj.reduce(
    (sum, s) => sum + s.duration_minutes,
    0
  );

  const handlePatientLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pLoginName.trim() || !pLoginPhone.trim()) return;
    const profile: PatientProfile = {
      name: pLoginName.trim(),
      phone: pLoginPhone.trim(),
      age: pLoginAge || '25',
    };
    localStorage.setItem('kgq_patient_profile', JSON.stringify(profile));
    setPatientProfile(profile);
    setPatientName(profile.name);
    setPatientPhone(profile.phone);
    setPatientAge(profile.age);
    setLookupCode(profile.phone);

    // Cek apakah pasien sudah punya riwayat booking dengan nomor WA ini
    try {
      const existing = await apiFetch<Appointment>(
        \`/appointments/\${encodeURIComponent(profile.phone)}\`
      );
      setActiveTicket(existing);
    } catch {
      // Belum ada booking sebelumnya
    }
    setView('booking');
  };

  const handlePatientLogout = () => {
    localStorage.removeItem('kgq_patient_profile');
    setPatientProfile(null);
    setPatientName('');
    setPatientPhone('');
    setView('home');
  };

  const handleBookAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (selectedServiceIds.length === 0) {
      setBookingError('Pilih minimal 1 layanan perawatan gigi terlebih dahulu.');
      return;
    }
    if (!selectedSlot) {
      setBookingError('Silakan pilih jam periksa yang masih tersedia.');
      return;
    }

    try {
      setSubmitting(true);
      const created = await apiFetch<Appointment>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_name: patientName,
          patient_phone: patientPhone,
          patient_age: parseInt(patientAge || '25', 10),
          complaint_notes: complaintNotes,
          doctor_id: selectedDoctorId,
          appointment_date: appointmentDate,
          time_slot: selectedSlot,
          service_ids: selectedServiceIds,
        }),
      });
      setActiveTicket(created);
      setView('ticket');
      setSelectedServiceIds([]);
      setComplaintNotes('');
    } catch (err: unknown) {
      setBookingError(err instanceof Error ? err.message : 'Gagal mendaftar');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookupTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (!lookupCode.trim()) return;
    try {
      const found = await apiFetch<Appointment>(
        \`/appointments/\${encodeURIComponent(lookupCode.trim())}\`
      );
      setActiveTicket(found);
    } catch (err: unknown) {
      setBookingError(err instanceof Error ? err.message : 'Tiket tidak ditemukan');
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await apiFetch<{ token: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      localStorage.setItem('kgq_token', res.token);
      setAdminToken(res.token);
      setView('admin');
    } catch (err: unknown) {
      setLoginError(err instanceof Error ? err.message : 'Login gagal');
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('kgq_token');
    setAdminToken('');
    setView('home');
  };

  const updateAppointmentStatus = async (
    id: number,
    payload: { status?: string; payment_status?: string; doctor_notes?: string }
  ) => {
    await apiFetch(\`/admin/appointments/\${id}/status\`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    loadAdminAppointments();
    loadInitialPublic();
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/admin/services', {
      method: 'POST',
      body: JSON.stringify({
        name: srvName,
        category: srvCategory,
        duration_minutes: parseInt(srvDuration, 10),
        price: parseFloat(srvPrice),
        description: srvDesc,
        is_available: true,
      }),
    });
    setSrvName('');
    setSrvPrice('');
    setSrvDesc('');
    loadInitialPublic();
  };

  const handleDeleteService = async (id: number) => {
    await apiFetch(\`/admin/services/\${id}\`, { method: 'DELETE' });
    loadInitialPublic();
  };

  const exportExcel = () => {
    const rows = adminAppointments
      .map(
        (a) => \`<tr>
          <td>\${a.booking_code}</td>
          <td>\${a.queue_number}</td>
          <td>\${a.patient_name}</td>
          <td>\${a.patient_phone}</td>
          <td>\${a.doctor?.name || '-'}</td>
          <td>\${a.appointment_date} \${a.time_slot}</td>
          <td>\${a.status}</td>
          <td>\${a.payment_status}</td>
          <td>\${a.total_price}</td>
        </tr>\`
      )
      .join('');
    const html = \`<table><thead><tr><th>Kode</th><th>Antrean</th><th>Pasien</th><th>WhatsApp</th><th>Dokter</th><th>Jadwal</th><th>Status</th><th>Bayar</th><th>Total</th></tr></thead><tbody>\${rows}</tbody></table>\`;
    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = \`Laporan-Klinik-Gigi-Qiyanu-\${new Date().toISOString().slice(0, 10)}.xls\`;
    a.click();
  };

  const categories = ['Semua', 'Pencegahan', 'Tambal', 'Cabut', 'Estetika'];
  const filteredServices = services.filter(
    (s) => selectedCategory === 'Semua' || s.category === selectedCategory
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* NAVBAR TERORGANISIR & RAPI */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Kiri: Brand Logo */}
          <button
            onClick={() => setView('home')}
            className="flex items-center gap-2.5 text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-sm">
              <Stethoscope className="w-5 h-5" />
            </div>
            <div>
              <span className="font-extrabold text-base tracking-tight text-slate-900 block leading-none">
                Klinik Gigi Qiyanu
              </span>
              <span className="text-[11px] font-semibold text-teal-600">
                Smart Dental Clinic
              </span>
            </div>
          </button>

          {/* Tengah: Menu Navigasi Terkelompok Rapi */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-100/90 p-1 rounded-2xl border border-slate-200/70">
            <button
              onClick={() => setView('home')}
              className={\`px-4 py-1.5 rounded-xl text-xs font-bold transition \${
                view === 'home'
                  ? 'bg-white text-teal-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }\`}
            >
              Beranda
            </button>
            <button
              onClick={() => setView('booking')}
              className={\`px-4 py-1.5 rounded-xl text-xs font-bold transition \${
                view === 'booking'
                  ? 'bg-white text-teal-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }\`}
            >
              Periksa Sekarang
            </button>
            <button
              onClick={() => setView('ticket')}
              className={\`px-4 py-1.5 rounded-xl text-xs font-bold transition \${
                view === 'ticket'
                  ? 'bg-white text-teal-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }\`}
            >
              Cek Antrean
            </button>
          </nav>

          {/* Kanan: Login Pasien & Login Staf (Posisi Login Staf Tetap di Kanan Atas) */}
          <div className="flex items-center gap-2.5 shrink-0">
            {patientProfile ? (
              <div className="flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-xl bg-teal-50 border border-teal-200">
                <User className="w-3.5 h-3.5 text-teal-700" />
                <span className="text-xs font-bold text-teal-900 max-w-[100px] truncate">
                  {patientProfile.name}
                </span>
                <button
                  onClick={handlePatientLogout}
                  title="Keluar Akun Pasien"
                  className="p-1 rounded-lg hover:bg-teal-100 text-teal-700"
                >
                  <LogOut className="w-3 h-3" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setView('patient-login')}
                className={\`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 \${
                  view === 'patient-login'
                    ? 'bg-teal-50 border-teal-300 text-teal-800'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }\`}
              >
                <User className="w-3.5 h-3.5 text-teal-600" />
                <span>Login Pasien</span>
              </button>
            )}

            {adminToken ? (
              <button
                onClick={() => setView('admin')}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition"
              >
                Dashboard Admin
              </button>
            ) : (
              <button
                onClick={() => setView('admin-login')}
                className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition"
              >
                Login Staf
              </button>
            )}
          </div>
        </div>

        {/* Sub-Navigasi Mobile Rapi */}
        <div className="flex md:hidden items-center justify-around border-t border-slate-100 bg-slate-50/80 py-1.5 px-2">
          <button
            onClick={() => setView('home')}
            className={\`px-3 py-1 rounded-lg text-xs font-bold \${
              view === 'home' ? 'bg-teal-600 text-white' : 'text-slate-600'
            }\`}
          >
            Beranda
          </button>
          <button
            onClick={() => setView('booking')}
            className={\`px-3 py-1 rounded-lg text-xs font-bold \${
              view === 'booking' ? 'bg-teal-600 text-white' : 'text-slate-600'
            }\`}
          >
            Periksa Sekarang
          </button>
          <button
            onClick={() => setView('ticket')}
            className={\`px-3 py-1 rounded-lg text-xs font-bold \${
              view === 'ticket' ? 'bg-teal-600 text-white' : 'text-slate-600'
            }\`}
          >
            Cek Antrean
          </button>
        </div>
      </header>

      {/* ==================== VIEW 0: HALAMAN PEMBUKAAN (LANDING PAGE) ==================== */}
      {view === 'home' && (
        <main className="flex-1 w-full">
          {/* Hero Section Pembukaan */}
          <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14">
            <div className="rounded-3xl bg-gradient-to-br from-teal-800 via-teal-700 to-cyan-700 text-white p-8 sm:p-12 shadow-xl relative overflow-hidden">
              <div className="grid lg:grid-cols-12 gap-8 items-center relative z-10">
                <div className="lg:col-span-7 space-y-5">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur text-xs font-bold tracking-wide">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    <span>Selamat Datang di Klinik Gigi Qiyanu</span>
                  </div>

                  <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.15]">
                    Senyum Sehat & Percaya Diri Tanpa Antre Lama.
                  </h1>

                  <p className="text-sm sm:text-base text-teal-100 leading-relaxed max-w-xl">
                    Layanan perawatan gigi modern dengan dokter spesialis berpengalaman. Pilih tindakan perawatan, tentukan jadwal kunjungan, dan pantau nomor antrean secara real-time.
                  </p>

                  {/* Tombol Aksi Utama: Periksa Sekarang & Login Pasien */}
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      onClick={() => setView('booking')}
                      className="px-6 py-3.5 rounded-2xl bg-white text-teal-900 hover:bg-teal-50 font-extrabold text-sm flex items-center gap-2 shadow-lg transition"
                    >
                      <HeartPulse className="w-4 h-4 text-teal-600" />
                      <span>Periksa Sekarang</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() =>
                        setView(patientProfile ? 'booking' : 'patient-login')
                      }
                      className="px-6 py-3.5 rounded-2xl bg-teal-950/40 hover:bg-teal-950/60 border border-white/25 text-white font-bold text-sm flex items-center gap-2 transition"
                    >
                      <User className="w-4 h-4" />
                      <span>
                        {patientProfile
                          ? \`Halo, \${patientProfile.name}\`
                          : 'Login Sebagai Pasien'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Kartu Status Antrean Live Klinik */}
                <div className="lg:col-span-5">
                  <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-3xl p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-teal-100">
                        Status Antrean Hari Ini
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[11px] font-bold">
                        ● Klinik Buka
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-center">
                      <div className="p-4 rounded-2xl bg-white/10">
                        <span className="text-[11px] text-teal-100 block">Sedang Diperiksa</span>
                        <span className="text-3xl font-extrabold mt-1 block">
                          {liveQueue.current_serving
                            ? liveQueue.current_serving.queue_number
                            : 'Siap'}
                        </span>
                      </div>
                      <div className="p-4 rounded-2xl bg-white/10">
                        <span className="text-[11px] text-teal-100 block">Antrean Menunggu</span>
                        <span className="text-3xl font-extrabold mt-1 block">
                          {liveQueue.waiting_count}
                        </span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs text-teal-100">
                      <span className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" /> Demak & Semarang
                      </span>
                      <span>09.00 – 21.00 WIB</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Keunggulan & Dokter Kami */}
            <div className="grid md:grid-cols-3 gap-5 mt-10">
              <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
                  <Calendar className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-base">Jadwal Pasti Anti-Bentrok</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Pilih slot jam praktik dokter secara langsung sehingga Anda tidak perlu menunggu berjam-jam di ruang tunggu.
                </p>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2">
                <div className="w-10 h-10 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center">
                  <Award className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-base">Dokter Gigi Spesialis</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ditangani langsung oleh dokter gigi umum, spesialis konservasi estetika, hingga spesialis ortodonti (behel).
                </p>
              </div>

              <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-2">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Clock className="w-5 h-5" />
                </div>
                <h3 className="font-extrabold text-base">Pantau Tiket Real-Time</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Dapatkan tiket antrean digital otomatis dan pantau giliran masuk ruang periksa langsung dari ponsel Anda.
                </p>
              </div>
            </div>

            {/* Preview Layanan Populer */}
            <div className="mt-12 space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    Layanan Perawatan Gigi Unggulan
                  </h2>
                  <p className="text-xs text-slate-500">
                    Transparansi estimasi biaya dan durasi tindakan sebelum pemeriksaan
                  </p>
                </div>
                <button
                  onClick={() => setView('booking')}
                  className="text-xs font-extrabold text-teal-700 hover:text-teal-800 flex items-center gap-1"
                >
                  Lihat Semua & Daftar <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {services.slice(0, 4).map((srv) => (
                  <div
                    key={srv.id}
                    className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col justify-between space-y-4 hover:border-teal-400 transition"
                  >
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-teal-50 text-teal-700">
                        {srv.category}
                      </span>
                      <h3 className="font-bold text-sm text-slate-900">{srv.name}</h3>
                      <p className="text-xs text-slate-500 line-clamp-2">{srv.description}</p>
                    </div>
                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="font-extrabold text-sm text-teal-700">
                        {formatRupiah(srv.price)}
                      </span>
                      <button
                        onClick={() => {
                          if (!selectedServiceIds.includes(srv.id)) {
                            setSelectedServiceIds([...selectedServiceIds, srv.id]);
                          }
                          setView('booking');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold hover:bg-teal-600 transition"
                      >
                        Pilih
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ==================== VIEW 1: LOGIN SEBAGAI PASIEN ==================== */}
      {view === 'patient-login' && (
        <main className="max-w-md mx-auto px-4 py-12 flex-1 w-full">
          <form
            onSubmit={handlePatientLoginSubmit}
            className="bg-white p-7 rounded-3xl border border-slate-200 shadow-sm space-y-5"
          >
            <div className="w-12 h-12 rounded-2xl bg-teal-600 text-white flex items-center justify-center">
              <User className="w-6 h-6" />
            </div>
            <div>
              <h2 className="font-extrabold text-xl text-slate-900">Login Sebagai Pasien</h2>
              <p className="text-xs text-slate-500 mt-1">
                Masuk dengan Nama & Nomor WhatsApp Anda untuk mempermudah reservasi jadwal dan melihat tiket antrean aktif.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nama Lengkap Pasien *
              </label>
              <input
                type="text"
                required
                value={pLoginName}
                onChange={(e) => setPLoginName(e.target.value)}
                placeholder="Contoh: Budi Santoso"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nomor WhatsApp *
                </label>
                <input
                  type="tel"
                  required
                  value={pLoginPhone}
                  onChange={(e) => setPLoginPhone(e.target.value)}
                  placeholder="081234567890"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Usia</label>
                <input
                  type="number"
                  value={pLoginAge}
                  onChange={(e) => setPLoginAge(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-extrabold transition shadow-sm"
            >
              Masuk & Lanjut Reservasi →
            </button>

            <button
              type="button"
              onClick={() => setView('booking')}
              className="w-full py-2 text-xs font-bold text-slate-500 hover:text-slate-800"
            >
              Atau daftar langsung tanpa login
            </button>
          </form>
        </main>
      )}

      {/* ==================== VIEW 2: PERIKSA SEKARANG (BOOKING TERSTRUKTUR) ==================== */}
      {view === 'booking' && (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
          {/* Header Halaman Booking yang Rapi */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-extrabold text-slate-900">
                Formulir Reservasi Perawatan Gigi
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Lengkapi 3 langkah di bawah ini untuk mendapatkan nomor antrean digital Anda.
              </p>
            </div>
            <div className="flex items-center gap-3 bg-teal-50 border border-teal-200 px-4 py-2 rounded-xl">
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase text-teal-700 block">
                  Antrean Berjalan
                </span>
                <span className="text-sm font-extrabold text-teal-900">
                  {liveQueue.current_serving ? liveQueue.current_serving.queue_number : 'Siap'} (
                  {liveQueue.waiting_count} menunggu)
                </span>
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-start">
            {/* Kolom Kiri (7 Kolom): Katalog Layanan Gigi Terkategori */}
            <div className="lg:col-span-7 bg-white p-6 rounded-3xl border border-slate-200 space-y-5">
              <div className="border-b border-slate-100 pb-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-teal-600">
                    Langkah 1 dari 3
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    {selectedServiceIds.length} tindakan dipilih
                  </span>
                </div>
                <h2 className="font-extrabold text-lg text-slate-900">
                  Pilih Layanan Perawatan Gigi
                </h2>

                {/* Filter Kategori Rapi */}
                <div className="flex flex-wrap gap-2 pt-1">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={\`px-3.5 py-1.5 rounded-xl text-xs font-bold transition \${
                        selectedCategory === cat
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }\`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {filteredServices.map((srv) => {
                  const checked = selectedServiceIds.includes(srv.id);
                  return (
                    <div
                      key={srv.id}
                      onClick={() => srv.is_available && toggleService(srv.id)}
                      className={\`p-4 rounded-2xl border-2 cursor-pointer transition flex items-start justify-between gap-4 \${
                        checked
                          ? 'border-teal-600 bg-teal-50/50'
                          : 'border-slate-100 bg-slate-50/50 hover:border-slate-300 hover:bg-white'
                      }\`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                            {srv.category}
                          </span>
                          <span className="text-[11px] text-slate-500 flex items-center gap-1">
                            <Clock className="w-3 h-3" /> {srv.duration_minutes} menit
                          </span>
                        </div>
                        <h3 className="font-bold text-sm text-slate-900">{srv.name}</h3>
                        <p className="text-xs text-slate-500">{srv.description}</p>
                        <p className="text-sm font-extrabold text-teal-700 pt-1">
                          {formatRupiah(srv.price)}
                        </p>
                      </div>

                      <div
                        className={\`w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 mt-1 \${
                          checked
                            ? 'bg-teal-600 border-teal-600 text-white'
                            : 'border-slate-300 bg-white'
                        }\`}
                      >
                        {checked && <CheckCircle2 className="w-4 h-4" />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Kolom Kanan (5 Kolom): Terpisah Rapi Jadi 2 Kartu (Jadwal Dokter & Biodata Pasien) */}
            <form onSubmit={handleBookAppointment} className="lg:col-span-5 space-y-6">
              {/* Kartu Langkah 2: Pilih Dokter & Jadwal */}
              <div className="bg-white p-6 rounded-3xl border border-slate-200 space-y-4">
                <div className="border-b border-slate-100 pb-3">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-teal-600">
                    Langkah 2 dari 3
                  </span>
                  <h2 className="font-extrabold text-lg text-slate-900 mt-0.5">
                    Pilih Dokter & Jam Praktik
                  </h2>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Dokter Gigi Pemeriksa
                  </label>
                  <div className="space-y-2">
                    {doctors.map((doc) => (
                      <button
                        type="button"
                        key={doc.id}
                        onClick={() => setSelectedDoctorId(doc.id)}
                        className={\`w-full p-2.5 rounded-xl border text-left flex items-center gap-3 transition \${
                          selectedDoctorId === doc.id
                            ? 'border-teal-600 bg-teal-50/60'
                            : 'border-slate-200 hover:bg-slate-50'
                        }\`}
                      >
                        <img
                          src={doc.photo_url}
                          alt={doc.name}
                          className="w-10 h-10 rounded-full object-cover bg-slate-100"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">{doc.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">{doc.specialization}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tanggal Kunjungan
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().split('T')[0]}
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Slot Jam Tersedia
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {slots.map((s) => (
                      <button
                        type="button"
                        key={s.time}
                        disabled={!s.available}
                        onClick={() => setSelectedSlot(s.time)}
                        className={\`py-2 rounded-xl text-xs font-bold border transition \${
                          !s.available
                            ? 'bg-slate-100 border-slate-200 text-slate-400 line-through cursor-not-allowed'
                            : selectedSlot === s.time
                            ? 'bg-teal-600 border-teal-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-teal-500'
                        }\`}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Kartu Langkah 3: Data Diri Pasien & Konfirmasi */}
              <div className="bg-white p-6 rounded-3xl border border-slate-200 space-y-4">
                <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                  <div>
                    <span className="text-xs font-extrabold uppercase tracking-wider text-teal-600">
                      Langkah 3 dari 3
                    </span>
                    <h2 className="font-extrabold text-lg text-slate-900 mt-0.5">
                      Biodata & Konfirmasi
                    </h2>
                  </div>
                  {!patientProfile && (
                    <button
                      type="button"
                      onClick={() => setView('patient-login')}
                      className="text-[11px] font-bold text-teal-700 underline"
                    >
                      Isi via Login Pasien
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Lengkap *
                    </label>
                    <input
                      type="text"
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="Contoh: Siti Rahmawati"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Usia</label>
                    <input
                      type="number"
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nomor WhatsApp *
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="0812xxxxxxxx"
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Keluhan Singkat
                  </label>
                  <textarea
                    rows={2}
                    value={complaintNotes}
                    onChange={(e) => setComplaintNotes(e.target.value)}
                    placeholder="Contoh: Gigi geraham bawah ngilu..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                {bookingError && (
                  <p className="p-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
                    {bookingError}
                  </p>
                )}

                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>
                      {selectedServicesObj.length} Layanan ({totalEstimatedDuration} mnt)
                    </span>
                    <span className="font-extrabold text-base text-slate-900">
                      {formatRupiah(totalEstimatedPrice)}
                    </span>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-bold transition shadow-sm"
                  >
                    {submitting ? 'Memproses Jadwal...' : 'Konfirmasi Daftar Periksa →'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </main>
      )}

      {/* ==================== VIEW 3: TIKET ANTREAN PASIEN ==================== */}
      {view === 'ticket' && (
        <main className="max-w-lg mx-auto px-4 py-10 space-y-6 flex-1 w-full">
          <form onSubmit={handleLookupTicket} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={lookupCode}
                onChange={(e) => setLookupCode(e.target.value)}
                placeholder="Masukkan Kode Booking (KGQ-XXXX) atau No. WA"
                className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Cari Tiket
            </button>
          </form>

          {bookingError && (
            <p className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">
              {bookingError}
            </p>
          )}

          {activeTicket ? (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-md space-y-5">
              <div className="flex items-center justify-between border-b border-dashed border-slate-200 pb-4">
                <div>
                  <span className="text-[11px] font-bold uppercase text-teal-600">
                    Tiket Antrean Digital
                  </span>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {activeTicket.booking_code}
                  </h2>
                </div>
                <div className="px-4 py-2 rounded-2xl bg-teal-600 text-white text-center">
                  <span className="text-[10px] uppercase block">No. Antrean</span>
                  <span className="text-xl font-extrabold">{activeTicket.queue_number}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600">Status Saat Ini</span>
                <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-800">
                  {activeTicket.status === 'PENDING' && 'Menunggu Konfirmasi Admin'}
                  {activeTicket.status === 'CONFIRMED' && 'Dikonfirmasi — Siap Periksa'}
                  {activeTicket.status === 'IN_PROGRESS' && 'Giliran Anda — Masuk Ruang Dokter'}
                  {activeTicket.status === 'COMPLETED' && 'Pemeriksaan Selesai ✓'}
                  {activeTicket.status === 'CANCELLED' && 'Dibatalkan'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Pasien</span>
                  <span className="font-bold">
                    {activeTicket.patient_name} ({activeTicket.patient_age} th)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Dokter</span>
                  <span className="font-bold">{activeTicket.doctor?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Jadwal Periksa</span>
                  <span className="font-bold">
                    {activeTicket.appointment_date} • Pukul {activeTicket.time_slot}
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-3 space-y-1.5">
                <span className="text-xs font-bold text-slate-700 block">Rincian Layanan:</span>
                {activeTicket.services?.map((item) => (
                  <div key={item.id} className="flex justify-between text-xs">
                    <span>• {item.service?.name}</span>
                    <span className="font-bold">{formatRupiah(item.price_snapshot)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-sm font-extrabold pt-2 border-t border-slate-100">
                  <span>Total Estimasi</span>
                  <span className="text-teal-700">{formatRupiah(activeTicket.total_price)}</span>
                </div>
              </div>

              {activeTicket.doctor_notes && (
                <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs">
                  <strong className="text-teal-900 block mb-0.5">Catatan Dokter:</strong>
                  <p className="text-teal-800">{activeTicket.doctor_notes}</p>
                </div>
              )}

              <button
                onClick={() => window.print()}
                className="w-full py-2.5 rounded-xl border border-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-slate-50"
              >
                <Printer className="w-4 h-4" /> Cetak / Simpan Tiket PDF
              </button>
            </div>
          ) : (
            <div className="p-10 bg-white rounded-3xl border border-slate-200 text-center text-xs text-slate-500">
              Masukkan kode booking (contoh: <strong>KGQ-2026-001</strong>) di atas untuk melihat status antrean secara live.
            </div>
          )}
        </main>
      )}

      {/* ==================== VIEW 4: ADMIN LOGIN ==================== */}
      {view === 'admin-login' && (
        <main className="max-w-sm mx-auto px-4 py-14 flex-1 w-full">
          <form
            onSubmit={handleAdminLogin}
            className="bg-white p-7 rounded-3xl border border-slate-200 shadow-sm space-y-4"
          >
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-lg">Login Staf & Admin Klinik</h2>
              <p className="text-xs text-slate-500">
                Masuk untuk menerima pendaftaran pasien dan mengatur antrean.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            {loginError && <p className="text-xs text-rose-600 font-semibold">{loginError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
            >
              Masuk Dashboard
            </button>
          </form>
        </main>
      )}

      {/* ==================== VIEW 5: ADMIN DASHBOARD ==================== */}
      {view === 'admin' && adminToken && (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
          {adminBanner && (
            <div className="p-3.5 rounded-2xl bg-teal-600 text-white text-xs font-bold flex items-center gap-2 shadow">
              <BellRing className="w-4 h-4" />
              <span>{adminBanner}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2 bg-white p-1 rounded-xl border border-slate-200">
              <button
                onClick={() => setAdminTab('queue')}
                className={\`px-4 py-1.5 rounded-lg text-xs font-bold \${
                  adminTab === 'queue' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }\`}
              >
                Antrean & Reservasi ({adminAppointments.length})
              </button>
              <button
                onClick={() => setAdminTab('services')}
                className={\`px-4 py-1.5 rounded-lg text-xs font-bold \${
                  adminTab === 'services' ? 'bg-slate-900 text-white' : 'text-slate-600'
                }\`}
              >
                Kelola Layanan Gigi ({services.length})
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={exportExcel}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
              </button>
              <button
                onClick={handleLogout}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" /> Keluar
              </button>
            </div>
          </div>

          {adminTab === 'queue' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {['ALL', 'PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'].map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={\`px-3 py-1.5 rounded-full text-xs font-bold \${
                      statusFilter === st
                        ? 'bg-teal-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }\`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                {adminAppointments.map((app) => (
                  <div
                    key={app.id}
                    className="bg-white p-5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold">
                          {app.queue_number} • {app.booking_code}
                        </span>
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-teal-50 text-teal-700">
                          {app.status}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-extrabold text-sm">{app.patient_name}</h3>
                        <p className="text-xs text-slate-500">
                          WA: {app.patient_phone} • {app.appointment_date} ({app.time_slot})
                        </p>
                        <p className="text-[11px] text-teal-700 font-semibold mt-0.5">
                          {app.doctor?.name}
                        </p>
                      </div>

                      {app.complaint_notes && (
                        <p className="text-[11px] bg-amber-50 text-amber-900 p-2 rounded-lg">
                          Keluhan: {app.complaint_notes}
                        </p>
                      )}

                      <div className="text-xs space-y-1 pt-1">
                        {app.services?.map((s) => (
                          <div key={s.id} className="flex justify-between text-slate-700">
                            <span>• {s.service?.name}</span>
                            <span className="font-bold">{formatRupiah(s.price_snapshot)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="flex justify-between text-xs font-extrabold">
                        <span>Total ({app.payment_status})</span>
                        <span>{formatRupiah(app.total_price)}</span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {app.status === 'PENDING' && (
                          <>
                            <button
                              onClick={() => updateAppointmentStatus(app.id, { status: 'CONFIRMED' })}
                              className="flex-1 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                            >
                              <UserCheck className="w-3.5 h-3.5" /> Terima Jadwal
                            </button>
                            <button
                              onClick={() => updateAppointmentStatus(app.id, { status: 'CANCELLED' })}
                              className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 text-xs font-bold"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}

                        {app.status === 'CONFIRMED' && (
                          <button
                            onClick={() =>
                              updateAppointmentStatus(app.id, { status: 'IN_PROGRESS' })
                            }
                            className="w-full py-2 rounded-xl bg-amber-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <Play className="w-3.5 h-3.5" /> Panggil Masuk Ruang Periksa
                          </button>
                        )}

                        {app.status === 'IN_PROGRESS' && (
                          <button
                            onClick={() => {
                              setCompletingApp(app);
                              setDoctorNotesInput(app.doctor_notes || '');
                            }}
                            className="w-full py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Selesaikan & Lunas
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {adminTab === 'services' && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleAddService}
                className="lg:col-span-4 bg-white p-5 rounded-2xl border border-slate-200 space-y-3 h-fit"
              >
                <h3 className="font-extrabold text-sm">Tambah Layanan Gigi</h3>
                <input
                  type="text"
                  required
                  value={srvName}
                  onChange={(e) => setSrvName(e.target.value)}
                  placeholder="Nama Tindakan Gigi"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={srvCategory}
                    onChange={(e) => setSrvCategory(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="Pencegahan">Pencegahan</option>
                    <option value="Tambal">Tambal</option>
                    <option value="Cabut">Cabut</option>
                    <option value="Estetika">Estetika</option>
                  </select>
                  <input
                    type="number"
                    required
                    value={srvDuration}
                    onChange={(e) => setSrvDuration(e.target.value)}
                    placeholder="Durasi (menit)"
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                </div>
                <input
                  type="number"
                  required
                  value={srvPrice}
                  onChange={(e) => setSrvPrice(e.target.value)}
                  placeholder="Tarif (Rp)"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <input
                  type="text"
                  value={srvDesc}
                  onChange={(e) => setSrvDesc(e.target.value)}
                  placeholder="Deskripsi singkat"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-teal-600 text-white text-xs font-bold flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4" /> Simpan Layanan
                </button>
              </form>

              <div className="lg:col-span-8 space-y-2.5">
                {services.map((s) => (
                  <div
                    key={s.id}
                    className="bg-white p-4 rounded-2xl border border-slate-200 flex items-center justify-between"
                  >
                    <div>
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-slate-100">
                        {s.category} • {s.duration_minutes} mnt
                      </span>
                      <h4 className="font-bold text-sm mt-1">{s.name}</h4>
                      <p className="text-xs font-extrabold text-teal-700">
                        {formatRupiah(s.price)}
                      </p>
                    </div>
                    <button
                      onClick={() => handleDeleteService(s.id)}
                      className="p-2 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      )}

      {/* MODAL SELESAIKAN PEMERIKSAAN */}
      {completingApp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="font-extrabold text-base">
              Selesaikan Pemeriksaan — {completingApp.patient_name}
            </h3>
            <textarea
              rows={3}
              value={doctorNotesInput}
              onChange={(e) => setDoctorNotesInput(e.target.value)}
              placeholder="Catatan hasil pemeriksaan dokter & saran kontrol..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setCompletingApp(null)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold"
              >
                Batal
              </button>
              <button
                onClick={async () => {
                  await updateAppointmentStatus(completingApp.id, {
                    status: 'COMPLETED',
                    payment_status: 'PAID',
                    doctor_notes: doctorNotesInput,
                  });
                  setCompletingApp(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Simpan & Tandai Lunas
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
        Built by <strong>Muhammad Qiyanu Fikkiya</strong> • Klinik Gigi Qiyanu (React + TypeScript + Python FastAPI + MySQL)
      </footer>
    </div>
  );
}
`,
};

for (const [relPath, content] of Object.entries(files)) {
  const fullPath = path.join(process.cwd(), relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
  console.log('✅ Created:', relPath);
}

console.log('\n🎉 Seluruh proyek Klinik Gigi Qiyanu (Python FastAPI + MySQL Laragon & Frontend React) berhasil dibuat!');