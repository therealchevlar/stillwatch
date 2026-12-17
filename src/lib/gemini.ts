import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | undefined;

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  client ??= new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
  return client;
}

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

export type VerifyResult = {
  verified: boolean;
  verdict: "confirmed" | "uncertain" | "dismissed";
  summary: string;
  confidenceNote: string;
};

export async function verifyDetectionFrame(params: {
  imageBase64: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  ruleName: string;
  targetObject: string;
  semanticQuery?: string;
  count: number;
}): Promise<VerifyResult> {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(
      "GEMINI_API_KEY is not configured on the server.",
    );
  }

  const prompt = params.semanticQuery?.trim()
    ? `Rule name: "${params.ruleName}". Local detector found ${params.count} "${params.targetObject}" candidate(s). Verify whether the scene matches this condition: "${params.semanticQuery.trim()}". Describe concisely what is actually visible.`
    : `Rule name: "${params.ruleName}". Local detector flagged ${params.count} "${params.targetObject}" candidate(s). Confirm whether this appears to be a genuine detection or a false positive, and summarize the scene in one concise sentence.`;

  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    system_instruction:
      "You are a precise visual verification assistant for a local camera monitor. Inspect the single triggered snapshot objectively. Do not guess personal identities. Keep the summary factual and concise (under 25 words).",
    input: [
      {
        type: "image",
        mime_type: params.mimeType,
        data: params.imageBase64,
      },
      {
        type: "text",
        text: prompt,
      },
    ],
    generation_config: {
      thinking_level: "low",
    },
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: {
        type: "object",
        properties: {
          verified: {
            type: "boolean",
            description:
              "True if the image plausibly confirms the rule or semantic query; false if it looks like a false alarm.",
          },
          verdict: {
            type: "string",
            enum: ["confirmed", "uncertain", "dismissed"],
            description: "Overall verification verdict.",
          },
          summary: {
            type: "string",
            description: "Concise one-sentence description of what is visible.",
          },
          confidenceNote: {
            type: "string",
            description:
              "Short note on lighting, occlusion, or ambiguity if any.",
          },
        },
        required: ["verified", "verdict", "summary", "confidenceNote"],
      },
    },
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error("Empty verification response from Gemini.");
  }
  return JSON.parse(text) as VerifyResult;
}
