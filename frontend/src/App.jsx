import React, { useState, useCallback, useRef } from 'react'
import ChatWindow from './components/ChatWindow.jsx'
import FieldPanel from './components/FieldPanel.jsx'
import { sendMessage } from './api.js'

// Conversation id is generated once per browser session. Swap for auth-based
// ids if you add real users later.
function makeConversationId() {
  return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export default function App() {
  const [conversationId] = useState(makeConversationId)
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: "Hi! I'm here to help you plan your trip — where are you thinking of going?"
    }
  ])
  const [lead, setLead] = useState(null)
  const [isSending, setIsSending] = useState(false)
  const [error, setError] = useState(null)

  // React state updates aren't synchronous, so a fast double Enter/click
  // can fire handleSend twice before `isSending` state actually flips —
  // causing the same message to be sent twice. A ref updates immediately,
  // so it closes that race window that state alone can't.
  const sendingRef = useRef(false)

  const handleSend = useCallback(
    async (text) => {
      const trimmed = text.trim()
      if (!trimmed || sendingRef.current) return
      sendingRef.current = true

      setError(null)
      setMessages((prev) => [...prev, { role: 'user', text: trimmed }])
      setIsSending(true)

      try {
        const data = await sendMessage(conversationId, trimmed)

        setMessages((prev) => [
          ...prev,
          { role: 'assistant', text: data.reply ?? data.message ?? '...' }
        ])

        // Backend returns travel/customer/qualification as separate top-level
        // fields on every turn (not nested under "lead"), so the panel
        // updates live from message one.
        setLead({
          travel: data.travel,
          customer: data.customer,
          qualification: data.qualification
        })
      } catch (err) {
        setError(err.message || 'Something went wrong talking to the assistant.')
      } finally {
        setIsSending(false)
        sendingRef.current = false
      }
    },
    [conversationId]
  )

  return (
    <div className="app-shell">
      <header className="app-header">
        <span className="mark">Wayfare</span>
        <span className="tagline">Travel Lead Assistant</span>
      </header>

      <div className="app-body">
        <ChatWindow
          messages={messages}
          onSend={handleSend}
          isSending={isSending}
          error={error}
        />
        <div className="perforation board-pane">
          <FieldPanel lead={lead} />
        </div>
      </div>
    </div>
  )
}
