import { useEffect, useEffectEvent, useState } from 'react'
import './index.css'
import {
  allEdges,
  createStep,
  nodes,
  pentagonDistance,
  type NodeId,
  type StepRecord,
} from './simulation'

type Transition = {
  from: NodeId
  to: NodeId
}

type VisitCounter = Record<NodeId, number>

const STEP_INTERVAL_MS = 920
const MAX_HISTORY = 18
const INITIAL_NODE: NodeId = 0

const initialVisits = nodes.reduce((accumulator, node) => {
  accumulator[node.id] = node.id === INITIAL_NODE ? 1 : 0
  return accumulator
}, {} as VisitCounter)

const initialStep = createStep(INITIAL_NODE, null)

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`
}

function edgeKey(from: NodeId, to: NodeId) {
  return [from, to].sort((left, right) => left - right).join('-')
}

export default function App() {
  const [currentNode, setCurrentNode] = useState<NodeId>(INITIAL_NODE)
  const [previousNode, setPreviousNode] = useState<NodeId | null>(null)
  const [history, setHistory] = useState<Transition[]>([])
  const [visits, setVisits] = useState<VisitCounter>(initialVisits)
  const [step, setStep] = useState<StepRecord>(initialStep)
  const [isRunning, setIsRunning] = useState(true)

  const tick = useEffectEvent(() => {
    setStep((activeStep) => {
      setCurrentNode(activeStep.to)
      setPreviousNode(activeStep.from)
      setHistory((currentHistory) => {
        const nextHistory = [...currentHistory, { from: activeStep.from, to: activeStep.to }]
        return nextHistory.slice(-MAX_HISTORY)
      })
      setVisits((currentVisits) => ({
        ...currentVisits,
        [activeStep.to]: currentVisits[activeStep.to] + 1,
      }))
      return createStep(activeStep.to, activeStep.from)
    })
  })

  useEffect(() => {
    if (!isRunning) {
      return undefined
    }

    const timer = window.setInterval(() => {
      tick()
    }, STEP_INTERVAL_MS)

    return () => {
      window.clearInterval(timer)
    }
  }, [isRunning, tick])

  const probabilityRows = nodes
    .filter((node) => node.id !== currentNode)
    .sort((left, right) => step.probabilities[right.id] - step.probabilities[left.id])

  const activeEdge = history[history.length - 1]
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
          <button type="button" onClick={() => setIsRunning((running) => !running)}>
            {isRunning ? 'Pause' : 'Fortsetzen'}
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setCurrentNode(INITIAL_NODE)
              setPreviousNode(null)
              setHistory([])
              setVisits(initialVisits)
              setStep(createStep(INITIAL_NODE, null))
              setIsRunning(true)
            }}
          >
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
              {nodes[currentNode].label}
              {previousNode !== null ? ` nach ${nodes[previousNode].label}` : ' Start'}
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
              const stroke = activeEdge && key === edgeKey(activeEdge.from, activeEdge.to) ? '#fff4c2' : '#ffd479'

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
              <span className="small-note">Distanz im Fuenfeck steuert das Basisgewicht</span>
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

          <article className="card stats-card">
            <div className="card-header compact">
              <div>
                <p className="card-kicker">Historie</p>
                <h2>Besuche und Tendenz</h2>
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
