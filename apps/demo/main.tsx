import { useState, useEffect, useRef, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import {
  attendanceStats,
  projectAttendance,
  weightedGpa,
  requiredSgpa,
  gradePointsFor,
  GRADE_SCALE,
  afterDecision,
  formatClock,
  addDays,
  initials,
  type ApprovalStep,
} from '@nav/core'
import {
  LayoutDashboard,
  CalendarDays,
  CalendarClock,
  MapPin,
  ChartPie,
  GraduationCap,
  BriefcaseBusiness,
  FileText,
  Search,
  Bell,
  ChevronRight,
  ArrowRight,
  Plus,
  Minus,
  Check,
  ArrowUpRight,
  RotateCcw,
  Menu,
  X,
  UserRound,
  UsersRound,
  Sparkles,
  Megaphone,
  CalendarCheck2,
  Utensils,
  ClipboardList,
  Info,
  Send,
  ChevronDown,
  Bookmark,
  Inbox,
  SquarePen,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import data from './sample.json'

const DAY = '2026-10-26'
const week = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const date = (day: number, wide = false) =>
  new Date(addDays(DAY, day) + 'T12:00:00+05:30').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: wide ? 'long' : 'short',
    timeZone: 'Asia/Kolkata',
  })
const course = (code: string) => data.courses.find((c) => c.code === code)!
const names: Record<string, string> = {
  dept_admin: 'Department office',
  faculty: 'Faculty',
  hostel_warden: 'Hostel warden',
}
type Notice = (typeof data.notices)[number] & { issuer?: string }
type Ticket = {
  id: number
  student: string
  kind: number
  values: Record<string, string>
  step: number
  status: string
}
type Local = {
  tickets: Ticket[]
  added: Notice[]
  seen: string[]
  saved: string[]
  going: string[]
  applied: string[]
  roll: Record<string, boolean>
}
const storage = 'nav.sample.v1'
const initial = (): Local => ({
  tickets: [
    {
      id: 102,
      student: 'Aarav Malhotra',
      kind: 0,
      values: { purpose: 'Scholarship' },
      step: 0,
      status: 'submitted',
    },
    {
      id: 101,
      student: 'Riya Kaushik',
      kind: 1,
      values: { purpose: 'Higher studies' },
      step: 0,
      status: 'submitted',
    },
  ],
  added: [],
  seen: [],
  saved: [],
  going: [data.events[0]!.title],
  applied: [],
  roll: {},
})
function load(): Local {
  try {
    const s = sessionStorage.getItem(storage)
    if (s) return JSON.parse(s)
  } catch {}
  return initial()
}
const toggle = (a: string[], x: string) => (a.includes(x) ? a.filter((t) => t !== x) : [...a, x])
const pages = {
  home: ['Overview', LayoutDashboard],
  schedule: ['Timetable', CalendarDays],
  attendance: ['Attendance', ChartPie],
  grades: ['Grades', GraduationCap],
  notices: ['Notices', Megaphone],
  events: ['Events', CalendarCheck2],
  placements: ['Placements', BriefcaseBusiness],
  requests: ['Requests', FileText],
  mess: ['Mess menu', Utensils],
  ask: ['Ask Navigator', Sparkles],
  staff: ['Staff overview', LayoutDashboard],
  queue: ['Review requests', Inbox],
  publish: ['Notice board', Megaphone],
  register: ['Class register', ClipboardList],
} as const
type Page = keyof typeof pages
const groups: [string, Page[]][] = [
  ['Academics', ['home', 'schedule', 'attendance', 'grades']],
  ['Campus', ['notices', 'events', 'mess', 'placements', 'requests']],
  ['Help', ['ask']],
]
const staffGroups: [string, Page[]][] = [['Staff console', ['staff', 'queue', 'register', 'publish']]]
const pending = (t: Ticket) => ['in_review', 'submitted'].includes(t.status)
const tname = (t: Ticket) => data.types[t.kind]!
const target = (t: Ticket) => names[tname(t).approvalChain[t.step]!.role]
const gradeCourses = data.semesters.flatMap((s) => s.courses)
const gpa = weightedGpa(gradeCourses)!
const total = () =>
  attendanceStats(
    data.courses.reduce((a, c) => ({ held: a.held + c.held, attended: a.attended + c.attended }), {
      held: 0,
      attended: 0,
    }),
  )
const categories: Record<string, string> = {
  placement: 'Placements',
  hostel: 'Hostel 4',
  academic: 'Academics',
  exam: 'Exams',
  general: 'Institute',
  club: 'Coding Club',
}
const colors = ['blue', 'violet', 'teal', 'gold', 'rose', 'indigo']
const pct = (x: number | null) => (x == null ? '—' : x + '%')
const item = (x: string) => x.replaceAll('_', ' ').replace(/^./, (m) => m.toUpperCase())
function Tag({ children, tone = 'blue' }: { children: ReactNode; tone?: string }) {
  return <span className={'tag ' + tone}>{children}</span>
}
function Row({
  icon: Icon,
  title,
  sub,
  onClick,
  tone = 'blue',
  side,
}: {
  icon: LucideIcon
  title: string
  sub?: string
  onClick?: () => void
  tone?: string
  side?: ReactNode
}) {
  const body = (
    <>
      <i className={'tile ' + tone}>
        <Icon />
      </i>
      <span className="grow">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </span>
      {side}
      {onClick && <ChevronRight size={16} />}
    </>
  )
  return onClick ? (
    <button className="row" onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="row">{body}</div>
  )
}
function Section({
  title,
  children,
  action,
  label = 'View all',
  className = '',
}: {
  title: string
  children: ReactNode
  action?: () => void
  label?: string
  className?: string
}) {
  return (
    <section className={'box ' + className}>
      <header>
        <h2>{title}</h2>
        {action && (
          <button className="link" onClick={action}>
            {label}
            <ArrowRight size={15} />
          </button>
        )}
      </header>
      {children}
    </section>
  )
}
function Metric({
  title,
  value,
  detail,
  icon: Icon,
  tone,
  action,
}: {
  title: string
  value: string
  detail: string
  icon: LucideIcon
  tone: string
  action: () => void
}) {
  return (
    <button className="metric box" onClick={action}>
      <i className={'tile ' + tone}>
        <Icon />
      </i>
      <span>{title}</span>
      <ArrowUpRight size={16} />
      <strong>{value}</strong>
      <small>{detail}</small>
    </button>
  )
}
function Modal({ children, title, close }: { children: ReactNode; title: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="inner">
        <header>
          <h2>{title}</h2>
          <button autoFocus className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
function Days({ day, set }: { day: number; set: (n: number) => void }) {
  return (
    <div className="days">
      {week.map((w, i) => (
        <button key={w} aria-pressed={i === day} onClick={() => set(i)}>
          {w}
          <b>{date(i).split(' ')[0]}</b>
        </button>
      ))}
    </div>
  )
}
function Schedule({ compact = false }: { compact?: boolean }) {
  const [day, set] = useState(0)
  const [expanded, expand] = useState('')
  return (
    <>
      {!compact && (
        <Days
          day={day}
          set={(n) => {
            set(n)
            expand('')
          }}
        />
      )}
      {data.week[day]!.map((c) => {
        const i = data.courses.indexOf(course(c.code)),
          now = day === 0 && c.start === '10:00'
        return (
          <button
            className="classrow"
            key={c.start}
            onClick={() => expand(expanded === c.start ? '' : c.start)}
            aria-expanded={expanded === c.start}
          >
            <span className="times">
              {formatClock(c.start)}
              <small>{formatClock(c.end)}</small>
            </span>
            <span className={'stripe ' + colors[i]} />
            <span className="grow">
              <b>{course(c.code).name}</b>
              <small>
                {c.code} <em>·</em> <MapPin size={13} />
                {c.room}
              </small>
              {expanded === c.start && (
                <span className="more">
                  {c.faculty} · {item(c.kind)}
                  <br />
                  {c.building}
                </span>
              )}
            </span>
            {now ? <Tag tone="teal">In class</Tag> : <span className="kind">{item(c.kind)}</span>}
            <ChevronDown size={16} />
          </button>
        )
      })}
      {!data.week[day]!.length && <p className="empty">No classes on {date(day)}. Enjoy the weekend.</p>}
    </>
  )
}
function Attendance() {
  const [which, choose] = useState(5),
    [att, a] = useState(0),
    [abs, b] = useState(0)
  const c = data.courses[which]!,
    stats = attendanceStats(c, c.minPct)
  const result = attendanceStats({ attended: c.attended + att, held: c.held + att + abs }, c.minPct)
  function stepper(n: number, set: (n: number) => void, label: string) {
    return (
      <div className="step">
        {label}
        <span>
          <button
            className="icon"
            onClick={() => set(n - 1)}
            aria-label={'Decrease ' + label}
            disabled={!n}
          >
            <Minus />
          </button>
          {n}
          <button
            className="icon"
            onClick={() => set(n + 1)}
            aria-label={'Increase ' + label}
            disabled={n >= 40}
          >
            <Plus />
          </button>
        </span>
      </div>
    )
  }
  return (
    <div className="cols">
      <Section title="By course">
        {data.courses.map((x, i) => {
          const v = attendanceStats(x, x.minPct)
          return (
            <button
              key={x.code}
              className="row subject"
              aria-pressed={which === i}
              onClick={() => {
                choose(i)
                a(0)
                b(0)
              }}
            >
              <span className="grow">
                <b>{x.name}</b>
                <small>
                  {x.code} · {x.attended} of {x.held} attended
                </small>
                <progress value={v.pct!} max={100} className={v.mustAttend ? 'risk' : ''} />
              </span>
              <Tag tone={v.mustAttend ? 'rose' : 'teal'}>{pct(v.pct)}</Tag>
              <ChevronRight size={16} />
            </button>
          )
        })}
      </Section>
      <Section
        title="Attendance planner"
        action={() => {
          a(0)
          b(0)
        }}
        label="Reset"
      >
        <div className="inside stack">
          <b>{c.name}</b>
          <small>
            {pct(stats.pct)} now · {c.minPct}% minimum
          </small>
          {stepper(att, a, 'Attend')}
          {stepper(abs, b, 'Miss')}
          <div className={'summary ' + (result.mustAttend ? 'gold' : 'teal')} aria-live="polite">
            <small>Projected attendance</small>
            <strong>{pct(projectAttendance(c, att + abs, att))}</strong>
            <p>
              {result.mustAttend
                ? 'Attend the next ' +
                  result.mustAttend +
                  ' classes in a row to reach ' +
                  c.minPct +
                  '%.'
                : result.canSkip
                  ? 'You can miss ' +
                    result.canSkip +
                    ' more ' +
                    (result.canSkip === 1 ? 'class' : 'classes') +
                    ' and stay at or above ' +
                    c.minPct +
                    '%.'
                  : 'You meet the minimum. Attend the next class to keep it.'}
            </p>
          </div>
          {stats.mustAttend > 0 && (
            <button
              className="secondary"
              onClick={() => {
                a(stats.mustAttend)
                b(0)
              }}
            >
              Show how to reach {c.minPct}%
            </button>
          )}
        </div>
      </Section>
    </div>
  )
}
function Grades() {
  const [marks, set] = useState<string[]>(data.courses.map(() => 'A')),
    [target, goal] = useState('9.1')
  const future = data.courses.map((c, i) => ({
    credits: c.credits,
    gradePoints: gradePointsFor(marks[i]!),
  }))
  const credits = (cs: { credits: number }[]) => cs.reduce((s, c) => s + c.credits, 0)
  const need = requiredSgpa({ credits: credits(gradeCourses), cgpa: gpa }, credits(future), +target)
  return (
    <div className="cols">
      <Section title="Plan semester 7">
        <div className="inside">
          <p>Try a grade for each subject to see your projected CGPA.</p>
          {data.courses.map((c, i) => (
            <label className="grade" key={c.code}>
              <span>
                {c.name}
                <small>{c.credits} credits</small>
              </span>
              <select
                value={marks[i]}
                onChange={(e) => set(marks.map((m, j) => (j === i ? e.target.value : m)))}
              >
                {Object.keys(GRADE_SCALE)
                  .slice(0, 8)
                  .map((g) => (
                    <option key={g}>{g}</option>
                  ))}
              </select>
            </label>
          ))}
          <div className="summary blue">
            <small>Projected CGPA</small>
            <strong>{weightedGpa([...gradeCourses, ...future])?.toFixed(2)}</strong>Semester GPA ·{' '}
            {weightedGpa(future)?.toFixed(2)}
          </div>
        </div>
      </Section>
      <div className="stack">
        <Section title="Target calculator">
          <div className="inside stack">
            <label>
              Target CGPA
              <input
                type="number"
                value={target}
                onChange={(e) => goal(e.target.value)}
                step=".1"
                min="0"
                max="10"
              />
            </label>
            <p aria-live="polite">
              {!target || +target < 0 || +target > 10
                ? 'Enter a target from 0 to 10.'
                : need === null
                  ? 'This target needs more than one semester.'
                  : 'Required SGPA this semester · ' + need.toFixed(2)}
            </p>
          </div>
        </Section>
        <Section title={'CGPA · ' + gpa.toFixed(2)}>
          {data.semesters.map((s) => (
            <details key={s.semester}>
              <summary>
                Semester {s.semester} · {s.sgpa.toFixed(2)} SGPA
              </summary>
              {s.courses.map((c) => (
                <p key={c.code}>
                  {c.name} · {c.grade}
                </p>
              ))}
            </details>
          ))}
        </Section>
      </div>
    </div>
  )
}

function RequestForm({ send }: { send: (kind: number, values: Record<string, string>) => void }) {
  const [kind, change] = useState(0)
  const type = data.types[kind]!
  const [error, warn] = useState('')
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const entries = Object.fromEntries(
          Array.from(new FormData(e.currentTarget), ([k, v]) => [k, String(v).trim()]),
        )
        if (type.fields.some((f) => f.required && !entries[f.id]))
          return warn('Fill in the required fields.')
        if (entries.from && entries.to && entries.to < entries.from)
          return warn('End date must be on or after start date.')
        send(kind, entries)
      }}
    >
      <label>
        Request type
        <select
          value={kind}
          onChange={(e) => {
            change(+e.target.value)
            warn('')
          }}
        >
          {data.types.map((t, i) => (
            <option key={t.code} value={i}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <p>{type.description}</p>
      <div key={type.code} className="stack">
        {type.fields.map((f) => (
          <label key={f.id}>
            {f.label}
            {f.required ? '' : ' (optional)'}
            {'options' in f && f.options ? (
              <select name={f.id} required={f.required}>
                {f.options.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input
                name={f.id}
                type={f.type === 'date' ? 'date' : 'text'}
                maxLength={130}
                required={f.required}
                placeholder="Sample details only"
              />
            )}
          </label>
        ))}
      </div>
      <small>
        Goes to {type.approvalChain.map((s) => names[s.role]).join(' → ')}. Use fictional details only.
      </small>
      {error && <p role="alert">{error}</p>}
      <button className="primary">
        Submit request
        <Send size={16} />
      </button>
    </form>
  )
}
function Publish({ send }: { send: (n: Notice) => void }) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const title = String(data.get('title')).trim(),
          body = String(data.get('body')).trim()
        if (title && body) send({ title, body, category: 'academic', issuer: 'Department office' })
      }}
    >
      <label>
        Title
        <input
          name="title"
          required
          maxLength={95}
          pattern=".*\S.*"
          defaultValue="Project presentations moved to Seminar Hall"
        />
      </label>
      <label>
        Message
        <textarea
          required
          name="body"
          maxLength={560}
          defaultValue="Please bring your slides to the Seminar Hall by 2 PM on Tuesday."
          onChange={(e) => e.target.setCustomValidity(e.target.value.trim() ? '' : 'Enter a message')}
        />
      </label>
      <small>This appears only in the student view of this demo.</small>
      <button className="primary">
        Post notice
        <Megaphone size={17} />
      </button>
    </form>
  )
}
const questions = [
  'How many classes can I miss?',
  'When does the library close?',
  'How does CGPA work?',
  'Can I hold two job offers?',
  'How do I apply for hostel leave?',
]
function Assistant({ notices }: { notices: Notice[] }) {
  const [q, ask] = useState(''),
    [reply, set] = useState('')
  const docs = [...data.policies, ...notices.map((n) => ({ title: n.title, content: n.body }))]
  let key = reply
    .toLowerCase()
    .replace(/bunk|miss|class(es)?|condon\w*/g, ' attendance ')
    .replace(/book(s)?|borrow/g, ' library ')
    .replace(/jobs?|offers?|internship/g, ' placement ')
    .replace(/marks?|sgpa|grades?/g, ' cgpa ')
  const terms = [
    ...new Set(
      key
        .match(/[a-z0-9]{3,}/g)
        ?.filter(
          (t) =>
            ![
              'for',
              'the',
              'and',
              'how',
              'what',
              'are',
              'can',
              'does',
              'about',
              'with',
              'when',
              'many',
              'you',
              'will',
              'apply',
              'from',
            ].includes(t),
        ) ?? [],
    ),
  ]
  const ranked = docs
    .map((d) => ({
      ...d,
      score: terms.reduce(
        (s, t) =>
          s + (d.title.toLowerCase().includes(t) ? 5 : d.content.toLowerCase().includes(t) ? 1 : 0),
        0,
      ),
    }))
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
  const answer = ranked[0]
  return (
    <Section title="Campus search">
      <div className="inside stack">
        <p>Search the demo handbook and notices. Answers are excerpts from the sample sources below.</p>
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault()
            set(q.trim())
          }}
        >
          <input
            type="search"
            maxLength={130}
            value={q}
            aria-label="Campus question"
            placeholder="Ask a campus question"
            onChange={(e) => ask(e.target.value)}
          />
          <button className="primary" aria-label="Search sources">
            <Send size={17} />
          </button>
        </form>
        <div className="chips">
          {questions.map((s) => (
            <button
              key={s}
              className="secondary"
              onClick={() => {
                ask(s)
                set(s)
              }}
            >
              {s}
            </button>
          ))}
        </div>
        {reply && (
          <div aria-live="polite">
            {answer ? (
              <div className="summary blue">
                <b>{answer.title}</b>
                <p className="copy">{answer.content}</p>
                <small>
                  Source ·{' '}
                  {data.policies.some((p) => p.title === answer.title)
                    ? 'Sample handbook'
                    : 'Demo notice board'}
                </small>
              </div>
            ) : (
              <p>No matching source. Try attendance, hostel or library.</p>
            )}
          </div>
        )}
        {ranked.slice(1, 4).map((d, i) => (
          <details key={i}>
            <summary>{d.title}</summary>
            <p className="copy">{d.content}</p>
          </details>
        ))}
      </div>
    </Section>
  )
}
function App() {
  const [local, update] = useState(load),
    [page, setPage] = useState<Page>('home'),
    [drawer, menu] = useState(false)
  const [modal, show] = useState(''),
    [query, find] = useState(''),
    [message, say] = useState(''),
    [mealDay, meal] = useState(0)
  const [selected, pick] = useState(0),
    [ticket, open] = useState(0)
  useEffect(() => {
    try {
      sessionStorage.setItem(storage, JSON.stringify(local))
    } catch {}
  }, [local])
  const staff = staffGroups[0]![1].includes(page)
  const links = staff ? staffGroups : groups
  const student = 'Aarav Malhotra',
    user = staff ? 'Neha Aggarwal' : student
  const notices: Notice[] = [...local.added, ...data.notices]
  const unread = notices.filter((n) => !local.seen.includes(n.title)).length
  const tickets = local.tickets.filter((t) => staff || t.student === student)
  const wait = tickets.filter(pending)
  const change = (x: Partial<Local>, msg = '') => {
    update((l) => ({ ...l, ...x }))
    say(msg)
  }
  const go = (p: Page) => {
    setPage(p)
    show('')
    menu(false)
    window.scrollTo(0, 0)
  }
  const read = (i: number) => {
    const n = notices[i]!
    pick(i)
    show('notice')
    if (!local.seen.includes(n.title)) change({ seen: [...local.seen, n.title] })
  }
  const view = (id: number) => {
    open(id)
    show('ticket')
  }
  const selectedTicket = local.tickets.find((t) => t.id === ticket)
  const note = notices[selected]!
  const search = () => {
    find('')
    show('search')
    menu(false)
  }
  const close = () => show('')
  useEffect(() => {
    if (!message) return
    const t = setTimeout(() => say(''), 3200)
    return () => clearTimeout(t)
  }, [message])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') menu(false)
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        search()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    document.title = pages[page][0] + ' · NIT Navigator'
  }, [page])
  useEffect(() => {
    if (modal === 'search') document.querySelector<HTMLInputElement>('dialog input')?.focus()
  }, [modal])
  const newTicket = (kind: number, values: Record<string, string>) => {
    const t = { kind, values, id: local.tickets[0]!.id + 1, step: 0, student, status: 'submitted' }
    change({ tickets: [t, ...local.tickets] }, 'Submitted to ' + target(t))
    go('requests')
    view(t.id)
  }
  const decide = (t: Ticket, action: 'approved' | 'rejected') => {
    const next = afterDecision(tname(t).approvalChain as ApprovalStep[], t.step, action, false)
    change(
      {
        tickets: local.tickets.map((x) =>
          x.id === t.id ? { ...x, status: next.status, step: next.currentStep } : x,
        ),
      },
      'Request #' + t.id + ' · ' + item(next.status),
    )
    close()
  }
  const title = (key: Page) => pages[key][0]
  const top = (sub: string, label?: string, act?: () => void) => (
    <div className="intro">
      <div>
        <h1>{title(page)}</h1>
        <p>{sub}</p>
      </div>
      {act && (
        <button className="primary" onClick={act}>
          <Plus size={17} />
          {label}
        </button>
      )}
    </div>
  )
  const board = (compact = false) => (
    <Section
      title={compact ? 'Notice board' : 'All notices'}
      action={compact ? () => go(staff ? 'publish' : 'notices') : undefined}
    >
      {notices.slice(0, compact ? 3 : undefined).map((n, i) => (
        <button key={i} onClick={() => read(i)} className="notice">
          <span className="inline">
            <Tag
              tone={
                n.category === 'hostel'
                  ? 'gold'
                  : n.category === 'placement'
                    ? 'teal'
                    : n.category === 'exam'
                      ? 'violet'
                      : 'blue'
              }
            >
              {categories[n.category]}
            </Tag>
            <small>{n.issuer ? 'Just now' : date(-Math.max(0, i - local.added.length))}</small>
            {local.saved.includes(n.title) && <Bookmark size={14} />}
          </span>
          <b>{n.title}</b>
          {!local.seen.includes(n.title) && <i className="dot" />}
        </button>
      ))}
    </Section>
  )
  const queue = (compact = false) => (
    <Section
      title={compact ? 'Awaiting review' : staff ? 'Department queue' : 'My requests'}
      action={compact ? () => go('queue') : undefined}
    >
      {(compact ? wait : tickets).map((t) => (
        <Row
          key={t.id}
          icon={FileText}
          title={tname(t).name}
          sub={'#' + t.id + ' · ' + (staff ? t.student : target(t))}
          side={
            <Tag tone={pending(t) ? 'gold' : t.status === 'approved' ? 'teal' : 'rose'}>
              {item(t.status)}
            </Tag>
          }
          onClick={() => view(t.id)}
        />
      ))}
      {!wait.length && compact && (
        <p className="empty">All caught up. Submit a request in the student view.</p>
      )}
    </Section>
  )
  const drives = data.drives.filter(
    (d) => d.status === 'open' && d.eligibility.eligible && !local.applied.includes(d.company),
  )
  const hero = (
    <div className="hero">
      <div>
        <span className="date">
          <Sun size={15} /> Monday, 26 October
        </span>
        <h1>Good morning, {staff ? 'Neha' : 'Aarav'}</h1>
        <p>{staff ? 'Department office · Staff console' : 'Computer Engineering · Semester 7'}</p>
      </div>
    </div>
  )
  const home = (
    <>
      {hero}
      <div className="metrics">
        {staff ? (
          <>
            <Metric
              icon={ClipboardList}
              title="Pending"
              value={String(wait.length)}
              detail="Requests to review"
              tone="blue"
              action={() => go('queue')}
            />
            <Metric
              icon={UsersRound}
              title="Class register"
              value={String(Object.values(local.roll).filter(Boolean).length) + ' / 6'}
              detail="Marked present"
              tone="teal"
              action={() => go('register')}
            />
            <Metric
              icon={Megaphone}
              title="Notices"
              value={String(notices.length)}
              tone="violet"
              detail="On the student board"
              action={() => go('publish')}
            />
          </>
        ) : (
          <>
            <Metric
              icon={ChartPie}
              title="Attendance"
              value={pct(total().pct)}
              detail="1 course below 75%"
              tone="blue"
              action={() => go('attendance')}
            />
            <Metric
              icon={GraduationCap}
              title="CGPA"
              value={gpa.toFixed(2)}
              detail="Across 2 semesters"
              tone="teal"
              action={() => go('grades')}
            />
            <Metric
              icon={BriefcaseBusiness}
              title="Placements"
              value={String(drives.length).padStart(2, '0')}
              detail="Eligible drives open"
              tone="violet"
              action={() => go('placements')}
            />
          </>
        )}
      </div>
      <div className="cols">
        <div className="stack">
          {staff ? (
            queue(true)
          ) : (
            <Section title="Today’s timetable" action={() => go('schedule')} label="Full week">
              <Schedule compact />
            </Section>
          )}
          <Section title="Quick actions">
            <div className="quick">
              {staff ? (
                <>
                  <button onClick={() => go('register')}>
                    <ClipboardList />
                    Take attendance
                  </button>
                  <button onClick={() => show('post')}>
                    <SquarePen />
                    Post notice
                  </button>
                </>
              ) : (
                <>
                  <button onClick={() => show('new')}>
                    <FileText />
                    Request document
                  </button>
                  <button onClick={() => go('ask')}>
                    <Sparkles />
                    Ask Navigator
                  </button>
                </>
              )}
            </div>
          </Section>
        </div>
        {board(true)}
      </div>
    </>
  )
  const [PageTitle] = pages[page]
  const render = () => {
    switch (page) {
      case 'home':
      case 'staff':
        return home
      case 'schedule':
        return (
          <>
            {top('26 October – 1 November 2026 · CSE 2027, Section A')}
            <Section title="This week">
              <Schedule />
            </Section>
          </>
        )
      case 'attendance':
        return (
          <>
            {top('Select a subject to plan your next classes.')}
            <Attendance />
          </>
        )
      case 'grades':
        return (
          <>
            {top('Explore the effect of each grade on your credit-weighted average.')}
            <Grades />
          </>
        )
      case 'notices':
      case 'publish':
        return (
          <>
            {top(
              'Sample announcements for NIT Kurukshetra.',
              staff ? 'Post notice' : undefined,
              staff ? () => show('post') : undefined,
            )}
            <div className="cols">
              {board()}
              <Section title="Saved">
                {notices.map((n, i) =>
                  local.saved.includes(n.title) ? (
                    <Row key={i} icon={Bookmark} title={n.title} onClick={() => read(i)} />
                  ) : null,
                )}
                {!local.saved.length && (
                  <p className="empty">Open a notice and bookmark it to keep it here.</p>
                )}
              </Section>
            </div>
          </>
        )
      case 'ask':
        return (
          <>
            {top('Look up campus information in the demo records.')}
            <Assistant notices={notices} />
          </>
        )
      case 'requests':
      case 'queue':
        return (
          <>
            {top(
              staff
                ? 'Review student submissions in this browser.'
                : 'Track a document or send a new request.',
              'New request',
              staff ? undefined : () => show('new'),
            )}
            <div className="cols">
              {queue()}
              <Section title="Try both sides">
                <div className="inside stack">
                  <p>
                    {staff
                      ? 'Open a request and record a decision. Switch to Student to see the updated status.'
                      : 'Submit a request here, then switch to Staff and open Review requests to act on it.'}
                  </p>
                  <button className="secondary" onClick={() => go(staff ? 'requests' : 'queue')}>
                    {staff ? 'View as student' : 'Review as staff'}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </Section>
            </div>
          </>
        )
      case 'mess':
        return (
          <>
            {top('Hostel 4 · Weekly menu')}
            <Section title="Dining hall">
              <Days day={mealDay} set={meal} />
              {data.meals.slice(((mealDay + 2) % 7) * 4, ((mealDay + 2) % 7) * 4 + 4).map((m, i) => (
                <Row
                  key={m.meal}
                  icon={Utensils}
                  tone={colors[i]}
                  title={item(m.meal)}
                  sub={m.items.join(' · ')}
                  side={<Tag>{['8 AM', '1 PM', '5 PM', '8 PM'][i]}</Tag>}
                />
              ))}
            </Section>
          </>
        )
      case 'events':
        return (
          <>
            {top('Register for a sample event or change your RSVP.')}
            <div className="grid">
              {data.events.map((e, i) => {
                const going = local.going.includes(e.title)
                return (
                  <section className="box inside stack" key={i}>
                    <span>
                      <Tag tone={colors[i]}>{item(e.category)}</Tag>
                    </span>
                    <h2>{e.title}</h2>
                    <p>{e.description}</p>
                    <small>
                      {date(e.offset)} · {formatClock(e.time)} · {e.venue}
                    </small>
                    <button
                      className={going ? 'secondary' : 'primary'}
                      onClick={() =>
                        change(
                          { going: toggle(local.going, e.title) },
                          going ? 'Registration cancelled' : 'Registered in this demo',
                        )
                      }
                    >
                      {going ? 'Cancel RSVP' : 'Register'}
                    </button>
                  </section>
                )
              })}
            </div>
          </>
        )
      case 'placements':
        return (
          <>
            {top('Sample opportunities for the 2027 batch. Applications stay in this tab.')}
            <div className="grid">
              {[...data.drives]
                .sort(
                  (a, b) =>
                    Number(b.eligibility.eligible && b.status === 'open') -
                    Number(a.eligibility.eligible && a.status === 'open'),
                )
                .map((d) => {
                  const applied = local.applied.includes(d.company),
                    can = d.eligibility.eligible && d.status === 'open'
                  return (
                    <section className="box inside stack" key={d.company}>
                      <div className="spread">
                        <h2>{d.company}</h2>
                        <Tag tone={can ? 'teal' : 'gold'}>
                          {applied
                            ? 'Applied'
                            : d.applied
                              ? item(d.applied)
                              : can
                                ? 'Eligible'
                                : d.status === 'open'
                                  ? 'Ineligible'
                                  : item(d.status)}
                        </Tag>
                      </div>
                      <b>{d.title}</b>
                      <small>
                        CGPA ≥ {d.min}
                        {d.ctcLpa ? ' · ₹' + d.ctcLpa + ' LPA' : ''}
                      </small>
                      <p className="copy">
                        {d.eligibility.eligible
                          ? d.description.split('\n\n').slice(1).join(' ')
                          : d.eligibility.reasons.join(' ')}
                      </p>
                      {can && (
                        <button
                          className={applied ? 'secondary' : 'primary'}
                          onClick={() =>
                            change(
                              { applied: toggle(local.applied, d.company) },
                              applied ? 'Application withdrawn' : 'Demo application saved',
                            )
                          }
                        >
                          {applied ? 'Withdraw application' : 'Apply in demo'}
                        </button>
                      )}
                    </section>
                  )
                })}
            </div>
          </>
        )
      case 'register':
        return (
          <>
            {top('CS-403 · Machine Learning · 10 AM · Sample group')}
            <Section
              title={Object.values(local.roll).filter(Boolean).length + ' of 6 present'}
              action={() =>
                change({ roll: Object.fromEntries(roster.map((n) => [n, true])) }, 'All marked present')
              }
              label="Mark all"
            >
              {roster.map((n) => (
                <label key={n} className="row">
                  <span className="avatar">{initials(n)}</span>
                  <b className="grow">{n}</b>
                  <input
                    type="checkbox"
                    checked={!!local.roll[n]}
                    onChange={(e) => change({ roll: { ...local.roll, [n]: e.target.checked } })}
                  />
                </label>
              ))}
              <div className="inside">
                <small>
                  Practice register · Saved in this tab. Historical course totals stay unchanged.
                </small>
              </div>
            </Section>
          </>
        )
    }
  }

  const roster = [student, 'Riya Kaushik', 'Kabir Sethi', 'Ishan Nair', 'Naina Verma', 'Maya Gupta']
  const findText = query.toLowerCase().trim()
  const results = links.flatMap((g) => g[1]).filter((p) => title(p).toLowerCase().includes(findText))
  const matches = notices
    .map((n, i) => ({ ...n, i }))
    .filter((n) => findText && n.title.toLowerCase().includes(findText))
  const msg = () => {
    switch (modal) {
      case 'search':
        return (
          <Modal title="Find in Navigator" close={close}>
            <input
              type="search"
              aria-label="Search"
              placeholder="Search pages and notices"
              value={query}
              onChange={(e) => find(e.target.value)}
            />
            <div className="results">
              {results.map((p) => (
                <Row key={p} title={title(p)} icon={pages[p][1]} onClick={() => go(p)} />
              ))}
              {matches.map((n) => (
                <Row key={n.i} title={n.title} icon={Megaphone} onClick={() => read(n.i)} />
              ))}
              {!results.length && !matches.length && (
                <p className="empty">No matching pages or notices.</p>
              )}
            </div>
          </Modal>
        )
      case 'new':
        return (
          <Modal title="New request" close={close}>
            <RequestForm send={newTicket} />
          </Modal>
        )
      case 'post':
        return (
          <Modal title="Post a notice" close={close}>
            <Publish
              send={(n) => {
                change({ added: [n, ...local.added] }, 'Posted to the student board')
                go('publish')
              }}
            />
          </Modal>
        )
      case 'notice':
        return (
          <Modal title={categories[note.category] ?? 'Notice'} close={close}>
            <div className="stack">
              <h2>{note.title}</h2>
              <p className="copy">{note.body}</p>
              <button
                className="secondary"
                onClick={() => change({ saved: toggle(local.saved, note.title) })}
              >
                <Bookmark size={16} />
                {local.saved.includes(note.title) ? 'Remove bookmark' : 'Save notice'}
              </button>
            </div>
          </Modal>
        )
      case 'ticket':
        if (selectedTicket) {
          const t = selectedTicket,
            kind = tname(t)
          return (
            <Modal title={'Request #' + t.id} close={close}>
              <div className="stack">
                <div className="spread">
                  <h2>{kind.name}</h2>
                  <Tag tone={pending(t) ? 'gold' : t.status === 'approved' ? 'teal' : 'rose'}>
                    {item(t.status)}
                  </Tag>
                </div>
                <p>
                  {t.student} · {target(t)}
                </p>
                {kind.fields.map((f) =>
                  t.values[f.id] ? (
                    <div key={f.id}>
                      <small>{f.label}</small>
                      <b>{t.values[f.id]}</b>
                    </div>
                  ) : null,
                )}
                {staff && pending(t) ? (
                  <div className="inline">
                    <button className="primary" onClick={() => decide(t, 'approved')}>
                      <Check size={16} />
                      Approve
                    </button>
                    <button className="secondary" onClick={() => decide(t, 'rejected')}>
                      Reject
                    </button>
                  </div>
                ) : !staff && pending(t) ? (
                  <button
                    className="primary"
                    onClick={() => {
                      go('queue')
                      view(t.id)
                    }}
                  >
                    Review as staff <ArrowRight size={16} />
                  </button>
                ) : (
                  <p>Demo decision recorded. No document will be issued.</p>
                )}
              </div>
            </Modal>
          )
        }
        break
      case 'about':
        return (
          <Modal title="NIT Navigator demo" close={close}>
            <div className="stack">
              <p>
                An independent student project for NIT Kurukshetra. Explore a sample Monday at 10:20 AM
                with fictional data and example policies.
              </p>
              <p>
                Create a document request, review it as staff, then switch back to see the result.
                Changes stay in this tab and disappear when you close it or reset.
              </p>
              <p>
                This lightweight web demo uses Navigator’s calculation and approval logic. Live services,
                sign-in, AI generation and document issuance are disabled.
              </p>
              <button className="primary" onClick={() => go(staff ? 'queue' : 'requests')}>
                Try a request
                <ArrowRight size={16} />
              </button>
              <a
                className="link"
                href="https://github.com/NITKKR-Labs/nit-navigator"
                target="_blank"
                rel="noreferrer"
              >
                View project on GitHub
                <ArrowUpRight size={16} />
              </a>
              <a href="/credits.txt">Software credits</a>
              <button className="secondary" onClick={() => show('reset')}>
                Reset demo
              </button>
            </div>
          </Modal>
        )
      case 'reset':
        return (
          <Modal title="Reset this demo?" close={close}>
            <div className="stack">
              <p>Clear the changes in this tab and restore the sample student and staff records.</p>
              <div className="inline">
                <button
                  className="primary"
                  onClick={() => {
                    update(initial())
                    meal(0)
                    go('home')
                    say('Demo reset')
                  }}
                >
                  Reset demo
                </button>
                <button className="secondary" onClick={close}>
                  Cancel
                </button>
              </div>
            </div>
          </Modal>
        )
    }
  }
  return (
    <>
      {drawer && <button className="shade" aria-label="Close navigation" onClick={() => menu(false)} />}
      <aside className={drawer ? 'open' : ''}>
        <button className="logo" onClick={() => go(staff ? 'staff' : 'home')}>
          <img src="/icon.svg" alt="" width="36" height="36" />
          <span>
            Navigator<small>NIT Kurukshetra</small>
          </span>
        </button>
        <nav>
          {links.map(([group, items]) => (
            <div key={group}>
              <h3>{group}</h3>
              {items.map((p) => {
                const [name, Icon] = pages[p]
                return (
                  <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => go(p)}>
                    <Icon />
                    {name}
                    {p === 'requests' && wait.length > 0 && <i>{wait.length}</i>}
                  </button>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="bottom">
          <button
            onClick={() => {
              menu(false)
              show('about')
            }}
          >
            <Info />
            About demo
          </button>
          <button
            onClick={() => {
              menu(false)
              show('reset')
            }}
          >
            <RotateCcw />
            Reset demo
          </button>
        </div>
      </aside>
      <div className="shell">
        <div className="bar">
          <button aria-label="Open navigation" className="icon hamb" onClick={() => menu(true)}>
            <Menu />
          </button>
          <button
            className="icon mobileLogo"
            onClick={() => go(staff ? 'staff' : 'home')}
            aria-label="Home"
          >
            <img src="/icon.svg" width="29" alt="" />
            Navigator
          </button>
          <b className="barTitle">{PageTitle}</b>
          <button className="demo" onClick={() => show('about')}>
            Demo
          </button>
          <span className="spacer" />
          <button aria-label="Search pages" className="search" onClick={search}>
            <Search />
            <span>Search</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="switch">
            <button aria-pressed={!staff} onClick={() => go('home')}>
              <GraduationCap />
              Student
            </button>
            <button aria-pressed={staff} onClick={() => go('staff')}>
              <UserRound />
              Staff
            </button>
          </div>
          <button
            className="icon bell"
            aria-label="Notices"
            onClick={() => go(staff ? 'publish' : 'notices')}
          >
            <Bell />
            {unread > 0 && <i />}
          </button>
          <span className="avatar profile" title={user}>
            {initials(user)}
          </span>
        </div>
        <main>
          {render()}
          <footer>
            <button onClick={() => show('about')}>Interactive demo · Fictional records</button>
            <a href="https://github.com/NITKKR-Labs/nit-navigator" target="_blank" rel="noreferrer">
              GitHub <ArrowUpRight size={14} />
            </a>
          </footer>
        </main>
      </div>
      <div className="mobileNav">
        {(staff
          ? (['staff', 'queue', 'register', 'publish'] as Page[])
          : (['home', 'schedule', 'attendance', 'requests'] as Page[])
        ).map((p) => {
          const [name, Icon] = pages[p]
          return (
            <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => go(p)}>
              <Icon />
              {p === 'staff'
                ? 'Overview'
                : p === 'queue'
                  ? 'Requests'
                  : p === 'register'
                    ? 'Register'
                    : p === 'publish'
                      ? 'Notices'
                      : p === 'schedule'
                        ? 'Schedule'
                        : name}
            </button>
          )
        })}
        <button onClick={() => menu(true)}>
          <Menu />
          More
        </button>
      </div>
      {msg()}
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('app')!).render(<App />)
