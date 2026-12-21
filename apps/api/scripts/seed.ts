/**
 * Demo data for development: one institute, three departments' worth of classes, a semester of
 * attendance, marks, grades, signed notices, events, clubs, drives, chat and hostel life.
 * Safe to re-run on an empty database (pnpm db:reset does both).
 */
import { FAILING_GRADES, GRADE_SCALE, addDays, campusDate, chunkText, isoWeekday, weightedGpa } from "@nav/core";
import { asSystem, createDb, eq, schema, sql, type Tx } from "@nav/db";
import { env, keyForIssuer, noticePayload, randomCode, randomToken, signWith, syncDerivedChannels } from "@nav/server";

const e = env();
const { db, client } = createDb(process.env.DATABASE_ADMIN_URL ?? e.DATABASE_URL, { max: 4 });

// Deterministic PRNG so every developer gets the same demo world.
let seed = 20261021;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;

const TODAY = campusDate();
// Anchor demo classes to the current week so new installs always have a timetable.
const TERM_START = addDays(TODAY, 1 - isoWeekday(TODAY) - 12 * 7);
const TERM_END = addDays(TERM_START, 20 * 7 - 1);
const HOLIDAYS = new Set(["2026-08-15", "2026-10-02", "2026-10-20", "2026-08-28"]);

const FIRST = ["Aditya", "Ananya", "Arjun", "Diya", "Ishaan", "Kavya", "Krish", "Meera", "Nikhil", "Pooja", "Rahul", "Saanvi", "Siddharth", "Tanvi", "Varun", "Zoya", "Harsh", "Ira", "Manav", "Naina", "Om", "Prisha", "Rohan", "Sneha", "Tushar", "Vidhi", "Yash", "Aisha", "Dev", "Gauri", "Kunal", "Lavanya", "Mohit", "Nandini", "Parth", "Ritika"];
const LAST = ["Sharma", "Verma", "Gupta", "Singh", "Yadav", "Jain", "Kaushik", "Malik", "Saini", "Chauhan", "Bansal", "Garg", "Mittal", "Arora", "Kapoor", "Sethi", "Rana", "Dhull"];

type Ids = Record<string, string>;

async function main() {
  const existing = await db.execute<{ n: number }>(sql`select count(*)::int as n from users`);
  if ((existing[0]?.n ?? 0) > 0) {
    console.log("Database already has users. Run `pnpm db:reset` for a fresh demo database.");
    await client.end();
    return;
  }

  await asSystem(db, async (tx) => {
    // ───────────── Org ─────────────
    const dept: Ids = {};
    for (const [code, name] of [
      ["CSE", "Computer Engineering"],
      ["ECE", "Electronics & Communication Engineering"],
      ["MATH", "Mathematics"],
      ["ME", "Mechanical Engineering"],
      ["EE", "Electrical Engineering"],
    ] as const) {
      const [d] = await tx.insert(schema.departments).values({ code, name }).returning();
      dept[code] = d!.id;
    }
    const prog: Ids = {};
    for (const [code, name, d] of [
      ["BTECH-CSE", "B.Tech Computer Engineering", "CSE"],
      ["BTECH-ECE", "B.Tech Electronics & Communication", "ECE"],
      ["BTECH-MNC", "B.Tech Mathematics & Computing", "MATH"],
      ["BTECH-ME", "B.Tech Mechanical Engineering", "ME"],
    ] as const) {
      const [p] = await tx.insert(schema.programs).values({ code, name, departmentId: dept[d]!, degree: "btech", durationYears: 4 }).returning();
      prog[code] = p!.id;
    }
    const batch: Ids = {};
    for (const [key, p, adm, label] of [
      ["cse27", "BTECH-CSE", 2023, "CSE 2027"],
      ["cse28", "BTECH-CSE", 2024, "CSE 2028"],
      ["mnc27", "BTECH-MNC", 2023, "MnC 2027"],
      ["ece27", "BTECH-ECE", 2023, "ECE 2027"],
    ] as const) {
      const [b] = await tx.insert(schema.batches).values({ programId: prog[p]!, admissionYear: adm, graduationYear: adm + 4, name: label }).returning();
      batch[key] = b!.id;
    }
    const section: Ids = {};
    for (const [key, b, name] of [
      ["cse27A", "cse27", "A"],
      ["cse27B", "cse27", "B"],
      ["cse28A", "cse28", "A"],
      ["mnc27A", "mnc27", "A"],
      ["ece27A", "ece27", "A"],
    ] as const) {
      const [s] = await tx.insert(schema.sections).values({ batchId: batch[b]!, name }).returning();
      section[key] = s!.id;
    }

    // ───────────── Campus map (schematic positions; coordinates approximate the campus area) ─────────────
    const bld: Ids = {};
    const BASE = { lat: 29.9466, lng: 76.8164 };
    for (const [code, name, category, x, y, desc] of [
      ["LHC", "Lecture Hall Complex", "academic", 430, 380, "Large lecture halls LHC-101 to LHC-108"],
      ["AB1", "Academic Block 1", "academic", 300, 300, "CSE and IT departments"],
      ["AB2", "Academic Block 2", "academic", 560, 300, "Mathematics, Physics, ECE labs"],
      ["CC", "Computer Centre", "academic", 300, 450, "Labs CC-1 to CC-4, open 8 AM–10 PM"],
      ["LIB", "Central Library", "library", 470, 210, "Reading halls, digital library, open till midnight in exams"],
      ["ADM", "Administrative Block", "admin", 640, 160, "Academic section, accounts, Dean offices"],
      ["TNP", "Training & Placement Cell", "admin", 700, 240, "Interview rooms TNP-1 to TNP-6"],
      ["AUD", "Senate Hall", "academic", 560, 470, "Main auditorium, 900 seats"],
      ["H4", "Hostel 4", "hostel", 180, 690, "Boys' hostel, 3 floors"],
      ["H7", "Hostel 7", "hostel", 760, 700, "Girls' hostel"],
      ["MESS", "Central Mess", "food", 430, 720, "Breakfast 7:30–9:30, lunch 12:30–2:30, dinner 7:30–9:30"],
      ["SPT", "Sports Complex", "sports", 300, 860, "Football ground, courts, gym"],
      ["HC", "Health Centre", "medical", 640, 820, "24×7 emergency"],
      ["CAF", "Nescafe & Canteen", "food", 520, 600, "Open 8 AM–11 PM"],
    ] as const) {
      const [b] = await tx
        .insert(schema.buildings)
        .values({ code, name, category, description: desc, lat: BASE.lat + (500 - y) * 0.00001, lng: BASE.lng + (x - 500) * 0.000012, mapX: x, mapY: y })
        .returning();
      bld[code] = b!.id;
    }
    const room: Ids = {};
    const rooms: [string, string, number, string, number][] = [
      ...[101, 102, 103, 104, 105, 106].map((n): [string, string, number, string, number] => [`LHC-${n}`, "LHC", 1, "classroom", 120]),
      ...[201, 202, 203, 204].map((n): [string, string, number, string, number] => [`AB1-${n}`, "AB1", 2, "classroom", 70]),
      ...[301, 302, 303].map((n): [string, string, number, string, number] => [`AB2-${n}`, "AB2", 3, "classroom", 70]),
      ["CC-1", "CC", 0, "lab", 60],
      ["CC-2", "CC", 0, "lab", 60],
      ["CC-3", "CC", 1, "lab", 60],
      ["AB1-CAB-12", "AB1", 1, "office", 2],
      ["AB1-CAB-14", "AB1", 1, "office", 2],
      ["AB2-CAB-07", "AB2", 1, "office", 2],
      ["TNP-1", "TNP", 0, "office", 8],
      ["SENATE", "AUD", 0, "hall", 900],
    ];
    for (const [code, b, floor, kind, cap] of rooms) {
      const [r] = await tx.insert(schema.rooms).values({ code, buildingId: bld[b]!, floor, kind: kind as "classroom", capacity: cap }).returning();
      room[code] = r!.id;
    }

    // ───────────── People ─────────────
    const user: Ids = {};
    async function addUser(key: string, v: typeof schema.users.$inferInsert, roles: (Omit<typeof schema.userRoles.$inferInsert, "userId">)[]) {
      const [u] = await tx.insert(schema.users).values(v).returning();
      user[key] = u!.id;
      for (const r of roles) await tx.insert(schema.userRoles).values({ ...r, userId: u!.id });
      return u!.id;
    }
    await addUser("admin", { email: "admin@nitkkr.ac.in", name: "Dr. Neha Aggarwal", employeeId: "EMP0001" }, [{ role: "super_admin" }]);
    await addUser("hod", { email: "hod.cse@nitkkr.ac.in", name: "Prof. Rajesh Khanna", employeeId: "EMP0101", departmentId: dept.CSE }, [
      { role: "dept_admin", scopeType: "department", scopeId: dept.CSE },
      { role: "faculty", scopeType: "department", scopeId: dept.CSE },
    ]);
    await addUser("sharma", { email: "prof.sharma@nitkkr.ac.in", name: "Dr. Ankit Sharma", employeeId: "EMP0102", departmentId: dept.CSE }, [{ role: "faculty", scopeType: "department", scopeId: dept.CSE }]);
    await addUser("gupta", { email: "prof.gupta@nitkkr.ac.in", name: "Dr. Shalini Gupta", employeeId: "EMP0103", departmentId: dept.CSE }, [{ role: "faculty", scopeType: "department", scopeId: dept.CSE }]);
    await addUser("mehta", { email: "prof.mehta@nitkkr.ac.in", name: "Dr. Vivek Mehta", employeeId: "EMP0201", departmentId: dept.MATH }, [
      { role: "faculty", scopeType: "department", scopeId: dept.MATH },
      { role: "dept_admin", scopeType: "department", scopeId: dept.MATH },
    ]);
    await addUser("bose", { email: "prof.bose@nitkkr.ac.in", name: "Dr. Arindam Bose", employeeId: "EMP0301", departmentId: dept.ECE }, [{ role: "faculty", scopeType: "department", scopeId: dept.ECE }]);
    await addUser("tpo", { email: "tpo@nitkkr.ac.in", name: "Mr. Sandeep Rathi", employeeId: "EMP0501" }, [{ role: "placement_coordinator", scopeType: "placement" }]);
    await addUser("warden", { email: "warden.h4@nitkkr.ac.in", name: "Dr. Pradeep Saini", employeeId: "EMP0601", departmentId: dept.ME }, [
      { role: "hostel_warden", scopeType: "hostel", scopeKey: "Hostel 4" },
      { role: "faculty", scopeType: "department", scopeId: dept.ME },
    ]);

    const studentBase = (sec: string, b: string, p: string, d: string) => ({ sectionId: section[sec], batchId: batch[b], programId: prog[p], departmentId: dept[d] });
    await addUser("aarav", { email: "aarav@nitkkr.ac.in", name: "Aarav Malhotra", rollNo: "993102001", hostel: "Hostel 4", hostelRoom: "214", ...studentBase("cse27A", "cse27", "BTECH-CSE", "CSE") }, [{ role: "student" }]);
    await addUser("riya", { email: "riya@nitkkr.ac.in", name: "Riya Kaushik", rollNo: "993102002", hostel: "Hostel 7", hostelRoom: "108", ...studentBase("cse27A", "cse27", "BTECH-CSE", "CSE") }, [
      { role: "student" },
      { role: "class_rep", scopeType: "section", scopeId: section.cse27A },
    ]);
    await addUser("kabir", { email: "kabir@nitkkr.ac.in", name: "Kabir Sethi", rollNo: "993110001", hostel: "Hostel 4", hostelRoom: "309", ...studentBase("mnc27A", "mnc27", "BTECH-MNC", "MATH") }, [{ role: "student" }]);

    const sectionStudents: Record<string, string[]> = { cse27A: [user.aarav!, user.riya!], cse27B: [], cse28A: [], mnc27A: [user.kabir!], ece27A: [] };
    let n = 3;
    const plan: [string, string, string, string, string, number][] = [
      ["cse27A", "cse27", "BTECH-CSE", "CSE", "99310", 12],
      ["cse27B", "cse27", "BTECH-CSE", "CSE", "99310", 10],
      ["cse28A", "cse28", "BTECH-CSE", "CSE", "99410", 8],
      ["mnc27A", "mnc27", "BTECH-MNC", "MATH", "99311", 10],
      ["ece27A", "ece27", "BTECH-ECE", "ECE", "99304", 6],
    ];
    for (const [sec, b, p, d, prefix, count] of plan) {
      for (let i = 0; i < count; i++) {
        const name = `${pick(FIRST)} ${pick(LAST)}`;
        const roll = `${prefix}${String(sec.endsWith("B") ? 2 : 0)}${String(100 + n).slice(-3)}`;
        const id = await addUser(`s${n}`, {
          email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}.${roll}@nitkkr.ac.in`,
          name,
          rollNo: roll,
          hostel: rand() < 0.5 ? "Hostel 4" : rand() < 0.5 ? "Hostel 7" : "Hostel 2",
          hostelRoom: String(100 + Math.floor(rand() * 250)),
          ...studentBase(sec, b, p, d),
        }, [{ role: "student" }]);
        sectionStudents[sec]!.push(id);
        n++;
      }
    }

    // ───────────── Courses, offerings, timetable ─────────────
    const course: Ids = {};
    for (const [code, name, d, credits, ltp] of [
      ["CS-401", "Compiler Design", "CSE", 4, "3-1-0"],
      ["CS-403", "Machine Learning", "CSE", 4, "3-0-2"],
      ["CS-405", "Cloud Computing", "CSE", 3, "3-0-0"],
      ["CS-407", "Information Security", "CSE", 3, "3-0-0"],
      ["CS-409", "Machine Learning Lab", "CSE", 1.5, "0-0-3"],
      ["HS-401", "Engineering Economics", "CSE", 3, "3-0-0"],
      ["CS-301", "Operating Systems", "CSE", 4, "3-1-0"],
      ["CS-303", "Computer Networks", "CSE", 4, "3-1-0"],
      ["CS-305", "Database Systems", "CSE", 4, "3-0-2"],
      ["CS-201", "Data Structures", "CSE", 4, "3-1-2"],
      ["MA-401", "Optimization Techniques", "MATH", 4, "3-1-0"],
      ["MA-403", "Stochastic Processes", "MATH", 4, "3-1-0"],
      ["MA-405", "Numerical Methods for PDEs", "MATH", 3, "3-0-0"],
      ["MA-301", "Real Analysis", "MATH", 4, "3-1-0"],
      ["MA-303", "Linear Algebra", "MATH", 4, "3-1-0"],
      ["EC-401", "VLSI Design", "ECE", 4, "3-1-0"],
    ] as const) {
      const [c] = await tx.insert(schema.courses).values({ code, name, departmentId: dept[d]!, credits, ltp, description: `${name}: core course of the ${d} programme.` }).returning();
      course[code] = c!.id;
    }

    const offering: Ids = {};
    async function offer(key: string, c: string, sec: string, sem: number, faculty: string[], year = "2026-27", term: "odd" | "even" = "odd", active = true) {
      const [o] = await tx.insert(schema.courseOfferings).values({ courseId: course[c]!, sectionId: section[sec]!, semester: sem, academicYear: year, term, isActive: active }).returning();
      offering[key] = o!.id;
      for (const f of faculty) await tx.insert(schema.teachingAssignments).values({ offeringId: o!.id, facultyId: user[f]! });
      for (const s of sectionStudents[sec]!) await tx.insert(schema.enrollments).values({ offeringId: o!.id, studentId: s });
      return o!.id;
    }
    // Current semester (7) for CSE 2027 A and B, MnC 2027 A; semester 5 for CSE 2028.
    for (const sec of ["cse27A", "cse27B"]) {
      await offer(`${sec}:CS-401`, "CS-401", sec, 7, ["hod"]);
      await offer(`${sec}:CS-403`, "CS-403", sec, 7, ["sharma"]);
      await offer(`${sec}:CS-405`, "CS-405", sec, 7, ["gupta"]);
      await offer(`${sec}:CS-407`, "CS-407", sec, 7, ["sharma"]);
      await offer(`${sec}:CS-409`, "CS-409", sec, 7, ["sharma", "gupta"]);
      await offer(`${sec}:HS-401`, "HS-401", sec, 7, ["gupta"]);
    }
    await offer("mnc27A:MA-401", "MA-401", "mnc27A", 7, ["mehta"]);
    await offer("mnc27A:MA-403", "MA-403", "mnc27A", 7, ["mehta"]);
    await offer("mnc27A:MA-405", "MA-405", "mnc27A", 7, ["mehta"]);
    await offer("mnc27A:CS-403", "CS-403", "mnc27A", 7, ["sharma"]);
    await offer("mnc27A:HS-401", "HS-401", "mnc27A", 7, ["gupta"]);
    await offer("cse28A:CS-301", "CS-301", "cse28A", 5, ["hod"]);
    await offer("cse28A:CS-303", "CS-303", "cse28A", 5, ["gupta"]);
    await offer("cse28A:CS-305", "CS-305", "cse28A", 5, ["sharma"]);
    await offer("ece27A:EC-401", "EC-401", "ece27A", 7, ["bose"]);
    // Past semesters with published grades (for SGPA/CGPA).
    await offer("cse27A:CS-301:p", "CS-301", "cse27A", 5, ["hod"], "2025-26", "odd", false);
    await offer("cse27A:CS-303:p", "CS-303", "cse27A", 5, ["gupta"], "2025-26", "odd", false);
    await offer("cse27A:CS-305:p", "CS-305", "cse27A", 6, ["sharma"], "2025-26", "even", false);
    await offer("cse27A:CS-201:p", "CS-201", "cse27A", 6, ["hod"], "2025-26", "even", false);
    await offer("mnc27A:MA-301:p", "MA-301", "mnc27A", 5, ["mehta"], "2025-26", "odd", false);
    await offer("mnc27A:MA-303:p", "MA-303", "mnc27A", 6, ["mehta"], "2025-26", "even", false);

    // Weekly timetable: [offeringKey, day, start, end, room, kind]
    const T: [string, number, string, string, string, "lecture" | "lab" | "tutorial"][] = [];
    for (const [sec, roomA, roomB] of [["cse27A", "LHC-101", "AB1-201"], ["cse27B", "LHC-102", "AB1-202"]] as const) {
      const lab = sec === "cse27A" ? "CC-1" : "CC-2";
      const shift = sec === "cse27A" ? 0 : 1;
      T.push(
        [`${sec}:CS-401`, 1, ["09:00", "10:00"][shift]!, ["09:50", "10:50"][shift]!, roomA, "lecture"],
        [`${sec}:CS-401`, 3, "11:00", "11:50", roomA, "lecture"],
        [`${sec}:CS-401`, 5, ["10:00", "09:00"][shift]!, ["10:50", "09:50"][shift]!, roomA, "tutorial"],
        [`${sec}:CS-403`, 1, ["10:00", "11:00"][shift]!, ["10:50", "11:50"][shift]!, roomA, "lecture"],
        [`${sec}:CS-403`, 2, "09:00", "09:50", roomB, "lecture"],
        [`${sec}:CS-403`, 4, "12:00", "12:50", roomA, "lecture"],
        [`${sec}:CS-405`, 2, ["11:00", "12:00"][shift]!, ["11:50", "12:50"][shift]!, roomB, "lecture"],
        [`${sec}:CS-405`, 4, "10:00", "10:50", roomB, "lecture"],
        [`${sec}:CS-407`, 3, ["09:00", "10:00"][shift]!, ["09:50", "10:50"][shift]!, roomB, "lecture"],
        [`${sec}:CS-407`, 5, "11:00", "11:50", roomB, "lecture"],
        [`${sec}:CS-409`, sec === "cse27A" ? 2 : 3, "14:00", "16:50", lab, "lab"],
        [`${sec}:HS-401`, 1, "12:00", "12:50", roomA, "lecture"],
        [`${sec}:HS-401`, 4, ["15:00", "16:00"][shift]!, ["15:50", "16:50"][shift]!, roomA, "lecture"],
      );
    }
    T.push(
      ["mnc27A:MA-401", 1, "09:00", "09:50", "AB2-301", "lecture"],
      ["mnc27A:MA-401", 3, "10:00", "10:50", "AB2-301", "lecture"],
      ["mnc27A:MA-403", 2, "10:00", "10:50", "AB2-301", "lecture"],
      ["mnc27A:MA-403", 4, "11:00", "11:50", "AB2-301", "lecture"],
      ["mnc27A:MA-405", 3, "14:00", "14:50", "AB2-302", "lecture"],
      ["mnc27A:MA-405", 5, "09:00", "09:50", "AB2-302", "lecture"],
      ["mnc27A:CS-403", 2, "14:00", "14:50", "LHC-103", "lecture"],
      ["mnc27A:CS-403", 5, "14:00", "14:50", "LHC-103", "lecture"],
      ["mnc27A:HS-401", 3, "12:00", "12:50", "LHC-103", "lecture"],
      ["cse28A:CS-301", 1, "14:00", "14:50", "LHC-104", "lecture"],
      ["cse28A:CS-303", 2, "15:00", "15:50", "LHC-104", "lecture"],
      ["cse28A:CS-305", 4, "14:00", "14:50", "LHC-104", "lecture"],
      ["ece27A:EC-401", 1, "11:00", "11:50", "AB2-303", "lecture"],
    );
    const slotRows: { id: string; offeringId: string; dayOfWeek: number; startTime: string; key: string }[] = [];
    for (const [key, day, start, end, r, kind] of T) {
      const [s] = await tx
        .insert(schema.timetableSlots)
        .values({ offeringId: offering[key]!, kind, dayOfWeek: day, startTime: `${start}:00`, endTime: `${end}:00`, roomId: room[r]!, validFrom: TERM_START, validTo: TERM_END })
        .returning();
      slotRows.push({ id: s!.id, offeringId: s!.offeringId, dayOfWeek: day, startTime: `${start}:00`, key });
    }
    // A cancelled class and a room change this week, so the timetable shows exceptions.
    const nextMon = addDays(TODAY, (8 - isoWeekday(TODAY)) % 7 || 7);
    const tomorrow = addDays(TODAY, 1);
    const cse401Mon = slotRows.find((s) => s.key === "cse27A:CS-401" && s.dayOfWeek === 1);
    if (cse401Mon) {
      await tx.insert(schema.timetableExceptions).values({ slotId: cse401Mon.id, offeringId: cse401Mon.offeringId, date: nextMon, kind: "cancelled", note: "Prof. Khanna at a conference", createdBy: user.hod });
    }
    const tomorrowSlot = slotRows.find((s) => s.key.startsWith("cse27A") && s.dayOfWeek === isoWeekday(tomorrow));
    if (tomorrowSlot) {
      await tx.insert(schema.timetableExceptions).values({ slotId: tomorrowSlot.id, offeringId: tomorrowSlot.offeringId, date: tomorrow, kind: "room_change", newRoomId: room["LHC-106"], note: "Projector being repaired", createdBy: user.riya });
    }

    // ───────────── Attendance: every class held this term up to yesterday ─────────────
    const tendency = new Map<string, number>();
    for (const sid of Object.values(sectionStudents).flat()) tendency.set(sid, 0.7 + rand() * 0.28);
    tendency.set(user.aarav!, 0.86);
    tendency.set(user.kabir!, 0.8);
    let sessions = 0;
    let economicsClasses = 0;
    for (let d = TERM_START; d < TODAY; d = addDays(d, 1)) {
      if (HOLIDAYS.has(d) || isoWeekday(d) > 5) continue;
      for (const s of slotRows.filter((x) => x.dayOfWeek === isoWeekday(d))) {
        const facultyId = (await tx.execute<{ f: string }>(sql`select faculty_id as f from teaching_assignments where offering_id = ${s.offeringId} limit 1`))[0]!.f;
        const [as] = await tx.insert(schema.attendanceSessions).values({ offeringId: s.offeringId, slotId: s.id, date: d, startTime: s.startTime, takenBy: facultyId, method: rand() < 0.4 ? "qr" : "manual" }).returning();
        sessions++;
        const enrolled = await tx.execute<{ s: string }>(sql`select student_id as s from enrollments where offering_id = ${s.offeringId}`);
        const values = enrolled.map(({ s: sid }) => {
          const p = tendency.get(sid) ?? 0.8;
          const r = rand();
          // Keep a stable at-risk example across calendar weeks and database row orders.
          if (sid === user.aarav && s.key.endsWith("HS-401")) {
            const status = economicsClasses++ % 3 === 0 ? "absent" : "present";
            return { sessionId: as!.id, studentId: sid, status, markedBy: facultyId } as const;
          }
          const status = r < p ? (r < p - 0.05 ? "present" : "late") : r > 0.985 ? "excused" : "absent";
          return { sessionId: as!.id, studentId: sid, status: status as "present", markedBy: facultyId };
        });
        if (values.length) await tx.insert(schema.attendanceRecords).values(values);
      }
    }

    // ───────────── Assessments and marks ─────────────
    for (const key of Object.keys(offering).filter((k) => !k.endsWith(":p"))) {
      const oid = offering[key]!;
      const f = (await tx.execute<{ f: string }>(sql`select faculty_id as f from teaching_assignments where offering_id = ${oid} limit 1`))[0]!.f;
      const [mid] = await tx.insert(schema.assessments).values({ offeringId: oid, name: "Mid-semester exam", kind: "midsem", maxMarks: 30, weightPct: 30, dueAt: new Date("2026-09-22T09:00:00+05:30"), published: true, createdBy: f }).returning();
      const [quiz] = await tx.insert(schema.assessments).values({ offeringId: oid, name: "Quiz 1", kind: "quiz", maxMarks: 10, weightPct: 10, dueAt: new Date("2026-08-28T10:00:00+05:30"), published: true, createdBy: f }).returning();
      const due = new Date(`${addDays(TODAY, 3 + Math.floor(rand() * 8))}T23:59:00+05:30`);
      await tx.insert(schema.assessments).values({ offeringId: oid, name: "Assignment 3", kind: "assignment", maxMarks: 20, weightPct: 10, dueAt: due, description: "Submit a PDF on the course page. Late submissions lose 20% per day.", published: true, createdBy: f });
      const enrolled = await tx.execute<{ s: string }>(sql`select student_id as s from enrollments where offering_id = ${oid}`);
      for (const { s } of enrolled) {
        const skill = 0.55 + rand() * 0.42;
        await tx.insert(schema.marks).values([
          { assessmentId: mid!.id, studentId: s, marks: Math.round(30 * Math.min(1, skill + (rand() - 0.5) * 0.15) * 2) / 2, enteredBy: f },
          { assessmentId: quiz!.id, studentId: s, marks: Math.round(10 * Math.min(1, skill + (rand() - 0.5) * 0.2)), enteredBy: f },
        ]);
      }
    }

    // Past grades, then CGPA records: computed for section A of CSE/MnC, imported for others.
    const grades = Object.keys(GRADE_SCALE).filter((g) => !FAILING_GRADES.has(g));
    const aaravGrades = ["A+", "A", "B+", "A"]; // a realistic, fixed transcript for the demo student
    let aaravIdx = 0;
    for (const key of Object.keys(offering).filter((k) => k.endsWith(":p"))) {
      const oid = offering[key]!;
      const f = (await tx.execute<{ f: string }>(sql`select faculty_id as f from teaching_assignments where offering_id = ${oid} limit 1`))[0]!.f;
      const enrolled = await tx.execute<{ s: string }>(sql`select student_id as s from enrollments where offering_id = ${oid}`);
      for (const { s } of enrolled) {
        const g = s === user.aarav ? aaravGrades[aaravIdx++ % aaravGrades.length]! : rand() < 0.04 ? "F" : pick(grades.slice(0, 6));
        await tx.insert(schema.gradePublications).values({ offeringId: oid, studentId: s, grade: g, gradePoints: GRADE_SCALE[g]!, publishedBy: f, publishedAt: new Date("2026-06-20T12:00:00+05:30") });
      }
    }
    const all = Object.values(sectionStudents).flat();
    for (const s of all) {
      const rows = await tx.execute<{ credits: string; gp: string; grade: string }>(sql`
        select c.credits, g.grade_points as gp, g.grade from grade_publications g join course_offerings o on o.id = g.offering_id join courses c on c.id = o.course_id
        where g.student_id = ${s} and g.superseded_at is null`);
      if (rows.length) {
        const courses = rows.map((r) => ({ credits: Number(r.credits), gradePoints: Number(r.gp) }));
        await tx.insert(schema.academicRecords).values({ studentId: s, cgpa: weightedGpa(courses), activeBacklogs: rows.filter((r) => FAILING_GRADES.has(r.grade)).length, creditsEarned: courses.reduce((t, c) => t + c.credits, 0), source: "computed" });
      } else {
        await tx.insert(schema.academicRecords).values({ studentId: s, cgpa: Math.round((6.4 + rand() * 3.3) * 100) / 100, activeBacklogs: rand() < 0.08 ? 1 : 0, creditsEarned: 120 + Math.floor(rand() * 20), source: "imported" });
      }
    }

    // Course materials
    for (const [c, kind, title, year, official, by] of [
      ["CS-401", "syllabus", "Compiler Design syllabus 2026", null, true, "hod"],
      ["CS-401", "pyq", "End-sem 2025 question paper", 2025, false, "aarav"],
      ["CS-401", "note", "LR parsing cheat sheet", null, false, "riya"],
      ["CS-403", "slides", "Week 9: Ensemble methods", null, true, "sharma"],
      ["CS-403", "pyq", "Mid-sem 2025 paper with solutions", 2025, false, "riya"],
      ["MA-403", "note", "Markov chains — solved examples", null, false, "kabir"],
    ] as const) {
      await tx.insert(schema.courseMaterials).values({ courseId: course[c]!, kind, title, url: "https://example.org/materials/placeholder.pdf", year, isOfficial: official, uploadedBy: user[by]!, score: Math.floor(rand() * 25) });
    }

    // Exam seating for the end-semester exams
    let seat = 1;
    for (const sid of sectionStudents.cse27A!) {
      await tx.insert(schema.examSeatings).values({ examName: "End-semester exam", offeringId: offering["cse27A:CS-401"], studentId: sid, date: "2026-11-24", startTime: "09:30:00", endTime: "12:30:00", roomId: room["LHC-105"]!, seat: `R${Math.ceil(seat / 8)}-${((seat - 1) % 8) + 1}` });
      seat++;
    }

    // ───────────── Clubs and events ─────────────
    const club: Ids = {};
    for (const [slug, name, tagline, category, coordinator] of [
      ["coding-club", "Coding Club", "Competitive programming, dev and open source", "technical", "riya"],
      ["robotics", "Robotics Club", "Build, break, repeat", "technical", null],
      ["photography", "Photography Club", "Frames from around campus", "cultural", null],
      ["literary", "Literary Society", "Debates, quizzes and the campus magazine", "cultural", null],
    ] as const) {
      const [c] = await tx.insert(schema.clubs).values({ slug, name, tagline, category, description: `${name} at NIT Kurukshetra. ${tagline}.`, facultyAdvisorId: user.sharma, isRecruiting: slug === "robotics" }).returning();
      club[slug] = c!.id;
      if (coordinator) {
        await tx.insert(schema.clubMembers).values({ clubId: c!.id, userId: user[coordinator]!, role: "coordinator", title: "Coordinator" });
        await tx.insert(schema.userRoles).values({ userId: user[coordinator]!, role: "club_coordinator", scopeType: "club", scopeId: c!.id });
      }
    }
    for (const sid of sectionStudents.cse27A!.slice(2, 8)) await tx.insert(schema.clubMembers).values({ clubId: club["coding-club"]!, userId: sid });
    await tx.insert(schema.clubMembers).values({ clubId: club["coding-club"]!, userId: user.aarav!, role: "core", title: "Web lead" });
    await tx.insert(schema.clubMembers).values({ clubId: club.photography!, userId: user.kabir! });

    await tx.insert(schema.recruitmentForms).values({
      clubId: club.robotics!,
      title: "Robotics Club recruitment 2026",
      description: "First and second years welcome. No experience needed — curiosity is.",
      questions: [
        { id: "why", label: "Why do you want to join?", type: "long", required: true },
        { id: "track", label: "Which track interests you?", type: "choice", options: ["Mechanical", "Electronics", "Software", "Design"], required: true },
        { id: "github", label: "GitHub or portfolio (optional)", type: "url", required: false },
      ],
      opensAt: new Date(`${addDays(TODAY, -3)}T00:00:00+05:30`),
      closesAt: new Date(`${addDays(TODAY, 5)}T23:59:00+05:30`),
      createdBy: user.admin!,
    });

    const evs: [string, string, string, string | null, number, number, string, string, boolean, number | null][] = [
      ["Hack the Campus 2026", "24-hour hackathon. Teams of up to 4. Food, swag and internship interviews for winners.", "technical", "coding-club", 4, 30, "CC-1", "aarav", true, 200],
      ["Guest lecture: Building systems at scale", "An engineer from industry on distributed systems, failure and the art of on-call.", "academic", null, 2, 2, "SENATE", "sharma", false, null],
      ["Inter-hostel football final", "Hostel 4 vs Hostel 7. Bring your hostel colours.", "sports", null, 6, 2, "", "warden", false, null],
      ["Placement talk: cracking online assessments", "How OAs are scored, common traps, and a live mock test.", "placement", null, 1, 2, "SENATE", "tpo", true, 300],
      ["Photo walk: Brahma Sarovar at dawn", "Meet at the main gate at 5:45 AM. Bring any camera, phones welcome.", "club", "photography", 9, 3, "", "admin", false, null],
    ];
    for (const [title, description, category, clubSlug, inDays, hours, roomCode, organizer, rsvp, cap] of evs) {
      const start = new Date(`${addDays(TODAY, inDays)}T${category === "club" ? "05:45" : "16:00"}:00+05:30`);
      const [ev] = await tx
        .insert(schema.events)
        .values({
          title,
          description,
          category: category as "technical",
          clubId: clubSlug ? club[clubSlug] : null,
          organizerId: user[organizer]!,
          startsAt: start,
          endsAt: new Date(start.getTime() + hours * 3600_000),
          venue: roomCode ? null : category === "sports" ? "Sports Complex, main ground" : "Main gate",
          roomId: roomCode ? room[roomCode] : null,
          buildingId: category === "sports" ? bld.SPT : null,
          rsvpRequired: rsvp,
          capacity: cap,
          checkinSecret: randomToken(12),
        })
        .returning();
      for (const sid of all.slice(0, Math.floor(rand() * 12) + 4)) {
        await tx.insert(schema.rsvps).values({ eventId: ev!.id, userId: sid, status: rand() < 0.75 ? "going" : "interested", ticketCode: randomCode(10) }).onConflictDoNothing();
      }
    }

    // ───────────── Placement ─────────────
    const company: Ids = {};
    for (const [name, sector, website] of [
      ["Google", "Technology", "https://careers.google.com"],
      ["Microsoft", "Technology", "https://careers.microsoft.com"],
      ["Atlassian", "Software", "https://www.atlassian.com/company/careers"],
      ["Deloitte", "Consulting", "https://www2.deloitte.com/in/en/careers.html"],
      ["Amazon", "Technology", "https://www.amazon.jobs"],
      ["Goldman Sachs", "Finance", "https://www.goldmansachs.com/careers"],
    ] as const) {
      const [c] = await tx.insert(schema.companies).values({ name, sector, website, description: `${name} recruits from NIT Kurukshetra for engineering roles.` }).returning();
      company[name] = c!.id;
    }
    async function drive(c: string, title: string, kind: "fte" | "internship", status: "open" | "shortlisting" | "completed" | "draft" | "closed", applyInDays: number, ctc: number | null, stipend: number | null, rules: Partial<typeof schema.driveRules.$inferInsert>) {
      const [d] = await tx
        .insert(schema.drives)
        .values({ companyId: company[c]!, title, kind, status, applyBy: new Date(`${addDays(TODAY, applyInDays)}T23:59:00+05:30`), ctcLpa: ctc, stipendMonthly: stipend, location: "Bengaluru / Hyderabad", description: `**Role:** ${title}\n\n**Process:** online assessment, two technical interviews, one HR round.\n\n**Bond:** none.`, createdBy: user.tpo! })
        .returning();
      await tx.insert(schema.driveRules).values({ driveId: d!.id, departmentIds: [], programIds: [], graduationYears: [2027], ...rules });
      return d!.id;
    }
    const google = await drive("Google", "Software Engineer, University Graduate", "fte", "open", 6, 32, null, { minCgpa: 7.5, maxActiveBacklogs: 0, programIds: [prog["BTECH-CSE"]!, prog["BTECH-MNC"]!] });
    await drive("Goldman Sachs", "Analyst, Engineering", "fte", "open", 2, 24, null, { minCgpa: 7, maxActiveBacklogs: 0 });
    const ms = await drive("Microsoft", "Software Engineer", "fte", "shortlisting", -4, 45, null, { minCgpa: 7, programIds: [prog["BTECH-CSE"]!, prog["BTECH-MNC"]!, prog["BTECH-ECE"]!] });
    await drive("Atlassian", "Software Engineering Intern (Summer 2027)", "internship", "open", 10, null, 125000, { minCgpa: 8, graduationYears: [2028] });
    const deloitte = await drive("Deloitte", "Analyst", "fte", "completed", -30, 7.6, null, { minCgpa: 6.5 });
    await drive("Amazon", "SDE I", "fte", "draft", 20, 44, null, { minCgpa: 7 });
    await tx.insert(schema.rounds).values([
      { driveId: ms, name: "Online assessment", kind: "oa", scheduledAt: new Date(`${addDays(TODAY, -2)}T18:00:00+05:30`), venue: "CC-1, CC-2", sort: 0 },
      { driveId: ms, name: "Technical interview 1", kind: "interview", scheduledAt: new Date(`${addDays(TODAY, 2)}T10:00:00+05:30`), venue: "TNP-1", sort: 1 },
      { driveId: google, name: "Online assessment", kind: "oa", scheduledAt: new Date(`${addDays(TODAY, 8)}T18:00:00+05:30`), venue: "CC-1", sort: 0 },
    ]);
    for (const sid of all.slice(0, 14)) await tx.insert(schema.applications).values({ driveId: ms, studentId: sid, status: rand() < 0.4 ? "shortlisted" : "applied" });
    await tx.insert(schema.applications).values({ driveId: ms, studentId: user.aarav!, status: "shortlisted" }).onConflictDoUpdate({ target: [schema.applications.driveId, schema.applications.studentId], set: { status: "shortlisted" } });
    for (const sid of all.slice(14, 22)) {
      await tx.insert(schema.applications).values({ driveId: deloitte, studentId: sid, status: "selected" });
      await tx.insert(schema.offers).values({ driveId: deloitte, studentId: sid, ctcLpa: 7.6, accepted: true });
    }
    await tx.insert(schema.experiences).values([
      { companyId: company.Microsoft!, authorId: all[20]!, year: 2025, role: "Software Engineer", verdict: "selected", body: "OA had 3 questions in 75 minutes: one array/greedy, one graph BFS, one DP on strings. Interviews focused on problem solving and one LLD question (design a parking lot). Be ready to explain your projects in depth.", rounds: [{ name: "OA", details: "3 coding questions, 75 min" }, { name: "Technical 1", details: "Two DSA questions, linked lists and trees" }, { name: "Technical 2", details: "LLD + project deep-dive" }], isAnonymous: false },
      { companyId: company.Google!, authorId: all[21]!, year: 2025, role: "SWE Intern", verdict: "rejected", body: "Two 45-minute interviews, each one medium-hard DSA problem. They care a lot about how you communicate trade-offs. I got stuck on a graph problem and didn't recover. Practise talking while you code.", rounds: [{ name: "Interview 1", details: "Intervals + heap" }, { name: "Interview 2", details: "Graph shortest path variant" }], isAnonymous: true },
      { companyId: company.Deloitte!, authorId: all[15]!, year: 2026, role: "Analyst", verdict: "selected", body: "Aptitude test, then a group discussion on digital payments in rural India, then a short HR interview. Preparation for aptitude matters more than DSA here.", rounds: [], isAnonymous: false },
    ]);

    // ───────────── Requests ─────────────
    const [bona] = await tx.insert(schema.requestTypes).values({ code: "bonafide", name: "Bonafide certificate", description: "Proof that you are a current student, for banks, passports, scholarships or visas.", fields: [{ id: "purpose", label: "Purpose", type: "choice", options: ["Bank account", "Passport", "Scholarship", "Visa", "Internship", "Other"], required: true }, { id: "details", label: "Anything the office should know", type: "long", required: false }], approvalChain: [{ role: "dept_admin", scope: "own_department" }], template: "bonafide", slaDays: 2 }).returning();
    await tx.insert(schema.requestTypes).values({ code: "noc_internship", name: "NOC for internship", description: "No-objection certificate for an internship during the semester or vacation.", fields: [{ id: "company", label: "Company", type: "text", required: true }, { id: "from", label: "Start date", type: "date", required: true }, { id: "to", label: "End date", type: "date", required: true }, { id: "mode", label: "Mode", type: "choice", options: ["On-site", "Remote", "Hybrid"], required: true }], approvalChain: [{ role: "faculty", scope: "own_department" }, { role: "dept_admin", scope: "own_department" }], template: "noc", slaDays: 4 });
    await tx.insert(schema.requestTypes).values({ code: "character", name: "Character certificate", description: "For higher studies and job applications.", fields: [{ id: "purpose", label: "Purpose", type: "text", required: true }], approvalChain: [{ role: "dept_admin", scope: "own_department" }], template: "character", slaDays: 3 });
    await tx.insert(schema.requestTypes).values({ code: "hostel_leave", name: "Hostel leave", description: "Overnight leave from the hostel.", fields: [{ id: "from", label: "Leaving on", type: "date", required: true }, { id: "to", label: "Returning on", type: "date", required: true }, { id: "address", label: "Where you'll be", type: "long", required: true }], approvalChain: [{ role: "hostel_warden", scope: "institute" }], template: null, slaDays: 1 });
    for (const sid of all.slice(3, 6)) {
      await tx.insert(schema.requests).values({ typeId: bona!.id, requesterId: sid, data: { purpose: pick(["Bank account", "Passport", "Scholarship"]) } });
    }

    // ───────────── Hostel ─────────────
    const MENU = {
      breakfast: [["Aloo paratha", "Curd", "Tea"], ["Poha", "Jalebi", "Milk"], ["Idli", "Sambar", "Coffee"], ["Bread omelette", "Banana", "Tea"], ["Chole bhature", "Lassi"], ["Upma", "Boiled eggs", "Tea"], ["Puri sabzi", "Halwa", "Tea"]],
      lunch: [["Rajma", "Rice", "Roti", "Salad"], ["Kadhi pakoda", "Rice", "Roti"], ["Dal makhani", "Jeera rice", "Roti"], ["Chole", "Rice", "Roti", "Raita"], ["Mix veg", "Dal", "Rice", "Roti"], ["Paneer butter masala", "Naan", "Rice"], ["Veg biryani", "Raita", "Salad"]],
      snacks: [["Samosa", "Tea"], ["Bread pakoda", "Tea"], ["Maggi", "Coffee"], ["Pav bhaji"], ["Aloo tikki", "Tea"], ["Sandwich", "Coffee"], ["Pakode", "Tea"]],
      dinner: [["Paneer bhurji", "Dal", "Roti", "Rice"], ["Egg curry / Matar paneer", "Rice", "Roti"], ["Aloo gobi", "Dal fry", "Roti"], ["Chicken curry / Shahi paneer", "Rice", "Roti"], ["Malai kofta", "Dal", "Roti", "Kheer"], ["Kadhai paneer", "Rice", "Roti"], ["Mushroom masala", "Dal tadka", "Roti"]],
    } as const;
    for (const hostel of ["Hostel 4", "Hostel 7", "Hostel 2"]) {
      for (let i = -2; i < 7; i++) {
        const date = addDays(TODAY, i);
        for (const meal of ["breakfast", "lunch", "snacks", "dinner"] as const) {
          const items = MENU[meal][(isoWeekday(date) + (hostel === "Hostel 7" ? 3 : 0)) % 7]!;
          const [m] = await tx.insert(schema.messMenus).values({ hostel, date, meal, items: [...items] }).returning();
          if (i < 0) for (const sid of all.slice(0, 10)) await tx.insert(schema.messRatings).values({ menuId: m!.id, userId: sid, rating: 2 + Math.floor(rand() * 4) }).onConflictDoNothing();
        }
      }
    }
    await tx.insert(schema.hostelComplaints).values([
      { hostel: "Hostel 4", room: "214", category: "electrical", description: "Ceiling fan makes a loud noise and stops at speed 5.", reporterId: user.aarav!, status: "in_progress", assignedTo: "Electrician (Ramesh)" },
      { hostel: "Hostel 4", room: "309", category: "internet", description: "Wi-Fi drops every evening between 9 and 11 PM on the third floor.", reporterId: user.kabir! },
    ]);
    await tx.insert(schema.grievances).values({ category: "infrastructure", subject: "Library AC not working in reading hall 2", body: "The AC in reading hall 2 has been off for two weeks; it's hard to study in the afternoons.", isAnonymous: true, trackingCode: `GR-${randomCode(8)}` });

    await tx.insert(schema.facultyStatus).values([
      { userId: user.sharma!, status: "in_cabin", cabin: "AB1-CAB-12", officeHours: "Mon & Wed, 3–5 PM", note: "Drop in for project discussions" },
      { userId: user.hod!, status: "in_meeting", cabin: "AB1-CAB-14", officeHours: "Tue, 2–4 PM", note: "Department meeting till 4", until: new Date(`${TODAY}T16:00:00+05:30`) },
      { userId: user.mehta!, status: "in_cabin", cabin: "AB2-CAB-07", officeHours: "Thu, 11 AM–1 PM" },
      { userId: user.gupta!, status: "on_leave", note: "On leave this week", until: new Date(`${addDays(TODAY, 3)}T18:00:00+05:30`) },
    ]);

    // ───────────── Listings ─────────────
    await tx.insert(schema.listings).values([
      { kind: "sell", title: "Hero Sprint cycle, 1 year old", description: "Gears work fine, new tyres last month. Can show it at Hostel 4 parking.", price: 3200, location: "Hostel 4", authorId: all[6]!, expiresAt: new Date(Date.now() + 10 * 86400_000) },
      { kind: "sell", title: "Air cooler (Symphony, 40L)", description: "Selling before winter. Pick up from Hostel 7.", price: 2800, location: "Hostel 7", authorId: user.riya!, expiresAt: new Date(Date.now() + 14 * 86400_000) },
      { kind: "lost", title: "Lost: blue ID card holder", description: "Has my ID card and a metro card. Probably near LHC or the canteen.", location: "LHC / Canteen", authorId: all[8]!, expiresAt: new Date(Date.now() + 7 * 86400_000) },
      { kind: "found", title: "Found: black Casio calculator", description: "Left in LHC-102 after the 11 AM class. Collect from Room 214, Hostel 4.", location: "LHC-102", authorId: user.aarav!, expiresAt: new Date(Date.now() + 7 * 86400_000) },
      { kind: "ride", title: "Cab to Delhi airport, Friday evening", description: "Splitting an Innova. Leaving from main gate.", rideFrom: "NIT main gate", rideTo: "Delhi IGI T3", rideAt: new Date(`${addDays(TODAY, 2)}T17:30:00+05:30`), seats: 3, price: 900, authorId: all[10]!, expiresAt: new Date(Date.now() + 3 * 86400_000) },
      { kind: "buy", title: "Looking for: Engineering Economics textbook", description: "Any edition is fine.", authorId: user.kabir!, expiresAt: new Date(Date.now() + 14 * 86400_000) },
    ]);

    // ───────────── Notices (signed) ─────────────
    async function notice(issuerType: "institute" | "department" | "placement" | "club" | "hostel" | "office", issuerId: string | null, issuerLabel: string, author: string, title: string, body: string, category: "academic" | "exam" | "placement" | "club" | "hostel" | "general" | "urgent", audiences: { scopeType: "institute" | "department" | "batch" | "section" | "club" | "hostel" | "program"; scopeId?: string; scopeKey?: string }[], opts: { daysAgo: number; pinned?: boolean; isPublic?: boolean }) {
      const id = crypto.randomUUID();
      const publishedAt = new Date(Date.now() - opts.daysAgo * 86400_000);
      const key = await keyForIssuer(tx, issuerType, issuerId, issuerLabel);
      const signed = signWith(key, noticePayload({ id, title, body, category, issuerType, issuerId, issuerLabel, attachments: [], publishedAt }));
      await tx.insert(schema.notices).values({ id, title, body, category, authorId: user[author]!, issuerType, issuerId, issuerLabel, publishedAt, pinned: opts.pinned ?? false, isPublic: opts.isPublic ?? false, ...signed });
      for (const a of audiences) await tx.insert(schema.noticeAudiences).values({ noticeId: id, scopeType: a.scopeType, scopeId: a.scopeId ?? null, scopeKey: a.scopeKey ?? null });
      return id;
    }
    await notice("institute", null, "NIT Kurukshetra", "admin", "End-semester examination schedule, Odd Semester 2026", "The end-semester examinations for all B.Tech programmes will run from **24 November to 5 December 2026**.\n\n- Seating plans will be available in Navigator a week before.\n- Students below 75% attendance in a course must apply for condonation by 10 November.\n- Carry your institute ID card to every exam.", "exam", [{ scopeType: "institute" }], { daysAgo: 1, pinned: true, isPublic: true });
    await notice("department", dept.CSE!, "Department of Computer Engineering", "hod", "Project evaluation, 7th semester", "Major project mid-term evaluations will be held on **3 and 4 November** in AB1-201 and AB1-202. Each team gets 15 minutes including questions. Upload your slides on the course page by 1 November.", "academic", [{ scopeType: "batch", scopeId: batch.cse27 }], { daysAgo: 2 });
    await notice("placement", null, "Training & Placement Cell", "tpo", "Google: applications open for 2027 graduates", "Google is hiring Software Engineers (University Graduate) from the 2027 batch.\n\n**Eligibility:** B.Tech CSE and MnC, CGPA 7.5+, no active backlogs.\n**Apply by:** in Navigator under Placement.\n\nThe online assessment is scheduled for next week in CC-1.", "placement", [{ scopeType: "batch", scopeId: batch.cse27 }, { scopeType: "batch", scopeId: batch.mnc27 }], { daysAgo: 0 });
    await notice("club", club["coding-club"]!, "Coding Club", "riya", "Hack the Campus 2026: registrations open", "Teams of up to 4. 24 hours. Problem statements from three campus startups.\n\nRSVP on the event page in Navigator. Registration closes when we hit 200 people.", "club", [{ scopeType: "institute" }], { daysAgo: 3, isPublic: true });
    await notice("hostel", null, "Hostel 4 Warden", "warden", "Water supply interruption on Sunday", "Water supply in Hostel 4 will be off from **10 AM to 2 PM on Sunday** for tank cleaning. Store water the night before.", "hostel", [{ scopeType: "hostel", scopeKey: "Hostel 4" }], { daysAgo: 1 });
    await notice("institute", null, "NIT Kurukshetra", "admin", "Diwali break", "The institute will remain closed from **8 to 11 November 2026** for Diwali. Classes resume on 12 November. Hostels stay open; mess timings will be announced by wardens.", "general", [], { daysAgo: 5, isPublic: true });
    await notice("department", dept.MATH!, "Department of Mathematics", "mehta", "MA-403 extra class on Saturday", "An extra class for Stochastic Processes will be held on Saturday, 10 AM in AB2-301 to cover Poisson processes before the quiz.", "academic", [{ scopeType: "section", scopeId: section.mnc27A }], { daysAgo: 0 });

    // ───────────── Knowledge for the assistant ─────────────
    const policies: [string, string][] = [
      ["Attendance policy (B.Tech)", "Students must attend at least 75% of the classes held in each course, counting lectures, tutorials and labs separately for each course.\n\nStudents below 75% are not allowed to sit the end-semester examination in that course unless the attendance is condoned.\n\nCondonation of up to 10% (that is, down to 65%) may be granted by the Head of Department for medical reasons or institute-approved activities such as sports events, cultural fests or conferences, on production of documents. Apply through the department office before the condonation deadline announced each semester.\n\nLate arrivals of more than 10 minutes may be marked absent at the instructor's discretion."],
      ["Grading and CGPA", "Grades are awarded on a 10-point scale: A+ (10), A (9), B+ (8), B (7), C+ (6), C (5), D (4) and F (0). I (incomplete) and AB (absent) carry zero points until cleared.\n\nSGPA is the credit-weighted average of grade points in a semester. CGPA is the credit-weighted average over all semesters. A course with an F grade is a backlog until it is cleared in a supplementary or repeat examination.\n\nTo convert CGPA to percentage for external applications, use the formula issued by the institute in your transcript; Navigator does not do this conversion."],
      ["Placement policy summary", "Every student may hold at most one full-time offer through the Training & Placement Cell. Students who accept an offer are not allowed to sit for further drives, except dream companies notified by the cell offering at least 1.5 times the CTC of the offer held.\n\nEligibility (CGPA cut-off, branches, backlogs) is set by each company and checked by Navigator when you apply. Missing a shortlisted round without informing the cell 24 hours in advance can lead to debarment from the next two drives.\n\nInternship offers do not count towards the one-offer rule."],
      ["Library rules", "The Central Library is open 8 AM to 10 PM on working days, and till midnight during examination weeks. Students can borrow up to 4 books for 14 days. Overdue fines are Rs 2 per book per day. The digital library gives off-campus access to IEEE, ACM and Springer through the institute VPN."],
      ["Hostel rules: leave and visitors", "Students leaving the hostel overnight must apply for hostel leave in Navigator before leaving. Gates close at 11 PM. Visitors are allowed in the visitors' room between 9 AM and 7 PM with ID. Cooking appliances and extension boards without fuses are not allowed in rooms."],
    ];
    for (const [title, content] of policies) {
      const [src] = await tx.insert(schema.aiSources).values({ kind: "policy", title, content, status: "indexed", indexedAt: new Date() }).returning();
      for (const [idx, chunk] of chunkText(`${title}\n\n${content}`).entries()) await tx.insert(schema.aiChunks).values({ sourceId: src!.id, idx, content: chunk });
    }
    const noticeRows = await tx.select().from(schema.notices);
    for (const nrow of noticeRows) {
      const auds = await tx.select().from(schema.noticeAudiences).where(eq(schema.noticeAudiences.noticeId, nrow.id));
      const [src] = await tx
        .insert(schema.aiSources)
        .values({ kind: "notice", refId: nrow.id, title: nrow.title, url: `${e.PUBLIC_API_URL}/verify/notice/${nrow.id}`, audience: auds.map((x) => ({ scopeType: x.scopeType, scopeId: x.scopeId, scopeKey: x.scopeKey })), status: "indexed", indexedAt: new Date() })
        .returning();
      for (const [idx, chunk] of chunkText(`${nrow.title} (${nrow.issuerLabel})\n\n${nrow.body}`).entries()) await tx.insert(schema.aiChunks).values({ sourceId: src!.id, idx, content: chunk });
    }

    // ───────────── Community ─────────────
    await syncDerivedChannels(tx);
    const ch = async (slug: string) => (await tx.select().from(schema.channels).where(eq(schema.channels.slug, slug)).limit(1))[0]!;
    const secA = await ch(`section-${section.cse27A}`);
    const lounge = await ch("campus-lounge");
    const coding = await ch("club-coding-club");
    const msgs: [string, string, string][] = [
      [secA.id, "riya", "Reminder: Compiler Design assignment 3 is due this week. Submit on the course page, not email."],
      [secA.id, "aarav", "Does anyone have the LR(1) example from Monday's class? I missed the second half."],
      [secA.id, all[3]!, "Uploaded my notes to the course materials, check 'LR parsing cheat sheet'."],
      [secA.id, "sharma", "ML lab tomorrow: bring your laptops, we'll use the GPU queue in CC-1."],
      [lounge.id, "kabir", "Anyone up for badminton at the sports complex at 6?"],
      [lounge.id, all[9]!, "Nescafe has new cold coffee. 10/10."],
      [coding.id, "riya", "Hackathon volunteers: we need 6 people for registration desk shifts. Reply here."],
    ];
    for (const [channelId, author, body] of msgs) {
      await tx.insert(schema.messages).values({ channelId, authorId: user[author] ?? author, body });
    }
    await tx.insert(schema.messages).values({ channelId: secA.id, authorId: user.riya!, body: "", poll: { question: "Which day works for the extra Compiler Design tutorial?", options: ["Thursday 5 PM", "Friday 4 PM", "Saturday 11 AM"] } });
    await tx.execute(sql`update channels c set last_message_at = (select max(created_at) from messages m where m.channel_id = c.id)`);

    console.log(`✔ seeded: ${Object.keys(user).length} users, ${Object.keys(offering).length} offerings, ${slotRows.length} weekly slots, ${sessions} attendance sessions, ${noticeRows.length} signed notices`);
  });

  await client.end();
}

main().catch(async (err) => {
  console.error(err);
  await client.end();
  process.exit(1);
});
