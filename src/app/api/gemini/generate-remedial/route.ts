import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

function stripHtmlForPrompt(html: string): string {
  if (!html) return '';
  return String(html)
    .replace(/<img[^>]*>/gi, ' [GAMBAR] ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractJsonObject(raw: string): any {
  if (!raw) return null;
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callGroq(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string> {
  let activeModel = 'llama-3.3-70b-versatile';
  try {
    const modelsRes = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (modelsRes.ok) {
      const modelsData = await modelsRes.json();
      const isInvalid = (id: string) => {
        const lower = (id || '').toLowerCase();
        return (
          lower.includes('guard') ||
          lower.includes('safeguard') ||
          lower.includes('whisper') ||
          lower.includes('vision') ||
          lower.includes('audio') ||
          lower.includes('embed')
        );
      };
      const validModels: string[] = (modelsData.data || [])
        .filter((m: any) => !isInvalid(m.id))
        .map((m: any) => m.id);

      const priorities = [
        'openai/gpt-oss-120b',
        'llama-3.3-70b-versatile',
        'llama-3.1-70b-versatile',
        'qwen/qwen3.8-27b',
        'openai/gpt-oss-20b',
        'llama-3.1-8b-instant',
        'llama3-70b-8192',
        'llama3-8b-8192',
      ];
      const matched = priorities.find((p) => validModels.includes(p));
      activeModel = matched || validModels[0] || activeModel;
    }
  } catch (e) {
    console.warn('Gagal auto-detect model Groq, pakai default:', e);
  }

  const sendReq = async (useJsonFormat: boolean) => {
    const bodyPayload: any = {
      model: activeModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 6144,
      temperature: 0.45,
    };
    if (useJsonFormat) {
      bodyPayload.response_format = { type: 'json_object' };
    }
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(bodyPayload),
    });
  };

  let response = await sendReq(true);
  if (!response.ok) {
    response = await sendReq(false);
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error?.message || 'Gagal memanggil Groq AI');
  }
  return data.choices?.[0]?.message?.content || '';
}

async function callGemini(apiKey: string, systemPrompt: string, userPrompt: string): Promise<string> {
  const candidateModels = [
    'gemini-flash-lite-latest',
    'gemini-3.8-flash',
    'gemini-flash-latest',
    'gemini-3.7-flash',
    'gemini-3.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-pro-latest',
  ];

  let lastError = '';
  for (const model of candidateModels) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.45,
            maxOutputTokens: 6144,
          },
        }),
      });

      const data = await response.json();
      if (response.ok) {
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      } else {
        lastError = data.error?.message || `HTTP ${response.status}`;
      }
    } catch (e: any) {
      lastError = e.message;
    }
  }

  throw new Error(`Semua model Google Gemini gagal diakses: ${lastError}`);
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      namaPaket = 'Ujian',
      difficulty = 'sedang', // 'mudah' | 'sedang' | 'hots' | 'campur'
      sourceQuestions = [],
      provider,
    } = body || {};

    if (!Array.isArray(sourceQuestions) || sourceQuestions.length === 0) {
      return NextResponse.json(
        { error: 'Pilih minimal 1 nomor soal ujian utama untuk dibuatkan soal remedial AI.' },
        { status: 400 }
      );
    }

    // Ambil API key dari tabel pengaturan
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
    const aiProvider = provider || settingsMap['ai_provider'] || 'auto';

    if (!groqKey && !geminiKey) {
      return NextResponse.json({ error: 'API_KEY_MISSING' }, { status: 400 });
    }

    const diffDesc: Record<string, string> = {
      mudah:
        'MUDAH (Level C1-C2): soal lugas, langsung menguji pemahaman konsep dasar, kalimat sederhana, angka/contoh mudah dihitung, semua item berlabel kesulitan "Mudah".',
      sedang:
        'SEDANG (Level C3): setara dengan soal ujian utama, menguji penerapan konsep/rumus secara langsung dengan konteks & angka baru, semua item berlabel kesulitan "Sedang".',
      hots:
        'HOTS (Level C4-C6): soal penalaran tingkat tinggi berbasis studi kasus/cerita kontekstual, analisis perbandingan, atau pemecahan masalah, semua item berlabel kesulitan "HOTS".',
      campur:
        'CAMPUR: distribusikan tingkat kesulitan secara bervariasi dan proporsional antara "Mudah", "Sedang", dan "HOTS" pada soal-soal yang dihasilkan.',
    };

    const compactSources = sourceQuestions.map((q: any) => ({
      source_soal_id: q.id,
      source_no: q.no,
      tipe: q.tipe || 'PG',
      bobot: q.bobot || 1,
      pertanyaan: stripHtmlForPrompt(q.pertanyaan || ''),
      opsi_a: stripHtmlForPrompt(q.opsi_a || ''),
      opsi_b: stripHtmlForPrompt(q.opsi_b || ''),
      opsi_c: stripHtmlForPrompt(q.opsi_c || ''),
      opsi_d: stripHtmlForPrompt(q.opsi_d || ''),
      opsi_e: stripHtmlForPrompt(q.opsi_e || ''),
      kunci: q.kunci || '',
    }));

    const systemPrompt = `Anda adalah Guru Profesional & Pembuat Soal Evaluasi CBT Sekolah Indonesia.
Tugas Anda: Membuat soal REMEDIAL BARU yang MIRIP / SETARA materi & indikatornya dengan setiap soal ujian utama yang diberikan, namun BERBEDA kalimat, angka, kasus, dan pilihan jawabannya (agar siswa benar-benar memahami konsep, bukan sekadar menghafal kunci lama).

ATURAN WAJIB:
1. Untuk SETIAP soal sumber dalam daftar, buat TEPAT 1 soal remedial pengganti dengan "source_soal_id" dan "source_no" yang SAMA PERSIS.
2. Ikuti tingkat kesulitan yang diminta: ${diffDesc[difficulty] || diffDesc.sedang}
3. Tipe soal yang didukung otomatis di remedial:
   - Jika soal sumber bertipe "PG" -> buat "PG" dengan opsi_a, opsi_b, opsi_c, opsi_d (dan opsi_e hanya jika soal sumber punya opsi_e), kunci berupa 1 huruf kapital ("A", "B", "C", "D", atau "E").
   - Jika soal sumber bertipe "PG Kompleks" -> buat "PG Kompleks" dengan kunci huruf dipisah koma, misal "A,C".
   - Jika soal sumber bertipe "Benar/Salah" -> buat "Benar/Salah" dengan kunci "BENAR" atau "SALAH".
   - Jika soal sumber bertipe "Isian" -> buat "Isian" dengan jawaban singkat pasti pada "kunci".
   - Jika soal sumber bertipe "Menjodohkan" atau "Essay" -> ubah menjadi tipe "PG" 4 opsi (A-D) yang menguji indikator materi yang sama agar siswa bisa langsung dinilai otomatis & mendapat review instan!
4. Pastikan kunci jawaban 100% BENAR secara ilmiah/matematis dan sesuai dengan teks opsi yang Anda tulis!
5. Sertakan "pembahasan" singkat 1-2 kalimat yang membantu siswa belajar saat melihat halaman Review.
6. Output WAJIB berupa JSON valid murni dengan struktur persis berikut:
{
  "questions": [
    {
      "source_soal_id": "id-asli-dari-input",
      "source_no": 1,
      "kesulitan": "Mudah | Sedang | HOTS",
      "tipe": "PG",
      "pertanyaan": "Teks pertanyaan baru yang jelas dan rapi...",
      "opsi_a": "Pilihan A",
      "opsi_b": "Pilihan B",
      "opsi_c": "Pilihan C",
      "opsi_d": "Pilihan D",
      "opsi_e": "",
      "kunci": "B",
      "bobot": 1,
      "pembahasan": "Penjelasan singkat mengapa B benar."
    }
  ]
}`;

    const userPrompt = `Paket Ujian Utama: ${namaPaket}
Target Tingkat Kesulitan: ${String(difficulty).toUpperCase()}
Jumlah Soal yang Harus Dibuat: ${compactSources.length} soal

Daftar Soal Sumber Ujian Utama:
${JSON.stringify(compactSources, null, 2)}

Hasilkan ${compactSources.length} soal remedial paralel dalam format JSON valid.`;

    let rawResponse = '';
    let usedProvider = '';

    if (aiProvider === 'groq') {
      if (!groqKey) {
        return NextResponse.json({ error: 'API Key Groq AI belum diisi di Pengaturan.' }, { status: 400 });
      }
      rawResponse = await callGroq(groqKey, systemPrompt, userPrompt);
      usedProvider = 'Groq AI';
    } else if (aiProvider === 'gemini') {
      if (!geminiKey) {
        return NextResponse.json({ error: 'API Key Google Gemini belum diisi di Pengaturan.' }, { status: 400 });
      }
      rawResponse = await callGemini(geminiKey, systemPrompt, userPrompt);
      usedProvider = 'Google Gemini';
    } else {
      if (groqKey) {
        try {
          rawResponse = await callGroq(groqKey, systemPrompt, userPrompt);
          usedProvider = 'Groq AI';
        } catch (errGroq: any) {
          if (geminiKey) {
            rawResponse = await callGemini(geminiKey, systemPrompt, userPrompt);
            usedProvider = 'Google Gemini (Cadangan)';
          } else {
            throw errGroq;
          }
        }
      } else {
        rawResponse = await callGemini(geminiKey, systemPrompt, userPrompt);
        usedProvider = 'Google Gemini';
      }
    }

    const parsed = extractJsonObject(rawResponse);
    if (!parsed || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
      return NextResponse.json(
        { error: 'Respons AI tidak sesuai format JSON soal. Silakan klik generate ulang.' },
        { status: 500 }
      );
    }

    const normalizedQuestions = parsed.questions.map((q: any, idx: number) => {
      const src =
        compactSources.find((s: any) => s.source_soal_id === q.source_soal_id) ||
        compactSources.find((s: any) => s.source_no === Number(q.source_no)) ||
        compactSources[idx] ||
        {};
      const rawDiff = String(q.kesulitan || '').toLowerCase();
      const kesulitan: 'Mudah' | 'Sedang' | 'HOTS' = rawDiff.includes('hots')
        ? 'HOTS'
        : rawDiff.includes('mudah')
          ? 'Mudah'
          : difficulty === 'hots'
            ? 'HOTS'
            : difficulty === 'mudah'
              ? 'Mudah'
              : 'Sedang';

      return {
        id: `ai_${src.source_soal_id || idx}_${Date.now()}_${idx}`,
        source_soal_id: String(src.source_soal_id || q.source_soal_id || ''),
        source_no: Number(src.source_no || q.source_no || idx + 1),
        kesulitan,
        tipe: String(q.tipe || 'PG'),
        pertanyaan: String(q.pertanyaan || '').trim(),
        opsi_a: String(q.opsi_a || '').trim(),
        opsi_b: String(q.opsi_b || '').trim(),
        opsi_c: String(q.opsi_c || '').trim(),
        opsi_d: String(q.opsi_d || '').trim(),
        opsi_e: String(q.opsi_e || '').trim(),
        kunci: String(q.kunci || '').trim(),
        bobot: Number(src.bobot || q.bobot || 1) || 1,
        pembahasan: String(q.pembahasan || '').trim(),
      };
    });

    return NextResponse.json({
      provider: usedProvider,
      questions: normalizedQuestions,
    });
  } catch (err: any) {
    console.error('Error generate-remedial API:', err);
    return NextResponse.json(
      { error: err?.message || 'Terjadi kesalahan saat membuat soal remedial dengan AI.' },
      { status: 500 }
    );
  }
}
