import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { LoadingState } from '@/components/ui/LoadingState';
import { SyncErrorState } from '@/components/ui/SyncErrorState';
import { normalizeEmail } from '@/constants/denda';
import {
  useAslabBills,
  useAslabBillsError,
  useAslabBillsSync,
  useAslabLabs,
  useAslabLabsError,
  useAslabLabsSync,
  useAslabMataKuliah,
  useAslabSessions,
  useAslabSessionsError,
  useAslabSessionsSync,
  useAslabStore,
} from '@/store/aslabStore';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { Lab, Session } from '@/types';
import { formatDate, formatTime } from '@/utils/time';

type Period = 'day' | 'week' | 'month';

const PERIODS: readonly Period[] = ['day', 'week', 'month'];

const PERIOD_LABEL: Record<Period, string> = {
  day: 'Hari ini',
  week: 'Minggu ini',
  month: 'Bulan ini',
};

const rupiahFormatter = new Intl.NumberFormat('id-ID');

function formatRupiah(amount: number): string {
  return `Rp${rupiahFormatter.format(amount)}`;
}

function formatSessionRange(session: Session): string {
  return `${formatDate(session.startAt)}, ${formatTime(session.startAt)}–${formatTime(session.endAt)}`;
}

function sessionTime(session: Session): number {
  const iso = session.closedAt ?? session.endAt ?? session.startAt;
  const time = new Date(iso).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function startOfPeriod(period: Period, now: Date): number {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);

  if (period === 'week') {
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
  } else if (period === 'month') {
    start.setDate(1);
  }

  return start.getTime();
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statTile}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function LabStatusRow({
  lab,
  mataKuliahName,
  openSession,
  nextSession,
}: {
  lab: Lab;
  mataKuliahName: string;
  openSession?: Session;
  nextSession?: Session;
}) {
  const activeSession = openSession ?? nextSession;
  const badgeLabel = openSession ? 'Sesi dibuka' : 'Tidak ada sesi';

  return (
    <Card style={styles.rowCard}>
      <View style={styles.rowHeader}>
        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle}>{lab.nama}</Text>
          <Text style={styles.rowMeta}>
            {lab.gedung ? lab.gedung : 'Lokasi belum diatur'}
            {mataKuliahName ? ` · ${mataKuliahName}` : ''}
          </Text>
        </View>
        <View style={[styles.badge, openSession ? styles.badgeOpen : styles.badgeIdle]}>
          <Text
            style={[styles.badgeLabel, openSession ? styles.badgeOpenLabel : styles.badgeIdleLabel]}
          >
            {badgeLabel}
          </Text>
        </View>
      </View>
      {activeSession ? (
        <Text style={styles.rowMeta}>
          {openSession ? 'Berlangsung' : 'Jadwal berikutnya'}: {formatSessionRange(activeSession)}
        </Text>
      ) : (
        <Text style={styles.rowMeta}>Belum ada jadwal.</Text>
      )}
    </Card>
  );
}

function ScheduleRow({ session, labName }: { session: Session; labName: string }) {
  const ongoing = session.status === 'open';
  return (
    <Card style={styles.rowCard}>
      <View style={styles.rowHeader}>
        <View style={styles.rowInfo}>
          <Text style={styles.rowTitle}>{session.topik || 'Tanpa topik'}</Text>
          <Text style={styles.rowMeta}>{labName}</Text>
          <Text style={styles.rowMeta}>{formatSessionRange(session)}</Text>
        </View>
        <View style={[styles.badge, ongoing ? styles.badgeOpen : styles.badgeIdle]}>
          <Text style={[styles.badgeLabel, ongoing ? styles.badgeOpenLabel : styles.badgeIdleLabel]}>
            {ongoing ? 'Berlangsung' : 'Akan datang'}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function ClosedSessionRow({ session, labName }: { session: Session; labName: string }) {
  return (
    <View style={styles.historyRow}>
      <Text style={styles.rowTitle}>{session.topik || 'Tanpa topik'}</Text>
      <Text style={styles.rowMeta}>{labName}</Text>
      <Text style={styles.rowMeta}>{formatSessionRange(session)}</Text>
    </View>
  );
}

export default function AslabDashboard() {
  const labs = useAslabLabs();
  const labsSync = useAslabLabsSync();
  const labsError = useAslabLabsError();
  const sessions = useAslabSessions();
  const sessionsSync = useAslabSessionsSync();
  const sessionsError = useAslabSessionsError();
  const bills = useAslabBills();
  const billsSync = useAslabBillsSync();
  const billsError = useAslabBillsError();
  const mataKuliah = useAslabMataKuliah();
  const startListenActivity = useAslabStore((s) => s.startListenActivity);

  const [period, setPeriod] = useState<Period>('day');

  const loading =
    labsSync === 'idle' ||
    labsSync === 'loading' ||
    sessionsSync === 'idle' ||
    sessionsSync === 'loading' ||
    billsSync === 'idle' ||
    billsSync === 'loading';

  const activityError = sessionsSync === 'error' || billsSync === 'error';
  const error = labsSync === 'error' || activityError;
  const errorMessage = labsError ?? sessionsError ?? billsError ?? 'Gagal memuat dashboard.';

  const data = useMemo(() => {
    const now = new Date();
    const nowMs = now.getTime();
    const periodStart = startOfPeriod(period, now);

    const labNameById = new Map(labs.map((lab) => [lab.id, lab.nama]));
    const mataKuliahNameById = new Map(mataKuliah.map((mk) => [mk.id, mk.nama]));

    const praktikanEmails = new Set<string>();
    for (const lab of labs) {
      for (const email of lab.praktikanEmails ?? []) {
        praktikanEmails.add(normalizeEmail(email));
      }
    }

    const openSessions = sessions
      .filter((session) => session.status === 'open')
      .sort((a, b) => a.startAt.localeCompare(b.startAt));

    const upcomingSessions = sessions
      .filter(
        (session) =>
          session.status === 'scheduled' && new Date(session.startAt).getTime() >= nowMs,
      )
      .sort((a, b) => a.startAt.localeCompare(b.startAt));

    const openByLab = new Map<string, Session>();
    for (const session of openSessions) {
      if (session.labId && !openByLab.has(session.labId)) {
        openByLab.set(session.labId, session);
      }
    }

    const nextByLab = new Map<string, Session>();
    for (const session of upcomingSessions) {
      if (session.labId && !nextByLab.has(session.labId)) {
        nextByLab.set(session.labId, session);
      }
    }

    const closedSessions = sessions
      .filter(
        (session) => session.status === 'closed' && sessionTime(session) >= periodStart,
      )
      .sort((a, b) => sessionTime(b) - sessionTime(a));

    const periodBills = bills.filter((bill) => {
      const time = new Date(bill.createdAt).getTime();
      return !Number.isNaN(time) && time >= periodStart;
    });
    const paidBills = periodBills.filter((bill) => bill.status === 'success');
    const unpaidBills = periodBills.filter((bill) => bill.status !== 'success');
    const totalAmount = periodBills.reduce((sum, bill) => sum + bill.amount, 0);
    const paidAmount = paidBills.reduce((sum, bill) => sum + bill.amount, 0);

    const schedule = [...openSessions, ...upcomingSessions.slice(0, 5)];

    return {
      labNameById,
      mataKuliahNameById,
      praktikanCount: praktikanEmails.size,
      openSessions,
      openByLab,
      nextByLab,
      closedSessions,
      periodBills,
      paidBills,
      unpaidBills,
      totalAmount,
      paidAmount,
      schedule,
    };
  }, [labs, sessions, bills, mataKuliah, period]);

  if (loading) {
    return <LoadingState label="Memuat dashboard…" />;
  }

  if (error) {
    return (
      <SyncErrorState
        message={errorMessage}
        onRetry={activityError ? () => startListenActivity(labs.map((lab) => lab.id)) : undefined}
      />
    );
  }

  const labName = (labId: string | undefined): string =>
    (labId ? data.labNameById.get(labId) : undefined) ?? 'Lab tidak ditemukan';

  return (
    <View style={styles.container}>
      <View style={styles.statsGrid}>
        <StatTile label="Lab" value={String(labs.length)} />
        <StatTile label="Praktikan" value={String(data.praktikanCount)} />
        <StatTile label="Sesi dibuka" value={String(data.openSessions.length)} />
      </View>

      <Text style={styles.sectionTitle}>Status Lab</Text>
      {labs.length === 0 ? (
        <Text style={styles.emptyText}>Belum ada lab pada mata kuliah Aslab.</Text>
      ) : (
        <View style={styles.list}>
          {labs.map((lab) => (
            <LabStatusRow
              key={lab.id}
              lab={lab}
              mataKuliahName={
                lab.mataKuliahId ? data.mataKuliahNameById.get(lab.mataKuliahId) ?? '' : ''
              }
              openSession={data.openByLab.get(lab.id)}
              nextSession={data.nextByLab.get(lab.id)}
            />
          ))}
        </View>
      )}

      <Text style={styles.sectionTitle}>Jadwal berlangsung & akan datang</Text>
      {data.schedule.length === 0 ? (
        <Text style={styles.emptyText}>Belum ada sesi yang berlangsung atau akan datang.</Text>
      ) : (
        <View style={styles.list}>
          {data.schedule.map((session) => (
            <ScheduleRow key={session.id} session={session} labName={labName(session.labId)} />
          ))}
        </View>
      )}

      <Text style={styles.sectionTitle}>Riwayat & keuangan</Text>
      <View style={styles.chips} role="radiogroup" aria-label="Periode riwayat">
        {PERIODS.map((item) => (
          <Chip
            key={item}
            label={PERIOD_LABEL[item]}
            selected={period === item}
            onPress={() => setPeriod(item)}
          />
        ))}
      </View>

      <View style={styles.statsGrid}>
        <StatTile label="Sesi ditutup" value={String(data.closedSessions.length)} />
        <StatTile label="Tagihan" value={String(data.periodBills.length)} />
        <StatTile label="Lunas" value={String(data.paidBills.length)} />
        <StatTile label="Belum lunas" value={String(data.unpaidBills.length)} />
        <StatTile label="Total nominal" value={formatRupiah(data.totalAmount)} />
        <StatTile label="Nominal lunas" value={formatRupiah(data.paidAmount)} />
      </View>

      <Text style={styles.subSectionTitle}>Sesi ditutup</Text>
      {data.closedSessions.length === 0 ? (
        <Text style={styles.emptyText}>Belum ada sesi ditutup pada periode ini.</Text>
      ) : (
        <View style={styles.list}>
          {data.closedSessions.slice(0, 10).map((session) => (
            <ClosedSessionRow
              key={session.id}
              session={session}
              labName={labName(session.labId)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  statTile: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  statValue: { ...typography.heading, color: colors.text },
  statLabel: { ...typography.caption, color: colors.textMuted },
  sectionTitle: {
    ...typography.label,
    color: colors.text,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  subSectionTitle: {
    ...typography.label,
    color: colors.text,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  emptyText: { ...typography.caption, color: colors.textMuted },
  list: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowCard: { gap: spacing.xs },
  rowHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  rowInfo: { flex: 1, gap: spacing.xs },
  rowTitle: { ...typography.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...typography.caption, color: colors.textMuted },
  badge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeOpen: { backgroundColor: colors.feedback.success.bg },
  badgeIdle: { backgroundColor: colors.surfaceMuted },
  badgeLabel: { ...typography.caption, fontWeight: '600' },
  badgeOpenLabel: { color: colors.feedback.success.text },
  badgeIdleLabel: { color: colors.textMuted },
  historyRow: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
