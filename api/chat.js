
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    const {
      message,
      history = [],
      provider = "gemini"
    } = req.body || {};

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    const instructions =
      "You are MARYAMORA AI, a helpful, friendly and intelligent assistant. " +
      "Answer clearly in the same language as the user. " +
      "Help with questions, writing, coding, translation, explanations and general tasks. " +
      "Be direct and avoid unnecessary repetition.";

    // PREPARE CHAT HISTORY
    const validHistory = [];

    if (Array.isArray(history)) {
      history.slice(-10).forEach(item => {
        if (!item) return;

        const content =
          item.content ||
          item.text ||
          item.parts?.[0]?.text ||
          "";

        if (typeof content !== "string" || !content.trim()) {
          return;
        }

        let role = item.role;

        if (role === "model") {
          role = "assistant";
        }

        if (role !== "user" && role !== "assistant") {
          return;
        }

        validHistory.push({
          role,
          content: content.slice(0, 6000)
        });
      });
    }

    const fetchOptions = {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json"
      }
    };

    // =================================
    // OPENAI AI
    // =================================

    if (provider === "openai") {
      const apiKey = process.env.OPENAI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenAI API key is missing in Vercel."
        });
      }

      const selectedModel = "gpt-4.1-mini";

      const input = [
        ...validHistory,
        {
          role: "user",
          content: message.trim()
        }
      ];

      const response = await fetch(
        "https://api.openai.com/v1/responses",
        {
          ...fetchOptions,
          headers: {
            ...fetchOptions.headers,
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: selectedModel,
            instructions,
            input,
            max_output_tokens: 1200
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("OpenAI API Error:", data);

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
        return res.status(502).json({
          error: "OpenAI returned an empty response."
        });
      }

      return res.status(200).json({
        answer,
        reply: answer,
        provider: "openai",
        model: selectedModel
      });
    }

    // =================================
    // OPENROUTER FREE AI
    // =================================

    if (provider === "openrouter") {
      const apiKey = process.env.OPENROUTER_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenRouter API key is missing in Vercel."
        });
      }

      const selectedModel = "openrouter/free";

      const messages = [
        {
          role: "system",
          content: instructions
        },
        ...validHistory,
        {
          role: "user",
          content: message.trim()
        }
      ];

      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          ...fetchOptions,
          headers: {
            ...fetchOptions.headers,
            Authorization: `Bearer ${apiKey}`,
            "HTTP-Referer": "https://maryamora-ai.vercel.app",
            "X-Title": "MARYAMORA AI"
          },
          body: JSON.stringify({
            model: selectedModel,
            messages,
            max_tokens: 1200
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error("OpenRouter API Error:", data);

        return res.status(response.status).json({
          error:
            data.error?.message ||
            "OpenRouter API request failed."
        });
      }

      const answer =
        typeof data.choices?.[0]?.message?.content === "string"
          ? data.choices[0].message.content.trim()
          : "";

      if (!answer) {
        return res.status(502).json({
          error: "OpenRouter returned an empty response. Please try again."
        });
      }

      return res.status(200).json({
        answer,
        reply: answer,
        provider: "openrouter",
        model: data.model || selectedModel
      });
    }

    // =================================
    // GEMINI AI
    // =================================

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

    const selectedModel = "gemini-3.5-flash-lite";

    const contents = validHistory.map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [
        {
          text: item.content
        }
      ]
    }));

    contents.push({
      role: "user",
      parts: [
        {
          text: message.trim()
        }
      ]
    });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        ...fetchOptions,
        body: JSON.stringify({
          contents,
          systemInstruction: {
            parts: [
              {
                text: instructions
              }
            ]
          },
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1200
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini API Error:", data);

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
      return res.status(502).json({
        error: "Gemini returned an empty response."
      });
    }

    return res.status(200).json({
      answer,
      reply: answer,
      provider: "gemini",
      model: selectedModel
    });

  } catch (error) {
    console.error("MARYAMORA AI Error:", error);

    if (error.name === "AbortError") {
      return res.status(504).json({
        error: "AI provider took too long. Please try again."
      });
    }

    return res.status(500).json({
      error: "Server error: " + error.message
    });

  } finally {
    clearTimeout(timeout);
  }
}
