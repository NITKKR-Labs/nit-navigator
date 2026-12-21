import { Pressable, Switch, TextInput, View, type TextInputProps } from "react-native";
import { radius, space, useColors } from "@/lib/theme";
import { haptic } from "@/lib/haptics";
import { Text } from "./Text";
import { Icon } from "./Icon";

export function Field({ label, hint, required, ...props }: TextInputProps & { label?: string; hint?: string; required?: boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="small" weight="600">
          {label}
          {required ? <Text variant="small" color={c.danger}> *</Text> : null}
        </Text>
      ) : null}
      <TextInput
        placeholderTextColor={c.muted}
        accessibilityLabel={label ?? props.placeholder}
        {...props}
        style={[
          {
            minHeight: props.multiline ? 96 : 48,
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: c.border,
            backgroundColor: c.surface,
            color: c.text,
            paddingHorizontal: space.md,
            paddingVertical: props.multiline ? space.md : 0,
            fontSize: 15,
            textAlignVertical: props.multiline ? "top" : "center",
          },
          props.style,
        ]}
      />
      {hint ? (
        <Text variant="small" muted>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function SearchField(props: TextInputProps) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.control, paddingHorizontal: space.md, minHeight: 44, gap: 8 }}>
      <Icon name="search" size={18} color={c.muted} />
      <TextInput
        placeholderTextColor={c.muted}
        returnKeyType="search"
        autoCorrect={false}
        accessibilityLabel={props.placeholder ?? "Search"}
        {...props}
        style={{ flex: 1, color: c.text, fontSize: 15, minHeight: 44 }}
      />
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48 }}>
      <View style={{ flex: 1 }}>
        <Text weight="600">{label}</Text>
        {hint ? (
          <Text variant="small" muted>
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={(v) => {
          haptic.tap();
          onChange(v);
        }}
        trackColor={{ true: c.brand, false: c.border }}
      />
    </View>
  );
}

/** Pick one (or many) from a list of string options as tappable pills. */
export function OptionPicker({ options, value, onChange, multi }: { options: string[]; value: string | string[]; onChange: (v: string | string[]) => void; multi?: boolean }) {
  const c = useColors();
  const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
      {options.map((o) => {
        const on = selected.has(o);
        return (
          <Pressable
            key={o}
            accessibilityRole={multi ? "checkbox" : "radio"}
            accessibilityState={{ checked: on }}
            accessibilityLabel={o}
            onPress={() => {
              haptic.tap();
              if (multi) {
                const next = new Set(selected);
                if (on) next.delete(o);
                else next.add(o);
                onChange([...next]);
              } else onChange(o);
            }}
            style={{
              minHeight: 40,
              paddingHorizontal: 14,
              justifyContent: "center",
              borderRadius: radius.control,
              borderWidth: 1,
              borderColor: on ? c.brand : c.border,
              backgroundColor: on ? c.brandSoft : c.surface,
            }}
          >
            <Text variant="small" weight="600" color={on ? c.brandText : c.text}>
              {o}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
