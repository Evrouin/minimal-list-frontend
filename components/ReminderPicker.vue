<script setup lang="ts">
// `snooze` mode picks a future time to snooze until: no recurrence or clear, emits `pick` instead of updating the model.
const props = defineProps<{ sm?: boolean; snooze?: boolean; hideTrigger?: boolean }>()
const emit = defineEmits<{ pick: [iso: string] }>()
const model = defineModel<string | null>()
const recurrence = defineModel<import('~/types/todo').RecurrenceRule>('recurrence', { default: 'none' })
const open = defineModel<boolean>('open', { default: false })
useModalOpen(() => open.value)

const now = new Date()
const roundedMin = Math.round(now.getMinutes() / 30) * 30
const defaultHour = roundedMin === 60 ? (now.getHours() + 1) % 24 : now.getHours()
const defaultMinute = roundedMin === 60 ? 0 : roundedMin

const localDateKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Next half hour that is at least 15 minutes away. */
const defaultSnoozeIso = () => {
  const d = new Date(Date.now() + 15 * 60 * 1000)
  d.setMinutes(Math.ceil(d.getMinutes() / 30) * 30, 0, 0)
  return d.toISOString()
}

const viewMonth = ref(now.getMonth())
const viewYear = ref(now.getFullYear())
const selectedHour = ref(defaultHour)
const selectedMinute = ref(defaultMinute)
const selectedDate = ref<string | null>(localDateKey(now))

const applyInitial = (iso: string) => {
  const d = new Date(iso)
  viewMonth.value = d.getMonth()
  viewYear.value = d.getFullYear()
  selectedHour.value = d.getHours()
  selectedMinute.value = d.getMinutes()
  selectedDate.value = localDateKey(d)
}

const initialIso = model.value ?? (props.snooze ? defaultSnoozeIso() : null)
if (initialIso) applyInitial(initialIso)

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const days = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa']

const daysInMonth = computed(() => new Date(viewYear.value, viewMonth.value + 1, 0).getDate())
const firstDayOfWeek = computed(() => new Date(viewYear.value, viewMonth.value, 1).getDay())

const canGoPrev = computed(() => {
  const today = new Date()
  return viewYear.value > today.getFullYear() || (viewYear.value === today.getFullYear() && viewMonth.value > today.getMonth())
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

const isToday = (day: number) => {
  const t = new Date()
  return day === t.getDate() && viewMonth.value === t.getMonth() && viewYear.value === t.getFullYear()
}

const isPast = (day: number) => {
  const d = new Date(viewYear.value, viewMonth.value, day, 23, 59, 59)
  return d < new Date(new Date().toDateString())
}

const isSelected = (day: number) => {
  if (!selectedDate.value) return false
  const d = `${viewYear.value}-${String(viewMonth.value + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  return d === selectedDate.value
}

const selectDay = (day: number) => {
  if (isPast(day)) return
  selectedDate.value = `${viewYear.value}-${String(viewMonth.value + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const selectedDateTime = computed(() => {
  if (!selectedDate.value) return null
  const [y = 0, m = 1, d = 1] = selectedDate.value.split('-').map(Number)
  return new Date(y, m - 1, d, selectedHour.value, selectedMinute.value)
})

const confirm = () => {
  const dt = selectedDateTime.value
  if (!dt) return
  if (props.snooze) {
    if (dt.getTime() <= Date.now()) return
    emit('pick', dt.toISOString())
  } else {
    model.value = dt.toISOString()
  }
  open.value = false
}

const clear = () => {
  model.value = null
  selectedDate.value = null
  open.value = false
}

const { now: currentTime } = useTimeAgo()
const canConfirm = computed(() => !!selectedDateTime.value && (!props.snooze || selectedDateTime.value.getTime() > currentTime.value))
const hasReminder = computed(() => !!model.value)
const isOverdue = computed(() => model.value && new Date(model.value).getTime() <= currentTime.value)

const showHourList = ref(false)
const showMinuteList = ref(false)
const showRecurrenceList = ref(false)
const ampm = ref(selectedHour.value >= 12 ? 'PM' : 'AM')
const displayHour = computed(() => {
  const h = selectedHour.value % 12
  return h === 0 ? 12 : h
})
const hourDisplay = ref(String(displayHour.value).padStart(2, '0'))
const minuteDisplay = ref(String(selectedMinute.value).padStart(2, '0'))

watch(selectedHour, (v) => {
  ampm.value = v >= 12 ? 'PM' : 'AM'
  if (!hourFocused.value) {
    const h = v % 12
    hourDisplay.value = String(h === 0 ? 12 : h).padStart(2, '0')
  }
})
watch(selectedMinute, (v) => {
  if (!minuteFocused.value) minuteDisplay.value = String(v).padStart(2, '0')
})
watch(ampm, () => {
  const h12 = Number.parseInt(hourDisplay.value) || 12
  selectedHour.value = to24(h12, ampm.value)
})

// Snooze mode starts from a fresh default every time it opens.
watch(open, (isOpen) => {
  if (isOpen && props.snooze) applyInitial(defaultSnoozeIso())
})

const to24 = (h12: number, period: string) => {
  if (period === 'AM') return h12 === 12 ? 0 : h12
  return h12 === 12 ? 12 : h12 + 12
}

const hourFocused = ref(false)
const minuteFocused = ref(false)

const selectHour = (h12: number) => {
  selectedHour.value = to24(h12, ampm.value)
  showHourList.value = false
  hourFocused.value = false
  hourDisplay.value = String(h12).padStart(2, '0')
}
const selectMinute = (m: number) => {
  selectedMinute.value = m
  showMinuteList.value = false
  minuteFocused.value = false
  minuteDisplay.value = String(m).padStart(2, '0')
}
const onHourInput = () => {
  const n = Number.parseInt(hourDisplay.value)
  if (!Number.isNaN(n) && n >= 1 && n <= 12) selectedHour.value = to24(n, ampm.value)
}
const onMinuteInput = () => {
  const n = Number.parseInt(minuteDisplay.value)
  if (!Number.isNaN(n) && n >= 0 && n <= 59) selectedMinute.value = n
}
const onHourFocus = () => {
  hourFocused.value = true
  showHourList.value = true
}
const onMinuteFocus = () => {
  minuteFocused.value = true
  showMinuteList.value = true
}
const onHourBlur = () => {
  hourFocused.value = false
  showHourList.value = false
  let n = Number.parseInt(hourDisplay.value) || 12
  n = Math.max(1, Math.min(12, n))
  selectedHour.value = to24(n, ampm.value)
  hourDisplay.value = String(n).padStart(2, '0')
}
const onMinuteBlur = () => {
  minuteFocused.value = false
  showMinuteList.value = false
  selectedMinute.value = Math.max(0, Math.min(59, Number.parseInt(minuteDisplay.value) || 0))
  minuteDisplay.value = String(selectedMinute.value).padStart(2, '0')
}
</script>

<template>
  <div>
    <template v-if="!props.hideTrigger">
      <button
        v-if="props.snooze"
        type="button"
        class="cursor-pointer rounded p-1 text-sm text-gray-400 hover:text-gray-200"
        title="Snooze until..."
        @click.stop="open = !open"
      >
        <Icon name="uil:clock" />
      </button>
      <button
        v-else
        type="button"
        class="cursor-pointer rounded transition-colors"
        :class="[
          props.sm ? 'px-2 py-0.5' : 'p-1.5',
          hasReminder ? (isOverdue ? 'text-red-400' : 'text-yellow-400') : 'text-ink-subtle hover:text-ink-muted',
        ]"
        @click.stop="open = !open"
      >
        <Icon name="uil:bell" :class="props.sm ? 'text-xs' : ''" />
      </button>
    </template>

    <Teleport to="body">
      <div v-if="open" class="fixed inset-0 z-modal flex items-center justify-center bg-scrim" @click.self="open = false">
        <div class="w-72 rounded-lg bg-gray-700 p-4 shadow-xl" @click.stop>
          <p v-if="props.snooze" class="mb-2 text-center text-xs text-ink-subtle lowercase">snooze until</p>

          <!-- Month nav -->
          <div class="mb-3 flex items-center justify-between">
            <button
              type="button"
              class="cursor-pointer p-1 hover:text-white"
              :class="canGoPrev ? 'text-ink-subtle' : 'pointer-events-none text-ink/10'"
              @click="prevMonth"
            >
              <Icon name="uil:angle-left" />
            </button>
            <span class="text-sm text-ink-muted">{{ months[viewMonth] }} {{ viewYear }}</span>
            <button type="button" class="cursor-pointer p-1 text-ink-subtle hover:text-white" @click="nextMonth">
              <Icon name="uil:angle-right" />
            </button>
          </div>

          <!-- Day headers -->
          <div class="mb-1 grid grid-cols-7 text-center text-xs text-ink-subtle">
            <span v-for="d in days" :key="d">{{ d }}</span>
          </div>

          <!-- Days grid -->
          <div class="grid min-h-52.5 grid-cols-7 gap-1 text-center text-sm">
            <span v-for="_ in firstDayOfWeek" :key="'e' + _" />
            <button
              v-for="day in daysInMonth"
              :key="day"
              type="button"
              class="cursor-pointer rounded py-1.5 transition-colors"
              :class="[
                isSelected(day)
                  ? 'bg-blue-500 text-white'
                  : isToday(day)
                    ? 'text-blue-400'
                    : isPast(day)
                      ? 'cursor-not-allowed text-ink/15'
                      : 'text-ink-subtle hover:bg-gray-600',
              ]"
              :disabled="isPast(day)"
              @click="selectDay(day)"
            >
              {{ day }}
            </button>
          </div>

          <!-- Time picker -->
          <div class="mt-4 flex items-center justify-center gap-1">
            <div class="relative">
              <input
                v-model="hourDisplay"
                type="text"
                inputmode="numeric"
                maxlength="2"
                class="w-12 rounded bg-gray-600 px-2 py-1.5 text-center text-sm text-white focus-ring-inset"
                @focus="onHourFocus"
                @blur="onHourBlur"
                @input="onHourInput"
              >
              <div v-if="showHourList" class="absolute left-0 z-10 mt-1 max-h-32 w-12 overflow-y-auto rounded bg-gray-600 py-1 shadow-lg">
                <button
                  v-for="h in 12"
                  :key="h"
                  type="button"
                  class="w-full px-2 py-1 text-center text-sm text-ink-subtle hover:bg-gray-500 hover:text-white"
                  :class="displayHour === h && 'bg-gray-500 text-white'"
                  @mousedown.prevent="selectHour(h)"
                >
                  {{ String(h).padStart(2, '0') }}
                </button>
              </div>
            </div>
            <span class="text-ink-subtle">:</span>
            <div class="relative">
              <input
                v-model="minuteDisplay"
                type="text"
                inputmode="numeric"
                maxlength="2"
                class="w-12 rounded bg-gray-600 px-2 py-1.5 text-center text-sm text-white focus-ring-inset"
                @focus="onMinuteFocus"
                @blur="onMinuteBlur"
                @input="onMinuteInput"
              >
              <div v-if="showMinuteList" class="absolute left-0 z-10 mt-1 max-h-32 w-12 overflow-y-auto rounded bg-gray-600 py-1 shadow-lg">
                <button
                  v-for="m in [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]"
                  :key="m"
                  type="button"
                  class="w-full px-2 py-1 text-center text-sm text-ink-subtle hover:bg-gray-500 hover:text-white"
                  :class="selectedMinute === m && 'bg-gray-500 text-white'"
                  @mousedown.prevent="selectMinute(m)"
                >
                  {{ String(m).padStart(2, '0') }}
                </button>
              </div>
            </div>
            <select v-model="ampm" class="cursor-pointer rounded bg-gray-600 px-2 py-1.5 text-sm text-white focus-ring-inset">
              <option value="AM">AM</option>
              <option value="PM">PM</option>
            </select>
          </div>

          <!-- Recurrence -->
          <div v-if="!props.snooze" class="mt-3 flex justify-center">
            <div class="flex w-full max-w-46 items-center justify-between">
              <span class="ml-1 text-xs text-ink-subtle">repeat</span>
              <div class="relative mr-1">
                <button
                  type="button"
                  class="min-w-24 cursor-pointer rounded bg-gray-600 px-2 py-1.5 text-left text-sm text-white focus-ring-inset"
                  @click="showRecurrenceList = !showRecurrenceList"
                >
                  {{ recurrence === 'none' ? 'off' : recurrence }}
                </button>
                <div v-if="showRecurrenceList" class="absolute right-0 z-10 mt-1 w-24 rounded bg-gray-600 py-1 shadow-lg">
                  <button
                    v-for="opt in ['none', 'daily', 'weekly', 'monthly'] as const"
                    :key="opt"
                    type="button"
                    class="w-full px-2 py-1 text-left text-sm text-ink-subtle hover:bg-gray-500 hover:text-white"
                    :class="recurrence === opt && 'bg-gray-500 text-white'"
                    @mousedown.prevent="recurrence = opt; showRecurrenceList = false"
                  >
                    {{ opt === 'none' ? 'off' : opt }}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Actions -->
          <div class="mt-4 flex justify-between">
            <button
              v-if="hasReminder && !props.snooze"
              type="button"
              class="cursor-pointer text-xs text-red-400 hover:text-red-300"
              @click="clear"
            >
              clear
            </button>
            <button
              v-else-if="props.snooze"
              type="button"
              class="cursor-pointer text-xs text-ink-subtle hover:text-white"
              @click="open = false"
            >
              cancel
            </button>
            <span v-else />
            <button
              type="button"
              class="cursor-pointer rounded bg-gray-600 px-4 py-1.5 text-xs text-white hover:bg-gray-500"
              :class="!canConfirm && 'pointer-events-none opacity-30'"
              @click="confirm"
            >
              {{ props.snooze ? 'snooze' : 'set' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
