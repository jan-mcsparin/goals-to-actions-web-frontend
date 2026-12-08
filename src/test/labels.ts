// The form controls in a rendered tree that aren't named by text on screen (#122): each input,
// select and textarea needs a <label> or an aria-labelledby with text. A placeholder or an
// aria-label alone doesn't count, unless its name is one the caller lets through.
// In a test: expect(unlabelledControls(container)).toEqual([]).
export function unlabelledControls(container: HTMLElement, { except = [] }: { except?: string[] } = {}): string[] {
  const controls = container.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input, select, textarea')
  return [...controls]
    .filter((control) => !(control instanceof HTMLInputElement && control.type === 'hidden'))
    .filter((control) => !hasVisibleLabel(control) && !except.includes(control.getAttribute('aria-label') ?? ''))
    .map(describe)
}

function hasVisibleLabel(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): boolean {
  const labels = [...(control.labels ?? [])].map(textOf)
  const labelledBy = (control.getAttribute('aria-labelledby') ?? '')
    .split(/\s+/)
    .map((id) => (id ? control.ownerDocument.getElementById(id)?.textContent : undefined))
  return [...labels, ...labelledBy].some((text) => text?.trim())
}

// A label's text without the control's own (a wrapping label holds its select's options).
function textOf(label: HTMLLabelElement): string {
  const copy = label.cloneNode(true) as HTMLElement
  copy.querySelectorAll('input, select, textarea').forEach((inner) => inner.remove())
  return copy.textContent ?? ''
}

function describe(control: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const kind = control instanceof HTMLInputElement && control.type !== 'text' ? `input[${control.type}]` : control.tagName.toLowerCase()
  const name = control.getAttribute('aria-label')
  const placeholder = control.getAttribute('placeholder')
  if (name) return `${kind} "${name}"`
  if (placeholder) return `${kind} (placeholder "${placeholder}")`
  return control.getAttribute('name') ? `${kind} name=${control.getAttribute('name')}` : kind
}
