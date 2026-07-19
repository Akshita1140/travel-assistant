import mongoose from "mongoose";

const leadSchema = new mongoose.Schema(
  {
    conversationId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    customer: {
      name: { type: String, default: null },
      phone: { type: String, default: null },
      email: { type: String, default: null },
    },
    travel: {
      destination: { type: String, default: null },
      departureCity: { type: String, default: null },
      travelDate: { type: String, default: null },
      travellers: { type: String, default: null }, // string, not Number — users say "family", "2 adults", "just me", not always a clean digit
      budget: { type: String, default: null },
      duration: { type: String, default: null },
      tripType: { type: String, default: null },
      specialRequirements: { type: String, default: null },
    },
    qualification: {
      leadScore: { type: Number, min: 0, max: 100, default: 0 },
      confidence: {
        type: String,
        enum: ["Low", "Medium", "High"],
        default: "Low",
      },
      qualificationStatus: {
        type: String,
        enum: ["Lead", "Exploratory", "Not a Lead"],
        default: "Not a Lead",
        index: true,
      },
      reason: { type: String, default: "" },
      summary: { type: String, default: "" },
    },
    // Full turn-by-turn history: needed to resend context to Gemini on
    // the next message, and useful for audit/debugging in production.
    messages: [
      {
        role: { type: String, enum: ["user", "model"], required: true },
        text: { type: String, required: true },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true } // adds createdAt / updatedAt automatically
);

export default mongoose.model("Lead", leadSchema);
