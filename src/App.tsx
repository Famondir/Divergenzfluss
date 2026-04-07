import { useEffect, useEffectEvent, useRef, useState } from 'react'
import './index.css'
import {
  allEdges,
  createStep,
  defaultSimulationSettings,
  nodes,
  pentagonDistance,
  type NodeId,
  type SimulationSettings,
  type StepRecord,
} from './simulation'

type Transition = {
  from: NodeId
  to: NodeId
}

type VisitCounter = Record<NodeId, number>

type TraversalSnapshot = {
  currentNode: NodeId
  previousNode: NodeId | null
  history: Transition[]
  visits: VisitCounter
  step: StepRecord
}

type AnimationState = {
  from: NodeId
  to: NodeId
  direction: 'forward' | 'backward'
  durationMs: number
  key: number
}

const AUTO_STEP_DELAY_MS = 260
const AUTO_TRANSITION_DURATION_MS = 240
const MAX_HISTORY = 18
const INITIAL_NODE: NodeId = 0

function createInitialVisits() {
  return nodes.reduce((accumulator, node) => {
    accumulator[node.id] = node.id === INITIAL_NODE ? 1 : 0
    return accumulator
  }, {} as VisitCounter)
}

function createSnapshot(
  currentNode: NodeId,
  previousNode: NodeId | null,
  history: Transition[],
  visits: VisitCounter,
  settings: SimulationSettings,
): TraversalSnapshot {
  return {
    currentNode,
    previousNode,
    history,
    visits,
    step: createStep(currentNode, previousNode, settings),
  }
}

function rebuildSnapshot(snapshot: TraversalSnapshot, settings: SimulationSettings) {
  return createSnapshot(
    snapshot.currentNode,
    snapshot.previousNode,
    snapshot.history,
    snapshot.visits,
    settings,
  )
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`
}

function formatSeconds(value: number) {
  return `${value.toFixed(1)} s`
}

function edgeKey(from: NodeId, to: NodeId) {
  return [from, to].sort((left, right) => left - right).join('-')
}

function escapeCsvValue(value: string | number) {
  const serialized = String(value)
  return `"${serialized.replaceAll('"', '""')}"`
}

function buildHistoryCsv(history: Transition[]) {
  const rows = [
    ['step', 'activeNodeLabel', 'activeNodeId', 'previousNodeLabel', 'previousNodeId'],
    [0, nodes[INITIAL_NODE].label, INITIAL_NODE, '', ''],
  ]

  history.forEach((transition, index) => {
    rows.push([
      index + 1,
      nodes[transition.to].label,
      transition.to,
      nodes[transition.from].label,
      transition.from,
    ])
  })

  return rows
    .map((row) => row.map((value) => escapeCsvValue(value)).join(','))
    .join('\r\n')
}

export default function App() {
  const [settings, setSettings] = useState<SimulationSettings>(defaultSimulationSettings)
  const [manualDurationSeconds, setManualDurationSeconds] = useState(1)
  const [snapshot, setSnapshot] = useState<TraversalSnapshot>(() =>
    createSnapshot(INITIAL_NODE, null, [], createInitialVisits(), defaultSimulationSettings),
  )
  const [pastSnapshots, setPastSnapshots] = useState<TraversalSnapshot[]>([])
  const [futureSnapshots, setFutureSnapshots] = useState<TraversalSnapshot[]>([])
  const [isRunning, setIsRunning] = useState(true)
  const [animation, setAnimation] = useState<AnimationState | null>(null)
  const animationTimerRef = useRef<number | null>(null)

  const playTransition = useEffectEvent(
    (targetSnapshot: TraversalSnapshot, direction: 'forward' | 'backward', durationMs: number) => {
      if (animationTimerRef.current !== null) {
        window.clearTimeout(animationTimerRef.current)
        animationTimerRef.current = null
      }

      if (durationMs <= 0) {
        setAnimation(null)
        setSnapshot(targetSnapshot)
        return
      }

      setAnimation((currentAnimation) => ({
        from: snapshot.currentNode,
        to: targetSnapshot.currentNode,
        direction,
        durationMs,
        key: (currentAnimation?.key ?? 0) + 1,
      }))

      animationTimerRef.current = window.setTimeout(() => {
        setSnapshot(targetSnapshot)
        setAnimation(null)
        animationTimerRef.current = null
      }, durationMs)
    },
  )

  const goForward = useEffectEvent((mode: 'manual' | 'auto') => {
    if (animation !== null) {
      return
    }

    const durationMs = mode === 'manual' ? Math.round(manualDurationSeconds * 1000) : AUTO_TRANSITION_DURATION_MS

    if (futureSnapshots.length > 0) {
      const [nextSnapshot, ...remainingFuture] = futureSnapshots
      setPastSnapshots((currentPast) => [...currentPast, snapshot])
      setFutureSnapshots(remainingFuture)
      playTransition(nextSnapshot, 'forward', durationMs)
      return
    }

    const activeStep = snapshot.step
    const nextHistory = [...snapshot.history, { from: activeStep.from, to: activeStep.to }].slice(-MAX_HISTORY)
    const nextVisits = {
      ...snapshot.visits,
      [activeStep.to]: snapshot.visits[activeStep.to] + 1,
    }

    const nextSnapshot = createSnapshot(activeStep.to, activeStep.from, nextHistory, nextVisits, settings)

    setPastSnapshots((currentPast) => [...currentPast, snapshot])
    setFutureSnapshots([])
    playTransition(nextSnapshot, 'forward', durationMs)
  })

  const goBackward = useEffectEvent(() => {
    if (animation !== null || pastSnapshots.length === 0) {
      return
    }

    const nextPast = pastSnapshots.slice(0, -1)
    const previousSnapshot = pastSnapshots[pastSnapshots.length - 1]

    setPastSnapshots(nextPast)
    setFutureSnapshots((currentFuture) => [snapshot, ...currentFuture])
    playTransition(previousSnapshot, 'backward', Math.round(manualDurationSeconds * 1000))
  })

  const pauseAndGoForward = useEffectEvent(() => {
    setIsRunning(false)
    goForward('manual')
  })

  const pauseAndGoBackward = useEffectEvent(() => {
    setIsRunning(false)
    goBackward()
  })

  const resetTraversal = useEffectEvent(() => {
    if (animationTimerRef.current !== null) {
      window.clearTimeout(animationTimerRef.current)
      animationTimerRef.current = null
    }

    setAnimation(null)
    setSnapshot(createSnapshot(INITIAL_NODE, null, [], createInitialVisits(), settings))
    setPastSnapshots([])
    setFutureSnapshots([])
    setIsRunning(true)
  })

  const exportHistory = useEffectEvent(() => {
    const csv = buildHistoryCsv(snapshot.history)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const downloadUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const timestamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-')

    link.href = downloadUrl
    link.download = `divergenzfluss-history-${timestamp}.csv`
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(downloadUrl)
  })

  const updateSettings = useEffectEvent((nextSettings: SimulationSettings) => {
    if (animationTimerRef.current !== null) {
      window.clearTimeout(animationTimerRef.current)
      animationTimerRef.current = null
    }

    setAnimation(null)
    setSettings(nextSettings)
    setSnapshot((currentSnapshot) => rebuildSnapshot(currentSnapshot, nextSettings))
    setPastSnapshots((currentPast) => currentPast.map((pastSnapshot) => rebuildSnapshot(pastSnapshot, nextSettings)))
    setFutureSnapshots([])
  })

  useEffect(() => {
    if (!isRunning || animation !== null) {
      return undefined
    }

    const timer = window.setTimeout(() => {
      goForward('auto')
    }, AUTO_STEP_DELAY_MS)

    return () => {
      window.clearTimeout(timer)
    }
  }, [animation, goForward, isRunning])

  useEffect(() => {
    return () => {
      if (animationTimerRef.current !== null) {
        window.clearTimeout(animationTimerRef.current)
      }
    }
  }, [])

  const { currentNode, previousNode, history, visits, step } = snapshot

  const probabilityRows = nodes
    .filter((node) => node.id !== currentNode)
    .sort((left, right) => step.probabilities[right.id] - step.probabilities[left.id])

  const highlightedEdge = animation === null ? history[history.length - 1] : animation
  const recentEdgeStrength = new Map<string, number>()

  history.forEach((transition, index) => {
    recentEdgeStrength.set(edgeKey(transition.from, transition.to), (index + 1) / history.length)
  })

  const dominantTarget = probabilityRows[0]?.id ?? currentNode

  return (
    <main className="app-shell">
      <section className="hero-panel">
        <div>
          <p className="eyebrow">Divergenzfluss</p>
          <h1>Graph-Traversierung mit bevorzugtem Kreisfluss</h1>
          <p className="lede">
            Fuenf sichtbare Knoten bilden ein regulaeres Fuenfeck. Von jedem Knoten sind direkte
            Nachbarn bevorzugt, waehrend Rueckspruenge zum zuletzt besuchten Knoten nochmals
            abgewertet werden. Dadurch entsteht meist ein Umlauf mit gelegentlichen Abkuerzungen
            und Umkehrungen.
          </p>
        </div>
        <div className="control-row">
          <button
            type="button"
            className="secondary"
            onClick={pauseAndGoBackward}
            disabled={pastSnapshots.length === 0 || animation !== null}
          >
            Zurueck
          </button>
          <button type="button" onClick={pauseAndGoForward} disabled={animation !== null}>
            Schritt weiter
          </button>
          <button type="button" onClick={() => setIsRunning((running) => !running)} disabled={animation !== null}>
            {isRunning ? 'Pause' : 'Fortsetzen'}
          </button>
          <button type="button" className="secondary" onClick={resetTraversal}>
            Neustart
          </button>
        </div>
      </section>

      <section className="visual-grid">
        <div className="graph-card card">
          <div className="card-header">
            <div>
              <p className="card-kicker">Live-Netz</p>
              <h2>Gewichtete Kanten</h2>
            </div>
            <div className="status-pill">
              {animation === null
                ? `${nodes[currentNode].label}${previousNode !== null ? ` nach ${nodes[previousNode].label}` : ' Start'}`
                : `${nodes[animation.from].label} -> ${nodes[animation.to].label}`}
            </div>
          </div>

          <svg viewBox="0 0 600 510" className="graph-canvas" role="img" aria-label="Graph Traversierung">
            <defs>
              <radialGradient id="nodeGlow" cx="50%" cy="50%" r="75%">
                <stop offset="0%" stopColor="#fff8d6" />
                <stop offset="65%" stopColor="#ffbf47" />
                <stop offset="100%" stopColor="#ef6c2f" />
              </radialGradient>
            </defs>

            {allEdges.map((edge) => {
              const fromNode = nodes[edge.from]
              const toNode = nodes[edge.to]
              const key = edgeKey(edge.from, edge.to)
              const recentIntensity = recentEdgeStrength.get(key) ?? 0
              const isConnectedToCurrent = edge.from === currentNode || edge.to === currentNode
              const candidateNode = edge.from === currentNode ? edge.to : edge.to === currentNode ? edge.from : null
              const probability = candidateNode === null ? 0 : step.probabilities[candidateNode]
              const strokeWidth = isConnectedToCurrent ? 1.5 + probability * 18 : 1.1 + recentIntensity * 5
              const strokeOpacity = isConnectedToCurrent ? 0.16 + probability * 1.2 : 0.08 + recentIntensity * 0.55
              const stroke = highlightedEdge && key === edgeKey(highlightedEdge.from, highlightedEdge.to) ? '#fff4c2' : '#ffd479'

              return (
                <line
                  key={key}
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeOpacity={strokeOpacity}
                  strokeLinecap="round"
                />
              )
            })}

            {history.slice(-8).map((transition, index) => {
              const fromNode = nodes[transition.from]
              const toNode = nodes[transition.to]
              const opacity = (index + 1) / 8

              return (
                <line
                  key={`${transition.from}-${transition.to}-${index}`}
                  x1={fromNode.x}
                  y1={fromNode.y}
                  x2={toNode.x}
                  y2={toNode.y}
                  className="travel-line"
                  style={{ opacity }}
                />
              )
            })}

            {animation !== null ? (
              <g key={animation.key} className={`traveler traveler-${animation.direction}`}>
                <circle r="12" className="traveler-orb" cx={nodes[animation.from].x} cy={nodes[animation.from].y}>
                  <animate attributeName="cx" from={String(nodes[animation.from].x)} to={String(nodes[animation.to].x)} dur={`${animation.durationMs}ms`} fill="freeze" />
                  <animate attributeName="cy" from={String(nodes[animation.from].y)} to={String(nodes[animation.to].y)} dur={`${animation.durationMs}ms`} fill="freeze" />
                </circle>
                <circle r="26" className="traveler-halo" cx={nodes[animation.from].x} cy={nodes[animation.from].y}>
                  <animate attributeName="cx" from={String(nodes[animation.from].x)} to={String(nodes[animation.to].x)} dur={`${animation.durationMs}ms`} fill="freeze" />
                  <animate attributeName="cy" from={String(nodes[animation.from].y)} to={String(nodes[animation.to].y)} dur={`${animation.durationMs}ms`} fill="freeze" />
                </circle>
              </g>
            ) : null}

            {nodes.map((node) => {
              const isCurrent = node.id === currentNode
              const isPrevious = node.id === previousNode
              const isDominant = node.id === dominantTarget

              return (
                <g key={node.id} transform={`translate(${node.x} ${node.y})`}>
                  <circle
                    r={isCurrent ? 32 : 24}
                    className={`node-ring ${isPrevious ? 'is-previous' : ''} ${isDominant ? 'is-dominant' : ''}`}
                  />
                  <circle r={isCurrent ? 22 : 16} className="node-core" />
                  <text y="6" textAnchor="middle" className="node-label">
                    {node.label}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>

        <div className="sidebar-stack">
          <article className="card metrics-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Naechster Schritt</p>
                <h2>Uebergangsgewichte</h2>
              </div>
              <span className="small-note">Nachbarn bleiben bevorzugt, diagonal ist justierbar</span>
            </div>

            <div className="weight-list">
              {probabilityRows.map((node) => (
                <div key={node.id} className="weight-row">
                  <div>
                    <strong>{nodes[currentNode].label} → {node.label}</strong>
                    <span>
                      Distanz {pentagonDistance(currentNode, node.id)}
                      {node.id === previousNode ? ' · Ruecksprung reduziert' : ''}
                    </span>
                  </div>
                  <div className="weight-bar-wrap">
                    <div className="weight-bar" style={{ width: formatPercent(step.probabilities[node.id]) }} />
                    <b>{formatPercent(step.probabilities[node.id])}</b>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="card settings-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Regler</p>
                <h2>Tempo und Gewichte</h2>
              </div>
              <span className="small-note">Manuelle Schritte nutzen den Slider, der Auto-Modus bleibt schneller</span>
            </div>

            <div className="slider-stack">
              <label className="slider-row">
                <div className="slider-label-row">
                  <strong>Manuelle Transition</strong>
                  <b>{formatSeconds(manualDurationSeconds)}</b>
                </div>
                <span>Von 0.0 bis 1.0 Sekunden in 0.1er Schritten.</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={manualDurationSeconds}
                  onChange={(event) => setManualDurationSeconds(Number(event.target.value))}
                />
              </label>

              <label className="slider-row">
                <div className="slider-label-row">
                  <strong>Strafe fuer vorigen Knoten</strong>
                  <b>{settings.previousPenalty.toFixed(2)}</b>
                </div>
                <span>0 blockiert Rueckspruenge fast komplett, 1 hebt die Strafe auf.</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.previousPenalty}
                  onChange={(event) =>
                    updateSettings({
                      ...settings,
                      previousPenalty: Number(event.target.value),
                    })
                  }
                />
              </label>

              <label className="slider-row">
                <div className="slider-label-row">
                  <strong>Gewicht diagonaler Spruenge</strong>
                  <b>{settings.diagonalWeight.toFixed(2)}</b>
                </div>
                <span>Hoeherer Wert macht Abkuerzungen zwischen nicht benachbarten Knoten haeufiger.</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={settings.diagonalWeight}
                  onChange={(event) =>
                    updateSettings({
                      ...settings,
                      diagonalWeight: Number(event.target.value),
                    })
                  }
                />
              </label>
            </div>
          </article>

          <article className="card stats-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Historie</p>
                <h2>Besuche und Tendenz</h2>
              </div>
              <div className="history-actions">
                <span className="small-note">
                  Manuell: {formatSeconds(manualDurationSeconds)} · Auto: {formatSeconds(AUTO_TRANSITION_DURATION_MS / 1000)}
                </span>
                <button type="button" className="secondary history-export" onClick={exportHistory}>
                  CSV exportieren
                </button>
              </div>
            </div>

            <div className="visit-grid">
              {nodes.map((node) => (
                <div key={node.id} className={`visit-tile ${node.id === currentNode ? 'active' : ''}`}>
                  <span>{node.label}</span>
                  <strong>{visits[node.id]}</strong>
                </div>
              ))}
            </div>

            <p className="history-caption">
              Letzte Bewegung: {previousNode === null ? 'noch keine' : `${nodes[previousNode].label} → ${nodes[currentNode].label}`}
            </p>
          </article>
        </div>
      </section>
    </main>
  )
}
