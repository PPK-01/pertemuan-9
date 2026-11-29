import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';

import { Banner } from '@/components/ui/Banner';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Chip } from '@/components/ui/Chip';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { SyncErrorState } from '@/components/ui/SyncErrorState';
import { TextField } from '@/components/ui/TextField';
import { PRESSED_OPACITY } from '@/components/ui/pressable';
import { DEFAULT_GRACE_MINUTES, normalizeEmail } from '@/constants/denda';
import {
  BULK_MAX_MEMBERS_PER_LAB,
  EMPTY_BULK_CONTEXT,
  validateBulkRows,
} from '@/features/bulk/utils/columns';
import type { BulkValidationContext } from '@/features/bulk/utils/columns';
import { removeLabMember, submitBulkMemberInsert } from '@/services/aslab';
import { useCurrentUser, useIsOnline } from '@/store/appStore';
import {
  useAslabLabs,
  useAslabLabsError,
  useAslabLabsSync,
  useAslabMataKuliah,
  useAslabRegisteredEmails,
  useAslabRegisteredEmailsError,
  useAslabRegisteredEmailsSync,
  useAslabStore,
} from '@/store/aslabStore';
import { colors } from '@/theme/colors';
import { radius, spacing } from '@/theme/spacing';
import { typography } from '@/theme/typography';
import type { BulkRow } from '@/types/bulk';

type MemberKind = 'praktikan' | 'asprak';

type MemberItem = {
  kind: MemberKind;
  email: string;
};

type MemberSection = {
  kind: MemberKind;
  title: string;
  data: MemberItem[];
};

type Feedback = {
  id: number;
  tone: 'success' | 'danger' | 'info';
  message: string;
};

type MemberToRemove = {
  kind: MemberKind;
  email: string;
};

const KIND_LABEL: Record<MemberKind, string> = {
  praktikan: 'Praktikan',
  asprak: 'Asprak',
};

function toMemberItems(kind: MemberKind, emails: string[] | undefined): MemberItem[] {
  return (emails ?? []).map((email) => ({ kind, email: normalizeEmail(email) }));
}

function MemberRow({
  item,
  onRemove,
  removeDisabled,
}: {
  item: MemberItem;
  onRemove: () => void;
  removeDisabled: boolean;
}) {
  return (
    <View style={styles.memberRow}>
      <Text style={styles.memberEmail} numberOfLines={1}>
        {item.email}
      </Text>
      <Pressable
        onPress={onRemove}
        disabled={removeDisabled}
        role="button"
        accessibilityLabel={`Hapus ${item.email} dari lab`}
        accessibilityState={{ disabled: removeDisabled }}
        style={({ pressed }) => [
          styles.removeButton,
          pressed && { opacity: PRESSED_OPACITY },
          removeDisabled && styles.disabled,
        ]}
      >
        <Text style={styles.removeLabel}>Hapus</Text>
      </Pressable>
    </View>
  );
}

function ListSeparator() {
  return <View style={styles.separator} />;
}

export default function AnggotaLabScreen({ labId }: { labId: string }) {
  const currentUser = useCurrentUser();
  const isOnline = useIsOnline();
  const labs = useAslabLabs();
  const labsSync = useAslabLabsSync();
  const labsError = useAslabLabsError();
  const mataKuliah = useAslabMataKuliah();
  const registeredEmails = useAslabRegisteredEmails();
  const registeredSync = useAslabRegisteredEmailsSync();
  const registeredError = useAslabRegisteredEmailsError();
  const loadRegisteredEmails = useAslabStore((s) => s.loadRegisteredEmails);

  const [kind, setKind] = useState<MemberKind>('praktikan');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<MemberToRemove | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    void loadRegisteredEmails();
  }, [loadRegisteredEmails]);

  const lab = useMemo(() => labs.find((item) => item.id === labId) ?? null, [labs, labId]);
  const mataKuliahName = useMemo(
    () => mataKuliah.find((mk) => mk.id === lab?.mataKuliahId)?.nama ?? '',
    [mataKuliah, lab?.mataKuliahId],
  );

  const contexts = useMemo<Record<MemberKind, BulkValidationContext>>(() => {
    if (!lab) {
      return { praktikan: EMPTY_BULK_CONTEXT, asprak: EMPTY_BULK_CONTEXT };
    }

    const otherLabByEmail = new Map<string, string>();
    for (const other of labs) {
      if (other.id === lab.id || other.mataKuliahId !== lab.mataKuliahId) continue;
      for (const otherEmail of other.praktikanEmails ?? []) {
        otherLabByEmail.set(normalizeEmail(otherEmail), other.nama);
      }
    }

    const base = {
      existingLabNames: [],
      registeredEmails: new Set(registeredEmails),
      targetLabName: lab.nama,
      otherLabByEmail,
    };

    return {
      praktikan: {
        ...base,
        targetLabEmails: new Set((lab.praktikanEmails ?? []).map(normalizeEmail)),
      },
      asprak: {
        ...base,
        targetLabEmails: new Set((lab.asprakEmails ?? []).map(normalizeEmail)),
      },
    };
  }, [lab, labs, registeredEmails]);

  function showFeedback(tone: Feedback['tone'], message: string) {
    setFeedback((prev) => ({ id: (prev?.id ?? 0) + 1, tone, message }));
  }

  function validateSingle(targetKind: MemberKind, value: string): BulkRow<{ email: string }> {
    const row: BulkRow<{ email: string }> = {
      rowNumber: 1,
      values: { email: value },
      errors: {},
      warnings: [],
      status: 'pending',
    };
    const [validated] =
      targetKind === 'praktikan'
        ? validateBulkRows('praktikan', [row], contexts.praktikan)
        : validateBulkRows('asprak', [row], contexts.asprak);
    return validated;
  }

  async function submitMember(targetKind: MemberKind, value: string, warning?: string) {
    if (!lab || !currentUser || adding) return;

    const row = validateSingle(targetKind, value);
    if (row.errors.email) {
      setEmailError(row.errors.email);
      return;
    }

    const currentEmails =
      targetKind === 'praktikan' ? lab.praktikanEmails ?? [] : lab.asprakEmails ?? [];
    if (currentEmails.length >= BULK_MAX_MEMBERS_PER_LAB) {
      Alert.alert(
        'Melebihi batas anggota',
        `Satu lab maksimal ${BULK_MAX_MEMBERS_PER_LAB} ${targetKind}. Hapus sebagian anggota lalu coba lagi.`,
      );
      return;
    }

    setAdding(true);
    const accepted = { ...row, status: 'accepted' as const };
    const res = await submitBulkMemberInsert(lab.id, targetKind, [accepted], currentUser.id);
    setAdding(false);

    if (res.ok) {
      setEmail('');
      setEmailError(null);
      const label = KIND_LABEL[targetKind];
      if (warning) {
        showFeedback('info', `${label} ${normalizeEmail(value)} ditambahkan. ${warning}`);
      } else {
        showFeedback('success', `${label} ${normalizeEmail(value)} ditambahkan.`);
      }
      return;
    }

    showFeedback('danger', res.message);
  }

  function handleAdd() {
    if (!lab || !currentUser || !isOnline || adding) return;

    const trimmed = email.trim();
    if (trimmed === '') {
      setEmailError('Email wajib diisi.');
      return;
    }

    const row = validateSingle(kind, trimmed);
    if (row.errors.email) {
      setEmailError(row.errors.email);
      return;
    }

    setEmailError(null);
    if (row.warnings.length > 0) {
      Alert.alert('Peringatan', row.warnings[0], [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Tetap tambahkan',
          onPress: () => void submitMember(kind, trimmed, row.warnings[0]),
        },
      ]);
      return;
    }

    void submitMember(kind, trimmed);
  }

  function selectKind(next: MemberKind) {
    if (adding) return;
    setKind(next);
    setEmail('');
    setEmailError(null);
  }

  function openRemove(item: MemberItem) {
    setRemoveError(null);
    setMemberToRemove({ kind: item.kind, email: item.email });
  }

  function closeRemove() {
    if (removing) return;
    setMemberToRemove(null);
    setRemoveError(null);
  }

  async function confirmRemove() {
    if (!lab || !currentUser || !memberToRemove || removing) return;
    setRemoving(true);
    setRemoveError(null);
    const res = await removeLabMember(
      lab.id,
      memberToRemove.kind,
      memberToRemove.email,
      currentUser.id,
    );
    setRemoving(false);

    if (res.ok) {
      showFeedback('success', `${memberToRemove.email} dihapus dari lab.`);
      setMemberToRemove(null);
      return;
    }

    setRemoveError(res.message);
  }

  if (labsSync === 'error') {
    return (
      <Screen>
        <SyncErrorState message={labsError ?? 'Gagal memuat data lab.'} />
      </Screen>
    );
  }

  if (!lab && (labsSync === 'idle' || labsSync === 'loading')) {
    return (
      <Screen>
        <LoadingState label="Memuat anggota lab…" />
      </Screen>
    );
  }

  if (!lab) {
    return (
      <Screen>
        <EmptyState
          title="Lab tidak ditemukan"
          message="Lab mungkin sudah dihapus atau tautan tidak valid."
        />
      </Screen>
    );
  }

  const praktikanCount = lab.praktikanEmails?.length ?? 0;
  const asprakCount = lab.asprakEmails?.length ?? 0;
  const grace = lab.graceMinutes ?? DEFAULT_GRACE_MINUTES;
  const registeredReady = registeredSync === 'ready';
  const addDisabled = !isOnline || adding || !registeredReady;

  const sections: MemberSection[] = [
    {
      kind: 'praktikan',
      title: KIND_LABEL.praktikan,
      data: toMemberItems('praktikan', lab.praktikanEmails),
    },
    {
      kind: 'asprak',
      title: KIND_LABEL.asprak,
      data: toMemberItems('asprak', lab.asprakEmails),
    },
  ];

  return (
    <Screen scroll={false}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => `${item.kind}:${item.email}`}
        renderItem={({ item }) => (
          <MemberRow
            item={item}
            onRemove={() => openRemove(item)}
            removeDisabled={!isOnline || removing}
          />
        )}
        renderSectionHeader={({ section }) => (
          <Text style={styles.sectionTitle}>
            {section.title} ({section.data.length})
          </Text>
        )}
        renderSectionFooter={({ section }) =>
          section.data.length === 0 ? (
            <Text style={styles.emptySection}>Belum ada {section.kind}.</Text>
          ) : null
        }
        ItemSeparatorComponent={ListSeparator}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.header}>
            <Card>
              <Text style={styles.labNama}>{lab.nama}</Text>
              {mataKuliahName ? <Text style={styles.labMeta}>{mataKuliahName}</Text> : null}
              <Text style={styles.labMeta}>
                {praktikanCount} praktikan · {asprakCount} Asprak · Toleransi {grace} mnt
              </Text>
            </Card>

            {feedback ? (
              <Banner key={feedback.id} tone={feedback.tone} message={feedback.message} />
            ) : null}

            <Card>
              <Text style={styles.cardTitle}>Tambah anggota</Text>
              <View style={styles.chips} role="radiogroup" aria-label="Jenis anggota">
                <Chip
                  label="Praktikan"
                  selected={kind === 'praktikan'}
                  onPress={() => selectKind('praktikan')}
                  disabled={adding}
                />
                <Chip
                  label="Asprak"
                  selected={kind === 'asprak'}
                  onPress={() => selectKind('asprak')}
                  disabled={adding}
                />
              </View>
              <TextField
                label="Email"
                value={email}
                onChangeText={(text) => {
                  setEmail(text);
                  if (emailError) setEmailError(null);
                }}
                placeholder="nama@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                error={emailError ?? undefined}
                hint="Email disimpan dalam huruf kecil tanpa spasi."
                disabled={adding}
              />
              <Button
                label="Tambah"
                onPress={handleAdd}
                loading={adding}
                disabled={addDisabled}
              />
              {!isOnline ? (
                <Text style={styles.hint}>Tambah anggota tidak tersedia saat offline.</Text>
              ) : null}
              {registeredSync === 'loading' ? (
                <Text style={styles.hint}>Memuat daftar akun terdaftar…</Text>
              ) : null}
              {registeredSync === 'error' ? (
                <SyncErrorState
                  compact
                  message={registeredError ?? 'Gagal memuat daftar akun terdaftar.'}
                  onRetry={() => void loadRegisteredEmails()}
                />
              ) : null}
            </Card>
          </View>
        }
      />

      <BottomSheet
        visible={memberToRemove !== null}
        onClose={removing ? () => {} : closeRemove}
        title="Hapus anggota?"
        primaryAction={{
          label: 'Hapus',
          onPress: () => void confirmRemove(),
          variant: 'danger',
          loading: removing,
          disabled: !isOnline,
        }}
        secondaryAction={{ label: 'Batal', onPress: closeRemove, disabled: removing }}
      >
        <Text style={styles.sheetMessage}>
          {memberToRemove
            ? `${memberToRemove.email} akan dikeluarkan dari lab ini.`
            : 'Anggota akan dikeluarkan dari lab ini.'}
        </Text>
        {!isOnline ? (
          <Text style={styles.hint}>Hapus anggota tidak tersedia saat offline.</Text>
        ) : null}
        {removeError ? (
          <Text role="alert" style={styles.sheetError}>
            {removeError}
          </Text>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  listContent: { paddingBottom: spacing.xl },
  header: { gap: spacing.md, marginBottom: spacing.sm },
  labNama: { ...typography.heading, color: colors.text },
  labMeta: { ...typography.caption, color: colors.textMuted },
  cardTitle: { ...typography.label, color: colors.text },
  chips: { flexDirection: 'row', gap: spacing.sm },
  hint: { ...typography.caption, color: colors.textMuted },
  sectionTitle: {
    ...typography.label,
    color: colors.text,
    marginTop: spacing.lg,
    marginBottom: spacing.xs,
  },
  emptySection: { ...typography.caption, color: colors.textMuted, paddingVertical: spacing.sm },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
  },
  memberEmail: { ...typography.body, color: colors.text, flex: 1 },
  removeButton: {
    minHeight: 44,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  removeLabel: { ...typography.label, color: colors.feedback.danger.text },
  disabled: { opacity: 0.5 },
  separator: { height: spacing.xs },
  sheetMessage: { ...typography.body, color: colors.textMuted },
  sheetError: { ...typography.label, color: colors.feedback.danger.text },
});
