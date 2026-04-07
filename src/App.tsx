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

const MAX_HISTORY = 18
const INITIAL_NODE: NodeId = 0
const ALL_NODES = new Set([0, 1, 2, 3, 4] as NodeId[])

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
  activeNodes: ReadonlySet<NodeId>,
): TraversalSnapshot {
  return {
    currentNode,
    previousNode,
    history,
    visits,
    step: createStep(currentNode, previousNode, settings, activeNodes),
  }
}

function rebuildSnapshot(
  snapshot: TraversalSnapshot,
  settings: SimulationSettings,
  activeNodes: ReadonlySet<NodeId>,
) {
  return createSnapshot(
    snapshot.currentNode,
    snapshot.previousNode,
    snapshot.history,
    snapshot.visits,
    settings,
    activeNodes,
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

function parseHistoryFromCsv(csvText: string): { history: Transition[]; success: boolean; error?: string } {
  try {
    const lines = csvText.trim().split('\n')
    if (lines.length < 2) {
      return { history: [], success: false, error: 'CSV hat weniger als 2 Zeilen' }
    }

    const headerLine = lines[0]
    if (!headerLine.includes('activeNodeId')) {
      return { history: [], success: false, error: 'CSV Header passt nicht' }
    }

    const history: Transition[] = []
    let lastNodeId: NodeId | null = null

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim()
      if (!line) continue

      const parts = line.split(',').map((p) => p.replace(/^"(.*)"$/, '$1'))
      if (parts.length < 3) continue

      const activeNodeId = parseInt(parts[2], 10)

      if (isNaN(activeNodeId) || activeNodeId < 0 || activeNodeId > 4) {
        return { history: [], success: false, error: `Ungültige Node-Id in Zeile ${i + 1}` }
      }

      if (lastNodeId !== null && lastNodeId !== activeNodeId) {
        history.push({
          from: lastNodeId,
          to: activeNodeId as NodeId,
        })
      }

      lastNodeId = activeNodeId as NodeId
    }

    return { history, success: history.length > 0 }
  } catch (error) {
    return { history: [], success: false, error: String(error) }
  }
}

export default function App() {
  const [settings, setSettings] = useState<SimulationSettings>(defaultSimulationSettings)
  const [transitionDurationSeconds, setTransitionDurationSeconds] = useState(0.5)
  const [activeNodes, setActiveNodes] = useState<ReadonlySet<NodeId>>(() => new Set(ALL_NODES))
  const [snapshot, setSnapshot] = useState<TraversalSnapshot>(() =>
    createSnapshot(INITIAL_NODE, null, [], createInitialVisits(), defaultSimulationSettings, new Set(ALL_NODES)),
  )
  const [pastSnapshots, setPastSnapshots] = useState<TraversalSnapshot[]>([])
  const [futureSnapshots, setFutureSnapshots] = useState<TraversalSnapshot[]>([])
  const [isRunning, setIsRunning] = useState(true)
  const [animation, setAnimation] = useState<AnimationState | null>(null)
  const animationTimerRef = useRef<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canContinue = activeNodes.size >= 2

  const playTransition = useEffectEvent(
    (targetSnapshot: TraversalSnapshot, direction: 'forward' | 'backward', durationMs: number) => {
      if (animationTimerRef.current !== null) {
        window.clearTimeout(animationTimerRef.current)
        animationTimerRef.current = null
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

  const goForward = useEffectEvent(() => {
    if (animation !== null) {
      return
    }

    if (!canContinue) {
      setIsRunning(false)
      return
    }

    const durationMs = Math.round(transitionDurationSeconds * 1000)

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

    const nextSnapshot = createSnapshot(activeStep.to, activeStep.from, nextHistory, nextVisits, settings, activeNodes)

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
    playTransition(previousSnapshot, 'backward', Math.round(transitionDurationSeconds * 1000))
  })

  const pauseAndGoForward = useEffectEvent(() => {
    setIsRunning(false)
    goForward()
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

    const allActive = new Set(ALL_NODES)
    setAnimation(null)
    setActiveNodes(allActive)
    setSnapshot(createSnapshot(INITIAL_NODE, null, [], createInitialVisits(), settings, allActive))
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
    setSnapshot((currentSnapshot) => rebuildSnapshot(currentSnapshot, nextSettings, activeNodes))
    setPastSnapshots((currentPast) => currentPast.map((pastSnapshot) => rebuildSnapshot(pastSnapshot, nextSettings, activeNodes)))
    setFutureSnapshots([])
  })

  const toggleNode = useEffectEvent((nodeId: NodeId) => {
    if (nodeId === snapshot.currentNode) {
      return
    }
    const nextActive = new Set<NodeId>(activeNodes as Set<NodeId>)
    if (nextActive.has(nodeId)) {
      nextActive.delete(nodeId)
    } else {
      nextActive.add(nodeId)
    }
    setAnimation(null)
    setActiveNodes(nextActive)
    setSnapshot((s) => ({ ...s, step: createStep(s.currentNode, s.previousNode, settings, nextActive) }))
    setFutureSnapshots([])
    if (nextActive.size < 2) {
      setIsRunning(false)
    }
  })

  const importHistory = useEffectEvent(async (file: File) => {
    try {
      const csvText = await file.text()
      const parsed = parseHistoryFromCsv(csvText)

      if (!parsed.success) {
        alert(`Import fehlgeschlagen: ${parsed.error || 'Unbekannter Fehler'}`)
        return
      }

      if (parsed.history.length === 0) {
        alert('CSV enthält keine Transitions')
        return
      }

      const visits: VisitCounter = createInitialVisits()
      let currentNode = INITIAL_NODE

      for (const transition of parsed.history) {
        visits[transition.to] += 1
        currentNode = transition.to
      }

      const lastTransition = parsed.history[parsed.history.length - 1]
      const previousNode = lastTransition.from

      const newSnapshot = createSnapshot(
        currentNode,
        previousNode,
        parsed.history.slice(-MAX_HISTORY),
        visits,
        settings,
        activeNodes,
      )

      setAnimation(null)
      setSnapshot(newSnapshot)
      setPastSnapshots([])
      setFutureSnapshots([])
      setIsRunning(false)
    } catch (error) {
      alert(`Import Fehler: ${error}`)
    }
  })

  useEffect(() => {
    if (!isRunning || animation !== null) {
      return undefined
    }

    const timer = window.setTimeout(() => {
      goForward()
    }, 0)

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

  const dominantTarget = probabilityRows.find((n) => activeNodes.has(n.id))?.id ?? currentNode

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
            und Umkehrungen. Knoten anklicken zum De-/Aktivieren.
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
          <button type="button" onClick={pauseAndGoForward} disabled={animation !== null || !canContinue}>
            Schritt weiter
          </button>
          <button type="button" onClick={() => setIsRunning((running) => !running)}>
            {isRunning ? 'Pause' : 'Fortsetzen'}
          </button>
          <button type="button" className="secondary" onClick={resetTraversal}>
            Neustart
          </button>
        </div>
      </section>

      <section className="visual-grid">
        <div className="graph-column">
          <div className="graph-card card">
          <div className="card-header">
            <div>
              <p className="card-kicker">Live-Netz</p>
              <h2>Gewichtete Kanten</h2>
            </div>
            <div className="status-pill">
              {!canContinue
                ? 'Zu wenige aktive Knoten'
                : animation === null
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

            <image
              x="225"
              y="190"
              width="150"
              height="150"
              href="https://custodes-fortunae.de/wp-content/uploads/2026/01/Osol-mit-Banner-Freigestellt.png"
              preserveAspectRatio="xMidYMid meet"
              style={{ pointerEvents: 'none', opacity: 0.8 }}
            />

            {animation !== null && animation.durationMs > 0 ? (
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
              const isInactive = !activeNodes.has(node.id)
              const isDominant = node.id === dominantTarget && !isInactive

              return (
                <g
                  key={node.id}
                  transform={`translate(${node.x} ${node.y})`}
                  onClick={() => toggleNode(node.id)}
                  className={`node-group${isCurrent ? ' is-current-node' : ''}`}
                >
                  <circle
                    r={isCurrent ? 32 : 24}
                    className={`node-ring ${isPrevious ? 'is-previous' : ''} ${isDominant ? 'is-dominant' : ''} ${isInactive ? 'is-inactive' : ''}`}
                  />
                  <circle r={isCurrent ? 22 : 16} className={`node-core${isInactive ? ' is-inactive' : ''}`} />
                  <text y="6" textAnchor="middle" className={`node-label${isInactive ? ' is-inactive' : ''}`}>
                    {node.label}
                  </text>
                </g>
              )
            })}
          </svg>
          </div>

          <article className="card stats-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Historie</p>
                <h2>Besuche und Tendenz</h2>
              </div>
              <div className="history-actions">
                <span className="small-note">
                  Transition: {formatSeconds(transitionDurationSeconds)}
                </span>
              </div>
            </div>

            <div className="visit-grid">
              {nodes.map((node) => (
                <div key={node.id} className={`visit-tile ${node.id === currentNode ? 'active' : ''} ${!activeNodes.has(node.id) ? 'is-inactive' : ''}`}>
                  <span>{node.label}</span>
                  <strong>{visits[node.id]}</strong>
                </div>
              ))}
            </div>

            <p className="history-caption">
              Letzte Bewegung: {previousNode === null ? 'noch keine' : `${nodes[previousNode].label} \u2192 ${nodes[currentNode].label}`}
            </p>
            <div className="csv-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                CSV importieren
              </button>
              <button type="button" className="secondary" onClick={exportHistory}>
                CSV exportieren
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0]
                  if (file) {
                    importHistory(file)
                    e.currentTarget.value = ''
                  }
                }}
              />
            </div>          </article>
        </div>

        <div className="sidebar-stack">
          <article className="card metrics-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Naechster Schritt</p>
                <h2>Uebergangsgewichte</h2>
              </div>
            </div>

            <div className="weight-list">
              {probabilityRows.map((node) => (
                <div key={node.id} className={`weight-row${!activeNodes.has(node.id) ? ' is-inactive' : ''}`}>
                  <div>
                    <strong>{nodes[currentNode].label} → {node.label}</strong>
                    <span>
                      Distanz {pentagonDistance(currentNode, node.id)}
                      {node.id === previousNode ? ' · Ruecksprung reduziert' : ''}
                      {!activeNodes.has(node.id) ? ' · Deaktiviert' : ''}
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
              <span className="small-note">Alle Schritte nutzen den Transitions-Slider</span>
            </div>

            <div className="slider-stack">
              <label className="slider-row">
                <div className="slider-label-row">
                  <strong>Transitions-Dauer</strong>
                  <b>{formatSeconds(transitionDurationSeconds)}</b>
                </div>
                <span>Gilt fuer Auto- und Manuell-Modus. 0.0 s = sofort.</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={transitionDurationSeconds}
                  onChange={(event) => setTransitionDurationSeconds(Number(event.target.value))}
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
        </div>
      </section>
    </main>
  )
}
