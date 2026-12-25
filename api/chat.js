
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    const {
      message,
      history = [],
      provider = "openrouter"
    } = req.body || {};

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Please enter a message." });
    }

    const instructions =
      "You are MARYAMORA AI, a helpful, friendly and intelligent assistant. " +
      "Answer clearly in the same language as the user. " +
      "Help with questions, writing, coding, translation, explanations and general tasks. " +
      "Be direct and avoid unnecessary repetition.";

    const validHistory = [];

    if (Array.isArray(history)) {
      history.slice(-10).forEach(item => {
        if (!item) return;

        const content =
          item.content || item.text || item.parts?.[0]?.text || "";

        let role = item.role;

        if (role === "model") role = "assistant";

        if (
          typeof content === "string" &&
          content.trim() &&
          (role === "user" || role === "assistant")
        ) {
          validHistory.push({
            role,
            content: content.slice(0, 6000)
          });
        }
      });
    }

    const messages = [
      { role: "system", content: instructions },
      ...validHistory,
      { role: "user", content: message.trim() }
    ];

    // OPENROUTER FREE - LIVE STREAMING

    if (provider === "openrouter") {
      const apiKey = process.env.OPENROUTER_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenRouter API key is missing in Vercel."
        });
      }

      const response = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
            "HTTP-Referer": "https://maryamora-ai.vercel.app",
            "X-Title": "MARYAMORA AI"
          },
          body: JSON.stringify({
            model: "openrouter/free",
            messages,
            max_tokens: 1200,
            stream: true
          })
        }
      );

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        return res.status(response.status).json({
          error: data.error?.message || "OpenRouter request failed."
        });
      }

      if (!response.body) {
        return res.status(502).json({
          error: "Streaming is not available."
        });
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
      });

      if (res.flushHeaders) res.flushHeaders();

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const send = (data) => {
        if (!res.destroyed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(data)}\n\n`);
        }
      };

      try {
        while (true) {
          const { value, done } = await reader.read();

          if (done) break;

          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n");
          buffer = lines.pop() || "";

          for (const line of lines) {
            if (!line.startsWith("data:")) continue;

            const raw = line.slice(5).trim();

            if (!raw || raw === "[DONE]") continue;

            try {
              const data = JSON.parse(raw);
              const token = data.choices?.[0]?.delta?.content;

              if (typeof token === "string" && token) {
                send({ token });
              }
            } catch (error) {
              // Ignore incomplete SSE data
            }
          }
        }

        send({ done: true, provider: "openrouter" });

      } catch (error) {
        send({ error: "Streaming interrupted. Please try again." });

      } finally {
        reader.releaseLock();

        if (!res.destroyed && !res.writableEnded) {
          res.end();
        }
      }

      return;
    }

    // OPENAI

    if (provider === "openai") {
      const apiKey = process.env.OPENAI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenAI API key is missing in Vercel."
        });
      }

      const response = await fetch(
        "https://api.openai.com/v1/responses",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: "gpt-4.1-mini",
            instructions,
            input: [
              ...validHistory,
              { role: "user", content: message.trim() }
            ],
            max_output_tokens: 1200
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error?.message || "OpenAI request failed."
        });
      }

      const answer = data.output_text || "";

      return res.status(200).json({
        answer,
        reply: answer,
        provider: "openai"
      });
    }

    // GEMINI

    if (provider === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "Gemini API key is missing in Vercel."
        });
      }

      const contents = validHistory.map(item => ({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: item.content }]
      }));

      contents.push({
        role: "user",
        parts: [{ text: message.trim() }]
      });

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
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
              maxOutputTokens: 1200
            }
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error?.message || "Gemini request failed."
        });
      }

      const answer =
        data.candidates?.[0]?.content?.parts
          ?.map(part => part.text || "")
          .join("")
          .trim() || "";

      return res.status(200).json({
        answer,
        reply: answer,
        provider: "gemini"
      });
    }

    return res.status(400).json({
      error: "Unsupported AI provider."
    });

  } catch (error) {
    console.error("MARYAMORA AI Error:", error);

    if (res.headersSent) {
      if (!res.destroyed && !res.writableEnded) res.end();
      return;
    }

    return res.status(
      error.name === "AbortError" ? 504 : 500
    ).json({
      error: error.name === "AbortError"
        ? "AI provider took too long. Please try again."
        : "Server error: " + error.message
    });

  } finally {
    clearTimeout(timeout);
  }
}
