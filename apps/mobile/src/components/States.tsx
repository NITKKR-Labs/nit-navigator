import { useEffect, useRef } from "react";
import { Animated, View, type DimensionValue } from "react-native";
import { radius, space, useColors } from "@/lib/theme";
import { errorMessage } from "@/lib/api";
import { Text } from "./Text";
import { Icon, type IconName } from "./Icon";
import { Button } from "./Button";

export function EmptyState({ icon = "leaf-outline", title, body, action, onAction }: { icon?: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  const c = useColors();
  return (
    <View style={{ alignItems: "center", paddingVertical: space.xxl, paddingHorizontal: space.xl, gap: space.sm }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center", marginBottom: space.sm }}>
        <Icon name={icon} size={26} color={c.brandText} />
      </View>
      <Text variant="h3" center>
        {title}
      </Text>
      {body ? (
        <Text variant="body" muted center style={{ maxWidth: 320 }}>
          {body}
        </Text>
      ) : null}
      {action && onAction ? <Button title={action} onPress={onAction} variant="secondary" small style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const c = useColors();
  return (
    <View style={{ alignItems: "center", paddingVertical: compact ? space.lg : space.xxl, paddingHorizontal: space.xl, gap: space.sm }}>
      <Icon name="cloud-offline-outline" size={28} color={c.danger} />
      <Text variant="h3" center>
        Couldn't load this
      </Text>
      <Text variant="small" muted center style={{ maxWidth: 320 }}>
        {errorMessage(error)}
      </Text>
      {onRetry ? <Button title="Try again" icon="refresh" onPress={onRetry} variant="secondary" small style={{ marginTop: space.sm }} /> : null}
    </View>
  );
}

/** Inline error under a form or button. */
export function InlineError({ error }: { error: unknown }) {
  const c = useColors();
  if (!error) return null;
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", backgroundColor: c.dangerSoft, padding: space.md, borderRadius: radius.control }}>
      <Icon name="alert-circle" size={18} color={c.danger} />
      <Text variant="small" color={c.danger} style={{ flex: 1 }}>
        {errorMessage(error)}
      </Text>
    </View>
  );
}

export function Skeleton({ width = "100%", height = 16, r = 8, style }: { width?: DimensionValue; height?: number; r?: number; style?: object }) {
  const c = useColors();
  const pulse = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: c.skeleton, opacity: pulse }, style]} />;
}

/** A stack of card-shaped skeletons for list screens. */
export function SkeletonList({ rows = 5, card = true }: { rows?: number; card?: boolean }) {
  const c = useColors();
  return (
    <View accessibilityLabel="Loading" style={{ gap: space.md, padding: space.lg }}>
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={i}
          style={{
            backgroundColor: card ? c.surface : "transparent",
            borderRadius: radius.card,
            borderWidth: card ? 1 : 0,
            borderColor: c.border,
            padding: space.lg,
            gap: 10,
          }}
        >
          <Skeleton width="55%" height={16} />
          <Skeleton width="85%" height={12} />
          {i % 2 === 0 ? <Skeleton width="35%" height={12} /> : null}
        </View>
      ))}
    </View>
  );
}
