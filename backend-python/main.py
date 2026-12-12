import asyncio
import json
import os
import re
from datetime import datetime, timedelta
from typing import Dict, List, Optional

import jwt
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from passlib.context import CryptContext
from pydantic import BaseModel
from sqlalchemy import inspect, or_, text
from sqlalchemy.orm import Session, joinedload

from database import Base, SessionLocal, engine, get_db
from models import Appointment, AppointmentService, Doctor, Service, User
from seed import seed_initial_data

load_dotenv()

JWT_SECRET = os.getenv("JWT_SECRET", "klinik_gigi_qiyanu_super_secret_jwt_key_2026")
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

Base.metadata.create_all(bind=engine)


def ensure_payment_method_column():
    inspector = inspect(engine)
    columns = [col["name"] for col in inspector.get_columns("appointments")]
    if "payment_method" not in columns:
        with engine.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE appointments "
                    "ADD COLUMN payment_method VARCHAR(20) NOT NULL DEFAULT 'CLINIC' AFTER status"
                )
            )
            conn.execute(
                text(
                    "UPDATE appointments "
                    "SET payment_method = 'QRIS' "
                    "WHERE complaint_notes LIKE '%QRIS Online%'"
                )
            )


ensure_payment_method_column()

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

ALL_PRACTICE_SLOTS = ["09:00", "10:00", "11:00", "13:30", "15:00", "16:30", "18:30", "20:00"]
sse_clients: List[asyncio.Queue] = []


async def broadcast_event(event_type: str, payload: dict):
    message = json.dumps({"type": event_type, "payload": payload})
    for queue in list(sse_clients):
        await queue.put(message)


def clean_complaint_text(raw_notes: Optional[str]) -> str:
    if not raw_notes:
        return ""
    cleaned = re.sub(r"\[Metode Bayar:\s*[^\]]+\]", "", raw_notes, flags=re.IGNORECASE)
    return cleaned.strip()


def generate_unique_booking_and_queue(db: Session, appointment_date: str):
    try:
        date_tag = datetime.strptime(appointment_date, "%Y-%m-%d").strftime("%m%d")
    except ValueError:
        date_tag = datetime.now().strftime("%m%d")

    seq = (
        db.query(Appointment)
        .filter(Appointment.appointment_date == appointment_date)
        .count()
        + 1
    )
    while True:
        candidate_code = f"KGQ-{date_tag}-{seq:03d}"
        exists = (
            db.query(Appointment.id)
            .filter(Appointment.booking_code == candidate_code)
            .first()
        )
        if not exists:
            return candidate_code, f"A-{seq:02d}"
        seq += 1


def validate_can_patient_modify(app_data: Appointment):
    if app_data.status not in ("PENDING", "CONFIRMED"):
        raise HTTPException(
            status_code=400,
            detail="Jadwal hanya dapat diubah atau dibatalkan saat status Menunggu Konfirmasi atau Dikonfirmasi.",
        )
    try:
        scheduled_dt = datetime.strptime(
            f"{app_data.appointment_date} {app_data.time_slot}", "%Y-%m-%d %H:%M"
        )
        if scheduled_dt - datetime.now() < timedelta(hours=2):
            raise HTTPException(
                status_code=400,
                detail="Perubahan atau pembatalan mandiri maksimal dilakukan 2 jam sebelum jam praktik.",
            )
    except ValueError:
        pass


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
    payment_method: str = "CLINIC"
    payment_status: str = "UNPAID"


class RescheduleRequest(BaseModel):
    appointment_date: str
    time_slot: str
    patient_phone: str
    doctor_id: Optional[int] = None


class CancelAppointmentRequest(BaseModel):
    patient_phone: str


class UpdateStatusRequest(BaseModel):
    status: Optional[str] = None
    payment_status: Optional[str] = None
    payment_method: Optional[str] = None
    doctor_notes: Optional[str] = None


class ServiceUpsertRequest(BaseModel):
    name: str
    category: str
    duration_minutes: int
    price: float
    description: str = ""
    is_available: bool = True


class DoctorStatusRequest(BaseModel):
    is_active: bool


def require_admin(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Unauthorized: Token tidak ditemukan")
    token = authorization.replace("Bearer ", "").strip()
    try:
        return jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except Exception:
        raise HTTPException(status_code=401, detail="Token tidak valid atau kadaluarsa")


def serialize_appointment(a: Appointment, visit_count: int = 1):
    normalized_method = "QRIS" if (a.payment_method or "").upper() == "QRIS" else "CLINIC"
    return {
        "id": a.id,
        "booking_code": a.booking_code,
        "queue_number": a.queue_number,
        "patient_name": a.patient_name,
        "patient_phone": a.patient_phone,
        "patient_age": a.patient_age,
        "complaint_notes": clean_complaint_text(a.complaint_notes),
        "doctor_id": a.doctor_id,
        "doctor": {
            "id": a.doctor.id,
            "name": a.doctor.name,
            "specialization": a.doctor.specialization,
            "photo_url": a.doctor.photo_url,
            "is_active": a.doctor.is_active,
        }
        if a.doctor
        else None,
        "appointment_date": a.appointment_date,
        "time_slot": a.time_slot,
        "status": a.status,
        "payment_method": normalized_method,
        "payment_status": a.payment_status,
        "doctor_notes": a.doctor_notes or "",
        "total_price": a.total_price,
        "visit_count": visit_count,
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
                }
                if item.service
                else None,
            }
            for item in (a.services or [])
        ],
    }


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
def get_doctors(include_inactive: bool = False, db: Session = Depends(get_db)):
    query = db.query(Doctor).order_by(Doctor.id.asc())
    if not include_inactive:
        query = query.filter(Doctor.is_active == True)
    return query.all()


@app.get("/api/slots")
def get_slots(doctor_id: int, date: str, db: Session = Depends(get_db)):
    doctor = db.query(Doctor).filter(Doctor.id == doctor_id).first()
    if not doctor or not doctor.is_active:
        return [{"time": slot, "available": False} for slot in ALL_PRACTICE_SLOTS]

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
    return [{"time": slot, "available": slot not in booked_set} for slot in ALL_PRACTICE_SLOTS]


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
            yield f"data: {json.dumps({'type': 'CONNECTED'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            if queue in sse_clients:
                sse_clients.remove(queue)

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.post("/api/appointments", status_code=201)
async def create_appointment(req: CreateAppointmentRequest, db: Session = Depends(get_db)):
    if not req.patient_name.strip() or not req.patient_phone.strip() or not req.service_ids:
        raise HTTPException(
            status_code=400,
            detail="Lengkapi nama pasien, nomor WhatsApp, dan minimal 1 layanan",
        )

    doctor = db.query(Doctor).filter(Doctor.id == req.doctor_id).first()
    if not doctor or not doctor.is_active:
        raise HTTPException(
            status_code=400,
            detail="Dokter yang dipilih sedang cuti atau tidak membuka praktik.",
        )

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
        raise HTTPException(
            status_code=409,
            detail="Jam praktik dokter tersebut baru saja dipesan pasien lain. Silakan pilih jam lain.",
        )

    selected_services = db.query(Service).filter(Service.id.in_(req.service_ids)).all()
    if not selected_services:
        raise HTTPException(status_code=400, detail="Layanan tidak valid")

    method = "QRIS" if req.payment_method.upper() == "QRIS" else "CLINIC"
    # Pembayaran di kasir klinik tetap UNPAID sampai diverifikasi staf di meja kasir.
    initial_payment_status = (
        "PAID"
        if method == "QRIS" and (req.payment_status or "").upper() == "PAID"
        else "UNPAID"
    )
    total_price = sum(s.price for s in selected_services)
    booking_code, queue_num = generate_unique_booking_and_queue(db, req.appointment_date)

    new_app = Appointment(
        booking_code=booking_code,
        queue_number=queue_num,
        patient_name=req.patient_name.strip(),
        patient_phone=req.patient_phone.strip(),
        patient_age=req.patient_age,
        complaint_notes=clean_complaint_text(req.complaint_notes),
        doctor_id=req.doctor_id,
        appointment_date=req.appointment_date,
        time_slot=req.time_slot,
        status="PENDING",
        payment_method=method,
        payment_status=initial_payment_status,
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
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(Appointment.id == new_app.id)
        .first()
    )
    visit_count = (
        db.query(Appointment)
        .filter(
            Appointment.patient_phone == new_app.patient_phone,
            Appointment.status != "CANCELLED",
        )
        .count()
    )
    serialized = serialize_appointment(full_app, visit_count=visit_count)
    await broadcast_event("NEW_APPOINTMENT", serialized)
    return serialized


@app.get("/api/appointments/history/{phone}")
def get_patient_history(phone: str, db: Session = Depends(get_db)):
    items = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(Appointment.patient_phone == phone.strip())
        .order_by(Appointment.appointment_date.desc(), Appointment.created_at.desc())
        .all()
    )
    total_valid = sum(1 for item in items if item.status != "CANCELLED")
    return [serialize_appointment(item, visit_count=total_valid) for item in items]


@app.patch("/api/appointments/{code}/reschedule")
async def reschedule_appointment(
    code: str, req: RescheduleRequest, db: Session = Depends(get_db)
):
    app_data = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(Appointment.booking_code == code)
        .first()
    )
    if not app_data:
        raise HTTPException(status_code=404, detail="Kode booking tidak ditemukan")

    if app_data.patient_phone.strip() != req.patient_phone.strip():
        raise HTTPException(
            status_code=403,
            detail="Nomor WhatsApp tidak sesuai dengan pemilik reservasi ini.",
        )

    validate_can_patient_modify(app_data)

    target_doctor_id = req.doctor_id or app_data.doctor_id
    doctor = db.query(Doctor).filter(Doctor.id == target_doctor_id).first()
    if not doctor or not doctor.is_active:
        raise HTTPException(
            status_code=400, detail="Dokter tujuan sedang cuti atau tidak tersedia."
        )

    conflict = (
        db.query(Appointment)
        .filter(
            Appointment.id != app_data.id,
            Appointment.doctor_id == target_doctor_id,
            Appointment.appointment_date == req.appointment_date,
            Appointment.time_slot == req.time_slot,
            Appointment.status != "CANCELLED",
        )
        .first()
    )
    if conflict:
        raise HTTPException(
            status_code=409,
            detail="Slot jam tujuan sudah terisi. Silakan pilih jam lain.",
        )

    # Hitung ulang nomor antrean harian bila pasien pindah ke tanggal periksa berbeda.
    if req.appointment_date != app_data.appointment_date:
        _, next_queue_num = generate_unique_booking_and_queue(db, req.appointment_date)
        app_data.queue_number = next_queue_num

    app_data.doctor_id = target_doctor_id
    app_data.appointment_date = req.appointment_date
    app_data.time_slot = req.time_slot
    app_data.status = "PENDING"
    db.commit()
    db.refresh(app_data)

    serialized = serialize_appointment(app_data)
    await broadcast_event("STATUS_UPDATED", serialized)
    return serialized


@app.patch("/api/appointments/{code}/cancel")
async def cancel_appointment_by_patient(
    code: str, req: CancelAppointmentRequest, db: Session = Depends(get_db)
):
    app_data = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(Appointment.booking_code == code)
        .first()
    )
    if not app_data:
        raise HTTPException(status_code=404, detail="Kode booking tidak ditemukan")

    if app_data.patient_phone.strip() != req.patient_phone.strip():
        raise HTTPException(
            status_code=403,
            detail="Nomor WhatsApp tidak sesuai dengan pemilik reservasi ini.",
        )

    validate_can_patient_modify(app_data)

    app_data.status = "CANCELLED"
    db.commit()
    db.refresh(app_data)

    serialized = serialize_appointment(app_data)
    await broadcast_event("STATUS_UPDATED", serialized)
    return serialized


@app.get("/api/appointments/{code}")
def get_appointment_by_code(code: str, db: Session = Depends(get_db)):
    app_data = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(or_(Appointment.booking_code == code, Appointment.patient_phone == code))
        .order_by(Appointment.created_at.desc())
        .first()
    )
    if not app_data:
        raise HTTPException(
            status_code=404, detail="Kode booking atau nomor WhatsApp tidak ditemukan"
        )
    visit_count = (
        db.query(Appointment)
        .filter(
            Appointment.patient_phone == app_data.patient_phone,
            Appointment.status != "CANCELLED",
        )
        .count()
    )
    return serialize_appointment(app_data, visit_count=visit_count)


@app.get("/api/admin/appointments")
def admin_get_appointments(
    status: Optional[str] = None,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    query = db.query(Appointment).options(
        joinedload(Appointment.doctor),
        joinedload(Appointment.services).joinedload(AppointmentService.service),
    )
    if status and status != "ALL":
        query = query.filter(Appointment.status == status)
    items = query.order_by(Appointment.created_at.desc()).all()

    phone_counts: Dict[str, int] = {}
    all_valid = (
        db.query(Appointment.patient_phone)
        .filter(Appointment.status != "CANCELLED")
        .all()
    )
    for (phone,) in all_valid:
        phone_counts[phone] = phone_counts.get(phone, 0) + 1

    return [
        serialize_appointment(a, visit_count=phone_counts.get(a.patient_phone, 1))
        for a in items
    ]


@app.patch("/api/admin/appointments/{app_id}/status")
async def admin_update_status(
    app_id: int,
    req: UpdateStatusRequest,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    app_data = (
        db.query(Appointment)
        .options(
            joinedload(Appointment.doctor),
            joinedload(Appointment.services).joinedload(AppointmentService.service),
        )
        .filter(Appointment.id == app_id)
        .first()
    )
    if not app_data:
        raise HTTPException(status_code=404, detail="Reservasi tidak ditemukan")

    if req.status:
        app_data.status = req.status
    if req.payment_status:
        app_data.payment_status = req.payment_status
    if req.payment_method:
        app_data.payment_method = (
            "QRIS" if req.payment_method.upper() == "QRIS" else "CLINIC"
        )
    if req.doctor_notes is not None:
        app_data.doctor_notes = req.doctor_notes

    db.commit()
    db.refresh(app_data)
    serialized = serialize_appointment(app_data)
    await broadcast_event("STATUS_UPDATED", serialized)
    return serialized


@app.post("/api/admin/services", status_code=201)
def admin_create_service(
    req: ServiceUpsertRequest,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    srv = Service(**req.model_dump())
    db.add(srv)
    db.commit()
    db.refresh(srv)
    return srv


@app.put("/api/admin/services/{srv_id}")
def admin_update_service(
    srv_id: int,
    req: ServiceUpsertRequest,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    srv = db.query(Service).filter(Service.id == srv_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Layanan tidak ditemukan")
    for k, v in req.model_dump().items():
        setattr(srv, k, v)
    db.commit()
    db.refresh(srv)
    return srv


@app.delete("/api/admin/services/{srv_id}")
def admin_delete_service(
    srv_id: int,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    srv = db.query(Service).filter(Service.id == srv_id).first()
    if not srv:
        raise HTTPException(status_code=404, detail="Layanan tidak ditemukan")
    db.delete(srv)
    db.commit()
    return {"deleted": True}


@app.get("/api/admin/doctors")
def admin_get_doctors(db: Session = Depends(get_db), _=Depends(require_admin)):
    return db.query(Doctor).order_by(Doctor.id.asc()).all()


@app.patch("/api/admin/doctors/{doc_id}")
async def admin_update_doctor_status(
    doc_id: int,
    req: DoctorStatusRequest,
    db: Session = Depends(get_db),
    _=Depends(require_admin),
):
    doc = db.query(Doctor).filter(Doctor.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Dokter tidak ditemukan")
    doc.is_active = req.is_active
    db.commit()
    db.refresh(doc)
    await broadcast_event("DOCTOR_UPDATED", {"id": doc.id, "is_active": doc.is_active})
    return doc
from pathlib import Path
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend-react" / "dist"
if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=assets_dir), name="assets")

    @app.get("/{full_path:path}")
    def serve_frontend(full_path: str):
        if full_path.startswith("api"):
            raise HTTPException(status_code=404, detail="Endpoint API tidak ditemukan")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")

if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8080"))
    print(f"Klinik Gigi Qiyanu Python FastAPI + MySQL berjalan di http://localhost:{port}")
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)