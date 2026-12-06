import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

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
      const slice = cleaned.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(slice);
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
        'mixtral-8x7b-32768',
      ];
      const matched = priorities.find((p) => validModels.includes(p));
      activeModel = matched || validModels[0] || activeModel;
    }
  } catch (e) {
    console.warn('Gagal auto-detect model Groq, gunakan default:', e);
  }

  // Coba dengan json_object terlebih dahulu, fallback tanpa response_format jika model tidak mendukung
  const sendReq = async (useJsonFormat: boolean) => {
    const bodyPayload: any = {
      model: activeModel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 4096,
      temperature: 0.3,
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
            temperature: 0.3,
            maxOutputTokens: 4096,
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
      namaKelas,
      totalSiswaKelas,
      paketTerlaksana = [],
      paketDiabaikan = [],
      siswaBelumSelesai = [],
      fokusPaketNama = '',
      provider,
    } = body || {};

    if (!namaKelas) {
      return NextResponse.json({ error: 'Nama kelas wajib disertakan.' }, { status: 400 });
    }

    // Ambil API Key dari tabel pengaturan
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

    const systemPrompt = `Anda adalah Asisten Analis Akademik & Evaluasi CBT Sekolah di Indonesia yang cerdas, teliti, dan komunikatif.
Tugas Anda: Menganalisis daftar siswa yang BELUM SELESAI / BELUM MEMILIKI NILAI UJIAN di suatu kelas.

ATURAN LOGIKA WAJIB:
1. HANYA hitung dan analisis paket ujian yang SUDAH DILAKSANAKAN di kelas tersebut (yaitu paket yang minimal sudah ada siswa di kelas itu yang punya nilai).
2. Paket soal yang masih kosong/silang semua satu kelas (0 peserta bernilai) berstatus BELUM DILAKSANAKAN / BELUM DIUJIKAN, sehingga DILARANG KERAS disebut sebagai tunggakan siswa.
3. Perhatikan status sesi siswa: jika ada siswa berstatus "Sedang Mengerjakan (Belum Submit)" atau "Online", beri catatan khusus kemungkinan siswa lupa menekan tombol Selesai atau mengalami kendala perangkat/baterai/jaringan.
4. Gunakan Bahasa Indonesia yang rapi, sopan, jelas, dan langsung siap dipakai oleh Wali Kelas atau Panitia Ujian.
5. Output WAJIB berupa JSON valid murni dengan struktur persis berikut:
{
  "ringkasan": "Paragraf singkat 2-3 kalimat mengenai kondisi ketuntasan kehadiran ujian di kelas ini, berapa paket yang sudah terlaksana vs yang belum dilaksanakan, dan gambaran umum siswa yang tertinggal.",
  "prioritas_siswa": [
    {
      "nama": "Nama Siswa",
      "tingkat": "Tinggi | Sedang | Cek Teknis",
      "jumlah_belum": 2,
      "daftar_paket": ["Nama Paket 1", "Nama Paket 2"],
      "catatan": "Analisis singkat kondisi siswa ini (misal: tertinggal 2 mapel wajib susulan / sedang mengerjakan namun belum submit)"
    }
  ],
  "rekomendasi": [
    "Langkah tindak lanjut konkret 1 untuk Wali Kelas / Proktor",
    "Langkah tindak lanjut konkret 2"
  ],
  "pesan_wa": "Teks pengumuman WhatsApp yang sopan, terstruktur rapi dengan emoji secukupnya dan nomor urut siswa beserta mapel susulannya (HANYA paket yang sudah dilaksanakan), siap disalin ke grup kelas/orang tua."
}`;

    const userPrompt = `Berikut data faktual Kelas ${namaKelas} untuk dianalisis dalam format JSON:
- Kelas: ${namaKelas}
- Total Siswa di Kelas: ${totalSiswaKelas} siswa
${fokusPaketNama ? `- Fokus Paket Saat Ini: ${fokusPaketNama}\n` : ''}- Paket Ujian yang SUDAH DILAKSANAKAN di kelas ini (${paketTerlaksana.length} paket):
${JSON.stringify(paketTerlaksana, null, 2)}

- Paket Ujian yang DIABAIKAN karena masih silang semua / BELUM DILAKSANAKAN (${paketDiabaikan.length} paket - JANGAN dihitung tunggakan):
${JSON.stringify(paketDiabaikan)}

- Daftar Siswa yang BELUM SELESAI pada paket yang sudah dilaksanakan (${siswaBelumSelesai.length} siswa):
${JSON.stringify(siswaBelumSelesai, null, 2)}

Berikan hasil analisis lengkap dalam format JSON sesuai instruksi.`;

    let rawText = '';
    let usedProvider = '';

    const runGroq = async () => {
      if (!groqKey) throw new Error('Groq API Key belum diatur');
      const t = await callGroq(groqKey, systemPrompt, userPrompt);
      return { text: t, provider: 'Groq AI' };
    };

    const runGemini = async () => {
      if (!geminiKey) throw new Error('Google Gemini API Key belum diatur');
      const t = await callGemini(geminiKey, systemPrompt, userPrompt);
      return { text: t, provider: 'Google Gemini' };
    };

    if (aiProvider === 'gemini') {
      try {
        const r = await runGemini();
        rawText = r.text;
        usedProvider = r.provider;
      } catch (err: any) {
        if (groqKey) {
          const r = await runGroq();
          rawText = r.text;
          usedProvider = `${r.provider} (Cadangan)`;
        } else {
          return NextResponse.json({ error: `Gagal memanggil Gemini: ${err.message}` }, { status: 500 });
        }
      }
    } else {
      try {
        const r = await runGroq();
        rawText = r.text;
        usedProvider = r.provider;
      } catch (err: any) {
        if (geminiKey) {
          const r = await runGemini();
          rawText = r.text;
          usedProvider = `${r.provider} (Cadangan)`;
        } else {
          return NextResponse.json({ error: `Gagal memanggil Groq: ${err.message}` }, { status: 500 });
        }
      }
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed || typeof parsed !== 'object') {
      return NextResponse.json({
        provider: usedProvider,
        analysis: {
          ringkasan: rawText || 'Analisis selesai diproses.',
          prioritas_siswa: [],
          rekomendasi: [],
          pesan_wa: '',
        },
      });
    }

    return NextResponse.json({
      provider: usedProvider,
      analysis: {
        ringkasan: String(parsed.ringkasan || ''),
        prioritas_siswa: Array.isArray(parsed.prioritas_siswa) ? parsed.prioritas_siswa : [],
        rekomendasi: Array.isArray(parsed.rekomendasi) ? parsed.rekomendasi : [],
        pesan_wa: String(parsed.pesan_wa || ''),
      },
    });
  } catch (err: any) {
    console.error('Error analisis-statistik AI:', err);
    return NextResponse.json(
      { error: err?.message || 'Terjadi kesalahan saat menjalankan analisis AI.' },
      { status: 500 }
    );
  }
}
