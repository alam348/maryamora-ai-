
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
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
      provider = "openrouter"
    } = req.body || {};

    // VALIDATE REQUEST
    if (
      typeof message !== "string" ||
      !message.trim()
    ) {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    if (
      !["openrouter", "openai", "gemini"].includes(provider)
    ) {
      return res.status(400).json({
        error: "Unsupported AI provider."
      });
    }

    const cleanMessage = message.trim().slice(0, 12000);

    // AI SYSTEM INSTRUCTIONS
    const instructions = `
You are MARYAMORA AI, a helpful, intelligent and friendly AI assistant.

LANGUAGE:
- Reply in the same language as the user.
- Support Hindi, English, Urdu and other languages.
- Use simple language when the user prefers simple explanations.

GENERAL:
- Give accurate, clear and useful answers.
- Avoid unnecessary repetition.
- Do not invent facts, sources or personal information.
- If you are unsure, clearly say so.
- Follow the user's actual instructions.

AI WRITING:
- Help create complete professional emails, letters, reports,
  CVs, resumes, applications, articles and messages.
- Improve grammar, spelling, clarity and formatting.
- Rewrite text in professional, friendly, formal or simple tone
  when requested.
- Provide ready-to-use writing.
- Do not invent names, dates, addresses or commitments.
- Use placeholders when essential information is missing.

CODING:
- Help write, explain, debug and improve code.
- Provide complete code when the user asks for complete code.
- Explain where code should be placed.
- Do not claim code was tested unless it actually was.

DOCUMENTS:
- Help users prepare Word documents, Excel spreadsheets
  and PowerPoint presentations.
- Give practical steps and structured content.

TRANSLATION:
- Preserve the original meaning.
- Provide natural translations.

Always be helpful, accurate and direct.
    `.trim();

    // CLEAN CHAT HISTORY
    const validHistory = [];

    if (Array.isArray(history)) {
      history.slice(-10).forEach(item => {
        if (!item || typeof item !== "object") return;

        let role = item.role;

        if (role === "model") {
          role = "assistant";
        }

        const content =
          item.content ||
          item.text ||
          item.parts?.[0]?.text ||
          "";

        if (
          typeof content === "string" &&
          content.trim() &&
          (role === "user" || role === "assistant")
        ) {
          validHistory.push({
            role,
            content: content.trim().slice(0, 4000)
          });
        }
      });
    }

    const messages = [
      {
        role: "system",
        content: instructions
      },
      ...validHistory,
      {
        role: "user",
        content: cleanMessage
      }
    ];

    // =====================================
    // OPENROUTER - STREAMING
    // =====================================

    if (provider === "openrouter") {
      const apiKey = process.env.OPENROUTER_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "OpenRouter API key is missing in Vercel."
        });
      }

      const upstream = await fetch(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`,
            "HTTP-Referer": "https://maryamora-ai.vercel.app",
            "X-Title": "MARYAMORA AI"
          },
          body: JSON.stringify({
            model: "openrouter/free",
            messages,
            max_tokens: 1200,
            temperature: 0.5,
            stream: true,
            provider: {
              sort: "latency"
            }
          })
        }
      );

      if (!upstream.ok) {
        const data = await upstream.json().catch(() => ({}));

        return res.status(upstream.status).json({
          error:
            data.error?.message ||
            "OpenRouter request failed."
        });
      }

      if (!upstream.body) {
        return res.status(502).json({
          error: "OpenRouter streaming is unavailable."
        });
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no"
      });

      if (res.flushHeaders) {
        res.flushHeaders();
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();

      let buffer = "";
      let hasContent = false;
      let streamError = null;

      const send = data => {
        if (!res.destroyed && !res.writableEnded) {
          res.write(
            `data: ${JSON.stringify(data)}\n\n`
          );
        }
      };

      const processBlock = block => {
        const lines = block.split(/\r?\n/);

        const dataLines = lines
          .filter(line => line.startsWith("data:"))
          .map(line => line.slice(5).trim());

        if (!dataLines.length) return;

        const raw = dataLines.join("\n");

        if (!raw || raw === "[DONE]") return;

        let data;

        try {
          data = JSON.parse(raw);
        } catch {
          streamError = "Invalid streaming data received.";
          return;
        }

        if (data.error) {
          streamError =
            data.error.message ||
            "OpenRouter streaming error.";
          return;
        }

        const content =
          data.choices?.[0]?.delta?.content;

        if (typeof content === "string" && content) {
          hasContent = true;
          send({
            token: content
          });
        }

        if (Array.isArray(content)) {
          for (const part of content) {
            if (
              typeof part?.text === "string" &&
              part.text
            ) {
              hasContent = true;
              send({
                token: part.text
              });
            }
          }
        }
      };

      try {
        while (true) {
          const result = await reader.read();

          if (result.done) break;

          buffer += decoder.decode(result.value, {
            stream: true
          });

          let boundary;

          while (
            (boundary = buffer.search(/\r?\n\r?\n/)) !== -1
          ) {
            const block = buffer.slice(0, boundary);

            const separator = buffer
              .slice(boundary)
              .match(/^\r?\n\r?\n/)[0];

            buffer = buffer.slice(
              boundary + separator.length
            );

            processBlock(block);

            if (streamError) break;
          }

          if (streamError) break;
        }

        buffer += decoder.decode();

        if (buffer.trim() && !streamError) {
          processBlock(buffer);
        }

        if (streamError) {
          send({
            error: streamError
          });
        } else if (!hasContent) {
          send({
            error:
              "OpenRouter returned an empty response. Please try again."
          });
        } else {
          send({
            done: true,
            provider: "openrouter"
          });
        }

      } catch (error) {
        send({
          error:
            error.name === "AbortError"
              ? "OpenRouter response timed out."
              : "Streaming interrupted. Please try again."
        });

      } finally {
        try {
          reader.releaseLock();
        } catch {}

        if (!res.destroyed && !res.writableEnded) {
          res.end();
        }
      }

      return;
    }

    // =====================================
    // OPENAI
    // =====================================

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
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: "gpt-4.1-mini",
            instructions,
            input: [
              ...validHistory,
              {
                role: "user",
                content: cleanMessage
              }
            ],
            max_output_tokens: 1200
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return res.status(response.status).json({
          error:
            data.error?.message ||
            "OpenAI request failed."
        });
      }

      const answer = data.output_text || "";

      if (!answer.trim()) {
        return res.status(502).json({
          error: "OpenAI returned an empty response."
        });
      }

      return res.status(200).json({
        answer,
        reply: answer,
        provider: "openai"
      });
    }

    // =====================================
    // GOOGLE GEMINI
    // =====================================

    if (provider === "gemini") {
      const apiKey = process.env.GEMINI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "Gemini API key is missing in Vercel."
        });
      }

      const contents = validHistory.map(item => ({
        role:
          item.role === "assistant"
            ? "model"
            : "user",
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
            text: cleanMessage
          }
        ]
      });

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json"
          },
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
              temperature: 0.5,
              maxOutputTokens: 1200
            }
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return res.status(response.status).json({
          error:
            data.error?.message ||
            "Gemini request failed."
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
        provider: "gemini"
      });
    }

  } catch (error) {
    console.error("MARYAMORA AI Error:", error);

    if (res.headersSent) {
      if (!res.destroyed && !res.writableEnded) {
        res.end();
      }

      return;
    }

    return res.status(
      error.name === "AbortError" ? 504 : 500
    ).json({
      error:
        error.name === "AbortError"
          ? "AI provider took too long. Please try again."
          : "Server error. Please try again."
    });

  } finally {
    clearTimeout(timeout);
  }
}
