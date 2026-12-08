const payroll = {
    rows: [],
    salaries: null,
    salaryKey: null,
    month: null,

    init() {
        if (!auth.isAdmin()) {
            router.navigate('dashboard');
            return;
        }
        const month = this.element('month');
        month.value ||= dateTime.getLocalDate().slice(0, 7);
        month.onchange = () => this.reset();
        this.element('vault').onclick = () => this.salaries ? this.lock() : this.openSalary();
        this.updateVaultButton();
        this.element('load').onclick = () => this.load();
        this.element('apply').onclick = () => this.apply();
        this.element('export').onclick = () => this.export();
        this.element('target').oninput = () => this.render();
    },


    updateVaultButton() {
        this.element('vault').textContent = this.salaries ? 'Kunci master THP' : 'Buka master THP';
    },

    lock() {
        this.salaries = null;
        this.salaryKey = null;
        document.getElementById('salary-vault-dialog')?.close();
        this.reset();
        this.updateVaultButton();
    },

    async deriveSalaryKey(password, salt) {
        const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
            material, { name: 'AES-GCM', length: 256 }, false, ['encrypt','decrypt']);
    },

    openSalary(employee) {
        if (!auth.isAdmin()) return;
        document.getElementById('salary-vault-dialog')?.close();
        const dialog = document.createElement('dialog');
        dialog.id = 'salary-vault-dialog';
        dialog.className = 'modal-container record-detail';
        const form = document.createElement('form');
        const title = document.createElement('h3');
        title.textContent = employee ? 'THP · ' + employee.name : 'Master THP';
        const help = document.createElement('p');
        const field = document.createElement('input');
        const status = document.createElement('p');
        status.setAttribute('role', 'status');
        const save = document.createElement('button');
        save.className = 'btn-primary';
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'btn-secondary';
        close.textContent = 'Tutup';
        close.onclick = () => dialog.close();
        const show = () => {
            field.value = '';
            const unlocked = Boolean(this.salaries);
            field.type = unlocked ? 'number' : 'password';
            field.min = '0';
            field.step = '1';
            field.minLength = 12;
            field.required = true;
            field.autocomplete = 'off';
            field.setAttribute('aria-label', unlocked ? 'THP bulanan dalam rupiah' : 'Frasa sandi master THP');
            if (unlocked) field.value = this.salaries[String(employee?.id)] ?? '';
            help.textContent = unlocked ? 'THP bulanan dalam rupiah. Berlaku sebagai nilai awal pada rekap gaji.'
                : 'Tersimpan terenkripsi di browser ini. Gunakan frasa sandi minimal 12 karakter untuk membuat atau membuka master THP.';
            save.textContent = unlocked ? 'Simpan THP' : 'Buka master THP';
        };
        form.append(title, help, field, status, save, close);
        dialog.append(form);
        dialog.addEventListener('close', () => dialog.remove(), { once:true });
        document.body.append(dialog);
        show();
        dialog.showModal();
        form.onsubmit = async event => {
            event.preventDefault();
            if (!auth.isAdmin() || save.disabled) return;
            const admin = String(auth.getCurrentUser()?.id);
            const storeKey = 'reverse-payroll-master:' + admin;
            save.disabled = true;
            status.textContent = '';
            try {
                if (!this.salaries) {
                    const saved = JSON.parse(localStorage.getItem(storeKey) || 'null');
                    const salt = saved ? Uint8Array.from(saved.salt) : crypto.getRandomValues(new Uint8Array(16));
                    const key = await this.deriveSalaryKey(field.value, salt);
                    const data = saved ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
                        { name:'AES-GCM', iv:Uint8Array.from(saved.iv) }, key, Uint8Array.from(saved.data)))) : {};
                    if (!dialog.open || !auth.isAdmin() || String(auth.getCurrentUser()?.id) !== admin) return;
                    this.salaries = data;
                    this.salaryKey = key;
                    this.salarySalt = salt;
                    this.updateVaultButton();
                    for (const row of this.rows) if (row.thp === '') row.thp = data[row.id] ?? '';
                    this.render();
                    if (employee) show(); else dialog.close();
                } else if (employee) {
                    const amount = Number(field.value);
                    if (!Number.isSafeInteger(amount) || amount < 0) throw Error();
                    const data = { ...this.salaries, [String(employee.id)]: amount };
                    const iv = crypto.getRandomValues(new Uint8Array(12));
                    const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, this.salaryKey, new TextEncoder().encode(JSON.stringify(data)));
                    if (!dialog.open || !auth.isAdmin() || String(auth.getCurrentUser()?.id) !== admin) return;
                    localStorage.setItem(storeKey, JSON.stringify({ salt:[...this.salarySalt], iv:[...iv], data:[...new Uint8Array(encrypted)] }));
                    this.salaries = data;
                    const row = this.rows.find(item => item.id === String(employee.id));
                    if (row) row.thp = amount;
                    this.render();
                    toast.success('THP karyawan tersimpan di browser ini.');
                    dialog.close();
                }
            } catch {
                status.textContent = 'Master THP belum bisa dibuka atau disimpan. Periksa frasa sandi dan penyimpanan browser.';
            } finally {
                save.disabled = false;
            }
        };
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
            const token = auth.payrollToken;
            const [master, ...results] = await Promise.all([
                token ? api.request('getPayrollMaster', { payrollToken: token }) : null,
                api.getEmployees(), api.getAllAttendance(), api.getAllLeaves(), api.getAllIzin()
            ]);
            if (token && (!master?.success || !Array.isArray(master.data))) {
                throw Error('Master THP Google Sheets belum berhasil dimuat. Masuk ulang sebagai admin.');
            }
            const sheetSalaries = new Map(master?.data.map(row => [String(row.id), row.thp]) || []);
            if (!results.every(r => r?.success && Array.isArray(r.data))) throw Error('Data belum lengkap.');
            if (!auth.isAdmin() || auth.payrollToken !== token || this.element('month').value !== month) return;
            const [employees, attendance, leaves, permissions] = results.map(r => r.data);
            const approved = [...leaves, ...permissions].filter(r => String(r.status).trim().toLowerCase() === 'approved');
            this.rows = employees.filter(e => String(e.department).trim().toLowerCase() === 'reverse cafe' || String(e.department).trim().toLowerCase() === 'reverse café').map(employee => {
                const match = r => String(r.userId) === String(employee.id);
                const present = new Set(attendance.filter(r => match(r) && r.clockIn && String(r.date).startsWith(month + '-')).map(r => String(r.date).slice(0, 10))).size;
                const reviewed = approved.filter(r => match(r) && String(r.startDate || r.date).slice(0, 7) <= month && String(r.endDate || r.date).slice(0, 7) >= month).length;
                return { id: String(employee.id), name: employee.name, present, reviewed, paid: 0, thp: sheetSalaries.get(String(employee.id)) ?? this.salaries?.[String(employee.id)] ?? '', extra: 0, carry: 0 };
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
