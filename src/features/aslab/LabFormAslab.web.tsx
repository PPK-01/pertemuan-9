import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { TextField } from '@/components/ui/TextField';
import { LabFormBase } from '@/features/lab/LabFormBase';
import type { LabFormFeedback, LabFormMapSlot, LabFormProps } from '@/features/lab/LabFormBase';
import { DEFAULT_GRACE_MINUTES, MAX_GRACE_MINUTES, MIN_GRACE_MINUTES } from '@/constants/denda';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { CreateLabInput } from '@/types';

export type { LabFormFeedback };

export type LabFormAslabProps = Omit<LabFormProps, 'onSubmit' | 'onDelete'> & {
  mataKuliahId: string;
  onSubmit: (input: CreateLabInput) => void;
};

const BORDER_WIDTH = 1;

function validateGrace(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === '') return 'Toleransi wajib diisi.';
  const num = Number(trimmed);
  if (!Number.isInteger(num) || Number.isNaN(num)) {
    return 'Toleransi harus berupa bilangan bulat.';
  }
  if (num < MIN_GRACE_MINUTES || num > MAX_GRACE_MINUTES) {
    return `Toleransi harus antara ${MIN_GRACE_MINUTES} dan ${MAX_GRACE_MINUTES} menit.`;
  }
  return null;
}

function ManualCoordinatePanel({
  latText,
  lngText,
  latError,
  lngError,
  onChangeLatText,
  onChangeLngText,
}: LabFormMapSlot) {
  return (
    <View style={mapStyles.panel}>
      <Text style={mapStyles.title}>Koordinat lab</Text>
      <Text style={mapStyles.description}>
        {'Peta tidak tersedia di web. Isi koordinat secara manual atau tekan "Pakai lokasi saya sekarang" bila perangkat mengizinkan lokasi.'}
      </Text>
      <TextField
        label="Latitude"
        value={latText}
        onChangeText={onChangeLatText}
        placeholder="Mis. -7.770123"
        keyboardType="numeric"
        error={latError}
      />
      <TextField
        label="Longitude"
        value={lngText}
        onChangeText={onChangeLngText}
        placeholder="Mis. 110.370123"
        keyboardType="numeric"
        error={lngError}
      />
      <Text style={mapStyles.coordinate}>{`Koordinat: ${latText || '—'}, ${lngText || '—'}`}</Text>
    </View>
  );
}

export function LabFormAslab({
  lab,
  labs = [],
  mataKuliahId,
  onSubmit,
  submitting = false,
  submitError,
  disabledHint,
}: LabFormAslabProps) {
  const initialGrace = lab?.graceMinutes ?? DEFAULT_GRACE_MINUTES;
  const [graceText, setGraceText] = useState(String(initialGrace));
  const [graceAttempted, setGraceAttempted] = useState(false);

  const graceError = useMemo(() => validateGrace(graceText), [graceText]);

  function handleBaseSubmit(baseInput: CreateLabInput) {
    setGraceAttempted(true);
    if (graceError) return;
    const graceMinutes = Number(graceText.trim());
    onSubmit({ ...baseInput, mataKuliahId, graceMinutes });
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.graceSection}>
        <Text style={styles.sectionTitle}>Toleransi keterlambatan (FR-62)</Text>
        <TextField
          label={`Batas toleransi (${MIN_GRACE_MINUTES}–${MAX_GRACE_MINUTES} menit)`}
          value={graceText}
          onChangeText={setGraceText}
          placeholder={String(DEFAULT_GRACE_MINUTES)}
          keyboardType="number-pad"
          hint="Praktikan yang presensi lebih dari batas ini setelah jam mulai dianggap terlambat dan dikenakan denda."
          error={graceAttempted ? (graceError ?? undefined) : undefined}
          maxLength={3}
        />
      </View>

      <LabFormBase
        lab={lab}
        labs={labs}
        onSubmit={handleBaseSubmit}
        submitting={submitting}
        submitError={submitError}
        disabledHint={disabledHint}
        renderMap={(slot) => <ManualCoordinatePanel {...slot} />}
      />
    </View>
  );
}

const mapStyles = StyleSheet.create({
  panel: {
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderWidth: BORDER_WIDTH,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  title: { ...typography.heading, color: colors.text },
  description: { ...typography.caption, color: colors.textMuted },
  coordinate: { ...typography.caption, color: colors.textMuted },
});

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xl },
  graceSection: { gap: spacing.sm },
  sectionTitle: { ...typography.heading, color: colors.text },
});
