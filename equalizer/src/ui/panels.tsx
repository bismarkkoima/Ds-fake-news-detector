import { useEffect, useRef, useState } from 'react'
import { MAX_DB, type Preset } from '../audio/presets'
import { ROOMS } from '../audio/engine'
import { audio, micAvailable, useAudioEngine } from '../audio/useAudioEngine'
import { METHODS, native } from '../native'
import { allPresets, applyPreset, settings, useSettings } from '../store'
import { db } from './DeckView'
import { Icon, type IconName } from './Icon'

function Row(p: {
  id: string; icon: IconName; label: string; value: number; min?: number; max?: number; step?: number
  text: string; reset?: number; onChange: (v: number) => void
}) {
  const { min = 0, max = 100, reset = 0 } = p
  const at = (v: number) => ((v - min) / (max - min)) * 100
  const [a, b] = [at(min < 0 ? 0 : min), at(p.value)].sort((x, y) => x - y)
  return (
    <div className={`row ${p.value !== reset ? 'active' : ''}`}>
      <Icon name={p.icon} fill={p.value !== reset} />
      <label htmlFor={p.id}>{p.label}</label>
      <output className="num" htmlFor={p.id}>{p.text}</output>
      <input
        id={p.id} type="range" min={min} max={max} step={p.step ?? 1} value={p.value}
        style={{ '--a': `${a}%`, '--b': `${b}%` } as React.CSSProperties}
        onChange={(e) => p.onChange(+e.target.value)} onDoubleClick={() => p.onChange(reset)}
      />
    </div>
  )
}

const pct = (v: number) => (v ? `${v}%` : 'Off')

type Step = 'idle' | 'playing' | 'ask' | 'fail'

/** Finds, by ear, which of Android's methods this phone lets through. Only shown in the Android app. */
export function OtherApps({ nudge = false }: { nudge?: boolean }) {
  const [done, setDone] = useState(() => native?.confirmed() ?? true)
  const [step, setStep] = useState<Step>('idle')
  const [method, setMethod] = useState(0)
  const [note, setNote] = useState('')
  const [hide] = useState(nudge && done)
  useEffect(() => {
    if (step !== 'playing') return
    const t = setTimeout(() => {
      setNote(native!.status())
      setStep('ask')
    }, 5600)
    return () => clearTimeout(t)
  }, [step, method])
  // The card appears on two tabs: keep both telling the same story.
  useEffect(() => {
    const sync = () => setDone(native?.confirmed() ?? true)
    addEventListener('eq-confirm', sync)
    return () => removeEventListener('eq-confirm', sync)
  }, [])
  if (!native || hide) return null

  const run = (m: number) => {
    if (audio.get().playing) audio.toggle()
    settings.set({ on: true })
    setMethod(m)
    setNote('')
    setStep('playing')
    // Let the pause and the switch-on reach the service first.
    setTimeout(() => native!.test(m), 300)
  }
  const confirm = (heard: boolean) => {
    native!.confirm(heard)
    dispatchEvent(new Event('eq-confirm'))
  }
  const finish = () => {
    confirm(true)
    setStep('idle')
  }
  const next = () => (method + 1 < METHODS ? run(method + 1) : (confirm(false), setNote(native!.status()), setStep('fail')))
  return (
    <div className={`scope ${nudge ? 'card' : ''}`} aria-live="polite">
      <Icon name="apps" fill />
      <div>
        <b>{done ? 'Working on your other apps' : 'Use it with your music app'}</b>
        {step === 'idle' && <p>{done
          ? 'Everything you set here also shapes your music app.'
          : 'Play a song in Audiomack or any player, come back here, then start the test.'}</p>}
        {step === 'playing' && <p>Test {method + 1} of {METHODS}. Listen: does the music dip three times?</p>}
        {step === 'ask' && <p>{note || 'Did the music dip and come back three times?'}</p>}
        {step === 'fail' && <p>None of the methods got through. {note} If your player has its own Equalizer button, tap it and choose Liquid Glass EQ.</p>}
      </div>
      <div className="acts">
        {(step === 'idle' || step === 'fail') && (
          <button className="chip on" onClick={() => run(0)}><Icon name="headphones" size={20} />{done || step === 'fail' ? 'Test again' : 'Start the test'}</button>
        )}
        {step === 'ask' && (
          <>
            <button className="chip on" onClick={finish}><Icon name="check" size={20} />Yes, I heard it</button>
            <button className="chip" onClick={next}><Icon name="skip_next" size={20} />No change</button>
            <button className="chip" onClick={() => run(method)}><Icon name="restart_alt" size={20} />Repeat</button>
          </>
        )}
      </div>
    </div>
  )
}

export function Enhance() {
  const s = useSettings()
  const set = settings.set
  return (
    <section className="card enhance" aria-labelledby="enh">
      <h2 id="enh">Enhance</h2>
      <OtherApps />
      <div className="rows">
        <Row id="loudness" icon="compress" label="Loudness" value={s.loudness} text={pct(s.loudness)} onChange={(loudness) => set({ loudness })} />
        <Row id="clarity" icon="voice_selection" label="Vocal clarity" value={s.clarity} text={pct(s.clarity)} onChange={(clarity) => set({ clarity })} />
        <Row id="preamp" icon="volume_up" label="Preamp" min={-MAX_DB} max={MAX_DB} step={0.5} value={s.preamp} text={`${db(s.preamp)} dB`} onChange={(preamp) => set({ preamp })} />
        <Row id="balance" icon="balance" label="Balance" min={-100} value={s.balance}
          text={s.balance ? `${s.balance < 0 ? 'L' : 'R'} ${Math.abs(s.balance)}` : 'Center'} onChange={(balance) => set({ balance })} />
        <div>
          <Row id="reverb" icon="blur_on" label={native ? 'Reverb, in-app music only' : 'Reverb'} value={s.reverb} text={pct(s.reverb)} onChange={(reverb) => set({ reverb })} />
          <div className="seg" role="group" aria-label="Reverb space">
            {ROOMS.map((r) => (
              <button key={r} aria-pressed={s.room === r} onClick={() => set({ room: r, reverb: s.reverb || 30 })}>{r}</button>
            ))}
          </div>
        </div>
        <label className="check">
          <Icon name="wand_stars" fill={s.headroom} />
          <span>Auto headroom<small>Lowers the input as you boost, so it never distorts</small></span>
          <input id="headroom" type="checkbox" role="switch" checked={s.headroom} onChange={(e) => set({ headroom: e.target.checked })} />
        </label>
      </div>
    </section>
  )
}

export function Presets() {
  const s = useSettings()
  const [q, setQ] = useState('')
  const [name, setName] = useState<string | null>(null)
  const find = q.trim().toLowerCase()
  const list = allPresets(s).filter((p) => p.name.toLowerCase().includes(find))
  const isCustom = (p: Preset) => s.custom.some((c) => c.id === p.id)
  return (
    <section className="card presets" aria-labelledby="pre">
      <header>
        <h2 id="pre">Presets</h2>
        <button className="chip" onClick={() => applyPreset(allPresets(s)[0])}><Icon name="restart_alt" size={20} />Reset</button>
        <button className="chip" onClick={() => setName(name === null ? '' : null)} aria-expanded={name !== null}>
          <Icon name="save" size={20} />Save
        </button>
      </header>
      {name !== null && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const n = name.trim()
            if (!n) return
            const p: Preset = { id: `c${Date.now()}`, name: n, icon: 'star', gains: [...s.gains] }
            settings.set({ custom: [...s.custom, p], presetId: p.id })
            setName(null)
          }}
        >
          <input id="preset-name" autoFocus maxLength={28} placeholder="Name this curve" aria-label="Preset name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="chip on"><Icon name="check" size={20} />Save</button>
        </form>
      )}
      <div className="search">
        <Icon name="search" size={20} />
        <input id="preset-search" type="search" placeholder="Search presets" aria-label="Search presets" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="grid-presets">
        {list.map((p) => {
          const on = p.id === s.presetId
          return (
            <div key={p.id} className="cell">
              <button className="preset" aria-pressed={on} onClick={() => applyPreset(p)}>
                <Icon name={p.icon} fill={on} size={26} />
                <span>{p.name}</span>
                <svg viewBox="0 0 90 28" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={p.gains.map((g, i) => `${i * 10},${14 - g * 1.15}`).join(' ')} />
                </svg>
              </button>
              {isCustom(p) && (
                <button className="del" aria-label={`Delete ${p.name}`}
                  onClick={() => settings.set({ custom: s.custom.filter((c) => c.id !== p.id), presetId: on ? null : s.presetId })}>
                  <Icon name="close" size={18} />
                </button>
              )}
            </div>
          )
        })}
        {!list.length && <p className="empty">No preset called “{q}”. Set the faders and save your own.</p>}
      </div>
    </section>
  )
}

export function Queue() {
  const a = useAudioEngine()
  const file = useRef<HTMLInputElement>(null)
  return (
    <section className="card queue" aria-labelledby="que">
      <header>
        <h2 id="que">Queue</h2>
        {micAvailable && !native && (
          <button className="chip" aria-pressed={a.mic} onClick={() => (a.mic ? a.stopMic() : void a.startMic())}>
            <Icon name="mic" fill={a.mic} size={20} />{a.mic ? 'Stop mic' : 'Mic view'}
          </button>
        )}
        <button className="chip on" onClick={() => file.current!.click()}><Icon name="upload_file" size={20} />Add songs</button>
        <input ref={file} id="files" type="file" accept="audio/*,.flac,.ogg,.opus" multiple hidden
          onChange={(e) => {
            a.add(e.target.files ?? [])
            e.target.value = ''
          }} />
      </header>
      <ul>
        {a.queue.map((t, i) => (
          <li key={t.id} className={i === a.index ? 'now' : ''}>
            <button onClick={() => a.pick(i)} aria-label={`Play ${t.title}`}>
              <Icon name={i === a.index && a.playing ? 'graphic_eq' : t.demo ? 'piano' : 'music_note'} fill={i === a.index} />
              <span><b>{t.title}</b><small>{t.artist}</small></span>
            </button>
            {a.queue.length > 1 && (
              <button className="del" aria-label={`Remove ${t.title}`} onClick={() => a.remove(i)}><Icon name="close" size={20} /></button>
            )}
          </li>
        ))}
      </ul>
      <p className="hint">Songs stay on this device. Add them again after you close the {native ? 'player' : 'page'}.</p>
    </section>
  )
}
