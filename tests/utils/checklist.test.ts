import { describe, it, expect } from 'vitest'
import { allTasksChecked } from '~/utils/checklist'

const item = (checked: boolean, text = 'x') =>
  `<li data-checked="${checked}" data-type="taskItem"><label><input type="checkbox"${checked ? ' checked="checked"' : ''}><span></span></label><div><p>${text}</p></div></li>`
const list = (...items: string[]) => `<ul data-type="taskList">${items.join('')}</ul>`

describe('allTasksChecked', () => {
  it('is false for empty or missing html', () => {
    expect(allTasksChecked('')).toBe(false)
    expect(allTasksChecked(null)).toBe(false)
    expect(allTasksChecked(undefined)).toBe(false)
  })

  it('is false without task items', () => {
    expect(allTasksChecked('<ul><li>plain</li></ul><p>text</p>')).toBe(false)
  })

  it('is true when every task item is checked', () => {
    expect(allTasksChecked(list(item(true), item(true)))).toBe(true)
  })

  it('is false when any task item is unchecked', () => {
    expect(allTasksChecked(list(item(true), item(false)))).toBe(false)
  })

  it('ignores plain list items next to task items', () => {
    expect(allTasksChecked(`<ul><li>plain</li></ul>${list(item(true))}`)).toBe(true)
  })

  it('checks nested task items', () => {
    const nested = `<li data-checked="true" data-type="taskItem"><div><p>parent</p>${list(item(false))}</div></li>`
    expect(allTasksChecked(list(nested))).toBe(false)
  })

  it('accepts attributes in any order and quote style', () => {
    expect(allTasksChecked(`<ul data-type="taskList"><li data-type='taskItem' class="a" data-checked='true'><p>x</p></li></ul>`)).toBe(true)
  })
})
