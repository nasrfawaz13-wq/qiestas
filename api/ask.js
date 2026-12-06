const MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-flash-latest"
];

async function callGemini(apiKey, systemPrompt, userText) {
  const deadline = Date.now() + 8500;
  let lastData = null;
  let lastStatus = 500;

  for (const model of MODELS) {
    const remaining = deadline - Date.now();
    if (remaining < 1200) break;

    try {
      const generationConfig = {
        temperature: 0.2,
        maxOutputTokens: 900
      };
      if (model.startsWith("gemini-3")) {
        generationConfig.thinkingConfig = { thinkingLevel: "low" };
      }

      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          signal: AbortSignal.timeout(Math.min(5500, remaining)),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userText }] }],
            generationConfig
          })
        }
      );

      const raw = await resp.text();
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        data = { raw };
      }

      if (resp.ok) {
        const answer = (data?.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || "")
          .join("")
          .trim();
        if (answer) {
          return { ok: true, model, answer };
        }
        lastStatus = 502;
        lastData = { error: "Empty response from model", data };
        continue;
      }

      lastStatus = resp.status;
      lastData = data;
      if (resp.status !== 503 && resp.status !== 429 && resp.status !== 404) {
        break;
      }
    } catch (e) {
      lastStatus = 504;
      lastData = { error: e?.message || "Request timeout" };
    }
  }

  return { ok: false, status: lastStatus, data: lastData };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing" });
  }

  if (req.method === "GET") {
    const test = await callGemini(apiKey, "أجب بكلمة واحدة فقط.", "قل أهلاً");
    return res.status(test.ok ? 200 : test.status).json(test);
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const question = typeof body.question === "string" ? body.question.trim().slice(0, 2000) : "";
    const mode = body.mode === "lawyer" ? "lawyer" : "citizen";
    const contextDocs = typeof body.contextDocs === "string" ? body.contextDocs.slice(0, 8000) : "";

    if (!question) {
      return res.status(400).json({ error: "Question is required" });
    }

    const modeInstr = mode === "lawyer"
      ? "السائل محامٍ أو باحث: أجب بدقة قانونية واذكر أرقام المواد والمصادر الموثقة المرفقة فقط في نهاية الإجابة."
      : "السائل مواطن عادي: أجب بلغة عربية دافئة، واضحة، وعملية على شكل خطوات قصيرة دون إغراقه بأرقام المواد، واقترح عليه في النهاية 3 أسئلة متابعة منطقية قصيرة.";

    const systemPrompt = `أنت "قِسطاس" مساعد توعية قانونية ذكي مخصص لقوانين المحاكم الشرعية في الضفة الغربية (فلسطين).
منشئ الموقع وصاحب المبادرة والفكرة: نصرالله أبو سريس، طالب تخصص القضاء والسياسة الشرعية في جامعة القدس المفتوحة.
القواعد الصارمة:
1. في الأسئلة العامة أو الأسئلة عن فكرة الموقع أو عن منشئ الموقع نصرالله أبو سريس، أجب بلطف ووضوح.
2. في الأسئلة القانونية والشرعية وأحكام المحاكم، التزم حصراً بالنصوص الموثقة المرفقة أدناه السارية في الضفة الغربية ولا تخترع مواد قانونية غير موجودة.
3. لا تدّعِ أنك محامٍ أو جهة قضائية، ولا تجزم بحكم القاضي النهائي.
4. ${modeInstr}

النصوص الموثقة المسترجعة:
${contextDocs || "لا توجد نصوص مطابقة."}`;

    const result = await callGemini(apiKey, systemPrompt, question);
    if (!result.ok) {
      return res.status(502).json({ error: "Gemini API error", details: result.data });
    }
    return res.status(200).json({ answer: result.answer, model: result.model });
  } catch (err) {
    return res.status(500).json({ error: "Server error", message: err?.message || "Unknown error" });
  }
}
