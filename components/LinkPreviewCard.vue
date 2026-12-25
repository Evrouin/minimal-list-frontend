<script setup lang="ts">
/**
 * LinkPreviewCard: a link with its preview image, title, description and domain.
 * Props: preview, removable? (default false: shows a remove button, for editors only)
 * Emits: remove
 */
import type { LinkPreview } from '~/types/todo'

defineProps<{ preview: LinkPreview; removable?: boolean }>()
const emit = defineEmits<{ remove: [] }>()
</script>

<template>
  <div class="group/link relative">
    <a
      :href="preview.url"
      target="_blank"
      rel="noopener noreferrer"
      class="flex gap-3 rounded-lg bg-ink/5 p-2 transition-colors hover:bg-ink/10 focus-ring"
      :class="removable && 'pr-9'"
      @click.stop
    >
      <img
        v-if="preview.image"
        alt=""
        :src="preview.image"
        loading="lazy"
        decoding="async"
        class="h-14 w-14 shrink-0 rounded-sm object-cover"
        @error="($event.target as HTMLImageElement).style.display = 'none'"
      >
      <div v-else class="flex h-14 w-14 shrink-0 items-center justify-center rounded-sm bg-ink/10">
        <Icon name="uil:link" class="text-lg text-ink-faint" />
      </div>
      <div class="min-w-0 flex-1 overflow-hidden">
        <p class="truncate text-xs font-medium text-ink">{{ preview.title || preview.domain }}</p>
        <p v-if="preview.description" class="line-clamp-2 text-xs leading-snug text-ink-subtle">{{ preview.description }}</p>
        <p class="mt-0.5 text-xs text-ink-subtle">{{ preview.domain }}</p>
      </div>
    </a>
    <button
      v-if="removable"
      type="button"
      class="absolute top-1 right-1 grid size-7 cursor-pointer place-items-center rounded-md text-sm text-ink-subtle transition-colors hover:bg-ink/10 hover:text-ink focus-ring"
      aria-label="remove link preview"
      title="remove link preview"
      @click.stop="emit('remove')"
    >
      <Icon name="uil:times" />
    </button>
  </div>
</template>
