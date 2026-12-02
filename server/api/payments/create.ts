import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { requireUser } from '../../lib/auth';
import type {
  CreatePaymentRequest,
  CreatePaymentResponse,
  PaymentDoc,
} from '../../lib/contract';
import { getDb } from '../../lib/firebaseAdmin';
import { ApiHttpError, allowMethod, isNonEmptyString, sendCaught } from '../../lib/http';

const SNAP_TIMEOUT_MS = 8000;
const PAYMENT_EXPIRY_MINUTES = 60;
const PAYMENT_EXPIRY_MS = PAYMENT_EXPIRY_MINUTES * 60_000;

function parseBody(body: unknown): CreatePaymentRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { billId } = body as Record<string, unknown>;
  return isNonEmptyString(billId) ? { billId: billId.trim() } : null;
}

function getSnapUrl(): string {
  return process.env.MIDTRANS_IS_PRODUCTION === 'true'
    ? 'https://app.midtrans.com/snap/v1/transactions'
    : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
}

const MAX_ORDER_PREFIX_LENGTH = 45;

function getOrderPrefix(billId: string): string {
  if (billId.length <= MAX_ORDER_PREFIX_LENGTH) return billId;
  const digest = createHash('sha256').update(billId).digest('hex').slice(0, 12);
  return `${billId.slice(0, 32)}-${digest}`;
}

function nextOrderId(billId: string, existingIds: string[]): string {
  const prefix = `${getOrderPrefix(billId)}-`;
  const legacyPrefix = `${billId}-`;
  let maxAttempt = existingIds.length;
  for (const id of existingIds) {
    const matchedPrefix = id.startsWith(prefix)
      ? prefix
      : id.startsWith(legacyPrefix)
        ? legacyPrefix
        : null;
    if (!matchedPrefix) continue;
    const suffix = Number(id.slice(matchedPrefix.length));
    if (Number.isInteger(suffix) && suffix > maxAttempt) {
      maxAttempt = suffix;
    }
  }
  return `${prefix}${maxAttempt + 1}`;
}

function extractSnapToken(redirectUrl: string): string {
  try {
    const segments = new URL(redirectUrl).pathname.split('/').filter(Boolean);
    return segments[segments.length - 1] ?? '';
  } catch {
    const segments = redirectUrl.split('?')[0]!.split('/').filter(Boolean);
    return segments[segments.length - 1] ?? '';
  }
}

function formatWibStartTime(nowMs: number): string {
  const d = new Date(nowMs + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const mm = pad(d.getUTCMonth() + 1);
  const dd = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const min = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${min}:${ss} +0700`;
}

/**
 * POST /api/payments/create  body { billId }  ->  { orderId, snapToken, redirectUrl }
 * Membuat transaksi Midtrans Snap Sandbox untuk tagihan 'unpaid'/'failed', atau mengembalikan
 * order terakhir bila tagihan masih 'pending' dan berumur < 60 menit (membuat order baru bila >= 60 menit).
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;

  try {
    const user = await requireUser(req);
    const body = parseBody(req.body);
    if (!body) {
      throw new ApiHttpError('INVALID_INPUT', 'Body harus berupa JSON { billId: string }.');
    }

    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      throw new ApiHttpError('INTERNAL', 'Konfigurasi Midtrans server belum lengkap.');
    }

    const db = getDb();
    const billRef = db.collection('bills').doc(body.billId);
    const billSnap = await billRef.get();
    if (!billSnap.exists) {
      throw new ApiHttpError('NOT_FOUND', 'Tagihan tidak ditemukan.');
    }

    const bill = billSnap.data()!;
    if (bill.userId !== user.uid) {
      throw new ApiHttpError('FORBIDDEN', 'Tagihan ini bukan milikmu.');
    }

    const initialStatus = bill.status;
    if (initialStatus === 'success') {
      throw new ApiHttpError('CONFLICT', 'Tagihan sudah lunas.');
    }
    if (initialStatus !== 'unpaid' && initialStatus !== 'failed' && initialStatus !== 'pending') {
      throw new ApiHttpError('CONFLICT', 'Tagihan tidak dapat dibayar saat ini.');
    }

    const initialLastOrderId = typeof bill.lastOrderId === 'string' ? bill.lastOrderId : '';

    if (initialStatus === 'pending' && initialLastOrderId) {
      const lastPaySnap = await db.collection('payments').doc(initialLastOrderId).get();
      if (lastPaySnap.exists) {
        const lastPay = lastPaySnap.data()!;
        const redirectUrl = typeof lastPay.redirectUrl === 'string' ? lastPay.redirectUrl : '';
        const createdAt = lastPay.createdAt;
        const isTimestamp = createdAt instanceof Timestamp || typeof (createdAt as { toMillis?: unknown })?.toMillis === 'function';
        if (redirectUrl && isTimestamp) {
          const createdAtMs = (createdAt as { toMillis: () => number }).toMillis();
          const snapToken = extractSnapToken(redirectUrl);
          if (snapToken && Date.now() - createdAtMs < PAYMENT_EXPIRY_MS) {
            res.status(200).json({
              orderId: initialLastOrderId,
              snapToken,
              redirectUrl,
            } satisfies CreatePaymentResponse);
            return;
          }
        }
      }
    }

    const amount = typeof bill.amount === 'number' ? Math.round(bill.amount) : 0;
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new ApiHttpError('INTERNAL', 'Nominal tagihan tidak valid.');
    }

    const existingSnap = await db
      .collection('payments')
      .where('billId', '==', body.billId)
      .get();
    const orderId = nextOrderId(
      body.billId,
      existingSnap.docs.map((d) => d.id),
    );

    const customerEmail =
      typeof bill.userEmail === 'string' && bill.userEmail ? bill.userEmail : user.email;
    const startTime = formatWibStartTime(Date.now());

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SNAP_TIMEOUT_MS);

    let snapToken = '';
    let redirectUrl = '';
    try {
      const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
      const snapRes = await fetch(getSnapUrl(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify({
          transaction_details: {
            order_id: orderId,
            gross_amount: amount,
          },
          customer_details: {
            email: customerEmail,
          },
          page_expiry: {
            duration: PAYMENT_EXPIRY_MINUTES,
            unit: 'minutes',
          },
          expiry: {
            start_time: startTime,
            unit: 'minutes',
            duration: PAYMENT_EXPIRY_MINUTES,
          },
        }),
        signal: controller.signal,
      });

      const snapJson = (await snapRes.json().catch(() => null)) as {
        token?: unknown;
        redirect_url?: unknown;
        error_messages?: unknown;
      } | null;

      if (
        !snapRes.ok ||
        typeof snapJson?.token !== 'string' ||
        !snapJson.token ||
        typeof snapJson?.redirect_url !== 'string' ||
        !snapJson.redirect_url
      ) {
        console.error('[payments/create] Midtrans error', {
          status: snapRes.status,
          orderId,
          errorMessages: snapJson?.error_messages,
        });
        throw new ApiHttpError('UPSTREAM_ERROR', 'Gagal membuat transaksi di Midtrans.');
      }

      snapToken = snapJson.token;
      redirectUrl = snapJson.redirect_url;
    } catch (err) {
      if (err instanceof ApiHttpError) throw err;
      throw new ApiHttpError('UPSTREAM_ERROR', 'Gagal menghubungi Midtrans.');
    } finally {
      clearTimeout(timer);
    }

    const paymentRef = db.collection('payments').doc(orderId);
    await db.runTransaction(async (tx) => {
      const freshBill = await tx.get(billRef);
      if (!freshBill.exists) {
        throw new ApiHttpError('NOT_FOUND', 'Tagihan tidak ditemukan.');
      }
      const freshData = freshBill.data()!;
      const freshStatus = freshData.status;
      const freshLastOrderId =
        typeof freshData.lastOrderId === 'string' ? freshData.lastOrderId : '';
      const canUpdate =
        freshStatus === 'unpaid' ||
        freshStatus === 'failed' ||
        (initialStatus === 'pending' &&
          freshStatus === 'pending' &&
          freshLastOrderId === initialLastOrderId);

      if (!canUpdate) {
        throw new ApiHttpError('CONFLICT', 'Tagihan sedang diproses atau sudah lunas.');
      }

      const paymentDoc: PaymentDoc = {
        billId: body.billId,
        userId: user.uid,
        amount,
        status: 'pending',
        midtransStatus: 'pending',
        redirectUrl,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      tx.create(paymentRef, paymentDoc);
      tx.update(billRef, {
        status: 'pending',
        lastOrderId: orderId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    res.status(200).json({
      orderId,
      snapToken,
      redirectUrl,
    } satisfies CreatePaymentResponse);
  } catch (err) {
    sendCaught(res, err);
  }
}
