import policy from '../../docs/automation/policy.json' with { type: 'json' }

interface LessonPlanDay {
  cycle: number
  day: number
  totalDays: number
  daysRemaining: number
}

const millisecondsPerDay = 86_400_000

function planDates(start: string, end: string, weekdaysOnly: boolean) {
  const dates = []
  const last = Date.parse(end)
  for (let time = Date.parse(start); time <= last; time += millisecondsPerDay) {
    const date = new Date(time)
    const weekday = date.getUTCDay()
    if (!weekdaysOnly || (weekday >= 1 && weekday <= 5)) dates.push(date.toISOString().slice(0, 10))
  }
  if (dates.length !== 99) throw new Error(`N1 plan from ${start} must contain exactly 99 lesson dates`)
  return dates
}

const plans = [
  planDates(policy.planStart, policy.planEnd, false),
  planDates(policy.weekdayPlan.start, policy.weekdayPlan.end, true),
]

const calendar = new Map<string, LessonPlanDay>()
for (const [index, dates] of plans.entries()) {
  for (const [offset, date] of dates.entries()) {
    if (calendar.has(date)) throw new Error(`Overlapping N1 study plans on ${date}`)
    calendar.set(date, { cycle: index + 1, day: offset + 1, totalDays: dates.length, daysRemaining: dates.length - offset - 1 })
  }
}

export function lessonPlanDay(date: string): LessonPlanDay | undefined {
  return calendar.get(date)
}

export function lessonPlanCalendar() {
  return Object.fromEntries(calendar)
}
