/**
 * Portal Karyawan - Admin Dashboard
 * Admin dashboard with employee statistics
 */

const adminDashboard = {
    employees: [],
    attendance: [],
    leaves: [],

    async init() {
        if (!auth.isAdmin()) {
            toast.error('Anda tidak memiliki akses!');
            router.navigate('dashboard');
            return;
        }

        await this.loadData();
        this.updateStats();
        this.renderRecentActivity();
        this.renderOnlineUsers();
    },

    async loadData() {
        try {
            const [empResult, attResult, leaveResult, izinResult] = await Promise.all([
                api.getEmployees(),
                api.getAllAttendance(),
                api.getAllLeaves(),
                api.getAllIzin()
            ]);
            if (![empResult, attResult, leaveResult, izinResult].every(r => r?.success)) {
                throw new Error('Data dashboard belum berhasil dimuat');
            }
            this.loadFailed = false;
            this.employees = empResult.data || [];
            this.attendance = attResult.data || [];
            this.leaves = leaveResult.data || [];
            this.izin = izinResult.data || [];
        } catch (error) {
            console.error('Error loading admin data:', error);
            this.loadFailed = true;
            this.employees = [];
            this.attendance = [];
            this.leaves = [];
            this.izin = [];
        }
    },

    updateStats() {
        const totalEmployees = this.employees.length;
        const todayStr = dateTime.getLocalDate(); // yyyy-MM-dd

        // Filter attendance to ONLY today's records
        const todayAttendance = this.attendance.filter(a => a.date === todayStr);

        // Compute from real Today records
        let presentToday = 0;
        let lateToday = 0;

        todayAttendance.forEach(att => {
            if (att.clockIn) {
                presentToday++;
                // Check if late
                if (att.status && att.status.toLowerCase() === 'terlambat') {
                    lateToday++;
                }
            }
        });

        // Compute those on leave (cuti / izin) for today
        const onLeave = this.leaves.filter(l => l.status === 'approved' && l.startDate <= todayStr && l.endDate >= todayStr).length +
            this.izin.filter(i => i.status === 'approved' && i.date === todayStr).length;

        // Everyone not present and not on leave is absent
        const absentToday = Math.max(0, totalEmployees - presentToday - onLeave);

        // Count pending requests
        const pendingLeaves = this.leaves.filter(l => String(l.status).trim().toLowerCase() === 'pending').length;
        const pendingIzin = this.izin.filter(i => String(i.status).trim().toLowerCase() === 'pending').length;
        const totalPending = pendingLeaves + pendingIzin;

        // Update DOM
        const els = {
            'total-employees': totalEmployees,
            'present-today': presentToday,
            'absent-today': absentToday,
            'late-today': lateToday,
            'on-leave': onLeave,
            'pending-requests': totalPending
        };

        Object.entries(els).forEach(([id, value]) => {
            const el = document.getElementById(id);
            if (el) {
                // Animate number
                this.animateNumber(el, parseInt(el.textContent) || 0, value);
            }
        });
    },

    animateNumber(element, start, end) {
        const duration = 1000;
        const startTime = performance.now();

        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);

            // Easing function
            const easeOutQuart = 1 - Math.pow(1 - progress, 4);
            const current = Math.floor(start + (end - start) * easeOutQuart);

            element.textContent = current;

            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };

        requestAnimationFrame(animate);
    },

    renderRecentActivity(showAll = false) {
        const container = document.getElementById('admin-recent-activity');
        if (!container) return;

        const directory = new Map(this.employees.map(employee => [String(employee.id), employee]));
        const activities = [];
        const add = (record, action, date) => {
            const employee = directory.get(String(record.userId));
            const time = Date.parse(date);
            if (employee && Number.isFinite(time)) activities.push({ employee, action, time });
        };
        for (const row of this.attendance) {
            for (const [field, action] of [['clockIn', 'Clock In'], ['clockOut', 'Clock Out']]) {
                const clock = String(row[field] || '').replaceAll('.', ':');
                if (/^\d{2}:\d{2}(:\d{2})?$/.test(clock)) {
                    let time = Date.parse(String(row.date).slice(0, 10) + 'T' + clock + '+07:00');
                    if (field === 'clockOut' && row.clockIn && clock.slice(0, 5) < String(row.clockIn).replaceAll('.', ':').slice(0, showAll ? activities.length : 5)) {
                        time += 86400000;
                    }
                    if (Number.isFinite(time)) add(row, action, new Date(time).toISOString());
                }
            }
        }
        for (const row of this.leaves) add(row, 'Mengajukan cuti', row.appliedAt);
        for (const row of this.izin) add(row, 'Mengajukan izin', row.appliedAt);

        const allButton = document.querySelector('#page-admin-dashboard .view-all');
        if (allButton) {
            allButton.hidden = activities.length <= 5;
            allButton.textContent = showAll ? 'Ringkas' : 'Lihat Semua';
            allButton.onclick = event => {
                event.preventDefault();
                this.renderRecentActivity(!showAll);
            };
        }
        container.replaceChildren();
        if (!activities.length) {
            container.textContent = this.loadFailed ? 'Aktivitas belum berhasil dimuat.' : 'Belum ada aktivitas tercatat.';
            return;
        }
        const format = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Jakarta' });
        for (const { employee, action, time } of activities.sort((a, b) => b.time - a.time).slice(0, showAll ? activities.length : 5)) {
            const item = document.createElement('div');
            item.className = 'activity-item';
            item.innerHTML = '<div class="activity-avatar"><img alt=""></div><div class="activity-content"><p class="activity-text"></p><span class="activity-time"></span></div>';
            item.querySelector('img').src = getAvatarUrl(employee);
            item.querySelector('p').textContent = employee.name + ' · ' + action;
            item.querySelector('span').textContent = format.format(time) + ' WIB';
            container.appendChild(item);
        }
    },

    renderOnlineUsers() {
        const container = document.getElementById('admin-online-users');
        if (!container) return;

        const onlineUsers = this.employees.filter(e => e.status === 'active').slice(0, 5);
        const onlineCount = onlineUsers.length;

        const countEl = document.getElementById('online-count');
        if (countEl) countEl.textContent = onlineCount;

        container.innerHTML = onlineUsers.map(user => `
            <div class="online-user-item">
                <div class="user-status-dot"></div>
                <div class="activity-avatar">
                    <img src="${getAvatarUrl(user)}" alt="${user.name}">
                </div>
                <div class="activity-content">
                    <p class="activity-text"><strong>${user.name}</strong></p>
                    <span class="activity-time">${user.department} - ${user.position}</span>
                </div>
            </div>
        `).join('');
    },

    // Charts initialization (placeholder - would use Chart.js in production)
    initCharts() {
        // This would be where Chart.js or similar library is initialized
        // For now, we'll just show placeholders
        const attendanceChart = document.getElementById('admin-attendance-chart');
        const deptChart = document.getElementById('admin-dept-chart');

        if (attendanceChart) {
            attendanceChart.innerHTML = `
                <div class="chart-placeholder">
                    <i class="fas fa-chart-bar"></i>
                    <p>Grafik Kehadiran 30 Hari Terakhir</p>
                </div>
            `;
        }

        if (deptChart) {
            deptChart.innerHTML = `
                <div class="chart-placeholder">
                    <i class="fas fa-chart-pie"></i>
                    <p>Distribusi Kehadiran per Departemen</p>
                </div>
            `;
        }
    }
};

// Global init function
window.initAdminDashboard = () => {
    adminDashboard.init();
    adminDashboard.initCharts();
};

// Expose
window.adminDashboard = adminDashboard;
