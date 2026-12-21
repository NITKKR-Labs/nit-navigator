import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Image } from "expo-image";
import type { ListingView } from "@nav/contracts";
import { api, client } from "@/lib/api";
import { invalidate } from "@/lib/query";
import { haptic } from "@/lib/haptics";
import { pickImages, uploadLocalFile, type LocalFile } from "@/lib/upload";
import { radius, space, useColors } from "@/lib/theme";
import { Button, Field, Icon, InlineError, OptionPicker, Screen, Text } from "@/components";
import { KIND_LABEL } from "./MarketScreen";

const KINDS: ListingView["kind"][] = ["sell", "buy", "lost", "found", "ride"];

export default function NewListingScreen() {
  const params = useLocalSearchParams<{ kind?: ListingView["kind"] }>();
  const router = useRouter();
  const c = useColors();
  const [kind, setKind] = useState<ListingView["kind"]>(KINDS.includes(params.kind as ListingView["kind"]) ? (params.kind as ListingView["kind"]) : "sell");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [when, setWhen] = useState("");
  const [seats, setSeats] = useState("");
  const [photos, setPhotos] = useState<LocalFile[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      // Listing photos are public so they render for everyone without signed URLs.
      const uploaded = await Promise.all(photos.map((p) => uploadLocalFile(p, { purpose: "listing", visibility: "public" })));
      let rideAt: string | null = null;
      if (kind === "ride" && when.trim()) {
        const d = new Date(when.trim().replace(" ", "T") + (/[+Z]/.test(when) ? "" : "+05:30"));
        if (Number.isNaN(d.getTime())) throw new Error("Use the format YYYY-MM-DD HH:MM for the ride time.");
        rideAt = d.toISOString();
      }
      const l = await client.call(api.listings.create, {
        kind,
        title: title.trim() || (kind === "ride" ? `${from.trim()} → ${to.trim()}` : ""),
        description: desc.trim(),
        price: price ? Math.round(Number(price)) : null,
        location: location.trim() || null,
        rideFrom: kind === "ride" ? from.trim() || null : null,
        rideTo: kind === "ride" ? to.trim() || null : null,
        rideAt,
        seats: kind === "ride" && seats ? Number(seats) : null,
        photoFileIds: uploaded.map((f) => f.id),
      });
      haptic.success();
      void invalidate(api.listings.list);
      router.replace(`/market/${l.id}`);
    } catch (e) {
      haptic.error();
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const valid = kind === "ride" ? from.trim() && to.trim() : title.trim();
  return (
    <>
      <Stack.Screen options={{ title: "New post" }} />
      <Screen>
        <OptionPicker options={KINDS.map((k) => KIND_LABEL[k])} value={KIND_LABEL[kind]} onChange={(v) => setKind(KINDS.find((k) => KIND_LABEL[k] === v) ?? "sell")} />
        {kind === "ride" ? (
          <>
            <Field label="From" required placeholder="Campus main gate" value={from} onChangeText={setFrom} maxLength={80} />
            <Field label="To" required placeholder="Delhi airport" value={to} onChangeText={setTo} maxLength={80} />
            <Field label="When" placeholder="2026-10-24 06:30" value={when} onChangeText={setWhen} hint="Campus time (IST)" />
            <Field label="Seats" keyboardType="number-pad" value={seats} onChangeText={setSeats} maxLength={2} />
          </>
        ) : (
          <Field label="Title" required placeholder={kind === "lost" ? "Black JBL earbuds case" : "Engineering Graphics drafter"} value={title} onChangeText={setTitle} maxLength={120} />
        )}
        {kind !== "lost" && kind !== "found" ? <Field label={kind === "ride" ? "Price per seat (₹)" : "Price (₹)"} keyboardType="number-pad" value={price} onChangeText={setPrice} maxLength={8} /> : null}
        {kind !== "ride" ? <Field label={kind === "lost" ? "Last seen at" : kind === "found" ? "Found at" : "Pickup location"} value={location} onChangeText={setLocation} maxLength={120} /> : null}
        <Field label="Details" multiline value={desc} onChangeText={setDesc} maxLength={3000} />
        <Text weight="600">Photos ({photos.length}/6)</Text>
        <ScrollView horizontal contentContainerStyle={{ gap: space.sm }}>
          {photos.map((p, i) => (
            <Pressable key={p.uri} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setPhotos((x) => x.filter((_, j) => j !== i))}>
              <Image source={{ uri: p.uri }} style={{ width: 88, height: 88, borderRadius: radius.control }} />
              <View style={{ position: "absolute", top: 4, right: 4, backgroundColor: c.scrim, borderRadius: 10 }}>
                <Icon name="close" size={16} color="#FFF" />
              </View>
            </Pressable>
          ))}
          {photos.length < 6 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add photos"
              onPress={() => void pickImages(6 - photos.length).then((p) => setPhotos((x) => [...x, ...p].slice(0, 6)))}
              style={{ width: 88, height: 88, borderRadius: radius.control, borderWidth: 1, borderStyle: "dashed", borderColor: c.border, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="camera-outline" size={24} color={c.muted} />
            </Pressable>
          ) : null}
        </ScrollView>
        <InlineError error={error} />
        <Button title="Post" loading={busy} disabled={!valid} onPress={() => void submit()} />
      </Screen>
    </>
  );
}
