/**
 * Service layer Domain A – Aslab (Ibrahim – Sprint 4).
 * Bertanggung jawab atas: MataKuliah, Lab (CRUD dengan field Sprint 4),
 * keanggotaan lab (praktikan & asprak), dan query yang dibutuhkan Aslab.
 *
 * Kepemilikan file: Ibrahim. Jangan edit dari PR Dhimas/Elang.
 */
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { DocumentData, Unsubscribe } from 'firebase/firestore';
import { db, isFirebaseReady } from './firebase';
import { devWarn } from './devLog';
import { mapFirebaseError } from './errors';
import { normalizeEmail, DEFAULT_GRACE_MINUTES, MIN_GRACE_MINUTES, MAX_GRACE_MINUTES } from '@/constants/denda';
import { BULK_MAX_MEMBERS_PER_LAB } from '@/features/bulk/utils/columns';
import type { Bill, CreateLabInput, Lab, MataKuliah, Result, Session, UpdateLabInput } from '@/types';
import type { BulkLabValues, BulkRow } from '@/types/bulk';
import { createId } from '@/utils/id';

// ── MataKuliah ────────────────────────────────────────────────────────────────

function toMataKuliah(id: string, data: DocumentData): MataKuliah {
  return {
    id,
    kode: data.kode ?? '',
    nama: data.nama ?? '',
  };
}

/**
 * Mendengarkan daftar mata kuliah berdasarkan IDs Aslab.
 * Menggunakan onSnapshot per dokumen agar lolos rules (klien hanya bisa baca per ID miliknya).
 */
export function listenMataKuliah(
  mataKuliahIds: string[],
  onData: (list: MataKuliah[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirebaseReady || !db) {
    onData([]);
    return () => { /* noop */ };
  }

  if (mataKuliahIds.length === 0) {
    onData([]);
    return () => { /* noop */ };
  }

  const results = new Map<string, MataKuliah>();
  const unsubscribes: Unsubscribe[] = [];

  function emit() {
    // Pertahankan urutan sesuai mataKuliahIds
    const ordered: MataKuliah[] = mataKuliahIds
      .map((id) => results.get(id))
      .filter((mk): mk is MataKuliah => mk !== undefined);
    onData(ordered);
  }

  for (const id of mataKuliahIds) {
    const docRef = doc(db, 'mataKuliah', id);
    const unsub = onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          results.set(id, toMataKuliah(snap.id, snap.data()));
        } else {
          results.delete(id);
        }
        emit();
      },
      (err) => {
        devWarn('mataKuliah', err);
        onError?.(err);
      },
    );
    unsubscribes.push(unsub);
  }

  return () => {
    unsubscribes.forEach((u) => u());
  };
}

/** Ambil semua mata kuliah milik Aslab (satu kali, untuk seed check). */
export async function getMataKuliahByIds(ids: string[]): Promise<MataKuliah[]> {
  if (!isFirebaseReady || !db || ids.length === 0) return [];
  const { getDoc: firestoreGetDoc } = await import('firebase/firestore');
  const results: MataKuliah[] = [];
  for (const id of ids) {
    try {
      const snap = await firestoreGetDoc(doc(db, 'mataKuliah', id));
      if (snap.exists()) results.push(toMataKuliah(snap.id, snap.data()));
    } catch {
      // Abaikan error per item
    }
  }
  return results;
}

// ── Lab (Aslab) ───────────────────────────────────────────────────────────────

function toStringEmailList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map(normalizeEmail);
}

function toLab(id: string, data: DocumentData): Lab {
  const praktikanEmails = toStringEmailList(data.praktikanEmails);
  const asprakEmails = toStringEmailList(data.asprakEmails);
  return {
    id,
    nama: data.nama ?? '',
    ...(data.gedung !== undefined && data.gedung !== '' ? { gedung: data.gedung } : {}),
    lat: typeof data.lat === 'number' ? data.lat : 0,
    lng: typeof data.lng === 'number' ? data.lng : 0,
    radiusM: typeof data.radiusM === 'number' ? data.radiusM : 50,
    createdBy: data.createdBy ?? '',
    createdAt:
      typeof data.createdAt?.toDate === 'function'
        ? data.createdAt.toDate().toISOString()
        : (data.createdAt ?? new Date().toISOString()),
    updatedBy: data.updatedBy ?? '',
    updatedAt:
      typeof data.updatedAt?.toDate === 'function'
        ? data.updatedAt.toDate().toISOString()
        : (data.updatedAt ?? new Date().toISOString()),
    ...(typeof data.mataKuliahId === 'string' ? { mataKuliahId: data.mataKuliahId } : {}),
    praktikanEmails,
    asprakEmails,
    graceMinutes: typeof data.graceMinutes === 'number' ? data.graceMinutes : DEFAULT_GRACE_MINUTES,
  };
}

/**
 * Mendengarkan lab untuk mata kuliah tertentu (milik Aslab).
 * Query: `where('mataKuliahId', '==', mkId)`.
 */
export function listenLabsByMataKuliah(
  mataKuliahId: string,
  onData: (labs: Lab[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirebaseReady || !db) {
    onData([]);
    return () => { /* noop */ };
  }

  const q = query(collection(db, 'labs'), where('mataKuliahId', '==', mataKuliahId));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => toLab(d.id, d.data())));
    },
    (err) => {
      devWarn('labs/aslab', err);
      onError?.(err);
    },
  );
}

/** Ambil semua lab untuk daftar mataKuliahId Aslab (satu kali). */
export function listenAslabLabs(
  mataKuliahIds: string[],
  onData: (labs: Lab[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirebaseReady || !db || mataKuliahIds.length === 0) {
    onData([]);
    return () => { /* noop */ };
  }

  const labsByMk = new Map<string, Lab[]>();
  const unsubscribes: Unsubscribe[] = [];

  function emit() {
    const all: Lab[] = [];
    for (const mkId of mataKuliahIds) {
      const list = labsByMk.get(mkId) ?? [];
      all.push(...list);
    }
    onData(all);
  }

  for (const mkId of mataKuliahIds) {
    const q = query(collection(db, 'labs'), where('mataKuliahId', '==', mkId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        labsByMk.set(mkId, snap.docs.map((d) => toLab(d.id, d.data())));
        emit();
      },
      (err) => {
        devWarn('labs/aslab', err);
        onError?.(err);
      },
    );
    unsubscribes.push(unsub);
  }

  return () => unsubscribes.forEach((u) => u());
}

// ── Aktivitas lab: sesi & tagihan (dashboard FR-69, FR-70) ─────────────────────

function toIsoString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (value && typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function toSession(id: string, data: DocumentData): Session {
  return {
    id,
    praktikum: typeof data.praktikum === 'string' ? data.praktikum : '',
    kelas: typeof data.kelas === 'string' ? data.kelas : '',
    topik: typeof data.topik === 'string' ? data.topik : '',
    ruang: typeof data.ruang === 'string' ? data.ruang : '',
    ...(typeof data.labId === 'string' ? { labId: data.labId } : {}),
    startAt: toIsoString(data.startAt),
    endAt: toIsoString(data.endAt),
    status: data.status === 'open' || data.status === 'closed' ? data.status : 'scheduled',
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
    ...(data.openedAt ? { openedAt: toIsoString(data.openedAt) } : {}),
    ...(data.closedAt ? { closedAt: toIsoString(data.closedAt) } : {}),
  };
}

const BILL_STATUSES: readonly Bill['status'][] = ['unpaid', 'pending', 'success', 'failed'];

function toBill(id: string, data: DocumentData): Bill {
  const status =
    typeof data.status === 'string' && BILL_STATUSES.includes(data.status as Bill['status'])
      ? (data.status as Bill['status'])
      : 'unpaid';
  const paidAt = toIsoString(data.paidAt);
  return {
    id,
    userId: typeof data.userId === 'string' ? data.userId : '',
    userEmail: typeof data.userEmail === 'string' ? data.userEmail : '',
    sessionId: typeof data.sessionId === 'string' ? data.sessionId : '',
    labId: typeof data.labId === 'string' ? data.labId : '',
    mataKuliahId: typeof data.mataKuliahId === 'string' ? data.mataKuliahId : '',
    attendanceId: typeof data.attendanceId === 'string' ? data.attendanceId : '',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    lateMinutes: typeof data.lateMinutes === 'number' ? data.lateMinutes : 0,
    status,
    createdAt: toIsoString(data.createdAt, new Date().toISOString()),
    updatedAt: toIsoString(data.updatedAt, new Date().toISOString()),
    ...(paidAt ? { paidAt } : {}),
    ...(typeof data.lastOrderId === 'string' && data.lastOrderId
      ? { lastOrderId: data.lastOrderId }
      : {}),
  };
}

/**
 * Satu listener per labId (kontrak §2). Hasil seluruh lab digabung dan diurutkan sebelum
 * diteruskan ke pemanggil.
 */
function listenByLab<T>(
  collectionName: 'sessions' | 'bills',
  labIds: string[],
  mapDoc: (id: string, data: DocumentData) => T,
  compare: (a: T, b: T) => number,
  onData: (list: T[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!isFirebaseReady || !db) {
    onData([]);
    return () => { /* noop */ };
  }

  const uniqueLabIds = Array.from(new Set(labIds));
  if (uniqueLabIds.length === 0) {
    onData([]);
    return () => { /* noop */ };
  }

  const byLab = new Map<string, T[]>();
  const unsubscribes: Unsubscribe[] = [];

  function emit() {
    const all: T[] = [];
    for (const labId of uniqueLabIds) {
      all.push(...(byLab.get(labId) ?? []));
    }
    all.sort(compare);
    onData(all);
  }

  for (const labId of uniqueLabIds) {
    const q = query(collection(db, collectionName), where('labId', '==', labId));
    const unsub = onSnapshot(
      q,
      (snap) => {
        byLab.set(
          labId,
          snap.docs.map((d) => mapDoc(d.id, d.data())),
        );
        emit();
      },
      (err) => {
        devWarn(`${collectionName}/aslab`, err);
        onError?.(err);
      },
    );
    unsubscribes.push(unsub);
  }

  return () => unsubscribes.forEach((u) => u());
}

/** Sesi semua lab milik Aslab, diurutkan dari startAt paling awal. */
export function listenAslabSessions(
  labIds: string[],
  onData: (sessions: Session[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return listenByLab(
    'sessions',
    labIds,
    toSession,
    (a, b) => a.startAt.localeCompare(b.startAt),
    onData,
    onError,
  );
}

/** Tagihan denda semua lab milik Aslab, diurutkan dari createdAt terbaru. */
export function listenAslabBills(
  labIds: string[],
  onData: (bills: Bill[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return listenByLab(
    'bills',
    labIds,
    toBill,
    (a, b) => b.createdAt.localeCompare(a.createdAt),
    onData,
    onError,
  );
}

// ── Validasi input lab (Aslab) ────────────────────────────────────────────────

function validateAslabLabInput(
  input: CreateLabInput,
  existingLabs: Lab[],
  excludeId?: string,
): Result | null {
  const trimmedNama = (input.nama ?? '').trim();
  if (trimmedNama.length < 2 || trimmedNama.length > 50) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Nama lab harus terdiri dari 2 hingga 50 karakter.',
    };
  }

  const isDuplicate = existingLabs.some(
    (l) => l.id !== excludeId && l.nama.trim().toLowerCase() === trimmedNama.toLowerCase(),
  );
  if (isDuplicate) {
    return { ok: false, code: 'DUPLICATE', message: 'Nama lab sudah digunakan.' };
  }

  if (input.gedung !== undefined && input.gedung !== null) {
    if ((input.gedung ?? '').trim().length > 60) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Nama gedung maksimal 60 karakter.' };
    }
  }

  if (typeof input.lat !== 'number' || !Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Latitude harus berupa angka antara -90 dan 90.' };
  }

  if (typeof input.lng !== 'number' || !Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Longitude harus berupa angka antara -180 dan 180.' };
  }

  if (typeof input.radiusM !== 'number' || input.radiusM < 10 || input.radiusM > 200) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Radius harus antara 10 dan 200 meter.' };
  }

  if (!input.mataKuliahId) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Mata kuliah wajib dipilih.' };
  }

  if (input.graceMinutes !== undefined) {
    const gm = input.graceMinutes;
    if (!Number.isInteger(gm) || gm < MIN_GRACE_MINUTES || gm > MAX_GRACE_MINUTES) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: `Toleransi keterlambatan harus bilangan bulat antara ${MIN_GRACE_MINUTES} dan ${MAX_GRACE_MINUTES} menit.`,
      };
    }
  }

  return null; // valid
}

/** Membuat lab baru oleh Aslab. Wajib menyertakan mataKuliahId. */
export async function addAslabLab(
  input: CreateLabInput,
  userId: string,
  existingLabs: Lab[],
): Promise<Result<Lab>> {
  const err = validateAslabLabInput(input, existingLabs);
  if (err) return err as Result<Lab>;

  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    const labId = createId('lab');    const now = serverTimestamp();
    const data = {
      nama: input.nama.trim(),
      gedung: input.gedung?.trim() ?? '',
      lat: input.lat,
      lng: input.lng,
      radiusM: input.radiusM,
      mataKuliahId: input.mataKuliahId,
      praktikanEmails: (input.praktikanEmails ?? []).map(normalizeEmail),
      asprakEmails: (input.asprakEmails ?? []).map(normalizeEmail),
      graceMinutes: input.graceMinutes ?? DEFAULT_GRACE_MINUTES,
      createdBy: userId,
      createdAt: now,
      updatedBy: userId,
      updatedAt: now,
    };

    await setDoc(doc(db, 'labs', labId), data);

    const created: Lab = {
      id: labId,
      nama: data.nama,
      ...(data.gedung ? { gedung: data.gedung } : {}),
      lat: data.lat,
      lng: data.lng,
      radiusM: data.radiusM,
      mataKuliahId: data.mataKuliahId,
      praktikanEmails: data.praktikanEmails,
      asprakEmails: data.asprakEmails,
      graceMinutes: data.graceMinutes,
      createdBy: data.createdBy,
      createdAt: new Date().toISOString(),
      updatedBy: data.updatedBy,
      updatedAt: new Date().toISOString(),
    };
    return { ok: true, data: created };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

/** Memperbarui lab (Aslab). Mendukung update sebagian. */
export async function updateAslabLab(
  labId: string,
  patch: UpdateLabInput,
  userId: string,
  existingLabs: Lab[],
): Promise<Result> {
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  // Validasi patch (hanya field yang dikirim)
  if (patch.graceMinutes !== undefined) {
    const gm = patch.graceMinutes;
    if (!Number.isInteger(gm) || gm < MIN_GRACE_MINUTES || gm > MAX_GRACE_MINUTES) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: `Toleransi keterlambatan harus bilangan bulat antara ${MIN_GRACE_MINUTES} dan ${MAX_GRACE_MINUTES} menit.`,
      };
    }
  }

  if (patch.nama !== undefined) {
    const trimmed = patch.nama.trim();
    if (trimmed.length < 2 || trimmed.length > 50) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Nama lab harus terdiri dari 2 hingga 50 karakter.' };
    }
    const isDuplicate = existingLabs.some(
      (l) => l.id !== labId && l.nama.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (isDuplicate) {
      return { ok: false, code: 'DUPLICATE', message: 'Nama lab sudah digunakan.' };
    }
  }

  if (patch.gedung !== undefined && patch.gedung !== null) {
    if (patch.gedung.trim().length > 60) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Nama gedung maksimal 60 karakter.' };
    }
  }

  if (patch.lat !== undefined) {
    if (typeof patch.lat !== 'number' || !Number.isFinite(patch.lat) || patch.lat < -90 || patch.lat > 90) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Latitude harus berupa angka antara -90 dan 90.' };
    }
  }

  if (patch.lng !== undefined) {
    if (typeof patch.lng !== 'number' || !Number.isFinite(patch.lng) || patch.lng < -180 || patch.lng > 180) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Longitude harus berupa angka antara -180 dan 180.' };
    }
  }

  if (patch.radiusM !== undefined) {
    if (typeof patch.radiusM !== 'number' || !Number.isInteger(patch.radiusM) || patch.radiusM < 10 || patch.radiusM > 200) {
      return { ok: false, code: 'INVALID_INPUT', message: 'Radius harus berupa bilangan bulat antara 10 dan 200 meter.' };
    }
  }

  try {
    const updateData: Record<string, unknown> = {
      updatedBy: userId,
      updatedAt: serverTimestamp(),
    };

    if (patch.nama !== undefined) updateData.nama = patch.nama.trim();
    if (patch.gedung !== undefined) updateData.gedung = patch.gedung.trim();
    if (patch.lat !== undefined) updateData.lat = patch.lat;
    if (patch.lng !== undefined) updateData.lng = patch.lng;
    if (patch.radiusM !== undefined) updateData.radiusM = patch.radiusM;
    if (patch.graceMinutes !== undefined) updateData.graceMinutes = patch.graceMinutes;
    if (patch.praktikanEmails !== undefined)
      updateData.praktikanEmails = patch.praktikanEmails.map(normalizeEmail);
    if (patch.asprakEmails !== undefined)
      updateData.asprakEmails = patch.asprakEmails.map(normalizeEmail);

    await updateDoc(doc(db, 'labs', labId), updateData);
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

/** Menghapus lab (Aslab). Lab yang masih dipakai sesi aktif tidak bisa dihapus. */
export async function deleteAslabLab(labId: string): Promise<Result> {
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    // Cek apakah masih ada sesi aktif (bukan closed)
    const q = query(collection(db, 'sessions'), where('labId', '==', labId));
    const snap = await getDocs(q);
    const inUse = snap.docs.some((d) => d.data().status !== 'closed');

    if (inUse) {
      return {
        ok: false,
        code: 'IN_USE',
        message: 'Lab ini masih dipakai sesi yang belum ditutup.',
      };
    }

    await deleteDoc(doc(db, 'labs', labId));
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

// ── Bulk Insert (Tahap 2 – FR-63 s.d. FR-65, alur review FR-67) ──────────────────

export async function submitBulkLabInsert(
  mataKuliahId: string,
  rows: BulkRow<BulkLabValues>[],
  userId: string,
): Promise<Result> {
  const accepted = rows.filter((r) => r.status === 'accepted');
  if (accepted.length === 0) {
    return { ok: true, data: undefined };
  }
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    const batch = writeBatch(db);
    for (const row of accepted) {
      batch.set(doc(db, 'labs', createId('lab')), {
        nama: row.values.nama.trim(),
        gedung: row.values.gedung.trim(),
        lat: Number(row.values.lat),
        lng: Number(row.values.lng),
        radiusM: Number(row.values.radiusM),
        mataKuliahId,
        praktikanEmails: [],
        asprakEmails: [],
        graceMinutes:
          row.values.graceMinutes.trim() === ''
            ? DEFAULT_GRACE_MINUTES
            : Number(row.values.graceMinutes),
        createdBy: userId,
        createdAt: serverTimestamp(),
        updatedBy: userId,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

export async function submitBulkMemberInsert(
  labId: string,
  kind: 'praktikan' | 'asprak',
  rows: BulkRow<{ email: string }>[],
  userId: string,
): Promise<Result> {
  const emails = Array.from(
    new Set(rows.filter((r) => r.status === 'accepted').map((r) => normalizeEmail(r.values.email))),
  );
  if (emails.length === 0) {
    return { ok: true, data: undefined };
  }
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    // arrayUnion menambah tanpa membaca dulu (atomik dan idempoten); field lain tidak disentuh,
    // sehingga dokumen hasil tetap lolos validLab pada rules.
    await updateDoc(doc(db, 'labs', labId), {
      [kind === 'praktikan' ? 'praktikanEmails' : 'asprakEmails']: arrayUnion(...emails),
      updatedBy: userId,
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

/** Menghapus satu anggota (praktikan atau Asprak) dari daftar email lab. */
export async function removeLabMember(
  labId: string,
  kind: 'praktikan' | 'asprak',
  email: string,
  userId: string,
): Promise<Result> {
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    await updateDoc(doc(db, 'labs', labId), {
      [kind === 'praktikan' ? 'praktikanEmails' : 'asprakEmails']: arrayRemove(normalizeEmail(email)),
      updatedBy: userId,
      updatedAt: serverTimestamp(),
    });
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

/**
 * Memindahkan satu anggota ke lab lain pada mata kuliah yang sama (FR-68).
 * Satu writeBatch: arrayRemove dari lab asal dan arrayUnion ke lab tujuan.
 * Jadwal sesi tidak ikut dipindah.
 */
export async function moveLabMember(
  fromLab: Lab,
  toLab: Lab,
  kind: 'praktikan' | 'asprak',
  email: string,
  userId: string,
): Promise<Result> {
  const normalized = normalizeEmail(email);

  if (fromLab.id === toLab.id) {
    return { ok: false, code: 'INVALID_INPUT', message: 'Pilih lab tujuan yang berbeda.' };
  }
  if (fromLab.mataKuliahId !== toLab.mataKuliahId) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: 'Lab tujuan harus berada di mata kuliah yang sama.',
    };
  }

  const field = kind === 'praktikan' ? 'praktikanEmails' : 'asprakEmails';
  const fromEmails = fromLab[field] ?? [];
  const toEmails = toLab[field] ?? [];

  if (!fromEmails.some((item) => normalizeEmail(item) === normalized)) {
    return { ok: false, code: 'NOT_FOUND', message: 'Anggota tidak ditemukan di lab asal.' };
  }
  if (toEmails.some((item) => normalizeEmail(item) === normalized)) {
    return {
      ok: false,
      code: 'DUPLICATE',
      message: `Email ini sudah terdaftar di lab ${toLab.nama}.`,
    };
  }
  if (toEmails.length >= BULK_MAX_MEMBERS_PER_LAB) {
    return {
      ok: false,
      code: 'IN_USE',
      message: `Lab tujuan sudah penuh (maksimal ${BULK_MAX_MEMBERS_PER_LAB} anggota).`,
    };
  }

  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.update(doc(db, 'labs', fromLab.id), {
      [field]: arrayRemove(normalized),
      updatedBy: userId,
      updatedAt: now,
    });
    batch.update(doc(db, 'labs', toLab.id), {
      [field]: arrayUnion(normalized),
      updatedBy: userId,
      updatedAt: now,
    });
    await batch.commit();
    return { ok: true, data: undefined };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}

/**
 * Email semua dokumen `users` (ternormalisasi), untuk peringatan "akun belum terdaftar".
 * Rules mengizinkan Aslab membaca koleksi `users`.
 */
export async function getRegisteredUserEmails(): Promise<Result<string[]>> {
  if (!isFirebaseReady || !db) {
    return { ok: false, code: 'NO_CONNECTION', message: 'Firebase belum siap.' };
  }

  try {
    const snap = await getDocs(collection(db, 'users'));
    const emails = new Set<string>();
    for (const userDoc of snap.docs) {
      const email: unknown = userDoc.data().email;
      if (typeof email === 'string' && email.trim() !== '') {
        emails.add(normalizeEmail(email));
      }
    }
    return { ok: true, data: Array.from(emails) };
  } catch (error) {
    const mapped = mapFirebaseError(error);
    return { ok: false, code: mapped.code, message: mapped.message };
  }
}
