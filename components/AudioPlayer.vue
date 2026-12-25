<script setup lang="ts">
/**
 * AudioPlayer: play/pause, seek slider (click, touch, arrow keys ±5s, Home/End) and time.
 * Props: src, removable? (shows a remove button)
 * Emits: remove, audio-interact(active) while the user touches or plays it
 */
const props = defineProps<{ src: string; removable?: boolean }>()
const emit = defineEmits<{ 'remove': []; 'audio-interact': [value: boolean] }>()

const config = useRuntimeConfig()
const cdnUrl = config.public.cdnUrl as string
const fallbackUrl = config.public.cdnFallbackUrl as string
const audioSrc = ref(props.src)

watch(
  () => props.src,
  (v) => {
    audioSrc.value = v
  },
)

const onAudioError = () => {
  if (cdnUrl && fallbackUrl && audioSrc.value.includes(cdnUrl)) {
    audioSrc.value = audioSrc.value.replace(cdnUrl, fallbackUrl)
  }
}

const audio = ref<HTMLAudioElement>()
const playing = ref(false)
const currentTime = ref(0)
const totalDuration = ref(0)

const toggle = async () => {
  if (!audio.value) return
  try {
    if (playing.value) audio.value.pause()
    else await audio.value.play()
  } catch {
    // Source not available — fallback may be loading
  }
}

const onTimeUpdate = () => {
  if (audio.value) currentTime.value = audio.value.currentTime
}
const onLoaded = () => {
  if (audio.value) totalDuration.value = audio.value.duration
}
const onEnded = () => {
  playing.value = false
  emit('audio-interact', false)
  currentTime.value = 0
}

const progress = computed(() => (totalDuration.value ? (currentTime.value / totalDuration.value) * 100 : 0))

const formatTime = (s: number) => {
  if (!s || !Number.isFinite(s)) return '0:00'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

const seekBy = (delta: number) => {
  if (!audio.value || !totalDuration.value) return
  audio.value.currentTime = Math.max(0, Math.min(totalDuration.value, audio.value.currentTime + delta))
  currentTime.value = audio.value.currentTime
}

const onSeekKey = (e: KeyboardEvent) => {
  if (!audio.value || !totalDuration.value) return
  const keys: Record<string, () => void> = {
    ArrowRight: () => seekBy(5),
    ArrowUp: () => seekBy(5),
    ArrowLeft: () => seekBy(-5),
    ArrowDown: () => seekBy(-5),
    Home: () => seekBy(-totalDuration.value),
    End: () => seekBy(totalDuration.value),
  }
  const action = keys[e.key]
  if (!action) return
  e.preventDefault()
  action()
}

const seek = (e: MouseEvent | TouchEvent) => {
  if (!audio.value || !totalDuration.value) return
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const clientX = 'touches' in e ? (e.touches[0]?.clientX ?? (e as unknown as MouseEvent).clientX) : (e as MouseEvent).clientX
  const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width))
  audio.value.currentTime = pct * totalDuration.value
}
</script>

<template>
  <div
    data-audio-player
    class="audio-player flex items-center gap-2"
    @click.stop
    @mouseenter.stop
    @mouseleave.stop
    @touchstart.stop="emit('audio-interact', true)"
    @touchend.stop="!playing && emit('audio-interact', false)"
    @touchmove.stop
  >
    <audio
      ref="audio"
      :src="audioSrc"
      preload="none"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoaded"
      @play="playing = true; emit('audio-interact', true)"
      @pause="playing = false; emit('audio-interact', false)"
      @ended="onEnded"
      @error="onAudioError"
    />
    <button
      type="button"
      class="-ml-1.5 grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-sm text-ink-subtle transition-colors hover:bg-ink/10 hover:text-ink focus-ring"
      :aria-label="playing ? 'pause' : 'play'"
      :title="playing ? 'pause' : 'play'"
      @mousedown.prevent
      @click.stop.prevent="toggle"
    >
      <Icon :name="playing ? 'uil:pause' : 'uil:play'" />
    </button>
    <div
      class="flex flex-1 cursor-pointer items-center gap-2 rounded-sm py-3 focus-ring"
      role="slider"
      tabindex="0"
      aria-label="seek"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="Math.round(progress)"
      :aria-valuetext="`${formatTime(currentTime)} of ${formatTime(totalDuration)}`"
      @click="seek"
      @touchstart.passive="seek"
      @keydown="onSeekKey"
    >
      <div class="relative h-1 flex-1 rounded-full bg-ink/10">
        <div class="absolute top-0 left-0 h-full rounded-full bg-accent" :style="{ width: `${progress}%` }" />
      </div>
    </div>
    <!-- preload="none" (FE-20): the length is known once playback starts loading the file. -->
    <span class="shrink-0 text-xs text-ink-subtle">{{ formatTime(currentTime) }}<template v-if="totalDuration"> / {{ formatTime(totalDuration) }}</template></span>
    <button
      v-if="props.removable"
      type="button"
      class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md text-sm text-danger transition-colors hover:bg-ink/10 focus-ring"
      aria-label="remove recording"
      title="remove recording"
      @mousedown.prevent
      @click="emit('remove')"
    >
      <Icon name="uil:times" />
    </button>
  </div>
</template>
