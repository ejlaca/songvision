const express = require("express");
const cors = require("cors");
const fetch = (...args) => import("node-fetch").then(({ default: f }) => f(...args));
const path = require("path");

const app = express();
app.use(cors());
app.use(express.json());

// Serve the frontend
app.use(express.static(path.join(__dirname, "../client")));

// ── Claude: interpret the song ──
app.post("/api/song-info", async (req, res) => {
  const { song, artist } = req.body;
  const query = artist ? `"${song}" by ${artist}` : `"${song}"`;

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-opus-4-6",
        max_tokens: 1000,
        messages: [
          {
            role: "user",
            content: `You are a music expert. The user wants to visualize the song ${query}.
If multiple songs share this title, choose the most popular/well-known one.
Respond ONLY with valid JSON, no markdown, no code fences:
{
  "title": "exact song title",
  "artist": "artist name",
  "year": "release year",
  "genre": "genre",
  "meaning": "2-3 sentences of poetic, evocative prose about the song's themes, mood, and emotional core",
  "imagePrompt": "A stunning, painterly artistic image that captures the essence of this song. Describe a vivid cinematic scene with rich lighting, atmosphere, and emotion. Be specific about colors, mood, and visual elements. Do NOT mention the song title or artist. 3-4 sentences suitable for an AI image generator."
}`,
          },
        ],
      }),
    });

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.error?.message || "Claude error" });

    const text = data.content.map((b) => b.text || "").join("");
    const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
    res.json(parsed);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Stability AI: generate image ──
app.post("/api/generate-image", async (req, res) => {
  const { prompt } = req.body;

  try {
    const response = await fetch(
      "https://api.stability.ai/v1/generation/stable-diffusion-xl-1024-v1-0/text-to-image",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.STABILITY_API_KEY}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          text_prompts: [
            { text: prompt, weight: 1 },
            { text: "text, watermark, logo, blurry, ugly, deformed", weight: -1 },
          ],
          cfg_scale: 8,
          height: 1024,
          width: 1024,
          steps: 30,
          samples: 1,
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: data.message || "Stability error" });

    const b64 = data.artifacts?.[0]?.base64;
    if (!b64) return res.status(500).json({ error: "No image returned" });

    res.json({ image: `data:image/png;base64,${b64}` });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Catch-all: serve frontend
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "../client/index.html"));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Songvision running on port ${PORT}`));
