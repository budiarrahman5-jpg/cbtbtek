'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { filterDemoData } from '@/lib/demo-filter';
import { formatBobot, roundBobot } from '@/lib/soal-helper';
import {
  Trophy,
  Crown,
  Medal,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCcw,
  FastForward,
  X,
  Sparkles,
  Users,
  BookOpen,
} from 'lucide-react';
import clsx from 'clsx';

export interface TopTenEntry {
  rank: number;
  userId: string;
  nama: string;
  kelasId: string;
  kelasNama: string;
  skorAkhir: number;
  waktuSisa: number;
  createdAt: string;
}

interface PaketOption {
  id: string;
  nama_paket: string;
}

interface KelasOption {
  id: string;
  nama_kelas: string;
}

interface TopTenLeaderboardStageProps {
  isOpen: boolean;
  onClose: () => void;
  paketOptions: PaketOption[];
  selectedPaketId: string;
  onSelectPaketId: (paketId: string) => void;
  kelasList: KelasOption[];
  allowedKelasIds: string[];
  kkm: number;
  countdownLeft: number;
  appName: string;
  appLogo: string;
  revealTriggerKey: number;
  onSkipCountdown?: () => void;
}

type StagePhase = 'countdown' | 'intro' | 'revealing' | 'complete';

// Singleton AudioContext agar tetap terbuka dari gestur klik tombol START
let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
      sharedAudioCtx = new AudioCtx();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

/** Panggil sinkron saat user klik tombol START / Buka Panggung agar Web Audio tidak diblokir browser. */
export function unlockStageAudio() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function playSynthTone(
  freq: number,
  duration = 0.14,
  type: OscillatorType = 'triangle',
  volume = 0.1,
  delaySec = 0
) {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const startAt = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.linearRampToValueAtTime(volume, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + duration + 0.02);
  } catch {
    // Abaikan jika audio diblokir oleh kebijakan browser
  }
}

function playCountdownSound(secLeft: number) {
  if (secLeft <= 3) {
    playSynthTone(880, 0.14, 'sine', 0.11, 0);
    playSynthTone(440, 0.12, 'triangle', 0.06, 0.02);
  } else {
    playSynthTone(560, 0.1, 'sine', 0.075, 0);
  }
}

function playIntroChordSound() {
  playSynthTone(392.0, 0.25, 'triangle', 0.09, 0); // G4
  playSynthTone(523.25, 0.28, 'triangle', 0.1, 0.08); // C5
  playSynthTone(659.25, 0.32, 'triangle', 0.1, 0.16); // E5
  playSynthTone(783.99, 0.42, 'triangle', 0.11, 0.24); // G5
}

function playRankRevealSound(rank: number) {
  if (rank === 1) {
    // Fanfare Juara 1
    playSynthTone(523.25, 0.16, 'triangle', 0.13, 0); // C5
    playSynthTone(659.25, 0.16, 'triangle', 0.13, 0.11); // E5
    playSynthTone(783.99, 0.18, 'triangle', 0.14, 0.22); // G5
    playSynthTone(1046.5, 0.55, 'triangle', 0.16, 0.34); // C6
    playSynthTone(523.25, 0.55, 'sine', 0.08, 0.34);
    playSynthTone(1318.51, 0.45, 'sine', 0.07, 0.46); // E6 shimmer
    return;
  }
  if (rank === 2) {
    playSynthTone(440.0, 0.14, 'triangle', 0.11, 0); // A4
    playSynthTone(554.37, 0.15, 'triangle', 0.11, 0.1); // C#5
    playSynthTone(659.25, 0.32, 'triangle', 0.12, 0.2); // E5
    return;
  }
  if (rank === 3) {
    playSynthTone(392.0, 0.14, 'triangle', 0.1, 0); // G4
    playSynthTone(493.88, 0.15, 'triangle', 0.1, 0.1); // B4
    playSynthTone(587.33, 0.3, 'triangle', 0.11, 0.2); // D5
    return;
  }
  // Peringkat 10 -> 4: nada naik bertahap setiap peringkat mendekati Top 3
  const stepIndex = Math.max(0, 10 - rank); // 0 untuk rank 10, 6 untuk rank 4
  const freq = 440 * Math.pow(2, stepIndex / 12);
  playSynthTone(freq, 0.16, 'sine', 0.09, 0);
  playSynthTone(freq * 1.5, 0.14, 'triangle', 0.05, 0.05);
}

function StageConfettiCanvas({ burstKey }: { burstKey: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (burstKey <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ['#FACC15', '#F59E0B', '#10B981', '#38BDF8', '#A855F7', '#F43F5E', '#FFFFFF'];
    const particles = Array.from({ length: 150 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height * 0.45,
      w: 6 + Math.random() * 9,
      h: 4 + Math.random() * 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      vx: (Math.random() - 0.5) * 5.2,
      vy: 2.6 + Math.random() * 4.8,
      angle: Math.random() * 360,
      vAngle: (Math.random() - 0.5) * 11,
      alpha: 1,
    }));

    let animId = 0;
    const startAt = Date.now();

    const tick = () => {
      const elapsed = Date.now() - startAt;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.045;
        p.angle += p.vAngle;
        if (elapsed > 3000) p.alpha = Math.max(0, p.alpha - 0.02);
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
        animId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [burstKey]);

  if (burstKey <= 0) return null;
  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none fixed inset-0 z-[130]"
      aria-hidden="true"
    />
  );
}

function AnimatedScore({ target, durationMs = 750 }: { target: number; durationMs?: number }) {
  const [displayVal, setDisplayVal] = useState(0);

  useEffect(() => {
    let rafId = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayVal(target * eased);
      if (progress < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        setDisplayVal(target);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, durationMs]);

  return <>{formatBobot(roundBobot(displayVal, 2))}</>;
}

const PODIUM_STYLES: Record<
  1 | 2 | 3,
  {
    badgeLabel: string;
    containerClass: string;
    rankBadgeClass: string;
    scoreClass: string;
    orderClass: string;
    heightClass: string;
  }
> = {
  1: {
    badgeLabel: 'JUARA 1',
    containerClass:
      'bg-gradient-to-b from-amber-400/25 via-yellow-500/15 to-slate-900/95 border-2 border-amber-300/90 animate-stage-spotlight',
    rankBadgeClass: 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 text-slate-950 shadow-lg shadow-amber-400/40',
    scoreClass: 'text-amber-300',
    orderClass: 'order-1 lg:order-2',
    heightClass: 'lg:min-h-[250px]',
  },
  2: {
    badgeLabel: 'JUARA 2',
    containerClass:
      'bg-gradient-to-b from-slate-300/20 via-slate-400/10 to-slate-900/95 border-2 border-slate-300/75 shadow-xl shadow-slate-950/60',
    rankBadgeClass: 'bg-gradient-to-br from-slate-100 via-slate-300 to-slate-400 text-slate-950 shadow-md',
    scoreClass: 'text-slate-100',
    orderClass: 'order-2 lg:order-1',
    heightClass: 'lg:min-h-[220px]',
  },
  3: {
    badgeLabel: 'JUARA 3',
    containerClass:
      'bg-gradient-to-b from-orange-400/20 via-amber-700/15 to-slate-900/95 border-2 border-orange-400/75 shadow-xl shadow-slate-950/60',
    rankBadgeClass: 'bg-gradient-to-br from-orange-300 via-amber-500 to-orange-700 text-slate-950 shadow-md',
    scoreClass: 'text-orange-300',
    orderClass: 'order-3 lg:order-3',
    heightClass: 'lg:min-h-[205px]',
  },
};

function PodiumCard({
  entry,
  revealed,
  isFocused,
  kkm,
}: {
  entry: TopTenEntry;
  revealed: boolean;
  isFocused: boolean;
  kkm: number;
}) {
  const rank = (entry.rank as 1 | 2 | 3);
  const style = PODIUM_STYLES[rank];

  return (
    <div
      className={clsx(
        'relative rounded-3xl p-4 sm:p-5 flex flex-col justify-between transition-all duration-500',
        style.orderClass,
        style.heightClass,
        revealed
          ? clsx(style.containerClass, 'animate-stage-podium-pop')
          : 'bg-slate-900/45 border border-slate-800/80 opacity-45'
      )}
    >
      {revealed ? (
        <>
          {isFocused && (
            <div className="pointer-events-none absolute -inset-1 rounded-3xl border-2 border-white/60 animate-pulse" />
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={clsx(
                  'w-11 h-11 rounded-2xl flex items-center justify-center font-black text-lg shrink-0',
                  style.rankBadgeClass
                )}
              >
                {rank === 1 ? <Crown size={24} /> : <Medal size={22} />}
              </div>
              <div>
                <span className="text-[11px] font-black tracking-widest uppercase text-amber-200/90 block">
                  {style.badgeLabel}
                </span>
                <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-indigo-100 border border-white/15">
                  {entry.kelasNama}
                </span>
              </div>
            </div>
            <span
              className={clsx(
                'text-[10px] font-extrabold px-2 py-0.5 rounded-full border',
                entry.skorAkhir >= kkm
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                  : 'bg-rose-500/20 text-rose-200 border-rose-400/40'
              )}
            >
              {entry.skorAkhir >= kkm ? 'Tuntas' : 'Di bawah KKM'}
            </span>
          </div>

          <div className="my-3 text-center">
            <div
              className={clsx(
                'font-black tracking-tight text-white leading-tight line-clamp-2',
                rank === 1 ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
              )}
            >
              {entry.nama}
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 flex items-baseline justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Nilai Utama
            </span>
            <span
              className={clsx(
                'font-black tabular-nums leading-none',
                rank === 1 ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl',
                style.scoreClass
              )}
            >
              <AnimatedScore target={entry.skorAkhir} durationMs={rank === 1 ? 950 : 800} />
            </span>
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center py-6 text-slate-500 gap-2">
          <div className="w-11 h-11 rounded-2xl bg-slate-800/80 border border-slate-700 flex items-center justify-center font-black text-base text-slate-400">
            #{rank}
          </div>
          <span className="text-xs font-bold uppercase tracking-widest">Menunggu Pengumuman...</span>
        </div>
      )}
    </div>
  );
}

export default function TopTenLeaderboardStage({
  isOpen,
  onClose,
  paketOptions,
  selectedPaketId,
  onSelectPaketId,
  kelasList,
  allowedKelasIds,
  kkm,
  countdownLeft,
  appName,
  appLogo,
  revealTriggerKey,
  onSkipCountdown,
}: TopTenLeaderboardStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [entries, setEntries] = useState<TopTenEntry[]>([]);
  const [totalParticipants, setTotalParticipants] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadedPaketId, setLoadedPaketId] = useState('');
  const [loadError, setLoadError] = useState('');

  const [phase, setPhase] = useState<StagePhase>('countdown');
  const [revealedRanks, setRevealedRanks] = useState<number[]>([]);
  const [focusedRank, setFocusedRank] = useState<number | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confettiBurstKey, setConfettiBurstKey] = useState(0);
  const [localReplayKey, setLocalReplayKey] = useState(0);

  const lastPlayedCountdownRef = useRef<number | null>(null);
  const revealTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const loadReqSeqRef = useRef(0);
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const clearRevealTimers = useCallback(() => {
    revealTimersRef.current.forEach((t) => clearTimeout(t));
    revealTimersRef.current = [];
  }, []);

  const selectedPaketName = useMemo(
    () => paketOptions.find((p) => p.id === selectedPaketId)?.nama_paket || 'Mata Pelajaran',
    [paketOptions, selectedPaketId]
  );

  const kelasMap = useMemo(() => {
    const map: Record<string, string> = {};
    kelasList.forEach((k) => {
      map[k.id] = k.nama_kelas;
    });
    return map;
  }, [kelasList]);

  const scopeLabel = useMemo(() => {
    if (!allowedKelasIds || allowedKelasIds.length === 0) return 'Semua Kelas';
    const names = allowedKelasIds.map((id) => kelasMap[id]).filter(Boolean);
    if (names.length <= 3) return names.join(', ');
    return `${names.slice(0, 2).join(', ')} +${names.length - 2} kelas`;
  }, [allowedKelasIds, kelasMap]);

  // Ambil & ranking nilai ujian utama terbaik per siswa untuk paket yang dipilih
  const loadTopTen = useCallback(async () => {
    const reqSeq = ++loadReqSeqRef.current;
    clearRevealTimers();
    if (!selectedPaketId) {
      setEntries([]);
      setTotalParticipants(0);
      setLoadedPaketId('');
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('hasil')
        .select('id, user_id, paket_id, skor_akhir, waktu_sisa, created_at, users!inner(nama, username, kelas_id)')
        .eq('paket_id', selectedPaketId)
        .limit(5000);

      if (error) throw error;
      if (reqSeq !== loadReqSeqRef.current) return;

      const filtered = filterDemoData(data || [], 'hasil') || [];
      const allowedSet = allowedKelasIds.length > 0 ? new Set(allowedKelasIds) : null;

      // Ambil skor ujian utama terbaik per siswa
      const bestByUser = new Map<string, TopTenEntry>();
      filtered.forEach((row: any) => {
        const userObj = Array.isArray(row.users) ? row.users[0] : row.users;
        if (!userObj || !row.user_id) return;
        const kId = userObj.kelas_id || '';
        if (allowedSet && !allowedSet.has(kId)) return;

        const candidate: TopTenEntry = {
          rank: 0,
          userId: row.user_id,
          nama: userObj.nama || 'Tanpa Nama',
          kelasId: kId,
          kelasNama: kelasMap[kId] || 'Tanpa Kelas',
          skorAkhir: roundBobot(Number(row.skor_akhir ?? 0), 2),
          waktuSisa: Number(row.waktu_sisa ?? 0),
          createdAt: row.created_at || '',
        };

        const existing = bestByUser.get(row.user_id);
        if (
          !existing ||
          candidate.skorAkhir > existing.skorAkhir ||
          (candidate.skorAkhir === existing.skorAkhir && candidate.waktuSisa > existing.waktuSisa)
        ) {
          bestByUser.set(row.user_id, candidate);
        }
      });

      const sorted = Array.from(bestByUser.values()).sort((a, b) => {
        if (b.skorAkhir !== a.skorAkhir) return b.skorAkhir - a.skorAkhir;
        if (b.waktuSisa !== a.waktuSisa) return b.waktuSisa - a.waktuSisa;
        const timeDiff = (a.createdAt || '').localeCompare(b.createdAt || '');
        if (timeDiff !== 0) return timeDiff;
        return a.nama.localeCompare(b.nama, 'id');
      });

      setTotalParticipants(sorted.length);
      setEntries(
        sorted.slice(0, 10).map((item, idx) => ({
          ...item,
          rank: idx + 1,
        }))
      );
      setLoadedPaketId(selectedPaketId);
    } catch (err: any) {
      if (reqSeq !== loadReqSeqRef.current) return;
      setLoadError(err?.message || 'Gagal memuat data peringkat.');
      setEntries([]);
      setTotalParticipants(0);
      setLoadedPaketId(selectedPaketId);
    } finally {
      if (reqSeq === loadReqSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [selectedPaketId, allowedKelasIds, kelasMap, clearRevealTimers]);

  useEffect(() => {
    if (!isOpen) return;
    loadTopTen();
  }, [isOpen, loadTopTen]);

  const handleClose = useCallback(() => {
    clearRevealTimers();
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [clearRevealTimers, onClose]);

  // Sinkronkan status Fullscreen browser dan tombol ESC
  useEffect(() => {
    if (!isOpen) return;
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        handleClose();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, handleClose]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (stageRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Abaikan jika browser menolak fullscreen
    }
  };

  // Efek suara tick selama countdown 10 -> 1
  useEffect(() => {
    if (!isOpen) {
      lastPlayedCountdownRef.current = null;
      return;
    }
    if (countdownLeft > 0) {
      setPhase('countdown');
      setRevealedRanks([]);
      setFocusedRank(null);
      if (lastPlayedCountdownRef.current !== countdownLeft) {
        lastPlayedCountdownRef.current = countdownLeft;
        if (soundEnabledRef.current) {
          playCountdownSound(countdownLeft);
        }
      }
    }
  }, [isOpen, countdownLeft]);

  const isPendingData = isLoading || (Boolean(selectedPaketId) && loadedPaketId !== selectedPaketId);

  // Sekuens animasi reveal Peringkat 10 -> 1 saat countdown selesai / replay / ganti mapel
  useEffect(() => {
    if (!isOpen || countdownLeft > 0 || isPendingData) return;

    const total = entries.length;
    if (total === 0) {
      setPhase('complete');
      setRevealedRanks([]);
      setFocusedRank(null);
      return;
    }

    clearRevealTimers();
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    revealTimersRef.current = timers;
    setRevealedRanks([]);
    setFocusedRank(null);
    setPhase('intro');
    setConfettiBurstKey((k) => k + 1);

    if (soundEnabledRef.current) {
      playIntroChordSound();
    }

    let elapsed = 1050;
    timers.push(
      setTimeout(() => {
        setPhase('revealing');
      }, elapsed)
    );

    // Jadwalkan kemunculan dari peringkat paling bawah (total, mis. 10) naik ke peringkat 1
    for (let rank = total; rank >= 1; rank--) {
      const isTopThree = rank <= 3;
      if (rank === 3 && total > 3) {
        elapsed += 450; // jeda dramatis sebelum Top 3 Podium
      } else {
        elapsed += isTopThree ? (rank === 1 ? 1150 : 950) : 520;
      }

      const scheduledAt = elapsed;
      timers.push(
        setTimeout(() => {
          setRevealedRanks((prev) => (prev.includes(rank) ? prev : [...prev, rank]));
          setFocusedRank(rank);
          if (soundEnabledRef.current) {
            playRankRevealSound(rank);
          }
          if (rank === 1) {
            setConfettiBurstKey((k) => k + 1);
          }
        }, scheduledAt)
      );
    }

    timers.push(
      setTimeout(() => {
        setPhase('complete');
        setFocusedRank(null);
      }, elapsed + 1200)
    );

    return () => {
      clearRevealTimers();
    };
  }, [isOpen, countdownLeft, isPendingData, entries, revealTriggerKey, localReplayKey, clearRevealTimers]);

  if (!isOpen) return null;

  const revealedSet = new Set(revealedRanks);
  const topThree = entries.filter((e) => e.rank <= 3);
  const restRanks = entries.filter((e) => e.rank >= 4);

  const handleSkipCountdown = () => {
    unlockStageAudio();
    if (onSkipCountdown) onSkipCountdown();
  };

  const handleSkipAnimation = () => {
    clearRevealTimers();
    setPhase('complete');
    setFocusedRank(null);
    setRevealedRanks(entries.map((e) => e.rank));
    setConfettiBurstKey((k) => k + 1);
  };

  const handleReplayAnimation = () => {
    unlockStageAudio();
    lastPlayedCountdownRef.current = null;
    setLocalReplayKey((k) => k + 1);
  };

  return (
    <div
      ref={stageRef}
      className="fixed inset-0 z-[110] bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-950 text-white flex flex-col overflow-y-auto"
    >
      <StageConfettiCanvas burstKey={confettiBurstKey} />

      {/* Dekorasi Cahaya Panggung */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -top-24 left-1/4 w-96 h-96 bg-indigo-500/20 rounded-full blur-3xl" />
        <div className="absolute top-1/3 -right-24 w-96 h-96 bg-amber-400/15 rounded-full blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl" />
      </div>

      {/* Top Toolbar */}
      <header className="relative z-20 px-4 sm:px-6 py-3 border-b border-white/10 bg-slate-950/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={appLogo || '/logo.png'}
            alt={appName}
            className="w-9 h-9 rounded-xl object-contain bg-white p-1 shrink-0"
            onError={(e) => {
              (e.target as HTMLImageElement).style.display = 'none';
            }}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1">
                <Trophy size={13} /> Panggung Peringkat 1–10
              </span>
              <span className="text-[11px] font-bold text-slate-300 bg-white/10 px-2 py-0.5 rounded-full hidden sm:inline-flex items-center gap-1">
                <Users size={11} /> {totalParticipants} Peserta ({scopeLabel})
              </span>
            </div>
            <h1 className="text-sm sm:text-lg font-black text-white truncate">{selectedPaketName}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {paketOptions.length > 1 && (
            <div className="flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-xl px-2.5 py-1.5">
              <BookOpen size={14} className="text-amber-300 shrink-0" />
              <select
                value={selectedPaketId}
                onChange={(e) => {
                  unlockStageAudio();
                  onSelectPaketId(e.target.value);
                }}
                className="bg-transparent text-xs font-extrabold text-white outline-none cursor-pointer max-w-[190px]"
              >
                {paketOptions.map((p) => (
                  <option key={p.id} value={p.id} className="bg-slate-900 text-white">
                    {p.nama_paket}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              unlockStageAudio();
              setSoundEnabled((s) => !s);
            }}
            className={clsx(
              'px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer',
              soundEnabled
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30'
                : 'bg-white/10 text-slate-300 border-white/15 hover:bg-white/20'
            )}
            title={soundEnabled ? 'Matikan Suara' : 'Aktifkan Suara'}
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span className="hidden sm:inline">{soundEnabled ? 'Suara Aktif' : 'Mute'}</span>
          </button>

          {countdownLeft > 0 && onSkipCountdown && (
            <button
              type="button"
              onClick={handleSkipCountdown}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
            >
              <FastForward size={14} />
              <span>Lewati Countdown</span>
            </button>
          )}

          {countdownLeft <= 0 && !isPendingData && entries.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleReplayAnimation}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center gap-1.5 transition cursor-pointer"
              >
                <RotateCcw size={14} />
                <span className="hidden sm:inline">Putar Ulang</span>
              </button>

              {phase !== 'complete' && (
                <button
                  type="button"
                  onClick={handleSkipAnimation}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-200 flex items-center gap-1.5 transition cursor-pointer"
                >
                  <FastForward size={14} />
                  <span>Lewati</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center gap-1.5 transition cursor-pointer"
            title={isFullscreen ? 'Keluar Fullscreen' : 'Layar Penuh'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="hidden md:inline">{isFullscreen ? 'Normal' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <X size={14} />
            <span>Tutup</span>
          </button>
        </div>
      </header>

      {/* Main Stage Body */}
      <main className="relative z-10 flex-1 flex flex-col justify-center px-4 sm:px-8 py-4 sm:py-6 max-w-7xl w-full mx-auto">
        {countdownLeft > 0 ? (
          /* FASE 1: HITUNG MUNDUR DRAMATIS 10 -> 1 */
          <div className="flex flex-col items-center justify-center text-center py-8 space-y-6">
            <span className="px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-[0.2em] bg-amber-400/15 border border-amber-300/40 text-amber-300">
              Pembukaan Nilai &amp; Top 10 Peringkat Terbaik
            </span>

            <h2 className="text-2xl sm:text-4xl font-black text-white max-w-3xl leading-tight">
              {selectedPaketName}
            </h2>

            <div
              key={countdownLeft}
              className="animate-stage-countdown w-44 h-44 sm:w-56 sm:h-56 rounded-full bg-gradient-to-br from-amber-400/25 via-indigo-500/25 to-emerald-400/20 border-4 border-amber-300/80 shadow-[0_0_70px_rgba(250,204,21,0.35)] flex items-center justify-center"
            >
              <span className="text-7xl sm:text-9xl font-black text-amber-300 tabular-nums drop-shadow-lg">
                {countdownLeft}
              </span>
            </div>

            <p className="text-sm sm:text-base text-indigo-200 font-semibold max-w-xl">
              Bersiap! Setelah hitungan mundur selesai, Top 10 nilai ujian utama tertinggi akan diumumkan dari peringkat 10 hingga Juara 1.
            </p>
          </div>
        ) : isPendingData ? (
          <div className="flex flex-col items-center justify-center py-16 gap-4 text-indigo-200">
            <div className="w-12 h-12 rounded-full border-4 border-amber-300/30 border-t-amber-300 animate-spin" />
            <p className="text-sm font-bold">Menyusun peringkat 1–10...</p>
          </div>
        ) : loadError ? (
          <div className="max-w-lg mx-auto bg-rose-950/60 border border-rose-400/40 rounded-3xl p-6 text-center space-y-3">
            <p className="font-extrabold text-rose-200">Gagal Memuat Peringkat</p>
            <p className="text-xs text-rose-100/80">{loadError}</p>
            <button
              type="button"
              onClick={loadTopTen}
              className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : entries.length === 0 ? (
          <div className="max-w-lg mx-auto bg-white/5 border border-white/15 rounded-3xl p-8 text-center space-y-3">
            <Trophy size={42} className="mx-auto text-amber-300/70" />
            <h2 className="text-xl font-black text-white">Belum Ada Nilai Ujian Utama</h2>
            <p className="text-xs sm:text-sm text-indigo-200">
              Belum ditemukan peserta yang menyelesaikan paket <strong>{selectedPaketName}</strong> pada cakupan kelas ini.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Header Judul Pengumuman */}
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-xs font-black uppercase tracking-widest">
                <Sparkles size={14} />
                <span>
                  {phase === 'intro'
                    ? 'Memulai Pengumuman...'
                    : phase === 'revealing' && focusedRank
                      ? `Membuka Peringkat #${focusedRank}`
                      : `Top ${entries.length} Nilai Ujian Utama Terbaik`}
                </span>
              </div>
              <h2 className="text-xl sm:text-3xl font-black text-white tracking-tight">
                {selectedPaketName}
              </h2>
            </div>

            {/* PODIUM TOP 3 (Juara 2 kiri, Juara 1 tengah, Juara 3 kanan di desktop) */}
            {topThree.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-4 items-end">
                {topThree.map((entry) => (
                  <PodiumCard
                    key={entry.userId}
                    entry={entry}
                    revealed={revealedSet.has(entry.rank)}
                    isFocused={focusedRank === entry.rank}
                    kkm={kkm}
                  />
                ))}
              </div>
            )}

            {/* PERINGKAT 4 - 10 */}
            {restRanks.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
                {restRanks.map((entry) => {
                  const isRevealed = revealedSet.has(entry.rank);
                  const isFocused = focusedRank === entry.rank;
                  return (
                    <div
                      key={entry.userId}
                      className={clsx(
                        'rounded-2xl px-4 py-3 flex items-center justify-between gap-3 border transition-all duration-300',
                        isRevealed
                          ? clsx(
                              'animate-stage-rank-in bg-white/10 backdrop-blur-sm',
                              isFocused
                                ? 'border-amber-300 shadow-[0_0_25px_rgba(250,204,21,0.35)] bg-indigo-500/25'
                                : 'border-white/15'
                            )
                          : 'bg-slate-900/40 border-slate-800/70 opacity-40'
                      )}
                    >
                      {isRevealed ? (
                        <>
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-indigo-500/30 border border-indigo-300/40 text-amber-200 font-black text-sm flex items-center justify-center shrink-0 tabular-nums">
                              #{entry.rank}
                            </span>
                            <div className="min-w-0">
                              <div className="font-extrabold text-sm sm:text-base text-white truncate">
                                {entry.nama}
                              </div>
                              <div className="text-[11px] font-bold text-indigo-200/90">
                                {entry.kelasNama}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-xl sm:text-2xl font-black text-emerald-300 tabular-nums leading-none">
                              <AnimatedScore target={entry.skorAkhir} durationMs={550} />
                            </div>
                            <span className="text-[10px] font-bold text-slate-300">
                              {entry.skorAkhir >= kkm ? 'Tuntas' : 'Remedial'}
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-3 w-full py-0.5 text-slate-500">
                          <span className="w-9 h-9 rounded-xl bg-slate-800/80 border border-slate-700 font-black text-sm flex items-center justify-center">
                            #{entry.rank}
                          </span>
                          <span className="text-xs font-bold tracking-wider uppercase">
                            Menunggu pengumuman...
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
