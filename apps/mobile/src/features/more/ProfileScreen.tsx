import { useState } from "react";
import { Pressable, View } from "react-native";
import { Stack } from "expo-router";
import { api, client, qk } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { queryClient, useApi, useApiMutation } from "@/lib/query";
import { useT } from "@/lib/i18n";
import { haptic } from "@/lib/haptics";
import { pickImages, uploadLocalFile } from "@/lib/upload";
import { space, useColors } from "@/lib/theme";
import { Avatar, Button, Card, Field, InlineError, ListRow, OptionPicker, Screen, Text } from "@/components";

export default function ProfileScreen() {
  const me = useMe();
  const t = useT();
  const c = useColors();
  const hostels = useApi(api.hostel.hostels, undefined, { staleTime: Infinity });
  const [phone, setPhone] = useState(me.phone ?? "");
  const [hostel, setHostel] = useState(me.hostel ?? "");
  const [room, setRoom] = useState(me.hostelRoom ?? "");
  const [bio, setBio] = useState(me.bio ?? "");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState<unknown>(null);
  const update = useApiMutation(api.me.update, {
    onSuccess: (m) => {
      haptic.success();
      queryClient.setQueryData(qk(api.me.get), m);
    },
    onError: () => haptic.error(),
  });
  const changeAvatar = async () => {
    const [img] = await pickImages(1);
    if (!img) return;
    setAvatarBusy(true);
    setAvatarError(null);
    try {
      const f = await uploadLocalFile(img, { purpose: "avatar", visibility: "public" });
      const m = await client.call(api.me.update, { avatarFileId: f.id });
      queryClient.setQueryData(qk(api.me.get), m);
      haptic.success();
    } catch (e) {
      setAvatarError(e);
    } finally {
      setAvatarBusy(false);
    }
  };
  const dirty = phone !== (me.phone ?? "") || hostel !== (me.hostel ?? "") || room !== (me.hostelRoom ?? "") || bio !== (me.bio ?? "");
  return (
    <>
      <Stack.Screen options={{ title: t("h.profile") }} />
      <Screen>
        <View style={{ alignItems: "center", gap: space.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => void changeAvatar()} disabled={avatarBusy}>
            <Avatar name={me.name} url={me.avatarUrl} size={96} />
          </Pressable>
          <Button title={avatarBusy ? "Uploading…" : "Change photo"} variant="ghost" small loading={avatarBusy} onPress={() => void changeAvatar()} />
          <InlineError error={avatarError} />
          <Text variant="h2">{me.name}</Text>
          <Text muted>{me.email}</Text>
        </View>
        <Card padded={false}>
          {me.rollNo ? <ListRow icon="id-card-outline" title={me.rollNo} subtitle="Roll number" /> : null}
          {me.employeeId ? <ListRow icon="id-card-outline" title={me.employeeId} subtitle="Employee ID" /> : null}
          {me.department ? <ListRow icon="business-outline" title={me.department.name} subtitle="Department" /> : null}
          {me.program ? <ListRow icon="school-outline" title={me.program.name} subtitle={me.batch ? `Batch ${me.batch.name}${me.section ? ` · Section ${me.section.name}` : ""}` : "Program"} /> : null}
          {me.clubs.length ? <ListRow icon="people-outline" title={me.clubs.map((x) => x.name).join(", ")} subtitle="Clubs" divider={false} /> : null}
        </Card>
        <Text variant="small" muted>
          Your name, roll number and department come from the institute's records. Contact the academic office to correct them.
        </Text>
        <Card style={{ gap: space.md }}>
          <Field label="Phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} maxLength={20} />
          <Text variant="small" weight="600">
            Hostel
          </Text>
          {hostels.data?.length ? <OptionPicker options={hostels.data} value={hostel} onChange={(v) => setHostel(v as string)} /> : <Field placeholder="e.g. Hostel 4" value={hostel} onChangeText={setHostel} maxLength={40} />}
          <Field label="Room" value={room} onChangeText={setRoom} maxLength={20} />
          <Field label="Bio" multiline value={bio} onChangeText={setBio} maxLength={500} placeholder="A line about you, shown in chat and clubs" />
        </Card>
        <InlineError error={update.error} />
        <Button
          title={dirty ? "Save changes" : "Saved"}
          disabled={!dirty}
          loading={update.isPending}
          onPress={() => update.mutate({ phone: phone.trim() || null, hostel: hostel.trim() || null, hostelRoom: room.trim() || null, bio: bio.trim() || null })}
        />
        <View style={{ height: space.md, backgroundColor: c.bg }} />
      </Screen>
    </>
  );
}
