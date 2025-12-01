import { GoogleGenAI } from "@google/genai";

const getClient = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
      throw new Error("API Key not found");
  }
  return new GoogleGenAI({ apiKey });
};

export const analyzeTexture = async (base64Image: string, mimeType: string) => {
  try {
    const ai = getClient();
    const prompt = `
    Analyze this texture image used in game development or 3D rendering.
    
    Provide a concise technical breakdown in Markdown format with the following sections:
    1. **Visual Description**: What does it look like? (e.g., rusty metal, mossy rock).
    2. **Material Properties Estimated**: Roughness, Metallicity, Normal details.
    3. **Suggested Usage**: Where would this fit best in a game environment?
    
    Keep it professional and brief.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
            {
                inlineData: {
                    mimeType: mimeType,
                    data: base64Image
                }
            },
            { text: prompt }
        ]
      }
    });

    return response.text;
  } catch (error) {
    console.error("Gemini Analysis Error:", error);
    throw new Error("Failed to analyze texture.");
  }
};
