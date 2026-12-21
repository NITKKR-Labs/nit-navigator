import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { api } from "@/lib/api";
import { useApi } from "@/lib/query";
import { formatDateTime, titleCase } from "@/lib/format";
import { radius, space, useColors } from "@/lib/theme";
import { Button, Card, ErrorState, Icon, Screen, SkeletonList, Text } from "@/components";

/** Public verification screen for signed notices and issued documents. */
export default function VerifyScreen() {
  const { kind, id } = useLocalSearchParams<{ kind?: "notice" | "document"; id?: string }>();
  const router = useRouter();
  return (
    <>
      <Stack.Screen options={{ title: "Verify" }} />
      {!id ? (
        <Screen>
          <Text muted>Scan the QR on a printed notice or certificate to check that it's genuine.</Text>
          <Button title="Scan a code" icon="qr-code-outline" onPress={() => router.push("/scan")} />
        </Screen>
      ) : kind === "document" ? (
        <DocumentResult token={id} />
      ) : (
        <NoticeResult id={id} />
      )}
    </>
  );
}

function Verdict({ valid, reason, title }: { valid: boolean; reason: string | null; title: string }) {
  const c = useColors();
  return (
    <View style={{ alignItems: "center", gap: space.sm, padding: space.xl, borderRadius: radius.card, backgroundColor: valid ? c.successSoft : c.dangerSoft }} accessibilityLiveRegion="polite">
      <Icon name={valid ? "shield-checkmark" : "warning"} size={48} color={valid ? c.success : c.danger} />
      <Text variant="h2" color={valid ? c.success : c.danger} center>
        {valid ? "Genuine" : "Could not verify"}
      </Text>
      <Text center color={valid ? c.success : c.danger}>
        {valid ? title : (reason ?? "The signature doesn't match. Treat this copy with suspicion.")}
      </Text>
    </View>
  );
}

function KeyLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="small" muted>
        {label}
      </Text>
      <Text selectable style={{ fontFamily: label.includes("key") || label.includes("hash") ? "monospace" : undefined }} numberOfLines={3}>
        {value}
      </Text>
    </View>
  );
}

function NoticeResult({ id }: { id: string }) {
  const router = useRouter();
  const q = useApi(api.verify.notice, { id });
  if (q.isPending) return <SkeletonList rows={2} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const v = q.data!;
  return (
    <Screen>
      <Verdict valid={v.valid} reason={v.reason} title={v.notice ? `Signed by ${v.notice.issuerLabel}` : "Signed notice"} />
      {v.notice ? (
        <Card style={{ gap: space.md }}>
          <KeyLine label="Notice" value={v.notice.title} />
          <KeyLine label="Issuer" value={v.notice.issuerLabel} />
          <KeyLine label="Published" value={formatDateTime(v.notice.publishedAt)} />
          {v.notice.withdrawnAt ? <KeyLine label="Withdrawn" value={formatDateTime(v.notice.withdrawnAt)} /> : null}
          {v.key ? <KeyLine label={`Signing key · ${v.key.label}${v.key.retiredAt ? " (retired)" : ""}`} value={v.key.publicKey} /> : null}
          {v.contentHash ? <KeyLine label="Content hash" value={v.contentHash} /> : null}
        </Card>
      ) : null}
      {v.notice ? <Button title="Open notice" variant="secondary" onPress={() => router.push(`/notices/${v.notice!.id}`)} /> : null}
    </Screen>
  );
}

function DocumentResult({ token }: { token: string }) {
  const q = useApi(api.verify.document, { token });
  if (q.isPending) return <SkeletonList rows={2} />;
  if (q.isError && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const v = q.data!;
  return (
    <Screen>
      <Verdict valid={v.valid} reason={v.reason} title={v.document ? `${v.document.title} for ${v.document.holderName}` : "Issued document"} />
      {v.document ? (
        <Card style={{ gap: space.md }}>
          <KeyLine label="Document" value={`${v.document.title} (${titleCase(v.document.kind)})`} />
          <KeyLine label="Issued to" value={`${v.document.holderName}${v.document.holderRollNo ? ` · ${v.document.holderRollNo}` : ""}`} />
          <KeyLine label="Issued" value={formatDateTime(v.document.issuedAt)} />
          {v.document.revokedAt ? <KeyLine label="Revoked" value={formatDateTime(v.document.revokedAt)} /> : null}
          {v.key ? <KeyLine label={`Signing key · ${v.key.label}`} value={v.key.publicKey} /> : null}
        </Card>
      ) : null}
    </Screen>
  );
}
