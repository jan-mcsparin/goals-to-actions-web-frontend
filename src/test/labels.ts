// The form controls in a rendered tree that aren't named by text on screen (#122). The name is
// worked out as a screen reader does: aria-labelledby first, then aria-label, then the <label>.
// So a control needs an aria-labelledby with text, or a <label> and no aria-label over it; an
// aria-label counts only when its name is one the caller lets through, and a placeholder never.
// In a test: expect(unlabelledControls(container)).toEqual([]).
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

export function unlabelledControls(container: HTMLElement, { except = [] }: { except?: string[] } = {}): string[] {
  return [...container.querySelectorAll<Control>('input, select, textarea')]
    .filter((control) => !(control instanceof HTMLInputElement && control.type === 'hidden'))
    .filter((control) => !namedOnScreen(control, except))
    .map(describeControl)
}

function namedOnScreen(control: Control, except: string[]): boolean {
  const labelledBy = control.getAttribute('aria-labelledby')
  if (labelledBy) return hasText(labelledBy.split(/\s+/).map((id) => control.ownerDocument.getElementById(id)?.textContent))
  const ariaLabel = control.getAttribute('aria-label')
  if (ariaLabel !== null) return except.includes(ariaLabel)
  return hasText([...(control.labels ?? [])].map(textOf))
}

function hasText(texts: (string | null | undefined)[]): boolean {
  return texts.some((text) => text?.trim())
}

// A label's text without the control's own (a wrapping label holds its select's options).
function textOf(label: HTMLLabelElement): string {
  const copy = label.cloneNode(true) as HTMLElement
  copy.querySelectorAll('input, select, textarea').forEach((inner) => inner.remove())
  return copy.textContent ?? ''
}

function describeControl(control: Control): string {
  const kind = control instanceof HTMLInputElement && control.type !== 'text' ? `input[${control.type}]` : control.tagName.toLowerCase()
  const name = control.getAttribute('aria-label')
  const placeholder = control.getAttribute('placeholder')
  if (name) return `${kind} "${name}"`
  if (placeholder) return `${kind} (placeholder "${placeholder}")`
  return control.getAttribute('name') ? `${kind} name=${control.getAttribute('name')}` : kind
}
