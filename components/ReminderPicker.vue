<!--
  ReminderPicker: reminder (or snooze) time picker in a ModalOverlay dialog.

  Props
    sm?: boolean            compact trigger (32px tall on desktop, 40px on touch)
    snooze?: boolean        snooze mode: no repeat / clear; emits `pick` instead of updating the model
    hideTrigger?: boolean   render only the dialog (open it with v-model:open)
  Models
    v-model                 ISO string | null (the reminder)
    v-model:recurrence      'none' | 'daily' | 'weekly' | 'monthly'
    v-model:open            dialog visibility
  Emits
    pick [iso]              snooze mode only

  Dialog: presets first (later today 18:00 while it is ahead, tomorrow 09:00, next monday 09:00),
  the calendar and time fields only after "pick date". 12h vs 24h follows the locale's hour cycle,
  with lowercase am/pm. The trigger shows the chosen time ("tue 09:00").
-->
<script setup lang="ts">
const props = defineProps<{ sm?: boolean; snooze?: boolean; hideTrigger?: boolean }>()
const emit = defineEmits<{ pick: [iso: string] }>()
const model = defineModel<string | null>()
const recurrence = defineModel<import('~/types/todo').RecurrenceRule>('recurrence', { default: 'none' })
const open = defineModel<boolean>('open', { default: false })

const uid = useId()
const headingId = `${uid}-heading`
const { now } = useTimeAgo()

// --- locale ---
const hour12 = (() => {
  try {
    const hc = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle
    return hc === 'h11' || hc === 'h12'
  } catch {
    return false
  }
})()
const clock = (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }).toLowerCase()
const weekday = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short' }).toLowerCase()

// --- presets ---
const at = (base: Date, addDays: number, h: number, m = 0) => {
  const d = new Date(base)
  d.setDate(d.getDate() + addDays)
  d.setHours(h, m, 0, 0)
  return d
}
const presets = computed(() => {
  const today = new Date(now.value)
  const out: { key: string; label: string; date: Date }[] = []
  const evening = at(today, 0, 18)
  if (evening.getTime() > now.value) out.push({ key: 'later', label: 'later today', date: evening })
  const tomorrow = at(today, 1, 9)
  out.push({ key: 'tomorrow', label: 'tomorrow', date: tomorrow })
  const toMonday = ((8 - today.getDay()) % 7) || 7
  if (toMonday !== 1) out.push({ key: 'monday', label: 'next monday', date: at(today, toMonday, 9) })
  return out
})
const presetHint = (d: Date) => (d.toDateString() === new Date(now.value).toDateString() ? clock(d) : `${weekday(d)} ${clock(d)}`)

const commit = (d: Date) => {
  if (props.snooze) {
    if (d.getTime() <= Date.now()) return
    emit('pick', d.toISOString())
  } else {
    model.value = d.toISOString()
  }
  open.value = false
}

// --- calendar + time ---
const showCalendar = ref(false)
const localDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const viewMonth = ref(0)
const viewYear = ref(0)
const selectedDate = ref<string | null>(null)
const hour = ref(9) // 0-23
const minute = ref(0)
const hourText = ref('')
const minuteText = ref('')

const syncText = () => {
  const h = hour12 ? hour.value % 12 || 12 : hour.value
  hourText.value = String(h).padStart(2, '0')
  minuteText.value = String(minute.value).padStart(2, '0')
}

/** Next half hour at least 15 minutes away. */
const defaultStart = () => {
  const d = new Date(Date.now() + 15 * 60 * 1000)
  d.setMinutes(Math.ceil(d.getMinutes() / 30) * 30, 0, 0)
  return d
}

const reset = () => {
  const d = !props.snooze && model.value ? new Date(model.value) : defaultStart()
  viewMonth.value = d.getMonth()
  viewYear.value = d.getFullYear()
  selectedDate.value = localDateKey(d)
  hour.value = d.getHours()
  minute.value = d.getMinutes()
  syncText()
  showCalendar.value = false
}
reset()
watch(open, (isOpen) => {
  if (isOpen) reset()
})

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const days = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa']
const daysInMonth = computed(() => new Date(viewYear.value, viewMonth.value + 1, 0).getDate())
const firstDayOfWeek = computed(() => new Date(viewYear.value, viewMonth.value, 1).getDay())
const canGoPrev = computed(() => {
  const t = new Date()
  return viewYear.value > t.getFullYear() || (viewYear.value === t.getFullYear() && viewMonth.value > t.getMonth())
})
const prevMonth = () => {
  if (!canGoPrev.value) return
  if (viewMonth.value === 0) {
    viewMonth.value = 11
    viewYear.value--
  } else viewMonth.value--
}
const nextMonth = () => {
  if (viewMonth.value === 11) {
    viewMonth.value = 0
    viewYear.value++
  } else viewMonth.value++
}
const keyOf = (day: number) => `${viewYear.value}-${String(viewMonth.value + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
const isToday = (day: number) => keyOf(day) === localDateKey(new Date())
const isPast = (day: number) => new Date(viewYear.value, viewMonth.value, day, 23, 59, 59) < new Date(new Date().toDateString())
const isSelected = (day: number) => keyOf(day) === selectedDate.value
const dayLabel = (day: number) =>
  new Date(viewYear.value, viewMonth.value, day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase()

const isPm = computed(() => hour.value >= 12)
const setPm = (pm: boolean) => {
  if (pm !== isPm.value) hour.value = (hour.value + 12) % 24
}
const onHourBlur = () => {
  const n = Number.parseInt(hourText.value)
  if (!Number.isNaN(n)) {
    if (hour12) {
      const h = Math.max(1, Math.min(12, n)) % 12
      hour.value = isPm.value ? h + 12 : h
    } else hour.value = Math.max(0, Math.min(23, n))
  }
  syncText()
}
const onMinuteBlur = () => {
  const n = Number.parseInt(minuteText.value)
  if (!Number.isNaN(n)) minute.value = Math.max(0, Math.min(59, n))
  syncText()
}

const selectedDateTime = computed(() => {
  if (!selectedDate.value) return null
  const [y = 0, m = 1, d = 1] = selectedDate.value.split('-').map(Number)
  return new Date(y, m - 1, d, hour.value, minute.value)
})
const canConfirm = computed(() => !!selectedDateTime.value && (!props.snooze || selectedDateTime.value.getTime() > now.value))
const confirm = () => {
  // Fields commit on blur; read them now in case "set" is clicked straight from a field.
  onHourBlur()
  onMinuteBlur()
  if (selectedDateTime.value && canConfirm.value) commit(selectedDateTime.value)
}

const clear = () => {
  model.value = null
  open.value = false
}

// --- trigger ---
const isOverdue = computed(() => !!model.value && new Date(model.value).getTime() <= now.value)
const triggerLabel = computed(() => (model.value ? formatReminderTime(model.value, new Date(now.value)) : ''))
const repeatOptions = [
  { key: 'none', label: 'off' },
  { key: 'daily', label: 'daily' },
  { key: 'weekly', label: 'weekly' },
  { key: 'monthly', label: 'monthly' },
] as const

const chip =
  'flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-md px-3 text-left text-body text-ink lowercase transition-colors duration-fast hover:bg-ink/10 focus-ring-inset sm:h-9'
const field =
  'h-10 w-12 rounded-md border border-line bg-surface-sunken text-center text-body text-ink tabular-nums focus-ring-inset sm:h-9'
</script>

<template>
  <div class="contents">
    <template v-if="!props.hideTrigger">
      <button
        v-if="props.snooze"
        type="button"
        class="grid size-10 cursor-pointer place-items-center rounded-md text-ink-subtle transition-colors duration-fast hover:bg-ink/10 hover:text-ink focus-ring sm:size-8"
        aria-label="snooze until…"
        title="snooze until…"
        data-reminder-trigger
        @click.stop="open = !open"
      >
        <Icon name="uil:clock" class="size-4" aria-hidden="true" />
      </button>
      <button
        v-else
        type="button"
        class="inline-flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md transition-colors duration-fast hover:bg-ink/10 focus-ring"
        :class="[
          props.sm ? 'sm:h-8 sm:min-w-8' : '',
          model ? 'px-2' : '',
          model ? (isOverdue ? 'text-danger-ink' : 'text-accent-ink') : 'text-ink-subtle hover:text-ink',
        ]"
        :aria-label="model ? `reminder ${triggerLabel}${recurrence !== 'none' ? `, repeats ${recurrence}` : ''}. change` : 'add reminder'"
        :title="model ? 'change reminder' : 'add reminder'"
        data-reminder-trigger
        @click.stop="open = !open"
      >
        <Icon name="uil:bell" class="size-4 shrink-0" aria-hidden="true" />
        <span v-if="model" class="text-meta whitespace-nowrap lowercase">{{ triggerLabel }}</span>
        <Icon v-if="model && recurrence !== 'none'" name="uil:repeat" class="size-3.5 shrink-0" aria-hidden="true" />
      </button>
    </template>

    <ModalOverlay :show="open" raised :labelledby="headingId" @close="open = false" @click.self="open = false">
      <div class="mx-4 w-full max-w-xs rounded-lg bg-surface p-4 text-ink shadow-xl" @click.stop>
        <h2 :id="headingId" class="mb-3 text-title font-bold lowercase">{{ props.snooze ? 'snooze until' : 'remind me' }}</h2>

        <!-- Presets -->
        <ul class="-mx-1 flex flex-col">
          <li v-for="p in presets" :key="p.key">
            <button type="button" :class="chip" @click="commit(p.date)">
              <span>{{ p.label }}</span>
              <span class="text-meta text-ink-subtle tabular-nums">{{ presetHint(p.date) }}</span>
            </button>
          </li>
          <li>
            <button type="button" :class="chip" :aria-expanded="showCalendar" @click="showCalendar = !showCalendar">
              <span>pick date &amp; time</span>
              <Icon name="uil:calendar-alt" class="size-4 text-ink-subtle" aria-hidden="true" />
            </button>
          </li>
        </ul>

        <!-- Calendar + time -->
        <div v-if="showCalendar" class="mt-3 border-t border-line pt-3">
          <div class="mb-2 flex items-center justify-between">
            <AppButton variant="ghost" size="sm" icon aria-label="previous month" :disabled="!canGoPrev" @click="prevMonth">
              <Icon name="uil:angle-left" class="size-4" aria-hidden="true" />
            </AppButton>
            <span class="text-body text-ink-muted" aria-live="polite">{{ months[viewMonth] }} {{ viewYear }}</span>
            <AppButton variant="ghost" size="sm" icon aria-label="next month" @click="nextMonth">
              <Icon name="uil:angle-right" class="size-4" aria-hidden="true" />
            </AppButton>
          </div>
          <div class="mb-1 grid grid-cols-7 text-center text-meta text-ink-subtle" aria-hidden="true">
            <span v-for="d in days" :key="d">{{ d }}</span>
          </div>
          <div class="grid grid-cols-7 gap-0.5 text-center text-body">
            <span v-for="n in firstDayOfWeek" :key="'e' + n" />
            <button
              v-for="day in daysInMonth"
              :key="day"
              type="button"
              class="h-9 cursor-pointer rounded-md tabular-nums transition-colors duration-fast focus-ring-inset disabled:cursor-not-allowed"
              :class="
                isSelected(day)
                  ? 'bg-accent font-bold text-[#fff]'
                  : isPast(day)
                    ? 'text-ink-faint'
                    : isToday(day)
                      ? 'font-bold text-accent-ink hover:bg-ink/10'
                      : 'text-ink-muted hover:bg-ink/10'
              "
              :disabled="isPast(day)"
              :aria-label="dayLabel(day)"
              :aria-pressed="isSelected(day)"
              :aria-current="isToday(day) ? 'date' : undefined"
              @click="selectedDate = keyOf(day)"
            >
              {{ day }}
            </button>
          </div>

          <div class="mt-3 flex items-center justify-center gap-1.5">
            <input
              v-model="hourText"
              type="text"
              inputmode="numeric"
              maxlength="2"
              aria-label="hour"
              :class="field"
              @focus="($event.target as HTMLInputElement).select()"
              @blur="onHourBlur"
              @keydown.enter.prevent="confirm"
            >
            <span class="text-ink-subtle" aria-hidden="true">:</span>
            <input
              v-model="minuteText"
              type="text"
              inputmode="numeric"
              maxlength="2"
              aria-label="minute"
              :class="field"
              @focus="($event.target as HTMLInputElement).select()"
              @blur="onMinuteBlur"
              @keydown.enter.prevent="confirm"
            >
            <div v-if="hour12" class="ml-1 flex overflow-hidden rounded-md border border-line" role="group" aria-label="am or pm">
              <button
                v-for="pm in [false, true]"
                :key="String(pm)"
                type="button"
                class="h-10 cursor-pointer px-2.5 text-body lowercase transition-colors duration-fast focus-ring-inset sm:h-9"
                :class="isPm === pm ? 'bg-ink/15 text-ink' : 'text-ink-subtle hover:bg-ink/10'"
                :aria-pressed="isPm === pm"
                @click="setPm(pm)"
              >
                {{ pm ? 'pm' : 'am' }}
              </button>
            </div>
          </div>
          <AppButton variant="primary" size="sm" block class="mt-3" :disabled="!canConfirm" @click="confirm">
            {{ props.snooze ? 'snooze' : 'set reminder' }}
          </AppButton>
        </div>

        <!-- Repeat -->
        <div v-if="!props.snooze" class="mt-3 border-t border-line pt-3">
          <p :id="`${uid}-repeat`" class="mb-1.5 text-meta text-ink-subtle lowercase">repeat</p>
          <div class="grid grid-cols-4 gap-1" role="group" :aria-labelledby="`${uid}-repeat`">
            <button
              v-for="opt in repeatOptions"
              :key="opt.key"
              type="button"
              class="h-10 cursor-pointer rounded-md text-meta lowercase transition-colors duration-fast focus-ring sm:h-8"
              :class="recurrence === opt.key ? 'bg-ink/15 text-ink' : 'text-ink-subtle hover:bg-ink/10'"
              :aria-pressed="recurrence === opt.key"
              @click="recurrence = opt.key"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>

        <div class="mt-3 flex items-center justify-between">
          <button
            v-if="model && !props.snooze"
            type="button"
            class="-ml-2 inline-flex h-8 cursor-pointer items-center rounded-md px-2 text-meta text-danger-ink lowercase transition-colors duration-fast hover:bg-danger/15 focus-ring"
            @click="clear"
          >
            remove reminder
          </button>
          <span v-else />
          <AppButton variant="ghost" size="sm" class="-mr-2" @click="open = false">{{ model && !props.snooze ? 'done' : 'cancel' }}</AppButton>
        </div>
      </div>
    </ModalOverlay>
  </div>
</template>
