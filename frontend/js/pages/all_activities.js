import { api } from "../api.js";
import { h, icon, fmtDateRange, indicator, empty } from "../ui.js";

export async function render(ctx) {
  ctx.setCrumbs([
    { text: "Home", href: "#/home" },
    { text: "Seluruh Kegiatan" },
  ]);
  const { activities } = await api.get("/api/activities?all=1");
  const filters = {
    q: "",
    date_from: "",
    date_to: "",
    category_id: "",
    pic_id: "",
    status: "",
  };
  const pageSize = 50;
  let currentPage = 1;
  const tableBox = h("div", { class: "table-wrap" });
  const pagination = h("div", { class: "pagination hidden" });
  function setFilter(name, value) {
    filters[name] = value;
    currentPage = 1;
    draw();
  }

  const search = h("input", {
    type: "text",
    placeholder: "Nama, lokasi, kategori, atau kode",
    maxlength: 100,
    "aria-label": "Cari kegiatan",
    oninput: (e) => setFilter("q", e.target.value),
  });
  const dateFrom = h("input", {
    type: "date",
    "aria-label": "Tanggal dari",
    onchange: (e) => setFilter("date_from", e.target.value),
  });
  const dateTo = h("input", {
    type: "date",
    "aria-label": "Tanggal sampai",
    onchange: (e) => setFilter("date_to", e.target.value),
  });
  const categoryOptions = new Map(
    activities.map((activity) => [
      activity.category_id,
      activity.category_name,
    ]),
  );
  const picOptions = new Map();
  activities.forEach((activity) =>
    activity.pics.forEach((pic) => picOptions.set(pic.id, pic.name)),
  );
  const collator = new Intl.Collator("id");
  const categorySelect = h(
    "select",
    {
      "aria-label": "Filter kategori",
      onchange: (e) => setFilter("category_id", e.target.value),
    },
    h("option", { value: "", text: "Semua kategori" }),
    [...categoryOptions]
      .sort((a, b) => collator.compare(a[1], b[1]))
      .map(([id, name]) => h("option", { value: id, text: name })),
  );
  const picSelect = h(
    "select",
    {
      "aria-label": "Filter PIC",
      onchange: (e) => setFilter("pic_id", e.target.value),
    },
    h("option", { value: "", text: "Semua PIC" }),
    [...picOptions]
      .sort((a, b) => collator.compare(a[1], b[1]))
      .map(([id, name]) => h("option", { value: id, text: name })),
  );
  const statusSelect = h(
    "select",
    {
      "aria-label": "Filter status dokumen",
      onchange: (e) => setFilter("status", e.target.value),
    },
    [
      ["", "Semua status"],
      ["lengkap", "Lengkap"],
      ["proses", "Sebagian diunggah"],
      ["belum", "Belum ada"],
    ].map(([value, label]) => h("option", { value, text: label })),
  );

  function draw() {
    const query = filters.q.trim().toLocaleLowerCase("id");
    const rows = activities.filter((activity) => {
      const categoryMatches =
        !filters.category_id ||
        String(activity.category_id) === filters.category_id;
      const picMatches =
        !filters.pic_id ||
        activity.pics.some((pic) => String(pic.id) === filters.pic_id);
      const statusMatches =
        !filters.status || activity.progress.status === filters.status;
      const dateMatches =
        (!filters.date_from ||
          (activity.activity_end_date || activity.activity_date) >=
            filters.date_from) &&
        (!filters.date_to || activity.activity_date <= filters.date_to);
      const searchable = [
        activity.name,
        activity.location,
        activity.code,
        activity.category_name,
        activity.subcategory_name,
        ...activity.pics.map((pic) => pic.name),
      ]
        .join(" ")
        .toLocaleLowerCase("id");
      return (
        categoryMatches &&
        picMatches &&
        statusMatches &&
        dateMatches &&
        (!query || searchable.includes(query))
      );
    });

    tableBox.replaceChildren();
    pagination.replaceChildren();
    if (!rows.length) {
      const filtered = Object.values(filters).some(Boolean);
      tableBox.append(
        empty(
          filtered
            ? "Tidak ada kegiatan yang sesuai filter"
            : "Belum ada kegiatan",
          filtered
            ? "Ubah atau reset filter untuk melihat kegiatan lain."
            : "Kegiatan yang tersedia akan muncul di sini.",
        ),
      );
      pagination.classList.add("hidden");
      return;
    }

    const pageCount = Math.ceil(rows.length / pageSize);
    currentPage = Math.min(currentPage, pageCount);
    const start = (currentPage - 1) * pageSize;
    const pageRows = rows.slice(start, start + pageSize);
    pagination.classList.toggle("hidden", pageCount <= 1);
    if (pageCount > 1) {
      pagination.append(
        h("span", {
          class: "muted small",
          text: `Menampilkan ${start + 1}–${Math.min(start + pageSize, rows.length)} dari ${rows.length} kegiatan`,
        }),
        h(
          "div",
          { class: "pagination-actions" },
          h(
            "button",
            {
              class: "btn ghost sm",
              type: "button",
              disabled: currentPage === 1,
              onclick: () => {
                currentPage--;
                draw();
              },
            },
            "Sebelumnya",
          ),
          h("span", {
            class: "muted small",
            text: `Halaman ${currentPage} dari ${pageCount}`,
          }),
          h(
            "button",
            {
              class: "btn ghost sm",
              type: "button",
              disabled: currentPage === pageCount,
              onclick: () => {
                currentPage++;
                draw();
              },
            },
            "Berikutnya",
          ),
        ),
      );
    }

    tableBox.append(
      h(
        "table",
        { class: "tbl all-activities-tbl" },
        h(
          "thead",
          null,
          h(
            "tr",
            null,
            [
              ["Nama Kegiatan", ""],
              ["Tanggal", ""],
              ["Kategori", ""],
              ["Subkategori", ""],
              ["Lokasi", ""],
              ["PIC", ""],
              ["Hasil", "c"],
              ["Status Dokumen", "c"],
            ].map(([label, cls]) => h("th", { class: cls, text: label })),
          ),
        ),
        h(
          "tbody",
          null,
          pageRows.map((activity) =>
            h(
              "tr",
              null,
              h(
                "td",
                { class: "name" },
                h(
                  "b",
                  null,
                  h("a", {
                    href: `#/kegiatan/${activity.id}`,
                    text: activity.name,
                  }),
                ),
                h("span", { class: "m", text: activity.code }),
              ),
              h("td", {
                class: "nowrap",
                text: fmtDateRange(
                  activity.activity_date,
                  activity.activity_end_date,
                ),
              }),
              h("td", { text: activity.category_name }),
              h("td", { text: activity.subcategory_name }),
              h("td", { text: activity.location || "—" }),
              h("td", {
                text: activity.pics.map((pic) => pic.name).join(", ") || "—",
              }),
              h(
                "td",
                { class: "c" },
                activity.merged_available
                  ? h(
                      "a",
                      {
                        class: "round green",
                        href: `/api/activities/${activity.id}/merged`,
                        title: "Unduh PDF gabungan",
                        "aria-label": "Unduh PDF gabungan",
                      },
                      icon("download"),
                    )
                  : h(
                      "span",
                      {
                        class: "round ghost",
                        title: "PDF gabungan tersedia setelah dokumen lengkap",
                      },
                      icon("download"),
                    ),
              ),
              h("td", { class: "c" }, indicator(activity.progress)),
            ),
          ),
        ),
      ),
    );
  }

  function resetFilters() {
    filters.q = "";
    filters.date_from = "";
    filters.date_to = "";
    filters.category_id = "";
    filters.pic_id = "";
    filters.status = "";
    currentPage = 1;
    search.value = "";
    dateFrom.value = "";
    dateTo.value = "";
    categorySelect.value = "";
    picSelect.value = "";
    statusSelect.value = "";
    draw();
  }

  ctx.content.append(
    h(
      "div",
      { class: "page-head" },
      h(
        "div",
        null,
        h("h1", { text: "Seluruh Kegiatan" }),
        h("div", {
          class: "sub",
          text: "Cari dan pantau kegiatan serta kelengkapan dokumennya. Klik nama kegiatan untuk membuka detail dan unggah dokumen.",
        }),
      ),
    ),
    h(
      "section",
      { class: "card" },
      h(
        "div",
        { class: "toolbar" },
        h(
          "div",
          { class: "f" },
          h("label", { text: "Cari kegiatan" }),
          h("div", { class: "search" }, icon("search"), search),
        ),
        h(
          "div",
          { class: "f" },
          h("label", { text: "Tanggal dari" }),
          dateFrom,
        ),
        h(
          "div",
          { class: "f" },
          h("label", { text: "Tanggal sampai" }),
          dateTo,
        ),
        h(
          "div",
          { class: "f" },
          h("label", { text: "Kategori" }),
          categorySelect,
        ),
        h("div", { class: "f" }, h("label", { text: "PIC" }), picSelect),
        h(
          "div",
          { class: "f" },
          h("label", { text: "Status dokumen" }),
          statusSelect,
        ),
        h(
          "button",
          { class: "btn ghost sm", type: "button", onclick: resetFilters },
          icon("refresh"),
          "Reset",
        ),
        h("div", { class: "spacer" }),
      ),
      tableBox,
      pagination,
    ),
  );

  draw();
}
