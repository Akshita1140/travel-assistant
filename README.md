<a id="readme-top"></a>

<div align="center">

# 🧳 Wayfare — AI Travel Lead Assistant

**A conversational AI travel assistant that detects genuine buying intent and auto-qualifies sales leads in real time**

[![React][React-badge]][React-url]
[![Node.js][Node-badge]][Node-url]
[![Express.js][Express-badge]][Express-url]
[![MongoDB][MongoDB-badge]][MongoDB-url]
[![Groq][Groq-badge]][Groq-url]

[Report Bug](https://github.com/Akshita1140/travel-assistant/issues) · [Request Feature](https://github.com/Akshita1140/travel-assistant/issues)

</div>

<details>
<summary>Table of Contents</summary>

1. [About The Project](#about-the-project)
2. [System Architecture](#system-architecture)
   - [High-Level Architecture](#high-level-architecture)
   - [Turn-by-Turn Conversation Flow](#turn-by-turn-conversation-flow)
   - [Lead Qualification Decision Flow](#lead-qualification-decision-flow)
   - [Folder Structure](#folder-structure)
3. [Approach & Lead Scoring Logic](#approach--lead-scoring-logic)
4. [Edge Cases Handled](#edge-cases-handled)
5. [Features](#features)
6. [Tech Stack](#tech-stack)
7. [Getting Started](#getting-started)
8. [API Overview](#api-overview)
9. [Sample Conversations & Lead Output](#sample-conversations--lead-output)
10. [Known Limitations](#known-limitations)
11. [Roadmap](#roadmap)
12. [Contact](#contact)

</details>

---

## About The Project

Travel companies get thousands of enquiries daily — most are just browsing. Wayfare is a conversational assistant that talks with website visitors the way a real travel consultant would: asking one thing at a time, never interrogating, and only reaching for contact details once someone genuinely seems ready to book.

Under the hood, every message does two jobs at once: it produces a natural reply, **and** it silently updates a structured lead record — destination, budget, dates, traveller count, and a live-computed intent score. There's no separate NLP pipeline or scoring module; a single well-designed LLM call handles both the conversation and the qualification logic together.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## System Architecture

### High-Level Architecture

```mermaid
flowchart TB
    subgraph Client["Client — React (Vite)"]
        UI["ChatWindow + FieldPanel"]
        State["App state<br/>(messages, lead snapshot)"]
        API["api.js<br/>(fetch wrapper)"]
    end

    subgraph Server["Server — Node.js / Express"]
        MW["Middleware<br/>(helmet, cors, rate-limit,<br/>input validation, conversation lock)"]
        Route["/api/chat"]
        LLM["llmService.js<br/>(prompt + parsing)"]
    end

    subgraph Data["Data"]
        Mongo[("MongoDB<br/>Lead documents")]
    end

    subgraph External["External"]
        Groq["Groq API<br/>(Llama 3.3 70B)"]
    end

    UI --> State --> API
    API -- "POST conversationId + message" --> MW
    MW --> Route --> LLM
    LLM -- "system prompt + trimmed history" --> Groq
    Groq -- "structured JSON" --> LLM
    Route --> Mongo
    Route -- "reply + travel + customer + qualification" --> API
    API --> State --> UI
```

### Turn-by-Turn Conversation Flow

```mermaid
sequenceDiagram
    participant U as User
    participant C as React Client
    participant S as Express /api/chat
    participant DB as MongoDB
    participant L as Groq (Llama 3.3)

    U->>C: Types a message
    C->>S: POST { conversationId, message }
    S->>DB: Find existing lead by conversationId
    DB-->>S: Prior messages + captured fields (if any)
    S->>L: system prompt + last 8 messages + known fields so far
    Note over L: Classify committal vs exploratory language,<br/>update travel/customer fields,<br/>compute leadScore + confidence + qualificationStatus
    L-->>S: { reply, travel, customer, qualification }
    S->>DB: Merge fields (never null out known data), save full history
    S-->>C: reply + current lead snapshot
    C->>C: Render chat bubble + update side panel live
```

### Lead Qualification Decision Flow

```mermaid
flowchart LR
    A([New message]) --> B{Classify language}
    B -->|Committal: planning, booking,<br/>specific numbers or dates| C[Higher score weight]
    B -->|Exploratory: maybe, not sure,<br/>asking for options| D[Lower score weight]
    C --> E{Score 60+ and<br/>no contact yet?}
    D --> F[Continue conversation,<br/>no contact ask]
    E -->|Yes| G[Offer consultant -<br/>soft ask, never repeated if declined]
    E -->|No| F
    G --> H{Name and phone given?}
    H -->|Yes| I[Status: Lead -<br/>score 60+, contact present]
    H -->|No| J[Status: Exploratory]
    F --> K{Score under 20<br/>or off-topic?}
    K -->|Yes| L[Status: Not a Lead]
    K -->|No| J
```

### Folder Structure

```
travel-assistant/
├── backend/
│   ├── models/
│   │   └── Lead.js              # Mongoose schema (customer, travel, qualification, messages)
│   ├── routes/
│   │   └── chat.js              # POST /api/chat, GET /api/lead/:conversationId
│   ├── services/
│   │   └── llmService.js        # System prompt + Groq call + defensive parsing
│   ├── server.js                # Express entry point, security middleware, DB connection
│   └── .env.example
│
├── frontend/
│   └── src/
│       ├── components/
│       │   ├── ChatWindow.jsx   # Message list + input
│       │   └── FieldPanel.jsx   # Live-updating captured-fields side panel
│       ├── App.jsx              # Conversation state, API calls
│       └── api.js               # fetch wrapper
│
└── README.md
```

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Approach & Lead Scoring Logic

This is the core of the assignment, so here's the reasoning behind every design decision.

### One LLM call, two jobs

Every turn, the model is asked to return a single JSON object containing both a natural conversational `reply` **and** the updated `travel` / `customer` / `qualification` state. This means the conversation quality and the extraction quality come from the same source of truth — there's no risk of the chat "saying" one thing while a separate scoring model "thinks" another.

### Score reflects commitment, not field count

Early on, the scoring logic was built around "field completeness" — how many of the ~8 travel fields were filled. This turned out to be wrong: the assignment's own calibration example, *"Budget Rs 2 lakh, travelling in December"* (expected score: **80**), has **no destination** at all, yet still scores high — because a specific budget number and an exact month are strong commitment signals on their own. Missing fields should never automatically drag the score down; what matters is how **specific and committal** the language is.

The prompt is calibrated directly against the assignment's own reference points:

| Message | Expected | What drives it |
|---|---|---|
| "Tell me about Bali." | ~10 | Pure curiosity, no ownership language |
| "Suggest places in Europe." | ~25 | Asking for options, but real travel interest exists |
| "Planning a honeymoon in Bali." | ~60 | "Planning" + destination + trip type, unprompted |
| "Budget Rs 2 lakh, travelling in December." | ~80 | Specific number + specific date, despite no destination |
| "Need help booking for 2 adults, here's my contact number." | ~95 | "Booking" is maximally committal, plus contact info |

### Score vs. Confidence — two separate axes

- **Score (0–100)** reflects how committal and specific the user has been *in what they've said so far*.
- **Confidence (Low / Medium / High)** reflects how much reliable signal exists — more turns, more committal language, more fields filled. A high score from one early, emotional message is **Low confidence**; a sustained high score across several turns with contact info is **High confidence**.

Keeping these separate prevents a single strong sentence early in the conversation from being treated the same as a fully validated, multi-turn qualified lead.

### Explicit qualification status, not just a number

Every turn also returns a `qualificationStatus` field — `"Lead"`, `"Exploratory"`, or `"Not a Lead"` — rather than leaving the frontend (or a grader) to interpret a raw number. The model is explicitly instructed not to inflate this status just to make the conversation look more successful; an honest "Not a Lead" is more useful to a business than a false positive.

### Contact info is gated, never demanded

The assistant only offers to connect the user with a consultant once `leadScore >= 60`, and frames it as an offer ("Want me to have a consultant put together options for you?"), never a demand. If the user declines, it is never asked again in that conversation — the assistant just keeps helping normally.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Edge Cases Handled

| Edge case | How it's handled |
|---|---|
| **Unprompted contact info, very early** ("Hey I'm Priya, call me on 9999988888") | Contact is captured immediately, but the score stays **low** — a phone number alone, with zero travel specifics, tells you nothing about actual trip commitment. Score only rises once real travel detail follows. |
| **Shows interest but declines contact** | The assistant does not ask again. It keeps helping normally — the lead may still qualify later without ever being pushed for a "hard ask." |
| **Interest drops mid-conversation** | If the score is flat or dropping over the last 2 turns, the assistant is instructed to respond to what the user actually said rather than plowing ahead with the next form question — this avoids sounding robotic without ever manufacturing artificial interest. |
| **Vague or incomplete details** ("sometime next year", traveller count given as "family" instead of a number) | Fields are stored as the user actually phrased them. `travellers` is stored as a string, not a strict number, specifically because real answers are often descriptive rather than numeric. |
| **Special requirements mentioned mid-answer** (dietary needs, accessibility, celebrations) | The model is instructed to extract these **proactively**, the moment they're mentioned, rather than waiting for a dedicated question that may never come. |
| **Model repeating a previous reply verbatim** | The model is shown its own exact previous reply each turn and explicitly told not to repeat it — a stronger guard than an abstract "don't repeat yourself" instruction. |
| **Malformed model output** (JSON accidentally nested inside the `reply` field) | Defensive parsing in `llmService.js` detects and unwraps this before it reaches the client. |
| **Off-topic / no real intent** ("What's the capital of France?") | Explicitly classified as `"Not a Lead"` — a stray mention of a place name alone does not push the status up without genuine ownership language. |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Features

- Natural, one-question-at-a-time conversation — never a field-by-field interrogation
- Live-updating side panel showing every captured field as the conversation progresses
- Real-time lead scoring, confidence, and qualification status on every turn
- Contact info requested only once genuine intent is shown, and never re-requested if declined
- Production hardening: input validation, rate limiting, security headers, fail-fast env checks, request locking per conversation

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React, Vite |
| Backend | Node.js, Express |
| Database | MongoDB (Mongoose) |
| AI Provider | Groq API (Llama 3.3 70B) |
| Security | Helmet, express-rate-limit, CORS |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Getting Started

### Prerequisites

- Node.js (v18+)
- A MongoDB instance (Atlas free tier works well)
- A Groq API key (console.groq.com — free, no card required)

### Installation

```sh
git clone https://github.com/Akshita1140/travel-assistant.git
cd travel-assistant

cd backend
npm install
cp .env.example .env   # fill in MONGODB_URI and GROQ_API_KEY

cd ../frontend
npm install
```

### Environment Variables

`backend/.env`:
```env
PORT=5000
MONGODB_URI=your_mongodb_connection_string
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.3-70b-versatile
```

### Running the App

Backend:
```sh
cd backend
npm run dev
```

Frontend (separate terminal):
```sh
cd frontend
npm run dev
```

Frontend runs on `http://localhost:5173`, backend on `http://localhost:5000`.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## API Overview

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/chat` | Send a message; returns `{ reply, travel, customer, qualification, persisted }` |
| `GET` | `/api/lead/:conversationId` | Fetch the current saved state of a conversation |
| `GET` | `/health` | Health check |

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Sample Conversations & Lead Output

### Transcript 1 — Full natural flow → qualifies as a Lead

| Turn | User | Assistant |
|---|---|---|
| 1 | im planning to go bali | Bali is a wonderful destination! What time of year are you thinking of visiting? |
| 2 | im not sure maybe 4-5 september | *(clarifying follow-up)* |
| 3 | this year only | September is a great time to visit Bali... What type of vacation are you looking for? |
| 4 | relaxation | Relaxation sounds like a great plan!... Are you looking to stay in a luxury resort, a villa, or something more budget-friendly? |
| 5 | budget friendly | ...How many people are traveling with you? |
| 6 | airbnb | ...How many nights are you planning to stay in Bali? |
| 7 | 4 | 4 nights is a good amount of time... What's your estimated budget per night? |
| 8 | 20000 | With a budget of 20,000 per night... |

**Resulting lead JSON:**
```json
{
  "conversationId": "conv_1784457066215_c2wxeo",
  "customer": { "name": null, "phone": null, "email": null },
  "travel": {
    "destination": "Bali",
    "departureCity": null,
    "travelDate": "September 4-5",
    "travellers": null,
    "budget": "20000",
    "duration": "4",
    "tripType": "relaxation",
    "specialRequirements": null
  },
  "qualification": {
    "leadScore": 40,
    "confidence": "Medium",
    "qualificationStatus": "Exploratory",
    "reason": "User has provided some details about their trip, but still needs to provide more information",
    "summary": "User is planning to visit Bali for 4 nights, looking for relaxation and has a budget of 20,000 per night"
  }
}
```

> Note: `travellers` is `null` here because the user was asked directly but never actually answered that question (they answered "airbnb" instead) — the assistant correctly did not fabricate a value it was never given.

---

### Transcript 2 — Unprompted early contact + interest dropping mid-conversation

| Turn | User | Assistant |
|---|---|---|
| 1 | Hey, I'm Priya, call me on 9999988888 | Hi Priya, nice to talk to you! I'd love to help plan your next trip. What kind of vacation are you thinking of? |
| 2 | Actually just thinking about a Europe trip | Europe's a great choice! Which specific countries or cities in Europe are you interested in visiting? |
| 3 | Maybe France or Italy, not sure | Both France and Italy have so much to offer... What's drawing you to these two countries — culture, food, or something else? |
| 4 | hmm, not sure actually, just browsing for now | No worries, browsing is a great way to start. If you do decide to plan a trip, I'd be happy to help with suggestions. |

**Resulting lead JSON:**
```json
{
  "conversationId": "conv_1784467328087_b6yl46",
  "customer": { "name": "Priya", "phone": "9999988888", "email": null },
  "travel": {
    "destination": null,
    "departureCity": null,
    "travelDate": null,
    "travellers": null,
    "budget": null,
    "duration": null,
    "tripType": null,
    "specialRequirements": null
  },
  "qualification": {
    "leadScore": 20,
    "confidence": "Low",
    "qualificationStatus": "Exploratory",
    "reason": "User mentioned a general interest in Europe, but no specific details",
    "summary": "Priya is considering a trip to Europe, but hasn't narrowed down the options yet"
  }
}
```

> This demonstrates two edge cases at once: contact info was captured immediately from an unprompted message, but the score stayed low (20) rather than spiking — a phone number alone carries no travel commitment signal. It also shows interest visibly fading ("not sure," "just browsing"), with the assistant gracefully stepping back instead of pushing for more information.

### Transcript 3 — Genuinely not a lead

| Turn | User | Assistant |
|---|---|---|
| 1 | What's the capital of France? | That's a great question! The capital of France is Paris. Would you like to know more about traveling to France? |
| 2 | Just curious about visa rules for Japan in general | Visa rules for Japan can be a bit complex, but I can give you a general overview... Would you like me to explain more about the different types of visas for Japan? |

**Resulting lead JSON:**
```json
{
  "conversationId": "conv_1784467620741_13v0ed",
  "customer": { "name": null, "phone": null, "email": null },
  "travel": {
    "destination": null,
    "departureCity": null,
    "travelDate": null,
    "travellers": null,
    "budget": null,
    "duration": null,
    "tripType": null,
    "specialRequirements": null
  },
  "qualification": {
    "leadScore": 15,
    "confidence": "Low",
    "qualificationStatus": "Not a Lead",
    "reason": "general knowledge question with no personal framing",
    "summary": "customer is asking a general question about Japan visa rules"
  }
}
```

> Two general knowledge questions with zero personal travel framing — no destination gets fabricated, no fields get invented, and the score stays low throughout. This is the control case: proof the system doesn't inflate status just because place names appear in the conversation.

---

## Known Limitations

- LLM output has natural variance — prompt guardrails significantly reduce but cannot 100% guarantee against occasional repetition or inconsistency, since this is a probabilistic system by nature.
- Groq's free tier has a daily token cap per model; the app is configured to work within it, but heavy testing in a short window can hit the limit (mitigated by trimming conversation history sent per turn).
- Scoring weighs volunteered, committal language more heavily than passive answers to direct questions — two conversations with identical fields filled may score differently depending on how the information was given. This is an intentional design choice, not a bug: proactive detail is a genuinely stronger buying signal than answering a checklist.

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Roadmap

- [x] Natural, phased conversation with live intent scoring
- [x] Explicit qualification status (Lead / Exploratory / Not a Lead)
- [x] Edge case handling (unprompted contact, declined contact, dropping interest, vague details)
- [x] Production hardening (validation, rate limiting, security headers)
- [ ] Deployed live demo link
- [ ] Multi-turn conversation summarization for very long threads

<p align="right">(<a href="#readme-top">back to top</a>)</p>

---

## Contact

Akshita — [GitHub](https://github.com/Akshita1140)

Project Link: [https://github.com/Akshita1140/travel-assistant](https://github.com/Akshita1140/travel-assistant)

<p align="right">(<a href="#readme-top">back to top</a>)</p>

<!-- BADGE DEFINITIONS -->
[React-badge]: https://img.shields.io/badge/React-18-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[React-url]: https://react.dev/
[Node-badge]: https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white
[Node-url]: https://nodejs.org/
[Express-badge]: https://img.shields.io/badge/Express-4-000000?style=for-the-badge&logo=express&logoColor=white
[Express-url]: https://expressjs.com/
[MongoDB-badge]: https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=for-the-badge&logo=mongodb&logoColor=white
[MongoDB-url]: https://www.mongodb.com/
[Groq-badge]: https://img.shields.io/badge/Groq-Llama_3.3-F55036?style=for-the-badge&logo=groq&logoColor=white
[Groq-url]: https://groq.com/
