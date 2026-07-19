import React from 'react'

const EMPTY = '— — —'

function Row({ code, value }) {
  const display = value === null || value === undefined || value === '' ? EMPTY : String(value)
  const isEmpty = display === EMPTY
  return (
    <div className="board-row">
      <span className="board-code">{code}</span>
      <span className={`board-value ${isEmpty ? 'empty' : 'filled'}`}>{display}</span>
    </div>
  )
}

const STATUS_MAP = {
  Lead: { label: 'CLEARED FOR TAKEOFF', className: 'lead' },
  Exploratory: { label: 'HOLDING PATTERN', className: 'exploratory' },
  'Not a Lead': { label: 'GATE CLOSED', className: 'not-a-lead' }
}

export default function FieldPanel({ lead }) {
  const customer = lead?.customer ?? {}
  const travel = lead?.travel ?? {}
  const qualification = lead?.qualification ?? {}

  const score = typeof qualification.leadScore === 'number' ? qualification.leadScore : null
  const status = STATUS_MAP[qualification.qualificationStatus] ?? {
    label: 'AWAITING INFO',
    className: 'unknown'
  }

  return (
    <>
      <div className="board-header">
        <div className="board-title">Departures — Captured Details</div>
        <div className="board-sub">Updates live as the conversation continues</div>
      </div>

      <div className="board-scroll">
        <div className="board-section-title">Customer</div>
        <Row code="NAME" value={customer.name} />
        <Row code="PHONE" value={customer.phone} />
        <Row code="EMAIL" value={customer.email} />

        <div className="board-section-title">Travel</div>
        <Row code="DEST" value={travel.destination} />
        <Row code="FROM" value={travel.departureCity} />
        <Row code="DATE" value={travel.travelDate} />
        <Row code="PAX" value={travel.travellers} />
        <Row code="BUDGET" value={travel.budget} />
        <Row code="DURATION" value={travel.duration} />
        <Row code="TYPE" value={travel.tripType} />
        <Row code="NOTES" value={travel.specialRequirements} />

        <div className="gate-status">
          <span className={`status-stamp ${status.className}`}>{status.label}</span>

          <div className="score-row">
            <div className="score-track">
              <div className="score-fill" style={{ width: `${score ?? 0}%` }} />
            </div>
            <span className="score-number">{score !== null ? `${score}/100` : '—'}</span>
          </div>

          {qualification.confidence && (
            <div className="confidence-line">Confidence: {qualification.confidence}</div>
          )}

          {qualification.reason && <div className="reason-text">{qualification.reason}</div>}
        </div>
      </div>
    </>
  )
}
