import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { Href } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { type BulkKind } from '@/types/bulk';
import { useAslabLabs, useAslabMataKuliah } from '@/store/aslabStore';

export default function AslabBulkIndex() {
  const mataKuliah = useAslabMataKuliah();
  const labs = useAslabLabs();
  const [kind, setKind] = useState<BulkKind | null>(null);

  function chooseLab(mkId: string, mkNama: string) {
    router.push({ pathname: '/aslab/bulk/lab', params: { mkId, mkNama } } as unknown as Href);
  }

  function chooseMember(labId: string, labNama: string) {
    if (kind === 'asprak') {
      router.push({ pathname: '/aslab/bulk/asprak', params: { labId, labNama } } as unknown as Href);
      return;
    }
    router.push({ pathname: '/aslab/bulk/praktikan', params: { labId, labNama } } as unknown as Href);
  }

  return (
    <View style={styles.container}>
      <AppBar subtitle="Bulk Insert" canGoBack onGoBack={() => router.back()} />
      <Screen scroll edges={['left', 'right', 'bottom']}>
        <Text style={styles.title}>Bulk Insert</Text>
        <Text style={styles.subtitle}>Pilih jenis bulk insert lalu lanjut ke alur review.</Text>
        <View style={styles.actions}>
          <Button label="Bulk Lab" onPress={() => setKind('lab')} />
          <Button label="Bulk Praktikan" onPress={() => setKind('praktikan')} />
          <Button label="Bulk Asprak" onPress={() => setKind('asprak')} />
        </View>

        {kind === 'lab' ? (
          <FlatList
            data={mataKuliah}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => chooseLab(item.id, item.nama)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                role="button"
              >
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>{item.kode}</Text>
                  <Text style={styles.rowSubtitle}>{item.nama}</Text>
                </View>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={styles.empty}>Belum ada mata kuliah.</Text>}
          />
        ) : null}

        {kind === 'praktikan' || kind === 'asprak' ? (
          <FlatList
            data={labs}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => chooseMember(item.id, item.nama)}
                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                role="button"
              >
                <View style={styles.rowContent}>
                  <Text style={styles.rowTitle}>{item.nama}</Text>
                  <Text style={styles.rowSubtitle}>
                    {item.praktikanEmails?.length
                      ? `${item.praktikanEmails.length} praktikan`
                      : 'Belum ada praktikan'}
                  </Text>
                </View>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={styles.empty}>Belum ada lab.</Text>}
          />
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
  row: { paddingVertical: spacing.md, paddingHorizontal: spacing.lg, backgroundColor: colors.surface },
  rowContent: { gap: spacing.xs },
  rowTitle: { ...typography.body, color: colors.text, fontWeight: '600' },
  rowSubtitle: { ...typography.caption, color: colors.textMuted },
  empty: { ...typography.body, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.xl },
});
