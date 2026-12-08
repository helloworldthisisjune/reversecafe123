# Integrasi THP dengan Apps Script

Tambahkan Payroll.gs pada proyek Apps Script Portal Karyawan. Pada Code.gs, di cabang login yang sudah memanggil handleLogin, bungkus hasil login yang sukses dengan attachPayrollSession_(result) tepat sebelum respons dikirim. Pertahankan handler absensi yang sudah dipakai deployment ini.

Tambahkan case getPayrollMaster, updateEmployeeWithThp, dan closePayrollSession di handleRequest. Untuk ketiganya panggil payrollRequest_(postData, action) hanya bila e.postData ada dan postData.action === action. Jika tidak, kembalikan payrollDenied_(). Teruskan hasil melalui sendResponse yang sudah ada.

PayrollMaster dibuat dalam spreadsheet database saat THP pertama disimpan. Akses Drive spreadsheet memberi akses langsung ke tab itu. Pastikan akses ke workbook tersebut hanya mencakup pengguna yang boleh melihat payroll sebelum menyimpan THP. PayrollMaster tidak boleh ditambahkan dalam fungsi yang menyalin data sheet secara umum atau dalam API karyawan publik.

Deploy versi baru pada deployment aktif. Verifikasi bahwa akun karyawan tidak menerima payrollToken, akses tanpa token ditolak, dan edit admin dengan nilai sintetis dapat dibaca ulang melalui getPayrollMaster, sebelum menayangkan frontend. Sesi payroll hanya berlaku satu jam dan disimpan dalam memori halaman.
