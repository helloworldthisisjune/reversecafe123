// Add to the Portal Karyawan Apps Script project.
function attachPayrollSession_(result) {
  if (!result || !result.success || !result.data || !isPayrollAdmin_(result.data.role)) return result;
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('payroll:' + token, String(result.data.email), 3600);
  result.data.payrollToken = token;
  return result;
}

function isPayrollAdmin_(role) {
  return ['admin', 'superadmin'].includes(String(role || '').toLowerCase().replace(/[\s_-]/g, ''));
}

function payrollRequest_(request, action) {
  const token = request.payrollToken;
  if (typeof token !== 'string' || !/^[a-f0-9-]{72}$/i.test(token)) return payrollDenied_();
  const cache = CacheService.getScriptCache();
  const email = cache.get('payroll:' + token);
  if (action === 'closePayrollSession') {
    cache.remove('payroll:' + token);
    return { success: true };
  }
  const user = email && findRow('Users', 'email', email);
  if (!user || !isPayrollAdmin_(user.role)) return payrollDenied_();

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    if (action === 'getPayrollMaster') {
      const sheet = payrollSheet_(false);
      const rows = sheet && sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow()-1, 2).getValues() : [];
      return { success: true, data: rows.map(row => ({ id: String(row[0]), thp: row[1] })) };
    }
    if (action !== 'updateEmployeeWithThp') return payrollDenied_();
    const id = String(request.id ?? '').trim();
    const thp = request.thp;
    if (!/^[a-z0-9_-]{1,80}$/i.test(id) || !Number.isSafeInteger(thp) || thp < 0) {
      return { success: false, error: 'ID atau nominal THP tidak valid.' };
    }
    if (!findRow('Employees', 'id', id)) return { success: false, error: 'Karyawan tidak ditemukan.' };

    const profile = {};
    for (const field of ['name', 'email', 'department', 'position', 'shift', 'status', 'joinDate']) {
      if (typeof request.profile?.[field] === 'string') profile[field] = request.profile[field];
    }
    const sheet = payrollSheet_(true);
    const count = sheet.getLastRow() - 1;
    const ids = count ? sheet.getRange(2, 1, count, 1).getDisplayValues() : [];
    const index = ids.findIndex(row => row[0] === id);
    const saved = updateEmployeeData(id, profile);
    if (!saved?.success) return { success:false, error: 'Profil karyawan belum tersimpan.' };
    try {
      const rowNumber = index < 0 ? sheet.getLastRow() + 1 : index + 2;
      sheet.getRange(rowNumber, 1).setNumberFormat('@');
      sheet.getRange(rowNumber, 1, 1, 2).setValues([[id, thp]]);
      SpreadsheetApp.flush();
    } catch (error) {
      return { success:false, error: 'Profil tersimpan, tetapi THP belum terkonfirmasi. Buka kembali Edit Karyawan untuk mengeceknya.' };
    }
    return { success:true, data:{id, thp} };
  } finally {
    lock.releaseLock();
  }
}

function payrollDenied_() {
  return { success: false, error: 'Sesi payroll tidak tersedia. Masuk ulang sebagai admin.' };
}

function payrollSheet_(create) {
  const spreadsheet = getSpreadsheet();
  let sheet = spreadsheet.getSheetByName('PayrollMaster');
  if (!sheet && create) {
    sheet = spreadsheet.insertSheet('PayrollMaster');
    sheet.getRange(1, 1, 1, 2).setValues([['employeeId', 'thp']]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}
