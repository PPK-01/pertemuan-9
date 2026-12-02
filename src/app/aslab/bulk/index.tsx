import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { colors } from '@/theme/colors';
import { layout, radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { BulkKind } from '@/types/bulk';
import { useAslabLabs, useAslabMataKuliah } from '@/store/aslabStore';

export default function AslabBulkIndex() {
  const mataKuliah = useAslabMataKuliah();
  const labs = useAslabLabs();
  const [kind, setKind] = useState<BulkKind | null>(null);

  function chooseLab(mkId: string, mkNama: string) {
    router.push({ pathname: '/aslab/bulk/lab', params: { mkId, mkNama } } as unknown as Href);
  }

  function chooseMember(labId: string, labNama: string) {
    const pathname = kind === 'asprak' ? '/aslab/bulk/asprak' : '/aslab/bulk/praktikan';
    router.push({ pathname, params: { labId, labNama } } as unknown as Href);
  }

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/aslab');
    }
  };

  return (
    <View style={styles.container}>
      <AppBar subtitle="Bulk Insert" canGoBack onGoBack={goBack} />
      <Screen scroll edges={['left', 'right', 'bottom']}>
        <Text style={styles.title}>Bulk Insert</Text>
        <Text style={styles.subtitle}>Pilih jenis bulk insert lalu lanjut ke alur review.</Text>
        <View style={styles.actions}>
          <Button
            label="Bulk Lab"
            onPress={() => setKind('lab')}
            variant={kind === 'lab' ? 'primary' : 'secondary'}
          />
          <Button
            label="Bulk Praktikan"
            onPress={() => setKind('praktikan')}
            variant={kind === 'praktikan' ? 'primary' : 'secondary'}
          />
          <Button
            label="Bulk Asprak"
            onPress={() => setKind('asprak')}
            variant={kind === 'asprak' ? 'primary' : 'secondary'}
          />
        </View>

        {kind === 'lab' ? (
          <View style={styles.list}>
            <Text style={styles.listTitle}>Pilih mata kuliah</Text>
            {mataKuliah.length === 0 ? (
              <EmptyState title="Belum ada mata kuliah" message="Anda belum terhubung dengan mata kuliah." />
            ) : (
              mataKuliah.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() => chooseLab(item.id, item.nama)}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  role="button"
                  accessibilityLabel={`${item.kode} ${item.nama}`}
                >
                  <Text style={styles.rowTitle}>{item.kode}</Text>
                  <Text style={styles.rowSubtitle}>{item.nama}</Text>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {kind === 'praktikan' || kind === 'asprak' ? (
          <View style={styles.list}>
            <Text style={styles.listTitle}>Pilih lab tujuan</Text>
            {labs.length === 0 ? (
              <EmptyState title="Belum ada lab" message="Tambahkan lab terlebih dahulu." />
            ) : (
              labs.map((item) => {
                const count = (kind === 'asprak' ? item.asprakEmails : item.praktikanEmails)?.length ?? 0;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => chooseMember(item.id, item.nama)}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    role="button"
                    accessibilityLabel={`Lab ${item.nama}`}
                  >
                    <Text style={styles.rowTitle}>{item.nama}</Text>
                    <Text style={styles.rowSubtitle}>
                      {count > 0 ? `${count} ${kind}` : `Belum ada ${kind}`}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { ...typography.heading, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted },
  actions: { gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.md },
  list: { gap: spacing.sm },
  listTitle: { ...typography.label, color: colors.text },
  row: {
    minHeight: layout.minTouch,
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  pressed: { opacity: 0.7 },
  rowTitle: { ...typography.body, color: colors.text, fontWeight: '600' },
  rowSubtitle: { ...typography.caption, color: colors.textMuted },
});
