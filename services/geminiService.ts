import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const generateMovieTitle = async (difficulty: 'easy' | 'medium' | 'hard' = 'medium'): Promise<string> => {
  try {
    const prompt = `Generate a random popular Bollywood (Indian Hindi) movie title from the last 30 years.
    Difficulty level: ${difficulty}.
    Rules:
    1. Return ONLY the movie title.
    2. No release years, no explanations, no quotes.
    3. Use standard English alphabet characters only.
    4. Do not include obscure indie movies, keep it mainstream/popular.
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });

    const text = response.text;
    if (!text) return "Sholay"; 
    
    // Clean up: Remove quotes, extra spaces, special chars that might break the game
    return text.trim().replace(/['"]/g, '').replace(/[^a-zA-Z0-9 ]/g, '');
  } catch (error) {
    console.error("Gemini API Error:", error);
    const fallbacks = ["3 Idiots", "Dangal", "Lagaan", "Sholay", "Queen", "Drishyam"];
    return fallbacks[Math.floor(Math.random() * fallbacks.length)];
  }
};