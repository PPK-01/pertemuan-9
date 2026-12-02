/**
 * Layar anggota lab (FR-64, FR-65): daftar praktikan dan Asprak, tambah satu email,
 * dan hapus anggota. Dibuka dari daftar lab Aslab.
 */
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppBar } from '@/components/ui/AppBar';
import AnggotaLabScreen from '@/features/aslab/anggota/AnggotaLabScreen';

export default function AslabAnggotaScreen() {
  const { labId, labNama } = useLocalSearchParams<{ labId: string; labNama?: string }>();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/aslab');
    }
  };

  return (
    <View style={styles.container}>
      <AppBar subtitle={labNama ?? 'Anggota lab'} canGoBack onGoBack={goBack} />
      <AnggotaLabScreen labId={labId ?? ''} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
});
