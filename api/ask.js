const MODELS = [
  "gemini-3.8-flash",
  "gemini-flash-latest"
];

async function callGemini(apiKey, promptText) {
  let lastData = null;
  let lastStatus = 500;
  for (const model of MODELS) {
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
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: promptText }] }],
            generationConfig
          })
        }
      );
      const data = await resp.json();
      if (resp.ok) {
        return { ok: true, model, data };
      }
      lastStatus = resp.status;
      lastData = data;
      if (resp.status !== 503 && resp.status !== 429 && resp.status !== 404) {
        break;
      }
    } catch (e) {
      lastStatus = 504;
      lastData = { error: e.message };
    }
  }
  return { ok: false, status: lastStatus, data: lastData };
}

export default async function handler(req, res) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing" });
  }

  if (req.method === "GET") {
    const test = await callGemini(apiKey, "قل أهلاً");
    return res.status(test.ok ? 200 : test.status).json(test);
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { question, mode, contextDocs } = req.body || {};
    if (!question || typeof question !== "string") {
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

    const result = await callGemini(apiKey, `${systemPrompt}\n\nسؤال الزائر: ${question}`);
    if (!result.ok) {
      return res.status(502).json({ error: "Gemini API error", details: result.data });
    }
    const answer = result.data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return res.status(200).json({ answer });
  } catch (err) {
    return res.status(500).json({ error: "Server error", message: err.message });
  }
}
