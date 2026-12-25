<!--
  LandingPage: the logged-out home (rendered by pages/index.vue when there is no session).
  Nav (wordmark, faq, log in), one value line, one primary CTA, a static mock of the board and the
  "write / record / remember" rows. The mock is plain markup styled like the real cards
  (utils/noteColors via useNoteColors), so it never depends on TodoCard.
-->
<template>
  <div class="flex min-h-dvh flex-col bg-bg text-ink">
    <nav class="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4 sm:px-6" aria-label="main">
      <NuxtLink to="/" class="rounded-sm focus-ring">
        <AppLogo variant="wordmark" :size="22" />
      </NuxtLink>
      <div class="flex items-center gap-5 text-body">
        <NuxtLink to="/faq" class="rounded-sm text-ink-muted hover:text-ink focus-ring">faq</NuxtLink>
        <NuxtLink to="/auth/login" class="rounded-sm text-ink hover:underline underline-offset-2 focus-ring">log in</NuxtLink>
      </div>
    </nav>

    <main class="flex-1">
      <section class="mx-auto max-w-xl px-5 pt-14 text-center sm:pt-20">
        <h1 class="text-[1.75rem] leading-tight font-bold lowercase sm:text-display">notes, simplified.</h1>
        <p class="mx-auto mt-4 max-w-md text-body text-ink-muted sm:text-title">
          a minimalist space for your notes and recordings. built to keep you focused.
        </p>
        <AppButton to="/auth/register" variant="primary" size="lg" class="mt-8 px-8">get started</AppButton>
      </section>

      <!-- static board mock -->
      <section class="mx-auto mt-14 max-w-4xl px-4 sm:mt-20 sm:px-6">
        <div
          role="img"
          aria-label="a board of notes: a grocery checklist, a trip plan, a reminder for today at 15:00, a voice note and a reading list"
          class="overflow-hidden rounded-lg border border-line bg-bg shadow-lg"
        >
          <div class="flex items-center gap-3 border-b border-line px-4 py-3 text-ink-subtle">
            <Icon name="uil:bars" class="text-lg" />
            <span class="text-title font-bold text-ink">notes</span>
            <Icon name="uil:search" class="ml-auto text-base" />
          </div>
          <div class="columns-2 gap-3 p-3 sm:columns-3 sm:gap-4 sm:p-5">
            <article :class="card('yellow')">
              <p class="text-title font-bold">Groceries</p>
              <ul class="mt-2 space-y-1.5">
                <li v-for="item in groceries" :key="item.text" class="flex items-center gap-2" :class="item.done && 'text-ink-subtle line-through'">
                  <span
                    class="flex size-3.5 shrink-0 items-center justify-center rounded-sm border"
                    :class="item.done ? 'border-ink-subtle bg-ink-subtle text-bg' : 'border-ink-subtle'"
                  >
                    <Icon v-if="item.done" name="uil:check" class="text-[0.625rem]" />
                  </span>
                  {{ item.text }}
                </li>
              </ul>
            </article>

            <article :class="card('default')">
              <p class="text-title font-bold">Trip to Kyoto</p>
              <p class="mt-2 text-ink-muted">Book the ryokan in Gion. Fushimi Inari early, before the crowds.</p>
              <div class="mt-3 flex items-center gap-2 rounded-md border border-line px-2 py-1.5 text-meta text-ink-subtle">
                <Icon name="uil:link" class="shrink-0" />
                <span class="truncate">japan-guide.com · kyoto</span>
              </div>
            </article>

            <article :class="card('green')">
              <p class="text-title font-bold">Call dentist</p>
              <p class="mt-2 flex items-center gap-1.5 text-meta text-ink-subtle">
                <Icon name="uil:bell" class="text-warning" />
                today 15:00
              </p>
            </article>

            <article :class="card('purple')">
              <p class="text-title font-bold">Song idea</p>
              <div class="mt-3 flex items-center gap-2">
                <Icon name="uil:play" class="text-sm text-ink-subtle" />
                <span class="relative h-1 flex-1 rounded-full bg-ink/10">
                  <span class="absolute inset-y-0 left-0 w-1/4 rounded-full bg-accent" />
                </span>
                <span class="text-meta text-ink-subtle">0:12</span>
              </div>
            </article>

            <article :class="card('default')" class="max-sm:hidden">
              <p class="text-title font-bold">Reading list</p>
              <ul class="mt-2 list-disc space-y-1 pl-4 text-ink-muted">
                <li>The Pragmatic Programmer</li>
                <li>Piranesi</li>
                <li>Four Thousand Weeks</li>
              </ul>
            </article>

            <article :class="card('red')">
              <p class="text-title font-bold">Q1 planning</p>
              <p class="mt-2 text-ink-muted">Ship the android widget. Fewer meetings on fridays.</p>
            </article>
          </div>
        </div>
      </section>

      <section class="mx-auto mt-14 max-w-xl px-5 sm:mt-20" aria-label="features">
        <dl class="space-y-4 text-body">
          <div v-for="row in rows" :key="row.term" class="grid grid-cols-[5.5rem_1fr] gap-x-4 sm:grid-cols-[7rem_1fr]">
            <dt class="font-bold">{{ row.term }}</dt>
            <dd class="text-ink-muted">{{ row.text }}</dd>
          </div>
        </dl>
        <p class="mt-10 text-center text-body text-ink-subtle">
          questions?
          <NuxtLink to="/faq" class="rounded-sm text-ink underline-offset-2 hover:underline focus-ring">read the faq</NuxtLink>
        </p>
      </section>
    </main>

    <footer class="mt-16 pb-6 text-center text-meta text-ink-subtle">built by evrouin</footer>
  </div>
</template>

<script setup lang="ts">
import type { NoteColor } from '~/types/todo'

const colors = useNoteColors()

const card = (color: NoteColor) => [
  'mb-3 sm:mb-4 break-inside-avoid rounded-lg p-4 sm:p-5 text-body text-ink shadow-md',
  colors.value[color].bg,
]

const groceries = [
  { text: 'oat milk', done: true },
  { text: 'eggs', done: false },
  { text: 'basil', done: false },
  { text: 'coffee beans', done: false },
]

const rows = [
  { term: 'write', text: 'rich text, task lists, links that preview themselves.' },
  { term: 'record', text: 'voice notes inside any note.' },
  { term: 'remember', text: 'reminders with snooze, on the web and android.' },
]
</script>
