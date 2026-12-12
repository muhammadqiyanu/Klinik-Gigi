from datetime import datetime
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
