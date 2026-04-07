export type NodeId = 0 | 1 | 2 | 3 | 4

export type NodeDefinition = {
  id: NodeId
  label: string
  x: number
  y: number
}

export type StepRecord = {
  from: NodeId
  to: NodeId
  weights: Record<NodeId, number>
  probabilities: Record<NodeId, number>
}

export type SimulationSettings = {
  diagonalWeight: number
  previousPenalty: number
}

const CENTER_X = 300
const CENTER_Y = 255
const RADIUS = 190
const NODE_COUNT = 5

export const defaultSimulationSettings: SimulationSettings = {
  diagonalWeight: 0.34,
  previousPenalty: 0.14,
}

export const nodes: NodeDefinition[] = Array.from({ length: NODE_COUNT }, (_, index) => {
  const angle = -Math.PI / 2 + (index * Math.PI * 2) / NODE_COUNT

  return {
    id: index as NodeId,
    label: String.fromCharCode(65 + index),
    x: CENTER_X + Math.cos(angle) * RADIUS,
    y: CENTER_Y + Math.sin(angle) * RADIUS,
  }
})

export const allEdges = nodes.flatMap((fromNode, fromIndex) =>
  nodes.slice(fromIndex + 1).map((toNode) => ({
    from: fromNode.id,
    to: toNode.id,
  })),
)

export function pentagonDistance(from: NodeId, to: NodeId) {
  const rawDistance = Math.abs(from - to)
  return Math.min(rawDistance, NODE_COUNT - rawDistance)
}

export function computeWeights(
  current: NodeId,
  previous: NodeId | null,
  settings: SimulationSettings = defaultSimulationSettings,
  activeNodes: ReadonlySet<NodeId> = new Set([0, 1, 2, 3, 4] as NodeId[]),
) {
  const weights = {} as Record<NodeId, number>

  for (const candidate of nodes) {
    if (candidate.id === current || !activeNodes.has(candidate.id)) {
      weights[candidate.id] = 0
      continue
    }

    const distance = pentagonDistance(current, candidate.id)
    let weight = distance === 1 ? 1 : settings.diagonalWeight

    if (previous !== null && candidate.id === previous) {
      weight *= settings.previousPenalty
    }

    weights[candidate.id] = Number(weight.toFixed(4))
  }

  return weights
}

export function normalizeWeights(weights: Record<NodeId, number>) {
  const total = Object.values(weights).reduce((sum, value) => sum + value, 0)
  const probabilities = {} as Record<NodeId, number>

  for (const candidate of nodes) {
    const value = total === 0 ? 0 : weights[candidate.id] / total
    probabilities[candidate.id] = Number(value.toFixed(4))
  }

  return probabilities
}

export function chooseNextNode(probabilities: Record<NodeId, number>) {
  const threshold = Math.random()
  let cumulative = 0

  for (const candidate of nodes) {
    cumulative += probabilities[candidate.id]
    if (threshold <= cumulative) {
      return candidate.id
    }
  }

  return nodes[nodes.length - 1].id
}

export function createStep(
  current: NodeId,
  previous: NodeId | null,
  settings: SimulationSettings = defaultSimulationSettings,
  activeNodes: ReadonlySet<NodeId> = new Set([0, 1, 2, 3, 4] as NodeId[]),
): StepRecord {
  const weights = computeWeights(current, previous, settings, activeNodes)
  const probabilities = normalizeWeights(weights)
  const nextNode = chooseNextNode(probabilities)

  return {
    from: current,
    to: nextNode,
    weights,
    probabilities,
  }
}
