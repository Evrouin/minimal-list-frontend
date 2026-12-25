<!--
  PasswordRules: live checklist for a new password (utils/password.ts).
  Props
    password: string   the current value
    id?: string        pass it to the field's aria-describedby so screen readers read the rules
  Each rule shows a dot until met, then a check in the success color. Text stays ink-subtle for contrast.
-->
<template>
  <ul :id="id" class="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-meta text-ink-subtle" aria-label="password rules">
    <li v-for="rule in rules" :key="rule.id" class="flex items-center gap-1.5" :data-met="rule.met">
      <span class="inline-flex size-3.5 shrink-0 items-center justify-center" aria-hidden="true">
        <Icon v-if="rule.met" name="uil:check" class="text-sm text-success" />
        <span v-else class="size-1.5 rounded-full bg-ink-faint" />
      </span>
      <span :class="rule.met ? 'text-ink-muted' : ''">{{ rule.label }}</span>
      <span class="sr-only">{{ rule.met ? '(done)' : '(missing)' }}</span>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { checkPassword } from '~/utils/password'

const props = defineProps<{ password: string; id?: string }>()
const rules = computed(() => checkPassword(props.password))
</script>
