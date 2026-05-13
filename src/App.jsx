import { useMemo, useState } from 'react'
import { analyzeBusinessInput } from './lib/decisionEngine'
import './App.css'

function App() {
  const [input, setInput] = useState(`month,revenue,cost,churn,support_tickets
Jan,120000,70000,6.2,120
Feb,128000,76000,5.7,115
Mar,135000,86000,6.4,142

enterprise pipeline up 18%
refund rate increased 1.1%
onboarding conversion down 3%`)

  const briefing = useMemo(() => analyzeBusinessInput(input), [input])

  return (
    <main className="app-shell">
      <header className="header">
        <h1>Tiny Business Judgment Dashboard</h1>
        <p>
          Paste messy data or notes. Get exactly 3 insights, 2 risks, and 1 action.
        </p>
      </header>

      <section className="workspace">
        <div className="input-panel card">
          <h2>Input</h2>
          <p className="hint">
            Works with CSV snippets, bullet notes, or mixed text.
          </p>
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Paste rows or notes here..."
            spellCheck={false}
          />
        </div>

        <div className="output-panel">
          <section className="card">
            <h2>3 Insights</h2>
            <ol>
              {briefing.insights.map((insight) => (
                <li key={insight}>{insight}</li>
              ))}
            </ol>
          </section>

          <section className="card">
            <h2>2 Risks</h2>
            <ol>
              {briefing.risks.map((risk) => (
                <li key={risk}>{risk}</li>
              ))}
            </ol>
          </section>

          <section className="card action-card">
            <h2>Recommended Action</h2>
            <p>{briefing.action}</p>
          </section>
        </div>
      </section>
    </main>
  )
}

export default App
