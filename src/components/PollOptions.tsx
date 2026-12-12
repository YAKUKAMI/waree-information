type Choice = { id: string; label: string; votes: number }

/**
 * Poll choices with a radio circle each. Before voting every row is a choice; after voting the
 * same rows fill with a percentage bar and the picked one keeps its filled circle.
 */
export default function PollOptions({ choices, myVote, busy, onVote, showResults = false }: {
  choices: Choice[]
  myVote?: string
  busy: boolean
  onVote: (id: string) => void
  /** Show the bars before voting too (profile pages); options stay votable until a vote is cast. */
  showResults?: boolean
}) {
  const voted = Boolean(myVote)
  const results = voted || showResults
  const total = choices.reduce((sum, choice) => sum + choice.votes, 0)
  return (
    <div className="poll-options" role="radiogroup" aria-label="ตัวเลือก">
      {choices.map((choice) => {
        const pct = total ? Math.round((choice.votes / total) * 100) : 0
        const mine = myVote === choice.id
        return (
          <button
            type="button"
            role="radio"
            aria-checked={mine}
            className={`poll-option${voted ? ' is-voted' : ''}${mine ? ' is-mine' : ''}`}
            key={choice.id}
            disabled={busy}
            onClick={() => { if (!voted) onVote(choice.id) }}
          >
            <span className="poll-bar" style={{ width: results ? `${pct}%` : 0 }} aria-hidden="true" />
            <span className="poll-radio" aria-hidden="true" />
            <span className="poll-label">{choice.label}</span>
            {results && <span className="poll-pct">{pct}%</span>}
          </button>
        )
      })}
    </div>
  )
}
