import { ref } from 'vue'
import { useTodoStore } from '~/stores/todos'

interface UseBulkActionsOptions {
  exitMultiSelect: () => void
  tap: () => void
  showToast: (msg: string, onCommit: () => void, onUndo: () => void) => void
  /** Error toast; optional so older callers keep working. */
  notify?: (msg: string, duration?: number, kind?: 'info' | 'error') => void
}

const plural = (count: number) => `${count} note${count === 1 ? '' : 's'}`

export function useBulkActions(options: UseBulkActionsOptions) {
  const { exitMultiSelect, tap, showToast } = options
  const todoStore = useTodoStore()

  const showBulkDeleteDialog = ref(false)
  const bulkDeleteIds = ref<string[]>([])

  const requestBulkDelete = (selectedIds: string[]) => {
    bulkDeleteIds.value = [...selectedIds]
    showBulkDeleteDialog.value = true
  }

  const confirmBulkDelete = () => {
    showBulkDeleteDialog.value = false
    const ids = bulkDeleteIds.value
    const count = ids.length
    const permanent = ids.every((id) => todoStore.todos.find((t) => t.uuid === id)?.deleted)
    exitMultiSelect()
    tap()
    const snapshot = todoStore.bulkDelete(ids)
    bulkDeleteIds.value = []
    showToast(
      permanent ? `${plural(count)} deleted forever` : `${plural(count)} moved to trash`,
      () => todoStore.bulkDeleteCommit(ids),
      () => todoStore.bulkDeleteRollback(snapshot),
    )
  }

  const bulkRestoreSelected = (selectedIds: string[]) => {
    const ids = [...selectedIds]
    const count = ids.length
    exitMultiSelect()
    tap()
    const snapshot = todoStore.bulkRestore(ids)
    showToast(
      `${plural(count)} restored`,
      () => todoStore.bulkRestoreCommit(ids),
      () => todoStore.bulkRestoreRollback(snapshot),
    )
  }

  const bulkPinSelected = (selectedIds: string[], pinned: boolean) => {
    const ids = [...selectedIds]
    const count = ids.length
    exitMultiSelect()
    tap()
    const snapshot = todoStore.bulkPin(ids, pinned)
    showToast(
      `${plural(count)} ${pinned ? 'pinned' : 'unpinned'}`,
      () => todoStore.bulkPinCommit(ids, pinned),
      () => todoStore.bulkPinRollback(snapshot),
    )
  }

  /** Archives every selected note; undo unarchives the ones that were archived. */
  const bulkArchiveSelected = async (selectedIds: string[]) => {
    const ids = [...selectedIds]
    exitMultiSelect()
    tap()
    const results = await Promise.allSettled(ids.map((id) => todoStore.archiveNote(id)))
    const archived = ids
      .map((id, i) => ({ id, result: results[i]! }))
      .filter((r) => r.result.status === 'fulfilled')
      .map((r) => ({ id: r.id, removed: (r.result as PromiseFulfilledResult<Awaited<ReturnType<typeof todoStore.archiveNote>>>).value }))
    const failed = ids.length - archived.length
    if (archived.length) {
      showToast(
        `${plural(archived.length)} archived`,
        () => {},
        () => {
          for (const { id, removed } of archived) todoStore.unarchiveNote(id, removed ?? undefined).catch(() => options.notify?.('failed to unarchive note', 3000, 'error'))
        },
      )
    }
    if (failed) options.notify?.(`failed to archive ${plural(failed)}`, 3000, 'error')
  }

  const bulkUnarchiveSelected = async (selectedIds: string[]) => {
    const ids = [...selectedIds]
    exitMultiSelect()
    tap()
    const results = await Promise.allSettled(ids.map((id) => todoStore.unarchiveNote(id)))
    const failed = results.filter((r) => r.status === 'rejected').length
    if (failed) options.notify?.(`failed to unarchive ${plural(failed)}`, 3000, 'error')
  }

  return {
    bulkArchiveSelected,
    bulkUnarchiveSelected,
    showBulkDeleteDialog,
    bulkDeleteIds,
    requestBulkDelete,
    confirmBulkDelete,
    bulkRestoreSelected,
    bulkPinSelected,
  }
}
