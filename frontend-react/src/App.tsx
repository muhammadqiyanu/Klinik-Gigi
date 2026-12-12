import React, { useEffect, useState } from 'react';
import {
  Stethoscope,
  Calendar,
  Clock,
  CheckCircle2,
  UserCheck,
  Search,
  ShieldCheck,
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
  Phone,
  Wallet,
  QrCode,
  CreditCard,
  LayoutDashboard,
  ClipboardList,
  Layers,
  Pencil,
  MessageCircle,
  History,
  CalendarClock,
} from 'lucide-react';

const rawApiBase = (
  import.meta as unknown as { env?: Record<string, string | undefined> }
).env?.VITE_API_BASE_URL;
const API_BASE = (
  rawApiBase && rawApiBase.trim()
    ? rawApiBase.trim()
    : 'http://localhost:8080/api'
).replace(/\/+$/, '');
const CLINIC_NAME = 'Klinik Gigi Qiyanu';
const CLINIC_RECEPTIONIST_WA = '6289512355553';

type PaymentMethodCode = 'CLINIC' | 'QRIS';

interface Doctor {
  id: number;
  name: string;
  specialization: string;
  photo_url: string;
  is_active: boolean;
}

interface DentalService {
  id: number;
  name: string;
  category: string;
  duration_minutes: number;
  price: number;
  description: string;
  is_available: boolean;
}

interface Appointment {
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
  payment_method: PaymentMethodCode;
  payment_status: 'UNPAID' | 'PAID';
  doctor_notes: string;
  total_price: number;
  visit_count?: number;
  services?: { id: number; service_id: number; price_snapshot: number; service?: DentalService }[];
}

interface PatientProfile {
  name: string;
  phone: string;
  age: string;
}

class ApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function getReadableErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof TypeError) {
    return 'Tidak dapat terhubung ke server backend. Pastikan server API aktif.';
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
  }).format(amount);
}

function resolvePaymentMethodCode(
  app: Pick<Appointment, 'payment_method' | 'complaint_notes'>
): PaymentMethodCode {
  if (app.payment_method === 'QRIS') return 'QRIS';
  if ((app.complaint_notes || '').includes('QRIS Online')) return 'QRIS';
  return 'CLINIC';
}

function getPaymentMethodLabel(
  app: Pick<Appointment, 'payment_method' | 'complaint_notes'>
): string {
  return resolvePaymentMethodCode(app) === 'QRIS' ? 'QRIS Online' : 'Bayar di Klinik';
}

function formatWhatsappLink(app: Appointment): string {
  const digits = app.patient_phone.replace(/\D/g, '');
  const intlPhone = digits.startsWith('0')
    ? `62${digits.slice(1)}`
    : digits.startsWith('62')
    ? digits
    : `62${digits}`;

  const doctorName = app.doctor?.name || 'Dokter Gigi';
  let text = `Halo ${app.patient_name}, ini dari ${CLINIC_NAME} terkait reservasi ${app.booking_code} (Antrean ${app.queue_number}).`;

  if (app.status === 'PENDING') {
    text = `Halo ${app.patient_name}, pendaftaran Anda di ${CLINIC_NAME} (${app.booking_code}) bersama ${doctorName} pada ${app.appointment_date} pukul ${app.time_slot} WIB telah kami terima dan sedang menunggu konfirmasi akhir.`;
  } else if (app.status === 'CONFIRMED') {
    text = `Halo ${app.patient_name}, jadwal periksa Anda di ${CLINIC_NAME} (${app.booking_code}, Antrean ${app.queue_number}) bersama ${doctorName} pada ${app.appointment_date} pukul ${app.time_slot} WIB sudah dikonfirmasi. Mohon hadir 10 menit lebih awal.`;
  } else if (app.status === 'IN_PROGRESS') {
    text = `Halo ${app.patient_name}, nomor antrean Anda ${app.queue_number} di ${CLINIC_NAME} sekarang dipanggil. Silakan masuk ke ruang periksa bersama ${doctorName}.`;
  } else if (app.status === 'COMPLETED') {
    text = `Terima kasih ${app.patient_name} telah berkunjung ke ${CLINIC_NAME} (${app.booking_code}). Jangan lupa jadwalkan kontrol berkala 6 bulan lagi untuk menjaga kesehatan gigi Anda.`;
  }

  return `https://wa.me/${intlPhone}?text=${encodeURIComponent(text)}`;
}

function formatReceptionistCutoffLink(app: Appointment): string {
  const text = `Halo resepsionis ${CLINIC_NAME}, saya ${app.patient_name} ingin meminta bantuan perubahan/pembatalan untuk reservasi ${app.booking_code} (Antrean ${app.queue_number}) jadwal ${app.appointment_date} pukul ${app.time_slot} WIB.`;
  return `https://wa.me/${CLINIC_RECEPTIONIST_WA}?text=${encodeURIComponent(text)}`;
}

function isModifiableStatus(app: Appointment): boolean {
  return app.status === 'PENDING' || app.status === 'CONFIRMED';
}

function canPatientModifyAppointment(app: Appointment): boolean {
  if (!isModifiableStatus(app)) return false;
  const scheduled = new Date(`${app.appointment_date}T${app.time_slot}:00`);
  if (Number.isNaN(scheduled.getTime())) return true;
  // Batas 2 jam sebelum jam praktik agar ruang periksa dan jadwal dokter tidak kosong mendadak.
  return scheduled.getTime() - Date.now() >= 2 * 60 * 60 * 1000;
}

function isModifyWindowClosed(app: Appointment): boolean {
  return isModifiableStatus(app) && !canPatientModifyAppointment(app);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('kgq_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail =
      data && typeof data.detail === 'string'
        ? data.detail
        : `Permintaan gagal (HTTP ${res.status})`;
    throw new ApiError(res.status, detail);
  }
  return data as T;
}

const STATUS_LABELS: Record<Appointment['status'], string> = {
  PENDING: 'Menunggu Konfirmasi',
  CONFIRMED: 'Jadwal Dikonfirmasi',
  IN_PROGRESS: 'Sedang Diperiksa',
  COMPLETED: 'Selesai',
  CANCELLED: 'Dibatalkan',
};

const STATUS_BADGE_STYLES: Record<Appointment['status'], string> = {
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  CONFIRMED: 'bg-sky-50 text-sky-800 border-sky-200',
  IN_PROGRESS: 'bg-teal-50 text-teal-800 border-teal-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-800 border-rose-200',
};

export default function App() {
  const [view, setView] = useState<
    'home' | 'booking' | 'ticket' | 'patient-login' | 'admin-login' | 'admin'
  >('home');

  const [patientProfile, setPatientProfile] = useState<PatientProfile | null>(() => {
    try {
      const saved = localStorage.getItem('kgq_patient_profile');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [patientAuthMode, setPatientAuthMode] = useState<'register' | 'login'>('register');
  const [pLoginName, setPLoginName] = useState('');
  const [pLoginPhone, setPLoginPhone] = useState('');
  const [pLoginAge, setPLoginAge] = useState('25');
  const [pLoginError, setPLoginError] = useState('');

  const [patientPortalTab, setPatientPortalTab] = useState<'services' | 'schedule' | 'ticket'>('services');

  const navigateToPatientCare = (targetTab: 'services' | 'schedule' | 'ticket' = 'services') => {
    if (!patientProfile) {
      setPLoginError('Silakan daftar atau masuk sebagai pasien terlebih dahulu untuk memilih layanan perawatan gigi.');
      setView('patient-login');
      return;
    }
    setPatientPortalTab(targetTab);
    setView('booking');
  };

  const [services, setServices] = useState<DentalService[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [allDoctors, setAllDoctors] = useState<Doctor[]>([]);
  const [catalogError, setCatalogError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [selectedServiceIds, setSelectedServiceIds] = useState<number[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState<number>(0);
  const [appointmentDate, setAppointmentDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );
  const [slots, setSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [slotsError, setSlotsError] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<string>('');

  const [patientName, setPatientName] = useState(() => patientProfile?.name || '');
  const [patientPhone, setPatientPhone] = useState(() => patientProfile?.phone || '');
  const [patientAge, setPatientAge] = useState(() => patientProfile?.age || '25');
  const [complaintNotes, setComplaintNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodCode>('CLINIC');
  const [showQrisDialog, setShowQrisDialog] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [liveQueue, setLiveQueue] = useState<{
    current_serving: Appointment | null;
    waiting_count: number;
  }>({ current_serving: null, waiting_count: 0 });
  const [activeTicket, setActiveTicket] = useState<Appointment | null>(null);
  const [patientHistory, setPatientHistory] = useState<Appointment[]>([]);
  const [lookupCode, setLookupCode] = useState('');
  const [ticketNotice, setTicketNotice] = useState('');

  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleDoctorId, setRescheduleDoctorId] = useState(0);
  const [rescheduleSlots, setRescheduleSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleError, setRescheduleError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const [adminToken, setAdminToken] = useState<string>(() => localStorage.getItem('kgq_token') || '');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [adminTab, setAdminTab] = useState<'overview' | 'queue' | 'services'>('queue');
  const [adminCatalogSubTab, setAdminCatalogSubTab] = useState<'treatments' | 'doctors'>('treatments');
  const [adminAppointments, setAdminAppointments] = useState<Appointment[]>([]);
  const [adminActionError, setAdminActionError] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [adminSearchQuery, setAdminSearchQuery] = useState<string>('');
  const [adminDoctorFilter, setAdminDoctorFilter] = useState<string>('ALL');
  const [adminPeriodPreset, setAdminPeriodPreset] = useState<
    'TODAY' | '7DAYS' | '30DAYS' | 'ALL' | 'CUSTOM'
  >('TODAY');
  const [customStartDate, setCustomStartDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );
  const [customEndDate, setCustomEndDate] = useState<string>(
    () => new Date().toISOString().split('T')[0]
  );
  const [adminBanner, setAdminBanner] = useState('');

  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [srvName, setSrvName] = useState('');
  const [srvCategory, setSrvCategory] = useState('Pencegahan');
  const [srvDuration, setSrvDuration] = useState('30');
  const [srvPrice, setSrvPrice] = useState('');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvAvailable, setSrvAvailable] = useState(true);

  const [completingApp, setCompletingApp] = useState<Appointment | null>(null);
  const [doctorNotesInput, setDoctorNotesInput] = useState('');

  useEffect(() => {
    document.title = `${CLINIC_NAME} — Reservasi & Antrean Pasien`;
  }, []);

  const fetchPublicCatalog = async () => {
    setCatalogError('');
    try {
      const [srvList, docList, allDocList, qInfo] = await Promise.all([
        apiFetch<DentalService[]>('/services'),
        apiFetch<Doctor[]>('/doctors'),
        apiFetch<Doctor[]>('/doctors?include_inactive=true'),
        apiFetch<{ current_serving: Appointment | null; waiting_count: number }>('/queue/current'),
      ]);
      setServices(srvList);
      setDoctors(docList);
      setAllDoctors(allDocList);
      setLiveQueue(qInfo);
      if (docList.length > 0 && (!selectedDoctorId || !docList.some((d) => d.id === selectedDoctorId))) {
        setSelectedDoctorId(docList[0].id);
      }
    } catch (err: unknown) {
      setCatalogError(getReadableErrorMessage(err, 'Gagal memuat katalog layanan dan dokter.'));
    }
  };

  const fetchAvailableSlots = async (docId: number, dateStr: string) => {
    if (!docId || !dateStr) return;
    setSlotsError('');
    try {
      const data = await apiFetch<{ time: string; available: boolean }[]>(
        `/slots?doctor_id=${docId}&date=${dateStr}`
      );
      setSlots(data);
      setSelectedSlot('');
    } catch (err: unknown) {
      setSlots([]);
      setSelectedSlot('');
      setSlotsError(getReadableErrorMessage(err, 'Gagal memuat ketersediaan slot jam.'));
    }
  };

  const fetchPatientVisitHistory = async (phone: string) => {
    if (!phone.trim()) return;
    try {
      const history = await apiFetch<Appointment[]>(
        `/appointments/history/${encodeURIComponent(phone.trim())}`
      );
      setPatientHistory(history);
      if (history.length > 0 && !activeTicket) {
        setActiveTicket(history[0]);
      }
    } catch (err: unknown) {
      setTicketNotice(getReadableErrorMessage(err, 'Gagal memuat riwayat kunjungan.'));
    }
  };

  const fetchAdminQueue = async () => {
    if (!localStorage.getItem('kgq_token')) return;
    setAdminActionError('');
    try {
      const list = await apiFetch<Appointment[]>('/admin/appointments?status=ALL');
      setAdminAppointments(list);
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401) {
        localStorage.removeItem('kgq_token');
        setAdminToken('');
        setLoginError('Sesi login staf berakhir. Silakan masuk kembali.');
        setView('admin-login');
        return;
      }
      setAdminActionError(getReadableErrorMessage(err, 'Gagal memuat daftar antrean.'));
    }
  };

  useEffect(() => {
    localStorage.removeItem('kgq_local_appointments');
    fetchPublicCatalog();
  }, []);

  useEffect(() => {
    if (selectedDoctorId && appointmentDate) {
      fetchAvailableSlots(selectedDoctorId, appointmentDate);
    }
  }, [selectedDoctorId, appointmentDate]);

  useEffect(() => {
    if (patientProfile?.phone) {
      fetchPatientVisitHistory(patientProfile.phone);
    }
  }, [patientProfile?.phone, patientPortalTab]);

  useEffect(() => {
    if (adminToken && view === 'admin') {
      fetchAdminQueue();
      fetchPublicCatalog();
    }
  }, [adminToken, view]);

  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDoctorId || !rescheduleDate) return;
    setRescheduleError('');
    apiFetch<{ time: string; available: boolean }[]>(
      `/slots?doctor_id=${rescheduleDoctorId}&date=${rescheduleDate}`
    )
      .then((list) => {
        setRescheduleSlots(list);
        setRescheduleTime('');
      })
      .catch((err: unknown) => {
        setRescheduleSlots([]);
        setRescheduleTime('');
        setRescheduleError(getReadableErrorMessage(err, 'Gagal memuat slot jam tujuan.'));
      });
  }, [rescheduleTarget, rescheduleDoctorId, rescheduleDate]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('EventSource' in window)) return;
    let evtSource: EventSource | null = null;
    try {
      evtSource = new EventSource(`${API_BASE}/queue/live`);
      evtSource.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (
            parsed.type === 'NEW_APPOINTMENT' ||
            parsed.type === 'STATUS_UPDATED' ||
            parsed.type === 'DOCTOR_UPDATED'
          ) {
            fetchPublicCatalog();
            if (selectedDoctorId && appointmentDate) {
              fetchAvailableSlots(selectedDoctorId, appointmentDate);
            }
            if (localStorage.getItem('kgq_token')) {
              fetchAdminQueue();
            }
            if (patientProfile?.phone) {
              fetchPatientVisitHistory(patientProfile.phone);
            }
            if (parsed.type === 'NEW_APPOINTMENT') {
              setAdminBanner(
                `Pendaftaran baru: ${parsed.payload.patient_name} (${parsed.payload.queue_number})`
              );
              setTimeout(() => setAdminBanner(''), 6000);
            }
            if (parsed.payload?.booking_code) {
              setActiveTicket((prev) =>
                prev && prev.booking_code === parsed.payload.booking_code ? parsed.payload : prev
              );
            }
          }
        } catch {
          // Abaikan payload heartbeat SSE yang bukan JSON.
        }
      };
      evtSource.onerror = () => {
        evtSource?.close();
      };
    } catch {
      // Abaikan jika browser menolak koneksi EventSource.
    }
    return () => evtSource?.close();
  }, [selectedDoctorId, appointmentDate, patientProfile?.phone]);

  const toggleDentalService = (id: number) => {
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

  const handlePatientAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setPLoginError('');
    if (!pLoginPhone.trim()) return;
    if (patientAuthMode === 'register' && !pLoginName.trim()) {
      setPLoginError('Nama lengkap pasien wajib diisi.');
      return;
    }

    let resolvedName = pLoginName.trim();
    let resolvedAge = pLoginAge || '25';

    try {
      const existing = await apiFetch<Appointment>(
        `/appointments/${encodeURIComponent(pLoginPhone.trim())}`
      );
      setActiveTicket(existing);
      if (patientAuthMode === 'login' && !resolvedName) {
        resolvedName = existing.patient_name;
        resolvedAge = String(existing.patient_age || 25);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 404) {
        if (patientAuthMode === 'login') {
          setPLoginError('Nomor WhatsApp belum terdaftar. Silakan pilih tab "Daftar Baru".');
          return;
        }
      } else {
        setPLoginError(getReadableErrorMessage(err, 'Gagal memverifikasi nomor WhatsApp.'));
        return;
      }
    }

    const profile: PatientProfile = {
      name: resolvedName || 'Pasien Klinik',
      phone: pLoginPhone.trim(),
      age: resolvedAge,
    };
    localStorage.setItem('kgq_patient_profile', JSON.stringify(profile));
    setPatientProfile(profile);
    setPatientName(profile.name);
    setPatientPhone(profile.phone);
    setPatientAge(profile.age);
    setLookupCode(profile.phone);
    setPatientPortalTab('services');
    setView('booking');
  };

  const handlePatientSignOut = () => {
    localStorage.removeItem('kgq_patient_profile');
    setPatientProfile(null);
    setPatientName('');
    setPatientPhone('');
    setPatientHistory([]);
    setView('home');
  };

  const submitPatientAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (selectedServiceIds.length === 0) {
      setBookingError('Pilih minimal 1 tindakan perawatan gigi.');
      return;
    }
    if (!selectedSlot) {
      setBookingError('Pilih jam praktik dokter yang masih tersedia.');
      return;
    }

    if (paymentMethod === 'QRIS' && !showQrisDialog) {
      setShowQrisDialog(true);
      return;
    }

    await finalizeAppointmentCreation(paymentMethod === 'QRIS' ? 'PAID' : 'UNPAID');
  };

  const finalizeAppointmentCreation = async (initialPaymentStatus: 'UNPAID' | 'PAID') => {
    setBookingError('');
    try {
      setSubmitting(true);
      const created = await apiFetch<Appointment>('/appointments', {
        method: 'POST',
        body: JSON.stringify({
          patient_name: patientName,
          patient_phone: patientPhone,
          patient_age: parseInt(patientAge || '25', 10),
          complaint_notes: complaintNotes.trim(),
          doctor_id: selectedDoctorId,
          appointment_date: appointmentDate,
          time_slot: selectedSlot,
          service_ids: selectedServiceIds,
          payment_method: paymentMethod,
          payment_status: initialPaymentStatus,
        }),
      });

      setActiveTicket(created);
      fetchPatientVisitHistory(patientPhone);
      setShowQrisDialog(false);
      setPatientPortalTab('ticket');
      setView('booking');
      setSelectedServiceIds([]);
      setComplaintNotes('');
    } catch (err: unknown) {
      setShowQrisDialog(false);
      setBookingError(
        getReadableErrorMessage(err, 'Gagal menyimpan reservasi ke server. Silakan coba lagi.')
      );
      if (selectedDoctorId && appointmentDate) {
        fetchAvailableSlots(selectedDoctorId, appointmentDate);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openRescheduleModal = (app: Appointment) => {
    setRescheduleTarget(app);
    setRescheduleDate(app.appointment_date);
    setRescheduleDoctorId(app.doctor_id);
    setRescheduleTime('');
    setRescheduleError('');
  };

  const submitReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleTime) {
      setRescheduleError('Pilih jam praktik baru terlebih dahulu.');
      return;
    }
    setRescheduleError('');
    try {
      const updated = await apiFetch<Appointment>(
        `/appointments/${encodeURIComponent(rescheduleTarget.booking_code)}/reschedule`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            appointment_date: rescheduleDate,
            time_slot: rescheduleTime,
            doctor_id: rescheduleDoctorId,
            patient_phone: rescheduleTarget.patient_phone,
          }),
        }
      );
      setActiveTicket(updated);
      setPatientHistory((prev) =>
        prev.map((item) => (item.booking_code === updated.booking_code ? updated : item))
      );
      setRescheduleTarget(null);
      setTicketNotice('Jadwal kunjungan berhasil diubah. Menunggu konfirmasi ulang resepsionis.');
      setTimeout(() => setTicketNotice(''), 5000);
    } catch (err: unknown) {
      setRescheduleError(getReadableErrorMessage(err, 'Gagal mengubah jadwal kunjungan.'));
    }
  };

  const confirmCancelAppointmentSelfService = async () => {
    if (!cancelTarget) return;
    try {
      setCancelling(true);
      const cancelled = await apiFetch<Appointment>(
        `/appointments/${encodeURIComponent(cancelTarget.booking_code)}/cancel`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            patient_phone: cancelTarget.patient_phone,
          }),
        }
      );
      setActiveTicket(cancelled);
      setPatientHistory((prev) =>
        prev.map((item) => (item.booking_code === cancelled.booking_code ? cancelled : item))
      );
      setCancelTarget(null);
      setTicketNotice('Reservasi dibatalkan dan slot jam dokter telah dibuka kembali.');
      setTimeout(() => setTicketNotice(''), 5000);
    } catch (err: unknown) {
      setCancelTarget(null);
      setTicketNotice(getReadableErrorMessage(err, 'Tidak dapat membatalkan reservasi ini.'));
      setTimeout(() => setTicketNotice(''), 5000);
    } finally {
      setCancelling(false);
    }
  };

  const searchPatientTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (!lookupCode.trim()) return;
    try {
      const found = await apiFetch<Appointment>(
        `/appointments/${encodeURIComponent(lookupCode.trim())}`
      );
      setActiveTicket(found);
      fetchPatientVisitHistory(found.patient_phone);
    } catch (err: unknown) {
      setBookingError(
        getReadableErrorMessage(err, 'Nomor booking atau WhatsApp tidak ditemukan.')
      );
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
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
      setLoginError(getReadableErrorMessage(err, 'Email atau kata sandi salah.'));
    }
  };

  const handleStaffLogout = () => {
    localStorage.removeItem('kgq_token');
    setAdminToken('');
    setView('home');
  };

  const updateAppointmentStatus = async (
    id: number,
    payload: {
      status?: string;
      payment_status?: string;
      payment_method?: PaymentMethodCode;
      doctor_notes?: string;
    }
  ) => {
    setAdminActionError('');
    try {
      await apiFetch(`/admin/appointments/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      await fetchAdminQueue();
      await fetchPublicCatalog();
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal memperbarui status reservasi.'));
    }
  };

  const getPeriodMeta = () => {
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    if (adminPeriodPreset === 'TODAY') {
      return {
        label: `Hari Ini (${todayStr})`,
        fileSuffix: `Hari-Ini-${todayStr}`,
        matches: (dateStr: string) => dateStr === todayStr,
      };
    }

    if (adminPeriodPreset === '7DAYS') {
      const start = new Date(today);
      start.setDate(today.getDate() - 6);
      const startStr = start.toISOString().split('T')[0];
      return {
        label: `7 Hari Terakhir (${startStr} s/d ${todayStr})`,
        fileSuffix: `7-Hari-Terakhir-${startStr}-sd-${todayStr}`,
        matches: (dateStr: string) => dateStr >= startStr && dateStr <= todayStr,
      };
    }

    if (adminPeriodPreset === '30DAYS') {
      const start = new Date(today);
      start.setDate(today.getDate() - 29);
      const startStr = start.toISOString().split('T')[0];
      return {
        label: `30 Hari Terakhir (${startStr} s/d ${todayStr})`,
        fileSuffix: `30-Hari-Terakhir-${startStr}-sd-${todayStr}`,
        matches: (dateStr: string) => dateStr >= startStr && dateStr <= todayStr,
      };
    }

    if (adminPeriodPreset === 'CUSTOM') {
      const startStr = customStartDate || todayStr;
      const endStr = customEndDate || startStr;
      const minDate = startStr <= endStr ? startStr : endStr;
      const maxDate = startStr <= endStr ? endStr : startStr;
      return {
        label:
          minDate === maxDate
            ? `Tanggal ${minDate}`
            : `Periode ${minDate} s/d ${maxDate}`,
        fileSuffix:
          minDate === maxDate ? `Tanggal-${minDate}` : `Periode-${minDate}-sd-${maxDate}`,
        matches: (dateStr: string) => dateStr >= minDate && dateStr <= maxDate,
      };
    }

    return {
      label: 'Semua Riwayat Transaksi',
      fileSuffix: `Semua-Riwayat-${todayStr}`,
      matches: () => true,
    };
  };

  const exportAppointmentsExcel = async () => {
    setAdminActionError('');
    let sourceTransactions: Appointment[] = [];

    try {
      sourceTransactions = await apiFetch<Appointment[]>('/admin/appointments?status=ALL');
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal mengambil data laporan dari server.'));
      return;
    }

    const periodMeta = getPeriodMeta();
    const allTransactions = sourceTransactions.filter((a) =>
      periodMeta.matches(a.appointment_date)
    );

    const activeValidTransactions = allTransactions.filter((a) => a.status !== 'CANCELLED');
    const totalSemuaTransaksi = activeValidTransactions.reduce((sum, a) => sum + a.total_price, 0);
    const totalLunasPaid = allTransactions
      .filter((a) => a.payment_status === 'PAID' && a.status !== 'CANCELLED')
      .reduce((sum, a) => sum + a.total_price, 0);
    const totalPaidQris = allTransactions
      .filter(
        (a) =>
          a.payment_status === 'PAID' &&
          a.status !== 'CANCELLED' &&
          resolvePaymentMethodCode(a) === 'QRIS'
      )
      .reduce((sum, a) => sum + a.total_price, 0);
    const totalPaidKlinik = allTransactions
      .filter(
        (a) =>
          a.payment_status === 'PAID' &&
          a.status !== 'CANCELLED' &&
          resolvePaymentMethodCode(a) === 'CLINIC'
      )
      .reduce((sum, a) => sum + a.total_price, 0);
    const totalBelumBayar = allTransactions
      .filter((a) => a.payment_status === 'UNPAID' && a.status !== 'CANCELLED')
      .reduce((sum, a) => sum + a.total_price, 0);
    const totalDibatalkan = allTransactions
      .filter((a) => a.status === 'CANCELLED')
      .reduce((sum, a) => sum + a.total_price, 0);

    const startRow = 5;
    const endRow = Math.max(startRow, startRow + allTransactions.length - 1);

    const rows =
      allTransactions.length > 0
        ? allTransactions
            .map((a, idx) => {
              const tindakanList =
                a.services && a.services.length > 0
                  ? a.services.map((s) => s.service?.name || 'Perawatan Gigi').join(', ')
                  : 'Pemeriksaan Gigi';
              const metodeBayar = getPaymentMethodLabel(a);
              return `<tr>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;text-align:center;">${idx + 1}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;font-weight:bold;">${a.booking_code}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;text-align:center;">${a.queue_number}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${a.patient_name}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;mso-number-format:'\\@';">${a.patient_phone}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${a.doctor?.name || '-'}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${a.appointment_date} ${a.time_slot}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${tindakanList}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${STATUS_LABELS[a.status] || a.status}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;">${metodeBayar}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;font-weight:bold;">${a.payment_status}</td>
          <td style="border:1px solid #cbd5e1;padding:6px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${a.total_price}">${a.total_price}</td>
        </tr>`;
            })
            .join('')
        : `<tr><td colspan="12" style="border:1px solid #cbd5e1;padding:10px;text-align:center;color:#64748b;">Tidak ada transaksi pada periode ${periodMeta.label}</td></tr>`;

    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head><meta charset="utf-8" /></head>
      <body>
        <table style="border-collapse:collapse;font-family:Calibri,sans-serif;font-size:11pt;">
          <tr>
            <td colspan="12" style="font-size:14pt;font-weight:bold;padding:6px 0;">LAPORAN TRANSAKSI & REKAP KEUANGAN — ${CLINIC_NAME.toUpperCase()}</td>
          </tr>
          <tr>
            <td colspan="12" style="font-size:10pt;color:#475569;padding-bottom:10px;">Periode Laporan: ${periodMeta.label} • Diekspor: ${new Date().toLocaleDateString('id-ID')} • Jumlah Data: ${allTransactions.length} Transaksi</td>
          </tr>
          <tr></tr>
          <thead>
            <tr>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">No</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Kode Booking</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Antrean</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Nama Pasien</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">WhatsApp</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Dokter Pemeriksa</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Jadwal Periksa</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Tindakan / Layanan</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Status Periksa</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Metode Bayar</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Status Bayar</th>
              <th style="border:1px solid #0f766e;background:#0f766e;color:#ffffff;padding:8px 10px;">Total Biaya (Rp)</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr></tr>
            <tr>
              <td colspan="11" style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;padding:8px 10px;text-align:right;">TOTAL KESELURUHAN TRANSAKSI AKTIF (Rp)</td>
              <td style="border:1px solid #cbd5e1;background:#f8fafc;font-weight:bold;padding:8px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalSemuaTransaksi}" x:fmla="=SUMIF(I${startRow}:I${endRow},&quot;&lt;&gt;Dibatalkan&quot;,L${startRow}:L${endRow})">${totalSemuaTransaksi}</td>
            </tr>
            <tr>
              <td colspan="11" style="border:1px solid #86efac;background:#ecfdf5;color:#065f46;font-weight:bold;padding:8px 10px;text-align:right;">TOTAL PENDAPATAN LUNAS / PAID (Rp)</td>
              <td style="border:1px solid #86efac;background:#ecfdf5;color:#065f46;font-weight:bold;padding:8px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalLunasPaid}" x:fmla="=SUMIF(K${startRow}:K${endRow},&quot;PAID&quot;,L${startRow}:L${endRow})">${totalLunasPaid}</td>
            </tr>
            <tr>
              <td colspan="11" style="border:1px solid #cbd5e1;background:#f0fdf4;color:#166534;padding:7px 10px;text-align:right;">• Lunas via QRIS Online (Rp)</td>
              <td style="border:1px solid #cbd5e1;background:#f0fdf4;color:#166534;padding:7px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalPaidQris}" x:fmla="=SUMIFS(L${startRow}:L${endRow},J${startRow}:J${endRow},&quot;QRIS Online&quot;,K${startRow}:K${endRow},&quot;PAID&quot;)">${totalPaidQris}</td>
            </tr>
            <tr>
              <td colspan="11" style="border:1px solid #cbd5e1;background:#f0fdf4;color:#166534;padding:7px 10px;text-align:right;">• Lunas Bayar di Klinik / Kasir (Rp)</td>
              <td style="border:1px solid #cbd5e1;background:#f0fdf4;color:#166534;padding:7px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalPaidKlinik}" x:fmla="=SUMIFS(L${startRow}:L${endRow},J${startRow}:J${endRow},&quot;Bayar di Klinik&quot;,K${startRow}:K${endRow},&quot;PAID&quot;)">${totalPaidKlinik}</td>
            </tr>
            <tr>
              <td colspan="11" style="border:1px solid #fde68a;background:#fffbeb;color:#92400e;font-weight:bold;padding:8px 10px;text-align:right;">TOTAL BELUM BAYAR / UNPAID AKTIF (Rp)</td>
              <td style="border:1px solid #fde68a;background:#fffbeb;color:#92400e;font-weight:bold;padding:8px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalBelumBayar}" x:fmla="=SUMIFS(L${startRow}:L${endRow},K${startRow}:K${endRow},&quot;UNPAID&quot;,I${startRow}:I${endRow},&quot;&lt;&gt;Dibatalkan&quot;)">${totalBelumBayar}</td>
            </tr>
            <tr>
              <td colspan="11" style="border:1px solid #fecdd3;background:#fff1f2;color:#9f1239;font-weight:bold;padding:8px 10px;text-align:right;">TOTAL TRANSAKSI DIBATALKAN (Rp)</td>
              <td style="border:1px solid #fecdd3;background:#fff1f2;color:#9f1239;font-weight:bold;padding:8px 10px;text-align:right;mso-number-format:'\\#\\,\\#\\#0';" x:num="${totalDibatalkan}" x:fmla="=SUMIF(I${startRow}:I${endRow},&quot;Dibatalkan&quot;,L${startRow}:L${endRow})">${totalDibatalkan}</td>
            </tr>
          </tbody>
        </table>
      </body>
    </html>`;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-Keuangan-Klinik-Gigi-Qiyanu-${periodMeta.fileSuffix}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetServiceForm = () => {
    setEditingServiceId(null);
    setSrvName('');
    setSrvCategory('Pencegahan');
    setSrvDuration('30');
    setSrvPrice('');
    setSrvDesc('');
    setSrvAvailable(true);
  };

  const startEditClinicService = (srv: DentalService) => {
    setEditingServiceId(srv.id);
    setSrvName(srv.name);
    setSrvCategory(srv.category);
    setSrvDuration(String(srv.duration_minutes));
    setSrvPrice(String(srv.price));
    setSrvDesc(srv.description || '');
    setSrvAvailable(srv.is_available);
  };

  const saveClinicService = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionError('');
    const payload = {
      name: srvName.trim(),
      category: srvCategory,
      duration_minutes: parseInt(srvDuration, 10),
      price: parseFloat(srvPrice),
      description: srvDesc.trim(),
      is_available: srvAvailable,
    };

    try {
      if (editingServiceId) {
        await apiFetch(`/admin/services/${editingServiceId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/admin/services', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetServiceForm();
      await fetchPublicCatalog();
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal menyimpan layanan perawatan.'));
    }
  };

  const toggleServiceAvailability = async (srv: DentalService) => {
    setAdminActionError('');
    const payload = {
      name: srv.name,
      category: srv.category,
      duration_minutes: srv.duration_minutes,
      price: srv.price,
      description: srv.description || '',
      is_available: !srv.is_available,
    };
    try {
      await apiFetch(`/admin/services/${srv.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      await fetchPublicCatalog();
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal mengubah status layanan.'));
    }
  };

  const removeClinicService = async (id: number) => {
    setAdminActionError('');
    try {
      await apiFetch(`/admin/services/${id}`, { method: 'DELETE' });
      await fetchPublicCatalog();
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal menghapus layanan.'));
    }
  };

  const toggleDoctorPracticeStatus = async (doc: Doctor) => {
    setAdminActionError('');
    try {
      await apiFetch(`/admin/doctors/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !doc.is_active }),
      });
      await fetchPublicCatalog();
    } catch (err: unknown) {
      setAdminActionError(getReadableErrorMessage(err, 'Gagal memperbarui status praktik dokter.'));
    }
  };

  const categories = ['Semua', 'Pencegahan', 'Tambal', 'Cabut', 'Estetika'];
  const filteredServices = services.filter(
    (s) => selectedCategory === 'Semua' || s.category === selectedCategory
  );

  const activePeriodMeta = getPeriodMeta();
  const periodAppointments = adminAppointments.filter((a) =>
    activePeriodMeta.matches(a.appointment_date)
  );
  const normalizedSearch = adminSearchQuery.trim().toLowerCase();
  const displayedAdminAppointments = periodAppointments.filter((a) => {
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;
    const matchesDoctor =
      adminDoctorFilter === 'ALL' || String(a.doctor_id) === adminDoctorFilter;
    const matchesSearch =
      !normalizedSearch ||
      a.patient_name.toLowerCase().includes(normalizedSearch) ||
      a.booking_code.toLowerCase().includes(normalizedSearch) ||
      a.patient_phone.toLowerCase().includes(normalizedSearch);
    return matchesStatus && matchesDoctor && matchesSearch;
  });

  const totalPaidIncome = periodAppointments
    .filter((a) => a.payment_status === 'PAID' && a.status !== 'CANCELLED')
    .reduce((sum, a) => sum + a.total_price, 0);
  const totalPaidQrisIncome = periodAppointments
    .filter(
      (a) =>
        a.payment_status === 'PAID' &&
        a.status !== 'CANCELLED' &&
        resolvePaymentMethodCode(a) === 'QRIS'
    )
    .reduce((sum, a) => sum + a.total_price, 0);
  const totalPaidClinicIncome = periodAppointments
    .filter(
      (a) =>
        a.payment_status === 'PAID' &&
        a.status !== 'CANCELLED' &&
        resolvePaymentMethodCode(a) === 'CLINIC'
    )
    .reduce((sum, a) => sum + a.total_price, 0);
  const totalUnpaidReceivable = periodAppointments
    .filter((a) => a.payment_status === 'UNPAID' && a.status !== 'CANCELLED')
    .reduce((sum, a) => sum + a.total_price, 0);
  const activeQueueCount = periodAppointments.filter(
    (a) => a.status === 'PENDING' || a.status === 'CONFIRMED' || a.status === 'IN_PROGRESS'
  ).length;

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-gray-900 flex flex-col">
      {view === 'admin' && adminToken ? (
        <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-gray-900 text-white flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <span className="font-semibold text-base tracking-tight text-gray-900 block leading-tight">
                  {CLINIC_NAME}
                </span>
                <span className="text-xs text-gray-500 block">
                  Panel Staf & Resepsionis
                </span>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1 bg-gray-100 p-1 rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => setAdminTab('queue')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors tabular-nums ${
                  adminTab === 'queue'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Antrean ({periodAppointments.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('overview')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
                  adminTab === 'overview'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                <span>Rekap & Laporan</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminTab('services')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors tabular-nums ${
                  adminTab === 'services'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Layanan ({services.length})</span>
              </button>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleStaffLogout}
                className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Staf</span>
              </button>
            </div>
          </div>

          <div className="flex md:hidden items-center justify-around border-t border-gray-200 bg-gray-50 py-1.5 px-2">
            <button
              type="button"
              onClick={() => setAdminTab('queue')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums ${
                adminTab === 'queue' ? 'bg-gray-900 text-white' : 'text-gray-600'
              }`}
            >
              Antrean ({periodAppointments.length})
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('overview')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                adminTab === 'overview' ? 'bg-gray-900 text-white' : 'text-gray-600'
              }`}
            >
              Laporan
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('services')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums ${
                adminTab === 'services' ? 'bg-gray-900 text-white' : 'text-gray-600'
              }`}
            >
              Layanan ({services.length})
            </button>
          </div>
        </header>
      ) : view === 'patient-login' || view === 'admin-login' ? (
        <header className="bg-white border-b border-gray-200">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex items-center gap-3 text-left"
            >
              <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div>
                <span className="font-semibold text-base tracking-tight text-gray-900 block leading-tight">
                  {CLINIC_NAME}
                </span>
                <span className="text-xs text-gray-500 block">
                  {view === 'patient-login' ? 'Akses Akun Pasien' : 'Akses Staf Klinik'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setView('home')}
              className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium transition-colors"
            >
              ← Kembali ke Beranda
            </button>
          </div>
        </header>
      ) : view === 'booking' && patientProfile ? (
        <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 shrink-0">
              <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div>
                <span className="font-semibold text-base tracking-tight text-gray-900 block leading-tight">
                  {CLINIC_NAME}
                </span>
                <span className="text-xs text-teal-700 font-medium block">
                  Portal Pasien
                </span>
              </div>
            </div>

            <nav className="hidden md:flex items-center gap-1 bg-gray-100 p-1 rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => setPatientPortalTab('services')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors tabular-nums ${
                  patientPortalTab === 'services'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                1. Menu Layanan ({selectedServiceIds.length})
              </button>
              <button
                type="button"
                onClick={() => setPatientPortalTab('schedule')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  patientPortalTab === 'schedule'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                2. Pilih Jadwal
              </button>
              <button
                type="button"
                onClick={() => setPatientPortalTab('ticket')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  patientPortalTab === 'ticket'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                3. Tiket Saya
              </button>
            </nav>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gray-50 border border-gray-200">
                <User className="w-3.5 h-3.5 text-teal-700" />
                <span className="text-xs font-medium text-gray-900 max-w-[130px] truncate">
                  {patientProfile.name}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePatientSignOut}
                className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 text-xs font-medium flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </div>

          <div className="flex md:hidden items-center justify-around border-t border-gray-200 bg-gray-50 py-1.5 px-2">
            <button
              type="button"
              onClick={() => setPatientPortalTab('services')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums ${
                patientPortalTab === 'services' ? 'bg-teal-700 text-white' : 'text-gray-600'
              }`}
            >
              1. Layanan ({selectedServiceIds.length})
            </button>
            <button
              type="button"
              onClick={() => setPatientPortalTab('schedule')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                patientPortalTab === 'schedule' ? 'bg-teal-700 text-white' : 'text-gray-600'
              }`}
            >
              2. Jadwal
            </button>
            <button
              type="button"
              onClick={() => setPatientPortalTab('ticket')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                patientPortalTab === 'ticket' ? 'bg-teal-700 text-white' : 'text-gray-600'
              }`}
            >
              3. Tiket Saya
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-30 bg-white border-b border-gray-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setView('home')}
              className="flex items-center gap-3 text-left shrink-0"
            >
              <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div>
                <span className="font-semibold text-base tracking-tight text-gray-900 block leading-tight">
                  {CLINIC_NAME}
                </span>
                <span className="text-xs text-gray-500 block">
                  Praktik Dokter Gigi & Spesialis
                </span>
              </div>
            </button>

            <nav className="hidden md:flex items-center gap-1 bg-gray-100 p-1 rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => setView('home')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 ${
                  view === 'home'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Beranda
              </button>
              <button
                type="button"
                onClick={() => setView('ticket')}
                className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors duration-150 ${
                  view === 'ticket'
                    ? 'bg-white text-gray-900 border border-gray-200'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Cek Antrean
              </button>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              {patientProfile ? (
                <button
                  type="button"
                  onClick={() => setView('booking')}
                  className="px-3.5 py-1.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-medium flex items-center gap-1.5 hover:bg-teal-100 transition-colors"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Portal {patientProfile.name}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPLoginError('');
                    setView('patient-login');
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <User className="w-3.5 h-3.5 text-teal-700" />
                  <span>Login Pasien</span>
                </button>
              )}

              {adminToken ? (
                <button
                  type="button"
                  onClick={() => setView('admin')}
                  className="px-3.5 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-gray-800 transition-colors duration-150"
                >
                  Dashboard Admin
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setView('admin-login')}
                  className="px-3.5 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-gray-800 transition-colors duration-150"
                >
                  Login Staf
                </button>
              )}
            </div>
          </div>

          <div className="flex md:hidden items-center justify-around border-t border-gray-200 bg-gray-50 py-1.5 px-2">
            <button
              type="button"
              onClick={() => setView('home')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                view === 'home' ? 'bg-teal-700 text-white' : 'text-gray-600'
              }`}
            >
              Beranda
            </button>
            <button
              type="button"
              onClick={() => setView('ticket')}
              className={`px-3 py-1 rounded-md text-xs font-medium ${
                view === 'ticket' ? 'bg-teal-700 text-white' : 'text-gray-600'
              }`}
            >
              Cek Antrean
            </button>
          </div>
        </header>
      )}

      {view === 'home' && (
        <main className="flex-1 w-full">
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
            {catalogError && (
              <div className="mb-6 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-3">
                <span>{catalogError}</span>
                <button
                  type="button"
                  onClick={fetchPublicCatalog}
                  className="px-3 py-1 rounded-lg bg-white border border-rose-300 text-rose-700 font-medium shrink-0"
                >
                  Coba Lagi
                </button>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-gray-200 p-7 sm:p-10">
              <div className="grid lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-gray-900 leading-tight">
                    Jadwalkan Periksa Gigi & Pantau Nomor Antrean Secara Langsung.
                  </h1>

                  <p className="text-sm sm:text-base text-gray-600 leading-relaxed max-w-xl">
                    Daftarkan diri Anda sebagai pasien {CLINIC_NAME}, pilih jenis perawatan gigi beserta estimasi biayanya, lalu tentukan dokter dan jam kunjungan tanpa menunggu lama di ruang tunggu.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => navigateToPatientCare('services')}
                      className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-medium text-sm flex items-center gap-2 transition-colors duration-150"
                    >
                      <span>Periksa Sekarang</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <div className="bg-[#FAFAF9] border border-gray-200 rounded-xl p-5 space-y-4">
                    <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                        Status Ruang Periksa
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                        Buka
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3.5 rounded-lg bg-white border border-gray-200">
                        <span className="text-xs text-gray-500 block">Nomor Dilayani</span>
                        <span className="text-2xl font-semibold text-gray-900 tabular-nums mt-1 block">
                          {liveQueue.current_serving
                            ? liveQueue.current_serving.queue_number
                            : 'Siap'}
                        </span>
                      </div>
                      <div className="p-3.5 rounded-lg bg-white border border-gray-200">
                        <span className="text-xs text-gray-500 block">Pasien Menunggu</span>
                        <span className="text-2xl font-semibold text-gray-900 tabular-nums mt-1 block">
                          {liveQueue.waiting_count} Orang
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-10 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-gray-900">
                    Daftar Tarif & Tindakan Perawatan
                  </h2>
                  <p className="text-xs text-gray-500">
                    Estimasi biaya dan durasi tindakan ditampilkan secara terbuka sebelum Anda memilih jadwal.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToPatientCare('services')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 flex items-center gap-1"
                >
                  <span>Lihat Semua Layanan</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {services.filter((s) => s.is_available).slice(0, 4).map((srv) => (
                  <div
                    key={srv.id}
                    className="bg-white p-5 rounded-xl border border-gray-200 flex flex-col justify-between space-y-4 hover:border-gray-300 transition-colors"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                          {srv.category}
                        </span>
                        <span className="text-[11px] text-gray-500 tabular-nums">
                          {srv.duration_minutes} mnt
                        </span>
                      </div>
                      <h3 className="font-semibold text-sm text-gray-900 pt-1">{srv.name}</h3>
                      <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed">
                        {srv.description}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                      <span className="font-semibold text-sm text-gray-900 tabular-nums">
                        {formatRupiah(srv.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedServiceIds.includes(srv.id)) {
                            setSelectedServiceIds([...selectedServiceIds, srv.id]);
                          }
                          navigateToPatientCare('services');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gray-900 text-white text-xs font-medium hover:bg-teal-700 transition-colors"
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

      {view === 'patient-login' && (
        <main className="max-w-md mx-auto px-4 py-12 flex-1 w-full">
          <form
            onSubmit={handlePatientAuth}
            className="bg-white p-7 rounded-2xl border border-gray-200 space-y-5"
          >
            <div className="flex items-center justify-between">
              <div className="w-10 h-10 rounded-lg bg-teal-700 text-white flex items-center justify-center">
                <User className="w-5 h-5" />
              </div>
              <div className="flex bg-gray-100 p-1 rounded-lg border border-gray-200">
                <button
                  type="button"
                  onClick={() => {
                    setPatientAuthMode('register');
                    setPLoginError('');
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    patientAuthMode === 'register'
                      ? 'bg-white text-gray-900 border border-gray-200'
                      : 'text-gray-600'
                  }`}
                >
                  Daftar Baru
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPatientAuthMode('login');
                    setPLoginError('');
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    patientAuthMode === 'login'
                      ? 'bg-white text-gray-900 border border-gray-200'
                      : 'text-gray-600'
                  }`}
                >
                  Sudah Terdaftar
                </button>
              </div>
            </div>

            <div>
              <h2 className="font-semibold text-lg tracking-tight text-gray-900">
                {patientAuthMode === 'register'
                  ? 'Pendaftaran Akun Pasien'
                  : 'Masuk Akun Pasien'}
              </h2>
              <p className="text-xs text-gray-500 mt-1 leading-relaxed">
                {patientAuthMode === 'register'
                  ? 'Lengkapi identitas singkat pasien untuk membuka menu pilihan layanan perawatan gigi.'
                  : 'Masukkan Nomor WhatsApp yang terdaftar untuk mengakses layanan dan riwayat kunjungan.'}
              </p>
            </div>

            {pLoginError && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                {pLoginError}
              </div>
            )}

            {patientAuthMode === 'register' && (
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Nama Lengkap Pasien *
                  </label>
                  <input
                    type="text"
                    required
                    value={pLoginName}
                    onChange={(e) => setPLoginName(e.target.value)}
                    placeholder="Contoh: Siti Rahmawati"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs focus:outline-none focus:border-teal-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Usia</label>
                  <input
                    type="number"
                    value={pLoginAge}
                    onChange={(e) => setPLoginAge(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs tabular-nums focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">
                Nomor WhatsApp Aktif *
              </label>
              <input
                type="tel"
                required
                value={pLoginPhone}
                onChange={(e) => setPLoginPhone(e.target.value)}
                placeholder="081234567890"
                className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs tabular-nums focus:outline-none focus:border-teal-700"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors"
            >
              {patientAuthMode === 'register'
                ? 'Daftar & Lanjut ke Menu Layanan'
                : 'Masuk & Lanjut ke Menu Layanan'}
            </button>
          </form>
        </main>
      )}

      {view === 'booking' && patientProfile && (
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6 flex-1 w-full">
          {patientPortalTab === 'services' && (
            <div className="bg-white p-6 rounded-2xl border border-gray-200 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-4">
                <div>
                  <h2 className="font-semibold text-base text-gray-900">
                    Pilih Jenis Layanan Perawatan Gigi
                  </h2>
                  <p className="text-xs text-gray-500">
                    Pilih satu atau lebih tindakan perawatan yang Anda butuhkan.
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                        selectedCategory === cat
                          ? 'bg-teal-700 text-white'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {filteredServices.map((srv) => {
                  const checked = selectedServiceIds.includes(srv.id);
                  return (
                    <div
                      key={srv.id}
                      onClick={() => srv.is_available && toggleDentalService(srv.id)}
                      className={`p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 ${
                        !srv.is_available
                          ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                          : checked
                          ? 'border-teal-700 bg-teal-50/40 cursor-pointer'
                          : 'border-gray-200 bg-white hover:border-gray-300 cursor-pointer'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-700">
                            {srv.category}
                          </span>
                          <span className="text-xs text-gray-500 flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" /> {srv.duration_minutes} menit
                          </span>
                          {!srv.is_available && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                              Sementara Tutup
                            </span>
                          )}
                        </div>
                        <h3 className="font-semibold text-sm text-gray-900 pt-0.5">{srv.name}</h3>
                        <p className="text-xs text-gray-500 leading-relaxed">{srv.description}</p>
                        <p className="text-sm font-semibold text-teal-800 tabular-nums pt-1">
                          {formatRupiah(srv.price)}
                        </p>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 mt-1 ${
                          checked
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'border-gray-300 bg-white'
                        }`}
                      >
                        {checked && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <span className="text-xs text-gray-500 block tabular-nums">
                    {selectedServicesObj.length} layanan dipilih ({totalEstimatedDuration} menit)
                  </span>
                  <span className="text-base font-semibold text-gray-900 tabular-nums">
                    Estimasi Biaya: {formatRupiah(totalEstimatedPrice)}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={selectedServiceIds.length === 0}
                  onClick={() => setPatientPortalTab('schedule')}
                  className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <span>Lanjut Pilih Dokter & Jadwal</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {patientPortalTab === 'schedule' && (
            <form
              onSubmit={submitPatientAppointment}
              className="max-w-2xl mx-auto bg-white p-6 rounded-2xl border border-gray-200 space-y-5"
            >
              <div className="border-b border-gray-200 pb-4 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold text-base text-gray-900">
                    Pilih Dokter & Jadwal Pemeriksaan
                  </h2>
                  <p className="text-xs text-gray-500 tabular-nums">
                    {selectedServicesObj.length} layanan dipilih • Total{' '}
                    <strong className="text-gray-900">{formatRupiah(totalEstimatedPrice)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPatientPortalTab('services')}
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  ← Ubah Layanan
                </button>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-2">
                  Dokter Gigi Pemeriksa
                </label>
                <div className="grid sm:grid-cols-3 gap-2.5">
                  {allDoctors.map((doc) => (
                    <button
                      type="button"
                      key={doc.id}
                      disabled={!doc.is_active}
                      onClick={() => setSelectedDoctorId(doc.id)}
                      className={`p-3 rounded-xl border text-left flex flex-col gap-2 transition-colors ${
                        !doc.is_active
                          ? 'border-gray-200 bg-gray-50 opacity-60 cursor-not-allowed'
                          : selectedDoctorId === doc.id
                          ? 'border-teal-700 bg-teal-50/40'
                          : 'border-gray-200 hover:bg-gray-50'
                      }`}
                    >
                      <img
                        src={doc.photo_url}
                        alt={doc.name}
                        className="w-10 h-10 rounded-full object-cover bg-gray-100 border border-gray-200"
                      />
                      <div>
                        <p className="text-xs font-semibold text-gray-900">{doc.name}</p>
                        <p className="text-[11px] text-gray-500 line-clamp-2 mt-0.5">
                          {doc.is_active ? doc.specialization : 'Sedang cuti / tidak praktik'}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Tanggal Kunjungan
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="date"
                      required
                      min={new Date().toISOString().split('T')[0]}
                      value={appointmentDate}
                      onChange={(e) => setAppointmentDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-300 text-xs font-medium tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    Catatan Keluhan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={complaintNotes}
                    onChange={(e) => setComplaintNotes(e.target.value)}
                    placeholder="Contoh: Gigi geraham ngilu saat minum dingin"
                    className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">
                  Slot Jam Tersedia
                </label>
                {slotsError ? (
                  <p className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                    {slotsError}
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-2">
                    {slots.map((s) => (
                      <button
                        type="button"
                        key={s.time}
                        disabled={!s.available}
                        onClick={() => setSelectedSlot(s.time)}
                        className={`py-2 rounded-lg text-xs font-medium tabular-nums border transition-colors ${
                          !s.available
                            ? 'bg-gray-100 border-gray-200 text-gray-400 line-through cursor-not-allowed'
                            : selectedSlot === s.time
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-white border-gray-200 text-gray-700 hover:border-teal-600'
                        }`}
                      >
                        {s.time}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {bookingError && (
                <p className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {bookingError}
                </p>
              )}

              <div className="pt-2 border-t border-gray-200 space-y-2">
                <label className="block text-xs font-medium text-gray-700">
                  Metode Pembayaran Tindakan
                </label>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CLINIC')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-colors ${
                      paymentMethod === 'CLINIC'
                        ? 'border-teal-700 bg-teal-50/40'
                        : 'border-gray-200 bg-white hover:bg-gray-50'
                    }`}
                  >
                    <Wallet className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-semibold text-gray-900 block">
                        Bayar di Klinik (Kasir)
                      </span>
                      <span className="text-[11px] text-gray-500 block mt-0.5">
                        Tunai, Debit, atau QRIS setelah tindakan selesai
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('QRIS')}
                    className={`p-3 rounded-xl border text-left flex items-start gap-2.5 transition-colors ${
                      paymentMethod === 'QRIS'
                        ? 'border-teal-700 bg-teal-50/40'
                        : 'border-gray-200 bg-white hover:bg-gray-50'
                    }`}
                  >
                    <QrCode className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-xs font-semibold text-gray-900 block">
                        Bayar Sekarang via QRIS
                      </span>
                      <span className="text-[11px] text-gray-500 block mt-0.5">
                        Prioritas check-in tanpa antre di meja kasir
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium transition-colors"
              >
                {submitting
                  ? 'Menyimpan Jadwal...'
                  : paymentMethod === 'QRIS'
                  ? 'Lanjut ke Pembayaran QRIS'
                  : 'Konfirmasi Jadwal & Ambil Nomor Antrean'}
              </button>
            </form>
          )}

          {patientPortalTab === 'ticket' && (
            <div className="max-w-2xl mx-auto space-y-6">
              {ticketNotice && (
                <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-medium">
                  {ticketNotice}
                </div>
              )}

              {activeTicket ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-5">
                  <div className="flex items-center justify-between border-b border-dashed border-gray-300 pb-4">
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-teal-700">
                        Tiket Reservasi Terbaru
                      </span>
                      <h2 className="text-lg font-semibold text-gray-900 tabular-nums">
                        {activeTicket.booking_code}
                      </h2>
                    </div>
                    <div className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-center">
                      <span className="text-[10px] uppercase block opacity-90">Antrean</span>
                      <span className="text-lg font-semibold tabular-nums">
                        {activeTicket.queue_number}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#FAFAF9] border border-gray-200 flex items-center justify-between">
                    <span className="text-xs text-gray-600">Status Pemeriksaan</span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-xs font-medium border ${
                        STATUS_BADGE_STYLES[activeTicket.status]
                      }`}
                    >
                      {STATUS_LABELS[activeTicket.status]}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-gray-500">Dokter</span>
                      <span className="font-medium text-gray-900">{activeTicket.doctor?.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-500">Jadwal Kunjungan</span>
                      <span className="font-medium text-gray-900 tabular-nums">
                        {activeTicket.appointment_date} • {activeTicket.time_slot} WIB
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500">Status Pembayaran</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                          activeTicket.payment_status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {activeTicket.payment_status === 'PAID'
                          ? `Lunas (${getPaymentMethodLabel(activeTicket)})`
                          : `${getPaymentMethodLabel(activeTicket)} (UNPAID)`}
                      </span>
                    </div>
                  </div>

                  {canPatientModifyAppointment(activeTicket) && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(activeTicket)}
                        className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium text-gray-800 flex items-center justify-center gap-1.5 hover:bg-gray-50"
                      >
                        <CalendarClock className="w-3.5 h-3.5 text-teal-700" /> Ubah Jadwal
                      </button>
                      <button
                        type="button"
                        onClick={() => setCancelTarget(activeTicket)}
                        className="flex-1 py-2 rounded-lg border border-rose-200 bg-rose-50 text-rose-700 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-rose-100"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Batalkan Jadwal
                      </button>
                    </div>
                  )}

                  {isModifyWindowClosed(activeTicket) && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <span>
                        Ubah atau batal mandiri sudah ditutup karena kurang dari 2 jam sebelum jam praktik.
                      </span>
                      <a
                        href={formatReceptionistCutoffLink(activeTicket)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-medium text-teal-800 hover:underline shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Hubungi Resepsionis</span>
                      </a>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-gray-50"
                    >
                      <Printer className="w-3.5 h-3.5" /> Cetak Tiket
                    </button>
                    <button
                      type="button"
                      onClick={() => setPatientPortalTab('services')}
                      className="flex-1 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                    >
                      Buat Janji Baru
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white p-8 rounded-2xl border border-gray-200 text-center space-y-3">
                  <p className="font-semibold text-sm text-gray-900">Belum Ada Tiket Pemeriksaan</p>
                  <p className="text-xs text-gray-500">
                    Anda belum menjadwalkan pemeriksaan gigi pada akun ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPatientPortalTab('services')}
                    className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                  >
                    Pilih Layanan Perawatan
                  </button>
                </div>
              )}

              <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-teal-700" />
                    <h3 className="font-semibold text-sm text-gray-900">
                      Riwayat Kunjungan & Rekam Tindakan
                    </h3>
                  </div>
                  <span className="text-xs text-gray-500 tabular-nums">
                    {patientHistory.length} Kunjungan
                  </span>
                </div>

                {patientHistory.length === 0 ? (
                  <p className="text-xs text-gray-500">
                    Belum ada riwayat pemeriksaan untuk nomor {patientProfile.phone}.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {patientHistory.map((item) => (
                      <div
                        key={item.id}
                        className="p-4 rounded-xl border border-gray-200 bg-[#FAFAF9] space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-gray-900 tabular-nums">
                            {item.booking_code} • {item.appointment_date} ({item.time_slot})
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                              STATUS_BADGE_STYLES[item.status]
                            }`}
                          >
                            {STATUS_LABELS[item.status]}
                          </span>
                        </div>

                        <p className="text-xs text-gray-600">
                          {item.doctor?.name} •{' '}
                          {item.services && item.services.length > 0
                            ? item.services.map((s) => s.service?.name).join(', ')
                            : 'Pemeriksaan Gigi'}
                        </p>

                        {item.doctor_notes && (
                          <p className="text-xs bg-white border border-gray-200 p-2.5 rounded-lg text-gray-800">
                            <span className="font-medium text-teal-800">Catatan Dokter:</span>{' '}
                            {item.doctor_notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      )}

      {view === 'ticket' && (
        <main className="max-w-xl mx-auto px-4 py-10 space-y-6 flex-1 w-full">
          <form
            onSubmit={searchPatientTicket}
            className="bg-white p-5 rounded-2xl border border-gray-200 space-y-3"
          >
            <h2 className="font-semibold text-base text-gray-900">Cek Status Antrean Pasien</h2>
            <p className="text-xs text-gray-500">
              Masukkan Kode Booking (contoh: KGQ-1214-001) atau Nomor WhatsApp yang terdaftar.
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="Kode Booking atau Nomor WhatsApp"
                  className="w-full pl-9 pr-4 py-2 rounded-lg border border-gray-300 text-xs tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                Cari Tiket
              </button>
            </div>
            {bookingError && <p className="text-xs text-rose-600 font-medium">{bookingError}</p>}
          </form>

          {activeTicket && (
            <div className="bg-white rounded-2xl border border-gray-200 p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                <div>
                  <span className="text-[11px] font-medium uppercase text-teal-700">
                    Tiket Antrean
                  </span>
                  <h2 className="text-lg font-semibold tabular-nums">{activeTicket.booking_code}</h2>
                </div>
                <div className="px-3.5 py-1.5 rounded-lg bg-teal-700 text-white text-center">
                  <span className="text-[10px] uppercase block opacity-90">Antrean</span>
                  <span className="text-lg font-semibold tabular-nums">{activeTicket.queue_number}</span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-gray-600">
                  Pasien: <strong className="text-gray-900">{activeTicket.patient_name}</strong>
                </span>
                <span
                  className={`px-2.5 py-0.5 rounded-md font-medium border ${
                    STATUS_BADGE_STYLES[activeTicket.status]
                  }`}
                >
                  {STATUS_LABELS[activeTicket.status]}
                </span>
              </div>
            </div>
          )}
        </main>
      )}

      {view === 'admin-login' && (
        <main className="max-w-sm mx-auto px-4 py-14 flex-1 w-full">
          <form
            onSubmit={handleStaffLogin}
            className="bg-white p-7 rounded-2xl border border-gray-200 space-y-4"
          >
            <div className="w-10 h-10 rounded-lg bg-gray-900 text-white flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-semibold text-base text-gray-900">Masuk Staf & Resepsionis</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Akses panel pengelolaan pendaftaran pasien dan jadwal dokter {CLINIC_NAME}.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Email Staf</label>
              <input
  type="email"
  required
  value={loginEmail}
  onChange={(e) => setLoginEmail(e.target.value)}
  placeholder="nama@klinik.id"
  autoComplete="username"
  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
/>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Kata Sandi</label>
              <input
  type="password"
  required
  value={loginPassword}
  onChange={(e) => setLoginPassword(e.target.value)}
  placeholder="Masukkan kata sandi staf"
  autoComplete="current-password"
  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
/>
            </div>
            {loginError && <p className="text-xs text-rose-600 font-medium">{loginError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-lg bg-gray-900 hover:bg-gray-800 text-white text-xs font-medium"
            >
              Masuk Dashboard
            </button>
          </form>
        </main>
      )}

      {view === 'admin' && adminToken && (
        <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-5 flex-1 w-full">
          {adminBanner && (
            <div className="p-3 rounded-lg bg-teal-700 text-white text-xs font-medium flex items-center gap-2">
              <BellRing className="w-4 h-4 shrink-0" />
              <span>{adminBanner}</span>
            </div>
          )}

          {adminActionError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-2">
              <span>{adminActionError}</span>
              <button
                type="button"
                onClick={() => setAdminActionError('')}
                className="text-rose-700 font-medium shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {adminTab === 'queue' && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-xl border border-gray-200 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {(['ALL', 'PENDING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => (
                    <button
                      type="button"
                      key={st}
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        statusFilter === st
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                      }`}
                    >
                      {st === 'ALL' ? 'Semua Status' : STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-gray-100">
                  <div className="relative md:col-span-5">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={adminSearchQuery}
                      onChange={(e) => setAdminSearchQuery(e.target.value)}
                      placeholder="Cari nama pasien, kode booking (KGQ-...), atau WA"
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-gray-300 text-xs tabular-nums focus:outline-none focus:border-teal-700"
                    />
                  </div>

                  <select
                    value={adminDoctorFilter}
                    onChange={(e) => setAdminDoctorFilter(e.target.value)}
                    className="md:col-span-4 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-medium text-gray-700"
                  >
                    <option value="ALL">Semua Dokter</option>
                    {allDoctors.map((doc) => (
                      <option key={doc.id} value={String(doc.id)}>
                        {doc.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={adminPeriodPreset}
                    onChange={(e) =>
                      setAdminPeriodPreset(e.target.value as typeof adminPeriodPreset)
                    }
                    className="md:col-span-3 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-medium text-gray-700"
                  >
                    <option value="TODAY">Hari Ini</option>
                    <option value="7DAYS">7 Hari Terakhir</option>
                    <option value="30DAYS">30 Hari Terakhir</option>
                    <option value="ALL">Semua Riwayat</option>
                    <option value="CUSTOM">Pilih Tanggal Khusus</option>
                  </select>
                </div>
              </div>

              {adminPeriodPreset === 'CUSTOM' && (
                <div className="bg-white p-3.5 rounded-xl border border-gray-200 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-gray-500 font-medium">Rentang tanggal:</span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-300 tabular-nums"
                  />
                  <span className="text-gray-400">s/d</span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-300 tabular-nums"
                  />
                </div>
              )}

              {displayedAdminAppointments.length === 0 ? (
                <div className="bg-white p-10 rounded-xl border border-gray-200 text-center space-y-3">
                  <p className="text-sm font-semibold text-gray-900">
                    Tidak ada antrean pada filter ini
                  </p>
                  <p className="text-xs text-gray-500">
                    Ubah kata kunci pencarian, pilihan dokter, status, atau periode tanggal di atas.
                  </p>
                  {(adminSearchQuery || adminDoctorFilter !== 'ALL' || statusFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={() => {
                        setAdminSearchQuery('');
                        setAdminDoctorFilter('ALL');
                        setStatusFilter('ALL');
                      }}
                      className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700"
                    >
                      Reset Filter Antrean
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedAdminAppointments.map((app) => (
                    <div
                      key={app.id}
                      className="bg-white p-4 rounded-xl border border-gray-200 flex flex-col justify-between space-y-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-gray-900 text-white text-xs font-semibold tabular-nums">
                            {app.queue_number} • {app.booking_code}
                          </span>
                          <span
                            className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                              STATUS_BADGE_STYLES[app.status]
                            }`}
                          >
                            {STATUS_LABELS[app.status]}
                          </span>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold text-sm text-gray-900 truncate">
                              {app.patient_name}
                            </h3>
                            {(app.visit_count || 1) > 1 && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-teal-800 shrink-0 tabular-nums">
                                Kunjungan ke-{app.visit_count}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-500 tabular-nums mt-0.5 flex items-center gap-1">
                            <Phone className="w-3 h-3" /> {app.patient_phone} • {app.appointment_date} ({app.time_slot})
                          </p>
                          <p className="text-xs text-teal-700 font-medium mt-0.5">
                            {app.doctor?.name}
                          </p>
                        </div>

                        {app.complaint_notes && (
                          <p className="text-xs bg-amber-50 border border-amber-200 text-amber-900 p-2 rounded-lg">
                            Keluhan: {app.complaint_notes}
                          </p>
                        )}

                        <div className="text-xs space-y-1 pt-1 border-t border-gray-100">
                          {app.services?.map((s) => (
                            <div key={s.id} className="flex justify-between text-gray-700">
                              <span>{s.service?.name}</span>
                              <span className="font-medium tabular-nums">
                                {formatRupiah(s.price_snapshot)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-gray-200 space-y-2">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="flex flex-wrap items-center gap-1.5 text-gray-600">
                            <span>Total</span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-700 border border-gray-200">
                              {getPaymentMethodLabel(app)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                                app.payment_status === 'PAID'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {app.payment_status}
                            </span>
                          </span>
                          <span className="text-gray-900 tabular-nums">
                            {formatRupiah(app.total_price)}
                          </span>
                        </div>

                        <a
                          href={formatWhatsappLink(app)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-teal-700" />
                          <span>Hubungi via WhatsApp</span>
                        </a>

                        <div className="flex flex-wrap gap-1.5">
                          {app.payment_status === 'UNPAID' && app.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateAppointmentStatus(app.id, { payment_status: 'PAID' })
                              }
                              className="w-full py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <CreditCard className="w-3.5 h-3.5" /> Terima Pembayaran (Lunas)
                            </button>
                          )}

                          {app.status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={() => updateAppointmentStatus(app.id, { status: 'CONFIRMED' })}
                                className="flex-1 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium flex items-center justify-center gap-1"
                              >
                                <UserCheck className="w-3.5 h-3.5" /> Terima Jadwal
                              </button>
                              <button
                                type="button"
                                onClick={() => updateAppointmentStatus(app.id, { status: 'CANCELLED' })}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {app.status === 'CONFIRMED' && (
                            <button
                              type="button"
                              onClick={() =>
                                updateAppointmentStatus(app.id, { status: 'IN_PROGRESS' })
                              }
                              className="w-full py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium flex items-center justify-center gap-1"
                            >
                              <Play className="w-3.5 h-3.5" /> Panggil Masuk Ruang
                            </button>
                          )}

                          {app.status === 'IN_PROGRESS' && (
                            <button
                              type="button"
                              onClick={() => {
                                setCompletingApp(app);
                                setDoctorNotesInput(app.doctor_notes || '');
                              }}
                              className="w-full py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center justify-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Selesai & Lunas
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminTab === 'overview' && (
            <div className="space-y-5">
              <div className="bg-white p-5 rounded-xl border border-gray-200 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-gray-900">
                      Periode Rekap & Laporan Excel
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      Menampilkan data: <strong className="text-gray-800">{activePeriodMeta.label}</strong>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={exportAppointmentsExcel}
                    className="px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors shrink-0"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    <span>Unduh Laporan Excel</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100">
                  {(
                    [
                      { id: 'TODAY', label: 'Hari Ini' },
                      { id: '7DAYS', label: '7 Hari Terakhir' },
                      { id: '30DAYS', label: '30 Hari Terakhir' },
                      { id: 'ALL', label: 'Semua Riwayat' },
                      { id: 'CUSTOM', label: 'Pilih Tanggal' },
                    ] as const
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setAdminPeriodPreset(preset.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        adminPeriodPreset === preset.id
                          ? 'bg-gray-900 border-gray-900 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {adminPeriodPreset === 'CUSTOM' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(e) => setCustomStartDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs tabular-nums"
                    />
                    <span className="text-xs text-gray-400">s/d</span>
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(e) => setCustomEndDate(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-gray-300 text-xs tabular-nums"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white p-5 rounded-xl border border-gray-200 space-y-1">
                  <span className="text-xs text-gray-500 block">Pendapatan Lunas (PAID)</span>
                  <span className="text-2xl font-semibold text-emerald-700 tabular-nums block">
                    {formatRupiah(totalPaidIncome)}
                  </span>
                  <span className="text-[11px] text-gray-500 block tabular-nums pt-1">
                    QRIS: {formatRupiah(totalPaidQrisIncome)} • Klinik: {formatRupiah(totalPaidClinicIncome)}
                  </span>
                </div>
                <div className="bg-white p-5 rounded-xl border border-gray-200 space-y-1">
                  <span className="text-xs text-gray-500 block">Tagihan Belum Bayar (UNPAID)</span>
                  <span className="text-2xl font-semibold text-amber-700 tabular-nums block">
                    {formatRupiah(totalUnpaidReceivable)}
                  </span>
                </div>
                <div className="bg-white p-5 rounded-xl border border-gray-200 space-y-1">
                  <span className="text-xs text-gray-500 block">Antrean Aktif Periode Ini</span>
                  <span className="text-2xl font-semibold text-gray-900 tabular-nums block">
                    {activeQueueCount} Pasien
                  </span>
                </div>
              </div>
            </div>
          )}

          {adminTab === 'services' && (
            <div className="space-y-4">
              <div className="inline-flex bg-white p-1 rounded-lg border border-gray-200 gap-1">
                <button
                  type="button"
                  onClick={() => setAdminCatalogSubTab('treatments')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors tabular-nums ${
                    adminCatalogSubTab === 'treatments'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Tindakan & Tarif ({services.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAdminCatalogSubTab('doctors')}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors tabular-nums ${
                    adminCatalogSubTab === 'doctors'
                      ? 'bg-gray-900 text-white'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Dokter & Jam Praktik ({allDoctors.length})
                </button>
              </div>

              {adminCatalogSubTab === 'treatments' ? (
                <div className="grid lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={saveClinicService}
                    className="lg:col-span-4 bg-white p-5 rounded-xl border border-gray-200 space-y-3 h-fit"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-sm text-gray-900">
                        {editingServiceId ? 'Edit Layanan Perawatan' : 'Tambah Layanan Perawatan'}
                      </h3>
                      {editingServiceId && (
                        <button
                          type="button"
                          onClick={resetServiceForm}
                          className="text-xs text-gray-500 hover:text-gray-800"
                        >
                          Batal Edit
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={srvName}
                      onChange={(e) => setSrvName(e.target.value)}
                      placeholder="Nama tindakan gigi"
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={srvCategory}
                        onChange={(e) => setSrvCategory(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-gray-300 text-xs bg-white"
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
                        className="px-3 py-2 rounded-lg border border-gray-300 text-xs tabular-nums"
                      />
                    </div>
                    <input
                      type="number"
                      required
                      value={srvPrice}
                      onChange={(e) => setSrvPrice(e.target.value)}
                      placeholder="Tarif layanan (Rp)"
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs tabular-nums"
                    />
                    <input
                      type="text"
                      value={srvDesc}
                      onChange={(e) => setSrvDesc(e.target.value)}
                      placeholder="Deskripsi singkat tindakan"
                      className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
                    />
                    <label className="flex items-center gap-2 text-xs text-gray-700 pt-0.5">
                      <input
                        type="checkbox"
                        checked={srvAvailable}
                        onChange={(e) => setSrvAvailable(e.target.checked)}
                        className="rounded border-gray-300"
                      />
                      <span>Layanan aktif dan dapat dipilih pasien</span>
                    </label>
                    <button
                      type="submit"
                      className="w-full py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium flex items-center justify-center gap-1"
                    >
                      <Plus className="w-4 h-4" />{' '}
                      {editingServiceId ? 'Simpan Perubahan' : 'Simpan Layanan'}
                    </button>
                  </form>

                  <div className="lg:col-span-8 space-y-2.5">
                    {services.map((s) => (
                      <div
                        key={s.id}
                        className="bg-white p-4 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 tabular-nums">
                              {s.category} • {s.duration_minutes} mnt
                            </span>
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                                s.is_available
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-amber-50 border-amber-200 text-amber-800'
                              }`}
                            >
                              {s.is_available ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </div>
                          <h4 className="font-semibold text-sm text-gray-900 mt-1">{s.name}</h4>
                          <p className="text-xs font-semibold text-teal-800 tabular-nums">
                            {formatRupiah(s.price)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleServiceAvailability(s)}
                            className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-medium text-gray-700"
                          >
                            {s.is_available ? 'Nonaktifkan' : 'Aktifkan'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditClinicService(s)}
                            title="Edit layanan"
                            className="p-2 rounded-lg border border-gray-200 text-gray-600 hover:text-gray-900 hover:bg-gray-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeClinicService(s.id)}
                            title="Hapus layanan"
                            className="p-2 text-gray-400 hover:text-rose-600 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid md:grid-cols-3 gap-4">
                  {allDoctors.map((doc) => (
                    <div
                      key={doc.id}
                      className="bg-white p-5 rounded-xl border border-gray-200 flex flex-col justify-between space-y-4"
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={doc.photo_url}
                          alt={doc.name}
                          className="w-12 h-12 rounded-full object-cover border border-gray-200 bg-gray-100 shrink-0"
                        />
                        <div>
                          <span
                            className={`inline-block text-[11px] font-medium px-2 py-0.5 rounded-md border mb-1 ${
                              doc.is_active
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {doc.is_active ? 'Sedang Praktik' : 'Cuti / Tutup'}
                          </span>
                          <h4 className="font-semibold text-sm text-gray-900">{doc.name}</h4>
                          <p className="text-xs text-gray-500 mt-0.5">{doc.specialization}</p>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-gray-100 space-y-2.5">
                        <p className="text-[11px] text-gray-500 tabular-nums">
                          Jam praktik: 09:00, 10:00, 11:00, 13:30, 15:00, 16:30, 18:30, 20:00
                        </p>
                        <button
                          type="button"
                          onClick={() => toggleDoctorPracticeStatus(doc)}
                          className={`w-full py-2 rounded-lg text-xs font-medium border transition-colors ${
                            doc.is_active
                              ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                              : 'border-teal-700 bg-teal-700 text-white hover:bg-teal-800'
                          }`}
                        >
                          {doc.is_active ? 'Tandai Sedang Cuti' : 'Buka Jadwal Praktik'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={submitReschedule}
            className="bg-white w-full max-w-md rounded-2xl border border-gray-200 p-6 space-y-4"
          >
            <div>
              <h3 className="font-semibold text-base text-gray-900">
                Ubah Jadwal — {rescheduleTarget.booking_code}
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Pilih tanggal dan slot jam baru yang masih tersedia.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Dokter</label>
                <select
                  value={rescheduleDoctorId}
                  onChange={(e) => setRescheduleDoctorId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs bg-white"
                >
                  {doctors.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">Tanggal Baru</label>
                <input
                  type="date"
                  required
                  min={new Date().toISOString().split('T')[0]}
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1.5">
                  Pilih Jam Baru
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {rescheduleSlots.map((slot) => (
                    <button
                      type="button"
                      key={slot.time}
                      disabled={!slot.available}
                      onClick={() => setRescheduleTime(slot.time)}
                      className={`py-2 rounded-lg text-xs font-medium tabular-nums border ${
                        !slot.available
                          ? 'bg-gray-100 border-gray-200 text-gray-400 line-through cursor-not-allowed'
                          : rescheduleTime === slot.time
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-gray-200 text-gray-700 hover:border-teal-600'
                      }`}
                    >
                      {slot.time}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {rescheduleError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
                {rescheduleError}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                Simpan Jadwal Baru
              </button>
            </div>
          </form>
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-gray-200 p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="font-semibold text-base text-gray-900">
                Batalkan Reservasi {cancelTarget.booking_code}?
              </h3>
              <p className="text-xs text-gray-600 leading-relaxed tabular-nums">
                Slot jadwal {cancelTarget.appointment_date} pukul {cancelTarget.time_slot} WIB bersama{' '}
                {cancelTarget.doctor?.name || 'dokter gigi'} akan dilepas dan tersedia kembali untuk pasien lain.
              </p>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={cancelling}
                onClick={() => setCancelTarget(null)}
                className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={cancelling}
                onClick={confirmCancelAppointmentSelfService}
                className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium"
              >
                {cancelling ? 'Membatalkan...' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showQrisDialog && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl border border-gray-200 p-6 text-center space-y-4">
            <div className="space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wider text-teal-700">
                Pembayaran QRIS {CLINIC_NAME}
              </span>
              <h3 className="font-semibold text-base text-gray-900">
                Pindai QRIS untuk Menyelesaikan Reservasi
              </h3>
              <p className="text-xl font-semibold text-gray-900 tabular-nums pt-1">
                {formatRupiah(totalEstimatedPrice)}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#FAFAF9] border border-gray-200 inline-block">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=KGQ-${encodeURIComponent(
                  patientPhone
                )}-${totalEstimatedPrice}`}
                alt={`Kode QRIS Pembayaran ${CLINIC_NAME}`}
                className="w-44 h-44 mx-auto rounded-lg"
              />
            </div>

            <p className="text-xs text-gray-500 leading-relaxed">
              Mendukung GoPay, OVO, DANA, ShopeePay, dan seluruh aplikasi Mobile Banking.
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowQrisDialog(false)}
                className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => finalizeAppointmentCreation('PAID')}
                className="flex-1 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {submitting ? 'Memverifikasi...' : 'Konfirmasi Sudah Bayar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {completingApp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md rounded-2xl border border-gray-200 p-6 space-y-4">
            <h3 className="font-semibold text-base text-gray-900">
              Catatan Pemeriksaan — {completingApp.patient_name}
            </h3>
            <textarea
              rows={3}
              value={doctorNotesInput}
              onChange={(e) => setDoctorNotesInput(e.target.value)}
              placeholder="Catatan hasil tindakan medis dan jadwal kontrol berikutnya..."
              className="w-full px-3 py-2 rounded-lg border border-gray-300 text-xs"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCompletingApp(null)}
                className="flex-1 py-2 rounded-lg border border-gray-300 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await updateAppointmentStatus(completingApp.id, {
                    status: 'COMPLETED',
                    payment_status: 'PAID',
                    doctor_notes: doctorNotesInput,
                  });
                  setCompletingApp(null);
                }}
                className="flex-1 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-medium"
              >
                Simpan & Tandai Lunas
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="border-t border-gray-200 bg-white py-5 text-center text-xs text-gray-500">
        {CLINIC_NAME} • Sistem Reservasi & Antrean Praktik Dokter Gigi
      </footer>
    </div>
  );
}