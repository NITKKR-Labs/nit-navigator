import { Platform, type TextInputKeyPressEvent } from "react-native";

/**
 * On web with a keyboard, Enter sends and Shift+Enter adds a new line, like any chat app.
 * Phones keep Enter as a newline; they have the send button.
 */
export function enterToSend(send: () => void) {
  if (Platform.OS !== "web") return undefined;
  return (e: TextInputKeyPressEvent) => {
    const ev = e.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
    if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
      e.preventDefault();
      send();
    }
  };
}
