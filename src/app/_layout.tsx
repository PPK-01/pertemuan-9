import { useCallback, useEffect, useRef, useState } from 'react';
import { DefaultTheme, Stack, router, useSegments, type Href } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';

import { LoadingState } from '@/components/ui/LoadingState';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import {
  getNotifTargetRoute,
  useAppStore,
  useAuthStatus,
  useCurrentUser,
  useIsOnline,
  useNotificationHandler,
} from '@/store/appStore';
import type { NotifPayload } from '@/types';
import { colors } from '@/theme/colors';
import { getHomeRouteForRole } from '@/utils/routes';

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary,
    background: colors.background,
    card: colors.surface,
    text: colors.text,
    border: colors.border,
    notification: colors.feedback.danger.text,
  },
};

export default function RootLayout() {
  const currentUser = useCurrentUser();
  const authStatus = useAuthStatus();
  const isOnline = useIsOnline();
  const segments = useSegments();
  const initAuth = useAppStore((state) => state.initAuth);

  // Simpan payload notifikasi yang diketuk sebelum auth/stack siap (FR-52, FR-77)
  const pendingNotifPayloadRef = useRef<NotifPayload | null>(null);
  const [pendingNotifTick, setPendingNotifTick] = useState(0);
  const rootSegment = (segments[0] as string | undefined) ?? '';
  const routeReadyRef = useRef({
    authStatus,
    currentUser,
    rootSegment,
  });

  useEffect(() => {
    routeReadyRef.current = { authStatus, currentUser, rootSegment };
  }, [authStatus, currentUser, rootSegment]);

  // 1. Inisialisasi Auth Observer (SRS §10 Aturan 6: tanpa impor services/)
  useEffect(() => {
    const unsubscribe = initAuth();
    return () => {
      unsubscribe();
    };
  }, [initAuth]);

  // 2. Listener Notifikasi (N1-N4, N7-N9)
  useNotificationHandler(
    useCallback((targetRoute: string, payload: NotifPayload) => {
      const state = routeReadyRef.current;
      const inAppGroup =
        state.rootSegment === 'praktikan' ||
        state.rootSegment === 'asisten' ||
        state.rootSegment === 'aslab';

      if (state.authStatus === 'loading' || !state.currentUser || !inAppGroup) {
        // Belum login atau Stack masih di IndexGate/Auth: tunda sampai Stack peran aktif (cold start aman)
        pendingNotifPayloadRef.current = payload;
        setPendingNotifTick((n) => n + 1);
      } else {
        router.push(targetRoute as Href);
      }
    }, []),
  );

  // 3. Proteksi Rute (Route Guarding / Role Gate) & Navigasi Notifikasi Tertunda
  useEffect(() => {
    if (authStatus === 'loading') return;

    const inAuthGroup = rootSegment === '(auth)';
    const inAsistenGroup = rootSegment === 'asisten';
    const inPraktikanGroup = rootSegment === 'praktikan';
    const inAslabGroup = rootSegment === 'aslab';

    if (!currentUser) {
      // Belum login, arahkan ke login jika mencoba buka rute terproteksi
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    const allowedSegment =
      currentUser.role === 'asisten'
        ? 'asisten'
        : currentUser.role === 'aslab'
          ? 'aslab'
          : 'praktikan';

    // Sudah login tapi masih di layar auth
    if (inAuthGroup) {
      if (pendingNotifPayloadRef.current) {
        const payload = pendingNotifPayloadRef.current;
        pendingNotifPayloadRef.current = null;
        const target = getNotifTargetRoute(payload, currentUser.role);
        router.replace(
          target.startsWith(`/${allowedSegment}`)
            ? (target as Href)
            : getHomeRouteForRole(currentUser.role),
        );
        return;
      }

      router.replace(getHomeRouteForRole(currentUser.role));
      return;
    }

    // Lindungi rute lintas peran (FR-17, FR-60)
    if ((inAsistenGroup || inPraktikanGroup || inAslabGroup) && rootSegment !== allowedSegment) {
      router.replace(getHomeRouteForRole(currentUser.role));
      return;
    }

    // Tunggu sampai berada di grup peran yang benar (melewati IndexGate '') sebelum push notifikasi tertunda
    if (pendingNotifPayloadRef.current && rootSegment === allowedSegment) {
      const payload = pendingNotifPayloadRef.current;
      pendingNotifPayloadRef.current = null;
      const target = getNotifTargetRoute(payload, currentUser.role);
      if (target.startsWith(`/${allowedSegment}`)) {
        router.push(target as Href);
      }
    }
  }, [currentUser, authStatus, rootSegment, pendingNotifTick]);

  if (authStatus === 'loading') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style="light" />
        <LoadingState fullScreen label="Memeriksa sesi login Rawuh..." />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <StatusBar style="light" />
      <OfflineBanner isOnline={isOnline} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      />
    </View>
  );
}
