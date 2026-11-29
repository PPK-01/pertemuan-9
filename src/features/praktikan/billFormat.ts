import { formatSessionTime } from '@/components/session/sessionTime';
import type { Bill, BillStatus, Lab, MataKuliah, Payment, PaymentStatus, Session } from '@/types';
import { formatDateTime } from '@/utils/time';

export const PAYMENT_EXPIRY_MS = 60 * 60 * 1000;

export type PaymentDisplayStatus = PaymentStatus | 'expired';

/** Label status tagihan sesuai SRS v4 §3.5. */
export const BILL_STATUS_LABEL: Record<BillStatus, string> = {
  unpaid: 'Belum dibayar',
  pending: 'Menunggu pembayaran',
  success: 'Lunas',
  failed: 'Gagal, bayar ulang',
};

/** Simbol geometris/teks pendamping warna agar status tidak hanya mengandalkan warna (NFR-19). */
export const BILL_STATUS_SYMBOL: Record<BillStatus, string> = {
  unpaid: '!',
  pending: '…',
  success: '✓',
  failed: '✕',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentDisplayStatus, string> = {
  pending: 'Menunggu pembayaran',
  success: 'Berhasil',
  failed: 'Gagal',
  expired: 'Kedaluwarsa',
};

export const PAYMENT_STATUS_SYMBOL: Record<PaymentDisplayStatus, string> = {
  pending: '…',
  success: '✓',
  failed: '✕',
  expired: '–',
};

/** Menentukan status tampilan payment, termasuk order lama/lewat 60 menit sebagai Kedaluwarsa. */
export function resolvePaymentDisplayStatus(
  payment: Payment,
  bill: Bill | undefined,
  nowMs: number = Date.now(),
): PaymentDisplayStatus {
  if (payment.status === 'success') return 'success';
  if (payment.status === 'failed') return 'failed';

  if (bill && bill.lastOrderId && bill.lastOrderId !== payment.id) {
    return 'expired';
  }
  if (bill && bill.status === 'success') {
    return 'expired';
  }

  const createdMs = Date.parse(payment.createdAt);
  if (Number.isFinite(createdMs) && nowMs - createdMs >= PAYMENT_EXPIRY_MS) {
    return 'expired';
  }

  return 'pending';
}

export function formatRupiah(amount: number): string {
  return `Rp${new Intl.NumberFormat('id-ID').format(amount)}`;
}

export type BillDisplayInfo = {
  praktikumName: string;
  sessionTopic: string;
  labName: string;
  sessionDateText: string;
  createdDateText: string;
};

export function resolveBillDisplay(
  bill: Bill,
  session: Session | undefined,
  lab: Lab | undefined,
  mataKuliah: MataKuliah | undefined,
): BillDisplayInfo {
  const praktikumName = session?.praktikum || mataKuliah?.nama || 'Praktikum';
  const sessionTopic = session?.topik || 'Sesi praktikum';
  const labName = lab?.nama || session?.ruang || 'Lab';
  const sessionDateText = session
    ? formatSessionTime(session)
    : formatDateTime(bill.createdAt);
  const createdDateText = formatDateTime(bill.createdAt);

  return {
    praktikumName,
    sessionTopic,
    labName,
    sessionDateText,
    createdDateText,
  };
}
