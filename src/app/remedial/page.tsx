'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import {
  normalizeSoalList,
  formatBobot,
  formatSoalHtml,
  getSoalBobot,
  roundBobot,
  normalizeBenarSalahKey,
} from '@/lib/soal-helper';
import {
  DEFAULT_REMEDIAL_CONFIG,
  computeNilaiRemedialAkhir,
  compactRemedialItemsForStorage,
  convertMainSoalToRemedialItem,
  fetchFiturRemedialAktif,
  fetchRemedialAiSoal,
  fetchRemedialConfig,
  fetchRemedialResultsForStudent,
  getRemedialPaketSetting,
  hitungSkorSatuSoal,
  hydrateRemedialItem,
  isSoalJawabanSempurna,
  saveRemedialStudentResult,
  updateRemedialPresence,
  type RemedialAiSoalItem,
  type RemedialAttemptEntry,
  type RemedialConfig,
  type RemedialEssayGradeItem,
  type RemedialStudentResult,
} from '@/lib/remedial';
import {
  Users,
  UserCircle,
  ChevronRight,
  ChevronDown,
  Sparkles,
  Clock,
  Trophy,
  CheckCircle2,
  XCircle,
  BookOpen,
  ArrowLeft,
  ArrowRight,
  LogOut,
  AlertCircle,
  Lock,
  User,
  Check,
  RefreshCw,
} from 'lucide-react';
import clsx from 'clsx';

type Stage = 'loading' | 'disabled' | 'login' | 'waiting' | 'countdown' | 'revealed' | 'working' | 'attempt_result' | 'review';

interface PaketBundle {
  paket: any;
  mainSoal: any[];
  aiBank: RemedialAiSoalItem[];
  hasilUtama: any | null;
  nilaiUtama: number;
  jumlahBenarUtama: number;
  jumlahSalahUtama: number;
  wrongMainItems: RemedialAiSoalItem[];
  remedialItemsToWork: RemedialAiSoalItem[];
  modeToWork: 'salah_asli' | 'ai_mirip' | 'pengayaan_salah' | 'sempurna';
  savedResult: RemedialStudentResult | null;
}

// Efek suara ringan via Web Audio API (tanpa file audio eksternal)
function playTone(freq: number, duration = 0.12, type: OscillatorType = 'sine', volume = 0.08) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    setTimeout(() => {
      try {
        ctx.close();
      } catch {}
    }, (duration + 0.1) * 1000);
  } catch {}
}

function playCelebrationFanfare() {
  playTone(523.25, 0.14, 'triangle', 0.1); // C5
  setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.1), 110); // E5
  setTimeout(() => playTone(783.99, 0.18, 'triangle', 0.1), 220); // G5
  setTimeout(() => playTone(1046.5, 0.35, 'triangle', 0.12), 340); // C6
}

function parseDetailJawaban(raw: any): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' ? raw : {};
}

async function fetchMainSoalForPaket(paketId: string): Promise<any[]> {
  const { data: psRows, error: psErr } = await supabase
    .from('paket_soal')
    .select('soal(*)')
    .eq('paket_id', paketId)
    .order('created_at', { ascending: true });

  if (!psErr && Array.isArray(psRows) && psRows.length > 0) {
    const joined = normalizeSoalList(psRows.map((r: any) => r.soal).filter(Boolean));
    if (joined.length > 0) return joined;
  }

  // Fallback: ambil soal_id dulu lalu query tabel soal langsung (tahan relasi join bermasalah)
  const { data: idRows, error: idErr } = await supabase
    .from('paket_soal')
    .select('soal_id')
    .eq('paket_id', paketId)
    .order('created_at', { ascending: true });

  if (idErr) {
    throw idErr;
  }
  if (psErr && (!idRows || idRows.length === 0)) {
    throw psErr;
  }

  const soalIds = (idRows || []).map((r: any) => r.soal_id).filter(Boolean);
  if (soalIds.length === 0) return [];

  const { data: soalRows, error: soalErr } = await supabase
    .from('soal')
    .select('*')
    .in('id', soalIds);

  if (soalErr) throw soalErr;

  const byId = new Map((soalRows || []).map((s: any) => [s.id, s]));
  const ordered = soalIds.map((id: string) => byId.get(id)).filter(Boolean);
  return normalizeSoalList(ordered);
}

// Komponen Konfeti Meriah Pure Canvas (Zero Dependency)
function ConfettiOverlay({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#10B981', '#F59E0B', '#6366F1', '#EC4899', '#06B6D4', '#F43F5E', '#A855F7'];
    const particles = Array.from({ length: 130 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height * 0.6,
      w: 6 + Math.random() * 8,
      h: 4 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 4.5,
      vy: 2.5 + Math.random() * 4.5,
      angle: Math.random() * 360,
      vAngle: (Math.random() - 0.5) * 10,
      alpha: 1,
    }));

    let animId = 0;
    const startTime = Date.now();

    const loop = () => {
      const elapsed = Date.now() - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04;
        p.angle += p.vAngle;
        if (elapsed > 3200) {
          p.alpha = Math.max(0, p.alpha - 0.02);
        }
        if (p.alpha > 0.01 && p.y < canvas.height + 30) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate((p.angle * Math.PI) / 180);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      }

      if (alive && elapsed < 5200) {
        animId = requestAnimationFrame(loop);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-50"
    />
  );
}

export default function RemedialStudentPage() {
  const [stage, setStage] = useState<Stage>('loading');
  const [appName, setAppName] = useState('CBT B-TEK');
  const [appLogo, setAppLogo] = useState('/logo.png');
  const [config, setConfig] = useState<RemedialConfig>({ ...DEFAULT_REMEDIAL_CONFIG });

  // Login states
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [siswaList, setSiswaList] = useState<any[]>([]);
  const [selectedKelas, setSelectedKelas] = useState('');
  const [selectedSiswaId, setSelectedSiswaId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLoadingSiswa, setIsLoadingSiswa] = useState(false);
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Logged-in student
  const [student, setStudent] = useState<any>(null);

  // Countdown & Confetti
  const [countdownVal, setCountdownVal] = useState(10);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [showConfetti, setShowConfetti] = useState(false);
  const lastRevealedStartRef = useRef<number | null>(null);

  // Bundles of active packages & scores
  const [bundles, setBundles] = useState<PaketBundle[]>([]);
  const [isLoadingBundles, setIsLoadingBundles] = useState(false);
  const [bundleLoadError, setBundleLoadError] = useState('');

  // Active working / review package
  const [activeBundlePaketId, setActiveBundlePaketId] = useState<string>('');
  const [workingQuestions, setWorkingQuestions] = useState<RemedialAiSoalItem[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [isSavingRemedial, setIsSavingRemedial] = useState(false);
  const [reviewTab, setReviewTab] = useState<'ujian' | 'remedial'>('ujian');

  // Init: cek fitur aktif + pengaturan aplikasi + config remedial + daftar kelas
  useEffect(() => {
    const init = async () => {
      try {
        const [aktif, cfg, { data: pengData }, { data: kData }] = await Promise.all([
          fetchFiturRemedialAktif(),
          fetchRemedialConfig(),
          supabase.from('pengaturan').select('kunci, nilai').in('kunci', ['nama_aplikasi', 'logo_aplikasi']),
          supabase.from('kelas').select('id, nama_kelas').order('nama_kelas', { ascending: true }),
        ]);

        (pengData || []).forEach((d: any) => {
          if (d.kunci === 'nama_aplikasi' && d.nilai) {
            setAppName(d.nilai);
            document.title = `${d.nilai} - Remedial`;
          }
          if (d.kunci === 'logo_aplikasi' && d.nilai) setAppLogo(d.nilai);
        });

        setConfig(cfg);

        if (!aktif) {
          setStage('disabled');
          return;
        }

        const cleanKelas = (kData || []).filter((k: any) => !k.nama_kelas?.startsWith('Kelas Demo'));
        const allowedKelas =
          cfg.allowed_kelas_ids.length > 0
            ? cleanKelas.filter((k: any) => cfg.allowed_kelas_ids.includes(k.id))
            : cleanKelas;
        setKelasList(allowedKelas);

        // Cek sesi remedial tersimpan di sessionStorage
        const savedSession = sessionStorage.getItem('cbt_remedial_student');
        if (savedSession) {
          try {
            const parsed = JSON.parse(savedSession);
            if (
              parsed?.id &&
              (cfg.allowed_kelas_ids.length === 0 || cfg.allowed_kelas_ids.includes(parsed.kelas_id))
            ) {
              setStudent(parsed);
              setStage('waiting');
              return;
            }
          } catch {}
        }

        setStage('login');
      } catch (err) {
        console.error('Gagal init /remedial:', err);
        setStage('login');
      }
    };
    init();
  }, []);

  // Muat siswa berdasarkan kelas saat mode dropdown
  const handleSelectKelas = async (kelasId: string) => {
    setSelectedKelas(kelasId);
    setSelectedSiswaId('');
    setSiswaList([]);
    setLoginError('');
    if (!kelasId) return;

    setIsLoadingSiswa(true);
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, nama, username, kelas_id, kelas(nama_kelas)')
        .eq('role', 'siswa')
        .eq('kelas_id', kelasId)
        .order('nama', { ascending: true });
      if (error) throw error;
      setSiswaList((data || []).filter((s: any) => !s.username?.startsWith('demo_')));
    } catch {
      setLoginError('Gagal memuat daftar nama siswa.');
    } finally {
      setIsLoadingSiswa(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsSubmittingLogin(true);

    try {
      let foundUser: any = null;

      if (config.login_mode === 'dropdown') {
        if (!selectedKelas) {
          setLoginError('Pilih kelas terlebih dahulu.');
          setIsSubmittingLogin(false);
          return;
        }
        if (!selectedSiswaId) {
          setLoginError('Pilih nama kamu terlebih dahulu.');
          setIsSubmittingLogin(false);
          return;
        }
        const { data, error } = await supabase
          .from('users')
          .select('id, nama, username, kelas_id, role, kelas(nama_kelas)')
          .eq('id', selectedSiswaId)
          .single();
        if (error || !data) throw new Error('Data siswa tidak ditemukan.');
        foundUser = data;
      } else {
        if (!username.trim() || !password.trim()) {
          setLoginError('Masukkan username dan password.');
          setIsSubmittingLogin(false);
          return;
        }
        const { data, error } = await supabase
          .from('users')
          .select('id, nama, username, kelas_id, role, kelas(nama_kelas)')
          .eq('username', username.trim())
          .eq('password', password.trim())
          .eq('role', 'siswa')
          .maybeSingle();
        if (error || !data) {
          setLoginError('Username atau password siswa salah.');
          setIsSubmittingLogin(false);
          return;
        }
        foundUser = data;
      }

      if (
        config.allowed_kelas_ids.length > 0 &&
        !config.allowed_kelas_ids.includes(foundUser.kelas_id)
      ) {
        setLoginError('Kelas kamu tidak termasuk dalam sesi remedial yang sedang dibuka saat ini.');
        setIsSubmittingLogin(false);
        return;
      }

      sessionStorage.setItem('cbt_remedial_student', JSON.stringify(foundUser));
      setStudent(foundUser);
      await updateRemedialPresence({
        user_id: foundUser.id,
        nama: foundUser.nama,
        kelas_id: foundUser.kelas_id || '',
        kelas_nama: foundUser.kelas?.nama_kelas || '-',
        stage: 'waiting',
        updated_at: Date.now(),
      });
      setStage('waiting');
    } catch (err: any) {
      setLoginError(err?.message || 'Gagal masuk ke halaman remedial.');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem('cbt_remedial_student');
    setStudent(null);
    setBundles([]);
    setActiveBundlePaketId('');
    setAnswers({});
    setShowConfetti(false);
    lastRevealedStartRef.current = null;
    setStage('login');
  };

  // Muat seluruh paket aktif, hasil ujian utama siswa, bank soal AI, & hasil remedial tersimpan
  const loadStudentBundles = useCallback(
    async (stu: any, cfg: RemedialConfig) => {
      if (!stu?.id) return;
      setIsLoadingBundles(true);
      setBundleLoadError('');
      try {
        const paketIds = cfg.active_paket_ids || [];
        if (paketIds.length === 0) {
          setBundles([]);
          return;
        }

        const [
          { data: paketRows, error: paketErr },
          { data: hasilRows, error: hasilErr },
          remedialMap,
        ] = await Promise.all([
          supabase.from('paket').select('*').in('id', paketIds),
          supabase
            .from('hasil')
            .select('id, paket_id, skor_akhir, detail_jawaban, created_at')
            .eq('user_id', stu.id)
            .in('paket_id', paketIds),
          fetchRemedialResultsForStudent(stu.id, paketIds),
        ]);

        if (paketErr) throw paketErr;
        if (hasilErr) throw hasilErr;

        const built: PaketBundle[] = [];

        for (const pid of paketIds) {
          const pObj = (paketRows || []).find((p: any) => p.id === pid);
          if (!pObj) continue;

          const [mainSoal, aiBank] = await Promise.all([
            fetchMainSoalForPaket(pid),
            fetchRemedialAiSoal(pid),
          ]);

          // Ambil hasil ujian terbaik siswa untuk paket ini (prioritaskan skor tertinggi & detail_jawaban terisi)
          const matchingHasil = (hasilRows || []).filter((h: any) => h.paket_id === pid);
          const bestHasil =
            matchingHasil.sort((a: any, b: any) => {
              const scoreDiff = (b.skor_akhir ?? 0) - (a.skor_akhir ?? 0);
              if (scoreDiff !== 0) return scoreDiff;
              const lenB = Object.keys(parseDetailJawaban(b.detail_jawaban)).length;
              const lenA = Object.keys(parseDetailJawaban(a.detail_jawaban)).length;
              if (lenB !== lenA) return lenB - lenA;
              return String(b.created_at || '').localeCompare(String(a.created_at || ''));
            })[0] || null;

          const detailJwb = parseDetailJawaban(bestHasil?.detail_jawaban);
          const nilaiUtama = bestHasil ? roundBobot(bestHasil.skor_akhir ?? 0, 2) : 0;

          let benarCount = 0;
          let salahCount = 0;
          const wrongMainItems: RemedialAiSoalItem[] = [];

          if (bestHasil) {
            mainSoal.forEach((soal: any, idx: number) => {
              const sempurna = isSoalJawabanSempurna(soal, detailJwb[soal.id], detailJwb);
              if (sempurna) {
                benarCount++;
              } else {
                salahCount++;
                wrongMainItems.push(convertMainSoalToRemedialItem(soal, idx + 1));
              }
            });
          }

          const pSetting = getRemedialPaketSetting(cfg, pid);
          let remedialItemsToWork: RemedialAiSoalItem[] = [];
          let modeToWork: PaketBundle['modeToWork'] = 'salah_asli';

          if (bestHasil) {
            const isTuntasUtama = nilaiUtama >= cfg.kkm;
            if (isTuntasUtama) {
              // Siswa tidak remedial tetap menjawab pertanyaan yang jawabannya salah di ujian
              if (wrongMainItems.length === 0) {
                modeToWork = 'sempurna';
                remedialItemsToWork = [];
              } else {
                modeToWork = 'pengayaan_salah';
                remedialItemsToWork = wrongMainItems;
              }
            } else {
              // Siswa Remedial (< KKM)
              if (pSetting.mode === 'ai_mirip' && aiBank.length > 0) {
                modeToWork = 'ai_mirip';
                if (pSetting.ai_scope === 'all_selected') {
                  const selectedSet = new Set(pSetting.selected_numbers);
                  const chosen =
                    selectedSet.size > 0
                      ? aiBank.filter((item) => selectedSet.has(item.source_no))
                      : aiBank;
                  remedialItemsToWork = chosen.length > 0 ? chosen : aiBank;
                } else {
                  // wrong_only: cocokan nomor salah siswa dengan bank soal AI (fallback soal salah asli jika belum ada versi AI)
                  remedialItemsToWork = wrongMainItems.map((origItem) => {
                    const aiMatch =
                      aiBank.find((a) => a.source_soal_id === origItem.source_soal_id) ||
                      aiBank.find((a) => a.source_no === origItem.source_no);
                    return aiMatch || origItem;
                  });
                }
              } else {
                modeToWork = 'salah_asli';
                remedialItemsToWork = wrongMainItems;
              }

              // Pengaman: jangan sampai siswa remedial (< KKM) mendapat 0 soal jika ada soal salah
              if (remedialItemsToWork.length === 0 && wrongMainItems.length > 0) {
                remedialItemsToWork = wrongMainItems;
              }
            }
          }

          const rawSaved = remedialMap[`${pid}::${stu.id}`] || null;
          // Auto-heal jika hasil lama tersimpan 0 soal ('sempurna') padahal siswa memiliki soal salah
          const savedResult =
            rawSaved &&
            rawSaved.mode_dikerjakan === 'sempurna' &&
            (rawSaved.jumlah_soal_remedial || 0) === 0 &&
            wrongMainItems.length > 0
              ? null
              : rawSaved;

          built.push({
            paket: pObj,
            mainSoal,
            aiBank,
            hasilUtama: bestHasil,
            nilaiUtama,
            jumlahBenarUtama: benarCount,
            jumlahSalahUtama: salahCount,
            wrongMainItems,
            remedialItemsToWork,
            modeToWork,
            savedResult,
          });
        }

        setBundles(built);
      } catch (err: any) {
        console.error('Gagal memuat paket remedial siswa:', err);
        setBundleLoadError(err?.message || 'Gagal memuat data soal dan nilai. Tekan Muat Ulang untuk mencoba lagi.');
      } finally {
        setIsLoadingBundles(false);
      }
    },
    []
  );

  const refreshBundlesWithLatestConfig = useCallback(async () => {
    if (!student) return;
    const latestCfg = await fetchRemedialConfig();
    setConfig(latestCfg);
    await loadStudentBundles(student, latestCfg);
  }, [student, loadStudentBundles]);

  // Polling live di ruang tunggu (menunggu tombol START di /adminremedial)
  useEffect(() => {
    if (stage !== 'waiting' || !student) return;

    let cancelled = false;
    const checkStart = async () => {
      const latestCfg = await fetchRemedialConfig();
      if (cancelled) return;
      setConfig(latestCfg);

      if (
        latestCfg.event_status === 'started' &&
        latestCfg.countdown_start_at &&
        lastRevealedStartRef.current !== latestCfg.countdown_start_at
      ) {
        lastRevealedStartRef.current = latestCfg.countdown_start_at;
        const totalSec = latestCfg.countdown_seconds || 10;
        const elapsedSec = (Date.now() - latestCfg.countdown_start_at) / 1000;
        // Jika siswa sudah di ruang tunggu -> sinkron sisa detik; jika baru masuk -> tetap rasakan keseruan 10 detik!
        const startCount =
          elapsedSec >= 0 && elapsedSec < totalSec ? Math.max(1, Math.ceil(totalSec - elapsedSec)) : totalSec;

        setCountdownVal(startCount);
        setStage('countdown');
        updateRemedialPresence({
          user_id: student.id,
          nama: student.nama,
          kelas_id: student.kelas_id || '',
          kelas_nama: student.kelas?.nama_kelas || '-',
          stage: 'countdown',
          updated_at: Date.now(),
        });
        loadStudentBundles(student, latestCfg);
      }
    };

    checkStart();
    const timer = setInterval(checkStart, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [stage, student, loadStudentBundles]);

  // Menjalankan hitungan mundur 10 -> 0 yang dramatis
  useEffect(() => {
    if (stage !== 'countdown') return;

    if (soundEnabled && countdownVal > 0) {
      playTone(countdownVal <= 3 ? 880 : 540, 0.12, 'sine', 0.08);
    }

    if (countdownVal <= 0) {
      if (soundEnabled) playCelebrationFanfare();
      setShowConfetti(true);
      setStage('revealed');
      if (student) {
        updateRemedialPresence({
          user_id: student.id,
          nama: student.nama,
          kelas_id: student.kelas_id || '',
          kelas_nama: student.kelas?.nama_kelas || '-',
          stage: 'revealed',
          updated_at: Date.now(),
        });
      }
      setTimeout(() => setShowConfetti(false), 5200);
      return;
    }

    const t = setTimeout(() => {
      setCountdownVal((prev) => prev - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [stage, countdownVal, soundEnabled, student]);

  const activeBundle = bundles.find((b) => b.paket.id === activeBundlePaketId) || null;

  // Menentukan daftar soal untuk percobaan berikutnya:
  // Percobaan 1 = seluruh soal remedial awal; Percobaan 2+ = HANYA soal yang masih salah di remedial sebelumnya!
  const getNextAttemptQuestions = (b: PaketBundle): RemedialAiSoalItem[] => {
    const res = b.savedResult;
    if (!res) return b.remedialItemsToWork;
    const pool =
      Array.isArray(res.all_remedial_items) && res.all_remedial_items.length > 0
        ? res.all_remedial_items
        : Array.isArray(res.soal_dikerjakan) && res.soal_dikerjakan.length > 0
          ? res.soal_dikerjakan
          : b.remedialItemsToWork;

    if (Array.isArray(res.remaining_wrong_ids)) {
      const wrongSet = new Set(res.remaining_wrong_ids);
      const matched = pool.filter((q) => wrongSet.has(q.id));
      if (matched.length > 0 || res.remaining_wrong_ids.length === 0) {
        return matched.map((q) => hydrateRemedialItem(q, b.mainSoal, b.aiBank));
      }
      // Fallback jika pool bergeser (misal bank AI berubah): cocokkan lewat source_soal_id / source_no
      const prevItems = [...(res.all_remedial_items || []), ...(res.soal_dikerjakan || [])];
      const wrongItemsPrev = prevItems.filter((q) => wrongSet.has(q.id));
      const wrongSourceIds = new Set(wrongItemsPrev.map((q) => q.source_soal_id).filter(Boolean));
      const wrongNos = new Set(wrongItemsPrev.map((q) => q.source_no).filter(Boolean));
      const fallbackMatched = b.remedialItemsToWork.filter(
        (q) =>
          (q.source_soal_id && wrongSourceIds.has(q.source_soal_id)) ||
          (q.source_no && wrongNos.has(q.source_no))
      );
      return fallbackMatched.map((q) => hydrateRemedialItem(q, b.mainSoal, b.aiBank));
    }

    // Fallback untuk data remedial lama yang belum menyimpan remaining_wrong_ids
    const ansMap = res.all_jawaban_remedial || res.jawaban_remedial || {};
    const egMap = res.all_essay_grades || res.essay_grades || {};
    return pool
      .filter((q) => {
        if (q.tipe === 'Essay') return !egMap[q.id]?.is_benar;
        return !isSoalJawabanSempurna(q, ansMap[q.id]);
      })
      .map((q) => hydrateRemedialItem(q, b.mainSoal, b.aiBank));
  };

  const canStudentRetry = (b: PaketBundle): boolean => {
    if (!b.savedResult) return false;
    // Hanya siswa remedial (< KKM) yang nilai akhirnya masih < KKM yang boleh mengulang
    if (b.nilaiUtama >= config.kkm) return false;
    if (b.savedResult.nilai_remedial_akhir >= config.kkm) return false;
    const nextQs = getNextAttemptQuestions(b);
    if (nextQs.length === 0) return false;
    const maxAtt = config.max_attempts ?? 1;
    const used = b.savedResult.attempt_count || 1;
    if (maxAtt === 0) return true; // Tanpa batas sampai mencapai KKM
    return used < maxAtt;
  };

  // Opsi B: Review terkunci selama belum tuntas & masih memiliki kesempatan mengulang;
  // terbuka otomatis begitu mencapai KKM ATAU seluruh kesempatan remedial telah habis.
  const canOpenReview = (b: PaketBundle): boolean => {
    if (!b.savedResult) return false;
    if (b.nilaiUtama >= config.kkm || b.savedResult.nilai_remedial_akhir >= config.kkm) {
      return true;
    }
    return !canStudentRetry(b);
  };

  const handleRetryRemedial = (bundle: PaketBundle) => {
    const nextQs = getNextAttemptQuestions(bundle);
    if (nextQs.length === 0) {
      setActiveBundlePaketId(bundle.paket.id);
      setReviewTab('remedial');
      setStage('review');
      return;
    }
    setActiveBundlePaketId(bundle.paket.id);
    setWorkingQuestions(nextQs);
    setAnswers({});
    setCurrentQIdx(0);
    setStage('working');
    if (student) {
      updateRemedialPresence({
        user_id: student.id,
        nama: student.nama,
        kelas_id: student.kelas_id || '',
        kelas_nama: student.kelas?.nama_kelas || '-',
        stage: 'working',
        paket_id: bundle.paket.id,
        updated_at: Date.now(),
      });
    }
  };

  const handleStartWorkingBundle = async (bundle: PaketBundle) => {
    setActiveBundlePaketId(bundle.paket.id);

    // Jika sudah pernah mengerjakan remedial sebelumnya:
    // - Jika belum tuntas & masih bisa mengulang -> masuk layar hasil sementara / langsung lanjut remedial soal salah (JANGAN buka Review!)
    // - Jika sudah tuntas atau jatah percobaan habis -> buka Review
    if (bundle.savedResult) {
      if (!canOpenReview(bundle)) {
        setStage('attempt_result');
        return;
      }
      setReviewTab('ujian');
      setStage('review');
      return;
    }

    if (bundle.modeToWork === 'sempurna' || bundle.remedialItemsToWork.length === 0) {
      // Pengaman: jangan simpan hasil 'sempurna' (0 soal) bila soal paket gagal termuat atau siswa belum KKM / masih punya soal salah
      if (
        bundle.mainSoal.length === 0 ||
        bundle.nilaiUtama < config.kkm ||
        bundle.wrongMainItems.length > 0
      ) {
        await refreshBundlesWithLatestConfig();
        alert('Daftar soal salah belum termuat sempurna. Data baru saja dimuat ulang, silakan klik Mulai Remedial lagi.');
        return;
      }

      const res: RemedialStudentResult = {
        user_id: student.id,
        nama: student.nama,
        kelas_id: student.kelas_id || '',
        kelas_nama: student.kelas?.nama_kelas || '-',
        paket_id: bundle.paket.id,
        nilai_utama: bundle.nilaiUtama,
        kkm: config.kkm,
        is_remedial_required: false,
        mode_dikerjakan: 'sempurna',
        soal_dikerjakan: [],
        jawaban_remedial: {},
        all_remedial_items: [],
        all_jawaban_remedial: {},
        remaining_wrong_ids: [],
        skor_kumulatif_terakhir: bundle.nilaiUtama,
        jumlah_soal_remedial: 0,
        jumlah_benar_remedial: 0,
        skor_remedial_mentah: 100,
        nilai_remedial_akhir: bundle.nilaiUtama,
        attempt_count: 1,
        completed_at: new Date().toISOString(),
      };
      await saveRemedialStudentResult(res);
      setBundles((prev) =>
        prev.map((b) => (b.paket.id === bundle.paket.id ? { ...b, savedResult: res } : b))
      );
      setReviewTab('ujian');
      setStage('review');
      return;
    }

    setWorkingQuestions(bundle.remedialItemsToWork);
    setAnswers({});
    setCurrentQIdx(0);
    setStage('working');
    if (student) {
      updateRemedialPresence({
        user_id: student.id,
        nama: student.nama,
        kelas_id: student.kelas_id || '',
        kelas_nama: student.kelas?.nama_kelas || '-',
        stage: 'working',
        paket_id: bundle.paket.id,
        updated_at: Date.now(),
      });
    }
  };

  const handleAnswerChange = (soalId: string, val: any) => {
    setAnswers((prev) => ({ ...prev, [soalId]: val }));
  };

  const togglePgKompleks = (soalId: string, opt: string) => {
    const cur: string[] = Array.isArray(answers[soalId]) ? answers[soalId] : [];
    const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt].sort();
    handleAnswerChange(soalId, next);
  };

  const isQuestionAnswered = (q: RemedialAiSoalItem): boolean => {
    const val = answers[q.id];
    if (val === undefined || val === null) return false;
    if (Array.isArray(val)) return val.length > 0;
    return String(val).trim().length > 0;
  };

  const handleSubmitRemedial = async () => {
    if (!activeBundle || !student) return;
    const soalToWork = workingQuestions.length > 0 ? workingQuestions : activeBundle.remedialItemsToWork;
    const unansweredIdx = soalToWork.findIndex((q) => !isQuestionAnswered(q));

    if (unansweredIdx !== -1) {
      alert(
        `Masih ada soal yang belum dijawab (Nomor ${unansweredIdx + 1}). Jawab semua soal terlebih dahulu sebelum mengirim!`
      );
      setCurrentQIdx(unansweredIdx);
      return;
    }

    if (!confirm('Kirim semua jawaban remedial/perbaikan sekarang?')) {
      return;
    }

    setIsSavingRemedial(true);
    try {
      // Jika ada soal Essay, koreksi otomatis terlebih dahulu lewat API AI
      const essayQuestions = soalToWork.filter((q) => q.tipe === 'Essay');
      let essayGrades: Record<string, RemedialEssayGradeItem> = {};

      if (essayQuestions.length > 0) {
        try {
          const gradeRes = await fetch('/api/gemini/grade-remedial-essay', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              items: essayQuestions.map((q) => ({
                id: q.id,
                pertanyaan: q.pertanyaan,
                kunci: q.kunci,
                jawaban: String(answers[q.id] || ''),
                bobot: q.bobot > 0 ? q.bobot : 1,
              })),
            }),
          });
          if (gradeRes.ok) {
            const gradeData = await gradeRes.json();
            if (gradeData?.grades && typeof gradeData.grades === 'object') {
              essayGrades = gradeData.grades;
            }
          }
        } catch (gradeErr) {
          console.warn('Gagal memanggil auto-koreksi Essay AI, pakai fallback:', gradeErr);
        }
      }

      const prevRes = activeBundle.savedResult;

      // 1. Bangun peta skor & bobot UJIAN UTAMA sebagai dasar perhitungan kumulatif
      const detailUtama = parseDetailJawaban(activeBundle.hasilUtama?.detail_jawaban);
      const mainBobotBySoalId: Record<string, number> = {};
      const baseCumulativeScores: Record<string, number> = {};
      let totalBobotUtama = 0;

      activeBundle.mainSoal.forEach((s: any) => {
        const b = getSoalBobot(s);
        mainBobotBySoalId[s.id] = b;
        totalBobotUtama += b;
        const scUtama = hitungSkorSatuSoal(s, detailUtama[s.id], detailUtama);
        const prevSaved = prevRes?.cumulative_source_scores?.[s.id] ?? 0;
        baseCumulativeScores[s.id] = roundBobot(Math.max(scUtama, prevSaved), 2);
      });

      // 2. Gabungkan seluruh soal, jawaban, & skor Essay dari percobaan sebelumnya + percobaan ini
      const allRemedialItems: RemedialAiSoalItem[] =
        Array.isArray(prevRes?.all_remedial_items) && prevRes.all_remedial_items.length > 0
          ? prevRes.all_remedial_items
          : activeBundle.remedialItemsToWork.length > 0
            ? activeBundle.remedialItemsToWork
            : soalToWork;
      const mergedAnswers: Record<string, any> = {
        ...(prevRes?.all_jawaban_remedial || prevRes?.jawaban_remedial || {}),
        ...answers,
      };
      const mergedEssayGrades: Record<string, RemedialEssayGradeItem> = {
        ...(prevRes?.all_essay_grades || prevRes?.essay_grades || {}),
        ...essayGrades,
      };

      // 3. Evaluasi percobaan ini: tentukan mana yang benar dan mana yang MASIH SALAH (remaining_wrong_ids)
      let attemptBenarCount = 0;
      const remainingWrongIds: string[] = [];

      soalToWork.forEach((q) => {
        const qBobot = q.bobot > 0 ? q.bobot : 1;
        let sc = 0;
        let isBenar = false;

        if (q.tipe === 'Essay') {
          const eg = essayGrades[q.id];
          sc = eg ? eg.skor : 0;
          isBenar = Boolean(eg?.is_benar || sc >= qBobot * 0.7);
        } else {
          sc = hitungSkorSatuSoal(q, answers[q.id]);
          isBenar = sc >= qBobot - 0.001;
        }

        if (isBenar) {
          attemptBenarCount++;
        } else {
          remainingWrongIds.push(q.id);
        }

        // Jika soal remedial terpetakan ke nomor soal ujian utama, tambahkan skor perbaikannya ke skor kumulatif ujian utama
        if (q.source_soal_id && mainBobotBySoalId[q.source_soal_id] !== undefined) {
          const mappedMainBobot = mainBobotBySoalId[q.source_soal_id];
          const mappedEarned = roundBobot((sc / qBobot) * mappedMainBobot, 2);
          baseCumulativeScores[q.source_soal_id] = Math.max(
            baseCumulativeScores[q.source_soal_id] || 0,
            mappedEarned
          );
        }
      });

      // 4. Hitung Nilai Kumulatif = (Skor Benar Utama + Tambahan Skor Benar Remedial) / Total Bobot Ujian Utama * 100
      const earnedMapped = Object.values(baseCumulativeScores).reduce((acc, v) => acc + v, 0);

      // Tangani soal Essay AI topik bebas (tidak punya source_soal_id di ujian utama) secara proporsional terhadap kekurangan nilai utama
      const standaloneItems = allRemedialItems.filter(
        (q) => !q.source_soal_id || mainBobotBySoalId[q.source_soal_id] === undefined
      );
      let standaloneBonus = 0;
      if (standaloneItems.length > 0 && totalBobotUtama > 0) {
        let stTotalBobot = 0;
        let stEarnedBobot = 0;
        standaloneItems.forEach((q) => {
          const b = q.bobot > 0 ? q.bobot : 1;
          stTotalBobot += b;
          if (q.tipe === 'Essay') {
            stEarnedBobot += mergedEssayGrades[q.id]?.skor || 0;
          } else {
            stEarnedBobot += hitungSkorSatuSoal(q, mergedAnswers[q.id]);
          }
        });
        const remainingDeficit = Math.max(0, totalBobotUtama - earnedMapped);
        if (stTotalBobot > 0) {
          standaloneBonus = (stEarnedBobot / stTotalBobot) * remainingDeficit;
        }
      }

      const totalEarnedCumulative = Math.min(totalBobotUtama, earnedMapped + standaloneBonus);
      const skorKumulatif =
        totalBobotUtama > 0
          ? roundBobot((totalEarnedCumulative / totalBobotUtama) * 100, 2)
          : activeBundle.nilaiUtama;

      const nilaiAkhirAttemptIni = computeNilaiRemedialAkhir(
        activeBundle.nilaiUtama,
        skorKumulatif,
        config.kkm
      );

      // Catat jumlah percobaan & pertahankan nilai terbaik (tidak pernah turun saat mengulang)
      const nextAttemptCount = (prevRes?.attempt_count || 0) + 1;
      const bestNilaiAkhir = prevRes
        ? roundBobot(Math.max(prevRes.nilai_remedial_akhir, nilaiAkhirAttemptIni), 2)
        : nilaiAkhirAttemptIni;
      const completedAtIso = new Date().toISOString();
      const prevHistory: RemedialAttemptEntry[] = Array.isArray(prevRes?.attempt_history)
        ? prevRes.attempt_history
        : prevRes
          ? [
              {
                attempt: 1,
                jumlah_soal: prevRes.jumlah_soal_remedial,
                jumlah_benar: prevRes.jumlah_benar_remedial,
                skor_mentah: prevRes.skor_remedial_mentah,
                nilai_akhir: prevRes.nilai_remedial_akhir,
                completed_at: prevRes.completed_at,
              },
            ]
          : [];
      const nextHistory: RemedialAttemptEntry[] = [
        ...prevHistory,
        {
          attempt: nextAttemptCount,
          jumlah_soal: soalToWork.length,
          jumlah_benar: attemptBenarCount,
          skor_mentah: skorKumulatif,
          nilai_akhir: nilaiAkhirAttemptIni,
          completed_at: completedAtIso,
        },
      ];

      const resultPayload: RemedialStudentResult = {
        user_id: student.id,
        nama: student.nama,
        kelas_id: student.kelas_id || '',
        kelas_nama: student.kelas?.nama_kelas || '-',
        paket_id: activeBundle.paket.id,
        nilai_utama: activeBundle.nilaiUtama,
        kkm: config.kkm,
        is_remedial_required: activeBundle.nilaiUtama < config.kkm,
        mode_dikerjakan: activeBundle.modeToWork,
        soal_dikerjakan: compactRemedialItemsForStorage(soalToWork),
        jawaban_remedial: answers,
        essay_grades: essayGrades,
        all_remedial_items: compactRemedialItemsForStorage(allRemedialItems),
        all_jawaban_remedial: mergedAnswers,
        all_essay_grades: mergedEssayGrades,
        cumulative_source_scores: baseCumulativeScores,
        remaining_wrong_ids: remainingWrongIds,
        skor_kumulatif_terakhir: skorKumulatif,
        jumlah_soal_remedial: soalToWork.length,
        jumlah_benar_remedial: attemptBenarCount,
        skor_remedial_mentah: skorKumulatif,
        nilai_remedial_akhir: bestNilaiAkhir,
        attempt_count: nextAttemptCount,
        attempt_history: nextHistory,
        completed_at: completedAtIso,
      };

      const { error } = await saveRemedialStudentResult(resultPayload);
      if (error) throw error;

      setBundles((prev) =>
        prev.map((b) =>
          b.paket.id === activeBundle.paket.id ? { ...b, savedResult: resultPayload } : b
        )
      );

      // Cek apakah siswa sudah TUNTAS atau kesempatan remedial sudah HABIS (Opsi B)
      const isSudahTuntas = activeBundle.nilaiUtama >= config.kkm || bestNilaiAkhir >= config.kkm;
      const maxAtt = config.max_attempts ?? 1;
      const stillHasQuota = maxAtt === 0 || nextAttemptCount < maxAtt;
      const canRetryNext = !isSudahTuntas && stillHasQuota && remainingWrongIds.length > 0;

      updateRemedialPresence({
        user_id: student.id,
        nama: student.nama,
        kelas_id: student.kelas_id || '',
        kelas_nama: student.kelas?.nama_kelas || '-',
        stage: canRetryNext ? 'revealed' : 'done',
        paket_id: activeBundle.paket.id,
        updated_at: Date.now(),
      });

      if (canRetryNext) {
        // BELUM TUNTAS & masih punya kesempatan -> JANGAN tampilkan Review dulu!
        setStage('attempt_result');
      } else {
        // SUDAH TUNTAS (atau kesempatan remedial habis sesuai Opsi B) -> Buka Review!
        if (isSudahTuntas) {
          if (soundEnabled) playCelebrationFanfare();
          setShowConfetti(true);
          setTimeout(() => setShowConfetti(false), 4500);
        }
        setReviewTab('remedial');
        setStage('review');
      }
    } catch (err: any) {
      alert('Gagal menyimpan jawaban remedial: ' + (err?.message || 'Periksa koneksi internet.'));
    } finally {
      setIsSavingRemedial(false);
    }
  };

  // ==================== RENDER PER STAGE ====================

  if (stage === 'loading') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 border-4 border-emerald-400 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="font-bold text-slate-300 animate-pulse">Memuat Portal Remedial {appName}...</p>
      </div>
    );
  }

  if (stage === 'disabled') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-100 via-indigo-50/40 to-emerald-50/40 flex items-center justify-center p-4">
        <div className="bg-white max-w-md w-full rounded-3xl shadow-xl border border-slate-200 p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 p-2 mx-auto flex items-center justify-center">
            <img src={appLogo} alt="Logo" className="w-full h-full object-contain" />
          </div>
          <h1 className="text-xl font-black text-slate-800">Portal Remedial Belum Dibuka</h1>
          <p className="text-sm text-slate-500 leading-relaxed">
            Saat ini fitur Remedial sedang tidak diaktifkan oleh Guru/Admin sekolah. Silakan tunggu informasi selanjutnya dari pengawas.
          </p>
        </div>
      </div>
    );
  }

  // ==================== STAGE: LOGIN (MIRIP HALAMAN LOGIN / & /TES) ====================
  if (stage === 'login') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-950 p-4 relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-indigo-500/25 blur-3xl pointer-events-none" />

        <div className="w-full max-w-md bg-white/95 backdrop-blur-md rounded-3xl shadow-2xl border border-white/20 overflow-hidden relative z-10">
          <div className="bg-gradient-to-r from-indigo-700 via-indigo-800 to-emerald-700 p-6 text-center text-white space-y-2.5">
            <div className="w-16 h-16 rounded-2xl bg-white p-2 mx-auto shadow-lg flex items-center justify-center">
              <img
                src={appLogo}
                alt="Logo"
                className="w-full h-full object-contain"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/logo.png';
                }}
              />
            </div>
            <div>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-[10px] font-black uppercase tracking-widest text-emerald-200 mb-1">
                <Sparkles size={11} /> Portal Pengumuman &amp; Remedial
              </span>
              <h1 className="text-xl font-black tracking-tight">{appName}</h1>
              <p className="text-xs text-indigo-100 mt-0.5">
                {config.login_mode === 'dropdown'
                  ? 'Pilih kelas dan nama kamu untuk masuk ke ruang pengumuman nilai'
                  : 'Masukkan username dan password siswa untuk melihat nilai & remedial'}
              </p>
            </div>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            {loginError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            {config.login_mode === 'dropdown' ? (
              <>
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    1. Pilih Kelas
                  </label>
                  <div className="relative">
                    <Users size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-500 pointer-events-none" />
                    <select
                      value={selectedKelas}
                      onChange={(e) => handleSelectKelas(e.target.value)}
                      className="w-full pl-10 pr-9 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-600 font-bold text-sm text-slate-800 outline-none appearance-none cursor-pointer transition"
                    >
                      <option value="">-- Pilih Kelas Kamu --</option>
                      {kelasList.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.nama_kelas}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    2. Pilih Nama Lengkap
                  </label>
                  <div className="relative">
                    <UserCircle size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-600 pointer-events-none" />
                    <select
                      value={selectedSiswaId}
                      onChange={(e) => {
                        setSelectedSiswaId(e.target.value);
                        setLoginError('');
                      }}
                      disabled={!selectedKelas || isLoadingSiswa}
                      className="w-full pl-10 pr-9 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 font-bold text-sm text-slate-800 outline-none appearance-none cursor-pointer disabled:opacity-50 transition"
                    >
                      <option value="">
                        {!selectedKelas
                          ? '-- Pilih Kelas Terlebih Dahulu --'
                          : isLoadingSiswa
                            ? 'Memuat daftar nama...'
                            : '-- Pilih Nama Kamu --'}
                      </option>
                      {siswaList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.nama}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  </div>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Username Siswa
                  </label>
                  <div className="relative">
                    <User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-indigo-500" />
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Masukkan username..."
                      className="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-600 font-bold text-sm text-slate-800 outline-none transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-emerald-600" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan password..."
                      className="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 font-bold text-sm text-slate-800 outline-none transition"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={isSubmittingLogin}
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-emerald-600 hover:from-indigo-700 hover:to-emerald-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              <span>{isSubmittingLogin ? 'Memproses...' : 'Masuk Ruang Pengumuman'}</span>
              <ChevronRight size={18} />
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ==================== STAGE: WAITING / PENGUMUMAN ====================
  if (stage === 'waiting') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white flex flex-col items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.18),transparent_55%)] pointer-events-none" />

        <div className="w-full max-w-xl bg-white/10 backdrop-blur-xl border border-white/15 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6 relative z-10">
          <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0">
                <img src={appLogo} alt="Logo" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-[11px] font-bold text-emerald-300 uppercase tracking-wider">Peserta Terhubung</p>
                <h2 className="font-black text-base sm:text-lg text-white leading-tight">{student?.nama}</h2>
                <p className="text-xs text-indigo-200 font-semibold">{student?.kelas?.nama_kelas || '-'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/80 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
            >
              <LogOut size={14} /> Keluar
            </button>
          </div>

          {/* Kartu Pengumuman dari /adminremedial */}
          <div className="bg-white text-slate-800 rounded-2xl p-5 shadow-xl space-y-2.5">
            <div className="flex items-center gap-2 text-indigo-700 font-black text-sm uppercase tracking-wider">
              <Sparkles size={17} className="text-amber-500" />
              <span>{config.announcement_title || 'Pengumuman Hasil Ujian'}</span>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line font-medium">
              {config.announcement_body || 'Tunggu aba-aba dari Guru untuk membuka nilai ujian.'}
            </p>
          </div>

          {/* Animasi Menunggu Tombol START */}
          <div className="bg-indigo-950/60 border border-indigo-400/30 rounded-2xl p-5 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 border-2 border-emerald-400 text-emerald-300 flex items-center justify-center mx-auto animate-pulse">
              <Clock size={24} />
            </div>
            <div>
              <p className="font-extrabold text-sm sm:text-base text-white">
                Menunggu Guru Menekan Tombol START...
              </p>
              <p className="text-xs text-indigo-200 mt-1">
                Jangan tutup halaman ini. Hitungan mundur 10 detik pembukaan nilai akan dimulai otomatis secara serentak!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              className="text-[11px] font-bold px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-indigo-100 transition cursor-pointer"
            >
              {soundEnabled ? '🔊 Efek Suara: AKTIF' : '🔇 Efek Suara: MATI'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE: COUNTDOWN 10 DETIK MERIAH ====================
  if (stage === 'countdown') {
    const totalSec = config.countdown_seconds || 10;
    const progress = Math.max(0, Math.min(1, countdownVal / totalSec));
    const radius = 84;
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference * (1 - progress);

    return (
      <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-purple-950 to-emerald-950 text-white flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(250,204,21,0.18),transparent_60%)] animate-pulse pointer-events-none" />

        <div className="text-center space-y-6 relative z-10">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-black uppercase tracking-widest">
            <Sparkles size={15} className="animate-spin" />
            <span>Bersiap Membuka Nilai Ujian!</span>
          </div>

          <div className="relative w-56 h-56 mx-auto flex items-center justify-center">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r={radius}
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="12"
                fill="none"
              />
              <circle
                cx="100"
                cy="100"
                r={radius}
                stroke={countdownVal <= 3 ? '#FBBF24' : '#34D399'}
                strokeWidth="12"
                strokeLinecap="round"
                fill="none"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-all duration-700 ease-out"
              />
            </svg>
            <div
              key={countdownVal}
              className="absolute inset-0 flex flex-col items-center justify-center animate-in zoom-in-75 duration-300"
            >
              <span
                className={clsx(
                  'text-8xl font-black tabular-nums drop-shadow-2xl',
                  countdownVal <= 3 ? 'text-amber-300' : 'text-white'
                )}
              >
                {countdownVal}
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-lg font-extrabold text-white">{student?.nama}</p>
            <p className="text-xs font-bold text-indigo-200">{student?.kelas?.nama_kelas}</p>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE: REVEALED (NILAI TERBUKA + PAKET REMEDIAL) ====================
  if (stage === 'revealed') {
    return (
      <div className="min-h-screen bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-100 pb-16">
        <ConfettiOverlay active={showConfetti} />

        {/* Header Siswa */}
        <div className="max-w-4xl mx-auto px-4 pt-6 pb-8 text-white">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-lg">
                <img src={appLogo} alt="Logo" className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
                  🎉 Hasil Ujian Terbuka
                </p>
                <h1 className="text-lg sm:text-xl font-black leading-tight">{student?.nama}</h1>
                <p className="text-xs text-indigo-200 font-semibold">
                  {student?.kelas?.nama_kelas || '-'} • KKM: {config.kkm}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={refreshBundlesWithLatestConfig}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                title="Segarkan Data"
              >
                <RefreshCw size={16} className={clsx(isLoadingBundles && 'animate-spin')} />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-500 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <LogOut size={14} /> Keluar
              </button>
            </div>
          </div>
        </div>

        {/* Kartu Paket & Nilai */}
        <div className="max-w-4xl mx-auto px-4 -mt-2 space-y-5">
          {isLoadingBundles ? (
            <div className="bg-white rounded-3xl p-12 text-center shadow-xl">
              <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="font-bold text-slate-500 animate-pulse">Membuka rincian nilai &amp; soal remedialmu...</p>
            </div>
          ) : bundleLoadError ? (
            <div className="bg-white rounded-3xl p-10 text-center shadow-xl space-y-3 border border-rose-200">
              <p className="font-extrabold text-rose-700">Gagal Memuat Daftar Soal Remedial</p>
              <p className="text-xs text-slate-600">{bundleLoadError}</p>
              <button
                type="button"
                onClick={refreshBundlesWithLatestConfig}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer"
              >
                <RefreshCw size={14} /> Muat Ulang Soal
              </button>
            </div>
          ) : bundles.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center shadow-xl space-y-2">
              <p className="font-extrabold text-slate-700">Belum ada paket ujian yang diaktifkan pada sesi remedial ini.</p>
              <p className="text-xs text-slate-500">Hubungi Guru/Pengawas untuk memilih paket ujian di /adminremedial.</p>
            </div>
          ) : (
            bundles.map((b) => {
              const hasExam = Boolean(b.hasilUtama);
              const isTuntasUtama = b.nilaiUtama >= config.kkm;
              const isDoneRemedial = Boolean(b.savedResult);

              return (
                <div
                  key={b.paket.id}
                  className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden animate-in zoom-in-95 duration-300"
                >
                  {/* Header Nilai Meriah */}
                  <div
                    className={clsx(
                      'p-6 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                      !hasExam
                        ? 'bg-gradient-to-r from-slate-700 to-slate-800'
                        : isTuntasUtama
                          ? 'bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700'
                          : 'bg-gradient-to-r from-rose-600 via-orange-600 to-amber-600'
                    )}
                  >
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-black uppercase tracking-wider">
                        {!hasExam ? (
                          <>Belum Ada Nilai</>
                        ) : isTuntasUtama ? (
                          <>
                            <Trophy size={14} /> Selamat! Kamu Tuntas KKM
                          </>
                        ) : (
                          <>
                            <Sparkles size={14} /> Semangat! Saatnya Remedial
                          </>
                        )}
                      </span>
                      <h2 className="text-xl sm:text-2xl font-black">{b.paket.nama_paket}</h2>
                      {hasExam && (
                        <p className="text-xs font-bold text-white/90">
                          Benar: {b.jumlahBenarUtama} Soal • Salah: {b.jumlahSalahUtama} Soal (dari {b.mainSoal.length} soal)
                        </p>
                      )}
                    </div>

                    {hasExam && (
                      <div className="flex items-center gap-3">
                        <div className="bg-white/15 backdrop-blur-md border border-white/30 rounded-2xl px-5 py-3 text-center min-w-[110px]">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-white/80">
                            Nilai Ujian
                          </p>
                          <p className="text-4xl font-black tabular-nums">{formatBobot(b.nilaiUtama)}</p>
                        </div>

                        {isDoneRemedial && b.savedResult && (
                          <div className="bg-emerald-950/40 backdrop-blur-md border border-emerald-200/40 rounded-2xl px-4 py-3 text-center min-w-[115px]">
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-200">
                              Nilai Remedial
                            </p>
                            <p className="text-3xl font-black text-emerald-200 tabular-nums">
                              {formatBobot(b.savedResult.nilai_remedial_akhir)}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Body Aksi Paket */}
                  <div className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {!hasExam ? (
                      <p className="text-sm font-semibold text-slate-500">
                        Kamu belum mengikuti ujian utama untuk paket ini, sehingga belum ada data remedial.
                      </p>
                    ) : isDoneRemedial ? (
                      <>
                        <div className="space-y-1">
                          <div className={clsx(
                            'flex items-center gap-2 font-extrabold text-sm',
                            b.savedResult!.nilai_remedial_akhir >= config.kkm ? 'text-emerald-700' : 'text-amber-700'
                          )}>
                            {b.savedResult!.nilai_remedial_akhir >= config.kkm ? <CheckCircle2 size={18} /> : <Clock size={18} />}
                            <span>
                              {b.savedResult!.nilai_remedial_akhir >= config.kkm
                                ? 'Selamat! Nilai remedialmu sudah mencapai KKM!'
                                : `Percobaan ke-${b.savedResult!.attempt_count || 1} selesai — Nilai Kumulatif: ${formatBobot(b.savedResult!.nilai_remedial_akhir)} (belum mencapai KKM ${config.kkm})`}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500">
                            Percobaan: <strong>{b.savedResult!.attempt_count || 1}{config.max_attempts > 0 ? `/${config.max_attempts}x` : 'x (Sampai KKM)'}</strong>
                            {canStudentRetry(b) && (
                              <> • Masih ada <strong>{getNextAttemptQuestions(b).length} soal</strong> yang belum tepat (Review terkunci sampai tuntas).</>
                            )}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {canStudentRetry(b) && (
                            <button
                              type="button"
                              onClick={() => handleRetryRemedial(b)}
                              className="bg-amber-500 hover:bg-amber-600 text-white px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer"
                            >
                              <RefreshCw size={15} />
                              <span>
                                Lanjut Remedial Ke-{(b.savedResult!.attempt_count || 1) + 1} ({getNextAttemptQuestions(b).length} Soal Salah)
                              </span>
                            </button>
                          )}
                          {canOpenReview(b) && (
                            <button
                              type="button"
                              onClick={() => handleStartWorkingBundle(b)}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition active:scale-95 cursor-pointer"
                            >
                              <BookOpen size={16} />
                              <span>Buka Review</span>
                            </button>
                          )}
                        </div>
                      </>
                    ) : b.modeToWork === 'sempurna' ? (
                      <>
                        <div className="space-y-1">
                          <p className="font-extrabold text-emerald-700 text-sm">
                            🏆 Luar Biasa! Semua jawaban ujian utamamu benar (0 salah)!
                          </p>
                          <p className="text-xs text-slate-500">
                            Kamu bisa langsung melihat halaman Review seluruh soal ujian.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleStartWorkingBundle(b)}
                          className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition cursor-pointer"
                        >
                          <BookOpen size={16} />
                          <span>Lihat Review Soal Ujian</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="space-y-1">
                          <p className="font-extrabold text-slate-800 text-sm">
                            {isTuntasUtama
                              ? `Latihan Perbaikan Konsep (${b.remedialItemsToWork.length} Soal Salah di Ujian)`
                              : b.modeToWork === 'ai_mirip'
                                ? `Paket Soal Remedial Baru — Mirip Ujian Utama (${b.remedialItemsToWork.length} Soal)`
                                : `Paket Soal Remedial — Soal yang Salah di Ujian (${b.remedialItemsToWork.length} Soal)`}
                          </p>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {isTuntasUtama
                              ? 'Meskipun kamu sudah tuntas, jawab dulu soal-soal yang kemarin masih salah agar Review lengkap terbuka. Nilai tuntasmu tetap aman!'
                              : `Jawab seluruh ${b.remedialItemsToWork.length} soal remedial ini untuk memperbaiki nilaimu (maksimal sampai KKM ${config.kkm}) sekaligus membuka Review lengkap.`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleStartWorkingBundle(b)}
                          className={clsx(
                            'shrink-0 px-5 py-3 rounded-xl font-extrabold text-xs sm:text-sm text-white flex items-center justify-center gap-2 shadow-md transition active:scale-95 cursor-pointer',
                            isTuntasUtama
                              ? 'bg-emerald-600 hover:bg-emerald-700'
                              : 'bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700'
                          )}
                        >
                          <span>
                            {isTuntasUtama
                              ? `Jawab ${b.remedialItemsToWork.length} Soal Perbaikan`
                              : `Mulai Remedial (${b.remedialItemsToWork.length} Soal)`}
                          </span>
                          <ArrowRight size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ==================== STAGE: WORKING (KERJAKAN SOAL REMEDIAL / PERBAIKAN) ====================
  if (stage === 'working' && activeBundle) {
    const soalListWork = workingQuestions.length > 0 ? workingQuestions : activeBundle.remedialItemsToWork;
    const currentQ = soalListWork[currentQIdx];
    const answeredCount = soalListWork.filter((q) => isQuestionAnswered(q)).length;
    const currentAttemptNo = (activeBundle.savedResult?.attempt_count || 0) + 1;

    return (
      <div className="min-h-screen bg-slate-100 pb-20">
        {/* Top Bar Pengerjaan */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
          <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700">
                  {activeBundle.modeToWork === 'pengayaan_salah'
                    ? 'Perbaikan Konsep'
                    : activeBundle.modeToWork === 'ai_mirip'
                      ? 'Remedial AI'
                      : 'Remedial'}
                </span>
                <h1 className="font-extrabold text-sm text-slate-800 truncate">
                  {activeBundle.paket.nama_paket}
                </h1>
              </div>
              <p className="text-[11px] text-slate-500 font-semibold">
                {student?.nama} • Percobaan ke-{currentAttemptNo} • Terjawab {answeredCount}/{soalListWork.length} soal
              </p>
            </div>

            <button
              type="button"
              onClick={() => setStage('revealed')}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
            >
              <ArrowLeft size={14} /> Daftar Paket
            </button>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 pt-5 space-y-5">
          {/* Navigasi Nomor Soal */}
          <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap gap-1.5">
            {soalListWork.map((q, idx) => {
              const done = isQuestionAnswered(q);
              const isCurr = idx === currentQIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setCurrentQIdx(idx)}
                  className={clsx(
                    'w-9 h-9 rounded-xl font-black text-xs transition cursor-pointer border-2',
                    isCurr
                      ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm'
                      : done
                        ? 'bg-emerald-500 text-white border-emerald-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-indigo-300'
                  )}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {/* Kartu Soal Aktif */}
          {currentQ && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-indigo-600 text-white font-black text-xs px-3 py-1 rounded-lg">
                    Soal {currentQIdx + 1} dari {soalListWork.length}
                  </span>
                  <span className="bg-slate-100 text-slate-700 font-bold text-[11px] px-2.5 py-1 rounded-lg">
                    Acuan No. {currentQ.source_no} Ujian Utama
                  </span>
                  {activeBundle.modeToWork === 'ai_mirip' && (
                    <span
                      className={clsx(
                        'text-[11px] font-extrabold px-2.5 py-1 rounded-lg border',
                        currentQ.kesulitan === 'HOTS'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : currentQ.kesulitan === 'Mudah'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                      )}
                    >
                      {currentQ.kesulitan}
                    </span>
                  )}
                </div>
                <span className="text-xs font-bold text-slate-400">{currentQ.tipe}</span>
              </div>

              {/* Teks Pertanyaan (Rata Kiri & Tidak Memutus Kata) */}
              <div
                className="cbt-soal-content text-left text-slate-900 font-medium text-sm sm:text-base leading-relaxed"
                dangerouslySetInnerHTML={{ __html: formatSoalHtml(currentQ.pertanyaan) }}
              />

              {/* Opsi Jawaban */}
              {currentQ.tipe === 'PG' && (
                <div className="space-y-2.5">
                  {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                    const html = (currentQ as any)[`opsi_${opt}`];
                    if (!html || html === '<p><br></p>') return null;
                    const optKey = opt.toUpperCase();
                    const selected = String(answers[currentQ.id] || '').toUpperCase() === optKey;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleAnswerChange(currentQ.id, optKey)}
                        className={clsx(
                          'w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition cursor-pointer',
                          selected
                            ? 'bg-indigo-50 border-indigo-600 shadow-sm'
                            : 'bg-white border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        <span
                          className={clsx(
                            'w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0 mt-0.5',
                            selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {optKey}
                        </span>
                        <div
                          className="cbt-soal-content text-left flex-1 text-sm text-slate-800 font-medium"
                          dangerouslySetInnerHTML={{ __html: formatSoalHtml(html) }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQ.tipe === 'PG Kompleks' && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold text-indigo-700">Pilih lebih dari satu jawaban yang benar:</p>
                  {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                    const html = (currentQ as any)[`opsi_${opt}`];
                    if (!html || html === '<p><br></p>') return null;
                    const optKey = opt.toUpperCase();
                    const selected = Array.isArray(answers[currentQ.id]) && answers[currentQ.id].includes(optKey);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => togglePgKompleks(currentQ.id, optKey)}
                        className={clsx(
                          'w-full text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition cursor-pointer',
                          selected
                            ? 'bg-indigo-50 border-indigo-600 shadow-sm'
                            : 'bg-white border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        <span
                          className={clsx(
                            'w-7 h-7 rounded-lg flex items-center justify-center font-black text-xs shrink-0 mt-0.5',
                            selected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {selected ? <Check size={14} /> : optKey}
                        </span>
                        <div
                          className="cbt-soal-content text-left flex-1 text-sm text-slate-800 font-medium"
                          dangerouslySetInnerHTML={{ __html: formatSoalHtml(html) }}
                        />
                      </button>
                    );
                  })}
                </div>
              )}

              {currentQ.tipe === 'Benar/Salah' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['BENAR', 'SALAH'] as const).map((val) => {
                    const selected = String(answers[currentQ.id] || '').toUpperCase() === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => handleAnswerChange(currentQ.id, val)}
                        className={clsx(
                          'p-4 rounded-xl border-2 font-black text-sm transition cursor-pointer',
                          selected
                            ? val === 'BENAR'
                              ? 'bg-emerald-600 text-white border-emerald-700'
                              : 'bg-rose-600 text-white border-rose-700'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-400'
                        )}
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>
              )}

              {(currentQ.tipe === 'Isian' || currentQ.tipe === 'Essay') && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    Ketik Jawaban Kamu:
                  </label>
                  <textarea
                    rows={currentQ.tipe === 'Essay' ? 4 : 2}
                    value={answers[currentQ.id] || ''}
                    onChange={(e) => handleAnswerChange(currentQ.id, e.target.value)}
                    placeholder="Tulis jawabanmu di sini..."
                    className="w-full border-2 border-slate-200 focus:border-indigo-600 rounded-xl p-3 text-sm font-semibold text-slate-800 outline-none"
                  />
                </div>
              )}

              {/* Fallback Menjodohkan sederhana via dropdown */}
              {currentQ.tipe === 'Menjodohkan' && (() => {
                let premis: Array<{ id: string; text: string }> = [];
                let respons: Array<{ id: string; text: string }> = [];
                try {
                  premis = JSON.parse(currentQ.opsi_a || '[]');
                  respons = JSON.parse(currentQ.opsi_b || '[]');
                } catch {}
                const curPairs: Array<{ premisId: string; responsId: string }> = Array.isArray(answers[currentQ.id])
                  ? answers[currentQ.id]
                  : [];
                return (
                  <div className="space-y-3">
                    {premis.map((p, pIdx) => {
                      const matched = curPairs.find((c) => c.premisId === p.id);
                      return (
                        <div key={p.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                          <div className="text-xs font-bold text-slate-800">
                            {pIdx + 1}.{' '}
                            <span
                              className="cbt-soal-content"
                              dangerouslySetInnerHTML={{ __html: formatSoalHtml(p.text) }}
                            />
                          </div>
                          <select
                            value={matched?.responsId || ''}
                            onChange={(e) => {
                              const rId = e.target.value;
                              const filtered = curPairs.filter((c) => c.premisId !== p.id);
                              const next = rId ? [...filtered, { premisId: p.id, responsId: rId }] : filtered;
                              handleAnswerChange(currentQ.id, next);
                            }}
                            className="w-full border border-slate-300 bg-white rounded-lg p-2 text-xs font-bold text-slate-800"
                          >
                            <option value="">-- Pilih Pasangan --</option>
                            {respons.map((r, rIdx) => (
                              <option key={r.id} value={r.id}>
                                ({String.fromCharCode(65 + rIdx)}) {r.text.replace(/<[^>]*>/g, '').trim()}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Tombol Navigasi Bawah */}
              <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCurrentQIdx((prev) => Math.max(0, prev - 1))}
                  disabled={currentQIdx === 0}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft size={16} /> Sebelumnya
                </button>

                {currentQIdx < soalListWork.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentQIdx((prev) => Math.min(soalListWork.length - 1, prev + 1))}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <span>Selanjutnya</span>
                    <ArrowRight size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmitRemedial}
                    disabled={isSavingRemedial}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm flex items-center gap-1.5 shadow-md transition active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 size={16} />
                    <span>
                      {isSavingRemedial
                        ? soalListWork.some((q) => q.tipe === 'Essay')
                          ? 'AI Mengoreksi Essay...'
                          : 'Menyimpan...'
                        : 'Kirim Jawaban Remedial'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  // ==================== STAGE: ATTEMPT_RESULT (BELUM TUNTAS & MASIH BISA MENGULANG — REVIEW TERKUNCI) ====================
  if ((stage === 'attempt_result' || (stage === 'review' && activeBundle && !canOpenReview(activeBundle))) && activeBundle) {
    const savedRes = activeBundle.savedResult;
    const nextWrongQs = getNextAttemptQuestions(activeBundle);
    const nextAttemptNo = (savedRes?.attempt_count || 1) + 1;

    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-amber-950 to-indigo-950 flex items-center justify-center p-4">
        <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-amber-200 overflow-hidden animate-in zoom-in-95 duration-300">
          <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 p-6 text-white text-center space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-black uppercase tracking-wider">
              <Clock size={14} /> Percobaan ke-{savedRes?.attempt_count || 1} Selesai
            </span>
            <h1 className="text-2xl font-black">Belum Mencapai KKM ({config.kkm})</h1>
            <p className="text-xs font-bold text-white/90">
              {activeBundle.paket.nama_paket} • {student?.nama}
            </p>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                <p className="text-[10px] font-extrabold uppercase text-slate-500">Nilai Utama</p>
                <p className="text-2xl font-black text-rose-600 mt-0.5">
                  {formatBobot(savedRes?.nilai_utama ?? activeBundle.nilaiUtama)}
                </p>
              </div>
              <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-3">
                <p className="text-[10px] font-extrabold uppercase text-amber-800">Nilai Saat Ini</p>
                <p className="text-2xl font-black text-amber-900 mt-0.5">
                  {formatBobot(savedRes?.nilai_remedial_akhir ?? activeBundle.nilaiUtama)}
                </p>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3">
                <p className="text-[10px] font-extrabold uppercase text-rose-700">Sisa Salah</p>
                <p className="text-2xl font-black text-rose-800 mt-0.5">{nextWrongQs.length}</p>
              </div>
            </div>

            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-950 space-y-1.5 leading-relaxed">
              <p className="font-extrabold">
                💪 Jawaban benarmu di ujian utama &amp; remedial barusan tetap dihitung!
              </p>
              <p>
                Di percobaan ke-{savedRes?.attempt_count || 1}, kamu berhasil menjawab benar <strong>{savedRes?.jumlah_benar_remedial || 0} dari {savedRes?.jumlah_soal_remedial || 0} soal</strong>. Pada remedial berikutnya, kamu cukup mengerjakan <strong>{nextWrongQs.length} soal yang masih salah saja</strong>.
              </p>
            </div>

            <div className="bg-slate-100 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 font-semibold flex items-center gap-2">
              <Lock size={15} className="text-slate-500 shrink-0" />
              <span>
                Halaman Review &amp; Kunci Jawaban baru terbuka otomatis setelah nilaimu mencapai KKM <strong>{config.kkm}</strong> (atau setelah seluruh kesempatan remedial selesai).
              </span>
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleRetryRemedial(activeBundle)}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-black text-sm flex items-center justify-center gap-2 shadow-lg transition active:scale-95 cursor-pointer"
              >
                <RefreshCw size={17} />
                <span>
                  Lanjut Remedial ke-{nextAttemptNo}
                  {config.max_attempts > 0 ? ` dari ${config.max_attempts}` : ''} ({nextWrongQs.length} Soal Salah)
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStage('revealed')}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
              >
                Kembali ke Daftar Paket
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== STAGE: REVIEW (REVIEW UJIAN SEBELUMNYA + REVIEW REMEDIAL) ====================
  if (stage === 'review' && activeBundle) {
    const savedRes = activeBundle.savedResult;
    const detailUtama = parseDetailJawaban(activeBundle.hasilUtama?.detail_jawaban);
    const remedialQuestions = (
      (Array.isArray(savedRes?.all_remedial_items) && savedRes.all_remedial_items.length > 0
        ? savedRes.all_remedial_items
        : savedRes?.soal_dikerjakan) || []
    ).map((q) => hydrateRemedialItem(q, activeBundle.mainSoal, activeBundle.aiBank));
    const remedialAnswers = savedRes?.all_jawaban_remedial || savedRes?.jawaban_remedial || {};
    const remedialEssayGrades = savedRes?.all_essay_grades || savedRes?.essay_grades || {};

    const formatAnswerText = (soal: any, rawAns: any): string => {
      if (rawAns === undefined || rawAns === null || rawAns === '') return '(Tidak Dijawab)';
      if (Array.isArray(rawAns)) {
        if (rawAns.length === 0) return '(Tidak Dijawab)';
        if (typeof rawAns[0] === 'object') return `${rawAns.length} pasangan`;
        return rawAns.join(', ');
      }
      return String(rawAns);
    };

    const formatKeyText = (soal: any): string => {
      if (soal.tipe === 'Benar/Salah') return normalizeBenarSalahKey(soal.kunci) || soal.kunci || '-';
      if (soal.tipe === 'Menjodohkan') return 'Sesuai pasangan kunci';
      return soal.kunci || '-';
    };

    return (
      <div className="min-h-screen bg-slate-100 pb-20">
        <ConfettiOverlay active={showConfetti} />

        {/* Header Review */}
        <header className="bg-gradient-to-r from-indigo-900 via-slate-900 to-emerald-900 text-white py-5 px-4 shadow-lg">
          <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-300">
                📖 Halaman Review Pembelajaran
              </span>
              <h1 className="text-xl font-black mt-0.5">{activeBundle.paket.nama_paket}</h1>
              <p className="text-xs text-indigo-200 font-semibold">
                {student?.nama} ({student?.kelas?.nama_kelas || '-'})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStage('revealed')}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <ArrowLeft size={14} /> Kembali ke Nilai
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3.5 py-2 rounded-xl bg-rose-500/80 hover:bg-rose-600 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <LogOut size={14} /> Keluar
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 pt-6 space-y-5">
          {/* Ringkasan Progres Nilai */}
          {savedRes && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs text-center">
                <p className="text-[11px] font-extrabold uppercase text-slate-500">Nilai Ujian Utama</p>
                <p
                  className={clsx(
                    'text-3xl font-black mt-1',
                    savedRes.nilai_utama >= savedRes.kkm ? 'text-emerald-600' : 'text-rose-600'
                  )}
                >
                  {formatBobot(savedRes.nilai_utama)}
                </p>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs text-center">
                <p className="text-[11px] font-extrabold uppercase text-slate-500">Nilai Kumulatif (Utama + Remedial)</p>
                <p className="text-3xl font-black text-indigo-600 mt-1">
                  {formatBobot(savedRes.skor_kumulatif_terakhir ?? savedRes.skor_remedial_mentah)}
                </p>
                <p className="text-[11px] font-bold text-slate-400">
                  Percobaan terakhir: benar {savedRes.jumlah_benar_remedial}/{savedRes.jumlah_soal_remedial} soal
                </p>
              </div>
              <div className="bg-emerald-50 rounded-2xl p-4 border-2 border-emerald-300 shadow-2xs text-center">
                <p className="text-[11px] font-extrabold uppercase text-emerald-700">
                  Nilai Akhir Remedial (Max KKM {savedRes.kkm})
                </p>
                <p className="text-3xl font-black text-emerald-800 mt-1">
                  {formatBobot(savedRes.nilai_remedial_akhir)}
                </p>
                <p className="text-[11px] font-bold text-emerald-700 mt-0.5">
                  Percobaan ke-{savedRes.attempt_count || 1}
                  {config.max_attempts > 0 ? ` dari ${config.max_attempts}` : ' (Sampai KKM)'}
                </p>
              </div>
            </div>
          )}

          {/* Banner Coba Remedial Lagi jika belum mencapai KKM & kesempatan masih ada */}
          {savedRes && canStudentRetry(activeBundle) && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-extrabold text-sm text-amber-950">
                  Nilai remedialmu ({formatBobot(savedRes.nilai_remedial_akhir)}) belum mencapai KKM {config.kkm}.
                </p>
                <p className="text-xs text-amber-900/90 mt-0.5">
                  Pelajari hasil Review di bawah ini, lalu kamu masih memiliki kesempatan mengulang remedial!
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRetryRemedial(activeBundle)}
                className="shrink-0 bg-amber-500 hover:bg-amber-600 text-white px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer"
              >
                <RefreshCw size={15} />
                <span>
                  Coba Remedial Lagi (Ke-{(savedRes.attempt_count || 1) + 1}
                  {config.max_attempts > 0 ? `/${config.max_attempts}` : ''})
                </span>
              </button>
            </div>
          )}

          {/* Switcher Tab Review */}
          <div className="bg-white p-1.5 rounded-2xl border border-slate-200 shadow-2xs grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setReviewTab('remedial')}
              className={clsx(
                'py-2.5 rounded-xl font-extrabold text-xs sm:text-sm transition cursor-pointer',
                reviewTab === 'remedial'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              ✨ Review Remedial ({remedialQuestions.length} Soal)
            </button>
            <button
              type="button"
              onClick={() => setReviewTab('ujian')}
              className={clsx(
                'py-2.5 rounded-xl font-extrabold text-xs sm:text-sm transition cursor-pointer',
                reviewTab === 'ujian'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              📘 Review Ujian Sebelumnya ({activeBundle.mainSoal.length} Soal)
            </button>
          </div>

          {/* ISI TAB REVIEW REMEDIAL */}
          {reviewTab === 'remedial' && (
            <div className="space-y-4">
              {remedialQuestions.length === 0 ? (
                <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 text-sm font-bold text-emerald-700">
                  🏆 Tidak ada soal remedial karena nilai ujian utamamu sudah sempurna! Silakan buka tab Review Ujian Sebelumnya.
                </div>
              ) : (
                remedialQuestions.map((q, idx) => {
                  const ans = remedialAnswers[q.id];
                  const essayGrade = q.tipe === 'Essay' ? remedialEssayGrades[q.id] : undefined;
                  const isBenar =
                    q.tipe === 'Essay'
                      ? Boolean(essayGrade?.is_benar)
                      : isSoalJawabanSempurna(q, ans);
                  return (
                    <div
                      key={q.id}
                      className={clsx(
                        'bg-white rounded-2xl border-2 p-5 space-y-3 shadow-2xs',
                        isBenar ? 'border-emerald-200' : 'border-rose-200'
                      )}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="bg-slate-800 text-white text-xs font-black px-2.5 py-0.5 rounded-lg">
                            Remedial #{idx + 1} (Acuan No. {q.source_no})
                          </span>
                          <span className="bg-slate-100 text-slate-600 text-[11px] font-bold px-2 py-0.5 rounded-lg">
                            {q.kesulitan} • {q.tipe}
                          </span>
                          {essayGrade && (
                            <span className="bg-indigo-100 text-indigo-800 text-[11px] font-black px-2.5 py-0.5 rounded-lg">
                              Skor Essay AI: {formatBobot(essayGrade.skor)} / {formatBobot(essayGrade.bobot)}
                            </span>
                          )}
                        </div>
                        {isBenar ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                            <CheckCircle2 size={14} /> BENAR
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-100 text-rose-700 text-xs font-black">
                            <XCircle size={14} /> BELUM TEPAT
                          </span>
                        )}
                      </div>

                      <div
                        className="cbt-soal-content text-left text-sm text-slate-800 font-medium leading-relaxed"
                        dangerouslySetInnerHTML={{ __html: formatSoalHtml(q.pertanyaan) }}
                      />

                      {(q.tipe === 'PG' || q.tipe === 'PG Kompleks') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                            const html = (q as any)[`opsi_${opt}`];
                            if (!html || html === '<p><br></p>') return null;
                            const optKey = opt.toUpperCase();
                            const isKey = String(q.kunci || '')
                              .split(',')
                              .map((k) => k.trim().toUpperCase())
                              .includes(optKey);
                            const isUserPick = Array.isArray(ans)
                              ? ans.map((x: any) => String(x).toUpperCase()).includes(optKey)
                              : String(ans || '').toUpperCase() === optKey;
                            return (
                              <div
                                key={opt}
                                className={clsx(
                                  'p-2.5 rounded-xl border text-xs flex items-start gap-2',
                                  isKey
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold'
                                    : isUserPick
                                      ? 'bg-rose-50 border-rose-300 text-rose-900 font-bold'
                                      : 'bg-slate-50 border-slate-200 text-slate-600'
                                )}
                              >
                                <span className="font-black">{optKey}.</span>
                                <div
                                  className="cbt-soal-content text-left flex-1"
                                  dangerouslySetInnerHTML={{ __html: formatSoalHtml(html) }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs pt-2 border-t border-slate-100">
                        <span className="font-bold text-slate-700">
                          Jawabanmu:{' '}
                          <strong className={isBenar ? 'text-emerald-700' : 'text-rose-700'}>
                            {formatAnswerText(q, ans)}
                          </strong>
                        </span>
                        <span className="font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                          Kunci Benar: {formatKeyText(q)}
                        </span>
                      </div>

                      {essayGrade?.feedback && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-950 leading-relaxed">
                          <strong>🤖 Catatan Koreksi AI:</strong> {essayGrade.feedback}
                        </div>
                      )}

                      {q.pembahasan && (
                        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 text-xs text-indigo-950 leading-relaxed">
                          <strong>💡 Pembahasan:</strong> {q.pembahasan}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* ISI TAB REVIEW UJIAN SEBELUMNYA */}
          {reviewTab === 'ujian' && (
            <div className="space-y-4">
              {activeBundle.mainSoal.map((soal, idx) => {
                const ans = detailUtama[soal.id];
                const isBenar = isSoalJawabanSempurna(soal, ans, detailUtama);
                return (
                  <div
                    key={soal.id}
                    className={clsx(
                      'bg-white rounded-2xl border-2 p-5 space-y-3 shadow-2xs',
                      isBenar ? 'border-emerald-200' : 'border-rose-200'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="bg-indigo-600 text-white text-xs font-black px-2.5 py-0.5 rounded-lg">
                        Ujian Utama No. {idx + 1} ({soal.tipe})
                      </span>
                      {isBenar ? (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                          <CheckCircle2 size={14} /> BENAR
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-rose-100 text-rose-700 text-xs font-black">
                          <XCircle size={14} /> SALAH
                        </span>
                      )}
                    </div>

                    <div
                      className="cbt-soal-content text-left text-sm text-slate-800 font-medium leading-relaxed"
                      dangerouslySetInnerHTML={{ __html: formatSoalHtml(soal.pertanyaan) }}
                    />

                    {(soal.tipe === 'PG' || soal.tipe === 'PG Kompleks') && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                          const html = soal[`opsi_${opt}`];
                          if (!html || html === '<p><br></p>') return null;
                          const optKey = opt.toUpperCase();
                          const isKey = String(soal.kunci || '')
                            .split(',')
                            .map((k: string) => k.trim().toUpperCase())
                            .includes(optKey);
                          const isUserPick = Array.isArray(ans)
                            ? ans.map((x: any) => String(x).toUpperCase()).includes(optKey)
                            : String(ans || '').toUpperCase() === optKey;
                          return (
                            <div
                              key={opt}
                              className={clsx(
                                'p-2.5 rounded-xl border text-xs flex items-start gap-2',
                                isKey
                                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold'
                                  : isUserPick
                                    ? 'bg-rose-50 border-rose-300 text-rose-900 font-bold'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                              )}
                            >
                              <span className="font-black">{optKey}.</span>
                              <div
                                className="cbt-soal-content text-left flex-1"
                                dangerouslySetInnerHTML={{ __html: formatSoalHtml(html) }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs pt-2 border-t border-slate-100">
                      <span className="font-bold text-slate-700">
                        Jawabanmu Kemarin:{' '}
                        <strong className={isBenar ? 'text-emerald-700' : 'text-rose-700'}>
                          {formatAnswerText(soal, ans)}
                        </strong>
                      </span>
                      <span className="font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                        Kunci Benar: {formatKeyText(soal)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }

  return null;
}
