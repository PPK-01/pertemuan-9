import { useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';

import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { colors } from '@/theme/colors';
import { spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { BulkColumn, BulkKind, BulkRow, BulkValuesByKind } from '@/types/bulk';

import { BULK_COLUMNS_BY_KIND, validateBulkRows } from '../utils/columns';
import type { BulkValidationContext } from '../utils/columns';
import { parseBulkCsv } from '../utils/csvParser';
import { shareTemplate } from '../utils/template';
import { BulkReviewList } from './BulkReviewList';

export type BulkImportScreenProps<K extends BulkKind> = {
  kind: K;
  /** Menerima baris berstatus accepted. */
  onSubmit: (rows: BulkRow<BulkValuesByKind[K]>[]) => void;
  submitting?: boolean;
  context: BulkValidationContext;
};

const KIND_LABEL: Record<BulkKind, string> = {
  lab: 'Bulk Lab',
  praktikan: 'Bulk Praktikan',
  asprak: 'Bulk Asprak',
};

/**
 * Isi layar bulk insert (tanpa AppBar/Screen: dipasang oleh route). Fase form lalu fase review.
 * Pada fase review, komponen mengisi sisa tinggi induk (flex: 1) agar FlatList tervirtualisasi.
 */
export default function BulkImportScreen<K extends BulkKind>(props: BulkImportScreenProps<K>) {
  const { kind, onSubmit, submitting = false, context } = props;
  type Values = BulkValuesByKind[K];

  const [phase, setPhase] = useState<'form' | 'review'>('form');
  const [rows, setRows] = useState<BulkRow<Values>[]>([]);
  const [status, setStatus] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const columns = BULK_COLUMNS_BY_KIND[kind] as unknown as BulkColumn<Values>[];
  const title = KIND_LABEL[kind];

  const revalidate = (next: BulkRow<Values>[]) => validateBulkRows(kind, next, context);

  const notifyError = (heading: string, message: string) => {
    setErrorMessage(message);
    if (Platform.OS !== 'web') {
      Alert.alert(heading, message);
    }
  };

  const downloadTemplate = async () => {
    setErrorMessage(null);
    try {
      await shareTemplate(kind);
    } catch {
      notifyError('Gagal', 'Tidak dapat membagikan template.');
    }
  };

  const importCsv = async () => {
    setErrorMessage(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      setLoading(true);
      setStatus('Membaca file …');

      const asset = result.assets[0];
      let content = '';
      if (Platform.OS === 'web') {
        if (asset.file) {
          content = await asset.file.text();
        } else {
          const response = await fetch(asset.uri);
          content = await response.text();
        }
      } else {
        content = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }

      setStatus('Mengurai CSV …');
      const parsed = parseBulkCsv(content, kind);
      if (!parsed.ok) {
        setStatus('');
        notifyError(
          parsed.code === 'HEADER_MISMATCH' ? 'Format tidak sesuai' : 'Batas baris',
          parsed.message,
        );
        return;
      }
      setRows(revalidate(parsed.rows));
      setStatus(`Terbaca ${parsed.rows.length} baris`);
      setPhase('review');
    } catch {
      setStatus('');
      notifyError('Gagal', 'Gagal memproses file CSV.');
    } finally {
      setLoading(false);
    }
  };

  const setStatusOf = (rowNumber: number, next: 'accepted' | 'rejected') => {
    // Menolak baris mengubah hasil deteksi duplikat baris lain, jadi seluruh baris dihitung ulang.
    setRows((prev) =>
      revalidate(prev.map((row) => (row.rowNumber === rowNumber ? { ...row, status: next } : row))),
    );
  };

  const changeRow = (rowNumber: number, key: keyof Values & string, value: string) => {
    setRows((prev) =>
      revalidate(
        prev.map((row) =>
          row.rowNumber === rowNumber ? { ...row, values: { ...row.values, [key]: value } } : row,
        ),
      ),
    );
  };

  const acceptAllValid = () => {
    setRows((prev) =>
      prev.map((row) =>
        row.status === 'pending' && Object.keys(row.errors).length === 0
          ? { ...row, status: 'accepted' as const }
          : row,
      ),
    );
  };

  const submit = () => {
    if (submitting) return;
    const accepted = rows.filter((row) => row.status === 'accepted' && Object.keys(row.errors).length === 0);
    if (accepted.length === 0) return;
    onSubmit(accepted);
  };

  if (phase === 'review') {
    return (
      <View style={styles.container}>
        <BulkReviewList
          kind={kind}
          rows={rows}
          columns={columns}
          onChangeRow={changeRow}
          onAccept={(rowNumber) => setStatusOf(rowNumber, 'accepted')}
          onReject={(rowNumber) => setStatusOf(rowNumber, 'rejected')}
          onAcceptAllValid={acceptAllValid}
          onSubmit={submit}
          submitting={submitting}
        />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>
        Unduh template CSV, unggah berkas, lalu periksa daftar sebelum disimpan.
      </Text>
      <View style={styles.actions}>
        <Button label="Unduh Template CSV" onPress={() => void downloadTemplate()} variant="secondary" />
        <Button label="Pilih CSV" onPress={() => void importCsv()} loading={loading} disabled={loading} />
      </View>
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Banner tone="danger" message={errorMessage} />
        </View>
      ) : null}
      {loading ? <LoadingState label={status} /> : null}
      {!loading && status !== '' ? <Text style={styles.status}>{status}</Text> : null}
      {!loading ? (
        <EmptyState
          title="Belum ada file"
          message="Unduh template, sesuaikan isi CSV, lalu unggah file untuk direview."
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { ...typography.heading, color: colors.text },
  subtitle: { ...typography.caption, color: colors.textMuted },
  actions: { gap: spacing.sm, marginTop: spacing.md },
  errorBanner: { marginTop: spacing.md },
  status: { ...typography.caption, color: colors.textMuted, textAlign: 'center', marginTop: spacing.sm },
});
