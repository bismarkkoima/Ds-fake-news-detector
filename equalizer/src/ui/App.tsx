import { useEffect, useRef, useState } from 'react'
import { readMeter } from '../audio/meter'
import { audio, useAudioEngine } from '../audio/useAudioEngine'
import { SKINS, allPresets, settings, stepPreset, useSettings, type Skin } from '../store'
import { Curve } from './Curve'
import { DeckView } from './DeckView'
import { Icon, type IconName } from './Icon'
import { Enhance, OtherApps, Presets, Queue } from './panels'

type Tab = 'equalizer' | 'enhance' | 'presets' | 'queue'
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'equalizer', label: 'Equalizer', icon: 'equalizer' },
  { id: 'enhance', label: 'Enhance', icon: 'surround_sound' },
  { id: 'presets', label: 'Presets', icon: 'library_music' },
  { id: 'queue', label: 'Queue', icon: 'queue_music' },
]
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

function Ambient() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let last = -1
    const f = (t: number) => {
      raf = requestAnimationFrame(f)
      const b = Math.round(readMeter(t).bass * 100) / 100
      if (b !== last) ref.current!.style.setProperty('--bass', String((last = b)))
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <div className="ambient" ref={ref} aria-hidden="true"><i /><i /><i /></div>
}

export function App() {
  const s = useSettings()
  const a = useAudioEngine()
  const [tab, setTab] = useState<Tab>('equalizer')
  const [skins, setSkins] = useState(false)
  const [drop, setDrop] = useState(false)
  const preset = allPresets(s).find((p) => p.id === s.presetId)
  const track = a.queue[a.index]

  useEffect(() => {
    const idle = setTimeout(audio.prepare, 900)
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || t.matches('input:not([type=range]):not([type=checkbox])')) return
      const k = e.key.toLowerCase()
      if (k === ' ') {
        // A focused button or switch reached by keyboard keeps its own Space.
        if (t.matches('button:focus-visible, input[type=checkbox]:focus-visible')) return
        e.preventDefault()
        audio.toggle()
      } else if (k === 'm') settings.set({ muted: !settings.get().muted })
      else if (k === 'b') settings.set({ on: !settings.get().on })
      else if (k === 'escape') setSkins(false)
    }
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      setDrop(true)
    }
    const leave = (e: DragEvent) => !e.relatedTarget && setDrop(false)
    const dropped = (e: DragEvent) => {
      e.preventDefault()
      setDrop(false)
      audio.add(e.dataTransfer?.files ?? [])
    }
    addEventListener('keydown', key)
    addEventListener('dragover', over)
    addEventListener('dragleave', leave)
    addEventListener('drop', dropped)
    return () => {
      clearTimeout(idle)
      removeEventListener('keydown', key)
      removeEventListener('dragover', over)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', dropped)
    }
  }, [])

  const openPresets = () => {
    setTab('presets')
    requestAnimationFrame(() => document.getElementById('preset-search')?.focus({ preventScroll: matchMedia('(min-width:1080px)').matches }))
  }

  return (
    <div className="app" data-tab={tab} style={{ '--accent': SKINS[s.skin].accent, '--deep': SKINS[s.skin].deep } as React.CSSProperties}>
      <Ambient />
      <header className="top">
        <h1>Liquid Glass Equalizer</h1>
        <nav aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.id} aria-current={tab === t.id ? 'page' : undefined} onClick={() => { setTab(t.id); scrollTo(0, 0) }}>
              <Icon name={t.icon} fill={tab === t.id} />{t.label}
            </button>
          ))}
        </nav>
        <label className="power" title="Bypass (B)">
          <Icon name="power_settings_new" size={20} />
          <span className="sr">Equalizer on</span>
          <input id="power" type="checkbox" role="switch" checked={s.on} onChange={(e) => settings.set({ on: e.target.checked })} />
        </label>
        <div className="skins">
          <button className="round" aria-label="Change color" aria-expanded={skins} onClick={() => setSkins(!skins)}><Icon name="checkroom" fill /></button>
          {skins && (
            <div className="card pop">
              {(Object.keys(SKINS) as Skin[]).map((k) => (
                <button key={k} aria-pressed={s.skin === k} onClick={() => { settings.set({ skin: k }); setSkins(false) }}>
                  <i style={{ background: `linear-gradient(135deg, ${SKINS[k].accent}, ${SKINS[k].deep})` }} />{SKINS[k].name}
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main>
        <div className="col-main">
          <div className="pane-equalizer">
            <DeckView
              head={
                <>
                  <h2>Equalizer</h2>
                  <div className="picker">
                    <button aria-label="Previous preset" onClick={() => stepPreset(-1)}><Icon name="chevron_left" /></button>
                    <button className="current" onClick={openPresets} aria-label={`Preset: ${preset?.name ?? 'Custom'}. Choose another`}>
                      <Icon name={preset?.icon ?? 'tune'} fill size={20} /><span>{preset?.name ?? 'Custom'}</span>
                    </button>
                    <button aria-label="Next preset" onClick={() => stepPreset(1)}><Icon name="chevron_right" /></button>
                  </div>
                </>
              }
            />
            <OtherApps nudge />
            <Curve />
          </div>
          <div className="pane-enhance"><Enhance /></div>
        </div>
        <div className="col-side">
          <div className="pane-presets"><Presets /></div>
          <div className="pane-queue"><Queue /></div>
        </div>
      </main>

      <footer className="card player">
        {a.error && <p role="alert">{a.error}</p>}
        <input
          id="seek" className="seek" type="range" aria-label="Position" min={0} max={a.duration || 1} step={0.1} value={a.time}
          disabled={!a.duration || a.mic} aria-valuetext={clock(a.time)}
          style={{ '--a': '0%', '--b': `${a.duration ? (a.time / a.duration) * 100 : 0}%` } as React.CSSProperties}
          onChange={(e) => a.seek(+e.target.value)}
        />
        <button className="title" onClick={() => setTab('queue')}>
          <b>{a.mic ? 'Listening to the microphone' : track.title}</b>
          <small className="num">{a.loading ? 'Loading…' : a.mic ? 'Visualizer only' : `${clock(a.time)} / ${clock(a.duration)}`}</small>
        </button>
        <div className="transport">
          <button className="round" aria-label="Previous" onClick={() => a.go(-1)}><Icon name="skip_previous" fill /></button>
          <button className="play" aria-label={a.playing ? 'Pause' : 'Play'} aria-busy={a.loading} onClick={() => a.toggle()}>
            <Icon name={a.playing ? 'pause' : 'play_arrow'} fill size={32} />
          </button>
          <button className="round" aria-label="Next" onClick={() => a.go(1)}><Icon name="skip_next" fill /></button>
        </div>
        <div className="extra">
          <button className="round" aria-label="Repeat queue" aria-pressed={s.loop} onClick={() => settings.set({ loop: !s.loop })}><Icon name="repeat" /></button>
          <button className="round" aria-label="Mute (M)" aria-pressed={s.muted} onClick={() => settings.set({ muted: !s.muted })}>
            <Icon name={s.muted ? 'volume_off' : 'volume_up'} fill />
          </button>
          <input id="volume" type="range" aria-label="Volume" min={0} max={1} step={0.01} value={s.volume}
            style={{ '--a': '0%', '--b': `${s.volume * 100}%` } as React.CSSProperties}
            onChange={(e) => settings.set({ volume: +e.target.value, muted: false })} />
        </div>
      </footer>
      {drop && <div className="drop"><Icon name="upload_file" size={56} /><b>Drop songs to play them</b></div>}
    </div>
  )
}
