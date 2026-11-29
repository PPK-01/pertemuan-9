import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { AppBar } from '@/components/ui/AppBar';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { SyncErrorState } from '@/components/ui/SyncErrorState';
import {
  formatRupiah,
  resolveBillDisplay,
  resolvePaymentDisplayStatus,
} from '@/features/praktikan/billFormat';
import { PaymentRow } from '@/features/praktikan/PaymentRow';
import { useAppStore, useLabs } from '@/store/appStore';
import {
  useBills,
  useDendaStore,
  useMataKuliahMap,
  usePayments,
  usePaymentsSyncState,
} from '@/store/dendaStore';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { formatDateTime } from '@/utils/time';

const BORDER_WIDTH = 1;
const EXPIRY_TICK_MS = 60_000;

function ListSeparator() {
  return <View style={styles.separator} />;
}

const goBack = () =>
  router.canGoBack() ? router.back() : router.replace('/praktikan/tagihan');

export default function PraktikanRiwayatPembayaranScreen() {
  const payments = usePayments();
  const paymentsSync = usePaymentsSyncState();
  const retryPaymentsSync = useDendaStore((state) => state.retryPaymentsSync);
  const bills = useBills();
  const sessions = useAppStore((state) => state.sessions);
  const labs = useLabs();
  const mataKuliahById = useMataKuliahMap();

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, EXPIRY_TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const billById = useMemo(() => new Map(bills.map((b) => [b.id, b])), [bills]);
  const sessionById = useMemo(
    () => new Map(sessions.map((s) => [s.id, s])),
    [sessions],
  );
  const labById = useMemo(() => new Map(labs.map((l) => [l.id, l])), [labs]);

  const summary = useMemo(() => {
    let successCount = 0;
    let successNominal = 0;
    for (const payment of payments) {
      if (payment.status === 'success') {
        successCount += 1;
        successNominal += payment.amount;
      }
    }
    return {
      total: payments.length,
      successCount,
      successNominal,
    };
  }, [payments]);

  const loadingInitial =
    (paymentsSync === 'idle' || paymentsSync === 'loading') && payments.length === 0;
  const syncError = paymentsSync === 'error';

  return (
    <View style={styles.container}>
      <AppBar subtitle="Riwayat Pembayaran" canGoBack onGoBack={goBack} />

      <Screen scroll={false} edges={['left', 'right', 'bottom']} noPadding>
        <FlatList
          data={payments}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            const bill = billById.get(item.billId);
            const session = bill ? sessionById.get(bill.sessionId) : undefined;
            const lab = bill ? labById.get(bill.labId) : undefined;
            const mk = bill ? mataKuliahById[bill.mataKuliahId] : undefined;
            const billDisplay = bill
              ? resolveBillDisplay(bill, session, lab, mk)
              : undefined;
            const displayStatus = resolvePaymentDisplayStatus(item, bill, nowMs);

            return (
              <PaymentRow
                payment={item}
                displayStatus={displayStatus}
                praktikumName={billDisplay?.praktikumName ?? 'Praktikum'}
                sessionTopic={billDisplay?.sessionTopic ?? 'Tagihan denda'}
                billDateText={bill ? formatDateTime(bill.createdAt) : '-'}
                onPress={() =>
                  router.push({
                    pathname: '/praktikan/tagihan/[id]',
                    params: { id: item.billId },
                  })
                }
              />
            );
          }}
          ItemSeparatorComponent={ListSeparator}
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View style={styles.headerBlock}>
              <Card>
                <View style={styles.summaryRow}>
                  <View style={styles.summaryItem}>
                    <Text style={styles.summaryLabel}>Total dibayarkan</Text>
                    <Text style={styles.summaryAmount}>
                      {formatRupiah(summary.successNominal)}
                    </Text>
                  </View>
                  <View style={styles.summaryDivider} />
                  <View style={styles.summaryCountBox}>
                    <Text style={styles.summaryCount}>{summary.total}</Text>
                    <Text style={styles.summaryLabel}>Total transaksi</Text>
                  </View>
                </View>
              </Card>

              {syncError ? (
                <SyncErrorState
                  compact={payments.length > 0}
                  message="Gagal memuat riwayat pembayaran. Periksa koneksi lalu coba lagi."
                  onRetry={retryPaymentsSync}
                  retrying={false}
                />
              ) : null}
            </View>
          }
          ListEmptyComponent={
            syncError && payments.length === 0 ? undefined : loadingInitial ? (
              <LoadingState label="Memuat riwayat pembayaran…" />
            ) : (
              <EmptyState
                title="Belum ada riwayat pembayaran"
                message="Riwayat transaksi pembayaran tagihan denda akan muncul di sini."
                action={{
                  label: 'Kembali ke daftar tagihan',
                  onPress: goBack,
                }}
              />
            )
          }
        />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  headerBlock: {
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  summaryItem: {
    flex: 1,
    gap: spacing.xs,
  },
  summaryDivider: {
    width: BORDER_WIDTH,
    alignSelf: 'stretch',
    backgroundColor: colors.border,
  },
  summaryCountBox: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  summaryLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  summaryAmount: {
    ...typography.title,
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryCount: {
    ...typography.title,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  separator: {
    height: spacing.sm,
  },
});
