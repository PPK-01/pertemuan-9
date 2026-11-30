import { useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { BulkReviewProps, BulkRow, BulkRowStatus } from '@/types/bulk';

const STATUS_LABEL: Record<BulkRowStatus, string> = {
  pending: 'Menunggu',
  accepted: 'Diterima',
  rejected: 'Ditolak',
};

const STATUS_COLOR: Record<BulkRowStatus, { bg: string; text: string }> = {
  pending: { bg: colors.surfaceMuted, text: colors.textMuted },
  accepted: { bg: colors.feedback.success.bg, text: colors.feedback.success.text },
  rejected: { bg: colors.feedback.danger.bg, text: colors.feedback.danger.text },
};

export function BulkReviewList<T>(props: BulkReviewProps<T>) {
  const { rows, columns, onChangeRow, onAccept, onReject, onAcceptAllValid, onSubmit, submitting = false } =
    props;

  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, Record<string, string>>>({});

  const hasAcceptedRows = rows.some((row) => row.status === 'accepted');
  const canAcceptAllValid = rows.some(
    (row) => row.status === 'pending' && Object.keys(row.errors).length === 0,
  );

  function startEdit(row: BulkRow<T>) {
    const draft: Record<string, string> = {};
    for (const column of columns) {
      draft[column.key] = String((row.values as Record<string, unknown>)[column.key] ?? '');
    }
    setDrafts((prev) => ({ ...prev, [row.rowNumber]: draft }));
    setEditingRowNumber(row.rowNumber);
  }

  function cancelEdit() {
    setEditingRowNumber(null);
  }

  function saveEdit(row: BulkRow<T>) {
    const draft = drafts[row.rowNumber];
    if (!draft) {
      setEditingRowNumber(null);
      return;
    }
    for (const column of columns) {
      const nextValue = draft[column.key] ?? '';
      const original = String((row.values as Record<string, unknown>)[column.key] ?? '');
      if (nextValue !== original) {
        onChangeRow(row.rowNumber, column.key, nextValue);
      }
    }
    setEditingRowNumber(null);
  }

  function renderItem({ item }: { item: BulkRow<T> }) {
    const rowError = (message: string) => `Baris ${item.rowNumber}: ${message}`;
    const statusColor = STATUS_COLOR[item.status];
    const isEditing = editingRowNumber === item.rowNumber;
    const draft = drafts[item.rowNumber];

    return (
      <View style={styles.rowCard}>
        <View style={styles.rowHeader}>
          <Text style={styles.rowTitle}>Baris ke-{item.rowNumber}</Text>
          <View style={[styles.statusBadge, { backgroundColor: statusColor.bg }]}>
            <Text style={[styles.statusLabel, { color: statusColor.text }]}>{STATUS_LABEL[item.status]}</Text>
          </View>
        </View>

        {columns.map((column) => {
          const value = String((item.values as Record<string, unknown>)[column.key] ?? '');
          const error = item.errors[column.key];
          return (
            <View key={column.key} style={styles.field}>
              <Text style={styles.fieldLabel}>
                {column.label}
                {column.required ? ' *' : ''}
              </Text>
              {isEditing && draft ? (
                <TextField
                  label={column.label}
                  value={draft[column.key] ?? ''}
                  onChangeText={(text) => {
                    setDrafts((prev) => ({
                      ...prev,
                      [item.rowNumber]: { ...(prev[item.rowNumber] ?? {}), [column.key]: text },
                    }));
                  }}
                  error={error ? rowError(error) : error}
                />
              ) : (
                <Text style={styles.fieldValue}>{value || '—'}</Text>
              )}
              {error && !(isEditing && draft) ? <Text style={styles.error}>{rowError(error)}</Text> : null}
            </View>
          );
        })}

        {item.warnings.map((warning) => (
          <Text key={warning} style={styles.warning}>
            {warning}
          </Text>
        ))}

        {isEditing && draft ? (
          <View style={styles.editActions}>
            <Button label="Simpan" onPress={() => saveEdit(item)} variant="secondary" disabled={submitting} />
            <Button label="Batal" onPress={cancelEdit} variant="ghost" disabled={submitting} />
          </View>
        ) : (
          <View style={styles.actions}>
            {item.status !== 'accepted' ? (
              <Button
                label="Terima"
                onPress={() => onAccept(item.rowNumber)}
                variant="secondary"
                disabled={submitting || Object.keys(item.errors).length > 0}
              />
            ) : null}
            {item.status !== 'rejected' ? (
              <Button
                label="Tolak"
                onPress={() => onReject(item.rowNumber)}
                variant="danger"
                disabled={submitting}
              />
            ) : null}
            {item.status === 'pending' ? (
              <Button label="Ubah" onPress={() => startEdit(item)} variant="ghost" disabled={submitting} />
            ) : null}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.rowNumber)}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        ItemSeparatorComponent={ListSeparator}
        ListEmptyComponent={<Text style={styles.empty}>Tidak ada baris untuk direview.</Text>}
      />
      <View style={styles.footer}>
        <Button
          label="Terima semua yang valid"
          onPress={onAcceptAllValid}
          variant="secondary"
          disabled={submitting || !canAcceptAllValid}
        />
        <Button
          label="Kirim"
          onPress={onSubmit}
          loading={submitting}
          disabled={submitting || !hasAcceptedRows}
        />
      </View>
    </View>
  );
}

function ListSeparator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { flex: 1 },
  listContent: { paddingBottom: spacing.lg },
  empty: { ...typography.body, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.xl },
  separator: { height: spacing.sm },
  rowCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  rowTitle: { ...typography.label, color: colors.text, flex: 1 },
  statusBadge: {
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusLabel: { ...typography.caption, fontWeight: '600', textAlign: 'center' },
  field: { gap: spacing.xs },
  fieldLabel: { ...typography.caption, color: colors.textMuted },
  fieldValue: { ...typography.body, color: colors.text },
  error: { ...typography.caption, color: colors.feedback.danger.text },
  warning: { ...typography.caption, color: colors.feedback.warning.text },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  editActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    gap: spacing.sm,
    backgroundColor: colors.background,
  },
});
