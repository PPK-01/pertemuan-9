/**
 * Store Zustand domain Aslab (Ibrahim – Sprint 4).
 * TERPISAH dari appStore.ts agar tidak bentrok dengan domain Dhimas.
 * Hanya berisi state yang dibutuhkan oleh fitur Aslab (FR-60 s.d. FR-70).
 */
import { create } from 'zustand';
import {
  getRegisteredUserEmails,
  listenAslabBills,
  listenAslabSessions,
  listenMataKuliah,
} from '@/services/aslab';
import { mapFirebaseError } from '@/services/errors';
import type { Bill, Lab, MataKuliah, Session } from '@/types';

type SyncStatus = 'idle' | 'loading' | 'ready' | 'error';

interface AslabState {
  // ── Mata Kuliah ──────────────────────────────────────────────────
  mataKuliah: MataKuliah[];
  mataKuliahSync: SyncStatus;
  mataKuliahError: string | null;

  // ── Lab (difilter berdasarkan mataKuliahIds Aslab) ───────────────
  labs: Lab[];
  labsSync: SyncStatus;
  labsError: string | null;

  // ── Aktivitas lab: sesi & tagihan (dashboard FR-69, FR-70) ───────
  sessions: Session[];
  sessionsSync: SyncStatus;
  sessionsError: string | null;
  bills: Bill[];
  billsSync: SyncStatus;
  billsError: string | null;

  // ── Email akun terdaftar (koleksi users; untuk peringatan bulk anggota) ──
  registeredEmails: string[];
  registeredEmailsSync: SyncStatus;
  registeredEmailsError: string | null;

  // ── Listener cleanup ─────────────────────────────────────────────
  _cleanupMataKuliah: (() => void) | null;
  _cleanupLabs: (() => void) | null;
  _cleanupSessions: (() => void) | null;
  _cleanupBills: (() => void) | null;

  // ── Actions ──────────────────────────────────────────────────────
  startListenMataKuliah: (mataKuliahIds: string[]) => void;
  stopListenMataKuliah: () => void;
  setLabs: (labs: Lab[]) => void;
  setLabsSync: (status: SyncStatus, error?: string | null) => void;
  startListenActivity: (labIds: string[]) => void;
  stopListenActivity: () => void;
  loadRegisteredEmails: () => Promise<void>;
  reset: () => void;
}

export const useAslabStore = create<AslabState>((set, get) => ({
  mataKuliah: [],
  mataKuliahSync: 'idle',
  mataKuliahError: null,
  labs: [],
  labsSync: 'idle',
  labsError: null,
  sessions: [],
  sessionsSync: 'idle',
  sessionsError: null,
  bills: [],
  billsSync: 'idle',
  billsError: null,
  registeredEmails: [],
  registeredEmailsSync: 'idle',
  registeredEmailsError: null,
  _cleanupMataKuliah: null,
  _cleanupLabs: null,
  _cleanupSessions: null,
  _cleanupBills: null,

  startListenMataKuliah: (mataKuliahIds: string[]) => {
    // Bersihkan listener lama sebelum membuat yang baru
    get()._cleanupMataKuliah?.();

    if (mataKuliahIds.length === 0) {
      set({ mataKuliah: [], mataKuliahSync: 'ready', mataKuliahError: null, _cleanupMataKuliah: null });
      return;
    }

    set({ mataKuliahSync: 'loading', mataKuliahError: null });

    const cleanup = listenMataKuliah(
      mataKuliahIds,
      (list) => {
        set({ mataKuliah: list, mataKuliahSync: 'ready', mataKuliahError: null });
      },
      (err) => {
        set({ mataKuliahSync: 'error', mataKuliahError: mapFirebaseError(err).message });
      },
    );

    set({ _cleanupMataKuliah: cleanup });
  },

  stopListenMataKuliah: () => {
    get()._cleanupMataKuliah?.();
    set({ _cleanupMataKuliah: null });
  },

  setLabs: (labs: Lab[]) => {
    set({ labs });
  },

  setLabsSync: (status: SyncStatus, error?: string | null) => {
    set({ labsSync: status, labsError: error ?? null });
  },

  startListenActivity: (labIds: string[]) => {
    get()._cleanupSessions?.();
    get()._cleanupBills?.();

    const uniqueLabIds = Array.from(new Set(labIds));
    if (uniqueLabIds.length === 0) {
      set({
        sessions: [],
        sessionsSync: 'ready',
        sessionsError: null,
        bills: [],
        billsSync: 'ready',
        billsError: null,
        _cleanupSessions: null,
        _cleanupBills: null,
      });
      return;
    }

    set({ sessionsSync: 'loading', sessionsError: null, billsSync: 'loading', billsError: null });

    const cleanupSessions = listenAslabSessions(
      uniqueLabIds,
      (sessions) => {
        set({ sessions, sessionsSync: 'ready', sessionsError: null });
      },
      (err) => {
        set({ sessionsSync: 'error', sessionsError: mapFirebaseError(err).message });
      },
    );

    const cleanupBills = listenAslabBills(
      uniqueLabIds,
      (bills) => {
        set({ bills, billsSync: 'ready', billsError: null });
      },
      (err) => {
        set({ billsSync: 'error', billsError: mapFirebaseError(err).message });
      },
    );

    set({ _cleanupSessions: cleanupSessions, _cleanupBills: cleanupBills });
  },

  stopListenActivity: () => {
    get()._cleanupSessions?.();
    get()._cleanupBills?.();
    set({ _cleanupSessions: null, _cleanupBills: null });
  },

  loadRegisteredEmails: async () => {
    if (get().registeredEmailsSync === 'loading') return;
    set({ registeredEmailsSync: 'loading', registeredEmailsError: null });
    const res = await getRegisteredUserEmails();
    if (res.ok) {
      set({ registeredEmails: res.data, registeredEmailsSync: 'ready', registeredEmailsError: null });
    } else {
      set({ registeredEmailsSync: 'error', registeredEmailsError: res.message });
    }
  },

  reset: () => {
    get()._cleanupMataKuliah?.();
    get()._cleanupLabs?.();
    get()._cleanupSessions?.();
    get()._cleanupBills?.();
    set({
      mataKuliah: [],
      mataKuliahSync: 'idle',
      mataKuliahError: null,
      labs: [],
      labsSync: 'idle',
      labsError: null,
      sessions: [],
      sessionsSync: 'idle',
      sessionsError: null,
      bills: [],
      billsSync: 'idle',
      billsError: null,
      registeredEmails: [],
      registeredEmailsSync: 'idle',
      registeredEmailsError: null,
      _cleanupMataKuliah: null,
      _cleanupLabs: null,
      _cleanupSessions: null,
      _cleanupBills: null,
    });
  },
}));

// ── Selector hooks ────────────────────────────────────────────────────────────

export const useAslabMataKuliah = () => useAslabStore((s) => s.mataKuliah);
export const useAslabMataKuliahSync = () => useAslabStore((s) => s.mataKuliahSync);
export const useAslabLabs = () => useAslabStore((s) => s.labs);
export const useAslabLabsSync = () => useAslabStore((s) => s.labsSync);
export const useAslabLabsError = () => useAslabStore((s) => s.labsError);
export const useAslabSessions = () => useAslabStore((s) => s.sessions);
export const useAslabSessionsSync = () => useAslabStore((s) => s.sessionsSync);
export const useAslabSessionsError = () => useAslabStore((s) => s.sessionsError);
export const useAslabBills = () => useAslabStore((s) => s.bills);
export const useAslabBillsSync = () => useAslabStore((s) => s.billsSync);
export const useAslabBillsError = () => useAslabStore((s) => s.billsError);
export const useAslabRegisteredEmails = () => useAslabStore((s) => s.registeredEmails);
export const useAslabRegisteredEmailsSync = () => useAslabStore((s) => s.registeredEmailsSync);
export const useAslabRegisteredEmailsError = () => useAslabStore((s) => s.registeredEmailsError);
