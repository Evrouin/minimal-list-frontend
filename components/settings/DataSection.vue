<!-- Settings › data: export all notes as JSON. -->
<script setup lang="ts">
const { exportNotes, exporting } = useNotesExport()
const { notify } = useUndoToast()

const onExport = async () => {
  const ok = await exportNotes()
  notify(ok ? 'notes exported' : 'export failed. try again.', 3000, ok ? 'info' : 'error')
}
</script>

<template>
  <SettingsSection title="data">
    <SettingsRow label="export notes" hint="download all your notes as a json file">
      <AppButton size="sm" :loading="exporting" loading-text="exporting…" @click="onExport">
        <Icon name="uil:export" class="text-sm" aria-hidden="true" /> export
      </AppButton>
    </SettingsRow>
  </SettingsSection>
</template>
