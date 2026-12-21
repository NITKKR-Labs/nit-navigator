export const NOTICE_CATEGORIES = ["academic", "exam", "placement", "club", "hostel", "general", "urgent"] as const;
export const EVENT_CATEGORIES = ["academic", "cultural", "technical", "sports", "placement", "club", "workshop", "other"] as const;
export const DRIVE_STATUSES = ["draft", "open", "closed", "shortlisting", "interviewing", "completed"] as const;
export const DRIVE_KINDS = ["internship", "fte", "intern_ppo"] as const;
export const APPLICATION_STATUSES = ["applied", "shortlisted", "rejected", "selected", "withdrawn"] as const;
export const ROUND_KINDS = ["oa", "interview", "gd", "hr", "other"] as const;
export const MEALS = ["breakfast", "lunch", "snacks", "dinner"] as const;

export const DRIVE_KIND_LABEL: Record<(typeof DRIVE_KINDS)[number], string> = {
  internship: "Internship",
  fte: "Full-time",
  intern_ppo: "Intern + PPO",
};
export const ROUND_KIND_LABEL: Record<(typeof ROUND_KINDS)[number], string> = {
  oa: "Online assessment",
  interview: "Interview",
  gd: "Group discussion",
  hr: "HR",
  other: "Other",
};

/** QR payload prefixes (fixed by the API). */
export const TICKET_QR_PREFIX = "nav:tkt:";
export const CLUB_CATEGORIES = ["technical", "cultural", "sports", "literary", "social", "professional", "other"];
