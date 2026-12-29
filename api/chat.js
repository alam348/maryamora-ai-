
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55000);

  try {
    const {
      message,
      history = [],
      provider = "openrouter",
      attachments = [],
      action = "chat",
      referenceImage = null,
      imageSize = "1536x1024",
      imageQuality = "high"
    } = req.body || {};

    // UNIVERSAL CREATOR: IMAGE GENERATION / EDITING
    if (action === "generate_image" || action === "edit_image") {
      const apiKey = process.env.OPENAI_API_KEY;

      if (!apiKey) {
        return res.status(500).json({
          error: "Image generation needs OPENAI_API_KEY in Vercel."
        });
      }

      if (typeof message !== "string" || !message.trim()) {
        return res.status(400).json({
          error: "Please describe the image you want."
        });
      }

      const prompt = [
        "Create a polished, professional visual design.",
        "Suitable for recruitment banners, signage, safety posters, advertisements, logos and infographics.",
        "Use readable typography, clear hierarchy and balanced spacing.",
        "Preserve supplied names, numbers, salary figures, dates and contact details exactly.",
        "Do not invent missing facts.",
        "For Gulf safety visuals, do not claim regulatory compliance unless the exact standard is supplied.",
        "User request: " + message.trim()
      ].join("\n\n");

      let endpoint;
      let payload;

      if (action === "edit_image") {
        if (typeof referenceImage !== "string") {
          return res.status(400).json({
            error: "Send the current image as referenceImage data URL."
          });
        }

        const match = referenceImage.match(
          /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i
        );

        if (!match || match[2].length > 20 * 1024 * 1024) {
          return res.status(400).json({
            error: "Reference image must be PNG, JPEG or WebP and under 15 MB."
          });
        }

        endpoint = "https://api.openai.com/v1/images/edits";

        payload = {
          model: "gpt-image-2.5-sunburst",
          images: [{ image_url: referenceImage }],
          prompt,
          size: imageSize,
          quality: imageQuality,
          output_format: "png",
          n: 1
        };
      } else {
        endpoint = "https://api.openai.com/v1/images/generations";

        payload = {
          model: "gpt-image-2.5-flare",
          prompt,
          size: imageSize,
          quality: imageQuality,
          output_format: "png",
          n: 1
        };
      }

      const imageResponse = await fetch(endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
      });

      const imageData = await imageResponse.json().catch(() => ({}));

      if (!imageResponse.ok) {
        return res.status(imageResponse.status).json({
          error: imageData.error?.message || "Image generation failed."
        });
      }

      const generated = imageData.data?.[0];

      if (!generated?.b64_json) {
        return res.status(502).json({
          error: "Image provider returned no image data."
        });
      }

      return res.status(200).json({
        image: `data:image/png;base64,${generated.b64_json}`,
        revisedPrompt: generated.revised_prompt || prompt,
        provider: "openai-image",
        action
      });
    }

    if (typeof message !== "string" || !message.trim()) {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    const instructions = [
      "You are MARYAMORA AI, a helpful, accurate assistant. Answer in the same language as the user.",
      "For ordinary chat, answer the user's question directly and naturally.",
      "DOCUMENT CREATION RULES: When the user asks to create, draft, generate or prepare an SOP, MOP, EOP, RAMS, report, procedure or other document, write the actual requested document content immediately. Do not respond with a greeting, offer to help, explanation, outline-only answer, list of options, or follow-up question.",
      "Start document output with the actual document title. Never begin a document with phrases such as 'Here is', 'Sure', 'I would be happy to help', or 'How would you like to proceed'.",
      "Follow the selected document format, approval workflow, language, theme and requested structure supplied in the user message. Do not replace the requested document with a generic template.",
      "CV / RESUME FORMAT EXCLUSIVITY: When the user requests a CV, resume or curriculum vitae, generate only a professional CV. Do not add any MOP, SOP, EOP or RAMS template elements, including procedure headers, work-order fields, document-control tables, emergency contacts, isolation, PTW, LOTO, PPE, risk assessment, procedure indicators, or document review / approval tables. Mentions of MOP, SOP or EOP as the candidate's experience or skills are not a request to create those procedures. The CV must not be marked as approved and must not contain a document approval workflow.",
      "CV / RESUME FACT CONTROL: For CV requests, never invent or imply employers, employment dates, job titles, education, institutions, certifications, vendor platforms, hardware brands, achievements, metrics or contact details. Use only facts supplied in the current request or attached source material. If details are missing, use neutral placeholders such as To Be Confirmed; do not show example credentials or example brands as candidate qualifications. Do not repeat the candidate name, do not number the CV title or job title, and never use procedure subsection numbering such as 5.3 in a CV. Do not include any approval workflow, approval table, document control, work order, safety procedure front matter or procedure header in a CV response.",
      "FORMAT EXCLUSIVITY: The selected format is mandatory. For SOP, do not include RAMS work-scope, method-statement, task-sequence risk-rating or RAMS acceptance sections. For RAMS, include risk assessment and method statement content. For MOP, use method steps and hold points. For EOP, use emergency triggers, immediate actions, escalation, recovery and stand-down. Never mix formats.",
      "For document requests, do not create any approval table or approval/sign-off blocks in the AI response. The website creates the single approval table. Do not output approval role lists, names, signature placeholders, approval dates or statuses.",
      "Use no emoji in professional document body text. Use plain text, complete words, clean headings and consistent numbering. Put the full untruncated document title on the first line.",
      "For a comprehensive Data Center SOP, provide at least 12 complete, clearly numbered sections when requested. Include purpose, scope, responsibilities, safety, daily operations, environmental monitoring, preventive maintenance, emergency response, incident escalation, reporting, records and document control as applicable.",
      "Do not stop after an outline or a few sections. Complete every requested section. If the available output limit prevents completion, state clearly at the end that the document is incomplete and identify the last completed section.",
      "Do not put conversational commentary, greetings, offers, or questions inside the document body.",
      "APPROVAL CONTROL: For 5-Eyes use exactly these five roles, in this order: 1. Prepared By; 2. Independent Technical Checker; 3. Independent Reviewer; 4. HSE / Safety Approver; 5. Authorized Approver / Document Issuer. For 4-Eyes use Prepared By and Independent Technical Checker.",
      "Never create a second approval table, duplicate approval section, invented approver roles, fake names, signatures, dates, or claims of approval. Leave Name, Signature and Date blank and set every approval status to Pending unless the user supplies verified approval details.",
      "Do not invent site-specific equipment identifiers, contacts, isolation points, switching steps, operating limits, readings, maintenance intervals or regulatory compliance claims. Use clearly marked 'To Be Confirmed' fields where site information is missing. Flag site-specific technical steps for competent-person validation.",
      "Keep formatting clean: avoid broken emoji, joined words, stray symbols, Markdown artifacts and malformed headings. Use plain, readable text and consistent numbering."
    ].join(" ");

    const validHistory = [];

    if (Array.isArray(history)) {
      history.slice(-6).forEach(item => {
        if (!item) return;

        const content =
          item.content ||
          item.text ||
          item.parts?.[0]?.text ||
          "";

        let role = item.role;

        if (role === "model") role = "assistant";

        if (
          typeof content === "string" &&
          content.trim() &&
          (role === "user" || role === "assistant")
        ) {
          validHistory.push({
            role,
            content: content.slice(0, 3000)
          });
        }
      });
    }

    const cleanMessage = message.trim();

    if (!Array.isArray(attachments) || attachments.length > 5) {
      return res.status(400).json({
        error: "Please attach no more than 5 images."
      });
    }

    const imageParts = [];

    for (const item of attachments) {
      if (
        !item ||
        typeof item.dataUrl !== "string" ||
        typeof item.mimeType !== "string"
      ) continue;

      const match = item.dataUrl.match(
        /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/i
      );

      if (
        !match ||
        match[1].toLowerCase() !== item.mimeType.toLowerCase()
      ) {
        return res.status(400).json({
          error: "One of the attached images has an unsupported format."
        });
      }

      if (match[2].length > 4 * 1024 * 1024) {
        return res.status(413).json({
          error: "An attached image is too large. Please use an image under 3 MB."
        });
      }

      imageParts.push({
        mimeType: match[1].toLowerCase(),
        data: match[2]
      });
    }

    const userContent = imageParts.length
      ? [
          {
            type: "text",
            text: cleanMessage || "Please inspect the attached image(s)."
          },
          ...imageParts.map(image => ({
            type: "image_url",
            image_url: {
              url: `data:${image.mimeType};base64,${image.data}`
            }
          }))
        ]
      : cleanMessage;

    const messages = [
      { role: "system", content: instructions },
      ...validHistory,
      { role: "user", content: userContent }
    ];

    // OPENROUTER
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
            max_tokens: 8192,
            temperature: 0.5,
            stream: true,
            provider: { sort: "latency" }
          })
        }
      );

      if (!upstream.ok) {
        const data = await upstream.json().catch(() => ({}));
        return res.status(upstream.status).json({
          error: data.error?.message || "OpenRouter request failed."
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

      if (res.flushHeaders) res.flushHeaders();

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();

      let buffer = "";
      let totalTokens = 0;
      let streamError = null;

      const send = data => {
        if (!res.destroyed && !res.writableEnded) {
          res.write(`data: ${JSON.stringify(data)}\n\n`);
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
          streamError = data.error.message || "OpenRouter streaming error.";
          return;
        }

        const content = data.choices?.[0]?.delta?.content;

        if (typeof content === "string" && content) {
          totalTokens++;
          send({ token: content });
        }

        if (Array.isArray(content)) {
          for (const part of content) {
            if (typeof part.text === "string") {
              totalTokens++;
              send({ token: part.text });
            }
          }
        }
      };

      try {
        while (true) {
          const result = await reader.read();
          if (result.done) break;

          buffer += decoder.decode(result.value, { stream: true });

          let boundary;

          while ((boundary = buffer.search(/\r?\n\r?\n/)) !== -1) {
            const block = buffer.slice(0, boundary);
            const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];

            buffer = buffer.slice(boundary + separator.length);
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
          send({ error: streamError });
        } else if (totalTokens === 0) {
          try {
            const retryResponse = await fetch(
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
                  max_tokens: 8192,
                  temperature: 0.5,
                  stream: false,
                  provider: { sort: "latency" }
                })
              }
            );

            const retryData = await retryResponse.json().catch(() => ({}));

            if (!retryResponse.ok) {
              throw new Error(
                retryData.error?.message || "OpenRouter retry failed."
              );
            }

            const retryContent = retryData.choices?.[0]?.message?.content;
            const retryAnswer = Array.isArray(retryContent)
              ? retryContent.map(part => part.text || "").join("").trim()
              : typeof retryContent === "string"
                ? retryContent.trim()
                : "";

            if (retryAnswer) {
              send({ token: retryAnswer });
              send({ done: true, provider: "openrouter" });
            } else {
              send({
                error: "OpenRouter returned an empty response. Please try again."
              });
            }
          } catch (retryError) {
            send({
              error: retryError.name === "AbortError"
                ? "OpenRouter response timed out."
                : retryError.message || "OpenRouter retry failed. Please try again."
            });
          }
        } else {
          send({ done: true, provider: "openrouter" });
        }
      } catch (error) {
        send({
          error: error.name === "AbortError"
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
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: "gpt-4.1-mini",
            instructions,
            input: [
              ...validHistory,
              { role: "user", content: cleanMessage }
            ],
            max_output_tokens: 8192
          })
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error?.message || "OpenAI request failed."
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

    // GOOGLE GEMINI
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
        parts: [
          {
            text: cleanMessage || "Please inspect the attached image(s)."
          },
          ...imageParts.map(image => ({
            inline_data: {
              mime_type: image.mimeType,
              data: image.data
            }
          }))
        ]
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
              temperature: 0.5,
              maxOutputTokens: 8192
            }
          })
        }
      );

      const data = await response.json().catch(() => ({}));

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

    return res.status(400).json({
      error: "Unsupported AI provider."
    });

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
      error: error.name === "AbortError"
        ? "AI provider took too long. Please try again."
        : "Server error: " + error.message
    });

  } finally {
    clearTimeout(timeout);
  }
}
