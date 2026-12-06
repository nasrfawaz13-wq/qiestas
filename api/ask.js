export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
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

    const resp = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\nسؤال الزائر: ${question}` }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: 900 }
        })
      }
    );

    if (!resp.ok) {
      const errText = await resp.text();
      return res.status(502).json({ error: "Gemini API error", details: errText });
    }
    const data = await resp.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return res.status(200).json({ answer });
  } catch (err) {
    return res.status(500).json({ error: "Server error" });
  }
}
