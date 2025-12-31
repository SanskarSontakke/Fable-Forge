import { GoogleGenAI, Modality, FunctionDeclaration, Type, Tool } from "@google/genai";
import { decodeBase64, decodeAudioData } from "../utils/audio";

const API_KEY = process.env.API_KEY || '';

// Initialize the client
const ai = new GoogleGenAI({ apiKey: API_KEY });

const updateStoryTool: FunctionDeclaration = {
  name: "update_story",
  description: "Updates the current story content based on user feedback. MUST be called with the FULL updated story text.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      new_content: {
        type: Type.STRING,
        description: "The complete, rewritten story text."
      }
    },
    required: ["new_content"]
  }
};

export const generateStoryFromImage = async (
  imageBase64: string,
  length: 'Short' | 'Medium' | 'Long' = 'Medium',
  onStream?: (text: string) => void
): Promise<{ story: string; mood: string }> => {
  if (!API_KEY) throw new Error("API Key is missing");

  // Remove data URL prefix if present for the API call
  const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');

  const lengthInstruction = 
    length === 'Short' ? "Keep the story opening concise, around 50-75 words." :
    length === 'Long' ? "Write a detailed and extensive opening, around 300 words, diving deep into the atmosphere." :
    "Write a standard opening paragraph, around 150 words.";

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/jpeg', // Assuming jpeg for simplicity, or detect from string
              data: cleanBase64
            }
          },
          {
            text: `Analyze the mood, lighting, and details of this image. Based on this analysis, ghostwrite a compelling, atmospheric opening paragraph for a story set in this world. Focus on sensory details and setting the scene. ${lengthInstruction} Also determine the best ambient sound category for this scene from the following list: 'rain', 'forest', 'city', 'fire', 'ocean', 'wind', 'mysterious'.`
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            storyText: {
              type: Type.STRING,
              description: "The ghostwritten story paragraph."
            },
            mood: {
              type: Type.STRING,
              description: "The ambient sound category.",
              enum: ["rain", "forest", "city", "fire", "ocean", "wind", "mysterious"]
            }
          },
          required: ["storyText", "mood"]
        }
      }
    });

    const json = JSON.parse(response.text || "{}");
    return {
      story: json.storyText || "No story generated.",
      mood: json.mood || "mysterious"
    };

  } catch (error) {
    console.error("Story generation error:", error);
    // Fallback if JSON parsing fails or model refuses
    return { story: "The forge flickered, and the story remained untold. Please try again.", mood: "mysterious" };
  }
};

export const generateStoryVariations = async (
  currentStory: string,
  imageBase64: string
): Promise<string[]> => {
  if (!API_KEY) throw new Error("API Key is missing");

  const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: cleanBase64
            }
          },
          {
            text: `The current story opening is: "${currentStory}".
            Generate 3 distinct, alternative opening paragraphs for a story based on this image. 
            Vary the tone, perspective, or focus for each variation. 
            Return them as a list of strings.`
          }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            variations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "The list of story variations."
            }
          },
          required: ["variations"]
        }
      }
    });

    const json = JSON.parse(response.text || "{}");
    return json.variations || [];
  } catch (error) {
    console.error("Variation generation error:", error);
    return [];
  }
};

export const generateSpeech = async (text: string): Promise<AudioBuffer> => {
  if (!API_KEY) throw new Error("API Key is missing");

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' }, // Expressive voice
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    
    if (!base64Audio) {
      throw new Error("No audio data received");
    }

    const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    const audioBytes = decodeBase64(base64Audio);
    const audioBuffer = await decodeAudioData(audioBytes, audioContext);
    
    return audioBuffer;

  } catch (error) {
    console.error("Speech generation error:", error);
    throw error;
  }
};

// Helper to get raw bytes for component-level context management
export const fetchSpeechBytes = async (text: string): Promise<Uint8Array> => {
  if (!API_KEY) throw new Error("API Key is missing");
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash-preview-tts",
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });
  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) throw new Error("No audio data received");
  return decodeBase64(base64Audio);
}

export const transcribeAudio = async (audioBase64: string, mimeType: string = 'audio/webm'): Promise<string> => {
  if (!API_KEY) throw new Error("API Key is missing");

  // Remove data URL prefix if present
  const cleanBase64 = audioBase64.replace(/^data:audio\/\w+;base64,/, '');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-native-audio-preview-09-2025',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: mimeType,
              data: cleanBase64
            }
          },
          {
            text: "Transcribe the spoken words in this audio verbatim. Output only the text."
          }
        ]
      }
    });

    return response.text || "";
  } catch (error) {
    console.error("Transcription error:", error);
    throw error;
  }
}

export const sendMultiModalMessage = async (
  history: { role: 'user' | 'model'; text: string }[],
  newMessage: string,
  imageBase64?: string | null,
  currentStory?: string
): Promise<{ text: string, newStory?: string }> => {
  if (!API_KEY) throw new Error("API Key is missing");

  // Construct the full prompt including history context manually.
  const contents = history.map(h => ({
    role: h.role,
    parts: [{ text: h.text }]
  }));

  const currentParts: any[] = [{ text: newMessage }];
  
  // If an image is provided for this specific turn, attach it.
  if (imageBase64) {
     const cleanBase64 = imageBase64.replace(/^data:image\/(png|jpeg|jpg|webp);base64,/, '');
     currentParts.unshift({
        inlineData: {
          mimeType: 'image/jpeg',
          data: cleanBase64
        }
     });
  }

  contents.push({
    role: 'user',
    parts: currentParts
  });

  // Prepare config with tools if story exists
  const config: any = {};
  if (currentStory) {
    config.tools = [{ functionDeclarations: [updateStoryTool] }];
    config.systemInstruction = `You are a creative writing assistant. 
    The current story content is:\n"${currentStory}"\n
    If the user asks to modify the story, rewrite it and use the 'update_story' tool to save the changes. 
    Always pass the FULL updated story text to the tool, not just the changes.`;
  }

  const response = await ai.models.generateContent({
    model: 'gemini-3-pro-preview',
    contents: contents,
    config: config
  });

  let newStory: string | undefined;
  
  // Check for function calls
  const functionCalls = response.functionCalls;
  if (functionCalls && functionCalls.length > 0) {
     const updateCall = functionCalls.find(fc => fc.name === 'update_story');
     if (updateCall) {
        newStory = (updateCall.args as any).new_content;
     }
  }

  // Safely extract text from candidate parts to avoid getter warning when non-text parts exist
  let responseText = "";
  if (response.candidates && response.candidates[0] && response.candidates[0].content && response.candidates[0].content.parts) {
    responseText = response.candidates[0].content.parts
      .map(part => part.text || "")
      .join("");
  }

  return {
    text: responseText,
    newStory
  };
}

export const summarizeConversation = async (
  history: { role: 'user' | 'model'; text: string }[]
): Promise<string> => {
  if (!API_KEY) throw new Error("API Key is missing");

  const contents = history.map(h => ({
    role: h.role,
    parts: [{ text: h.text }]
  }));

  // Append the summarization request
  contents.push({
    role: 'user',
    parts: [{ text: "Summarize our conversation so far in a concise paragraph." }]
  });

  // Use Flash model for summarization tasks
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: contents,
  });

  return response.text || "Unable to summarize conversation.";
};