<!--
  ReminderList: the reminders folder as a time-ordered list (replaces one masonry per day bucket).

  Groups: overdue · today · tomorrow · this week · later (utils/reminderGroups).
  Row: absolute time · title · first line of the body · actions.
    overdue rows   snooze 15m · 1h · tomorrow · pick… and done
    other rows     pick… (move the reminder) and done
  The row's main button opens the note.

  Props
    todos: Todo[]                notes of the reminders folder (has_reminder)
  Emits
    open [todo]
    snooze [todo, iso]           snooze until iso (the parent calls todoStore.snoozeTodo)
    done [todo]
-->
<script setup lang="ts">
import type { Todo } from '@/types'
import { SNOOZE_OPTIONS, snoozeUntil, type SnoozeOption } from '~/utils/reminders'
import { firstLine, groupReminders } from '~/utils/reminderGroups'

const props = defineProps<{ todos: Todo[] }>()
const emit = defineEmits<{
  open: [todo: Todo]
  snooze: [todo: Todo, iso: string]
  done: [todo: Todo]
}>()

const { now } = useTimeAgo()
const groups = computed(() => groupReminders(props.todos, now.value))

const timeLabel = (at: number) => formatReminderTime(new Date(at).toISOString(), new Date(now.value))
const repeatLabel: Record<string, string> = { daily: 'repeats daily', weekly: 'repeats weekly', monthly: 'repeats monthly' }

const snooze = (todo: Todo, option: SnoozeOption) => emit('snooze', todo, snoozeUntil(option, Date.now(), todo.reminder_at))

const pickFor = ref<Todo | null>(null)
const pickerOpen = computed({
  get: () => !!pickFor.value,
  set: (v: boolean) => {
    if (!v) pickFor.value = null
  },
})
const onPick = (iso: string) => {
  if (pickFor.value) emit('snooze', pickFor.value, iso)
  pickFor.value = null
}

const chipBase =
  'inline-flex h-10 cursor-pointer items-center rounded-md px-2.5 text-meta lowercase transition-colors duration-fast hover:bg-ink/10 focus-ring sm:h-8 sm:px-2'
const chip = `${chipBase} text-ink-muted hover:text-ink`
const doneChip = `${chipBase} text-accent-ink`
</script>

<template>
  <div class="px-[calc(var(--masonry-gap,20px)/2)]">
    <section v-for="group in groups" :key="group.key" class="mb-8">
      <h2 class="mb-1 text-meta text-ink-subtle lowercase" :class="group.key === 'overdue' && 'text-danger-ink'">{{ group.key }}</h2>
      <ul class="divide-y divide-line overflow-hidden rounded-lg bg-surface shadow-md">
        <li
          v-for="row in group.rows"
          :key="row.todo.uuid"
          class="flex flex-col gap-1 px-2 py-2 sm:flex-row sm:items-center sm:gap-3 sm:py-1.5"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 sm:flex-row sm:items-baseline sm:gap-3 text-left transition-colors duration-fast hover:bg-ink/5 focus-ring-inset"
            @click="emit('open', row.todo)"
          >
            <span
              class="shrink-0 text-meta whitespace-nowrap tabular-nums lowercase sm:w-36"
              :class="row.overdue ? 'text-danger-ink' : 'text-ink-subtle'"
            >
              <span class="sr-only">{{ row.overdue ? 'overdue,' : row.snoozed ? 'snoozed until' : 'at' }}</span>
              {{ timeLabel(row.at) }}
            </span>
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-1.5">
                <span class="truncate text-body font-bold text-ink">{{ row.todo.title || 'untitled' }}</span>
                <Icon
                  v-if="row.todo.recurrence_rule && row.todo.recurrence_rule !== 'none'"
                  name="uil:repeat"
                  class="size-3.5 shrink-0 text-ink-subtle"
                  :aria-label="repeatLabel[row.todo.recurrence_rule]"
                />
                <span v-if="row.snoozed" class="shrink-0 text-meta text-ink-subtle lowercase">· snoozed</span>
              </span>
              <span v-if="firstLine(row.todo.body)" class="block truncate text-meta text-ink-subtle">{{ firstLine(row.todo.body) }}</span>
            </span>
          </button>
          <div class="-ml-0.5 flex shrink-0 flex-wrap items-center gap-0.5 sm:ml-0" role="group" :aria-label="`actions for ${row.todo.title || 'note'}`">
            <template v-if="row.overdue">
              <span class="sr-only">snooze</span>
              <button v-for="opt in SNOOZE_OPTIONS" :key="opt.key" type="button" :class="chip" :aria-label="`snooze ${opt.label}`" @click="snooze(row.todo, opt.key)">
                {{ opt.label }}
              </button>
            </template>
            <button type="button" :class="chip" :aria-label="row.overdue ? 'snooze until…' : 'change time'" @click="pickFor = row.todo">pick…</button>
            <button type="button" :class="doneChip" :aria-label="`mark ${row.todo.title || 'note'} done`" @click="emit('done', row.todo)">
              done
            </button>
          </div>
        </li>
      </ul>
    </section>
    <ReminderPicker v-if="pickFor" v-model:open="pickerOpen" snooze hide-trigger @pick="onPick" />
  </div>
</template>
