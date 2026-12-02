import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { IdentityCard } from '@/components/ui/IdentityCard';
import { Screen } from '@/components/ui/Screen';
import { TextField } from '@/components/ui/TextField';
import { KeluarSheet } from '@/features/asisten/KeluarSheet';
import {
  clearBarkKeyLocally,
  getSavedBarkKey,
  parseBarkKey,
  saveBarkKeyLocally,
  sendBarkNotification,
  toBarkDeviceToken,
} from '@/services/bark';
import {
  canAskNotifPermissionAgain,
  getAndroidDeviceTokenResult,
  getCachedDeviceToken,
  getNotifPermission,
  openNotificationSettings,
  removeDeviceToken,
  requestNotifPermission,
  saveDeviceToken,
} from '@/services/notifications';
import { sendTestAndroidPush } from '@/services/push';
import {
  useAppStore,
  useAttendanceByUser,
  useCurrentUser,
  useIzinByUser,
  useLabsForPraktikan,
  useNotifPermission,
  useSessionsForUser,
} from '@/store/appStore';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';

export default function PraktikanProfilScreen() {
  const currentUser = useCurrentUser();
  const userId = currentUser?.id ?? '';
  const logout = useAppStore((state) => state.logout);

  const sessions = useSessionsForUser(userId);
  const attendances = useAttendanceByUser(userId);
  const izinList = useIzinByUser(userId);
  const memberLabs = useLabsForPraktikan();
  const memberLabLabel =
    memberLabs.length > 0 ? memberLabs.map((l) => l.nama).join(', ') : 'Belum terdaftar di lab';

  const [keluarVisible, setKeluarVisible] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [keluarError, setKeluarError] = useState<string | null>(null);

  const [barkInput, setBarkInput] = useState('');
  const [savedBarkKey, setSavedBarkKey] = useState<string | null>(null);
  const [barkBusy, setBarkBusy] = useState(false);
  const [barkFeedback, setBarkFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const notifPermission = useNotifPermission();
  const setNotifPermission = useAppStore((state) => state.setNotifPermission);
  const [androidToken, setAndroidToken] = useState<string | null>(() =>
    Platform.OS === 'android' ? getCachedDeviceToken() : null,
  );
  const [androidBusy, setAndroidBusy] = useState(false);
  const [androidFeedback, setAndroidFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !userId) return;
    let active = true;
    getSavedBarkKey(userId).then((key) => {
      if (!active) return;
      if (key) {
        setSavedBarkKey(key);
        setBarkInput(key);
        void saveDeviceToken(userId, toBarkDeviceToken(key));
      } else {
        setSavedBarkKey(null);
        setBarkInput('');
      }
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !userId) return;
    let active = true;
    void (async () => {
      const perm = await getNotifPermission();
      if (!active) return;
      setNotifPermission(perm);
      if (perm === 'granted') {
        const res = await getAndroidDeviceTokenResult();
        if (!active) return;
        if (res.ok) {
          setAndroidToken(res.token);
          await saveDeviceToken(userId, res.token);
        } else {
          setAndroidFeedback({ tone: 'error', message: res.reason });
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [userId, setNotifPermission]);

  const hadirCount = attendances.length;
  const izinApprovedCount = useMemo(
    () => izinList.filter((i) => i.status === 'approved').length,
    [izinList],
  );
  const totalSesi = sessions.length;

  const handleSaveBarkKey = async () => {
    const parsed = parseBarkKey(barkInput);
    if (!parsed) {
      setBarkFeedback({
        tone: 'error',
        message: 'Format Bark Key tidak valid. Tempel key atau URL dari aplikasi Bark.',
      });
      return;
    }

    setBarkBusy(true);
    setBarkFeedback(null);
    try {
      await saveBarkKeyLocally(userId, parsed);
      const res = await saveDeviceToken(userId, toBarkDeviceToken(parsed));
      if (!res.ok) {
        setBarkFeedback({
          tone: 'error',
          message: res.message || 'Gagal mendaftarkan Bark Key ke server.',
        });
        return;
      }
      setSavedBarkKey(parsed);
      setBarkInput(parsed);
      setBarkFeedback({
        tone: 'success',
        message: 'Bark Key tersimpan dan siap menerima notifikasi.',
      });
    } finally {
      setBarkBusy(false);
    }
  };

  const handleTestBark = async () => {
    if (!savedBarkKey) return;
    setBarkBusy(true);
    setBarkFeedback(null);
    try {
      const res = await sendBarkNotification(
        savedBarkKey,
        'Tes Notifikasi Rawuh',
        'Notifikasi Bark berhasil terhubung ke LiveContainer.',
      );
      setBarkFeedback(
        res.ok
          ? { tone: 'success', message: 'Notifikasi uji terkirim! Periksa banner iPhone kamu.' }
          : { tone: 'error', message: 'Gagal mengirim uji notifikasi. Periksa key Bark kamu.' },
      );
    } finally {
      setBarkBusy(false);
    }
  };

  const handleRemoveBarkKey = async () => {
    if (!savedBarkKey) return;
    setBarkBusy(true);
    setBarkFeedback(null);
    try {
      await removeDeviceToken(userId, toBarkDeviceToken(savedBarkKey));
      await clearBarkKeyLocally(userId);
      setSavedBarkKey(null);
      setBarkInput('');
      setBarkFeedback({
        tone: 'success',
        message: 'Bark Key dihapus dari perangkat ini.',
      });
    } finally {
      setBarkBusy(false);
    }
  };

  const handleSyncAndroidPush = async () => {
    setAndroidBusy(true);
    setAndroidFeedback(null);
    try {
      let perm = await getNotifPermission();
      if (perm !== 'granted') {
        const canAsk = await canAskNotifPermissionAgain();
        if (perm === 'denied' && !canAsk) {
          await openNotificationSettings();
          setAndroidFeedback({
            tone: 'error',
            message: 'Aktifkan izin notifikasi Rawuh di Pengaturan Android, lalu kembali ke layar ini.',
          });
          return;
        }
        perm = await requestNotifPermission(false);
      }
      setNotifPermission(perm);
      if (perm !== 'granted') {
        setAndroidFeedback({
          tone: 'error',
          message: 'Izin notifikasi belum diberikan. Aktifkan di Pengaturan perangkat.',
        });
        return;
      }

      const tokenRes = await getAndroidDeviceTokenResult();
      if (!tokenRes.ok) {
        setAndroidFeedback({ tone: 'error', message: tokenRes.reason });
        return;
      }
      const saveRes = await saveDeviceToken(userId, tokenRes.token);
      if (!saveRes.ok) {
        setAndroidFeedback({
          tone: 'error',
          message: saveRes.message || 'Gagal menyimpan token notifikasi Android.',
        });
        return;
      }
      setAndroidToken(tokenRes.token);
      setAndroidFeedback({
        tone: 'success',
        message: 'Token notifikasi Android aktif dan siap menerima push.',
      });
    } finally {
      setAndroidBusy(false);
    }
  };

  const handleTestAndroidNotif = async () => {
    if (!androidToken) return;
    setAndroidBusy(true);
    setAndroidFeedback(null);
    try {
      const res = await sendTestAndroidPush(androidToken);
      setAndroidFeedback({
        tone: res.ok ? 'success' : 'error',
        message: res.message,
      });
    } finally {
      setAndroidBusy(false);
    }
  };

  const confirmKeluar = async () => {
    setKeluarError(null);
    setLoggingOut(true);
    try {
      await logout();
      setKeluarVisible(false);
      router.replace('/(auth)/login');
    } catch {
      setKeluarError('Gagal keluar. Coba lagi.');
    } finally {
      setLoggingOut(false);
    }
  };

  if (!currentUser) {
    return (
      <View style={styles.container}>
        <AppBar subtitle="Profil" />
        <Screen edges={['left', 'right', 'bottom']}>
          <EmptyState
            title="Identitas tidak ditemukan"
            message="Silakan masuk kembali ke akun praktikan."
            action={{ label: 'Masuk', onPress: () => router.replace('/(auth)/login') }}
          />
        </Screen>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppBar
        subtitle="Profil Saya"
        canGoBack
        onGoBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/praktikan/jadwal');
          }
        }}
      />

      <Screen noPadding edges={['left', 'right']}>
        <View style={styles.scrollBody}>
          {/* Kartu Identitas */}
          <IdentityCard
            name={currentUser.name}
            keyInfo={
              memberLabs.length > 0 ? memberLabs.map((l) => l.nama).join(' · ') : 'Praktikan'
            }
            supportingInfo="Laboratorium Komputer"
            actionLabel="Keluar"
            onAction={() => setKeluarVisible(true)}
          />

          {/* Ringkasan Kehadiran */}
          <View style={styles.summaryRow}>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryNumber}>{hadirCount}</Text>
              <Text style={styles.summaryLabel}>Total Hadir</Text>
            </View>
            <View style={[styles.summaryCard, styles.summaryCardIzin]}>
              <Text style={[styles.summaryNumber, styles.summaryNumberIzin]}>
                {izinApprovedCount}
              </Text>
              <Text style={styles.summaryLabel}>Izin Diterima</Text>
            </View>
            <View style={styles.summaryCard}>
              <Text style={styles.summaryNumber}>{totalSesi}</Text>
              <Text style={styles.summaryLabel}>Total Sesi</Text>
            </View>
          </View>

          {/* Detail Informasi Akun */}
          <Card>
            <Text style={styles.sectionTitle}>Informasi Akun</Text>
            <View style={styles.infoList}>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Nama Lengkap</Text>
                <Text style={styles.infoValue}>{currentUser.name}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Email Kampus</Text>
                <Text style={styles.infoValue}>{currentUser.email}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Laboratorium</Text>
                <Text style={styles.infoValue}>{memberLabLabel}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Peran Akun</Text>
                <Text style={styles.infoValue}>Praktikan</Text>
              </View>
            </View>
          </Card>

          {/* Panduan Singkat */}
          <Card>
            <Text style={styles.sectionTitle}>Panduan Presensi</Text>
            <Text style={styles.guideText}>
              • Pastikan kamu hadir di lab tepat waktu sebelum sesi ditutup oleh asisten.{'\n'}
              • Masukkan kode 4 digit yang ditampilkan oleh asisten di depan kelas.{'\n'}
              • Jika berhalangan hadir, ajukan izin melalui tab Izin sebelum sesi selesai.
            </Text>
          </Card>

          {/* Setup Notifikasi iOS LiveContainer via Bark */}
          {Platform.OS === 'ios' && (
            <Card>
              <Text style={styles.sectionTitle}>Notifikasi iOS (Bark Relay)</Text>
              <Text style={styles.guideText}>
                Khusus pengguna LiveContainer iOS, masukkan Device Key dari aplikasi Bark agar
                notifikasi sesi dan izin tetap masuk di layar kunci.
              </Text>
              <View style={styles.barkForm}>
                <TextField
                  label="Bark Device Key / URL"
                  value={barkInput}
                  onChangeText={setBarkInput}
                  placeholder="Contoh: xYz12345AbCd atau https://api.day.app/..."
                  autoCapitalize="none"
                  autoCorrect={false}
                  disabled={barkBusy}
                />
                {barkFeedback && (
                  <Text
                    style={[
                      styles.barkFeedback,
                      barkFeedback.tone === 'error'
                        ? styles.barkFeedbackError
                        : styles.barkFeedbackSuccess,
                    ]}
                  >
                    {barkFeedback.message}
                  </Text>
                )}
                <View style={styles.barkActions}>
                  <Button
                    label={savedBarkKey ? 'Perbarui Key' : 'Simpan & Aktifkan'}
                    onPress={handleSaveBarkKey}
                    loading={barkBusy}
                    disabled={barkBusy || !barkInput.trim()}
                    style={styles.barkActionBtn}
                  />
                  {savedBarkKey && (
                    <Button
                      label="Tes"
                      variant="secondary"
                      onPress={handleTestBark}
                      disabled={barkBusy}
                    />
                  )}
                  {savedBarkKey && (
                    <Button
                      label="Hapus"
                      variant="danger"
                      onPress={handleRemoveBarkKey}
                      disabled={barkBusy}
                    />
                  )}
                </View>
              </View>
            </Card>
          )}

          {/* Status & Uji Notifikasi Push Android */}
          {Platform.OS === 'android' && (
            <Card>
              <Text style={styles.sectionTitle}>Notifikasi Android</Text>
              <View style={styles.infoList}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Izin Perangkat</Text>
                  <Text style={styles.infoValue}>
                    {notifPermission === 'granted'
                      ? 'Diizinkan'
                      : notifPermission === 'denied'
                        ? 'Ditolak'
                        : 'Belum diizinkan'}
                  </Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Token Push</Text>
                  <Text style={styles.infoValue}>
                    {androidToken ? 'Terdaftar' : 'Belum terdaftar'}
                  </Text>
                </View>
              </View>
              <View style={styles.barkForm}>
                {androidFeedback && (
                  <Text
                    style={[
                      styles.barkFeedback,
                      androidFeedback.tone === 'error'
                        ? styles.barkFeedbackError
                        : styles.barkFeedbackSuccess,
                    ]}
                  >
                    {androidFeedback.message}
                  </Text>
                )}
                <View style={styles.barkActions}>
                  <Button
                    label={
                      notifPermission === 'granted' ? 'Perbarui Token' : 'Aktifkan Notifikasi'
                    }
                    onPress={handleSyncAndroidPush}
                    loading={androidBusy}
                    disabled={androidBusy}
                    style={styles.barkActionBtn}
                  />
                  {androidToken && (
                    <Button
                      label="Tes"
                      variant="secondary"
                      onPress={handleTestAndroidNotif}
                      disabled={androidBusy}
                    />
                  )}
                </View>
              </View>
            </Card>
          )}

          {/* Tombol Logout Utama */}
          <Button
            label="Keluar dari Akun"
            variant="danger"
            onPress={() => setKeluarVisible(true)}
          />

          <Text style={styles.versionText}>Rawuh Mobile • v1.0.0</Text>
        </View>
      </Screen>

      <KeluarSheet
        visible={keluarVisible}
        loading={loggingOut}
        errorMessage={keluarError}
        onClose={() => setKeluarVisible(false)}
        onConfirm={confirmKeluar}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollBody: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  summaryCardIzin: {
    backgroundColor: colors.surfaceMuted,
  },
  summaryNumber: {
    ...typography.heading,
    fontSize: 22,
    fontWeight: '700',
    color: colors.primary,
    fontVariant: ['tabular-nums'],
  },
  summaryNumberIzin: {
    color: colors.feedback.info.text,
  },
  summaryLabel: {
    ...typography.caption,
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '600',
    textAlign: 'center',
  },
  sectionTitle: {
    ...typography.label,
    color: colors.primary,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  infoList: {
    gap: spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  infoLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  infoValue: {
    ...typography.body,
    fontSize: typography.label.fontSize,
    fontWeight: '600',
    color: colors.text,
  },
  guideText: {
    ...typography.body,
    fontSize: 13,
    lineHeight: 20,
    color: colors.textMuted,
  },
  barkForm: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  barkFeedback: {
    ...typography.caption,
    fontSize: typography.caption.fontSize,
    fontWeight: '600',
  },
  barkFeedbackSuccess: {
    color: colors.feedback.success.text,
  },
  barkFeedbackError: {
    color: colors.feedback.danger.text,
  },
  barkActions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  barkActionBtn: {
    flex: 1,
  },
  versionText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
});