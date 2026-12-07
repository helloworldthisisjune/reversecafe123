const payroll = {
    rows: [],
    month: null,

    init() {
        if (!auth.isAdmin()) {
            router.navigate('dashboard');
            return;
        }
        const month = this.element('month');
        month.value ||= dateTime.getLocalDate().slice(0, 7);
        month.onchange = () => this.reset();
        this.element('load').onclick = () => this.load();
        this.element('apply').onclick = () => this.apply();
        this.element('export').onclick = () => this.export();
        this.element('target').oninput = () => this.render();
    },

    element(key) { return document.getElementById('pay-' + key); },

    reset() {
        this.rows = [];
        this.month = null;
        this.element('import').value = '';
        this.element('status').textContent = '';
        this.render();
    },

    async load() {
        if (!auth.isAdmin()) return;
        this.reset();
        const month = this.element('month').value;
        if (!month) return;
        const button = this.element('load');
        button.disabled = true;
        this.element('status').textContent = 'Memuat data...';
        try {
            const results = await Promise.all([api.getEmployees(), api.getAllAttendance(), api.getAllLeaves(), api.getAllIzin()]);
            if (!results.every(r => r?.success && Array.isArray(r.data))) throw Error('Data belum lengkap.');
            if (!auth.isAdmin() || this.element('month').value !== month) return;
            const [employees, attendance, leaves, permissions] = results.map(r => r.data);
            const approved = [...leaves, ...permissions].filter(r => String(r.status).trim().toLowerCase() === 'approved');
            this.rows = employees.filter(e => String(e.department).trim().toLowerCase() === 'reverse cafe' || String(e.department).trim().toLowerCase() === 'reverse café').map(employee => {
                const match = r => String(r.userId) === String(employee.id);
                const present = new Set(attendance.filter(r => match(r) && r.clockIn && String(r.date).startsWith(month + '-')).map(r => String(r.date).slice(0, 10))).size;
                const reviewed = approved.filter(r => match(r) && String(r.startDate || r.date).slice(0, 7) <= month && String(r.endDate || r.date).slice(0, 7) >= month).length;
                return { id: String(employee.id), name: employee.name, present, reviewed, paid: 0, thp: '', extra: 0, carry: 0 };
            });
            this.month = month;
            this.element('status').textContent = this.rows.length ? 'Cek hari hadir dan pengajuan sebelum ekspor payroll.' : 'Departemen Reverse Cafe tidak ditemukan.';
            this.render();
        } catch (error) {
            this.element('status').textContent = error.message;
        } finally {
            button.disabled = false;
        }
    },

    apply() {
        if (!auth.isAdmin() || !this.month) return;
        const updates = [];
        for (const line of this.element('import').value.trim().split(/\r?\n/).filter(Boolean)) {
            const [id, ...raw] = line.split('\t').map(value => value.trim());
            const row = this.rows.find(item => item.id === id);
            const amounts = raw.map(value => /^-?(?:\d+|\d{1,3}(?:[.,]\d{3})+)$/.test(value) ? Number(value.replace(/[.,]/g, '')) : value === '' ? 0 : NaN);
            if (!row || !raw[0] || raw.length > 3 || amounts.some(value => !Number.isSafeInteger(value)) || amounts[0] < 0) {
                this.element('status').textContent = 'Periksa ID, THP, dan format nominal pada data yang ditempel.';
                return;
            }
            updates.push([row, amounts]);
        }
        for (const [row, [thp, extra = 0, carry = 0]] of updates) Object.assign(row, { thp, extra, carry });
        this.element('import').value = '';
        this.render();
    },

    calculate(row, target) {
        if (!Number.isInteger(target) || target < 1 || target > 31 || row.thp === '') return null;
        const base = Math.round(Number(row.thp) * Math.min(target, row.present + Number(row.paid)) / target);
        return { base, total: base + Number(row.extra) + Number(row.carry) };
    },

    render() {
        const tbody = this.element('rows');
        tbody.replaceChildren();
        const target = Number(this.element('target').value);
        const rupiah = new Intl.NumberFormat('id-ID');
        for (const row of this.rows) {
            const tr = tbody.insertRow();
            const print = value => { tr.insertCell().textContent = value; };
            for (const value of [row.name, row.id, row.present, row.reviewed]) print(value);
            const outputs = [];
            const renderTotals = () => {
                const result = this.calculate(row, target);
                outputs[0].textContent = result ? rupiah.format(result.base) : '—';
                outputs[1].textContent = result ? rupiah.format(result.total) : '—';
            };
            for (const key of ['paid', 'thp', 'base', 'extra', 'carry', 'total']) {
                const cell = tr.insertCell();
                if (key === 'base' || key === 'total') { outputs.push(cell); continue; }
                const input = document.createElement('input');
                input.type = 'number';
                input.step = '1';
                if (key === 'paid' || key === 'thp') input.min = '0';
                if (key === 'paid') input.max = '31';
                input.value = row[key];
                input.setAttribute('aria-label', key + ' ' + row.name);
                input.style.width = '7rem';
                input.oninput = () => {
                    row[key] = input.validity.valid && input.value !== '' ? Number(input.value) : key === 'thp' ? '' : 0;
                    renderTotals();
                };
                cell.append(input);
            }
            renderTotals();
        }
        this.element('export').disabled = !this.rows.length;
    },

    export() {
        if (!auth.isAdmin() || !this.month) return;
        const target = Number(this.element('target').value);
        const included = this.rows.filter(row => row.thp !== '');
        if (!included.length || included.some(row => !this.calculate(row, target))) {
            this.element('status').textContent = 'Isi THP dan target hari yang valid sebelum ekspor.';
            return;
        }
        const values = [['Periode','ID','Nama','Target hari','Hadir','Hari dibayar tambahan','THP','Gaji prorata','OT / Koreksi','Carry-over','Total']];
        for (const row of included) {
            const { base, total } = this.calculate(row, target);
            values.push([this.month, row.id, row.name, target, row.present, row.paid, row.thp, base, row.extra, row.carry, total]);
        }
        const csv = values.map(row => row.map(value => '"' + String(typeof value === 'string' && /^[=+@\-\t\r]/.test(value) ? "'" + value : value).replaceAll('"','""') + '"').join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'Payroll-Reverse-' + this.month + '.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.element('status').textContent = 'Diekspor ' + included.length + ' karyawan dengan THP terisi.';
    }
};
window.payroll = payroll;
