import { Globe, House, Info, LayoutPanelLeft, ChartLine, Search, ShieldCheck, type LucideProps } from 'lucide-react'

// Navigation icons come from Lucide: 16px, 2px stroke, currentColor, hidden from assistive technology.
const props = { size: 16, strokeWidth: 2, 'aria-hidden': true } satisfies LucideProps

export const ScoutIcon = () => <Search {...props} />
export const PlanIcon = () => <ChartLine {...props} />
export const MethodIcon = () => <Info {...props} />
export const ShieldIcon = () => <ShieldCheck {...props} size={14} />
export const GlobeIcon = () => <Globe {...props} />
export const BoardIcon = () => <LayoutPanelLeft {...props} />
export const HomeIcon = () => <House {...props} />
export const LogoMark = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <path d="M14 17.5h7M17.5 14v7" />
  </svg>
)
