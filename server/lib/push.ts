import type { MulticastMessage } from 'firebase-admin/messaging';
import { getAdminMessaging, getDb } from './firebaseAdmin';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const BARK_PUSH_URL = 'https://api.day.app/push';
const BARK_TOKEN_PREFIX = 'bark:';
const LIVE_CONTAINER_LAUNCH_URL =
  'livecontainer://livecontainer-launch?bundle-name=com.ppk01.rawuh';
const MAX_BATCH_SIZE = 100;
const MAX_FCM_BATCH_SIZE = 500;
const PUSH_TIMEOUT_MS = 5000;

export type ServerNotifPayload =
  | { type: 'session_opened'; sessionId: string }
  | { type: 'session_created'; sessionId: string }
  | { type: 'location_changed'; sessionId: string }
  | { type: 'izin_decided'; izinId: string }
  | { type: 'bill_created'; billId: string }
  | { type: 'payment_success'; billId: string }
  | { type: 'payment_failed'; billId: string };

export type UserNotificationInput = {
  uid: string;
  title: string;
  body: string;
  data: ServerNotifPayload;
};

type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data: ServerNotifPayload;
  sound: 'default';
  channelId: 'default';
  priority: 'high';
};

type DeviceTokenRecord = {
  uid: string;
  docId: string;
  token: string;
};

type QueuedBarkMessage = {
  barkKey: string;
  title: string;
  body: string;
  record: DeviceTokenRecord;
};

type QueuedFcmMessage = {
  title: string;
  body: string;
  data: ServerNotifPayload;
  record: DeviceTokenRecord;
};

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID').format(amount);
}

function isExpoPushToken(token: string): boolean {
  return token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken[');
}

function extractBarkKey(token: string): string | null {
  if (!token.startsWith(BARK_TOKEN_PREFIX)) return null;
  const key = token.slice(BARK_TOKEN_PREFIX.length).trim();
  return key.length > 0 ? key : null;
}

function isFcmToken(token: string): boolean {
  return token.length > 0 && !isExpoPushToken(token) && extractBarkKey(token) === null;
}

function getPayloadEntityId(data: ServerNotifPayload): string {
  switch (data.type) {
    case 'session_opened':
    case 'session_created':
    case 'location_changed':
      return data.sessionId;
    case 'izin_decided':
      return data.izinId;
    case 'bill_created':
    case 'payment_success':
    case 'payment_failed':
      return data.billId;
  }
}

function toFcmDataPayload(data: ServerNotifPayload): Record<string, string> {
  const out: Record<string, string> = {
    body: JSON.stringify(data),
  };
  for (const [key, val] of Object.entries(data)) {
    if (typeof val === 'string') {
      out[key] = val;
    }
  }
  return out;
}

async function sendExpoChunk(
  chunk: { msg: ExpoPushMessage; record: DeviceTokenRecord }[],
): Promise<DeviceTokenRecord[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUSH_TIMEOUT_MS);
  const invalid: DeviceTokenRecord[] = [];

  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
      },
      body: JSON.stringify(chunk.map((entry) => entry.msg)),
      signal: controller.signal,
    });

    if (!response.ok) return invalid;

    const body = (await response.json()) as {
      data?: { status?: string; details?: { error?: string } }[];
    };
    if (Array.isArray(body.data)) {
      body.data.forEach((ticket, idx) => {
        if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
          const rec = chunk[idx]?.record;
          if (rec) invalid.push(rec);
        }
      });
    }
  } catch {
    // Kegagalan push tidak boleh menggagalkan aksi bisnis.
  } finally {
    clearTimeout(timeout);
  }

  return invalid;
}

export async function sendFcmTokens(
  tokens: string[],
  title: string,
  body: string,
  data: ServerNotifPayload,
): Promise<string[]> {
  if (tokens.length === 0) return [];
  const invalidTokens: string[] = [];
  const messaging = getAdminMessaging();

  for (let i = 0; i < tokens.length; i += MAX_FCM_BATCH_SIZE) {
    const chunk = tokens.slice(i, i + MAX_FCM_BATCH_SIZE);
    const message: MulticastMessage = {
      tokens: chunk,
      notification: { title, body },
      data: toFcmDataPayload(data),
      android: {
        priority: 'high',
        notification: {
          channelId: 'default',
          sound: 'default',
        },
      },
    };
    try {
      const batchRes = await messaging.sendEachForMulticast(message);
      batchRes.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const code = resp.error?.code;
          if (
            code === 'messaging/registration-token-not-registered' ||
            code === 'messaging/invalid-registration-token'
          ) {
            const tok = chunk[idx];
            if (tok) invalidTokens.push(tok);
          }
        }
      });
    } catch {
      // Kegagalan push tidak boleh menggagalkan aksi bisnis.
    }
  }
  return invalidTokens;
}

async function sendFcmGroup(entries: QueuedFcmMessage[]): Promise<DeviceTokenRecord[]> {
  if (entries.length === 0) return [];
  const first = entries[0]!;
  const invalidSet = new Set(
    await sendFcmTokens(
      entries.map((entry) => entry.record.token),
      first.title,
      first.body,
      first.data,
    ),
  );
  return entries.filter((entry) => invalidSet.has(entry.record.token)).map((entry) => entry.record);
}

async function sendBarkMessage(entry: QueuedBarkMessage): Promise<DeviceTokenRecord | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PUSH_TIMEOUT_MS);

  try {
    const response = await fetch(BARK_PUSH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        device_key: entry.barkKey,
        title: entry.title,
        body: entry.body,
        url: LIVE_CONTAINER_LAUNCH_URL,
        group: 'rawuh',
        sound: 'minuet',
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      let invalidDevice = response.status === 400;
      try {
        const errJson = (await response.json()) as { code?: number; message?: string };
        const msg = errJson?.message?.toLowerCase() ?? '';
        if (errJson?.code === 400 || msg.includes('device key') || msg.includes('device token')) {
          invalidDevice = true;
        }
      } catch {
        // Abaikan error parsing JSON.
      }
      return invalidDevice ? entry.record : null;
    }

    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function sendTestFcmNotification(
  token: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    if (isExpoPushToken(token)) {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify([
          {
            to: token,
            title: 'Tes Notifikasi Rawuh',
            body: 'Notifikasi Android berhasil terhubung.',
            sound: 'default',
            channelId: 'default',
            priority: 'high',
          },
        ]),
      });
      if (!response.ok) {
        return { ok: false, message: `Expo Push API error (${response.status}).` };
      }
      const body = (await response.json()) as {
        data?: { status?: string; message?: string; details?: { error?: string } }[];
      };
      const ticket = Array.isArray(body.data) ? body.data[0] : undefined;
      if (ticket?.status === 'error') {
        const detail = ticket.details?.error || ticket.message || 'Gagal mengirim notifikasi.';
        return { ok: false, message: `Expo Push gagal: ${detail}` };
      }
      return { ok: true, message: 'Notifikasi uji terkirim! Periksa panel notifikasi Android kamu.' };
    }

    await getAdminMessaging().send({
      token,
      notification: {
        title: 'Tes Notifikasi Rawuh',
        body: 'Notifikasi FCM Android berhasil terhubung.',
      },
      data: { type: 'test' },
      android: {
        priority: 'high',
        notification: {
          channelId: 'default',
          sound: 'default',
        },
      },
    });
    return {
      ok: true,
      message: 'Notifikasi uji FCM terkirim! Periksa panel notifikasi Android kamu.',
    };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    const msg = err instanceof Error ? err.message : 'Gagal mengirim uji notifikasi FCM.';
    return {
      ok: false,
      message: code ? `FCM gagal (${code}): ${msg}` : msg,
    };
  }
}

/**
 * Mengirim notifikasi push dari server lewat FCM (Android), Expo Push API, dan Bark APNs Relay (iOS LiveContainer)
 * ke token perangkat di users/{uid}/devices. Gagal kirim tidak menggagalkan operasi utama.
 */
export async function sendUserNotifications(items: UserNotificationInput[]): Promise<void> {
  if (items.length === 0) return;

  try {
    const db = getDb();
    const uniqueUids = [...new Set(items.map((item) => item.uid).filter(Boolean))];
    const deviceSnaps = await Promise.all(
      uniqueUids.map((uid) => db.collection('users').doc(uid).collection('devices').get()),
    );

    const tokensByUid = new Map<string, DeviceTokenRecord[]>();
    uniqueUids.forEach((uid, index) => {
      const snap = deviceSnaps[index];
      if (!snap) return;
      const records: DeviceTokenRecord[] = [];
      for (const docSnap of snap.docs) {
        const token = docSnap.data().token;
        if (
          typeof token === 'string' &&
          (isExpoPushToken(token) || extractBarkKey(token) !== null || isFcmToken(token))
        ) {
          records.push({ uid, docId: docSnap.id, token });
        }
      }
      tokensByUid.set(uid, records);
    });

    const fcmGroups = new Map<string, QueuedFcmMessage[]>();
    const expoMessages: { msg: ExpoPushMessage; record: DeviceTokenRecord }[] = [];
    const barkMessages: QueuedBarkMessage[] = [];
    const seenKeys = new Set<string>();

    for (const item of items) {
      const entityId = getPayloadEntityId(item.data);
      const records = tokensByUid.get(item.uid) ?? [];
      for (const record of records) {
        const dedupeKey = `${record.token}:${item.data.type}:${entityId}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        const barkKey = extractBarkKey(record.token);
        if (barkKey) {
          barkMessages.push({
            barkKey,
            title: item.title,
            body: item.body,
            record,
          });
        } else if (isExpoPushToken(record.token)) {
          expoMessages.push({
            msg: {
              to: record.token,
              title: item.title,
              body: item.body,
              data: item.data,
              sound: 'default',
              channelId: 'default',
              priority: 'high',
            },
            record,
          });
        } else {
          const groupKey = `${item.title}\u0000${item.body}\u0000${item.data.type}\u0000${entityId}`;
          const list = fcmGroups.get(groupKey) ?? [];
          list.push({
            title: item.title,
            body: item.body,
            data: item.data,
            record,
          });
          fcmGroups.set(groupKey, list);
        }
      }
    }

    if (fcmGroups.size === 0 && expoMessages.length === 0 && barkMessages.length === 0) return;

    const expoChunks: { msg: ExpoPushMessage; record: DeviceTokenRecord }[][] = [];
    for (let i = 0; i < expoMessages.length; i += MAX_BATCH_SIZE) {
      expoChunks.push(expoMessages.slice(i, i + MAX_BATCH_SIZE));
    }

    const [fcmResults, expoResults, barkResults] = await Promise.all([
      Promise.allSettled([...fcmGroups.values()].map((group) => sendFcmGroup(group))),
      Promise.allSettled(expoChunks.map((chunk) => sendExpoChunk(chunk))),
      Promise.allSettled(barkMessages.map((entry) => sendBarkMessage(entry))),
    ]);

    const invalidRecords: DeviceTokenRecord[] = [];
    for (const result of fcmResults) {
      if (result.status === 'fulfilled') {
        invalidRecords.push(...result.value);
      }
    }
    for (const result of expoResults) {
      if (result.status === 'fulfilled') {
        invalidRecords.push(...result.value);
      }
    }
    for (const result of barkResults) {
      if (result.status === 'fulfilled' && result.value) {
        invalidRecords.push(result.value);
      }
    }

    if (invalidRecords.length > 0) {
      await Promise.allSettled(
        invalidRecords.map((rec) =>
          db.collection('users').doc(rec.uid).collection('devices').doc(rec.docId).delete(),
        ),
      );
    }
  } catch {
    // Abaikan error push agar pembuatan tagihan/webhook tetap sukses.
  }
}
