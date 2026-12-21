import { alert } from "@/lib/dialog";
import { useState } from "react";
import { Share, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import type { RequestView } from "@nav/contracts";
import { api, client, errorMessage, fixUrl } from "@/lib/api";
import { useApi } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { formatDate, timeAgo, titleCase } from "@/lib/format";
import { space } from "@/lib/theme";
import { Button, Card, Chips, EmptyState, ErrorState, IconButton, ListRow, Pill, Screen, SkeletonList } from "@/components";

export const requestTone: Record<RequestView["status"], "brand" | "accent" | "success" | "danger" | "neutral"> = {
  submitted: "brand",
  in_review: "accent",
  approved: "success",
  issued: "success",
  rejected: "danger",
  cancelled: "neutral",
};

export default function RequestsScreen() {
  const t = useT();
  const router = useRouter();
  const [tab, setTab] = useState<"requests" | "documents">("requests");
  const reqs = useApi(api.requests.mine);
  const docs = useApi(api.requests.documents, undefined, { enabled: tab === "documents" });
  const q = tab === "requests" ? reqs : docs;
  return (
    <>
      <Stack.Screen options={{ title: t("h.requests") }} />
      <Chips
        options={[
          { value: "requests", label: "My requests" },
          { value: "documents", label: "My documents" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {q.isPending ? (
        <SkeletonList rows={4} />
      ) : q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentStyle={{ paddingTop: 0 }}>
          {tab === "requests" ? (
            <>
              <Button title="New request" icon="add" onPress={() => router.push("/requests/new")} />
              {reqs.data!.length === 0 ? (
                <EmptyState icon="document-text-outline" title="No requests yet" body="Ask for a bonafide certificate, NOC or other documents. You can track each approval step here." />
              ) : (
                <Card padded={false}>
                  {reqs.data!.map((r, i) => (
                    <ListRow key={r.id} title={r.type.name} subtitle={`Filed ${timeAgo(r.createdAt)} · step ${Math.min(r.currentStep + 1, r.steps.length)} of ${r.steps.length}`} right={<Pill label={titleCase(r.status)} tone={requestTone[r.status]} />} divider={i < reqs.data!.length - 1} onPress={() => router.push(`/requests/${r.id}`)} />
                  ))}
                </Card>
              )}
            </>
          ) : docs.data!.length === 0 ? (
            <EmptyState icon="folder-open-outline" title="No documents yet" body="Certificates issued to you appear here, signed and ready to share." />
          ) : (
            <Card padded={false}>
              {docs.data!.map((d, i) => (
                <ListRow
                  key={d.id}
                  icon={d.revokedAt ? "close-circle-outline" : "document-attach-outline"}
                  title={d.title}
                  subtitle={`${titleCase(d.kind)} · issued ${formatDate(d.issuedAt)}${d.revokedAt ? " · revoked" : ""}`}
                  divider={i < docs.data!.length - 1}
                  chevron={false}
                  onPress={() =>
                    void client
                      .call(api.requests.documentUrl, { id: d.id })
                      .then(({ url }) => WebBrowser.openBrowserAsync(fixUrl(url)))
                      .catch((e) => alert("Couldn't open document", errorMessage(e)))
                  }
                  right={
                    <View style={{ flexDirection: "row" }}>
                      <IconButton icon="share-outline" label={`Share verification link for ${d.title}`} onPress={() => void Share.share({ message: `${d.title} — verify at ${d.verifyUrl}`, url: d.verifyUrl })} />
                    </View>
                  }
                />
              ))}
            </Card>
          )}
          <View style={{ height: space.sm }} />
        </Screen>
      )}
    </>
  );
}
