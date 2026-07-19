import express from "express";
import rateLimit from "express-rate-limit";
import Lead from "../models/Lead.js";
import { getAssistantTurn } from "../services/llmService.js";

const router = express.Router();

// Production concern: prevent one client from hammering the LLM/DB.
// 20 messages/minute per IP is generous for a real chat but blocks abuse.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many messages. Please slow down and try again shortly." },
});

// A message is saveable as a lead once we have both real signal AND a
// way to follow up. Score alone isn't enough — no phone means no lead.
function isReadyToPersist(qualification, customer) {
  return (
    qualification?.qualificationStatus === "Lead" &&
    qualification?.leadScore >= 60 &&
    !!customer?.phone
  );
}

// Prevents two concurrent requests for the SAME conversation from racing
// each other's read-then-save cycle (e.g. a double-click, or a second
// browser tab open on the same conversation). Simple in-memory lock —
// fine for a single-instance deployment; would need Redis for multi-instance.
const activeConversations = new Set();

router.post("/chat", chatLimiter, async (req, res) => {
  const { conversationId: incomingId } = req.body;

  if (incomingId && activeConversations.has(incomingId)) {
    return res.status(429).json({
      error: "Still processing your last message — please wait a moment.",
    });
  }
  if (incomingId) activeConversations.add(incomingId);

  try {
    const { conversationId, message } = req.body;

    // --- Input validation (production apps must not trust the client) ---
    if (!conversationId || typeof conversationId !== "string") {
      return res.status(400).json({ error: "conversationId is required" });
    }
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "message is required" });
    }
    if (message.length > 2000) {
      return res.status(400).json({ error: "message is too long" });
    }

    // Load existing conversation if it exists, otherwise start fresh.
    let lead = await Lead.findOne({ conversationId });
    const priorMessages = lead ? lead.messages : [];

    // Only resend the last 8 raw messages to keep token cost (and latency)
    // roughly flat as the conversation grows, instead of resending the
    // entire thread every turn. Already-captured fields are passed
    // separately below so trimming never causes the model to "forget"
    // earlier details or re-ask for them.
    const recentMessages = priorMessages.slice(-8);

    const history = [
      ...recentMessages.map((m) => ({ role: m.role, text: m.text })),
      { role: "user", text: message.trim() },
    ];

    const knownState = lead
      ? {
          travel: lead.travel,
          customer: lead.customer,
          qualification: lead.qualification,
        }
      : null;

    // --- Call the model, with real error handling around the external API ---
    let result;
    try {
      result = await getAssistantTurn(history, knownState);
    } catch (aiError) {
      console.error("LLM call failed:", aiError.message);
      return res.status(502).json({
        error: "The assistant is temporarily unavailable. Please try again.",
      });
    }

    const { reply, travel, customer, qualification } = result;

    // Debug visibility: see exactly what the model extracted this turn,
    // before merge logic touches it. Useful for catching cases where a
    // field like specialRequirements should have been captured but wasn't.
    console.log("Model extracted this turn:", JSON.stringify({ travel, customer }));

    const updatedMessages = [
      ...priorMessages,
      { role: "user", text: message.trim() },
      { role: "model", text: reply },
    ];

    if (!lead) {
      lead = new Lead({ conversationId, messages: updatedMessages });
    } else {
      lead.messages = updatedMessages;
    }

    // Merge rather than overwrite, so a field already known isn't
    // accidentally nulled out by a turn that didn't mention it.
    lead.travel = { ...lead.travel.toObject(), ...stripNulls(travel) };
    lead.customer = { ...lead.customer.toObject(), ...stripNulls(customer) };
    lead.qualification = qualification;

    await lead.save();

    res.json({
      conversationId,
      reply,
      travel: lead.travel,
      customer: lead.customer,
      qualification: lead.qualification,
      persisted: isReadyToPersist(qualification, lead.customer),
    });
  } catch (err) {
    console.error("Unexpected error in /chat:", err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  } finally {
    if (incomingId) activeConversations.delete(incomingId);
  }
});

// Fetch a single conversation's current state (used to hydrate the side
// panel if the user refreshes the page).
router.get("/lead/:conversationId", async (req, res) => {
  try {
    const lead = await Lead.findOne({
      conversationId: req.params.conversationId,
    });
    if (!lead) return res.status(404).json({ error: "Not found" });
    res.json(lead);
  } catch (err) {
    console.error("Error fetching lead:", err);
    res.status(500).json({ error: "Something went wrong" });
  }
});

function stripNulls(obj = {}) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== null && v !== undefined)
  );
}

export default router;
