import { createContext, useCallback, useContext } from "react";

export type Lang = "en" | "hi";

const strings = {
  "tab.home": { en: "Home", hi: "होम" },
  "tab.timetable": { en: "Timetable", hi: "समय सारणी" },
  "tab.campus": { en: "Campus", hi: "कैंपस" },
  "tab.chat": { en: "Chat", hi: "चैट" },
  "tab.more": { en: "More", hi: "अधिक" },
  "h.courses": { en: "Courses", hi: "पाठ्यक्रम" },
  "h.attendance": { en: "Attendance", hi: "उपस्थिति" },
  "h.grades": { en: "Grades", hi: "ग्रेड" },
  "h.notices": { en: "Notices", hi: "सूचनाएँ" },
  "h.events": { en: "Events", hi: "कार्यक्रम" },
  "h.clubs": { en: "Clubs", hi: "क्लब" },
  "h.placement": { en: "Placement", hi: "प्लेसमेंट" },
  "h.map": { en: "Campus map", hi: "कैंपस नक्शा" },
  "h.mess": { en: "Mess", hi: "मेस" },
  "h.market": { en: "Marketplace", hi: "बाज़ार" },
  "h.faculty": { en: "Faculty finder", hi: "शिक्षक खोजें" },
  "h.seating": { en: "Exam seating", hi: "परीक्षा सीट" },
  "h.assistant": { en: "Assistant", hi: "सहायक" },
  "h.profile": { en: "Profile", hi: "प्रोफ़ाइल" },
  "h.requests": { en: "Requests & documents", hi: "अनुरोध और दस्तावेज़" },
  "h.grievances": { en: "Grievances", hi: "शिकायतें" },
  "h.notifications": { en: "Notifications", hi: "सूचनाएं" },
  "h.settings": { en: "Settings", hi: "सेटिंग्स" },
  "h.scan": { en: "Scan", hi: "स्कैन" },
  "h.verify": { en: "Verify", hi: "सत्यापन" },
  "h.today": { en: "Today", hi: "आज" },
  "a.signOut": { en: "Sign out", hi: "साइन आउट" },
} as const;

export type StringKey = keyof typeof strings;

export const LangContext = createContext<Lang>("en");

export function translate(lang: Lang, key: StringKey): string {
  return strings[key][lang] ?? strings[key].en;
}

/** `const t = useT(); t("tab.home")` */
export function useT() {
  const lang = useContext(LangContext);
  return useCallback((key: StringKey) => translate(lang, key), [lang]);
}
