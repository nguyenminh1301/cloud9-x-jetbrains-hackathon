import { createTheme, type MantineColorsTuple } from '@mantine/core'

// Filled buttons use blue shade 7 on dark so white labels keep a contrast of 4.5:1 or more.
// Colours follow the fitcher design system's dark theme (Primer-style neutrals, data-1 and data-3 for the teams).
export const tokens = {
  canvas: '#0a0a0a',
  panel: '#111111',
  boxHeader: '#1b1b1d',
  selected: '#2a2a2e',
  border: '#2e2e33',
  borderMuted: '#232327',
  borderEmphasis: '#75757d',
  text: '#f2f2f3',
  muted: '#a1a1a8',
  track: '#26262a',
  ours: '#4493f8',
  theirs: '#f0883e',
  success: '#3fb950',
  successEdge: '#2ea043',
  danger: '#f85149',
  attention: '#d29922',
  popover: '#161b22',
  popoverText: '#c9c9cf',
} as const

const dark: MantineColorsTuple = [
  '#f2f2f3', tokens.popoverText, '#a1a1a8', '#75757d', '#2e2e33', '#232327', '#1b1b1d', '#111111', '#0a0a0a', '#050505',
]
const blue: MantineColorsTuple = [
  '#e7f1ff', '#cfe2ff', '#9ec5fe', '#6ea8fe', '#4493f8', '#4493f8', '#2f7fe6', '#1f6fd6', '#1a5fb8', '#134a90',
]

export const theme = createTheme({
  colors: { dark, blue },
  primaryColor: 'blue',
  primaryShade: { light: 6, dark: 7 },
  fontFamily: '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif',
  fontFamilyMonospace: 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  defaultRadius: 'sm',
  radius: { xs: '3px', sm: '6px', md: '6px', lg: '12px', xl: '24px' },
  fontSizes: { xs: '12px', sm: '14px', md: '14px', lg: '16px', xl: '20px' },
  lineHeights: { xs: '16px', sm: '20px', md: '20px', lg: '24px', xl: '32px' },
  headings: { fontWeight: '600' },
  cursorType: 'pointer',
  components: {
    // Labels sat flush against their controls; 6px above the control and under a description or error keeps them readable.
    InputWrapper: {
      styles: {
        label: { marginBottom: 6, display: 'inline-block' },
        description: { marginBottom: 6 },
        error: { marginTop: 6 },
      },
    },
  },
})
