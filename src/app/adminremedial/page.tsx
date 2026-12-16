'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { filterDemoData } from '@/lib/demo-filter';
import { normalizeSoalList, formatBobot, getSoalBobot, formatSoalHtml } from '@/lib/soal-helper';
import {
  DEFAULT_REMEDIAL_CONFIG,
  PENGATURAN_KEY_FITUR_REMEDIAL,
  clearRemedialPresenceAll,
  deleteRemedialStudentResult,
  fetchFiturRemedialAktif,
  fetchRemedialAiSoal,
  fetchRemedialConfig,
  fetchRemedialPresenceList,
  fetchRemedialResultKeysCount,
  fetchRemedialResultsMap,
  getRemedialPaketSetting,
  saveRemedialAiSoal,
  saveRemedialConfig,
  type RemedialAiQuestionType,
  type RemedialAiScope,
  type RemedialAiSoalItem,
  type RemedialConfig,
  type RemedialDifficulty,
  type RemedialPaketMode,
  type RemedialPresenceItem,
  type RemedialStudentResult,
} from '@/lib/remedial';
import {
  Sparkles,
  ArrowLeft,
  PlayCircle,
  RefreshCw,
  Save,
  Users,
  Check,
  CheckCircle2,
  Clock,
  BookOpen,
  Trash2,
  Copy,
  AlertTriangle,
  Trophy,
  Edit3,
  ShieldCheck,
  Settings,
  X,
  ArrowRight,
  Info,
} from 'lucide-react';
import clsx from 'clsx';
import TopTenLeaderboardStage, { unlockStageAudio } from '@/components/TopTenLeaderboardStage';

type AdminTab = 'kontrol' | 'ai_soal' | 'pantau';

export default function AdminRemedialPage() {
  const router = useRouter();
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [appName, setAppName] = useState('CBT B-TEK');
  const [appLogo, setAppLogo] = useState('/logo.png');

  const [activeTab, setActiveTab] = useState<AdminTab>('kontrol');
  const [isFiturAktif, setIsFiturAktif] = useState(false);
  const [isTogglingFitur, setIsTogglingFitur] = useState(false);

  const [config, setConfig] = useState<RemedialConfig>({ ...DEFAULT_REMEDIAL_CONFIG });
  const [kelasList, setKelasList] = useState<any[]>([]);
  const [paketList, setPaketList] = useState<any[]>([]);
  const [isLoadingInit, setIsLoadingInit] = useState(true);
  const [initError, setInitError] = useState('');
  const [isSavingConfig, setIsSavingConfig] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Live countdown preview & Panggung Peringkat 1-10 pada layar admin
  const [adminCountdownLeft, setAdminCountdownLeft] = useState(0);
  const [stagePaketId, setStagePaketId] = useState('');
  const [isTopTenStageOpen, setIsTopTenStageOpen] = useState(false);
  const [stageRevealKey, setStageRevealKey] = useState(0);
  const [skipStageCountdown, setSkipStageCountdown] = useState(false);

  // Tab 2: Mode Soal & Generator AI per Paket
  const [aiPaketId, setAiPaketId] = useState('');
  const [sourceSoalList, setSourceSoalList] = useState<any[]>([]);
  const [isLoadingSourceSoal, setIsLoadingSourceSoal] = useState(false);
  const [aiSoalList, setAiSoalList] = useState<RemedialAiSoalItem[]>([]);
  const [aiEngine, setAiEngine] = useState<'auto' | 'groq' | 'gemini'>('auto');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiProgressText, setAiProgressText] = useState('');
  const [regeneratingNo, setRegeneratingNo] = useState<number | null>(null);
  const [editingAiId, setEditingAiId] = useState<string | null>(null);
  const [isSavingAiBank, setIsSavingAiBank] = useState(false);
  const [customEssayTopic, setCustomEssayTopic] = useState('');
  const [customEssayCount, setCustomEssayCount] = useState(3);
  const [isGeneratingCustomEssay, setIsGeneratingCustomEssay] = useState(false);

  // Tab 3: Pantau Live & Hasil Remedial
  const [presenceList, setPresenceList] = useState<RemedialPresenceItem[]>([]);
  const [remedialResultsMap, setRemedialResultsMap] = useState<Record<string, RemedialStudentResult>>({});
  const [remedialTotalCount, setRemedialTotalCount] = useState(0);
  const [hasLoadedResultsMap, setHasLoadedResultsMap] = useState(false);
  const [monitorPaketId, setMonitorPaketId] = useState('');
  const [monitorKelasId, setMonitorKelasId] = useState('ALL');
  const [isRefreshingMonitor, setIsRefreshingMonitor] = useState(false);
  const [isRefreshingPresence, setIsRefreshingPresence] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem('cbt_user');
    if (!savedUser) {
      router.replace('/');
      return;
    }
    try {
      const parsed = JSON.parse(savedUser);
      if (parsed?.role?.toLowerCase() !== 'admin') {
        router.replace('/token');
        return;
      }
      // Wali kelas tidak boleh mengubah pengaturan remedial global
      const isWali =
        !parsed.username?.startsWith('demo_admin_') &&
        ((Array.isArray(parsed.allowed_kelas_ids) && parsed.allowed_kelas_ids.length > 0) ||
          parsed.is_wali_kelas ||
          parsed.kelas_id);
      if (isWali) {
        router.replace('/admin/statistik');
        return;
      }
    } catch {
      router.replace('/');
      return;
    }
    setIsCheckingAuth(false);
    initData();
  }, [router]);

  const initData = async () => {
    setIsLoadingInit(true);
    setInitError('');
    try {
      const [
        fiturAktif,
        cfg,
        { data: kData, error: kErr },
        { data: pData, error: pErr },
        { data: appPeng },
        presList,
      ] = await Promise.all([
        fetchFiturRemedialAktif(),
        fetchRemedialConfig(),
        supabase.from('kelas').select('id, nama_kelas').order('nama_kelas', { ascending: true }),
        supabase
          .from('paket')
          .select('id, nama_paket, status, created_at')
          .neq('status', 'Diarsipkan')
          .order('created_at', { ascending: false }),
        supabase.from('pengaturan').select('kunci, nilai').in('kunci', ['nama_aplikasi', 'logo_aplikasi']),
        fetchRemedialPresenceList(),
      ]);

      if (kErr) throw kErr;
      if (pErr) throw pErr;

      setIsFiturAktif(fiturAktif);
      setConfig(cfg);
      const cleanKelas = filterDemoData(kData, 'kelas') || [];
      const cleanPaket = filterDemoData(pData, 'paket') || [];
      setKelasList(cleanKelas);
      setPaketList(cleanPaket);
      setPresenceList(presList);

      (appPeng || []).forEach((item: any) => {
        if (item.kunci === 'nama_aplikasi' && item.nilai) setAppName(item.nilai);
        if (item.kunci === 'logo_aplikasi' && item.nilai) setAppLogo(item.nilai);
      });

      const defaultPaket = cfg.active_paket_ids[0] || cleanPaket[0]?.id || '';
      if (defaultPaket) {
        setAiPaketId(defaultPaket);
        setMonitorPaketId((prev) => prev || defaultPaket);
        setStagePaketId(defaultPaket);
      }

      // Hitung jumlah hasil remedial secara sangat ringan (~5 KB, hanya kolom kunci);
      // isi JSON lengkap baru dimuat saat admin membuka Tab 3 (Pantau & Hasil)
      fetchRemedialResultKeysCount()
        .then((cnt) => setRemedialTotalCount(cnt))
        .catch(() => {});
    } catch (err: any) {
      console.error('Gagal memuat data /adminremedial:', err);
      setInitError(err?.message || 'Gagal memuat daftar paket ujian dari database.');
    } finally {
      setIsLoadingInit(false);
    }
  };

  // Timer preview countdown 10 detik saat admin menekan START
  useEffect(() => {
    if (config.event_status !== 'started' || !config.countdown_start_at) {
      setAdminCountdownLeft(0);
      return;
    }
    const updateTick = () => {
      const elapsedSec = (Date.now() - (config.countdown_start_at || 0)) / 1000;
      const rem = Math.max(0, Math.ceil((config.countdown_seconds || 10) - elapsedSec));
      setAdminCountdownLeft(rem);
    };
    updateTick();
    const timer = setInterval(updateTick, 250);
    return () => clearInterval(timer);
  }, [config.event_status, config.countdown_start_at, config.countdown_seconds]);

  // Muat soal sumber & bank soal remedial AI saat paket dipilih di tab AI
  useEffect(() => {
    if (!aiPaketId) {
      setSourceSoalList([]);
      setAiSoalList([]);
      return;
    }
    loadPaketSoalForAi(aiPaketId);
  }, [aiPaketId]);

  const loadPaketSoalForAi = async (paketId: string) => {
    setIsLoadingSourceSoal(true);
    try {
      const [{ data: psData }, savedAi] = await Promise.all([
        supabase
          .from('paket_soal')
          .select('soal(*)')
          .eq('paket_id', paketId)
          .order('created_at', { ascending: true }),
        fetchRemedialAiSoal(paketId),
      ]);
      const normalized = normalizeSoalList((psData || []).map((d: any) => d.soal).filter(Boolean));
      setSourceSoalList(normalized);
      setAiSoalList(savedAi);
    } catch (err) {
      console.error('Gagal memuat soal paket untuk remedial:', err);
    } finally {
      setIsLoadingSourceSoal(false);
    }
  };

  const refreshPresenceOnly = async () => {
    setIsRefreshingPresence(true);
    try {
      const [pres, cnt] = await Promise.all([
        fetchRemedialPresenceList(),
        fetchRemedialResultKeysCount(),
      ]);
      setPresenceList(pres);
      if (!hasLoadedResultsMap) setRemedialTotalCount(cnt);
    } finally {
      setIsRefreshingPresence(false);
    }
  };

  const refreshMonitorData = async (silent = false) => {
    if (!silent) setIsRefreshingMonitor(true);
    try {
      const [pres, resMap] = await Promise.all([
        fetchRemedialPresenceList(),
        fetchRemedialResultsMap(),
      ]);
      setPresenceList(pres);
      setRemedialResultsMap(resMap);
      setRemedialTotalCount(Object.keys(resMap).length);
      setHasLoadedResultsMap(true);
    } finally {
      if (!silent) setIsRefreshingMonitor(false);
    }
  };

  const aktifkanFiturSekarang = async () => {
    setIsTogglingFitur(true);
    try {
      const { error } = await supabase
        .from('pengaturan')
        .upsert({ kunci: PENGATURAN_KEY_FITUR_REMEDIAL, nilai: 'true' }, { onConflict: 'kunci' });
      if (error) throw error;
      setIsFiturAktif(true);
      localStorage.setItem('cbt_fitur_remedial_aktif', 'true');
      window.dispatchEvent(new Event('cbt_remedial_toggle'));
      alert('✅ Fitur Remedial & integrasi ke Hasil Ujian + Statistik berhasil diaktifkan!');
    } catch (err: any) {
      alert('Gagal mengaktifkan fitur: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsTogglingFitur(false);
    }
  };

  const persistConfig = async (nextCfg: RemedialConfig, successMsg?: string) => {
    setIsSavingConfig(true);
    try {
      const { error } = await saveRemedialConfig(nextCfg);
      if (error) throw error;
      setConfig(nextCfg);
      if (successMsg) alert(successMsg);
      return true;
    } catch (err: any) {
      alert('Gagal menyimpan pengaturan remedial: ' + (err?.message || 'Terjadi kesalahan'));
      return false;
    } finally {
      setIsSavingConfig(false);
    }
  };

  const activePaketOptions = useMemo(
    () => paketList.filter((p) => config.active_paket_ids.includes(p.id)),
    [paketList, config.active_paket_ids]
  );

  const stagePaketOptions = useMemo(
    () => (activePaketOptions.length > 0 ? activePaketOptions : paketList),
    [activePaketOptions, paketList]
  );

  // Pastikan pilihan mapel panggung Top 10 selalu terisi dan sinkron
  useEffect(() => {
    if (stagePaketOptions.length === 0) return;
    if (!stagePaketId || !stagePaketOptions.some((p) => p.id === stagePaketId)) {
      setStagePaketId(stagePaketOptions[0].id);
    }
  }, [stagePaketOptions, stagePaketId]);

  const handleStartEvent = async () => {
    let activeIdsToUse = config.active_paket_ids;
    if (activeIdsToUse.length === 0) {
      const chosenPaket = paketList.find((p) => p.id === stagePaketId) || paketList[0];
      if (!chosenPaket) {
        alert('Belum ada Paket Ujian yang tersedia. Buat paket ujian terlebih dahulu!');
        return;
      }
      if (
        !confirm(
          `Anda belum mencentang paket di sebelah kanan.\n\nAktifkan "${chosenPaket.nama_paket}" di sesi /remedial dan mulai buka nilai sekarang?`
        )
      ) {
        return;
      }
      activeIdsToUse = [chosenPaket.id];
    }
    unlockStageAudio();
    if (
      !confirm(
        `🚀 MULAI PEMBUKAAN NILAI SERENTAK?\n\nLayar seluruh siswa yang sedang membuka halaman /remedial akan langsung menjalankan hitungan mundur ${config.countdown_seconds || 10} detik, lalu membuka nilai dengan efek meriah.\n\nLayar panggung admin juga akan menampilkan animasi Peringkat 1–10 untuk mata pelajaran terpilih.`
      )
    ) {
      return;
    }
    unlockStageAudio();
    const targetPaketId =
      stagePaketId && activeIdsToUse.includes(stagePaketId)
        ? stagePaketId
        : activeIdsToUse[0];
    setStagePaketId(targetPaketId);
    setSkipStageCountdown(false);

    const nextCfg: RemedialConfig = {
      ...config,
      active_paket_ids: activeIdsToUse,
      event_status: 'started',
      countdown_seconds: 10,
      countdown_start_at: Date.now(),
    };
    const ok = await persistConfig(nextCfg);
    if (ok) {
      setStageRevealKey((k) => k + 1);
      setIsTopTenStageOpen(true);
    }
  };

  const handleResetEventToWaiting = async (clearPresence = false) => {
    if (
      !confirm(
        'Kembalikan sesi /remedial ke layar Pengumuman / Ruang Tunggu?\n\nSiswa akan kembali menunggu hingga Anda menekan tombol START lagi.'
      )
    ) {
      return;
    }
    setIsTopTenStageOpen(false);
    setSkipStageCountdown(false);
    const nextCfg: RemedialConfig = {
      ...config,
      event_status: 'waiting',
      countdown_start_at: null,
    };
    const ok = await persistConfig(nextCfg);
    if (ok && clearPresence) {
      await clearRemedialPresenceAll();
      setPresenceList([]);
    }
  };

  const toggleAllowedKelas = (kelasId: string) => {
    setConfig((prev) => {
      const exists = prev.allowed_kelas_ids.includes(kelasId);
      return {
        ...prev,
        allowed_kelas_ids: exists
          ? prev.allowed_kelas_ids.filter((id) => id !== kelasId)
          : [...prev.allowed_kelas_ids, kelasId],
      };
    });
  };

  const toggleActivePaket = (paketId: string) => {
    setConfig((prev) => {
      const exists = prev.active_paket_ids.includes(paketId);
      const nextIds = exists
        ? prev.active_paket_ids.filter((id) => id !== paketId)
        : [...prev.active_paket_ids, paketId];
      return {
        ...prev,
        active_paket_ids: nextIds,
      };
    });
  };

  const currentAiPaketSetting = useMemo(
    () => (aiPaketId ? getRemedialPaketSetting(config, aiPaketId) : null),
    [config, aiPaketId]
  );

  const updateCurrentAiPaketSetting = (patch: Partial<{
    mode: RemedialPaketMode;
    ai_scope: RemedialAiScope;
    ai_difficulty: RemedialDifficulty;
    ai_question_type: RemedialAiQuestionType;
    selected_numbers: number[];
  }>) => {
    if (!aiPaketId) return;
    setConfig((prev) => {
      const prevSet = getRemedialPaketSetting(prev, aiPaketId);
      return {
        ...prev,
        paket_settings: {
          ...prev.paket_settings,
          [aiPaketId]: {
            ...prevSet,
            ...patch,
          },
        },
      };
    });
  };

  const toggleSourceNumber = (no: number) => {
    if (!currentAiPaketSetting) return;
    const exists = currentAiPaketSetting.selected_numbers.includes(no);
    const next = exists
      ? currentAiPaketSetting.selected_numbers.filter((n) => n !== no)
      : [...currentAiPaketSetting.selected_numbers, no].sort((a, b) => a - b);
    updateCurrentAiPaketSetting({ selected_numbers: next });
  };

  // Generate Soal Remedial AI secara batch (5 soal per panggilan agar anti-timeout & rapi)
  const handleGenerateAiQuestions = async (overrideNumbers?: number[]) => {
    if (!aiPaketId || !currentAiPaketSetting) return;
    const paketObj = paketList.find((p) => p.id === aiPaketId);
    const targetNumbers =
      overrideNumbers && overrideNumbers.length > 0
        ? overrideNumbers
        : currentAiPaketSetting.selected_numbers.length > 0
          ? currentAiPaketSetting.selected_numbers
          : sourceSoalList.map((_, i) => i + 1);

    if (targetNumbers.length === 0) {
      alert('Pilih minimal 1 nomor soal ujian utama yang akan dibuatkan soal remedial AI!');
      return;
    }

    const selectedSources = targetNumbers
      .map((no) => {
        const s = sourceSoalList[no - 1];
        if (!s) return null;
        return {
          id: s.id,
          no,
          tipe: s.tipe,
          bobot: getSoalBobot(s),
          pertanyaan: s.pertanyaan,
          opsi_a: s.opsi_a,
          opsi_b: s.opsi_b,
          opsi_c: s.opsi_c,
          opsi_d: s.opsi_d,
          opsi_e: s.opsi_e,
          kunci: s.kunci,
        };
      })
      .filter(Boolean);

    if (selectedSources.length === 0) {
      alert('Nomor soal sumber tidak ditemukan pada paket ini.');
      return;
    }

    if (overrideNumbers?.length === 1) {
      setRegeneratingNo(overrideNumbers[0]);
    } else {
      setIsGeneratingAi(true);
    }

    try {
      const BATCH_SIZE = 5;
      const generatedAll: RemedialAiSoalItem[] = [];

      for (let i = 0; i < selectedSources.length; i += BATCH_SIZE) {
        const batch = selectedSources.slice(i, i + BATCH_SIZE);
        setAiProgressText(
          `AI sedang menyusun soal nomor ${batch.map((b: any) => b.no).join(', ')} (${Math.min(i + batch.length, selectedSources.length)}/${selectedSources.length})...`
        );

        const res = await fetch('/api/gemini/generate-remedial', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            namaPaket: paketObj?.nama_paket || 'Paket Ujian',
            difficulty: currentAiPaketSetting.ai_difficulty,
            questionType: currentAiPaketSetting.ai_question_type || 'auto',
            sourceQuestions: batch,
            provider: aiEngine,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          if (data.error === 'API_KEY_MISSING') {
            alert('API Key AI (Groq / Gemini) belum diisi! Silakan isi terlebih dahulu di menu Pengaturan.');
            return;
          }
          throw new Error(data.error || 'Gagal membuat soal remedial AI.');
        }

        if (Array.isArray(data.questions)) {
          generatedAll.push(...data.questions);
        }
      }

      // Gabungkan hasil baru ke daftar aiSoalList (ganti nomor yang sama, pertahankan nomor lain)
      const replacedNos = new Set(generatedAll.map((g) => g.source_no));
      const merged = [
        ...aiSoalList.filter((item) => !replacedNos.has(item.source_no)),
        ...generatedAll,
      ].sort((a, b) => a.source_no - b.source_no);

      setAiSoalList(merged);
      await saveRemedialAiSoal(aiPaketId, merged);

      // Pastikan mode paket otomatis diset ke ai_mirip & nomor tersimpan
      const nextNumbers = Array.from(new Set(merged.map((m) => m.source_no))).sort((a, b) => a - b);
      const nextCfg: RemedialConfig = {
        ...config,
        paket_settings: {
          ...config.paket_settings,
          [aiPaketId]: {
            ...currentAiPaketSetting,
            mode: 'ai_mirip',
            selected_numbers: nextNumbers,
          },
        },
      };
      await saveRemedialConfig(nextCfg);
      setConfig(nextCfg);

      if (!overrideNumbers) {
        alert(`✅ Berhasil membuat & menyimpan ${generatedAll.length} soal remedial baru dengan AI!`);
      }
    } catch (err: any) {
      alert('Gagal generate soal AI: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsGeneratingAi(false);
      setRegeneratingNo(null);
      setAiProgressText('');
    }
  };

  // Generate Soal Essay Baru berdasarkan topik bebas lewat AI
  const handleGenerateCustomEssayAi = async () => {
    if (!aiPaketId || !currentAiPaketSetting) return;
    if (!customEssayTopic.trim()) {
      alert('Masukkan topik atau materi untuk soal Essay yang ingin dibuat AI!');
      return;
    }

    const paketObj = paketList.find((p) => p.id === aiPaketId);
    const maxExistingNo = aiSoalList.reduce((m, item) => Math.max(m, item.source_no || 0), sourceSoalList.length);
    const startNo = maxExistingNo + 1;

    setIsGeneratingCustomEssay(true);
    try {
      const res = await fetch('/api/gemini/generate-remedial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          namaPaket: paketObj?.nama_paket || 'Paket Ujian',
          difficulty: currentAiPaketSetting.ai_difficulty,
          questionType: 'essay',
          customEssayTopic: customEssayTopic.trim(),
          customEssayCount,
          startSourceNo: startNo,
          provider: aiEngine,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'API_KEY_MISSING') {
          alert('API Key AI (Groq / Gemini) belum diisi! Silakan isi di menu Pengaturan.');
          return;
        }
        throw new Error(data.error || 'Gagal membuat soal Essay AI.');
      }

      const created: RemedialAiSoalItem[] = Array.isArray(data.questions) ? data.questions : [];
      if (created.length === 0) throw new Error('AI tidak mengembalikan soal Essay.');

      const merged = [...aiSoalList, ...created].sort((a, b) => a.source_no - b.source_no);
      setAiSoalList(merged);
      await saveRemedialAiSoal(aiPaketId, merged);

      const nextNumbers = Array.from(new Set(merged.map((m) => m.source_no))).sort((a, b) => a - b);
      const nextCfg: RemedialConfig = {
        ...config,
        paket_settings: {
          ...config.paket_settings,
          [aiPaketId]: {
            ...currentAiPaketSetting,
            mode: 'ai_mirip',
            ai_scope: 'all_selected',
            selected_numbers: nextNumbers,
          },
        },
      };
      await saveRemedialConfig(nextCfg);
      setConfig(nextCfg);
      setCustomEssayTopic('');
      alert(`✅ Berhasil membuat & menyimpan ${created.length} soal Essay baru lewat AI! (Cakupan otomatis diatur agar siswa langsung menerima soal Essay tersebut).`);
    } catch (err: any) {
      alert('Gagal membuat soal Essay AI: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsGeneratingCustomEssay(false);
    }
  };

  const handleSaveAiBankAndSetting = async () => {
    if (!aiPaketId) return;
    setIsSavingAiBank(true);
    try {
      await Promise.all([saveRemedialConfig(config), saveRemedialAiSoal(aiPaketId, aiSoalList)]);
      setEditingAiId(null);
      alert('✅ Pengaturan mode remedial & bank soal AI berhasil disimpan!');
    } catch (err: any) {
      alert('Gagal menyimpan bank soal AI: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setIsSavingAiBank(false);
    }
  };

  const handleUpdateAiItemField = (id: string, field: keyof RemedialAiSoalItem, val: any) => {
    setAiSoalList((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: val } : item)));
  };

  const handleDeleteAiItem = (id: string) => {
    if (!confirm('Hapus soal remedial AI ini dari daftar?')) return;
    setAiSoalList((prev) => prev.filter((item) => item.id !== id));
  };

  const handleResetStudentRemedial = async (r: RemedialStudentResult) => {
    if (
      !confirm(
        `Reset hasil remedial untuk "${r.nama}"?\n\nSiswa tersebut dapat mengerjakan ulang soal remedialnya. Nilai ujian utamanya TIDAK terhapus.`
      )
    ) {
      return;
    }
    const { error } = await deleteRemedialStudentResult(r.paket_id, r.user_id);
    if (error) {
      alert('Gagal mereset remedial siswa: ' + (error.message || 'Terjadi kesalahan'));
    } else {
      const mapKey = `${r.paket_id}::${r.user_id}`;
      setRemedialResultsMap((prev) => {
        const next = { ...prev };
        delete next[mapKey];
        return next;
      });
      setRemedialTotalCount((prev) => Math.max(0, prev - 1));
      alert(`✅ Hasil remedial "${r.nama}" berhasil direset.`);
    }
  };

  const handleCopyLinkRemedial = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/remedial` : '/remedial';
    try {
      await navigator.clipboard.writeText(url);
    } catch {}
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const filteredResults = useMemo(() => {
    return Object.values(remedialResultsMap)
      .filter((r) => {
        if (monitorPaketId && r.paket_id !== monitorPaketId) return false;
        if (monitorKelasId !== 'ALL' && r.kelas_id !== monitorKelasId) return false;
        return true;
      })
      .sort((a, b) => a.kelas_nama.localeCompare(b.kelas_nama) || a.nama.localeCompare(b.nama));
  }, [remedialResultsMap, monitorPaketId, monitorKelasId]);

  const filteredPresence = useMemo(() => {
    return presenceList.filter((p) =>
      monitorKelasId === 'ALL' ? true : p.kelas_id === monitorKelasId
    );
  }, [presenceList, monitorKelasId]);

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 font-bold text-slate-500 animate-pulse">
        Memeriksa akses Admin Remedial...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 pb-16">
      {/* Top Bar */}
      <header className="bg-gradient-to-r from-slate-900 via-indigo-950 to-emerald-950 text-white shadow-lg sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white p-1.5 flex items-center justify-center shadow-md shrink-0">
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
              <h1 className="font-extrabold text-base sm:text-lg flex items-center gap-2 leading-tight">
                <Sparkles size={18} className="text-emerald-400" />
                <span>Kontrol Remedial Interaktif — {appName}</span>
              </h1>
              <p className="text-[11px] text-indigo-200 font-medium">
                Pengumuman buka nilai 10 detik, mode soal salah &amp; generator soal mirip AI
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLinkRemedial}
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              {copiedUrl ? <Check size={14} className="text-emerald-300" /> : <Copy size={14} />}
              <span>{copiedUrl ? 'Link /remedial Tersalin!' : 'Salin Link /remedial'}</span>
            </button>
            <Link
              href="/remedial"
              target="_blank"
              className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Buka /remedial</span>
              <ArrowRight size={14} />
            </Link>
            <Link
              href="/admin"
              className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
            >
              <ArrowLeft size={14} />
              <span>Kembali ke Admin</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Banner Peringatan jika ceklis di Pengaturan belum aktif */}
        {!isFiturAktif && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-amber-500 text-white rounded-xl shrink-0">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="font-extrabold text-sm">Fitur Remedial Belum Diaktifkan di Pengaturan</h3>
                <p className="text-xs text-amber-900/90 mt-0.5 leading-relaxed">
                  Halaman <strong>/remedial</strong>, kolom <strong>Nilai Remedial</strong> di Hasil Ujian, dan tab <strong>Rekap Remedial</strong> di Statistik baru tampil setelah ceklis di Pengaturan diaktifkan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={aktifkanFiturSekarang}
              disabled={isTogglingFitur}
              className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-extrabold text-xs shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              {isTogglingFitur ? 'Mengaktifkan...' : '✅ Aktifkan Fitur Remedial Sekarang'}
            </button>
          </div>
        )}

        {/* Navigasi Tab */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-2xl shadow-sm border border-slate-200">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('kontrol')}
              className={clsx(
                'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition cursor-pointer',
                activeTab === 'kontrol'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              <Settings size={16} />
              <span>1. Kontrol Live &amp; Pengaturan Sesi</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ai_soal')}
              className={clsx(
                'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition cursor-pointer',
                activeTab === 'ai_soal'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              <Sparkles size={16} />
              <span>2. Mode Soal &amp; Generator AI</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('pantau');
                refreshMonitorData();
              }}
              className={clsx(
                'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition cursor-pointer',
                activeTab === 'pantau'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-100'
              )}
            >
              <Trophy size={16} />
              <span>
                3. Pantau Live &amp; Hasil ({hasLoadedResultsMap ? Object.keys(remedialResultsMap).length : remedialTotalCount})
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-2">
            <span
              className={clsx(
                'px-3 py-1 rounded-full text-xs font-extrabold border flex items-center gap-1.5',
                config.event_status === 'started'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                  : 'bg-amber-50 text-amber-800 border-amber-300'
              )}
            >
              <span
                className={clsx(
                  'w-2 h-2 rounded-full',
                  config.event_status === 'started' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                )}
              />
              {config.event_status === 'started'
                ? adminCountdownLeft > 0
                  ? `COUNTDOWN: ${adminCountdownLeft} DETIK`
                  : 'NILAI TERBUKA (LIVE)'
                : 'RUANG TUNGGU'}
            </span>
          </div>
        </div>

        {/* ================= TAB 1: KONTROL LIVE & PENGATURAN SESI ================= */}
        {activeTab === 'kontrol' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Kolom Kiri: Panel Event START Besar */}
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-gradient-to-br from-indigo-900 via-slate-900 to-emerald-950 text-white rounded-3xl p-6 shadow-xl border border-indigo-800/50 space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-widest text-emerald-300 bg-emerald-500/15 border border-emerald-400/30 px-3 py-1 rounded-full">
                    Kontrol Panggung Live
                  </span>
                  <span className="text-xs font-bold text-indigo-200 flex items-center gap-1">
                    <Users size={14} /> {presenceList.length} Siswa Aktif
                  </span>
                </div>

                <div className="text-center py-3 space-y-2">
                  {config.event_status === 'started' && adminCountdownLeft > 0 ? (
                    <>
                      <p className="text-xs font-bold uppercase tracking-widest text-amber-300 animate-pulse">
                        Hitung Mundur Serentak di Layar Siswa
                      </p>
                      <div className="text-7xl font-black text-amber-300 drop-shadow-lg tabular-nums">
                        {adminCountdownLeft}
                      </div>
                    </>
                  ) : config.event_status === 'started' ? (
                    <>
                      <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border-2 border-emerald-400 text-emerald-300 flex items-center justify-center mx-auto">
                        <CheckCircle2 size={36} />
                      </div>
                      <h2 className="text-xl font-black text-white">Nilai Sudah Dibuka!</h2>
                      <p className="text-xs text-indigo-200">
                        Siswa sedang melihat nilai ujian dan mengerjakan soal remedial/perbaikan.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border-2 border-amber-400 text-amber-300 flex items-center justify-center mx-auto">
                        <Clock size={34} />
                      </div>
                      <h2 className="text-xl font-black text-white">Mode Ruang Tunggu</h2>
                      <p className="text-xs text-indigo-200">
                        Siswa yang login di <strong>/remedial</strong> sedang membaca pengumuman &amp; menunggu Anda menekan tombol START.
                      </p>
                    </>
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-indigo-200 mb-1.5">
                      Mata Pelajaran untuk Layar Peringkat 1–10
                    </label>
                    <select
                      value={stagePaketId}
                      onChange={(e) => setStagePaketId(e.target.value)}
                      disabled={isLoadingInit || stagePaketOptions.length === 0}
                      className="w-full rounded-xl bg-slate-950/70 border border-indigo-400/40 px-3 py-2.5 text-xs sm:text-sm font-bold text-white outline-none focus:border-emerald-400 cursor-pointer disabled:opacity-50"
                    >
                      {isLoadingInit ? (
                        <option value="">Memuat daftar mata pelajaran...</option>
                      ) : stagePaketOptions.length === 0 ? (
                        <option value="">-- Belum ada paket ujian aktif --</option>
                      ) : (
                        stagePaketOptions.map((p) => (
                          <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                            {p.nama_paket}
                          </option>
                        ))
                      )}
                    </select>
                    {!isLoadingInit && activePaketOptions.length === 0 && paketList.length > 0 && (
                      <p className="text-[11px] text-amber-200/90 mt-1">
                        Belum ada paket dicentang di kanan — menampilkan semua paket ujian ({paketList.length}).
                      </p>
                    )}
                    {initError && (
                      <p className="text-[11px] text-rose-300 mt-1">{initError}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleStartEvent}
                    disabled={isSavingConfig}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/30 transition active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <PlayCircle size={22} />
                    <span>
                      {config.event_status === 'started'
                        ? 'ULANGI START BUKA NILAI (10 DETIK)'
                        : 'START BUKA NILAI (COUNTDOWN 10 DETIK)'}
                    </span>
                  </button>

                  {config.event_status === 'started' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          unlockStageAudio();
                          setSkipStageCountdown(false);
                          setStageRevealKey((k) => k + 1);
                          setIsTopTenStageOpen(true);
                        }}
                        disabled={stagePaketOptions.length === 0}
                        className="w-full py-2.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                      >
                        <Trophy size={15} />
                        <span>Tampilkan Layar Peringkat 1–10</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleResetEventToWaiting(false)}
                        disabled={isSavingConfig}
                        className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <RefreshCw size={14} />
                        <span>Kembali ke Ruang Tunggu (Tutup Pembukaan)</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Ringkasan Kehadiran Ruang Tunggu */}
              <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-sm text-slate-800 flex items-center gap-2">
                    <Users size={16} className="text-indigo-600" />
                    <span>Siswa di /remedial Saat Ini ({presenceList.length})</span>
                  </h3>
                  <button
                    type="button"
                    onClick={refreshPresenceOnly}
                    disabled={isRefreshingPresence}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={13} className={clsx(isRefreshingPresence && 'animate-spin')} />
                    Segarkan
                  </button>
                </div>

                {presenceList.length === 0 ? (
                  <p className="text-xs text-slate-400 font-medium py-4 text-center">
                    Belum ada siswa yang membuka halaman /remedial.
                  </p>
                ) : (
                  <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 custom-scrollbar">
                    {presenceList.slice(0, 30).map((p) => (
                      <div key={p.user_id} className="py-2 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-800">{p.nama}</span>
                          <span className="ml-2 text-[11px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">
                            {p.kelas_nama}
                          </span>
                        </div>
                        <span
                          className={clsx(
                            'px-2 py-0.5 rounded-full text-[10px] font-extrabold',
                            p.stage === 'done'
                              ? 'bg-emerald-100 text-emerald-700'
                              : p.stage === 'working'
                                ? 'bg-amber-100 text-amber-800'
                                : p.stage === 'revealed'
                                  ? 'bg-sky-100 text-sky-800'
                                  : 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {p.stage === 'done'
                            ? 'Selesai'
                            : p.stage === 'working'
                              ? 'Mengerjakan'
                              : p.stage === 'revealed'
                                ? 'Lihat Nilai'
                                : p.stage === 'countdown'
                                  ? 'Countdown'
                                  : 'Menunggu'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Kolom Kanan: Form Pengaturan Sesi */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
              <div className="border-b border-slate-100 pb-3 flex items-center justify-between">
                <div>
                  <h3 className="font-extrabold text-base text-slate-800">Pengaturan Halaman /remedial</h3>
                  <p className="text-xs text-slate-500">Atur cara login, kelas yang diizinkan, pengumuman, KKM, dan paket aktif.</p>
                </div>
                <button
                  type="button"
                  onClick={() => persistConfig(config, '✅ Pengaturan sesi remedial berhasil disimpan!')}
                  disabled={isSavingConfig}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  <Save size={14} />
                  <span>{isSavingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                </button>
              </div>

              {/* Metode Login & KKM */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-8">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Metode Login Siswa di /remedial
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, login_mode: 'dropdown' }))}
                      className={clsx(
                        'p-3 rounded-xl border-2 text-left transition cursor-pointer',
                        config.login_mode === 'dropdown'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      )}
                    >
                      <div className="font-extrabold text-xs">Dropdown Kelas → Nama</div>
                      <div className="text-[11px] opacity-80 mt-0.5">Tanpa password (seperti /tes)</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, login_mode: 'credentials' }))}
                      className={clsx(
                        'p-3 rounded-xl border-2 text-left transition cursor-pointer',
                        config.login_mode === 'credentials'
                          ? 'border-indigo-600 bg-indigo-50 text-indigo-950'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      )}
                    >
                      <div className="font-extrabold text-xs">Username &amp; Password</div>
                      <div className="text-[11px] opacity-80 mt-0.5">Seperti halaman login utama</div>
                    </button>
                  </div>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    Batas KKM Remedial
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={config.kkm}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, kkm: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }))
                    }
                    className="w-full border-2 border-slate-200 p-3 rounded-xl font-black text-base text-indigo-900 outline-none focus:border-indigo-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1">Nilai remedial mentok maksimal di KKM ini.</p>
                </div>
              </div>

              {/* Pengaturan Batas Kesempatan Remedial */}
              <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-amber-950">
                      Batas Kesempatan Mengulang Remedial (Sampai Nilai KKM)
                    </label>
                    <p className="text-[11px] text-amber-900/80 mt-0.5">
                      Jika percobaan ke-1 belum mencapai KKM {config.kkm}, remedial ke-2+ hanya mengulang soal yang masih salah di percobaan sebelumnya (nilai dihitung kumulatif dari jawaban benar ujian utama). Halaman Review otomatis terbuka setelah tuntas atau kesempatan habis.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { val: 1, label: '1 Kali Saja' },
                    { val: 2, label: 'Maks. 2 Kali' },
                    { val: 3, label: 'Maks. 3 Kali' },
                    { val: 5, label: 'Maks. 5 Kali' },
                    { val: 0, label: '♾️ Sampai Mencapai KKM' },
                  ].map((opt) => {
                    const active = (config.max_attempts ?? 1) === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, max_attempts: opt.val }))}
                        className={clsx(
                          'px-3.5 py-2 rounded-xl text-xs font-extrabold border-2 transition cursor-pointer',
                          active
                            ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-amber-400'
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pilihan Kelas yang Aktif di /remedial */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    Kelas yang Diizinkan Masuk /remedial
                  </label>
                  <button
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, allowed_kelas_ids: [] }))}
                    className={clsx(
                      'px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer',
                      config.allowed_kelas_ids.length === 0
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                    )}
                  >
                    Semua Kelas {config.allowed_kelas_ids.length === 0 ? '✓' : ''}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {kelasList.map((k) => {
                    const active = config.allowed_kelas_ids.includes(k.id);
                    return (
                      <button
                        key={k.id}
                        type="button"
                        onClick={() => toggleAllowedKelas(k.id)}
                        className={clsx(
                          'px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 transition cursor-pointer',
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        {active && <Check size={12} />}
                        <span>{k.nama_kelas}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500">
                  {config.allowed_kelas_ids.length === 0
                    ? 'Saat ini seluruh kelas dapat login di /remedial.'
                    : `Hanya ${config.allowed_kelas_ids.length} kelas terpilih yang muncul di dropdown & diizinkan masuk /remedial.`}
                </p>
              </div>

              {/* Pengumuman Ruang Tunggu */}
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                    Judul Pengumuman Ruang Tunggu
                  </label>
                  <input
                    type="text"
                    value={config.announcement_title}
                    onChange={(e) => setConfig((prev) => ({ ...prev, announcement_title: e.target.value }))}
                    placeholder="Contoh: Pengumuman Nilai & Remedial Matematika"
                    className="w-full border-2 border-slate-200 p-2.5 rounded-xl text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1">
                    Isi Pengumuman untuk Siswa
                  </label>
                  <textarea
                    rows={3}
                    value={config.announcement_body}
                    onChange={(e) => setConfig((prev) => ({ ...prev, announcement_body: e.target.value }))}
                    placeholder="Tulis arahan untuk siswa sebelum tombol Start diklik..."
                    className="w-full border-2 border-slate-200 p-2.5 rounded-xl text-xs font-medium text-slate-700 outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Pilih Paket Soal yang Tampil di /remedial */}
              <div className="space-y-2.5">
                <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600">
                  Paket Ujian yang Dibuka di /remedial ({config.active_paket_ids.length} dipilih)
                </label>
                {isLoadingInit ? (
                  <div className="p-6 text-center text-xs font-bold text-slate-500 border-2 border-dashed border-slate-200 rounded-xl">
                    Memuat daftar paket ujian...
                  </div>
                ) : initError ? (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                    <span>{initError}</span>
                    <button
                      type="button"
                      onClick={initData}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer shrink-0"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : paketList.length === 0 ? (
                  <div className="p-6 text-center text-xs font-bold text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
                    Belum ada paket ujian (selain Diarsipkan).
                  </div>
                ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                  {paketList.map((p) => {
                    const checked = config.active_paket_ids.includes(p.id);
                    const pSet = getRemedialPaketSetting(config, p.id);
                    return (
                      <label
                        key={p.id}
                        className={clsx(
                          'flex items-start gap-2.5 p-3 rounded-xl border-2 transition cursor-pointer select-none',
                          checked
                            ? 'bg-indigo-50/80 border-indigo-500'
                            : 'bg-white border-slate-200 hover:border-indigo-300'
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleActivePaket(p.id)}
                          className="mt-0.5 w-4 h-4 rounded text-indigo-600 cursor-pointer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-extrabold text-xs text-slate-800 truncate">{p.nama_paket}</div>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            <span
                              className={clsx(
                                'text-[10px] font-bold px-2 py-0.5 rounded-md',
                                pSet.mode === 'ai_mirip'
                                  ? 'bg-purple-100 text-purple-800'
                                  : 'bg-slate-100 text-slate-600'
                              )}
                            >
                              {pSet.mode === 'ai_mirip'
                                ? `Mode AI (${pSet.ai_difficulty.toUpperCase()})`
                                : 'Mode Soal Salah Asli'}
                            </span>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: MODE SOAL & GENERATOR AI REMEDIAL ================= */}
        {activeTab === 'ai_soal' && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h2 className="font-extrabold text-base sm:text-lg text-slate-800 flex items-center gap-2">
                    <Sparkles size={20} className="text-purple-600" />
                    <span>Pengaturan Mode Remedial &amp; Pembuat Soal Mirip (AI)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pilih paket ujian, tentukan apakah siswa remedial mengulang soal salah atau mengerjakan soal baru buatan AI (bisa atur nomor soal &amp; tingkat kesulitan Mudah/Sedang/HOTS/Campur).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSaveAiBankAndSetting}
                  disabled={isSavingAiBank || !aiPaketId}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50 self-start md:self-auto"
                >
                  <Save size={15} />
                  <span>{isSavingAiBank ? 'Menyimpan...' : 'Simpan Mode & Bank Soal AI'}</span>
                </button>
              </div>

              {/* Pilih Paket Ujian */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                <div className="md:col-span-6">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                    1. Pilih Paket Ujian Utama
                  </label>
                  <select
                    value={aiPaketId}
                    onChange={(e) => setAiPaketId(e.target.value)}
                    className="w-full border-2 border-slate-200 p-2.5 rounded-xl bg-white font-bold text-sm text-slate-800 outline-none focus:border-purple-500 cursor-pointer"
                  >
                    <option value="">-- Pilih Paket Ujian --</option>
                    {paketList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama_paket}
                      </option>
                    ))}
                  </select>
                </div>

                {currentAiPaketSetting && (
                  <div className="md:col-span-6">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 mb-1.5">
                      2. Mode Soal Untuk Siswa Remedial (&lt; KKM)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updateCurrentAiPaketSetting({ mode: 'salah_asli' })}
                        className={clsx(
                          'p-2.5 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer',
                          currentAiPaketSetting.mode === 'salah_asli'
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        )}
                      >
                        Ulangi Soal Salah Asli
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCurrentAiPaketSetting({ mode: 'ai_mirip' })}
                        className={clsx(
                          'p-2.5 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer flex items-center justify-center gap-1',
                          currentAiPaketSetting.mode === 'ai_mirip'
                            ? 'border-purple-600 bg-purple-50 text-purple-900'
                            : 'border-slate-200 bg-white text-slate-600'
                        )}
                      >
                        <Sparkles size={13} />
                        <span>Soal Baru Mirip (AI)</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Info Siswa Tidak Remedial */}
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 text-xs text-sky-900 flex items-start gap-2">
                <Info size={16} className="text-sky-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Catatan:</strong> Siswa yang sudah <strong>Tuntas (≥ KKM)</strong> di ujian utama akan tetap mengerjakan <strong>soal-soal yang jawabannya salah saat ujian kemarin</strong> sebagai latihan perbaikan konsep (nilai ujian utamanya tetap utuh), lalu langsung melihat halaman Review lengkap.
                </span>
              </div>

              {/* Panel Pengaturan & Generator Soal AI */}
              {aiPaketId && currentAiPaketSetting && currentAiPaketSetting.mode === 'ai_mirip' && (
                <div className="bg-purple-50/50 border-2 border-purple-200 rounded-2xl p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-purple-900 mb-1.5">
                        Bentuk / Tipe Soal AI
                      </label>
                      <select
                        value={currentAiPaketSetting.ai_question_type || 'auto'}
                        onChange={(e) =>
                          updateCurrentAiPaketSetting({
                            ai_question_type: e.target.value as RemedialAiQuestionType,
                          })
                        }
                        className="w-full border-2 border-purple-200 bg-white p-2.5 rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-purple-600 cursor-pointer"
                      >
                        <option value="auto">🔄 Ikuti Tipe Asli (PG / BS / Essay)</option>
                        <option value="pg">🔘 Semua Pilihan Ganda (PG)</option>
                        <option value="essay">✍️ Semua Essay / Uraian (AI)</option>
                        <option value="campur_pg_essay">🧩 Campur PG + Essay</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-purple-900 mb-1.5">
                        Tingkat Kesulitan Soal AI
                      </label>
                      <select
                        value={currentAiPaketSetting.ai_difficulty}
                        onChange={(e) =>
                          updateCurrentAiPaketSetting({
                            ai_difficulty: e.target.value as RemedialDifficulty,
                          })
                        }
                        className="w-full border-2 border-purple-200 bg-white p-2.5 rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-purple-600 cursor-pointer"
                      >
                        <option value="mudah">🟢 Mudah (Pemahaman Dasar / C1–C2)</option>
                        <option value="sedang">🟡 Sedang (Setara Ujian Utama / C3)</option>
                        <option value="hots">🔴 HOTS (Penalaran &amp; Analisis / C4–C6)</option>
                        <option value="campur">🌈 Campur (Mudah + Sedang + HOTS)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-purple-900 mb-1.5">
                        Nomor Soal Dikerjakan Siswa
                      </label>
                      <select
                        value={currentAiPaketSetting.ai_scope}
                        onChange={(e) =>
                          updateCurrentAiPaketSetting({
                            ai_scope: e.target.value as RemedialAiScope,
                          })
                        }
                        className="w-full border-2 border-purple-200 bg-white p-2.5 rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-purple-600 cursor-pointer"
                      >
                        <option value="wrong_only">Hanya Nomor AI dari Soal Salah Siswa</option>
                        <option value="all_selected">Semua Nomor AI yang Dicentang Guru</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-extrabold uppercase tracking-wider text-purple-900 mb-1.5">
                        Mesin AI
                      </label>
                      <select
                        value={aiEngine}
                        onChange={(e) => setAiEngine(e.target.value as 'auto' | 'groq' | 'gemini')}
                        className="w-full border-2 border-purple-200 bg-white p-2.5 rounded-xl text-xs font-extrabold text-slate-800 outline-none focus:border-purple-600 cursor-pointer"
                      >
                        <option value="auto">⚡ Otomatis (Groq + Gemini)</option>
                        <option value="groq">🚀 Groq AI</option>
                        <option value="gemini">🌟 Google Gemini</option>
                      </select>
                    </div>
                  </div>

                  {/* Pemilih Nomor Soal Sumber */}
                  <div className="bg-white rounded-xl border border-purple-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-slate-700">
                        Pilih Nomor Soal Ujian Utama ({currentAiPaketSetting.selected_numbers.length} dari {sourceSoalList.length} nomor dipilih):
                      </span>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() =>
                            updateCurrentAiPaketSetting({
                              selected_numbers: sourceSoalList.map((_, i) => i + 1),
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200 cursor-pointer"
                        >
                          Pilih Semua ({sourceSoalList.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCurrentAiPaketSetting({ selected_numbers: [] })}
                          className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                        >
                          Bersihkan
                        </button>
                      </div>
                    </div>

                    {isLoadingSourceSoal ? (
                      <div className="py-6 text-center text-xs font-bold text-slate-400 animate-pulse">
                        Memuat daftar soal ujian utama...
                      </div>
                    ) : sourceSoalList.length === 0 ? (
                      <div className="py-6 text-center text-xs font-bold text-slate-400">
                        Belum ada soal pada paket ujian ini.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {sourceSoalList.map((s, idx) => {
                          const no = idx + 1;
                          const isChecked = currentAiPaketSetting.selected_numbers.includes(no);
                          const hasAi = aiSoalList.some((a) => a.source_no === no);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => toggleSourceNumber(no)}
                              className={clsx(
                                'px-2.5 py-1.5 rounded-lg text-xs font-extrabold border flex items-center gap-1.5 transition cursor-pointer',
                                isChecked
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-purple-300'
                              )}
                              title={`No. ${no} (${s.tipe})${hasAi ? ' — Sudah ada versi AI' : ''}`}
                            >
                              <span>No. {no}</span>
                              <span
                                className={clsx(
                                  'text-[9px] px-1 rounded',
                                  isChecked ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                                )}
                              >
                                {s.tipe === 'PG Kompleks' ? 'PGK' : s.tipe === 'Benar/Salah' ? 'B/S' : s.tipe}
                              </span>
                              {hasAi && (
                                <span
                                  className={clsx(
                                    'w-2 h-2 rounded-full',
                                    isChecked ? 'bg-emerald-300' : 'bg-emerald-500'
                                  )}
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                    <div className="text-xs font-bold text-purple-900">
                      {isGeneratingAi ? (
                        <span className="animate-pulse">{aiProgressText || 'AI sedang membuat soal remedial...'}</span>
                      ) : (
                        <span>
                          Bank soal AI tersimpan untuk paket ini: <strong>{aiSoalList.length} soal</strong> (titik hijau = sudah punya versi AI).
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleGenerateAiQuestions()}
                      disabled={isGeneratingAi || sourceSoalList.length === 0}
                      className="bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white px-5 py-3 rounded-xl font-extrabold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md transition active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles size={16} className={clsx(isGeneratingAi && 'animate-spin')} />
                      <span>
                        {isGeneratingAi
                          ? 'Sedang Membuat Soal AI...'
                          : currentAiPaketSetting.selected_numbers.length > 0
                            ? `Buat ${currentAiPaketSetting.selected_numbers.length} Soal Mirip dengan AI`
                            : `Buat Semua (${sourceSoalList.length}) Soal Mirip dengan AI`}
                      </span>
                    </button>
                  </div>

                  {/* Panel Tambahan Khusus Buat Soal Essay Baru Berdasarkan Topik (AI) */}
                  <div className="bg-white rounded-xl border-2 border-indigo-200 p-4 space-y-3">
                    <div>
                      <h4 className="text-xs font-extrabold text-indigo-950 flex items-center gap-1.5">
                        <span>✍️ Tambah Soal Essay / Uraian Baru Lewat AI (Otomatis Dinilai AI)</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Ingin membuat soal Essay remedial baru di luar nomor ujian utama? Tulis materinya di bawah, AI akan membuatkan pertanyaan Essay + rubrik jawaban ideal dan otomatis mengoreksi jawaban siswa.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      <div className="sm:col-span-7">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Topik / Materi Soal Essay
                        </label>
                        <input
                          type="text"
                          value={customEssayTopic}
                          onChange={(e) => setCustomEssayTopic(e.target.value)}
                          placeholder="Contoh: Persamaan linear satu variabel, Fotosintesis, atau Teks Eksplanasi..."
                          className="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-800 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Jumlah Essay
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={customEssayCount}
                          onChange={(e) => setCustomEssayCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                          className="w-full border-2 border-slate-200 rounded-xl px-3 py-2 text-xs font-black text-slate-800 outline-none focus:border-indigo-500"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="button"
                          onClick={handleGenerateCustomEssayAi}
                          disabled={isGeneratingCustomEssay || isGeneratingAi}
                          className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2.5 px-3 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-sm transition active:scale-95 disabled:opacity-50 cursor-pointer"
                        >
                          <Sparkles size={14} className={clsx(isGeneratingCustomEssay && 'animate-spin')} />
                          <span>{isGeneratingCustomEssay ? 'Membuat Essay...' : 'Buat Soal Essay AI'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Daftar Pratinjau & Editor Bank Soal Remedial AI */}
              {aiPaketId && aiSoalList.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-extrabold text-sm text-slate-800">
                      Daftar Soal Remedial AI Tersimpan ({aiSoalList.length} Soal)
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm('Hapus seluruh bank soal remedial AI untuk paket ini?')) {
                          setAiSoalList([]);
                        }
                      }}
                      className="text-xs font-bold text-rose-600 hover:text-rose-800 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 size={13} /> Hapus Semua AI
                    </button>
                  </div>

                  <div className="space-y-3">
                    {aiSoalList.map((item) => {
                      const isEditing = editingAiId === item.id;
                      return (
                        <div
                          key={item.id}
                          className="bg-white rounded-xl border-2 border-slate-200 p-4 space-y-3 shadow-2xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="bg-indigo-600 text-white text-xs font-black px-2.5 py-0.5 rounded-lg">
                                Pengganti No. {item.source_no}
                              </span>
                              <span
                                className={clsx(
                                  'text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border',
                                  item.kesulitan === 'HOTS'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : item.kesulitan === 'Mudah'
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                )}
                              >
                                {item.kesulitan}
                              </span>
                              <span className="bg-slate-100 text-slate-700 text-[11px] font-bold px-2 py-0.5 rounded-lg">
                                {item.tipe}
                              </span>
                              <span className="bg-emerald-100 text-emerald-800 text-[11px] font-black px-2 py-0.5 rounded-lg">
                                Kunci: {item.kunci}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingAiId(isEditing ? null : item.id)}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 size={13} /> {isEditing ? 'Selesai Edit' : 'Edit'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleGenerateAiQuestions([item.source_no])}
                                disabled={regeneratingNo === item.source_no || isGeneratingAi}
                                className="px-2.5 py-1 rounded-lg text-xs font-bold bg-purple-50 text-purple-700 hover:bg-purple-100 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <RefreshCw
                                  size={13}
                                  className={clsx(regeneratingNo === item.source_no && 'animate-spin')}
                                />
                                <span>Buat Ulang</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAiItem(item.id)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus soal ini"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </div>

                          {isEditing ? (
                            <div className="space-y-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                              <div>
                                <label className="text-[11px] font-bold text-slate-600">Pertanyaan</label>
                                <textarea
                                  rows={3}
                                  value={item.pertanyaan}
                                  onChange={(e) => handleUpdateAiItemField(item.id, 'pertanyaan', e.target.value)}
                                  className="w-full border border-slate-300 rounded-lg p-2 text-xs font-medium bg-white"
                                />
                              </div>
                              {(item.tipe === 'PG' || item.tipe === 'PG Kompleks') && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {(['opsi_a', 'opsi_b', 'opsi_c', 'opsi_d', 'opsi_e'] as const).map((k) => (
                                    <div key={k}>
                                      <label className="text-[10px] font-bold uppercase text-slate-500">
                                        {k.replace('_', ' ')}
                                      </label>
                                      <input
                                        type="text"
                                        value={(item[k] as string) || ''}
                                        onChange={(e) => handleUpdateAiItemField(item.id, k, e.target.value)}
                                        className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"
                                      />
                                    </div>
                                  ))}
                                </div>
                              )}
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                  <label className="text-[10px] font-bold uppercase text-slate-500">Tipe Soal</label>
                                  <select
                                    value={item.tipe}
                                    onChange={(e) => handleUpdateAiItemField(item.id, 'tipe', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold bg-white"
                                  >
                                    <option value="PG">PG</option>
                                    <option value="PG Kompleks">PG Kompleks</option>
                                    <option value="Benar/Salah">Benar/Salah</option>
                                    <option value="Isian">Isian</option>
                                    <option value="Essay">Essay</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold uppercase text-slate-500">Tingkat Kesulitan</label>
                                  <select
                                    value={item.kesulitan}
                                    onChange={(e) => handleUpdateAiItemField(item.id, 'kesulitan', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold bg-white"
                                  >
                                    <option value="Mudah">Mudah</option>
                                    <option value="Sedang">Sedang</option>
                                    <option value="HOTS">HOTS</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="text-[10px] font-bold uppercase text-slate-500">Bobot Soal</label>
                                  <input
                                    type="number"
                                    min={1}
                                    value={item.bobot}
                                    onChange={(e) => handleUpdateAiItemField(item.id, 'bobot', Number(e.target.value) || 1)}
                                    className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold bg-white"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="text-[10px] font-bold uppercase text-slate-500">
                                  {item.tipe === 'Essay' ? 'Kunci Jawaban Ideal / Rubrik Koreksi AI' : 'Kunci Jawaban'}
                                </label>
                                {item.tipe === 'Essay' ? (
                                  <textarea
                                    rows={3}
                                    value={item.kunci}
                                    onChange={(e) => handleUpdateAiItemField(item.id, 'kunci', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg p-2 text-xs font-medium bg-white"
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    value={item.kunci}
                                    onChange={(e) => handleUpdateAiItemField(item.id, 'kunci', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg p-2 text-xs font-bold bg-white"
                                  />
                                )}
                              </div>
                              <div>
                                <label className="text-[10px] font-bold uppercase text-slate-500">Pembahasan</label>
                                <input
                                  type="text"
                                  value={item.pembahasan || ''}
                                  onChange={(e) => handleUpdateAiItemField(item.id, 'pembahasan', e.target.value)}
                                  className="w-full border border-slate-300 rounded-lg p-2 text-xs bg-white"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-2 text-xs sm:text-sm text-slate-800">
                              <div
                                className="cbt-soal-content text-left font-medium leading-relaxed"
                                dangerouslySetInnerHTML={{ __html: formatSoalHtml(item.pertanyaan) }}
                              />
                              {(item.tipe === 'PG' || item.tipe === 'PG Kompleks') && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                  {(['a', 'b', 'c', 'd', 'e'] as const).map((opt) => {
                                    const txt = (item as any)[`opsi_${opt}`];
                                    if (!txt) return null;
                                    const isKey = item.kunci
                                      .split(',')
                                      .map((k) => k.trim().toUpperCase())
                                      .includes(opt.toUpperCase());
                                    return (
                                      <div
                                        key={opt}
                                        className={clsx(
                                          'px-2.5 py-1.5 rounded-lg border text-xs flex items-start gap-2',
                                          isKey
                                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold'
                                            : 'bg-slate-50 border-slate-200 text-slate-700'
                                        )}
                                      >
                                        <span className="font-black uppercase">{opt}.</span>
                                        <span className="text-left">{txt}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {item.pembahasan && (
                                <p className="text-[11px] text-indigo-800 bg-indigo-50/70 border border-indigo-100 px-3 py-1.5 rounded-lg">
                                  <strong>Pembahasan:</strong> {item.pembahasan}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: PANTAU LIVE & HASIL REMEDIAL ================= */}
        {activeTab === 'pantau' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={monitorPaketId}
                  onChange={(e) => setMonitorPaketId(e.target.value)}
                  className="border-2 border-slate-200 px-3 py-2 rounded-xl text-xs font-bold bg-white outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="">-- Semua Paket --</option>
                  {paketList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nama_paket}
                    </option>
                  ))}
                </select>
                <select
                  value={monitorKelasId}
                  onChange={(e) => setMonitorKelasId(e.target.value)}
                  className="border-2 border-slate-200 px-3 py-2 rounded-xl text-xs font-bold bg-white outline-none focus:border-indigo-500 cursor-pointer"
                >
                  <option value="ALL">-- Semua Kelas --</option>
                  {kelasList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.nama_kelas}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => refreshMonitorData()}
                  disabled={isRefreshingMonitor}
                  className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw size={14} className={clsx(isRefreshingMonitor && 'animate-spin')} />
                  <span>Segarkan</span>
                </button>
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-extrabold text-sm text-slate-800 flex items-center gap-2">
                  <Trophy size={16} className="text-emerald-600" />
                  <span>Rekap Siswa yang Sudah Menyelesaikan Remedial / Perbaikan ({filteredResults.length})</span>
                </h3>
                <span className="text-[11px] font-bold text-slate-500">
                  Live online di /remedial: {filteredPresence.length} siswa
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm whitespace-nowrap">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 uppercase text-[11px] font-extrabold">
                    <tr>
                      <th className="p-3.5 w-12 text-center">No</th>
                      <th className="p-3.5">Nama Siswa</th>
                      <th className="p-3.5">Kelas</th>
                      <th className="p-3.5 text-center">Nilai Utama</th>
                      <th className="p-3.5 text-center">Nilai Kumulatif</th>
                      <th className="p-3.5 text-center">Nilai Remedial (Max KKM)</th>
                      <th className="p-3.5 text-center">Percobaan</th>
                      <th className="p-3.5 text-center">Mode</th>
                      <th className="p-3.5 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredResults.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="p-10 text-center text-slate-400 font-semibold">
                          Belum ada siswa yang menyelesaikan sesi remedial pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredResults.map((r, idx) => (
                        <tr key={`${r.paket_id}_${r.user_id}`} className="hover:bg-slate-50">
                          <td className="p-3.5 text-center font-bold text-slate-400">{idx + 1}</td>
                          <td className="p-3.5 font-extrabold text-slate-800">{r.nama}</td>
                          <td className="p-3.5 font-bold text-indigo-700">{r.kelas_nama}</td>
                          <td className="p-3.5 text-center font-bold">
                            <span
                              className={clsx(
                                'px-2.5 py-0.5 rounded-lg',
                                r.nilai_utama >= r.kkm
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-rose-50 text-rose-700'
                              )}
                            >
                              {formatBobot(r.nilai_utama)}
                            </span>
                          </td>
                          <td className="p-3.5 text-center font-semibold text-slate-600">
                            {formatBobot(r.skor_kumulatif_terakhir ?? r.skor_remedial_mentah)}{' '}
                            <span className="text-[10px] text-slate-400">
                              (Sisa salah: {Array.isArray(r.remaining_wrong_ids) ? r.remaining_wrong_ids.length : Math.max(0, r.jumlah_soal_remedial - r.jumlah_benar_remedial)})
                            </span>
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={clsx(
                                'px-2.5 py-1 rounded-lg font-black',
                                r.nilai_remedial_akhir >= r.kkm
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              )}
                            >
                              {formatBobot(r.nilai_remedial_akhir)}
                            </span>
                          </td>
                          <td className="p-3.5 text-center font-bold text-xs text-slate-600">
                            {r.attempt_count || 1}
                            {config.max_attempts > 0 ? `/${config.max_attempts}x` : 'x (∞)'}
                          </td>
                          <td className="p-3.5 text-center text-xs font-bold text-slate-600">
                            {r.mode_dikerjakan === 'ai_mirip'
                              ? '✨ AI Mirip'
                              : r.mode_dikerjakan === 'salah_asli'
                                ? 'Soal Salah'
                                : r.mode_dikerjakan === 'pengayaan_salah'
                                  ? 'Tuntas (Perbaikan)'
                                  : 'Sempurna'}
                          </td>
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleResetStudentRemedial(r)}
                              className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white border border-rose-200 transition cursor-pointer"
                            >
                              Reset
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      <TopTenLeaderboardStage
        isOpen={isTopTenStageOpen}
        onClose={() => setIsTopTenStageOpen(false)}
        paketOptions={stagePaketOptions}
        selectedPaketId={stagePaketId}
        onSelectPaketId={(id) => {
          setStagePaketId(id);
          setStageRevealKey((k) => k + 1);
        }}
        kelasList={kelasList}
        allowedKelasIds={config.allowed_kelas_ids}
        kkm={config.kkm}
        countdownLeft={skipStageCountdown ? 0 : adminCountdownLeft}
        appName={appName}
        appLogo={appLogo}
        revealTriggerKey={stageRevealKey}
        onSkipCountdown={() => setSkipStageCountdown(true)}
      />
    </div>
  );
}
