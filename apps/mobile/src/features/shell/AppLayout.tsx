import { Stack } from "expo-router";
import { View } from "react-native";
import { useAuth } from "@/lib/auth";
import { RealtimeProvider } from "@/lib/realtime";
import { usePushNotifications } from "@/lib/push";
import { useColors } from "@/lib/theme";
import { useApi } from "@/lib/query";
import { api } from "@/lib/api";
import { Button, ErrorState, SkeletonList } from "@/components";

/** Authenticated area: one realtime socket, push registration, and the stack that holds the tabs + detail screens. */
export default function AppLayout() {
  const { token, me, signOut } = useAuth();
  const c = useColors();
  const meQuery = useApi(api.me.get, undefined, { enabled: !!token });
  usePushNotifications(!!me);

  if (!me) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: "center" }}>
        {meQuery.isError ? (
          <View>
            <ErrorState error={meQuery.error} onRetry={() => void meQuery.refetch()} />
            <Button title="Sign out" variant="ghost" onPress={() => void signOut()} />
          </View>
        ) : (
          <SkeletonList rows={4} />
        )}
      </View>
    );
  }

  return (
    <RealtimeProvider token={token} userId={me.id}>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.surface },
          headerTintColor: c.brandText,
          headerTitleStyle: { color: c.text, fontWeight: "600" },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: c.bg },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="scan" options={{ title: "Scan", presentation: "fullScreenModal", headerShown: false }} />
        <Stack.Screen name="attendance/qr/[sessionId]" options={{ title: "Attendance QR", presentation: "fullScreenModal", headerShown: false }} />
      </Stack>
    </RealtimeProvider>
  );
}
