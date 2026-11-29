import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { connectionService } from '@/services/connection';
import {
  fetchMataKuliahMap,
  generateFines as svcGenerateFines,
  listenBillsForPraktikan,
  listenPaymentsForPraktikan,
} from '@/services/denda';
import { createPayment as svcCreatePayment } from '@/services/payments';
import type { SyncStatus } from '@/store/sync';
import type { Bill, MataKuliah, Payment, Result, User } from '@/types';
import type { CreatePaymentResponse, GenerateFinesResponse } from '@/types/api';

export type FineGenStatus = 'idle' | 'loading' | 'success' | 'failed';

export type DendaStoreState = {
  fineStatusBySession: Record<string, FineGenStatus>;
  fineResultBySession: Record<string, GenerateFinesResponse | undefined>;
  fineErrorBySession: Record<string, string | undefined>;
  payingByBill: Record<string, boolean>;
  bills: Bill[];
  billsSync: SyncStatus;
  payments: Payment[];
  paymentsSync: SyncStatus;
  mataKuliahById: Record<string, MataKuliah>;
  generateFines: (sessionId: string) => Promise<Result<GenerateFinesResponse>>;
  createPayment: (billId: string) => Promise<Result<CreatePaymentResponse>>;
  startBillsSync: (user: User) => void;
  stopBillsSync: () => void;
  retryBillsSync: () => void;
  startPaymentsSync: (user: User) => void;
  stopPaymentsSync: () => void;
  retryPaymentsSync: () => void;
  resetDendaState: () => void;
};

let activeBillsUnsub: (() => void) | null = null;
let activeBillsUser: User | null = null;
let activePaymentsUnsub: (() => void) | null = null;
let activePaymentsUser: User | null = null;

function detachListener(unsub: (() => void) | null): null {
  if (unsub) {
    try {
      unsub();
    } catch {
      // Abaikan error cleanup listener.
    }
  }
  return null;
}

export const useDendaStore = create<DendaStoreState>()((set, get) => ({
  fineStatusBySession: {},
  fineResultBySession: {},
  fineErrorBySession: {},
  payingByBill: {},
  bills: [],
  billsSync: 'idle',
  payments: [],
  paymentsSync: 'idle',
  mataKuliahById: {},

  generateFines: async (sessionId) => {
    if (get().fineStatusBySession[sessionId] === 'loading') {
      return {
        ok: false,
        code: 'CONFLICT',
        message: 'Pembuatan denda sedang berjalan.',
      };
    }

    set((state) => ({
      fineStatusBySession: { ...state.fineStatusBySession, [sessionId]: 'loading' },
      fineErrorBySession: { ...state.fineErrorBySession, [sessionId]: undefined },
    }));

    const res = await svcGenerateFines(sessionId);
    if (res.ok) {
      set((state) => ({
        fineStatusBySession: { ...state.fineStatusBySession, [sessionId]: 'success' },
        fineResultBySession: { ...state.fineResultBySession, [sessionId]: res.data },
        fineErrorBySession: { ...state.fineErrorBySession, [sessionId]: undefined },
      }));
    } else {
      set((state) => ({
        fineStatusBySession: { ...state.fineStatusBySession, [sessionId]: 'failed' },
        fineErrorBySession: { ...state.fineErrorBySession, [sessionId]: res.message },
      }));
    }
    return res;
  },

  createPayment: async (billId) => {
    if (get().payingByBill[billId]) {
      return {
        ok: false,
        code: 'CONFLICT',
        message: 'Pembayaran sedang diproses.',
      };
    }

    set((state) => ({
      payingByBill: { ...state.payingByBill, [billId]: true },
    }));

    try {
      return await svcCreatePayment(billId);
    } finally {
      set((state) => ({
        payingByBill: { ...state.payingByBill, [billId]: false },
      }));
    }
  },

  startBillsSync: (user) => {
    if (user.role !== 'praktikan') return;
    if (activeBillsUser?.id === user.id && activeBillsUnsub) return;

    activeBillsUnsub = detachListener(activeBillsUnsub);
    activeBillsUser = user;
    set({ billsSync: 'loading' });

    if (Object.keys(get().mataKuliahById).length === 0) {
      fetchMataKuliahMap().then((map) => {
        if (activeBillsUser?.id === user.id && Object.keys(map).length > 0) {
          set({ mataKuliahById: map });
        }
      });
    }

    activeBillsUnsub = listenBillsForPraktikan(
      user,
      (bills) => {
        set({ bills, billsSync: 'ready' });
      },
      () => {
        set({ billsSync: 'error' });
      },
    );
  },

  stopBillsSync: () => {
    activeBillsUnsub = detachListener(activeBillsUnsub);
    activeBillsUser = null;
    set({ bills: [], billsSync: 'idle' });
  },

  retryBillsSync: () => {
    const user = activeBillsUser;
    if (!user) return;
    activeBillsUnsub = detachListener(activeBillsUnsub);
    set({ billsSync: 'loading' });
    activeBillsUnsub = listenBillsForPraktikan(
      user,
      (bills) => {
        set({ bills, billsSync: 'ready' });
      },
      () => {
        set({ billsSync: 'error' });
      },
    );
  },

  startPaymentsSync: (user) => {
    if (user.role !== 'praktikan') return;
    if (activePaymentsUser?.id === user.id && activePaymentsUnsub) return;

    activePaymentsUnsub = detachListener(activePaymentsUnsub);
    activePaymentsUser = user;
    set({ paymentsSync: 'loading' });

    activePaymentsUnsub = listenPaymentsForPraktikan(
      user,
      (payments) => {
        set({ payments, paymentsSync: 'ready' });
      },
      () => {
        set({ paymentsSync: 'error' });
      },
    );
  },

  stopPaymentsSync: () => {
    activePaymentsUnsub = detachListener(activePaymentsUnsub);
    activePaymentsUser = null;
    set({ payments: [], paymentsSync: 'idle' });
  },

  retryPaymentsSync: () => {
    const user = activePaymentsUser;
    if (!user) return;
    activePaymentsUnsub = detachListener(activePaymentsUnsub);
    set({ paymentsSync: 'loading' });
    activePaymentsUnsub = listenPaymentsForPraktikan(
      user,
      (payments) => {
        set({ payments, paymentsSync: 'ready' });
      },
      () => {
        set({ paymentsSync: 'error' });
      },
    );
  },

  resetDendaState: () => {
    activeBillsUnsub = detachListener(activeBillsUnsub);
    activePaymentsUnsub = detachListener(activePaymentsUnsub);
    activeBillsUser = null;
    activePaymentsUser = null;
    set({
      fineStatusBySession: {},
      fineResultBySession: {},
      fineErrorBySession: {},
      payingByBill: {},
      bills: [],
      billsSync: 'idle',
      payments: [],
      paymentsSync: 'idle',
      mataKuliahById: {},
    });
  },
}));

connectionService.subscribe((isConnected) => {
  if (isConnected) {
    const state = useDendaStore.getState();
    if (state.billsSync === 'error' && activeBillsUser) {
      state.retryBillsSync();
    }
    if (state.paymentsSync === 'error' && activePaymentsUser) {
      state.retryPaymentsSync();
    }
  }
});

export function useFineGenerationState(sessionId: string): {
  status: FineGenStatus;
  result: GenerateFinesResponse | undefined;
  error: string | undefined;
} {
  return useDendaStore(
    useShallow((state) => ({
      status: state.fineStatusBySession[sessionId] ?? 'idle',
      result: state.fineResultBySession[sessionId],
      error: state.fineErrorBySession[sessionId],
    })),
  );
}

const STATUS_SORT_WEIGHT: Record<Bill['status'], number> = {
  failed: 0,
  unpaid: 1,
  pending: 2,
  success: 3,
};

export function useBills(): Bill[] {
  return useDendaStore(
    useShallow((state) =>
      [...state.bills].sort((a, b) => {
        const diff = STATUS_SORT_WEIGHT[a.status] - STATUS_SORT_WEIGHT[b.status];
        if (diff !== 0) return diff;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    ),
  );
}

export function useBillById(billId: string): Bill | null {
  return useDendaStore((state) => state.bills.find((b) => b.id === billId) ?? null);
}

export function useBillsSyncState(): SyncStatus {
  return useDendaStore((state) => state.billsSync);
}

export function useMataKuliahMap(): Record<string, MataKuliah> {
  return useDendaStore((state) => state.mataKuliahById);
}

export function useUnpaidBillsCount(): number {
  return useDendaStore(
    (state) =>
      state.bills.filter((b) => b.status === 'unpaid' || b.status === 'failed').length,
  );
}

export function useIsPayingBill(billId: string): boolean {
  return useDendaStore((state) => Boolean(state.payingByBill[billId]));
}

export function usePayments(): Payment[] {
  return useDendaStore((state) => state.payments);
}

export function usePaymentsSyncState(): SyncStatus {
  return useDendaStore((state) => state.paymentsSync);
}
