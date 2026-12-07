# Portal Karyawan Reverse Café

Portal web untuk absensi, jadwal shift, jurnal, pengajuan cuti dan izin, serta rekap admin.

## Menjalankan portal

Dari direktori repo, jalankan `python3 -m http.server 8000` lalu buka `http://localhost:8000`. Untuk penggunaan dari ponsel, layani melalui HTTPS agar browser dapat meminta akses kamera dan lokasi.

## Sumber data

`js/api.js` mengarahkan permintaan ke Google Apps Script. Kode layanan tersebut dikelola di luar repo ini. Untuk uji lokal dengan data contoh, kosongkan `API_BASE_URL` pada salinan pengembangan. Mode lokal memakai penyimpanan browser dan pilihan peran untuk simulasi.

## Membaca laporan

Admin dapat memilih bulan dan mengekspor hasil filter sebagai CSV. Periode kosong mencakup seluruh data. Lembur ditampilkan dalam menit dari mulai lembur sampai clock-out untuk sesi yang sudah selesai, berdasarkan tanggal sesi absensi. Hari cuti dan izin disetujui dialokasikan sesuai rentang tanggal pengajuan. Perhitungan nominal gaji, tarif lembur, dan prorata memerlukan aturan payroll terpisah.
