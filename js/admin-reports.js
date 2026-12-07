/**
 * Portal Karyawan - Admin Reports
 * Reports and exports for admin
 */

const adminReports = {
    attendanceData: [],
    jurnalData: [],
    leaveData: [],
    filters: {
        attendance: { month: '', dept: '', status: '' },
        jurnal: { month: '', employee: '', status: '' },
        leave: { month: '', type: '', status: '' }
    },

    async initAttendanceReports() {
        if (!auth.isAdmin()) {
            toast.error('Anda tidak memiliki akses!');
            router.navigate('dashboard');
            return;
        }

        await this.loadData();
        this.bindAttendanceEvents();
        this.populateEmployeeFilter();
        this.renderAttendanceReports();
    },

    async initJurnalReports() {
        if (!auth.isAdmin()) {
            toast.error('Anda tidak memiliki akses!');
            router.navigate('dashboard');
            return;
        }

        await this.loadData();
        this.bindJurnalEvents();
        this.populateEmployeeFilter();
        this.renderJurnalReports();
    },

    async initLeaveReports() {
        if (!auth.isAdmin()) {
            toast.error('Anda tidak memiliki akses!');
            router.navigate('dashboard');
            return;
        }

        await this.loadData();
        this.bindLeaveEvents();
        this.renderLeaveReports();
    },

    async loadData() {
        let employees = [];
        let jurnals = [];
        let leaves = [];
        let izinList = [];
        let attendances = [];

        try {
            const [empResult, jurnalResult, leaveResult, izinResult, attResult] = await Promise.all([
                api.getEmployees(),
                api.getAllJournals(),
                api.getAllLeaves(),
                api.getAllIzin(),
                api.getAllAttendance()
            ]);
            if (![empResult, jurnalResult, leaveResult, izinResult, attResult].every(r => r?.success)) {
                throw new Error('Sebagian data laporan belum berhasil dimuat. Buka kembali halaman laporan.');
            }
            employees = empResult.data || [];
            jurnals = jurnalResult.data || [];
            leaves = leaveResult.data || [];
            izinList = izinResult.data || [];
            attendances = attResult.data || [];
        } catch (error) {
            console.error('Error loading report data:', error);
            toast.error(error.message);
            this.rawEmployees = [];
            this.rawAttendance = [];
            this.leaveData = [];
            this.jurnalData = [];
            return;
        }

        this.rawEmployees = employees;
        this.rawAttendance = attendances;
        const directory = new Map(employees.map(emp => [String(emp.id), emp]));
        const employeeFor = id => directory.get(String(id)) || { name: 'Karyawan ' + (id ?? 'tanpa ID'), department: '-' };

        this.jurnalData = jurnals.map(j => {
            const emp = employeeFor(j.userId);
            return {
                date: j.date,
                name: emp.name,
                department: emp.department,
                tasks: j.tasks || '-',
                achievements: j.achievements || '-',
                obstacles: j.obstacles || '-',
                plan: j.plan || '-',
                photo: j.photo || null,
                status: j.tasks ? 'filled' : 'empty',
                updatedAt: j.updatedAt
            };
        });

        this.leaveData = [
            ...leaves.map(l => this.leaveRow(l, employeeFor(l.userId), 'cuti')),
            ...izinList.map(i => this.leaveRow(i, employeeFor(i.userId), i.type === 'sick' ? 'sakit' : 'izin'))
        ];
    },

    leaveRow(entry, employee, category) {
        const start = String(entry.startDate || entry.date || '').slice(0, 10);
        const duration = Number.parseInt(entry.duration, 10) || 1;
        const lastDay = Date.parse(start) + (duration - 1) * 86400000;
        const end = String(entry.endDate || (Number.isFinite(lastDay) ? new Date(lastDay).toISOString() : start)).slice(0, 10);
        return {
            userId: entry.userId, category, start, end,
            name: employee.name, department: employee.department,
            type: entry.typeLabel || category, dates: start === end ? start : start + ' - ' + end,
            duration, reason: entry.reason, status: entry.status
        };
    },

    populateEmployeeFilter() {
        const employees = this.rawEmployees || [];
        for (const [id, field, label, value] of [
            ['jurnal-employee-filter', 'name', 'Semua Karyawan', this.filters.jurnal.employee],
            ['report-dept-filter', 'department', 'Semua Departemen', this.filters.attendance.dept]
        ]) {
            const select = document.getElementById(id);
            if (!select) continue;
            const values = [...new Set(employees.map(emp => emp[field]).filter(Boolean))].sort();
            select.replaceChildren(new Option(label, ''), ...values.map(v => new Option(v, v)));
            select.value = value;
        }
    },

    bindAttendanceEvents() {
        // Export button
        const exportBtn = document.getElementById('btn-export-attendance');
        if (exportBtn) {
            exportBtn.onclick = () => this.exportToExcel('attendance');
        }

        // Print button
        const printBtn = document.getElementById('btn-print-attendance');
        if (printBtn) {
            printBtn.onclick = () => this.printReport('attendance');
        }

        // Month filter
        const monthFilter = document.getElementById('attendance-month');
        if (monthFilter) {
            monthFilter.onchange = (e) => {
                this.filters.attendance.month = e.target.value;
                this.renderAttendanceReports();
            };
        }

        // Department filter
        const deptFilter = document.getElementById('report-dept-filter');
        if (deptFilter) {
            deptFilter.onchange = (e) => {
                this.filters.attendance.dept = e.target.value;
                this.renderAttendanceReports();
            };
        }

        // Status filter
        const statusFilter = document.getElementById('report-status-filter');
        if (statusFilter) {
            statusFilter.onchange = (e) => {
                this.filters.attendance.status = e.target.value;
                this.renderAttendanceReports();
            };
        }
    },

    bindJurnalEvents() {
        const exportBtn = document.getElementById('btn-export-jurnal');
        const printBtn = document.getElementById('btn-print-jurnal');

        if (exportBtn) {
            exportBtn.onclick = () => this.exportToExcel('jurnal');
        }

        if (printBtn) {
            printBtn.onclick = () => this.printReport('jurnal');
        }

        // Month filter
        const monthFilter = document.getElementById('jurnal-month');
        if (monthFilter) {
            monthFilter.onchange = (e) => {
                this.filters.jurnal.month = e.target.value;
                this.renderJurnalReports();
            };
        }

        // Employee filter
        const empFilter = document.getElementById('jurnal-employee-filter');
        if (empFilter) {
            empFilter.onchange = (e) => {
                this.filters.jurnal.employee = e.target.value;
                this.renderJurnalReports();
            };
        }

        // Status filter
        const statusFilter = document.getElementById('jurnal-status-filter');
        if (statusFilter) {
            statusFilter.onchange = (e) => {
                this.filters.jurnal.status = e.target.value;
                this.renderJurnalReports();
            };
        }
    },

    bindLeaveEvents() {
        const exportBtn = document.getElementById('btn-export-leave');
        const printBtn = document.getElementById('btn-print-leave');

        if (exportBtn) {
            exportBtn.onclick = () => this.exportToExcel('leave');
        }

        if (printBtn) {
            printBtn.onclick = () => this.printReport('leave');
        }

        // Month filter
        const monthFilter = document.getElementById('leave-month');
        if (monthFilter) {
            monthFilter.onchange = (e) => {
                this.filters.leave.month = e.target.value;
                this.renderLeaveReports();
            };
        }

        // Type filter
        const typeFilter = document.getElementById('leave-type-filter');
        if (typeFilter) {
            typeFilter.onchange = (e) => {
                this.filters.leave.type = e.target.value;
                this.renderLeaveReports();
            };
        }

        // Status filter
        const statusFilter = document.getElementById('leave-status-filter');
        if (statusFilter) {
            statusFilter.onchange = (e) => {
                this.filters.leave.status = e.target.value;
                this.renderLeaveReports();
            };
        }
    },

    getFilteredAttendance() {
        const month = this.filters.attendance.month;
        const monthStart = month ? Date.parse(month + '-01') : -Infinity;
        const monthEnd = month ? new Date(monthStart) : null;
        if (monthEnd) monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
        const rows = this.rawEmployees.map(emp => {
            const sameUser = r => String(r.userId) === String(emp.id);
            const shifts = this.rawAttendance.filter(r => sameUser(r) && r.clockIn && (!month || String(r.date).startsWith(month)));
            const late = shifts.filter(r => ['late', 'terlambat'].includes(String(r.status).toLowerCase())).length;
            let absent = 0;
            for (const leave of this.leaveData.filter(r => sameUser(r) && r.status === 'approved')) {
                const first = Math.max(Date.parse(leave.start), monthStart);
                const limit = Math.min(Date.parse(leave.end) + 86400000, monthEnd?.getTime() ?? Infinity);
                if (limit > first) absent += (limit - first) / 86400000;
            }
            let overtimeMinutes = 0;
            for (const shift of shifts) {
                const minutes = value => {
                    const match = /^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/.exec(String(value));
                    return match && +match[1] < 24 && +match[2] < 60 ? Number(match[1]) * 60 + Number(match[2]) : NaN;
                };
                const elapsed = minutes(shift.clockOut) - minutes(shift.overtimeStart);
                if (Number.isFinite(elapsed)) overtimeMinutes += (elapsed + 1440) % 1440;
            }
            return { name: emp.name, department: emp.department, present: shifts.length, late, absent, total: shifts.length + absent, overtimeMinutes };
        });
        return rows.filter(row => {
            const matchesDept = !this.filters.attendance.dept || row.department === this.filters.attendance.dept;
            const matchesStatus = !this.filters.attendance.status ||
                (this.filters.attendance.status === 'present' && row.present > 0) ||
                (this.filters.attendance.status === 'absent' && row.absent > 0) ||
                (this.filters.attendance.status === 'late' && row.late > 0);
            return matchesDept && matchesStatus;
        });
    },

    getFilteredJurnal() {
        return this.jurnalData.filter(row => {
            const matchesEmp = !this.filters.jurnal.employee || row.name === this.filters.jurnal.employee;
            const matchesStatus = !this.filters.jurnal.status || row.status === this.filters.jurnal.status;
            return (!this.filters.jurnal.month || String(row.date).startsWith(this.filters.jurnal.month)) && matchesEmp && matchesStatus;
        });
    },

    getFilteredLeave() {
        return this.leaveData.filter(row => {
            const { month, type } = this.filters.leave;
            if (month && (row.start.slice(0, 7) > month || row.end.slice(0, 7) < month)) return false;
            const matchesType = !type || row.category === type;
            const matchesStatus = !this.filters.leave.status || row.status === this.filters.leave.status;
            return matchesType && matchesStatus;
        });
    },

    renderAttendanceReports() {
        const tbody = document.getElementById('attendance-reports-body');
        if (!tbody) return;

        const data = this.getFilteredAttendance();

        tbody.innerHTML = data.map(row => `
            <tr>
                <td>
                    <div class="employee-info">
                        <div class="employee-details">
                            <span class="employee-name">${row.name}</span>
                        </div>
                    </div>
                </td>
                <td>${row.department}</td>
                <td class="text-center" style="color: var(--color-success); font-weight: 600;">${row.present}</td>
                <td class="text-center" style="color: var(--color-warning); font-weight: 600;">${row.late}</td>
                <td class="text-center" style="color: var(--color-danger); font-weight: 600;">${row.absent}</td>
                <td class="text-center">${row.total}</td>
                <td class="text-center">${row.overtimeMinutes}</td>
                <td>
                    <button class="btn-action view" onclick="adminReports.viewDetail('${row.name}')">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            </tr>
        `).join('');

        // Render mobile cards
        const mobileContainer = document.getElementById('attendance-mobile-cards');
        if (mobileContainer) {
            mobileContainer.innerHTML = data.map(row => `
                <div class="mobile-card">
                    <div class="mobile-card-header">
                        <span class="mobile-card-title">${row.name}</span>
                        <span style="font-size: var(--font-size-xs); color: var(--text-muted);">${row.department}</span>
                    </div>
                    <div class="mobile-card-row">
                        <span class="mobile-card-label">Hadir</span>
                        <span class="mobile-card-value" style="color: var(--color-success);">${row.present}</span>
                    </div>
                    <div class="mobile-card-row">
                        <span class="mobile-card-label">Terlambat</span>
                        <span class="mobile-card-value" style="color: var(--color-warning);">${row.late}</span>
                    </div>
                    <div class="mobile-card-row">
                        <span class="mobile-card-label">Cuti/izin disetujui</span>
                        <span class="mobile-card-value" style="color: var(--color-danger);">${row.absent}</span>
                    </div>
                    <div class="mobile-card-row">
                        <span class="mobile-card-label">Lembur (menit)</span><span>${row.overtimeMinutes}</span>
                    </div><div class="mobile-card-row">
                        <span class="mobile-card-label">Total</span>
                        <span class="mobile-card-value">${row.total}</span>
                    </div>
                </div>
            `).join('');
        }
    },

    renderJurnalReports() {
        const tbody = document.getElementById('jurnal-reports-body');
        if (!tbody) return;

        const data = this.getFilteredJurnal();

        tbody.innerHTML = data.map(row => `
            <tr>
                <td>${row.date}</td>
                <td>${row.name}</td>
                <td>${row.department}</td>
                <td>${row.tasks.substring(0, 30)}${row.tasks.length > 30 ? '...' : ''}</td>
                <td>
                    ${row.photo ?
                `<img src="${row.photo}" class="jurnal-thumbnail" onclick="adminReports.viewPhoto('${row.photo}')" title="Klik untuk melihat">` :
                '<span class="no-photo-cell">-</span>'
            }
                </td>
                <td>
                    <span class="status-badge ${row.status}">
                        ${row.status === 'filled' ? 'Terisi' : 'Kosong'}
                    </span>
                </td>
                <td>
                    <button class="btn-action view" onclick="adminReports.viewJurnalDetail('${row.name}', '${row.date}')">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            </tr>
        `).join('');
    },

    renderLeaveReports() {
        const tbody = document.getElementById('leave-reports-body');
        if (!tbody) return;

        const data = this.getFilteredLeave();
        const statusLabels = {
            'pending': 'Menunggu',
            'approved': 'Disetujui',
            'rejected': 'Ditolak'
        };

        tbody.innerHTML = data.map(row => `
            <tr>
                <td>${row.name}</td>
                <td>${row.department}</td>
                <td>${row.type}</td>
                <td>${row.dates}</td>
                <td>${row.duration} hari</td>
                <td>${row.reason}</td>
                <td>
                    <span class="status-badge ${row.status}">
                        ${statusLabels[row.status]}
                    </span>
                </td>
                <td>
                    <button class="btn-action view" onclick="adminReports.viewLeaveDetail('${row.name}')">
                        <i class="fas fa-eye"></i>
                    </button>
                </td>
            </tr>
        `).join('');
    },

    exportToExcel(type) {
        let data = [];
        let filename = '';

        switch (type) {
            case 'attendance':
                data = this.getFilteredAttendance();
                filename = 'Rekap_Absensi.csv';
                break;
            case 'jurnal':
                data = this.getFilteredJurnal();
                filename = 'Rekap_Jurnal.csv';
                break;
            case 'leave':
                data = this.getFilteredLeave();
                filename = 'Rekap_Cuti_Izin.csv';
                break;
        }

        if (!data.length) {
            toast.info('Tidak ada data untuk diekspor pada filter ini.');
            return;
        }
        const csv = this.convertToCSV(data);
        this.downloadFile(csv, filename, 'text/csv');

        toast.success(`Data berhasil diexport ke ${filename}`);
    },

    convertToCSV(data) {
        if (data.length === 0) return '';

        const headers = Object.keys(data[0]);
        const rows = data.map(row =>
            headers.map(header => {
                const val = row[header];
                const str = String(val ?? '');
                const safe = /^[=+@\-\t\r]/.test(str) ? "'" + str : str;
                return '"' + safe.replace(/"/g, '""') + '"';
            }).join(',')
        );

        return [headers.join(','), ...rows].join('\n');
    },

    downloadFile(content, filename, contentType) {
        const blob = new Blob([content], { type: contentType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    },

    printReport(type) {
        window.print();
    },

    viewDetail(name) {
        toast.info(`Detail untuk ${name} akan ditampilkan`);
    },

    viewJurnalDetail(name, date) {
        const jurnal = this.jurnalData.find(j => j.name === name && j.date === date);
        if (!jurnal) {
            toast.error('Data jurnal tidak ditemukan');
            return;
        }

        const photoHtml = jurnal.photo ? `
            <div class="detail-photo-section">
                <label>Foto Lampiran:</label>
                <img src="${jurnal.photo}" alt="Foto jurnal" class="jurnal-photo-preview" onclick="window.open('${jurnal.photo}', '_blank')">
            </div>
        ` : '<div class="detail-photo-section"><label>Foto Lampiran:</label><p class="no-photo">Tidak ada foto</p></div>';

        const content = `
            <div class="jurnal-detail-content">
                <div class="detail-row">
                    <label>Nama:</label>
                    <p>${jurnal.name}</p>
                </div>
                <div class="detail-row">
                    <label>Departemen:</label>
                    <p>${jurnal.department}</p>
                </div>
                <div class="detail-row">
                    <label>Tanggal:</label>
                    <p>${dateTime.formatDate(new Date(jurnal.date), 'long')}</p>
                </div>
                <div class="detail-section">
                    <label>Tugas:</label>
                    <p>${jurnal.tasks.replace(/\n/g, '<br>')}</p>
                </div>
                <div class="detail-section">
                    <label>Pencapaian:</label>
                    <p>${jurnal.achievements.replace(/\n/g, '<br>')}</p>
                </div>
                <div class="detail-section">
                    <label>Kendala:</label>
                    <p>${jurnal.obstacles.replace(/\n/g, '<br>')}</p>
                </div>
                <div class="detail-section">
                    <label>Rencana:</label>
                    <p>${jurnal.plan.replace(/\n/g, '<br>')}</p>
                </div>
                ${photoHtml}
            </div>
        `;

        modal.show('Detail Jurnal', content, [
            { label: 'Tutup', class: 'btn-secondary', onClick: () => modal.close() }
        ]);
    },

    viewPhoto(photoUrl) {
        if (!photoUrl) return;

        const content = `
            <div class="photo-viewer-modal">
                <img src="${photoUrl}" alt="Foto jurnal" class="full-photo">
            </div>
        `;

        modal.show('Foto Lampiran', content, [
            { label: 'Tutup', class: 'btn-secondary', onClick: () => modal.close() },
            { label: 'Buka di Tab Baru', class: 'btn-primary', onClick: () => window.open(photoUrl, '_blank') }
        ]);
    },

    viewLeaveDetail(name) {
        toast.info(`Detail cuti/izin ${name}`);
    }
};

// Global init functions
window.initAttendanceReports = () => {
    adminReports.initAttendanceReports();
};

window.initJurnalReports = () => {
    adminReports.initJurnalReports();
};

window.initLeaveReports = () => {
    adminReports.initLeaveReports();
};

// Expose
window.adminReports = adminReports;
