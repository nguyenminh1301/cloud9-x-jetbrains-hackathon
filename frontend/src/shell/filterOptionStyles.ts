/** Row styling for checkbox and radio lists in a filter popover: the whole 32px row is the click target. */
export const FILTER_OPTION_STYLES = {
  root: { width: '100%' },
  body: { alignItems: 'center', width: '100%', minHeight: 32 },
  labelWrapper: { flex: 1 },
  label: { display: 'block', width: '100%', lineHeight: '32px', cursor: 'pointer' },
} as const
