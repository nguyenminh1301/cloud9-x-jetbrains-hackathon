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
