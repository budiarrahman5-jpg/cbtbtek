import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { insertSoalRows } from '@/lib/soal-helper';

function generateRandomString(length: number) {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

export async function POST() {
  try {
    const demoId = generateRandomString(5);
    const token = `DEMO${generateRandomString(4).toUpperCase()}`;

    // 0. Garbage Collection: Hapus data demo lama ( > 7 hari)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const isoDate = sevenDaysAgo.toISOString();

    // Jalankan penghapusan tanpa menunggu/mem-blok proses pembuatan demo baru jika tidak perlu
    Promise.all([
      supabase.from('users').delete().ilike('username', 'demo_%').lt('created_at', isoDate),
      supabase.from('paket').delete().ilike('nama_paket', 'Paket Ujian Demo%').lt('created_at', isoDate),
      supabase.from('kelas').delete().ilike('nama_kelas', 'Kelas Demo%').lt('created_at', isoDate)
    ]).catch(err => console.error("Garbage collection failed:", err));

    // 1. Create Kelas Demo
    const { data: kelas, error: kelasError } = await supabase
      .from('kelas')
      .insert({ nama_kelas: `Kelas Demo ${demoId}` })
      .select('id')
      .single();
    
    if (kelasError) throw new Error(`Gagal membuat kelas: ${kelasError.message}`);

    // 2. Create Paket Demo
    const { data: paket, error: paketError } = await supabase
      .from('paket')
      .insert({
        nama_paket: `Paket Ujian Demo ${demoId}`,
        deskripsi: 'Paket ini dibuat otomatis untuk demo lingkungan aplikasi.',
        durasi_menit: 60,
        token: token,
        status: 'Aktif'
      })
      .select('id')
      .single();

    if (paketError) throw new Error(`Gagal membuat paket: ${paketError.message}`);

    // 3. Create 5 Soal for the Paket
    const soalData = [
      {
        tipe: 'PG',
        pertanyaan: 'Manakah di bawah ini yang merupakan ibu kota Indonesia?',
        opsi_a: 'Surabaya',
        opsi_b: 'Bandung',
        opsi_c: 'Jakarta',
        opsi_d: 'Medan',
        opsi_e: 'Semarang',
        kunci: 'C',
        skor_maks: 20
      },
      {
        tipe: 'PG Kompleks',
        pertanyaan: 'Pilihlah lebih dari satu hewan mamalia yang hidup di air:',
        opsi_a: 'Paus',
        opsi_b: 'Hiu',
        opsi_c: 'Lumba-lumba',
        opsi_d: 'Kuda Laut',
        opsi_e: 'Penyu',
        kunci: 'A,C',
        skor_maks: 20
      },
      {
        tipe: 'Benar/Salah',
        pertanyaan: 'Matahari terbit dari sebelah timur dan tenggelam di sebelah barat.',
        opsi_a: '<p>Benar</p>',
        opsi_b: '<p>Salah</p>',
        kunci: 'BENAR',
        skor_maks: 15
      },
      {
        tipe: 'Isian',
        pertanyaan: 'Siapakah presiden pertama Republik Indonesia?',
        kunci: 'Soekarno',
        skor_maks: 20
      },
      {
        tipe: 'Essay',
        pertanyaan: 'Jelaskan bagaimana proses terjadinya hujan secara singkat!',
        kunci: '',
        skor_maks: 20
      },
      {
        tipe: 'Menjodohkan',
        pertanyaan: 'Pasangkan negara dengan ibu kotanya yang tepat!',
        opsi_a: 'Indonesia|Jakarta',
        opsi_b: 'Jepang|Tokyo',
        opsi_c: 'Korea Selatan|Seoul',
        kunci: 'Indonesia-Jakarta, Jepang-Tokyo, Korea Selatan-Seoul',
        skor_maks: 20
      }
    ];

    const { data: insertedSoal, error: soalError } = await insertSoalRows(soalData);
    if (soalError) throw new Error(`Gagal membuat soal: ${soalError.message}`);

    if (insertedSoal) {
      const paketSoalData = insertedSoal.map(s => ({
        paket_id: paket.id,
        soal_id: s.id
      }));
      const { error: relError } = await supabase.from('paket_soal').insert(paketSoalData);
      if (relError) throw new Error(`Gagal menghubungkan soal ke paket: ${relError.message}`);
    }

    // 4. Create Admin Demo Account
    const adminUsername = `demo_admin_${demoId}`;
    const adminPassword = generateRandomString(6);
    
    const { error: adminError } = await supabase
      .from('users')
      .insert({
        username: adminUsername,
        password: adminPassword,
        nama: `Admin Demo ${demoId}`,
        role: 'admin'
      });
      
    if (adminError) throw new Error(`Gagal membuat admin: ${adminError.message}`);

    // 5. Create Siswa Demo Account
    const siswaUsername = `demo_siswa_${demoId}`;
    const siswaPassword = generateRandomString(6);
    
    const { error: siswaError } = await supabase
      .from('users')
      .insert({
        username: siswaUsername,
        password: siswaPassword,
        nama: `Siswa Demo ${demoId}`,
        kelas_id: kelas.id,
        role: 'siswa',
        paket_aktif_id: paket.id
      });
      
    if (siswaError) throw new Error(`Gagal membuat siswa: ${siswaError.message}`);

    // Return all credentials
    return NextResponse.json({
      success: true,
      data: {
        admin: {
          username: adminUsername,
          password: adminPassword
        },
        siswa: {
          username: siswaUsername,
          password: siswaPassword
        },
        token: token
      }
    });

  } catch (error: any) {
    console.error('Demo Generation Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Terjadi kesalahan internal' },
      { status: 500 }
    );
  }
}
