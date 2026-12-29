import { ICONS } from './icons'

export type IconName = keyof typeof ICONS

export const Icon = ({ name, fill = false, size = 24 }: { name: IconName; fill?: boolean; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true">
    <path d={ICONS[name][fill ? 1 : 0]} />
  </svg>
)
