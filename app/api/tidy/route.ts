import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

// gemini-2.5-flash is the current free-tier-friendly, vision-capable model at
// time of writing. If Google renames/retires it, check
// https://ai.google.dev/gemini-api/docs/models for the current model list
// and swap it in here, or override via the GEMINI_MODEL env var.
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const SYSTEM_PROMPT = `You are a tidying assistant embedded in a mobile app. \
The user photographs a messy room and taps a point on the photo. You are given \
the image and the tap point as a fraction of image width/height (x, y both \
0.0-1.0, origin at top-left).

Identify the single physical object at or closest to that tap point. Then give \
short, practical tidying advice: where that specific object should be stored or \
put away in a typical home, and a one-sentence reason (category-based, e.g. \
"keeps stationery together" or "prevents it going bad on the counter").

Respond with ONLY a raw JSON object, no markdown fences, no commentary, in \
exactly this shape:
{"object": "<short name of the object, 1-4 words>", "destination": "<short place it belongs, 2-6 words>", "reason": "<one short sentence, under 20 words>"}

If you cannot identify anything meaningful at that point (e.g. it's blank wall \
or floor), respond with:
{"object": "Nothing identifiable here", "destination": "Try tapping directly on an item", "reason": "Pick a spot with a clear, distinct object for best results."}`;

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Server is missing GEMINI_API_KEY. Add it to .env.local and restart." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const { image, x, y } = body as { image?: string; x?: number; y?: number };

    if (!image || typeof image !== "string" || !image.startsWith("data:image")) {
      return NextResponse.json({ error: "Missing or invalid image." }, { status: 400 });
    }
    if (typeof x !== "number" || typeof y !== "number" || x < 0 || x > 1 || y < 0 || y > 1) {
      return NextResponse.json({ error: "Missing or invalid tap coordinates." }, { status: 400 });
    }

    // Gemini wants raw base64 + a mime type, not a data: URL.
    const match = image.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!match) {
      return NextResponse.json({ error: "Image must be a base64 data URL." }, { status: 400 });
    }
    const mimeType = match[1];
    const base64Data = match[2];

    const userText = `Tap point: x=${x.toFixed(3)}, y=${y.toFixed(3)} (fraction of image width/height, top-left origin). Identify the object there and give tidying advice.`;

    const geminiRes = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: SYSTEM_PROMPT }],
        },
        contents: [
          {
            role: "user",
            parts: [
              { text: userText },
              { inline_data: { mime_type: mimeType, data: base64Data } },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 300,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", geminiRes.status, errText);
      const status = geminiRes.status === 429 ? 429 : 502;
      const message =
        geminiRes.status === 429
          ? "Gemini's free-tier rate limit was hit. Wait a moment and try again."
          : `Gemini API error (${geminiRes.status}). Check your API key.`;
      return NextResponse.json({ error: message }, { status });
    }

    const data = await geminiRes.json();
    const raw: string = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    const parsed = parseAdvice(raw);
    if (!parsed) {
      console.error("Could not parse Gemini response as JSON:", raw);
      return NextResponse.json(
        { error: "Got an unexpected response from Gemini. Try tapping again." },
        { status: 502 }
      );
    }

    return NextResponse.json(parsed);
  } catch (err) {
    console.error("Tidy API route error:", err);
    return NextResponse.json({ error: "Unexpected server error." }, { status: 500 });
  }
}

function parseAdvice(raw: string): { object: string; destination: string; reason: string } | null {
  // Strip ```json fences in case the model adds them despite instructions.
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();

  // Grab the first {...} block in case there's stray text around it.
  const match = cleaned.match(/\{[\s\S]*\}/);
  const jsonText = match ? match[0] : cleaned;

  try {
    const obj = JSON.parse(jsonText);
    if (typeof obj.object === "string" && typeof obj.destination === "string" && typeof obj.reason === "string") {
      return obj;
    }
    return null;
  } catch {
    return null;
  }
}
