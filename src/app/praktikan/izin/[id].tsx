import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { IzinStatusBadge } from '@/components/izin/IzinStatusBadge';
import { isLabsLoading, pickLabName } from '@/components/session/labText';
import { SessionInfo } from '@/components/session/SessionInfo';
import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { SyncErrorState } from '@/components/ui/SyncErrorState';
import { useSyncRetry } from '@/features/asisten/useSyncRetry';
import { IZIN_STATUS_DESCRIPTION } from '@/features/praktikan/izinMessages';
import { useIzinById, useLabForSession, useSessionById, useSyncState } from '@/store/appStore';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { formatDateTime } from '@/utils/time';

const IZIN_SYNC_KEYS = ['izin'] as const;

const goBack = () =>
  router.canGoBack() ? router.back() : router.replace('/praktikan/izin');

export default function DetailIzinScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const izinId = Array.isArray(params.id) ? params.id[0] ?? '' : params.id ?? '';

  const izin = useIzinById(izinId);
  const izinSync = useSyncState('izin');
  const izinRetry = useSyncRetry(IZIN_SYNC_KEYS);
  const session = useSessionById(izin?.sessionId ?? '');
  const lab = useLabForSession(session?.id);
  const labsLoading = isLabsLoading(useSyncState('labs'));
  const labName = pickLabName(session?.labId, lab?.nama, labsLoading);

  if (!izin) {
    const loading = izinSync === 'idle' || izinSync === 'loading';
    return (
      <View style={styles.container}>
        <AppBar subtitle="Detail Izin" canGoBack onGoBack={goBack} />
        <Screen edges={['left', 'right', 'bottom']}>
          {loading ? (
            <LoadingState label="Memuat detail izin…" />
          ) : izinRetry.visible ? (
            <SyncErrorState
              message={izinRetry.message}
              onRetry={izinRetry.retry}
              retrying={izinRetry.retrying}
            />
          ) : (
            <EmptyState
              title="Pengajuan tidak ditemukan"
              message="Data izin yang kamu cari tidak terdaftar."
              action={{ label: 'Kembali ke Daftar Izin', onPress: goBack }}
            />
          )}
        </Screen>
      </View>
    );
  }

  const statusDesc = IZIN_STATUS_DESCRIPTION[izin.status] ?? '';

  return (
    <View style={styles.container}>
      <AppBar subtitle="Detail Izin" canGoBack onGoBack={goBack} />

      <Screen edges={['left', 'right', 'bottom']}>
        <View style={styles.content}>
          {/* Status Banner Card */}
          <View
            style={[
              styles.statusCard,
              izin.status === 'approved' && styles.statusCardApproved,
              izin.status === 'rejected' && styles.statusCardRejected,
            ]}
          >
            <View style={styles.badgeRow}>
              <IzinStatusBadge status={izin.status} />
            </View>
            <Text style={styles.statusDescription}>{statusDesc}</Text>
            <Text style={styles.statusTime}>Diajukan pada: {formatDateTime(izin.createdAt)}</Text>
          </View>

          {/* Keputusan Asisten (Bila Sudah Direview) */}
          {izin.review ? (
            <Card>
              <Text style={styles.sectionHeader}>Keputusan Asisten Lab</Text>
              <View style={styles.reviewContent}>
                <View style={styles.reviewRow}>
                  <Text style={styles.reviewLabel}>Hasil:</Text>
                  <Text
                    style={[
                      styles.reviewDecision,
                      izin.review.keputusan === 'approved'
                        ? styles.decisionApproved
                        : styles.decisionRejected,
                    ]}
                  >
                    {izin.review.keputusan === 'approved' ? 'DISETUJUI' : 'DITOLAK'}
                  </Text>
                </View>

                {izin.review.catatan ? (
                  <View style={styles.noteBox}>
                    <Text style={styles.noteTitle}>Catatan Asisten:</Text>
                    <Text style={styles.noteBody}>&ldquo;{izin.review.catatan}&rdquo;</Text>
                  </View>
                ) : null}

                <Text style={styles.reviewTime}>
                  Diverifikasi: {formatDateTime(izin.review.reviewedAt)}
                </Text>
              </View>
            </Card>
          ) : null}

          {/* Sesi Terkait */}
          {session ? (
            <Card>
              <Text style={styles.sectionHeader}>Sesi Praktikum Terkait</Text>
              <SessionInfo session={session} labName={labName} />
            </Card>
          ) : null}

          {/* Alasan yang Diajukan */}
          <Card>
            <Text style={styles.sectionHeader}>Alasan Ketidakhadiran</Text>
            <View style={styles.alasanBox}>
              <Text style={styles.alasanText}>{izin.alasan}</Text>
            </View>
          </Card>

          <Button
            label="Kembali ke Daftar Izin"
            variant="secondary"
            onPress={() => router.replace('/praktikan/izin')}
          />
        </View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.lg,
  },
  statusCard: {
    backgroundColor: colors.surfaceMuted,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  statusCardApproved: {
    backgroundColor: colors.feedbackSubtle.success.bg,
    borderColor: colors.feedbackSubtle.success.border,
  },
  statusCardRejected: {
    backgroundColor: colors.feedbackSubtle.danger.bg,
    borderColor: colors.feedbackSubtle.danger.border,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs / 2,
  },
  statusDescription: {
    ...typography.body,
    fontSize: typography.label.fontSize,
    color: colors.textMuted,
    lineHeight: 20,
    marginTop: 2,
  },
  statusTime: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  sectionHeader: {
    ...typography.label,
    color: colors.primary,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  reviewContent: {
    gap: spacing.sm,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  reviewLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  reviewDecision: {
    ...typography.caption,
    fontWeight: '700',
  },
  decisionApproved: {
    color: colors.izin.approved.text,
  },
  decisionRejected: {
    color: colors.izin.rejected.text,
  },
  noteBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: 2,
  },
  noteTitle: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  noteBody: {
    ...typography.body,
    fontSize: typography.label.fontSize,
    color: colors.text,
    fontStyle: 'italic',
  },
  reviewTime: {
    ...typography.caption,
    color: colors.textMuted,
  },
  alasanBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  alasanText: {
    ...typography.body,
    color: colors.text,
    lineHeight: 22,
  },
});
