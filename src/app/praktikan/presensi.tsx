import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppBar } from '@/components/ui/AppBar';
import { PresensiScreen } from '@/features/presensi/PresensiScreen';
import { colors } from '@/theme/colors';

const goBack = () =>
  router.canGoBack() ? router.back() : router.replace('/praktikan/jadwal');

export default function PresensiRoute() {
  return (
    <View style={styles.container}>
      <AppBar
        title="Presensi"
        subtitle="Presensi Hari Ini"
        canGoBack
        onGoBack={goBack}
      />
      <PresensiScreen />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
});
