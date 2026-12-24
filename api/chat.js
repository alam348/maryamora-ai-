
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {
    const {
      message,
      history = [],
      provider = "gemini",
      model
    } = req.body || {};

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    const instructions =
      "You are MARYAMORA AI, a helpful, friendly and intelligent assistant. Answer clearly in the same language as the user. Help with questions, writing, coding, translation, explanations and general tasks.";

    // Prepare chat history
    const validHistory = [];

    if (Array.isArray(history)) {
      history.slice(-20).forEach(item => {
        if (!item) return;

        const text =
          item.content ||
          item.text ||
          item.parts?.[0]?.text ||
          "";

        if (typeof text !== "string" || !text.trim()) {
          return;
        }

        let role = item.role;

        if (role === "assistant") {
          role = "model";
        }

        if (role !== "user" && role !== "model") {
          return;
        }

        validHistory.push({
          role,
          text
        });
      });
    }

    // OPENAI CHAT
    if (provider === "openai") {
      const apiKey = process.env.OPENAI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenAI API key is missing in Vercel."
        });
      }

      const allowedModels = [
        "gpt-6-luna",
        "gpt-6.2-sol",
        "gpt-6.3-astra"
      ];

      const selectedModel =
        allowedModels.includes(model)
          ? model
          : "gpt-6-luna";

      const input = validHistory.map(item => ({
        role: item.role === "model" ? "assistant" : "user",
        content: item.text
      }));

      input.push({
        role: "user",
        content: message
      });

      const response = await fetch(
        "https://api.openai.com/v1/responses",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: selectedModel,
            instructions,
            input,
            max_output_tokens: 4096
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          error:
            data.error?.message ||
            "OpenAI API request failed."
        });
      }

      const answer =
        data.output_text ||
        data.output
          ?.flatMap(item => item.content || [])
          .filter(part => part.type === "output_text")
          .map(part => part.text || "")
          .join("")
          .trim() ||
        "";

      if (!answer) {
        return res.status(500).json({
          error: "OpenAI returned an empty response."
        });
      }

      return res.status(200).json({
        answer,
        provider: "openai",
        model: selectedModel
      });
    }

    // GEMINI CHAT
    if (provider !== "gemini") {
      return res.status(400).json({
        error: "Unsupported AI provider."
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Gemini API key is missing in Vercel."
      });
    }

    const contents = validHistory.map(item => ({
      role: item.role,
      parts: [{ text: item.text }]
    }));

    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" +
      encodeURIComponent(apiKey),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          contents,
          systemInstruction: {
            parts: [{ text: instructions }]
          },
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 4096
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error:
          data.error?.message ||
          "Gemini API request failed."
      });
    }

    const answer =
      data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("")
        .trim() || "";

    if (!answer) {
      return res.status(500).json({
        error: "Gemini returned an empty response."
      });
    }

    return res.status(200).json({
      answer,
      provider: "gemini",
      model: "gemini-3.5-flash-lite"
    });

  } catch (error) {
    console.error("MARYAMORA AI Error:", error);

    return res.status(500).json({
      error: "Server error: " + error.message
    });
  }
}
