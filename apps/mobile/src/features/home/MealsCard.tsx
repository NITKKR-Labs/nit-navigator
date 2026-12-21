import { View } from "react-native";
import { useRouter } from "expo-router";
import type { MealView } from "@nav/contracts";
import { campusTime, toMinutes } from "@nav/core";
import { space, useColors } from "@/lib/theme";
import { titleCase } from "@/lib/format";
import { Card, Pill, SectionHeader, Text } from "@/components";

const mealEnds: Record<MealView["meal"], number> = { breakfast: 10 * 60, lunch: 15 * 60, snacks: 18 * 60, dinner: 22 * 60 };

export function MealsCard({ meals }: { meals: MealView[] }) {
  const router = useRouter();
  const c = useColors();
  const nowMin = toMinutes(campusTime());
  const upcoming = meals.find((m) => nowMin < mealEnds[m.meal])?.meal;
  return (
    <View>
      <SectionHeader title={`Mess today${meals[0] ? ` · ${meals[0].hostel}` : ""}`} action="Week menu" onAction={() => router.push("/mess")} />
      <Card padded={false}>
        {meals.map((m, i) => (
          <View key={m.id} style={{ padding: space.lg, gap: 4, borderBottomWidth: i < meals.length - 1 ? 1 : 0, borderBottomColor: c.border, backgroundColor: m.meal === upcoming ? c.brandSoft : "transparent" }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
              <Text weight="700">{titleCase(m.meal)}</Text>
              {m.meal === upcoming ? <Pill label="Up next" tone="brand" /> : null}
              <View style={{ flex: 1 }} />
              {m.avgRating ? (
                <Text variant="small" muted>
                  ★ {m.avgRating.toFixed(1)}
                </Text>
              ) : null}
            </View>
            <Text variant="small" muted>
              {m.items.join(", ")}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}
