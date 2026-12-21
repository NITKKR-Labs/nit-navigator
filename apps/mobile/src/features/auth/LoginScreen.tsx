import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as AuthSession from "expo-auth-session";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import Svg, { Circle, Path } from "react-native-svg";
import { api, client, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ALLOWED_DOMAIN, DEV_LOGIN, googleClientIdForPlatform } from "@/lib/config";
import { useApi } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { palette, radius, space, useColors } from "@/lib/theme";
import { Button, CompassMark, Field, Icon, InlineError, Skeleton, Text } from "@/components";

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_DISCOVERY = "https://accounts.google.com";

export default function LoginScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { signIn } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const googleClientId = googleClientIdForPlatform();

  const finish = async (fn: () => Promise<Parameters<typeof signIn>[0]>, key: string) => {
    setBusy(key);
    setError(null);
    try {
      const result = await fn();
      haptic.success();
      await signIn(result);
    } catch (e) {
      haptic.error();
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }} keyboardShouldPersistTaps="handled">
        <Hero />
        <View style={{ paddingHorizontal: space.xl, gap: space.lg, marginTop: space.xl, maxWidth: 480, width: "100%", alignSelf: "center" }}>
          {googleClientId ? (
            <GoogleButton clientId={googleClientId} busy={busy === "google"} onIdToken={(idToken) => finish(() => client.call(api.auth.google, { idToken, client: "mobile" }), "google")} onError={setError} />
          ) : null}
          {!googleClientId && !DEV_LOGIN ? (
            <Text muted center>
              Sign-in isn't configured for this build. Set EXPO_PUBLIC_GOOGLE_*_CLIENT_ID or enable dev login.
            </Text>
          ) : null}
          <InlineError error={error} />
          {DEV_LOGIN ? <DevLogin busy={busy} onLogin={(email) => finish(() => client.call(api.auth.dev, { email, client: "mobile" }), email)} /> : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Hero() {
  const c = useColors();
  return (
    <View style={{ paddingHorizontal: space.xl, gap: space.md, maxWidth: 480, width: "100%", alignSelf: "center" }}>
      <View style={{ height: 180, borderRadius: radius.card + 8, backgroundColor: palette.brandInk, overflow: "hidden", justifyContent: "flex-end", padding: space.lg }}>
        {/* Contour lines: a quiet nod to a campus survey map. */}
        <Svg width="100%" height="100%" viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", top: 0, left: 0 }}>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Path
              key={i}
              d={`M-20 ${150 - i * 22} C 60 ${120 - i * 22}, 120 ${175 - i * 22}, 200 ${140 - i * 22} S 330 ${100 - i * 20}, 390 ${130 - i * 22}`}
              stroke="#FFFFFF"
              strokeOpacity={0.07 + i * 0.012}
              strokeWidth={1.2}
              fill="none"
            />
          ))}
          <Circle cx={292} cy={58} r={4} fill={palette.accent} />
          <Circle cx={292} cy={58} r={12} stroke={palette.accent} strokeOpacity={0.4} strokeWidth={1.5} fill="none" />
        </Svg>
        <CompassMark size={56} />
      </View>
      <Text variant="title" style={{ marginTop: space.sm }}>
        Navigator
      </Text>
      <Text muted>Classes, attendance, notices and everything else at NIT Kurukshetra, in one place.</Text>
    </View>
  );
}

function GoogleButton({ clientId, busy, onIdToken, onError }: { clientId: string; busy: boolean; onIdToken: (t: string) => void; onError: (e: unknown) => void }) {
  const discovery = AuthSession.useAutoDiscovery(GOOGLE_DISCOVERY);
  const nonce = useMemo(() => Crypto.randomUUID(), []);
  // Google's Android/iOS client types don't allow the implicit id_token flow, so native uses
  // authorization code + PKCE and exchanges the code for the ID token. Web uses id_token directly.
  const native = Platform.OS !== "web";
  const redirectUri = AuthSession.makeRedirectUri({ scheme: "navigator", path: "oauthredirect", native: "in.ac.nitkkr.navigator:/oauthredirect" });
  const [request, response, promptAsync] = AuthSession.useAuthRequest(
    {
      clientId,
      redirectUri,
      responseType: native ? AuthSession.ResponseType.Code : AuthSession.ResponseType.IdToken,
      usePKCE: native,
      scopes: ["openid", "email", "profile"],
      extraParams: { nonce, hd: ALLOWED_DOMAIN, prompt: "select_account" },
    },
    discovery,
  );

  useEffect(() => {
    if (!response) return;
    if (response.type === "error") {
      onError(new Error(response.error?.message ?? "Google sign-in failed"));
      return;
    }
    if (response.type !== "success") return;
    const direct = response.params.id_token ?? response.authentication?.idToken;
    if (direct) {
      onIdToken(direct);
      return;
    }
    if (response.params.code && discovery && request?.codeVerifier) {
      AuthSession.exchangeCodeAsync({ clientId, code: response.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier } }, discovery)
        .then((tok) => (tok.idToken ? onIdToken(tok.idToken) : onError(new Error("Google didn't return an ID token"))))
        .catch((e) => onError(new Error(errorMessage(e))));
    }
  }, [response]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Button title="Continue with Google" icon="logo-google" loading={busy} disabled={!request} onPress={() => void promptAsync()} accessibilityLabel={`Continue with your ${ALLOWED_DOMAIN} Google account`} />;
}

function DevLogin({ busy, onLogin }: { busy: string | null; onLogin: (email: string) => void }) {
  const c = useColors();
  const [email, setEmail] = useState("");
  const accounts = useApi(api.auth.devAccounts, undefined, { staleTime: Infinity, retry: 1 });
  return (
    <View style={{ gap: space.md, marginTop: space.md }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
        <Text variant="small" muted>
          Dev login
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      </View>
      {accounts.isPending ? (
        <View style={{ gap: space.sm }}>
          <Skeleton height={56} r={radius.card} />
          <Skeleton height={56} r={radius.card} />
        </View>
      ) : accounts.isError ? (
        <Text variant="small" muted>
          Couldn't list seeded accounts ({errorMessage(accounts.error)}). Type an email below.
        </Text>
      ) : (
        <View style={{ gap: space.sm }}>
          {accounts.data.map((a) => (
            <Pressable
              key={a.email}
              accessibilityRole="button"
              accessibilityLabel={`Sign in as ${a.name}, ${a.label}`}
              disabled={!!busy}
              onPress={() => {
                haptic.tap();
                onLogin(a.email);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: space.md,
                minHeight: 56,
                paddingHorizontal: space.lg,
                borderRadius: radius.card,
                borderWidth: 1,
                borderColor: c.border,
                backgroundColor: pressed ? c.brandSoft : c.surface,
              })}
            >
              <View style={{ flex: 1 }}>
                <Text weight="600">{a.name}</Text>
                <Text variant="small" muted>
                  {a.label} · {a.email}
                </Text>
              </View>
              {busy === a.email ? <Text variant="small" muted>Signing in…</Text> : <Icon name="arrow-forward" size={18} color={c.muted} />}
            </Pressable>
          ))}
        </View>
      )}
      <Field placeholder={`name@${ALLOWED_DOMAIN}`} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoCorrect={false} label="Email" />
      <Button title="Sign in with email" variant="secondary" loading={busy === email.trim()} disabled={!email.includes("@")} onPress={() => onLogin(email.trim())} />
    </View>
  );
}
