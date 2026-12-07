/**
 * Portal Karyawan - Absensi
 * Attendance/Clock In-Out functionality
 */

const absensi = {
    currentState: 'waiting', // waiting, clocked-in, on-break, completed
    attendanceData: {},
    liveClockInterval: null,

    async init() {
        this.currentState = 'loading';
        this.attendanceData = {};
        this.updateUI();
        await this.loadTodayAttendance();
        this.initLiveClock();
        this.initButtons();
        this.renderTimeline();
        this.updateUI();
        await this.loadAttendanceHistory();
    },

    async loadTodayAttendance() {
        const currentUser = auth.getCurrentUser();
        const userId = currentUser?.id || 'demo-user';

        try {
            const [result, settingsRes] = await Promise.all([
                api.getTodayAttendance(userId),
                api.getSettings()
            ]);

            // Sync global schedule shift mapping from Admin to this employee's local instance
            if (settingsRes && settingsRes.success && settingsRes.data) {
                const globalSettings = settingsRes.data;
                const loadedSchedules = {};
                Object.keys(globalSettings).forEach(k => {
                    if (k.startsWith('shift_schedule_')) {
                        const monthKey = k.replace('shift_schedule_', '');
                        try {
                            loadedSchedules[monthKey] = JSON.parse(globalSettings[k]);
                        } catch (e) { }
                    }
                });
                if (Object.keys(loadedSchedules).length > 0) {
                    storage.set('shift_schedule', loadedSchedules);
                }
            }

            if (!result?.success) throw new Error(result?.error || 'Gagal memuat absensi');
            let todayAttendance = result?.data || {};

            if (!todayAttendance.date) {
                const today = dateTime.getLocalDate();
                let currentShift = currentUser?.shift || 'Pagi';

                // Automated shift lookup from admin schedule
                try {
                    const stringUserId = String(userId);
                    const schedules = storage.get('shift_schedule', {});
                    const todayObj = new Date();
                    const currentYear = todayObj.getFullYear();
                    const currentMonth = todayObj.getMonth();
                    const currentDay = todayObj.getDate();
                    const key = `${currentYear}-${currentMonth}`;

                    console.log('Absen Shift Sync - Key:', key, 'UserId:', stringUserId, 'Day:', currentDay);

                    if (schedules[key] && schedules[key][stringUserId]) {
                        const assignedShift = schedules[key][stringUserId][currentDay];
                        console.log('Absen Shift Sync - Found Shift:', assignedShift);
                        if (assignedShift) {
                            currentShift = assignedShift;
                        }
                    } else {
                        console.log('Absen Shift Sync - Missing Schedule key or User record.');
                    }
                } catch (e) {
                    console.error('Error reading shift schedule:', e);
                }

                todayAttendance = {
                    date: today,
                    shift: currentShift,
                    clockIn: null,
                    clockOut: null,
                    breakStart: null,
                    breakEnd: null,
                    overtimeStart: null,
                    status: 'waiting'
                };
            }

            // Ensure null values are explicitly set (not undefined)
            todayAttendance.clockIn = todayAttendance.clockIn || null;
            todayAttendance.clockOut = todayAttendance.clockOut || null;
            todayAttendance.breakStart = todayAttendance.breakStart || null;
            todayAttendance.breakEnd = todayAttendance.breakEnd || null;
            todayAttendance.overtimeStart = todayAttendance.overtimeStart || null;

            this.attendanceData = todayAttendance;

            // Determine current state
            if (todayAttendance.shift === 'Libur' && !todayAttendance.clockIn) {
                this.currentState = 'libur';
            } else if (todayAttendance.clockOut) {
                this.currentState = 'completed';
            } else if (todayAttendance.breakStart && !todayAttendance.breakEnd) {
                this.currentState = 'on-break';
            } else if (todayAttendance.clockIn) {
                this.currentState = 'clocked-in';
            } else {
                this.currentState = 'waiting';
            }


        } catch (error) {
            this.currentState = 'unavailable';
            toast.error('Absensi belum berhasil dimuat. Buka kembali halaman absensi.');
        }
    },

    async loadAttendanceHistory() {
        try {
            const result = await api.getAttendance(auth.getCurrentUser()?.id);
            if (!result?.success) throw new Error('Riwayat belum tersedia');
            const allData = result.data || [];

            // Filter by current user
            const currentUser = auth.getCurrentUser();
            const userId = currentUser?.id || 'demo-user';
            const historyData = allData.filter(d => String(d.userId) === String(userId));

            this.renderHistory(historyData);
        } catch (error) {
            const tbody = document.getElementById('attendance-history');
            if (tbody) tbody.innerHTML = '<tr><td colspan="6">Riwayat belum berhasil dimuat.</td></tr>';
        }
    },

    renderHistory(historyData) {
        const tbody = document.getElementById('attendance-history');
        if (!tbody) return;

        if (historyData.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" style="text-align:center">Belum ada riwayat absensi.</td></tr>';
            return;
        }

        tbody.innerHTML = historyData.slice(0, 10).map(record => {
            // Calculate duration if clocked out
            let duration = '--';
            if (record.clockIn && record.clockOut) {
                const [inH, inM] = record.clockIn.split(/[:.]/).map(Number);
                const [outH, outM] = record.clockOut.split(/[:.]/).map(Number);
                let diffInMinutes = (outH * 60 + outM) - (inH * 60 + inM);

                if (diffInMinutes < 0) diffInMinutes += 1440;
                if (record.breakStart && record.breakEnd) {
                    const [bInH, bInM] = record.breakStart.split(/[:.]/).map(Number);
                    const [bOutH, bOutM] = record.breakEnd.split(/[:.]/).map(Number);
                    const breakMinutes = (bOutH * 60 + bOutM) - (bInH * 60 + bInM);
                    diffInMinutes -= (breakMinutes + 1440) % 1440;
                }

                if (diffInMinutes > 0) {
                    const h = Math.floor(diffInMinutes / 60);
                    const m = diffInMinutes % 60;
                    duration = `${h}j ${m}m`;
                }
            }

            // Status Badge
            let statusBadge = '<span class="badge-status">Waiting</span>';
            if (String(record.status || '').toLowerCase() === 'ontime') {
                statusBadge = '<span class="badge-status success">Tepat Waktu</span>';
            } else if (String(record.status || '').toLowerCase() === 'terlambat' || String(record.status || '').toLowerCase() === 'late') {
                statusBadge = '<span class="badge-status warning">Terlambat</span>';
            }

            // Format date to local standard UI string
            const [y, m, d] = record.date.split('-');
            const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Ags', 'Sep', 'Okt', 'Nov', 'Des'];
            const dateStr = `${d} ${months[parseInt(m) - 1] || m} ${y}`;

            return `
                <tr>
                    <td>${dateStr}</td>
                    <td>${record.shift || '-'}</td>
                    <td>${record.clockIn || '--:--'}</td>
                    <td>${record.clockOut || '--:--'}</td>
                    <td>${duration}</td>
                    <td>${statusBadge}</td>
                </tr>
            `;
        }).join('');
    },

    initLiveClock() {
        // Clear existing interval
        if (this.liveClockInterval) {
            clearInterval(this.liveClockInterval);
        }

        const updateClock = () => {
            const clockEl = document.getElementById('live-clock');
            const dateEl = document.getElementById('live-date');

            if (clockEl) {
                clockEl.textContent = dateTime.getCurrentTime();
            }
            if (dateEl) {
                dateEl.textContent = dateTime.getCurrentDate();
            }
        };

        updateClock();
        this.liveClockInterval = setInterval(updateClock, 1000);
    },

    initButtons() {
        for (const action of Object.keys(this.actions)) {
            const button = document.getElementById('btn-' + action);
            if (button) button.onclick = () => {
                if (!this.canRecord(action)) return;
                if (API_BASE_URL && !auth.getCurrentUser()?.attendanceToken) {
                    toast.error('Login ulang untuk mengaktifkan penyimpanan bukti absensi.');
                    return;
                }
                router.navigate('face-recognition');
                window.faceRecognition.init(action);
            };
        }
    },

    actions: {
        'clock-in': ['clockIn', 'clocked-in', 'Clock In'],
        break: ['breakStart', 'on-break', 'Mulai istirahat'],
        'after-break': ['breakEnd', 'clocked-in', 'Selesai istirahat'],
        overtime: ['overtimeStart', null, 'Mulai lembur'],
        'clock-out': ['clockOut', 'completed', 'Clock Out']
    },

    canRecord(action) {
        const record = this.attendanceData;
        const rule = this.actions[action];
        if (!rule || !record.date || record.clockOut || record[rule[0]]) return false;
        if (action === 'clock-in') return this.currentState === 'waiting';
        return Boolean(record.clockIn && (action !== 'after-break' || record.breakStart));
    },

    async processWithVerification(action, verification) {
        if (!this.canRecord(action) || this.saving) return false;
        const [field, nextState, label] = this.actions[action];
        const time = dateTime.formatTime(new Date(verification.timestamp));
        const entry = {
            ...this.attendanceData,
            [field]: time,
            userId: auth.getCurrentUser()?.id || 'demo-user',
            attendanceEvent: action,
            attendanceToken: auth.getCurrentUser()?.attendanceToken,
            verification: { timestamp: verification.timestamp, location: verification.location, photo: verification.photo }
        };
        if (action === 'clock-in') entry.status = 'ontime';
        this.saving = true;
        try {
            const result = await api.saveAttendance(entry);
            if (!result?.success) throw new Error(result?.error || 'Absensi belum terkonfirmasi');
            if (API_BASE_URL && !result.evidenceSaved) throw new Error('Bukti absensi belum terkonfirmasi. Periksa riwayat absensi.');
            const { attendanceToken, attendanceEvent, verification: proof, ...record } = entry;
            this.attendanceData = { ...record, ...result.data };
            if (nextState) this.currentState = nextState;
            toast.success(label + ' tercatat pukul ' + time);
            return true;
        } finally {
            this.saving = false;
        }
    },

    updateUI() {
        // Update status ring
        const statusRing = document.querySelector('.status-ring');
        const statusText = document.querySelector('.status-text');
        const statusSubtext = document.querySelector('.status-subtext');

        if (statusRing) {
            statusRing.className = 'status-ring';

            switch (this.currentState) {
                case 'unavailable':
                case 'loading':
                    if (statusText) statusText.textContent = this.currentState === 'loading' ? 'Memuat absensi…' : 'Absensi belum tersedia';
                    if (statusSubtext) statusSubtext.textContent = '';
                    break;
                case 'libur':
                    statusRing.classList.add('waiting'); // Reuse waiting style or custom if desired
                    if (statusText) statusText.textContent = 'Hari Libur';
                    if (statusSubtext) statusSubtext.textContent = 'Anda tidak memiliki jadwal kerja hari ini.';
                    break;
                case 'waiting':
                    statusRing.classList.add('waiting');
                    if (statusText) statusText.textContent = 'Siap Clock In';
                    if (statusSubtext) statusSubtext.textContent = 'Tekan tombol di bawah untuk memulai';
                    break;
                case 'clocked-in':
                    statusRing.classList.add('active');
                    if (statusText) statusText.textContent = 'Sedang Bekerja';
                    if (statusSubtext) statusSubtext.textContent = 'Semangat bekerja!';
                    break;
                case 'on-break':
                    statusRing.classList.add('on-break');
                    if (statusText) statusText.textContent = 'Sedang Istirahat';
                    if (statusSubtext) statusSubtext.textContent = 'Nikmati waktu istirahat Anda';
                    break;
                case 'completed':
                    statusRing.classList.add('completed');
                    if (statusText) statusText.textContent = 'Selesai Bekerja';
                    if (statusSubtext) statusSubtext.textContent = 'Terima kasih atas kerja kerasnya!';
                    break;
            }
        }

        for (const [action, [field]] of Object.entries(this.actions)) {
            const button = document.getElementById('btn-' + action);
            if (!button) continue;
            button.disabled = !this.canRecord(action);
            button.classList.toggle('completed', Boolean(this.attendanceData[field]));
            const time = button.querySelector('.btn-time');
            if (time) time.textContent = this.attendanceData[field] || '--:--';
        }
    },

    renderTimeline() {
        const timeline = document.getElementById('attendance-timeline');
        if (!timeline) return;

        const items = timeline.querySelectorAll('.timeline-item');

        items.forEach(item => {
            const type = item.dataset.type;
            const timeEl = item.querySelector('.timeline-time');

            item.className = 'timeline-item pending';
            if (timeEl) timeEl.textContent = '--:--';

            switch (type) {
                case 'clock-in':
                    if (this.attendanceData.clockIn) {
                        item.classList.remove('pending');
                        item.classList.add('completed');
                        if (timeEl) timeEl.textContent = this.attendanceData.clockIn;
                    }
                    break;
                case 'break':
                    if (this.attendanceData.breakStart) {
                        item.classList.remove('pending');
                        item.classList.add('completed');
                        if (timeEl) timeEl.textContent = this.attendanceData.breakStart;
                    }
                    break;
                case 'after-break':
                    if (this.attendanceData.breakEnd) {
                        item.classList.remove('pending');
                        item.classList.add('completed');
                        if (timeEl) timeEl.textContent = this.attendanceData.breakEnd;
                    }
                    break;
                case 'clock-out':
                    if (this.attendanceData.clockOut) {
                        item.classList.remove('pending');
                        item.classList.add('completed');
                        if (timeEl) timeEl.textContent = this.attendanceData.clockOut;
                    }
                    break;
            }
        });

        // Set active state for current
        if (this.currentState === 'clocked-in' && !this.attendanceData.clockOut) {
            const activeItem = timeline.querySelector('.timeline-item.completed:last-child');
            if (activeItem && activeItem.nextElementSibling) {
                activeItem.nextElementSibling.classList.add('active');
            }
        } else if (this.currentState === 'on-break') {
            const breakItem = timeline.querySelector('[data-type="break"]');
            if (breakItem) {
                breakItem.classList.remove('completed');
                breakItem.classList.add('active');
            }
        }
    }
};

// Global init function
window.initAbsensi = () => {
    absensi.init();
};

window.absensi = absensi;
