<script setup lang="ts">
import { useAuthStore } from '~/stores/auth'

definePageMeta({ layout: false })
useHead({ title: 'faq · minimal list' })

const authStore = useAuthStore()

type Faq = { id: string; q: string; a: string[]; link?: { text: string; to: string } }

const faqs: Faq[] = [
  {
    id: 'free',
    q: 'is minimal list free?',
    a: ['yes. no subscription, no ads, no paid tier. you need a free account to save notes.'],
    link: { text: 'create an account', to: '/auth/register' },
  },
  {
    id: 'notes',
    q: 'what can a note hold?',
    a: [
      'a title and rich text: bold, italic, strikethrough, bullet and numbered lists, and checklists. you can add one image, one voice recording and a color.',
      'paste a link and the note shows a preview of the page. pin a note to keep it at the top.',
    ],
  },
  {
    id: 'folders',
    q: 'how do folders work?',
    a: [
      'every account has three folders: notes, tasks and reminders. you can add up to 20 of your own, rename them and drag them into any order.',
      "archive a note or a folder to keep it out of sight without deleting it. archived notes live in archive in the sidebar.",
    ],
  },
  {
    id: 'tasks',
    q: 'how do tasks work?',
    a: [
      'notes in the tasks folder get a complete button. a task completes on its own when every checklist item is checked, and you can hide completed tasks.',
    ],
  },
  {
    id: 'reminders',
    q: 'how do reminders work?',
    a: [
      'set a date and time with the bell in the editor, and repeat it daily, weekly or monthly if you like. the reminders folder lists everything by due time, overdue first.',
      "when a reminder is due you can snooze it for 15 minutes, an hour, until tomorrow, or to a time you pick, or mark it done. on android you get a notification with snooze and done. on the web, allow notifications and keep a tab open.",
    ],
  },
  {
    id: 'search',
    q: 'can i search my notes?',
    a: [
      'yes. open search at the top of the page and type at least two characters. it matches titles and note text across all your folders. turn on "include archived" to search archived notes too.',
    ],
  },
  {
    id: 'trash',
    q: 'what happens when i delete a note?',
    a: [
      'it moves to trash. notes stay there until you delete them forever or empty the trash; nothing is removed automatically. you can restore a note from trash at any time.',
    ],
  },
  {
    id: 'offline',
    q: 'does it work offline?',
    a: [
      "notes need a connection. when you're offline a banner tells you, and note changes won't sync until you're back online.",
      'folders are the exception: folders you create or rename offline show up right away and sync on their own when the connection returns.',
    ],
  },
  {
    id: 'android',
    q: 'is there an android app?',
    a: [
      'yes. it has the same notes plus native reminder notifications, haptics and google sign-in.',
      'you can turn on biometric unlock in settings. when your session needs to be unlocked again, the app asks for your fingerprint or face instead of your password.',
    ],
  },
  {
    id: 'privacy',
    q: 'who can see my notes?',
    a: [
      "only you. notes are private to your account and can't be shared. we don't sell or share your data. notes are stored on our servers, and images and recordings may be served through a content delivery network so they load faster.",
    ],
  },
  {
    id: 'export',
    q: 'can i export my notes?',
    a: ['yes. settings → data → export downloads your notes as a json file.'],
    link: { text: 'open settings', to: '/auth/profile' },
  },
  {
    id: 'account',
    q: 'how do i deactivate or delete my account?',
    a: [
      'both are in settings → danger zone. deactivate hides your account and keeps your notes; the email we send has a link to reactivate it.',
      'delete account schedules permanent deletion in 30 days. until then your notes are kept and the email has a link to cancel. after 30 days your notes, images, recordings and personal data are deleted for good.',
    ],
  },
  {
    id: 'locked',
    q: "i can't log in. what now?",
    a: [
      'forgot your password? use "forgot password?" on the log in page and we\'ll email you a reset link.',
      "after several failed attempts an account is locked for your security. we email an unlock link right away; open it and log in again.",
    ],
    link: { text: 'reset your password', to: '/auth/forgot-password' },
  },
]

const open = ref<string | null>(null)

const onToggle = (id: string, e: Event) => {
  const isOpen = (e.target as HTMLDetailsElement).open
  if (isOpen) history.replaceState(history.state, '', `#${id}`)
  else if (location.hash === `#${id}`) history.replaceState(history.state, '', location.pathname)
}

onMounted(() => {
  const id = decodeURIComponent(location.hash.slice(1))
  if (!faqs.some((f) => f.id === id)) return
  open.value = id
  nextTick(() => document.getElementById(id)?.scrollIntoView({ block: 'start' }))
})
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-bg text-ink">
    <nav class="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4 sm:px-6" aria-label="main">
      <NuxtLink to="/" class="rounded-sm focus-ring">
        <AppLogo variant="wordmark" :size="22" />
      </NuxtLink>
      <NuxtLink v-if="authStore.isAuthenticated" to="/" class="rounded-sm text-body text-ink underline-offset-2 hover:underline focus-ring">
        go to notes
      </NuxtLink>
      <NuxtLink v-else to="/auth/login" class="rounded-sm text-body text-ink underline-offset-2 hover:underline focus-ring">log in</NuxtLink>
    </nav>

    <main class="mx-auto w-full max-w-160 flex-1 px-5 pt-10 pb-16 sm:pt-16">
      <h1 class="text-[1.75rem] leading-tight font-bold lowercase sm:text-display">questions</h1>
      <p class="mt-3 text-body text-ink-muted">short answers about minimal list. tap a question to open it.</p>

      <div class="mt-10 border-t border-line">
        <details
          v-for="item in faqs"
          :id="item.id"
          :key="item.id"
          :open="open === item.id"
          class="group scroll-mt-6 border-b border-line"
          @toggle="onToggle(item.id, $event)"
        >
          <summary
            class="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-title font-bold focus-ring-inset [&::-webkit-details-marker]:hidden"
          >
            {{ item.q }}
            <Icon name="uil:angle-down" class="shrink-0 text-lg text-ink-subtle transition-transform duration-fast group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div class="space-y-3 pb-5 text-body text-ink-muted">
            <p v-for="(p, i) in item.a" :key="i">{{ p }}</p>
            <NuxtLink v-if="item.link" :to="item.link.to" class="inline-block rounded-sm text-ink underline underline-offset-2 focus-ring">
              {{ item.link.text }}
            </NuxtLink>
          </div>
        </details>
      </div>

      <p class="mt-10 text-body text-ink-subtle">
        new here?
        <NuxtLink to="/auth/register" class="rounded-sm text-ink underline-offset-2 hover:underline focus-ring">create an account</NuxtLink>
      </p>
    </main>

    <footer class="pb-6 text-center text-meta text-ink-subtle">built by evrouin</footer>
  </div>
</template>
