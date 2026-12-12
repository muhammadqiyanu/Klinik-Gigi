export const API_BASE = 'http://localhost:8080/api';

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
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.detail || 'Terjadi kesalahan pada server');
  }
  return data as T;
}
