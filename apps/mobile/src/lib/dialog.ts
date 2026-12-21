import { Alert, Platform, type AlertButton } from "react-native";

/**
 * `Alert.alert` with a web fallback (react-native-web's Alert is a no-op).
 * On web: no buttons → window.alert; otherwise window.confirm runs the first non-cancel button.
 */
export function alert(title: string, message?: string, buttons?: AlertButton[]) {
  if (Platform.OS !== "web") {
    Alert.alert(title, message, buttons);
    return;
  }
  const text = message ? `${title}\n\n${message}` : title;
  const actions = (buttons ?? []).filter((b) => b.style !== "cancel");
  if (actions.length === 0) {
    globalThis.alert?.(text);
    buttons?.[0]?.onPress?.();
    return;
  }
  if (globalThis.confirm?.(text)) actions[0]!.onPress?.();
  else buttons?.find((b) => b.style === "cancel")?.onPress?.();
}
