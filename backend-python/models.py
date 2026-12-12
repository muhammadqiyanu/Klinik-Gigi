from datetime import datetime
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
    patient_phone = Column(String(30), index=True, nullable=False)
    patient_age = Column(Integer, default=25)
    complaint_notes = Column(Text, default="")
    doctor_id = Column(Integer, ForeignKey("doctors.id"), nullable=False)
    doctor = relationship("Doctor")
    appointment_date = Column(String(20), index=True, nullable=False)
    time_slot = Column(String(15), nullable=False)
    status = Column(String(30), default="PENDING")
    payment_method = Column(String(20), default="CLINIC", nullable=False)
    payment_status = Column(String(20), default="UNPAID")
    doctor_notes = Column(Text, default="")
    total_price = Column(Float, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    services = relationship(
        "AppointmentService",
        back_populates="appointment",
        cascade="all, delete-orphan",
    )


class AppointmentService(Base):
    __tablename__ = "appointment_services"
    id = Column(Integer, primary_key=True, index=True)
    appointment_id = Column(Integer, ForeignKey("appointments.id"), nullable=False)
    service_id = Column(Integer, ForeignKey("services.id"), nullable=False)
    service = relationship("Service")
    price_snapshot = Column(Float, nullable=False)
    appointment = relationship("Appointment", back_populates="services")