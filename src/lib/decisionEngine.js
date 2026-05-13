const NUMERIC_HINTS = [
  'revenue',
  'sales',
  'profit',
  'margin',
  'cost',
  'churn',
  'conversion',
  'pipeline',
  'cash',
  'ticket',
  'refund',
  'inventory',
  'delay',
  'growth',
  'retention',
]

function parseNumber(raw) {
  if (raw === null || raw === undefined) return null
  const value = String(raw).trim()
  if (!value) return null

  const normalized = value
    .replace(/[$,]/g, '')
    .replace(/k\b/gi, '000')
    .replace(/m\b/gi, '000000')

  const parsed = Number.parseFloat(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function titleCase(label) {
  return label
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

function parseCsv(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length < 2 || !lines[0].includes(',')) return null

  const headers = lines[0].split(',').map((part) => part.trim().toLowerCase())
  const rows = lines.slice(1).map((line) => line.split(',').map((part) => part.trim()))

  return { headers, rows }
}

function parseNoteSignals(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const signals = []

  const percentPattern = /([a-z][a-z\s]+?)\s+(up|down|increased|decreased|rose|fell)\s+(\d+(?:\.\d+)?)%/i
  const metricValuePattern = /([a-z][a-z\s]+?)\s*[:=]\s*([$]?\d[\d,]*(?:\.\d+)?%?)/i

  for (const line of lines) {
    const percentMatch = line.match(percentPattern)
    if (percentMatch) {
      const metric = percentMatch[1].trim().toLowerCase()
      const directionWord = percentMatch[2].toLowerCase()
      const magnitude = Number.parseFloat(percentMatch[3])
      const direction = ['up', 'increased', 'rose'].includes(directionWord) ? 'up' : 'down'
      signals.push({ kind: 'trend', metric, direction, magnitude, raw: line })
      continue
    }

    const metricMatch = line.match(metricValuePattern)
    if (metricMatch) {
      const metric = metricMatch[1].trim().toLowerCase()
      const value = parseNumber(metricMatch[2])
      if (value !== null) {
        signals.push({ kind: 'value', metric, value, raw: line })
      }
    }
  }

  return signals
}

function inferIsBadWhenUp(metric) {
  const lower = metric.toLowerCase()
  return [
    'cost',
    'churn',
    'refund',
    'delay',
    'ticket',
    'tickets',
    'response',
    'support',
    'complex',
    'onboarding',
    'abandon',
    'abandonment',
  ].some((key) => lower.includes(key))
}

function scoreMetric(metric) {
  const lower = metric.toLowerCase()
  const matchCount = NUMERIC_HINTS.filter((hint) => lower.includes(hint)).length
  return matchCount > 0 ? matchCount : 0.2
}

function buildFromCsv(dataset) {
  const numericSeries = []

  for (let i = 0; i < dataset.headers.length; i += 1) {
    const metric = dataset.headers[i]
    const values = dataset.rows.map((row) => parseNumber(row[i])).filter((value) => value !== null)
    if (values.length >= 2) {
      numericSeries.push({ metric, values })
    }
  }

  return numericSeries.map((series) => {
    const latest = series.values[series.values.length - 1]
    const previous = series.values[series.values.length - 2]
    const delta = latest - previous
    const pctDelta = previous === 0 ? 0 : (delta / Math.abs(previous)) * 100
    return { ...series, latest, previous, delta, pctDelta }
  })
}

function rankFindings(metrics, noteSignals) {
  const findings = []
  const risks = []

  for (const metric of metrics) {
    const badWhenUp = inferIsBadWhenUp(metric.metric)
    const trendUp = metric.delta > 0
    const improving = badWhenUp ? !trendUp : trendUp

    const message = `${titleCase(metric.metric)} moved ${metric.delta >= 0 ? 'up' : 'down'} by ${Math.abs(metric.pctDelta).toFixed(1)}% vs prior period (${metric.previous.toFixed(1)} -> ${metric.latest.toFixed(1)}).`
    const item = {
      message,
      score: Math.abs(metric.pctDelta) * scoreMetric(metric.metric),
      metric: metric.metric,
    }

    if (improving) {
      findings.push(item)
    } else {
      risks.push(item)
    }
  }

  for (const signal of noteSignals) {
    const badWhenUp = inferIsBadWhenUp(signal.metric)
    let improving = true

    let effectiveCurrent = signal.value
    let effectivePrev = null

    if (signal.direction) {
      improving = badWhenUp ? (signal.direction === 'down') : signal.direction === 'up'
    } else if (signal.kind === 'value') {
      const rawStr = String(signal.raw || '')
      const rawLower = rawStr.toLowerCase()

      // Handle patterns like: "Customer rating: 4.1 → 3.6" (parse as prev -> current)
      const arrowMatch = rawStr.match(/(?:→|->)\s*\$?\s*([+-]?\d[\d,]*(?:\.\d+)?\s*[kKmM]?)/)
      if (arrowMatch) {
        effectivePrev = signal.value
        effectiveCurrent = parseNumber(arrowMatch[1])
      }

      // Handle patterns like: "revenue: $78K (down from $95K)" or "... (was 3.8%)"
      if (effectivePrev === null) {
        const prevMatch = rawStr.match(/\b(?:down from|dropped from|from|was|previously)\b[^0-9-+]*\$?\s*([+-]?\d[\d,]*(?:\.\d+)?\s*[kKmM]?)/i)
        if (prevMatch) effectivePrev = parseNumber(prevMatch[1])
      }

      if (effectivePrev !== null && effectiveCurrent !== null) {
        const trendUp = effectiveCurrent >= effectivePrev
        improving = badWhenUp ? !trendUp : trendUp
      } else {
        const indicatesWorse =
          /\bhigh\b/i.test(rawStr) ||
          /\bdown\b/i.test(rawStr) ||
          /\bdecreased\b/i.test(rawStr) ||
          /\bdropped\b/i.test(rawStr) ||
          /\bouts? of stock\b/i.test(rawLower) ||
          /\binventory\b/i.test(rawLower) ||
          /\brefund\b/i.test(rawLower) ||
          /\breturn(s)?\b/i.test(rawLower) ||
          /\bdelay\b/i.test(rawLower) ||
          /\bcomplaint(s)?\b/i.test(rawLower) ||
          /\bticket(s)?\b/i.test(rawLower) ||
          /\babandon(ment)?\b/i.test(rawLower) ||
          /\bpaused\b/i.test(rawLower) ||
          /\bsuspended\b/i.test(rawLower) ||
          /\bworse\b/i.test(rawLower)

        improving = indicatesWorse ? false : true
      }
    }

    const directionLabel = signal.direction ? signal.direction : 'reported'

    let message
    if (signal.kind === 'trend') {
      message = `${titleCase(signal.metric)} is ${directionLabel} ${signal.magnitude}%.`
    } else {
      if (effectivePrev !== null && effectiveCurrent !== null) {
        message = `${titleCase(signal.metric)} is currently ${effectiveCurrent} (from ${effectivePrev}).`
      } else {
        message = `${titleCase(signal.metric)} is currently ${effectiveCurrent}.`
      }
    }

    let scoreValue
    if (signal.kind === 'value' && effectivePrev !== null && effectiveCurrent !== null) {
      const prevAbs = Math.abs(effectivePrev)
      scoreValue =
        prevAbs === 0 ? Math.abs(effectiveCurrent) : Math.abs(((effectiveCurrent - effectivePrev) / prevAbs) * 100)
    } else {
      scoreValue = effectiveCurrent ?? signal.magnitude ?? signal.value ?? 1

      // If the line includes phrases like "down 18%", prefer that percentage
      // over raw magnitudes (e.g., orders counts) for better prioritization.
      const rawStrForScore = String(signal.raw || '')
      const downPctMatch = rawStrForScore.match(/\bdown\s+(\d+(?:\.\d+)?)\s*%/i)
      const upPctMatch = rawStrForScore.match(/\bup\s+(\d+(?:\.\d+)?)\s*%/i)
      const deltaPct = downPctMatch ? downPctMatch[1] : upPctMatch ? upPctMatch[1] : null
      if (deltaPct !== null) {
        scoreValue = Math.abs(Number.parseFloat(deltaPct))
      }

      // Delay/ticket counts often look huge; dampen them so they don't dominate
      // risk selection over true rate changes (conversion/refunds).
      const rawLowerForScore = rawStrForScore.toLowerCase()
      if (signal.kind === 'value' && /(?:delay|ticket|tickets)/i.test(rawLowerForScore) && Number.isFinite(scoreValue)) {
        scoreValue = Math.sqrt(scoreValue)
      }
    }
    const score = scoreValue * scoreMetric(signal.metric)
    const item = { message, score, metric: signal.metric }
    if (improving) {
      findings.push(item)
    } else {
      // For "value" signals, even if they're a risk, surface them as insights too
      // (otherwise we often end up with <3 insight items and generic fillers).
      if (signal.kind === 'value') findings.push(item)
      risks.push(item)
    }
  }

  const topFindings = findings.sort((a, b) => b.score - a.score).slice(0, 3)
  const topRisks = risks.sort((a, b) => b.score - a.score).slice(0, 2)

  while (topFindings.length < 3) {
    topFindings.push({
      message:
        'Data shows activity but not enough stable metrics to rank another high-confidence insight.',
      score: 0,
      metric: 'coverage',
    })
  }

  while (topRisks.length < 2) {
    topRisks.push({
      message:
        'Signal quality risk: current notes/data are sparse or inconsistent, so blind spots are likely.',
      score: 0,
      metric: 'data-quality',
    })
  }

  const action = createRecommendedAction(topFindings, topRisks)
  return { insights: topFindings.map((item) => item.message), risks: topRisks.map((item) => item.message), action }
}

function createRecommendedAction(insights, risks) {
  const topRisk = risks[0]
  const topInsight = insights[0]

  const riskMetric = topRisk?.metric ? titleCase(topRisk.metric) : 'the top risk metric'
  const insightMetric = topInsight?.metric ? titleCase(topInsight.metric) : 'your strongest positive signal'

  return `Run a 14-day focused sprint: assign one owner to reduce ${riskMetric}, keep investment behind ${insightMetric}, and review both metrics twice weekly with explicit stop/go thresholds.`
}

export function analyzeBusinessInput(inputText) {
  const text = (inputText || '').trim()

  if (!text) {
    return {
      insights: [
        'No input detected yet. Paste CSV rows or business notes to generate ranked insights.',
        'The engine works best with at least two periods of numbers or directional notes (up/down).',
        'Mixing quantitative rows and qualitative notes generally improves recommendation quality.',
      ],
      risks: [
        'Decision risk is currently maximal because no evidence was provided.',
        'Without baseline metrics, actions may optimize noise rather than business outcomes.',
      ],
      action:
        'Paste your latest operating snapshot (revenue, churn, costs, pipeline, support) and rerun.',
    }
  }

  const csvDataset = parseCsv(text)
  const metrics = csvDataset ? buildFromCsv(csvDataset) : []
  const noteSignals = parseNoteSignals(text)

  if (metrics.length === 0 && noteSignals.length === 0) {
    return {
      insights: [
        'Input was read, but no clear numeric or directional business signals were detected.',
        'Try adding lines like "churn down 2%" or CSV columns with period-over-period values.',
        'Standardizing metric names (e.g., revenue, cost, churn) improves judgment quality.',
      ],
      risks: [
        'Parsing ambiguity may hide important operational changes in unstructured text.',
        'Inconsistent metric naming can create contradictory conclusions.',
      ],
      action:
        'Rewrite notes in short metric-first bullets or CSV form, then generate the briefing again.',
    }
  }

  return rankFindings(metrics, noteSignals)
}
