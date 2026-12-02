import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from '../../lib/auth';
import { getDb } from '../../lib/firebaseAdmin';
import { ApiHttpError, allowMethod, isNonEmptyString, sendCaught } from '../../lib/http';
import {
  sendFcmTokens,
  sendTestFcmNotification,
  type ServerNotifPayload,
} from '../../lib/push';

function parseNotifPayload(raw: unknown): ServerNotifPayload | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const d = raw as Record<string, unknown>;
  const type = d.type;
  if (
    (type === 'session_opened' || type === 'session_created' || type === 'location_changed') &&
    isNonEmptyString(d.sessionId)
  ) {
    return { type, sessionId: d.sessionId };
  }
  if (type === 'izin_decided' && isNonEmptyString(d.izinId)) {
    return { type, izinId: d.izinId };
  }
  if (
    (type === 'bill_created' || type === 'payment_success' || type === 'payment_failed') &&
    isNonEmptyString(d.billId)
  ) {
    return { type, billId: d.billId };
  }
  return null;
}

/**
 * POST /api/push/send (khusus Android FCM; iOS Bark tetap memakai jalur existing)
 * - mode: 'test' -> mengirim uji push FCM ke token milik user login.
 * - mode: 'fcm'  -> mengirim push FCM dari asisten/aslab ke daftar token FCM Android.
 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (!allowMethod(req, res, 'POST')) return;

  try {
    const user = await requireUser(req);
    const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      throw new ApiHttpError('INVALID_INPUT', 'Body JSON wajib diisi.');
    }

    if (body.mode === 'test') {
      if (!isNonEmptyString(body.token)) {
        throw new ApiHttpError('INVALID_INPUT', 'Token perangkat wajib diisi.');
      }
      const token = body.token.trim();
      const deviceSnap = await getDb().collection('users').doc(user.uid).collection('devices').get();
      const ownsToken = deviceSnap.docs.some((docSnap) => docSnap.data().token === token);
      if (!ownsToken) {
        throw new ApiHttpError('FORBIDDEN', 'Token perangkat belum terdaftar untuk akun ini.');
      }
      const result = await sendTestFcmNotification(token);
      res.status(200).json(result);
      return;
    }

    if (body.mode === 'fcm') {
      if (user.role !== 'asisten' && user.role !== 'aslab') {
        throw new ApiHttpError('FORBIDDEN', 'Hanya asisten atau aslab yang dapat mengirim notifikasi.');
      }
      const tokens = Array.isArray(body.tokens)
        ? body.tokens.filter((t): t is string => isNonEmptyString(t))
        : [];
      const payload = parseNotifPayload(body.data);
      if (
        tokens.length === 0 ||
        tokens.length > 500 ||
        !isNonEmptyString(body.title) ||
        !isNonEmptyString(body.body) ||
        !payload
      ) {
        throw new ApiHttpError('INVALID_INPUT', 'Payload notifikasi FCM tidak valid.');
      }

      const invalidTokens = await sendFcmTokens(
        tokens,
        (body.title as string).trim(),
        (body.body as string).trim(),
        payload,
      );
      res.status(200).json({ ok: true, invalidTokens });
      return;
    }

    throw new ApiHttpError('INVALID_INPUT', 'Mode push tidak dikenal.');
  } catch (err) {
    sendCaught(res, err);
  }
}
