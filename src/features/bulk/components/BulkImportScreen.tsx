import React, { useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Screen } from '@/components/ui/Screen';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import { type BulkColumn, type BulkKind, type BulkLabValues, type BulkRow } from '../../../types/bulk';
import { parseBulkRows } from '../utils/csvParser';
import { BULK_LAB_COLUMNS, BULK_MEMBER_COLUMNS, validateBulkLabRow, validateBulkMemberRow } from '../utils/columns';
import { shareTemplate } from '../utils/template';
import { BulkReviewList } from './BulkReviewList';

export type BulkImportScreenProps<T> = {
  kind: BulkKind;
  onSubmit: (rows: BulkRow<T>[]) => void;
  submitting?: boolean;
  knownEmails: Set<string>;
  existingLabNames?: string[];
};

const KIND_LABEL: Record<string, string> = {
  lab: 'Bulk Lab',
  praktikan: 'Bulk Praktikan',
  asprak: 'Bulk Asprak',
};

const EXPECTED_HEADERS: Record<string, string[]> = {
  lab: ['nama', 'gedung', 'lat', 'lng', 'radiusM', 'graceMinutes'],
  praktikan: ['email', 'nama'],
  asprak: ['email', 'nama'],
};

export default function BulkImportScreen<T>(props: BulkImportScreenProps<T>) {
  const { kind, onSubmit, submitting = false, knownEmails, existingLabNames = [] } = props;
  const [phase, setPhase] = useState<'form' | 'review'>('form');
  const [rows, setRows] = useState<BulkRow<T>[]>([]);
  const [columns, setColumns] = useState<BulkColumn<T>[]>([]);
  const [rowCount, setRowCount] = useState(0);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);

  const downloadTemplate = async () => {
    try {
      await shareTemplate(kind);
    } catch {
      Alert.alert('Error', 'Tidak dapat membagikan template.');
    }
  };

  const importCsv = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const uri = result.assets[0].uri;
      setLoading(true);
      setStatus('Membaca file …');
      const content = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.UTF8,
      });

      const firstLine = content.split(/\r?\n/)[0] ?? '';
      const commaCount = (firstLine.match(/,/g) ?? []).length;
      const semicolonCount = (firstLine.match(/;/g) ?? []).length;
      const delimiter = semicolonCount > commaCount ? ';' : ',';
      const rawHeaders = firstLine.split(delimiter).map((h) => h.trim());
      const expected = EXPECTED_HEADERS[kind];
      const ok = expected.every((h) => rawHeaders.includes(h));
      if (!ok) {
        Alert.alert(
          'Format tidak sesuai',
          'Format file tidak sesuai template. Unduh template lalu coba lagi.',
        );
        setLoading(false);
        setStatus('');
        return;
      }

      setStatus('Mengurai CSV …');
      let parsed: BulkRow<T>[];
      if (kind === 'lab') {
        const validated = parseBulkRows<BulkLabValues>(content).map((row) =>
          validateBulkLabRow(row, existingLabNames),
        );
        parsed = validated as unknown as BulkRow<T>[];
        setColumns(BULK_LAB_COLUMNS as unknown as BulkColumn<T>[]);
      } else {
        const validated = parseBulkRows<{ email: string }>(content).map((row) =>
          validateBulkMemberRow(row, knownEmails),
        );
        parsed = validated as unknown as BulkRow<T>[];
        setColumns(BULK_MEMBER_COLUMNS as unknown as BulkColumn<T>[]);
      }
      setRows(parsed);
      setRowCount(parsed.length);
      setStatus(`Terbaca ${parsed.length} baris`);
      setPhase('review');
    } catch {
      Alert.alert('Error', 'Gagal memproses file CSV.');
    } finally {
      setLoading(false);
    }
  };

  const accept = (rowNumber: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowNumber === rowNumber ? { ...r, status: 'accepted' as const } : r)),
    );
  };

  const reject = (rowNumber: number) => {
    setRows((prev) =>
      prev.map((r) => (r.rowNumber === rowNumber ? { ...r, status: 'rejected' as const } : r)),
    );
  };

  const changeRow = (rowNumber: number, key: keyof T & string, value: string) => {
    setRows((prev) =>
      prev.map((r) =>
        r.rowNumber === rowNumber ? { ...r, values: { ...r.values, [key]: value } } : r,
      ),
    );
  };

  const acceptAllValid = () => {
    setRows((prev) =>
      prev.map((r) =>
        r.status === 'pending' && Object.keys(r.errors).length === 0
          ? { ...r, status: 'accepted' as const }
          : r,
      ),
    );
  };

  const submit = () => {
    const accepted = rows.filter((r) => r.status === 'accepted');
    onSubmit(accepted);
  };

  const title = KIND_LABEL[kind] ?? 'Bulk Insert';

  return (
    <View style={styles.container}>
      <AppBar subtitle={title} canGoBack onGoBack={() => router.back()} />
      <Screen scroll edges={['left', 'right', 'bottom']}>
        {phase === 'form' ? (
          <>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>
              Unduh template CSV, unggah berkas, lalu periksa daftar sebelum disimpan.
            </Text>
            <View style={styles.actions}>
              <Button label="Unduh Template CSV" onPress={() => void downloadTemplate()} />
              <Button label="Pilih CSV" onPress={() => void importCsv()} loading={loading} disabled={loading} />
            </View>
            {loading ? <ActivityIndicator style={styles.spacer} /> : null}
            {status !== '' ? <Text style={styles.status}>{status}</Text> : null}
            {rowCount === 0 ? (
              <EmptyState
                title="Belum ada file"
                message="Unduh template, sesuaikan isi CSV, lalu unggah file untuk direview."
              />
            ) : null}
          </>
        ) : (
          <BulkReviewList
            kind={kind}
            rows={rows}
            columns={columns}
            onChangeRow={changeRow}
            onAccept={accept}
            onReject={reject}
            onAcceptAllValid={acceptAllValid}
            onSubmit={submit}
            submitting={submitting}
          />
        )}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { ...typography.heading, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted },
  actions: { gap: spacing.sm, marginTop: spacing.md },
  spacer: { height: 12 },
  status: { marginTop: 8, textAlign: 'center' },
});
