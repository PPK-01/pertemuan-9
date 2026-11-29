import { useEffect } from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAppStore, useCurrentUser } from '@/store/appStore';
import { useDendaStore } from '@/store/dendaStore';
import { colors } from '@/theme/colors';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

export default function PraktikanLayout() {
  const currentUser = useCurrentUser();
  const currentUserId = currentUser?.id;
  const startBillsSync = useDendaStore((state) => state.startBillsSync);
  const stopBillsSync = useDendaStore((state) => state.stopBillsSync);
  const startPaymentsSync = useDendaStore((state) => state.startPaymentsSync);
  const stopPaymentsSync = useDendaStore((state) => state.stopPaymentsSync);

  useEffect(() => {
    const user = useAppStore.getState().currentUser;
    if (!user || user.role !== 'praktikan') {
      stopBillsSync();
      stopPaymentsSync();
      return;
    }
    startBillsSync(user);
    startPaymentsSync(user);
    return () => {
      stopBillsSync();
      stopPaymentsSync();
    };
  }, [currentUserId, startBillsSync, stopBillsSync, startPaymentsSync, stopPaymentsSync]);

  if (!currentUser || currentUser.role !== 'praktikan') {
    return <Redirect href="/(auth)/login" />;
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="sesi/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="izin/baru" options={{ headerShown: false }} />
      <Stack.Screen name="izin/[id]" options={{ headerShown: false }} />
      <Stack.Screen name="tagihan/index" options={{ headerShown: false }} />
      <Stack.Screen name="tagihan/riwayat" options={{ headerShown: false }} />
      <Stack.Screen name="tagihan/[id]" options={{ headerShown: false }} />
    </Stack>
  );
}
