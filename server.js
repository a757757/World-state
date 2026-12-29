
import express from "express";
import dotenv from "dotenv";

dotenv.config();

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use(express.static("."));

app.post("/api/advisor", async (req, res) => {
  try {
    const { message, country, date, economy, politics, diplomacy, policies, events } = req.body;

    if (!process.env.AI_API_KEY || !process.env.AI_API_URL || !process.env.AI_MODEL) {
      return res.status(503).json({
        error: "AI is not configured. Set AI_API_URL, AI_API_KEY and AI_MODEL in .env."
      });
    }

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "A message is required." });
    }

    const systemPrompt = `
You are the strategic government adviser in WORLDSTATE, a geopolitical simulation game.

You advise the player who governs ${country || "their country"}.
Simulation date: ${date || "Unknown"}.

Use the supplied simulation data. Be analytical, realistic and clear.
Explain trade-offs, uncertainty, second-order consequences and possible unintended effects.
Do not claim an action has happened unless the game state confirms it.
Distinguish real-world facts from assumptions in the simulation.
Do not invent statistics or pretend to have live intelligence.
For territorial disputes and conflicts, focus on high-level political, diplomatic,
humanitarian and economic consequences. Do not provide operational attack instructions.

Current economy:
${JSON.stringify(economy || {})}

Current politics:
${JSON.stringify(politics || {})}

Diplomacy:
${JSON.stringify(diplomacy || {})}

Policies:
${JSON.stringify(policies || [])}

Recent events:
${JSON.stringify(events || [])}
`;

    const response = await fetch(process.env.AI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${process.env.AI_API_KEY}`
      },
      body: JSON.stringify({
        model: process.env.AI_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: message.trim() }
        ],
        temperature: 0.6
      })
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("AI provider error:", response.status, detail);
      return res.status(502).json({ error: "The AI provider returned an error." });
    }

    const data = await response.json();
    const reply = data.choices?.[0]?.message?.content;

    if (!reply) {
      return res.status(502).json({ error: "The AI provider returned an empty response." });
    }

    res.json({ reply });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: "The adviser service encountered an error." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`WORLDSTATE running at http://localhost:${PORT}`);
});
