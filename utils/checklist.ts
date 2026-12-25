/**
 * True when the HTML has at least one Tiptap task item and every one is checked
 * (`<li data-type="taskItem" data-checked="true">`, nested items included).
 */
export const allTasksChecked = (html: string | null | undefined): boolean => {
  if (!html) return false
  const items = (html.match(/<li\b[^>]*>/gi) ?? []).filter((tag) => /\sdata-type\s*=\s*["']taskItem["']/i.test(tag))
  return items.length > 0 && items.every((tag) => /\sdata-checked\s*=\s*["']true["']/i.test(tag))
}
