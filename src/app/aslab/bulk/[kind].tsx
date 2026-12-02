import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import { EmptyState } from '@/components/ui/EmptyState';
import { LoadingState } from '@/components/ui/LoadingState';
import { Screen } from '@/components/ui/Screen';
import { SyncErrorState } from '@/components/ui/SyncErrorState';
import { normalizeEmail } from '@/constants/denda';
import BulkImportScreen from '@/features/bulk/components/BulkImportScreen';
import { BULK_MAX_MEMBERS_PER_LAB, EMPTY_BULK_CONTEXT } from '@/features/bulk/utils/columns';
import type { BulkValidationContext } from '@/features/bulk/utils/columns';
import { submitBulkLabInsert, submitBulkMemberInsert } from '@/services/aslab';
import { useAppStore } from '@/store/appStore';
import {
  useAslabLabs,
  useAslabLabsError,
  useAslabLabsSync,
  useAslabRegisteredEmails,
  useAslabRegisteredEmailsError,
  useAslabRegisteredEmailsSync,
  useAslabStore,
} from '@/store/aslabStore';
import { spacing } from '@/theme/spacing';
import { BULK_KIND_LIST } from '@/types/bulk';
import type { BulkKind, BulkLabValues, BulkPraktikanValues, BulkRow } from '@/types/bulk';

type BulkImportRouteParams = {
  kind: string;
  labId?: string;
  labNama?: string;
  mkId?: string;
  mkNama?: string;
};

const KIND_TITLE: Record<BulkKind, string> = {
  lab: 'Bulk Lab',
  praktikan: 'Bulk Praktikan',
  asprak: 'Bulk Asprak',
};

const NOT_FOUND_TITLE = 'Bulk Import';

export default function AslabBulkImportScreen() {
  const params = useLocalSearchParams<BulkImportRouteParams>();
  const kind = BULK_KIND_LIST.find((k) => k === params.kind) ?? null;
  const isMember = kind === 'praktikan' || kind === 'asprak';
  const labId = params.labId ?? '';
  const mkId = params.mkId ?? '';

  const labs = useAslabLabs();
  const labsSync = useAslabLabsSync();
  const labsError = useAslabLabsError();
  const registeredEmails = useAslabRegisteredEmails();
  const registeredSync = useAslabRegisteredEmailsSync();
  const registeredError = useAslabRegisteredEmailsError();
  const loadRegisteredEmails = useAslabStore((s) => s.loadRegisteredEmails);
  const currentUser = useAppStore((s) => s.currentUser);

  const [submitting, setSubmitting] = useState(false);
  const submitLock = useRef(false);

  // Email akun diambil dari koleksi `users` setiap layar bulk anggota dibuka.
  useEffect(() => {
    if (isMember) {
      void loadRegisteredEmails();
    }
  }, [isMember, loadRegisteredEmails]);

  const targetLab = useMemo(() => labs.find((lab) => lab.id === labId) ?? null, [labs, labId]);

  const context = useMemo<BulkValidationContext>(() => {
    if (kind === 'lab') {
      return { ...EMPTY_BULK_CONTEXT, existingLabNames: labs.map((lab) => lab.nama) };
    }
    if (!targetLab) {
      return EMPTY_BULK_CONTEXT;
    }
    const otherLabByEmail = new Map<string, string>();
    if (kind === 'praktikan') {
      for (const lab of labs) {
        if (lab.id === targetLab.id || lab.mataKuliahId !== targetLab.mataKuliahId) continue;
        for (const email of lab.praktikanEmails ?? []) {
          otherLabByEmail.set(normalizeEmail(email), lab.nama);
        }
      }
    }
    const current = kind === 'asprak' ? targetLab.asprakEmails : targetLab.praktikanEmails;
    return {
      existingLabNames: [],
      registeredEmails: new Set(registeredEmails),
      targetLabName: targetLab.nama,
      targetLabEmails: new Set((current ?? []).map(normalizeEmail)),
      otherLabByEmail,
    };
  }, [kind, labs, targetLab, registeredEmails]);

  const back = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/aslab/bulk' as Href);
    }
  }, []);

  const showAlert = useCallback((heading: string, message: string) => {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && typeof window.alert === 'function') {
        window.alert(`${heading}\n\n${message}`);
      }
      return;
    }
    Alert.alert(heading, message);
  }, []);

  const finishSuccess = useCallback(
    (message: string) => {
      // Tombol tetap terkunci sampai layar ditutup agar tidak ada kirim ganda.
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && typeof window.alert === 'function') {
          window.alert(message);
        }
        back();
        return;
      }
      Alert.alert('Berhasil', message, [{ text: 'OK', onPress: back }], {
        cancelable: false,
      });
    },
    [back],
  );

  const finishFailure = useCallback(
    (message: string) => {
      submitLock.current = false;
      setSubmitting(false);
      showAlert('Gagal', message);
    },
    [showAlert],
  );

  const handleSubmitLab = async (rows: BulkRow<BulkLabValues>[]) => {
    if (submitLock.current) return;
    if (!mkId) {
      showAlert('Info', 'Pilih mata kuliah terlebih dahulu.');
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    const res = await submitBulkLabInsert(mkId, rows, currentUser?.id ?? '');
    if (res.ok) {
      finishSuccess(`${rows.length} lab berhasil disimpan.`);
      return;
    }
    finishFailure(res.message);
  };

  const handleSubmitMember = async (rows: BulkRow<BulkPraktikanValues>[]) => {
    if (submitLock.current || (kind !== 'praktikan' && kind !== 'asprak')) return;
    if (!targetLab) {
      showAlert('Info', 'Pilih lab tujuan terlebih dahulu.');
      return;
    }
    const existingCount = (kind === 'asprak' ? targetLab.asprakEmails : targetLab.praktikanEmails)?.length ?? 0;
    if (existingCount + rows.length > BULK_MAX_MEMBERS_PER_LAB) {
      showAlert(
        'Melebihi batas anggota',
        `Satu lab maksimal ${BULK_MAX_MEMBERS_PER_LAB} ${kind}. Lab ${targetLab.nama} sudah memiliki ${existingCount}; ` +
          `menambah ${rows.length} akan melebihi batas. Tolak sebagian baris lalu coba lagi.`,
      );
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    const res = await submitBulkMemberInsert(targetLab.id, kind, rows, currentUser?.id ?? '');
    if (res.ok) {
      finishSuccess(`${rows.length} ${kind} berhasil disimpan.`);
      return;
    }
    finishFailure(res.message);
  };

  function renderBody() {
    if (kind === null) {
      return (
        <EmptyState
          title="Jenis tidak dikenal"
          message="Jenis bulk insert tidak valid."
          action={{ label: 'Kembali', onPress: back }}
        />
      );
    }

    if (kind === 'lab') {
      if (!mkId) {
        return (
          <EmptyState
            title="Mata kuliah belum dipilih"
            message="Pilih mata kuliah dari daftar bulk insert."
            action={{ label: 'Kembali', onPress: back }}
          />
        );
      }
      if (labsSync === 'error') {
        return <SyncErrorState message={labsError ?? 'Gagal memuat daftar lab.'} />;
      }
      if (labsSync !== 'ready') {
        return <LoadingState label="Memuat daftar lab…" />;
      }
      return (
        <BulkImportScreen
          kind="lab"
          onSubmit={(rows) => void handleSubmitLab(rows)}
          submitting={submitting}
          context={context}
        />
      );
    }

    if (labsSync === 'error') {
      return <SyncErrorState message={labsError ?? 'Gagal memuat daftar lab.'} />;
    }
    if (registeredSync === 'error') {
      return (
        <SyncErrorState
          message={registeredError ?? 'Gagal memuat daftar akun terdaftar.'}
          onRetry={() => void loadRegisteredEmails()}
        />
      );
    }
    if (labsSync !== 'ready' || registeredSync !== 'ready') {
      return <LoadingState label="Memuat data…" />;
    }
    if (!targetLab) {
      return (
        <EmptyState
          title="Lab tidak ditemukan"
          message="Pilih lab tujuan dari daftar bulk insert."
          action={{ label: 'Kembali', onPress: back }}
        />
      );
    }
    return (
      <BulkImportScreen
        kind={kind}
        onSubmit={(rows) => void handleSubmitMember(rows)}
        submitting={submitting}
        context={context}
      />
    );
  }

  const subtitle = kind ? KIND_TITLE[kind] : NOT_FOUND_TITLE;

  return (
    <View style={styles.container}>
      <AppBar subtitle={subtitle} canGoBack onGoBack={back} />
      {/* scroll={false}: daftar review adalah FlatList yang mengisi sisa layar (NFR-24). */}
      <Screen scroll={false} edges={['left', 'right', 'bottom']}>
        <View style={styles.body}>{renderBody()}</View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, gap: spacing.md },
});
