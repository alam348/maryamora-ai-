
export default async function handler(req, res) {

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Method not allowed"
    });
  }

  try {

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return res.status(500).json({
        error: "Gemini API key is missing in Vercel."
      });
    }

    const {
      message,
      history = []
    } = req.body || {};

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Please enter a message."
      });
    }

    // Convert frontend chat history into Gemini format

    const contents = [];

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

        contents.push({
          role,
          parts: [{ text }]
        });

      });

    }

    // Add current user message

    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    // Send request to Gemini

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" +
      encodeURIComponent(apiKey),
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({

          contents,

          systemInstruction: {
            parts: [{
              text:
                "You are MARYAMORA AI, a helpful, friendly and intelligent assistant. Answer clearly in the same language as the user. Help with questions, writing, coding, translation, explanations and general tasks."
            }]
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
        error:
          "Gemini did not return a text response."
      });

    }

    return res.status(200).json({
      answer
    });

  } catch (error) {

    console.error("MARYAMORA AI Error:", error);

    return res.status(500).json({
      error: "Server error: " + error.message
    });

  }

}
