import { Fragment, type ReactNode } from "react";
import { Linking, View } from "react-native";
import { space, useColors } from "@/lib/theme";
import { Text } from "./Text";

/**
 * A deliberately small Markdown renderer: #/##/### headings, **bold**, *italic*, `code`,
 * [links](url), bare URLs, "- " / "* " bullets, "1. " numbered lists, "> " quotes and paragraphs.
 */
export function MarkdownText({ children, onLink }: { children: string; onLink?: (url: string) => void }) {
  const c = useColors();
  const open = onLink ?? ((url: string) => void Linking.openURL(url));
  const blocks = parseBlocks(children);
  return (
    <View style={{ gap: space.sm }}>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h":
            return (
              <Text key={i} variant={b.level === 1 ? "h2" : "h3"} accessibilityRole="header" style={{ marginTop: i ? space.sm : 0 }}>
                {inline(b.text, c.brandText, open)}
              </Text>
            );
          case "ul":
          case "ol":
            return (
              <View key={i} style={{ gap: 4 }}>
                {b.items.map((item, j) => (
                  <View key={j} style={{ flexDirection: "row", gap: 8, paddingLeft: 4 }}>
                    <Text muted style={{ minWidth: 16 }}>
                      {b.kind === "ul" ? "•" : `${j + 1}.`}
                    </Text>
                    <Text style={{ flex: 1 }}>{inline(item, c.brandText, open)}</Text>
                  </View>
                ))}
              </View>
            );
          case "quote":
            return (
              <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: c.border, paddingLeft: space.md }}>
                <Text muted>{inline(b.text, c.brandText, open)}</Text>
              </View>
            );
          default:
            return <Text key={i}>{inline(b.text, c.brandText, open)}</Text>;
        }
      })}
    </View>
  );
}

type Block =
  | { kind: "h"; level: number; text: string }
  | { kind: "p"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "ul" | "ol"; items: string[] };

function parseBlocks(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    const ul = line.match(/^\s*[-*+]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const q = line.match(/^>\s?(.*)$/);
    if (!line.trim()) {
      flush();
    } else if (h) {
      flush();
      out.push({ kind: "h", level: h[1]!.length, text: h[2]! });
    } else if (ul || ol) {
      flush();
      const kind = ul ? "ul" : "ol";
      const text = (ul ?? ol)![1]!;
      const last = out[out.length - 1];
      if (last && last.kind === kind) last.items.push(text);
      else out.push({ kind, items: [text] });
    } else if (q) {
      flush();
      const last = out[out.length - 1];
      if (last && last.kind === "quote") last.text += ` ${q[1]}`;
      else out.push({ kind: "quote", text: q[1] ?? "" });
    } else {
      para.push(line.trim());
    }
  }
  flush();
  return out;
}

const TOKEN = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|_[^_\s][^_]*_|`[^`]+`|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s)]+)/g;

function inline(text: string, linkColor: string, open: (url: string) => void): ReactNode {
  const parts = text.split(TOKEN).filter((p) => p !== "");
  return parts.map((p, i) => {
    if ((p.startsWith("**") && p.endsWith("**")) || (p.startsWith("__") && p.endsWith("__")))
      return (
        <Text key={i} weight="700">
          {p.slice(2, -2)}
        </Text>
      );
    if ((p.startsWith("*") && p.endsWith("*") && p.length > 2) || (p.startsWith("_") && p.endsWith("_") && p.length > 2))
      return (
        <Text key={i} style={{ fontStyle: "italic" }}>
          {p.slice(1, -1)}
        </Text>
      );
    if (p.startsWith("`") && p.endsWith("`"))
      return (
        <Text key={i} style={{ fontFamily: "monospace" }}>
          {p.slice(1, -1)}
        </Text>
      );
    const link = p.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
    if (link)
      return (
        <Text key={i} color={linkColor} weight="600" accessibilityRole="link" onPress={() => open(link[2]!)} style={{ textDecorationLine: "underline" }}>
          {link[1]}
        </Text>
      );
    if (/^https?:\/\//.test(p))
      return (
        <Text key={i} color={linkColor} accessibilityRole="link" onPress={() => open(p)} style={{ textDecorationLine: "underline" }}>
          {p}
        </Text>
      );
    return <Fragment key={i}>{p}</Fragment>;
  });
}
