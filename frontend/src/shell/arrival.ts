let pending = false

/**
 * Ask the next page that mounts to move focus to its heading. Used when the control that had focus disappears
 * with the page it was on, so a keyboard user does not land on the document body.
 */
export function focusNextPageHeading() {
  pending = true
}

/** Whether a heading focus was requested; the first caller takes the request. */
export function takeHeadingFocus(): boolean {
  const requested = pending
  pending = false
  return requested
}
