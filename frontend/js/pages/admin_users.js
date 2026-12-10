// Admin: mengelola akun Operator dan daftar PIC.
import { api, state } from '../api.js';
import { h, icon, toast, confirmDialog, formModal, field, clear, empty } from '../ui.js';

export async function render(ctx) {
  ctx.setCrumbs([{ text: 'Home', href: '#/home' }, { text: 'Manajemen Akun dan PIC' }]);
  const userBox = h('div');
  const picBox = h('div');
  ctx.content.append(
    h('div', { class: 'page-head' }, h('div', null, h('h1', { text: 'Manajemen Akun dan PIC' }),
      h('div', { class: 'sub', text: 'PIC adalah data kontak, bukan akun login. Akun Admin tidak dikelola di halaman ini.' })),
      h('div', { class: 'actions' }, h('button', { class: 'btn', onclick: () => userForm() }, icon('plus'), 'Tambah Operator'))),
    h('section', { class: 'card' }, h('div', { class: 'card-h' }, h('h2', { text: 'Akun Admin dan Operator' }), userBox)),
    h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('h2', { text: 'Daftar PIC' }),
        h('button', { class: 'btn sm', onclick: () => picForm() }, icon('plus'), 'Tambah PIC')),
      picBox));

  async function load() {
    const [users, contacts] = await Promise.all([
      api.get('/api/users'), api.get('/api/pic-contacts'),
    ]);
    draw(users.users, contacts.pic_contacts);
  }

  async function userForm(user) {
    formModal({
      title: user ? `Edit Operator — ${user.username}` : 'Tambah Operator',
      build: (form) => {
        form.append(h('div', { class: 'form-grid form-stack' },
          !user && field('Username', h('input', { type: 'text', name: 'username', maxlength: 40, autocomplete: 'off' }),
            { name: 'username', hint: '3–40 karakter: huruf, angka, titik, garis bawah, strip.' }),
          h('div', { class: 'field' }, h('label', { text: 'Peran' }),
            h('span', { class: 'badge b-orange', text: 'Operator' })),
          h('div', { class: 'full' }, field('Nama lengkap',
            h('input', { type: 'text', name: 'full_name', maxlength: 100, value: user?.full_name || '' }),
            { name: 'full_name' })),
          field(user ? 'Reset password (opsional)' : 'Password',
            h('input', { type: 'password', name: 'password', autocomplete: 'new-password' }),
            { name: 'password', hint: 'Minimal 8 karakter.' }),
          user && h('label', { class: 'check' },
            h('input', { type: 'checkbox', name: 'is_active', checked: !!user.is_active }), 'Akun aktif')));
      },
      submit: async (form, modal) => {
        if (user) {
          await api.put(`/api/users/${user.id}`, {
            full_name: form.full_name.value,
            is_active: form.is_active.checked,
            password: form.password.value || undefined,
          });
        } else {
          await api.post('/api/users', {
            username: form.username.value,
            full_name: form.full_name.value,
            password: form.password.value,
            role: 'operator',
          });
        }
        modal.close(); toast('Akun Operator disimpan.'); await load();
      },
    });
  }

  async function picForm(pic) {
    formModal({
      title: pic ? `Edit PIC — ${pic.full_name}` : 'Tambah PIC',
      build: (form) => form.append(h('div', { class: 'form-grid form-stack' },
        field('Nama PIC', h('input', { type: 'text', name: 'full_name', maxlength: 100, value: pic?.full_name || '' }),
          { name: 'full_name' }),
        pic && h('label', { class: 'check' },
          h('input', { type: 'checkbox', name: 'is_active', checked: !!pic.is_active }), 'PIC aktif'))),
      submit: async (form, modal) => {
        const data = { full_name: form.full_name.value };
        if (pic) data.is_active = form.is_active.checked;
        if (pic) await api.put(`/api/pic-contacts/${pic.id}`, data);
        else await api.post('/api/pic-contacts', data);
        modal.close(); toast('Data PIC disimpan.'); await load();
      },
    });
  }

  async function delUser(user) {
    const ok = await confirmDialog({ title: 'Hapus Akun Operator',
      message: `Hapus akun "${user.full_name}" (${user.username})? Riwayat aktivitas sebelumnya tetap tersimpan di log Admin.` });
    if (!ok) return;
    try { await api.del(`/api/users/${user.id}`); toast('Akun Operator dihapus.'); await load(); }
    catch (error) { toast(error.message, 'err'); }
  }

  async function delPic(pic) {
    const ok = await confirmDialog({ title: 'Hapus PIC', message: `Hapus PIC "${pic.full_name}"?` });
    if (!ok) return;
    try { await api.del(`/api/pic-contacts/${pic.id}`); toast('PIC dihapus.'); await load(); }
    catch (error) { toast(error.message, 'err'); }
  }

  function draw(users, contacts) {
    clear(userBox);
    if (!users.length) userBox.append(empty('Belum ada akun Operator'));
    else userBox.append(h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null,
        ['Nama', 'Username', 'Peran', 'Kegiatan Dibuat', 'Status'].map((label) => h('th', { text: label })),
        h('th', { class: 'c', text: 'Aksi' }))),
      h('tbody', null, users.map((user) => h('tr', null,
        h('td', null, h('b', { text: user.full_name })), h('td', { text: user.username }),
        h('td', null, h('span', { class: `badge ${user.role === 'admin' ? 'b-blue' : 'b-orange'}`,
          text: user.role_label })),
        h('td', { text: user.activity_count }),
        h('td', null, h('span', { class: `badge ${user.is_active ? 'b-green' : 'b-red'}`,
          text: user.is_active ? 'Aktif' : 'Nonaktif' })),
        h('td', { class: 'c nowrap' }, user.role === 'admin'
          ? h('span', { class: 'muted small', text: user.id === state.user.id ? 'Akun Anda' : '' })
          : [
            h('button', { class: 'btn ghost sm icon', title: 'Edit', 'aria-label': 'Edit',
              onclick: () => userForm(user) }, icon('edit')), ' ',
            h('button', { class: 'btn danger-o sm icon', title: 'Hapus', 'aria-label': 'Hapus',
              onclick: () => delUser(user) }, icon('trash')),
          ])))))));

    clear(picBox);
    if (!contacts.length) picBox.append(empty('Belum ada PIC', 'Tambahkan nama PIC untuk mengaitkannya dengan kegiatan.'));
    else picBox.append(h('div', { class: 'table-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, ['Nama PIC', 'Status'].map((label) => h('th', { text: label })),
        h('th', { class: 'c', text: 'Aksi' }))),
      h('tbody', null, contacts.map((pic) => h('tr', null,
        h('td', { text: pic.full_name }),
        h('td', null, h('span', { class: `badge ${pic.is_active ? 'b-green' : 'b-red'}`,
          text: pic.is_active ? 'Aktif' : 'Nonaktif' })),
        h('td', { class: 'c nowrap' },
          h('button', { class: 'btn ghost sm icon', title: 'Edit', 'aria-label': 'Edit',
            onclick: () => picForm(pic) }, icon('edit')), ' ',
          h('button', { class: 'btn danger-o sm icon', title: 'Hapus', 'aria-label': 'Hapus',
            onclick: () => delPic(pic) }, icon('trash')))))))));
  }
  await load();
}
