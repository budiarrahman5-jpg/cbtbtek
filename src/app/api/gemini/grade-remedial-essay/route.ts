import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function stripHtml(html: string): string {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsonObject(raw: string): any {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first !== -1 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function fallbackKeywordGrade(item: {
  id: string;
  kunci: string;
  jawaban: string;
  bobot: number;
}) {
  const bobot = Number(item.bobot) > 0 ? Number(item.bobot) : 1;
  const ans = stripHtml(item.jawaban).toLowerCase();
  const key = stripHtml(item.kunci).toLowerCase();

  if (!ans || ans.length < 2) {
    return { skor: 0, bobot, is_benar: false, feedback: 'Jawaban kosong atau terlalu singkat.' };
  }
  if (!key) {
    // Tidak ada kunci rubrik: beri kredit sebagian jika menjawab dengan kalimat memadai
    const ratio = ans.length >= 15 ? 0.75 : 0.4;
    const skor = Math.round(bobot * ratio * 100) / 100;
    return {
      skor,
      bobot,
      is_benar: ratio >= 0.7,
      feedback: 'Dinilai otomatis berdasarkan kelengkapan jawaban.',
    };
  }

  const stopWords = new Set(['yang', 'dan', 'atau', 'dari', 'pada', 'adalah', 'untuk', 'dengan', 'dalam', 'akan', 'juga', 'itu', 'ini', 'di', 'ke', 'sebagai']);
  const keyTokens = Array.from(
    new Set(
      key
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !stopWords.has(w))
    )
  );
  if (keyTokens.length === 0) {
    const exact = ans.includes(key) || key.includes(ans);
    return {
      skor: exact ? bobot : 0,
      bobot,
      is_benar: exact,
      feedback: exact ? 'Jawaban sesuai dengan kunci.' : 'Jawaban belum sesuai dengan kunci.',
    };
  }

  let matched = 0;
  keyTokens.forEach((tok) => {
    if (ans.includes(tok)) matched++;
  });
  const ratio = Math.min(1, matched / Math.max(1, Math.min(keyTokens.length, 6)));
  const skor = Math.round(bobot * ratio * 100) / 100;
  return {
    skor,
    bobot,
    is_benar: ratio >= 0.65,
    feedback:
      ratio >= 0.65
        ? 'Jawaban sudah mencakup poin utama pada kunci jawaban.'
        : 'Jawaban masih kurang lengkap dibandingkan kunci jawaban ideal.',
  };
}

async function callGroq(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string> {
  const sendReq = async (useJson: boolean) => {
    const payload: any = {
      model: 'llama-3.3-70b-versatile',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 2048,
      temperature: 0.15,
    };
    if (useJson) payload.response_format = { type: 'json_object' };
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  };
  let res = await sendReq(true);
  if (!res.ok) res = await sendReq(false);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || 'Groq error');
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string> {
  const models = ['gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];
  let lastErr = '';
  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.15,
            maxOutputTokens: 2048,
          },
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const txt = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (txt) return txt;
      } else {
        lastErr = data.error?.message || `HTTP ${res.status}`;
      }
    } catch (e: any) {
      lastErr = e?.message || 'Network error';
    }
  }
  throw new Error(lastErr || 'Gemini error');
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const items: Array<{
      id: string;
      pertanyaan: string;
      kunci: string;
      jawaban: string;
      bobot: number;
    }> = Array.isArray(body?.items) ? body.items : [];

    if (items.length === 0) {
      return NextResponse.json({ grades: {} });
    }

    const { data: pengaturanList } = await supabase
      .from('pengaturan')
      .select('kunci, nilai')
      .in('kunci', ['groq_api_key', 'gemini_api_key', 'ai_provider']);

    const settingsMap: Record<string, string> = {};
    (pengaturanList || []).forEach((p: any) => {
      settingsMap[p.kunci] = p.nilai?.trim() || '';
    });

    const groqKey = settingsMap['groq_api_key'] || '';
    const geminiKey = settingsMap['gemini_api_key'] || '';
    const aiProvider = settingsMap['ai_provider'] || 'auto';

    // Jika tidak ada API Key AI, langsung fallback ke pencocokan kata kunci agar tidak error
    if (!groqKey && !geminiKey) {
      const fallbackGrades: Record<string, any> = {};
      items.forEach((it) => {
        fallbackGrades[it.id] = fallbackKeywordGrade(it);
      });
      return NextResponse.json({ provider: 'Auto-Fallback', grades: fallbackGrades });
    }

    const cleanItems = items.map((it) => ({
      id: it.id,
      pertanyaan: stripHtml(it.pertanyaan),
      kunci_ideal: stripHtml(it.kunci),
      jawaban_siswa: stripHtml(it.jawaban),
      bobot_maksimal: Number(it.bobot) > 0 ? Number(it.bobot) : 1,
    }));

    const systemPrompt = `Anda adalah Guru Penilai Essay CBT yang objektif, adil, dan mendidik.
Nilai jawaban essay siswa dibandingkan dengan pertanyaan & kunci jawaban ideal.

ATURAN PENILAIAN:
1. Berikan "skor" antara 0 sampai "bobot_maksimal" (boleh desimal hingga 2 angka belakang koma).
2. Jawaban siswa tidak harus sama persis kata per kata dengan kunci; fokus pada ketepatan konsep & makna inti.
3. Jika jawaban kosong, asal ketik, atau melenceng jauh -> beri skor 0.
4. Set "is_benar": true jika skor >= 70% dari bobot_maksimal, selain itu false.
5. Tulis "feedback" singkat 1 kalimat dalam Bahasa Indonesia yang membangun untuk siswa.
6. Output WAJIB JSON murni:
{
  "results": [
    {
      "id": "id_soal",
      "skor": 8.5,
      "is_benar": true,
      "feedback": "Konsep inti sudah tepat, tambahkan contoh agar lebih lengkap."
    }
  ]
}`;

    const userPrompt = `Berikut daftar jawaban Essay siswa untuk dinilai:\n${JSON.stringify(cleanItems, null, 2)}`;

    let raw = '';
    let usedProvider = 'AI';
    try {
      if (aiProvider === 'gemini' && geminiKey) {
        raw = await callGemini(geminiKey, systemPrompt, userPrompt);
        usedProvider = 'Google Gemini';
      } else if (groqKey) {
        try {
          raw = await callGroq(groqKey, systemPrompt, userPrompt);
          usedProvider = 'Groq AI';
        } catch {
          if (geminiKey) {
            raw = await callGemini(geminiKey, systemPrompt, userPrompt);
            usedProvider = 'Google Gemini';
          }
        }
      } else if (geminiKey) {
        raw = await callGemini(geminiKey, systemPrompt, userPrompt);
        usedProvider = 'Google Gemini';
      }
    } catch {
      raw = '';
    }

    const parsed = extractJsonObject(raw);
    const grades: Record<string, { skor: number; bobot: number; is_benar: boolean; feedback: string }> = {};

    items.forEach((it) => {
      const bobot = Number(it.bobot) > 0 ? Number(it.bobot) : 1;
      const aiFound = Array.isArray(parsed?.results)
        ? parsed.results.find((r: any) => String(r.id) === String(it.id))
        : null;

      if (aiFound && typeof aiFound.skor === 'number' && Number.isFinite(aiFound.skor)) {
        const clamped = Math.round(Math.max(0, Math.min(bobot, aiFound.skor)) * 100) / 100;
        grades[it.id] = {
          skor: clamped,
          bobot,
          is_benar: typeof aiFound.is_benar === 'boolean' ? aiFound.is_benar : clamped >= bobot * 0.7,
          feedback: String(aiFound.feedback || 'Dinilai otomatis oleh AI.').trim(),
        };
      } else {
        grades[it.id] = fallbackKeywordGrade(it);
      }
    });

    return NextResponse.json({ provider: usedProvider, grades });
  } catch (err: any) {
    console.error('Error grade-remedial-essay:', err);
    return NextResponse.json({ error: err?.message || 'Gagal menilai essay' }, { status: 500 });
  }
}
