import type { IconName } from '../ui/Icon'

export const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const
export const MAX_DB = 12
export const bandLabel = (hz: number) => (hz >= 1000 ? `${hz / 1000}k` : `${hz}`)

export interface Preset {
  id: string
  name: string
  icon: IconName
  gains: number[]
}

const p = (id: string, name: string, icon: IconName, ...gains: number[]): Preset => ({ id, name, icon, gains })

export const PRESETS: Preset[] = [
  p('flat', 'Flat (Reference)', 'horizontal_rule', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
  p('bass-boost', 'Bass Boost', 'speaker', 8, 7, 5, 2, 0, 0, 0, 1, 1, 1),
  p('deep-sub', 'Deep Sub-Bass', 'graphic_eq', 10, 8, 4, 1, -1, -1, 0, 1, 2, 2),
  p('classical', 'Classical', 'piano', 4, 3, 2, 1, -1, -1, 0, 2, 3, 4),
  p('pop', 'Pop', 'music_note', 1, 2, 3, 1, -1, -1, 1, 3, 3, 2),
  p('rock', 'Rock', 'electric_bolt', 5, 4, 2, -1, -2, -1, 2, 4, 5, 5),
  p('hip-hop', 'Hip-Hop / Rap', 'headphones', 7, 6, 3, 1, -1, 0, 1, 3, 4, 3),
  p('edm', 'Electronic / EDM', 'bolt', 6, 5, 2, 0, -2, 0, 2, 4, 6, 5),
  p('jazz', 'Jazz', 'nightlife', 3, 2, 1, 2, -1, -1, 0, 2, 3, 3),
  p('acoustic', 'Acoustic', 'queue_music', 3, 2, 1, 0, 1, 1, 2, 3, 3, 2),
  p('rnb', 'R&B / Soul', 'favorite', 5, 4, 2, 1, -1, 0, 2, 3, 3, 2),
  p('reggae', 'Reggae / Dub', 'waves', 6, 6, 4, 0, -1, 1, 2, 2, 3, 2),
  p('metal', 'Metal', 'whatshot', 5, 4, 1, -2, -3, -1, 2, 4, 5, 6),
  p('vocal', 'Vocal Boost', 'record_voice_over', -2, -2, -1, 1, 3, 4, 4, 3, 1, 0),
  p('treble', 'Treble Boost', 'high_quality', 0, 0, 0, 0, 0, 1, 3, 5, 7, 8),
  p('podcast', 'Podcast / Speech', 'mic', -4, -3, -1, 2, 4, 4, 3, 2, 0, -1),
  p('lofi', 'Lo-Fi Chill', 'local_cafe', 3, 4, 2, 1, 0, -1, -2, -3, -4, -5),
  p('club', 'Club / Dance', 'disc_full', 6, 5, 3, 1, 0, 1, 3, 4, 4, 3),
  p('latin', 'Latin / Afrobeat', 'celebration', 4, 3, 2, 0, -1, 1, 2, 3, 4, 3),
  p('live', 'Live Concert', 'stadium', 4, 3, 2, 0, 1, 2, 3, 4, 4, 3),
  p('late-night', 'Late Night', 'bedtime', 3, 2, 1, 1, 0, -1, -2, -2, -3, -3),
  p('cinema', 'Movie / Cinema', 'movie', 5, 4, 2, 0, 0, 2, 3, 3, 4, 3),
  p('gaming', 'Gaming (Footsteps)', 'sports_esports', 2, 1, 0, -1, 0, 2, 4, 5, 4, 2),
  p('studio', 'Studio Monitor', 'tune', 0, 0, 0, 0, 0, 1, 1, 1, 1, 0),
]
