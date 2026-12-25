<!-- AdminPagination: prev / page of total / next. Hidden when there is one page. -->
<script setup lang="ts">
defineProps<{
  page: number
  totalPages: number
  totalCount: number
  label: string
}>()
const emit = defineEmits<{ 'update:page': [page: number] }>()
</script>

<template>
  <nav v-if="totalPages > 1" class="mt-4 flex items-center justify-between gap-4 pb-4 text-meta sm:pb-0" :aria-label="`${label} pages`">
    <span class="text-ink-subtle">{{ totalCount }} {{ label }}</span>
    <div class="flex items-center gap-2">
      <AppButton variant="ghost" size="sm" :disabled="page === 1" @click="emit('update:page', page - 1)">
        <Icon name="uil:angle-left" aria-hidden="true" /> prev
      </AppButton>
      <span class="text-ink-subtle tabular-nums" aria-current="page">{{ page }} / {{ totalPages }}</span>
      <AppButton variant="ghost" size="sm" :disabled="page === totalPages" @click="emit('update:page', page + 1)">
        next <Icon name="uil:angle-right" aria-hidden="true" />
      </AppButton>
    </div>
  </nav>
</template>
