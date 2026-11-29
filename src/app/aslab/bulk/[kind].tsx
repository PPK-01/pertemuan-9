import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { BULK_KIND_LIST, type BulkKind } from '@/types/bulk';
import type { BulkLabValues, BulkRow } from '@/types/bulk';
import { submitBulkLabInsert, submitBulkMemberInsert } from '@/services/aslab';
import { useAslabLabs } from '@/store/aslabStore';
import { useAppStore } from '@/store/appStore';
import { normalizeEmail } from '@/constants/denda';
import BulkImportScreen from '@/features/bulk/components/BulkImportScreen';

type BulkImportRouteParams = {
  kind: string;
  labId?: string;
  labNama?: string;
  mkId?: string;
  mkNama?: string;
};

export default function AslabBulkImportScreen() {
  const params = useLocalSearchParams<BulkImportRouteParams>();
  const kind = BULK_KIND_LIST.includes(params.kind as BulkKind) ? (params.kind as BulkKind) : null;

  const labs = useAslabLabs();
  const users = useAppStore((s) => s.users);
  const currentUser = useAppStore((s) => s.currentUser);

  const existingLabNames = useMemo(() => labs.map((l) => l.nama), [labs]);
  const knownEmails = useMemo(() => {
    const set = new Set<string>();
    for (const user of users) {
      set.add(normalizeEmail(user.email));
    }
    for (const lab of labs) {
      for (const email of lab.praktikanEmails ?? []) {
        set.add(normalizeEmail(email));
      }
      for (const email of lab.asprakEmails ?? []) {
        set.add(normalizeEmail(email));
      }
    }
    return set;
  }, [labs, users]);

  const [submitting, setSubmitting] = useState(false);

  const handleSubmitLab = async (rows: BulkRow<BulkLabValues>[]) => {
    setSubmitting(true);
    const res = await submitBulkLabInsert(String(params.mkId ?? ''), rows, currentUser?.id ?? '');
    setSubmitting(false);
    const acceptedCount = rows.filter((r) => r.status === 'accepted').length;
    if (res.ok) {
      Alert.alert('Berhasil', `${acceptedCount} lab berhasil disimpan.`);
      return;
    }
    Alert.alert('Gagal', res.message);
  };

  const handleSubmitMember = async (rows: BulkRow<{ email: string }>[]) => {
    if (!params.labId) {
      Alert.alert('Info', 'Pilih lab tujuan terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    const res = await submitBulkMemberInsert(
      String(params.labId),
      kind === 'asprak' ? 'asprak' : 'praktikan',
      rows,
      currentUser?.id ?? '',
    );
    setSubmitting(false);
    const acceptedCount = rows.filter((r) => r.status === 'accepted').length;
    if (res.ok) {
      Alert.alert('Berhasil', `${acceptedCount} anggota berhasil disimpan.`);
      return;
    }
    Alert.alert('Gagal', res.message);
  };

  const back = () => router.back();

  if (kind === 'lab') {
    return (
      <View style={styles.container}>
        <AppBar subtitle="Bulk Lab" canGoBack onGoBack={back} />
        <Screen scroll edges={['left', 'right', 'bottom']}>
          <BulkImportScreen<BulkLabValues>
            kind="lab"
            onSubmit={handleSubmitLab}
            submitting={submitting}
            knownEmails={knownEmails}
            existingLabNames={existingLabNames}
          />
        </Screen>
      </View>
    );
  }

  if (kind === 'praktikan') {
    return (
      <View style={styles.container}>
        <AppBar subtitle="Bulk Praktikan" canGoBack onGoBack={back} />
        <Screen scroll edges={['left', 'right', 'bottom']}>
          <BulkImportScreen<{ email: string }>
            kind="praktikan"
            onSubmit={handleSubmitMember}
            submitting={submitting}
            knownEmails={knownEmails}
          />
        </Screen>
      </View>
    );
  }

  if (kind === 'asprak') {
    return (
      <View style={styles.container}>
        <AppBar subtitle="Bulk Asprak" canGoBack onGoBack={back} />
        <Screen scroll edges={['left', 'right', 'bottom']}>
          <BulkImportScreen<{ email: string }>
            kind="asprak"
            onSubmit={handleSubmitMember}
            submitting={submitting}
            knownEmails={knownEmails}
          />
        </Screen>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <AppBar subtitle="Bulk Import" canGoBack onGoBack={back} />
      <Screen scroll edges={['left', 'right', 'bottom']}>
        <Text style={styles.title}>Bulk Import</Text>
        <Text style={styles.subtitle}>Jenis bulk insert tidak valid.</Text>
        <Button
          label="Kembali"
          onPress={() => router.back()}
          variant="secondary"
        />
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { ...typography.heading, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted },
});
