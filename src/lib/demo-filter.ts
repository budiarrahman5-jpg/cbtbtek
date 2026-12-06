export function getWaliKelasInfo(): { isWaliKelas: boolean; allowedKelasIds: string[] } {
  if (typeof window === 'undefined') {
    return { isWaliKelas: false, allowedKelasIds: [] };
  }

  try {
    const savedUser = localStorage.getItem('cbt_user');
    if (!savedUser) return { isWaliKelas: false, allowedKelasIds: [] };

    const user = JSON.parse(savedUser);
    if ((user?.role || '').toLowerCase() !== 'admin') {
      return { isWaliKelas: false, allowedKelasIds: [] };
    }
    if (user?.username?.startsWith('demo_admin_')) {
      return { isWaliKelas: false, allowedKelasIds: [] };
    }

    if (Array.isArray(user?.allowed_kelas_ids) && user.allowed_kelas_ids.length > 0) {
      return { isWaliKelas: true, allowedKelasIds: user.allowed_kelas_ids };
    }

    if (user?.is_wali_kelas && user?.kelas_id) {
      return { isWaliKelas: true, allowedKelasIds: [user.kelas_id] };
    }

    if (user?.kelas_id) {
      return { isWaliKelas: true, allowedKelasIds: [user.kelas_id] };
    }
  } catch (e) {
    console.error('Error reading wali kelas info:', e);
  }

  return { isWaliKelas: false, allowedKelasIds: [] };
}

export function filterDemoData(data: any[] | null, tableName: string) {
  if (!data || !Array.isArray(data) || typeof window === 'undefined') return data;

  let result = data;

  try {
    const savedUser = localStorage.getItem('cbt_user');
    if (!savedUser) return result;

    const user = JSON.parse(savedUser);
    const isDemo = user?.username?.startsWith('demo_');
    const demoId = isDemo ? user.username.split('_').pop() : '';

    if (isDemo) {
      if (tableName === 'users' || tableName === 'siswa') {
        result = result.filter(item => item.username?.includes(demoId));
      } else if (tableName === 'kelas') {
        result = result.filter(item => item.nama_kelas?.includes(demoId));
      } else if (tableName === 'paket') {
        result = result.filter(item => item.nama_paket?.includes(demoId) || item.paket?.nama_paket?.includes(demoId));
      } else if (tableName === 'soal') {
        result = result.filter(item => {
          if (item.paket_soal && item.paket_soal.length > 0) {
            return item.paket_soal.some((ps: any) => ps.paket?.nama_paket?.includes(demoId));
          }
          return false;
        });
      } else if (tableName === 'hasil') {
        result = result.filter(item => item.users?.username?.includes(demoId));
      }
    } else {
      // Main Admin & Wali Kelas - Hide all demo data
      if (tableName === 'users' || tableName === 'siswa') {
        result = result.filter(item => !item.username?.startsWith('demo_'));
      } else if (tableName === 'kelas') {
        result = result.filter(item => !item.nama_kelas?.startsWith('Kelas Demo'));
      } else if (tableName === 'paket') {
        result = result.filter(item => !item.nama_paket?.startsWith('Paket Ujian Demo') && !item.paket?.nama_paket?.startsWith('Paket Ujian Demo'));
      } else if (tableName === 'soal') {
        result = result.filter(item => {
          if (item.paket_soal && item.paket_soal.length > 0) {
            return !item.paket_soal.some((ps: any) => ps.paket?.nama_paket?.startsWith('Paket Ujian Demo'));
          }
          return true;
        });
      } else if (tableName === 'hasil') {
        result = result.filter(item => !item.users?.username?.startsWith('demo_'));
      }

      // Pembatasan khusus Akun Wali Kelas / Guru Pemantau Kelas
      const { isWaliKelas, allowedKelasIds } = getWaliKelasInfo();
      if (isWaliKelas && allowedKelasIds.length > 0) {
        if (tableName === 'kelas') {
          result = result.filter(item => allowedKelasIds.includes(item.id));
        } else if (tableName === 'users' || tableName === 'siswa') {
          result = result.filter(item => item.kelas_id && allowedKelasIds.includes(item.kelas_id));
        } else if (tableName === 'hasil') {
          result = result.filter(item => {
            const kId = item.users?.kelas_id || item.kelas_id;
            return kId && allowedKelasIds.includes(kId);
          });
        }
      }
    }
  } catch (e) {
    console.error('Error applying demo/wali filter', e);
  }

  return result;
}
