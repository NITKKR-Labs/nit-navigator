import type { FileView, UploadMeta } from "@nav/contracts";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { client } from "./api";

export type LocalFile = { uri: string; name: string; mime: string; size?: number | null };

/** Read a local (file://, content://, blob:) URI into a Blob and upload it through the contract client. */
export async function uploadLocalFile(file: LocalFile, meta: Omit<UploadMeta, "name" | "mime" | "size">): Promise<FileView> {
  const res = await fetch(file.uri);
  const blob = await res.blob();
  return client.upload({ name: file.name, mime: file.mime || blob.type || "application/octet-stream", size: blob.size || file.size || 1, ...meta }, blob);
}

export async function pickDocument(types: string[] = ["*/*"]): Promise<LocalFile | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: types, copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.name, mime: a.mimeType ?? "application/octet-stream", size: a.size ?? null };
}

export async function pickImages(max = 6): Promise<LocalFile[]> {
  const r = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: max > 1,
    selectionLimit: max,
    quality: 0.7,
  });
  if (r.canceled) return [];
  return r.assets.slice(0, max).map((a, i) => ({
    uri: a.uri,
    name: a.fileName ?? `photo-${Date.now()}-${i}.jpg`,
    mime: a.mimeType ?? "image/jpeg",
    size: a.fileSize ?? null,
  }));
}
