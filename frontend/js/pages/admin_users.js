// Admin: mengelola akun PIC dan Operator.
import { api, state } from '../api.js';
import { h, icon, toast, confirmDialog, formModal, field, clear, empty, fmtDateTime } from '../ui.js';

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Manajemen Akun' }]);
  const box = h('div');
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Manajemen Akun' }),
      h('div', { class: 'sub', text: 'Admin mengelola akun PIC dan Operator. Akun Admin tidak dibuat dari menu ini.' })),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => userForm() }, icon('plus'), 'Tambah Akun'))),
    h('section', { class: 'card' }, box));

  async function load() { draw((await api.get('/api/users')).users); }

  async function userForm(u) {
    const roleSelect = h('select', { name: 'role' },
      h('option', { value: 'pic', text: 'PIC' }),
      h('option', { value: 'operator', text: 'Operator' }));
    roleSelect.value = u?.role || 'pic';

    formModal({
      title: u ? `Edit Akun — ${u.username}` : 'Tambah Akun',
      build: (f) => {
        f.append(h('div', { class: 'form-grid form-stack' },
          !u && field('Username', h('input', { type: 'text', name: 'username', maxlength: 40, autocomplete: 'off' }),
            { name: 'username', hint: '3–40 karakter: huruf, angka, titik, garis bawah, strip.' }),
          u
            ? h('div', { class: 'field' }, h('label', { text: 'Peran' }),
              h('span', { class: `badge ${u.role === 'pic' ? 'b-gray' : 'b-orange'}`, text: u.role_label }))
            : field('Peran', roleSelect, { name: 'role' }),
          h('div', { class: 'full' }, field('Nama lengkap',
            h('input', { type: 'text', name: 'full_name', maxlength: 100, value: u?.full_name || '' }),
            { name: 'full_name' })),
          field(u ? 'Reset password (opsional)' : 'Password',
            h('input', { type: 'password', name: 'password', autocomplete: 'new-password' }),
            { name: 'password', hint: 'Minimal 8 karakter.' }),
          u && h('label', { class: 'check' },
            h('input', { type: 'checkbox', name: 'is_active', checked: !!u.is_active }), 'Akun aktif')));
      },
      submit: async (f, m) => {
        const role = u?.role || f.role.value;
        if (u) {
          await api.put(`/api/users/${u.id}`, {
            full_name: f.full_name.value,
            is_active: f.is_active.checked,
            password: f.password.value || undefined,
          });
        } else {
          await api.post('/api/users', {
            username: f.username.value,
            full_name: f.full_name.value,
            password: f.password.value,
            role,
          });
        }
        m.close(); toast('Akun disimpan.'); await load();
      },
    });
  }

  async function del(u) {
    const ok = await confirmDialog({ title: 'Hapus Akun',
      message: `Hapus akun "${u.full_name}" (${u.username})? Penugasan kegiatan akan dilepas; dokumen yang pernah diunggah tetap tersimpan.` });
    if (!ok) return;
    try { await api.del(`/api/users/${u.id}`); toast('Akun dihapus.'); await load(); } catch (e) { toast(e.message, 'err'); }
  }

  function draw(users) {
    clear(box);
    if (!users.length) { box.append(empty('Belum ada akun', null, 'users')); return; }
    box.append(h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null,
        ['Nama', 'Username', 'Peran', 'Kegiatan', 'Status'].map((t) => h('th', { text: t })),
        h('th', { class: 'c', text: 'Aksi' }))),
      h('tbody', null, users.map((u) => h('tr', null,
        h('td', null, h('b', { text: u.full_name })), h('td', { text: u.username }),
        h('td', null, h('span', { class: `badge ${u.role === 'admin' ? 'b-blue' : u.role === 'operator' ? 'b-orange' : 'b-gray'}`,
          text: u.role_label })),
        h('td', { text: u.role === 'admin' ? '—' : u.role === 'operator' ? 'Semua kegiatan' : u.activity_count }),
        h('td', null, h('span', { class: `badge ${u.is_active ? 'b-green' : 'b-red'}`, text: u.is_active ? 'Aktif' : 'Nonaktif' })),
        h('td', { class: 'c nowrap' }, u.role === 'admin'
          ? h('span', { class: 'muted small', text: u.id === state.user.id ? 'Akun Anda' : '' })
          : [
            h('button', { class: 'btn ghost sm icon', title: 'Edit', 'aria-label': 'Edit', onclick: () => userForm(u) }, icon('edit')), ' ',
            h('button', { class: 'btn danger-o sm icon', title: 'Hapus', 'aria-label': 'Hapus', onclick: () => del(u) }, icon('trash')),
          ])))))));
  }
  await load();
}
