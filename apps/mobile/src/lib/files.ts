import * as WebBrowser from "expo-web-browser";
import { api, client, fixUrl } from "./api";

/** Resolve a stored file to a (signed) URL and open it in the in-app browser. */
export async function openFile(fileId: string) {
  const { url } = await client.call(api.files.url, { id: fileId });
  await WebBrowser.openBrowserAsync(fixUrl(url));
}

export async function openUrl(url: string) {
  await WebBrowser.openBrowserAsync(fixUrl(url));
}
