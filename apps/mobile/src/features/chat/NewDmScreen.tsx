import { useEffect, useState } from "react";
import { FlatList, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { api } from "@/lib/api";
import { invalidate, useApi, useApiMutation } from "@/lib/query";
import { space } from "@/lib/theme";
import { Avatar, EmptyState, ErrorState, InlineError, ListRow, Page, SearchField, SkeletonList } from "@/components";

export default function NewDmScreen() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  const q = useApi(api.users.search, { q: dq, limit: 20 }, { enabled: dq.length >= 2 });
  const dm = useApiMutation(api.channels.dm, {
    onSuccess: (ch) => {
      void invalidate(api.channels.mine);
      router.replace(`/chat/${ch.id}`);
    },
  });
  return (
    <Page>
      <Stack.Screen options={{ title: "New message" }} />
      <View style={{ padding: space.lg, gap: space.sm }}>
        <SearchField placeholder="Search people by name or roll no." value={search} onChangeText={setSearch} autoFocus />
        <InlineError error={dm.error} />
      </View>
      {dq.length < 2 ? (
        <EmptyState icon="person-add-outline" title="Find someone" body="Type at least two letters of a name or roll number." />
      ) : q.isPending ? (
        <SkeletonList rows={4} card={false} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <FlatList
          data={q.data}
          keyExtractor={(u) => u.id}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<EmptyState icon="search-outline" title="No one found" />}
          renderItem={({ item }) => <ListRow left={<Avatar name={item.name} url={item.avatarUrl} size={40} />} title={item.name} subtitle={item.subtitle} onPress={() => dm.mutate({ userId: item.id })} />}
        />
      )}
    </Page>
  );
}
