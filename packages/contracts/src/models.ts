/**
 * Response shapes. Dates are ISO strings; calendar dates are "YYYY-MM-DD"; clock times "HH:MM:SS".
 */
import type { Role, ScopeType } from "./common";

// ───────────── People ─────────────

export type RoleGrantView = {
  id: string;
  role: Role;
  scopeType: ScopeType;
  scopeId: string | null;
  scopeKey: string | null;
  /** Human label for the scope, e.g. "CSE" or "Robotics Club". */
  scopeLabel: string | null;
};

export type UserMini = {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** e.g. "CSE · B.Tech 2027" for students, "Faculty · CSE" for staff. */
  subtitle: string | null;
};

export type Me = {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  rollNo: string | null;
  employeeId: string | null;
  phone: string | null;
  bio: string | null;
  hostel: string | null;
  hostelRoom: string | null;
  department: { id: string; code: string; name: string } | null;
  program: { id: string; code: string; name: string } | null;
  batch: { id: string; name: string; graduationYear: number } | null;
  section: { id: string; name: string } | null;
  roles: RoleGrantView[];
  clubs: { id: string; slug: string; name: string; role: "member" | "core" | "coordinator" }[];
  isStaff: boolean;
  isStudent: boolean;
  isFaculty: boolean;
};

export type Prefs = {
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  mutedCategories: string[];
  language: "en" | "hi";
  classReminders: boolean;
};

export type AuthResult = { token: string; expiresAt: string; user: Me };

// ───────────── Org & map ─────────────

export type OrgTree = {
  departments: {
    id: string;
    code: string;
    name: string;
    programs: {
      id: string;
      code: string;
      name: string;
      degree: string;
      durationYears: number;
      batches: { id: string; name: string; admissionYear: number; graduationYear: number; sections: { id: string; name: string }[] }[];
    }[];
  }[];
};

export type RoomView = {
  id: string;
  code: string;
  name: string | null;
  floor: number;
  kind: string;
  capacity: number | null;
  building: { id: string; code: string; name: string };
};

export type BuildingView = {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string | null;
  lat: number;
  lng: number;
  mapX: number | null;
  mapY: number | null;
  roomCount: number;
};

// ───────────── Timetable ─────────────

export type ClassView = {
  key: string;
  slotId: string | null;
  offeringId: string;
  date: string;
  kind: "lecture" | "lab" | "tutorial";
  startTime: string;
  endTime: string;
  status: "scheduled" | "cancelled" | "rescheduled" | "room_changed" | "extra";
  note: string | null;
  course: { id: string; code: string; name: string };
  section: string;
  room: { id: string; code: string; building: string } | null;
  faculty: UserMini[];
  /** Student view: this student's mark for the class, once taken. */
  myAttendance: "present" | "absent" | "late" | "excused" | null;
  /** Faculty view: whether attendance has been taken. */
  attendanceSessionId: string | null;
};

export type SlotView = {
  id: string;
  offeringId: string;
  course: { code: string; name: string };
  section: string;
  kind: "lecture" | "lab" | "tutorial";
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: { id: string; code: string } | null;
  validFrom: string;
  validTo: string;
};

// ───────────── Academics ─────────────

export type AttendanceStatsView = {
  held: number;
  attended: number;
  pct: number | null;
  minPct: number;
  canSkip: number;
  mustAttend: number;
  status: "safe" | "borderline" | "danger" | "no_data";
};

export type CourseCard = {
  offeringId: string;
  course: { id: string; code: string; name: string; credits: number };
  semester: number;
  academicYear: string;
  term: string;
  section: { id: string; label: string };
  faculty: UserMini[];
  attendance: AttendanceStatsView | null;
  studentCount: number;
};

export type AssessmentView = {
  id: string;
  name: string;
  kind: string;
  maxMarks: number;
  weightPct: number | null;
  dueAt: string | null;
  description: string | null;
  attachment: { fileId: string; name: string } | null;
  published: boolean;
  /** Student view only. */
  myMarks: { marks: number | null; absent: boolean; remarks: string | null } | null;
  /** Staff view only. */
  stats: { count: number; avg: number | null; max: number | null } | null;
};

export type MaterialView = {
  id: string;
  courseId: string;
  kind: string;
  title: string;
  description: string | null;
  file: { id: string; name: string; mime: string; size: number } | null;
  url: string | null;
  year: number | null;
  isOfficial: boolean;
  score: number;
  myVote: number;
  uploadedBy: UserMini;
  createdAt: string;
};

export type OfferingDetail = CourseCard & {
  course: CourseCard["course"] & { description: string | null; ltp: string | null; departmentId: string };
  slots: SlotView[];
  assessments: AssessmentView[];
  materials: MaterialView[];
  myGrade: { grade: string; gradePoints: number } | null;
  canManage: boolean;
};

export type RosterEntry = {
  student: UserMini & { rollNo: string | null; email: string };
  attendance: AttendanceStatsView;
};

export type MarkEntryView = {
  student: UserMini & { rollNo: string | null };
  marks: number | null;
  absent: boolean;
  remarks: string | null;
  version: number;
  enteredAt: string | null;
};

export type GradesView = {
  cgpa: number | null;
  activeBacklogs: number;
  creditsEarned: number;
  semesters: {
    semester: number;
    academicYear: string;
    term: string;
    credits: number;
    sgpa: number | null;
    courses: { offeringId: string; code: string; name: string; credits: number; grade: string; gradePoints: number }[];
  }[];
  gradeScale: Record<string, number>;
};

export type CourseView = {
  id: string;
  code: string;
  name: string;
  credits: number;
  ltp: string | null;
  description: string | null;
  department: { id: string; code: string };
  materialCount: number;
};

export type OfferingAdminView = {
  id: string;
  course: { id: string; code: string; name: string };
  section: { id: string; label: string };
  semester: number;
  academicYear: string;
  term: string;
  minAttendancePct: number;
  isActive: boolean;
  faculty: UserMini[];
  studentCount: number;
};

export type SeatingView = {
  id: string;
  examName: string;
  course: { code: string; name: string } | null;
  date: string;
  startTime: string;
  endTime: string;
  room: { code: string; building: string };
  seat: string;
};

// ───────────── Attendance ─────────────

export type MyAttendance = {
  overall: AttendanceStatsView;
  courses: {
    offeringId: string;
    code: string;
    name: string;
    stats: AttendanceStatsView;
    recent: { date: string; startTime: string; status: "present" | "absent" | "late" | "excused" }[];
  }[];
};

export type AttendanceSessionView = {
  id: string;
  offeringId: string;
  course: { code: string; name: string };
  section: string;
  date: string;
  startTime: string;
  method: "manual" | "qr";
  takenBy: UserMini;
  records: { student: UserMini & { rollNo: string | null }; status: "present" | "absent" | "late" | "excused" | null }[];
  summary: { present: number; absent: number; late: number; excused: number; unmarked: number };
};

export type QrToken = { token: string; expiresAt: string; ttlSeconds: number };

// ───────────── Notices ─────────────

export type AudienceView = {
  scopeType: "institute" | "department" | "program" | "batch" | "section" | "club" | "hostel" | "role";
  scopeId: string | null;
  scopeKey: string | null;
  label: string;
};

export type NoticeView = {
  id: string;
  title: string;
  body: string;
  preview: string;
  category: string;
  issuer: { type: string; id: string | null; label: string };
  author: UserMini;
  audiences: AudienceView[];
  attachments: { fileId: string; name: string }[];
  pinned: boolean;
  isPublic: boolean;
  publishedAt: string;
  expiresAt: string | null;
  withdrawnAt: string | null;
  read: boolean;
  signed: boolean;
  verifyUrl: string;
};

export type NoticeVerification = {
  valid: boolean;
  reason: string | null;
  notice: { id: string; title: string; issuerLabel: string; publishedAt: string; withdrawnAt: string | null } | null;
  key: { id: string; label: string; publicKey: string; retiredAt: string | null } | null;
  contentHash: string | null;
};

export type DocumentVerification = {
  valid: boolean;
  reason: string | null;
  document: {
    title: string;
    kind: string;
    holderName: string;
    holderRollNo: string | null;
    issuedAt: string;
    revokedAt: string | null;
  } | null;
  key: { label: string; publicKey: string } | null;
};

export type SigningKeyView = {
  id: string;
  issuerType: string;
  issuerId: string | null;
  label: string;
  publicKey: string;
  createdAt: string;
  retiredAt: string | null;
};

// ───────────── Events & clubs ─────────────

export type EventView = {
  id: string;
  title: string;
  description: string;
  category: string;
  club: { id: string; slug: string; name: string } | null;
  organizer: UserMini;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  room: { id: string; code: string } | null;
  building: { id: string; name: string; lat: number; lng: number } | null;
  capacity: number | null;
  rsvpRequired: boolean;
  isPublic: boolean;
  coverUrl: string | null;
  status: "draft" | "published" | "cancelled";
  counts: { going: number; interested: number; checkedIn: number };
  myRsvp: { status: "going" | "interested" | "not_going"; ticketCode: string } | null;
  myCheckedIn: boolean;
  canManage: boolean;
};

export type AttendeeView = {
  user: UserMini & { rollNo: string | null };
  status: "going" | "interested" | "not_going";
  ticketCode: string;
  checkedInAt: string | null;
};

export type ClubSummary = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  category: string;
  logoUrl: string | null;
  isRecruiting: boolean;
  memberCount: number;
  myRole: "member" | "core" | "coordinator" | null;
};

export type FormQuestion = {
  id: string;
  label: string;
  type: "short" | "long" | "choice" | "multi" | "url";
  options?: string[];
  required: boolean;
};

export type RecruitmentFormView = {
  id: string;
  clubId: string;
  clubName: string;
  title: string;
  description: string | null;
  questions: FormQuestion[];
  opensAt: string;
  closesAt: string;
  isOpen: boolean;
  myResponse: { status: string; submittedAt: string } | null;
  responseCount: number | null;
};

export type ClubDetail = ClubSummary & {
  description: string | null;
  links: Record<string, string>;
  facultyAdvisor: UserMini | null;
  core: { user: UserMini; role: "core" | "coordinator"; title: string | null }[];
  upcomingEvents: EventView[];
  forms: RecruitmentFormView[];
  canManage: boolean;
};

export type ClubMemberView = { user: UserMini & { email: string }; role: "member" | "core" | "coordinator"; title: string | null; joinedAt: string };

export type FormResponseView = {
  id: string;
  user: UserMini & { rollNo: string | null; email: string };
  answers: Record<string, string | string[]>;
  status: "submitted" | "shortlisted" | "selected" | "rejected";
  submittedAt: string;
};

// ───────────── Community ─────────────

export type ChannelView = {
  id: string;
  slug: string;
  kind: string;
  name: string;
  description: string | null;
  isReadOnly: boolean;
  memberCount: number;
  myRole: "member" | "moderator" | null;
  canPost: boolean;
  mutedUntil: string | null;
  unreadCount: number;
  lastMessage: { id: number; body: string; authorName: string; createdAt: string } | null;
  /** For DMs: the other person. */
  peer: UserMini | null;
};

export type MessageView = {
  id: number;
  channelId: string;
  author: UserMini;
  body: string;
  replyToId: number | null;
  replyCount: number;
  attachments: { fileId: string; name: string; mime: string }[];
  poll: { question: string; options: string[]; closesAt: string | null; counts: number[]; myVote: number | null; total: number } | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
  pinned: boolean;
  editedAt: string | null;
  deleted: boolean;
  createdAt: string;
  canEdit: boolean;
  canDelete: boolean;
};

export type ReportView = {
  id: string;
  targetType: "message" | "listing" | "user" | "experience";
  targetId: string;
  targetPreview: string | null;
  reason: string;
  reporter: UserMini;
  status: "open" | "actioned" | "dismissed";
  resolution: string | null;
  createdAt: string;
};

// ───────────── Listings ─────────────

export type ListingView = {
  id: string;
  kind: "sell" | "buy" | "lost" | "found" | "ride";
  title: string;
  description: string;
  price: number | null;
  location: string | null;
  rideFrom: string | null;
  rideTo: string | null;
  rideAt: string | null;
  seats: number | null;
  author: UserMini;
  photos: { fileId: string; url: string }[];
  status: "open" | "closed";
  expiresAt: string;
  createdAt: string;
  mine: boolean;
};

// ───────────── Placement ─────────────

export type CompanyView = { id: string; name: string; website: string | null; sector: string | null; description: string | null; logoUrl: string | null; driveCount: number };

export type DriveRulesView = {
  minCgpa: number | null;
  maxActiveBacklogs: number | null;
  departments: { id: string; code: string }[];
  programs: { id: string; code: string }[];
  graduationYears: number[];
  blockIfOfferAboveLpa: number | null;
};

export type DriveView = {
  id: string;
  company: { id: string; name: string; logoUrl: string | null; website: string | null };
  title: string;
  kind: "internship" | "fte" | "intern_ppo";
  description: string;
  ctcLpa: number | null;
  stipendMonthly: number | null;
  location: string | null;
  status: "draft" | "open" | "closed" | "shortlisting" | "interviewing" | "completed";
  applyBy: string;
  jd: { fileId: string; name: string } | null;
  rules: DriveRulesView | null;
  rounds: { id: string; name: string; kind: string; scheduledAt: string | null; venue: string | null; notes: string | null }[];
  eligibility: { eligible: boolean; reasons: string[] } | null;
  myApplication: { id: string; status: string; appliedAt: string } | null;
  applicantCount: number;
  canManage: boolean;
};

export type ApplicationView = {
  id: string;
  drive: { id: string; title: string; company: string; status: string; applyBy: string };
  student: UserMini & { rollNo: string | null; email: string; cgpa: number | null; activeBacklogs: number };
  status: "applied" | "shortlisted" | "rejected" | "selected" | "withdrawn";
  resume: { fileId: string; name: string } | null;
  note: string | null;
  appliedAt: string;
  updatedAt: string;
};

export type ExperienceView = {
  id: string;
  company: { id: string; name: string };
  driveId: string | null;
  author: UserMini | null;
  year: number;
  role: string;
  verdict: "selected" | "rejected" | "pending";
  body: string;
  rounds: { name: string; details: string }[];
  isAnonymous: boolean;
  createdAt: string;
  mine: boolean;
};

export type PlacementStats = {
  season: string;
  drives: number;
  offers: number;
  studentsPlaced: number;
  highestCtc: number | null;
  medianCtc: number | null;
  byDepartment: { code: string; offers: number; medianCtc: number | null }[];
};

// ───────────── Requests & documents ─────────────

export type RequestField = {
  id: string;
  label: string;
  type: "text" | "long" | "choice" | "number" | "date";
  options?: string[];
  required: boolean;
};

export type RequestTypeView = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  fields: RequestField[];
  approvalChain: { role: Role; scope: "institute" | "own_department" }[];
  template: string | null;
  slaDays: number;
  active: boolean;
};

export type RequestView = {
  id: string;
  type: { id: string; code: string; name: string };
  requester: UserMini & { rollNo: string | null };
  data: Record<string, string | number>;
  status: "submitted" | "in_review" | "approved" | "rejected" | "issued" | "cancelled";
  currentStep: number;
  steps: { index: number; role: Role; label: string; decision: "approved" | "rejected" | null; decidedBy: UserMini | null; comment: string | null; decidedAt: string | null }[];
  document: { id: string; title: string; verifyUrl: string } | null;
  createdAt: string;
  updatedAt: string;
  canDecide: boolean;
  canCancel: boolean;
};

export type DocumentView = {
  id: string;
  kind: string;
  title: string;
  issuedAt: string;
  revokedAt: string | null;
  verifyUrl: string;
  fileId: string | null;
};

// ───────────── Hostel, grievances, faculty ─────────────

export type MealView = {
  id: string;
  hostel: string;
  date: string;
  meal: "breakfast" | "lunch" | "snacks" | "dinner";
  items: string[];
  avgRating: number | null;
  ratingCount: number;
  myRating: number | null;
};

export type ComplaintView = {
  id: string;
  hostel: string;
  room: string;
  category: string;
  description: string;
  status: "open" | "in_progress" | "resolved";
  reporter: UserMini;
  assignedTo: string | null;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
};

export type GrievanceView = {
  id: string;
  trackingCode: string;
  category: string;
  department: { id: string; code: string } | null;
  subject: string;
  body: string;
  isAnonymous: boolean;
  author: UserMini | null;
  status: "open" | "in_review" | "responded" | "closed";
  response: string | null;
  respondedAt: string | null;
  createdAt: string;
};

export type FacultyView = {
  user: UserMini & { email: string };
  department: { id: string; code: string } | null;
  status: "in_cabin" | "in_class" | "in_meeting" | "away" | "on_leave";
  note: string | null;
  cabin: string | null;
  officeHours: string | null;
  until: string | null;
  updatedAt: string | null;
  /** Derived from the timetable: the class they are teaching right now, if any. */
  teachingNow: { course: string; room: string | null; endTime: string } | null;
};

// ───────────── Dashboard ─────────────

export type DeadlineView = {
  kind: "assignment" | "drive" | "event" | "form" | "request";
  /** The thing to open: offering id for assignments, drive / event / form / request id otherwise. */
  id: string;
  title: string;
  subtitle: string | null;
  dueAt: string;
};

export type Dashboard = {
  date: string;
  greeting: string;
  today: ClassView[];
  current: ClassView | null;
  next: ClassView | null;
  attendance: { overall: AttendanceStatsView | null; atRisk: { offeringId: string; code: string; name: string; stats: AttendanceStatsView }[] } | null;
  notices: NoticeView[];
  deadlines: DeadlineView[];
  events: EventView[];
  meals: MealView[];
  unreadNotifications: number;
  /** Faculty only: classes to take attendance for today. */
  teaching: ClassView[];
};

// ───────────── Files, AI, notifications, admin ─────────────

export type FileView = { id: string; name: string; mime: string; size: number; visibility: "private" | "public"; status: "pending" | "ready"; createdAt: string };
export type UploadTicket = { fileId: string; uploadUrl: string; method: "PUT"; headers: Record<string, string>; maxBytes: number };

export type Citation = { sourceId: string; title: string; url: string | null; snippet: string };

export type ChatReply = {
  conversationId: string;
  answer: string;
  citations: Citation[];
  toolsUsed: string[];
  mode: "academic" | "placement";
  /** "llm" when a model wrote the answer; "search" when no model is configured and we return passages. */
  engine: "llm" | "search";
};

export type ConversationView = {
  id: string;
  mode: "academic" | "placement";
  title: string | null;
  turns: { role: "user" | "assistant"; content: string; citations?: Citation[]; at: string }[];
  updatedAt: string;
};

export type AiSourceView = {
  id: string;
  kind: string;
  refId: string | null;
  title: string;
  url: string | null;
  status: "pending" | "indexed" | "failed";
  error: string | null;
  chunkCount: number;
  indexedAt: string | null;
  createdAt: string;
};

export type NotificationView = {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type AdminUserView = {
  id: string;
  email: string;
  name: string;
  rollNo: string | null;
  employeeId: string | null;
  phone: string | null;
  status: "active" | "disabled";
  department: { id: string; code: string } | null;
  program: { id: string; code: string } | null;
  batch: { id: string; name: string } | null;
  section: { id: string; name: string } | null;
  hostel: string | null;
  roles: RoleGrantView[];
  lastSeenAt: string | null;
  createdAt: string;
};

export type ImportResult = { created: number; updated: number; skipped: number; errors: { row: number; message: string }[] };

export type AdminStats = {
  users: { students: number; faculty: number; staff: number; activeLast7d: number };
  academics: { offerings: number; attendanceSessionsThisWeek: number; avgAttendancePct: number | null };
  notices: { last30d: number };
  events: { upcoming: number };
  placement: { openDrives: number; applications: number; offers: number };
  requests: { pending: number; overdue: number };
  community: { messagesLast7d: number; openReports: number };
  complaints: { open: number };
  grievances: { open: number };
};

export type AuditEntry = { id: number; actor: UserMini | null; action: string; entity: string; entityId: string | null; data: Record<string, unknown> | null; at: string };
