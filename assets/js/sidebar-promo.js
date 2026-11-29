/* =====================================================================
   DIALOGIKA SIDEBAR PROMO — web component <dialogika-promo>
   ---------------------------------------------------------------------
   Satu tempat untuk mengatur kartu promo di kolom kanan (sidebar)
   semua halaman detail artikel blog.

   Cara mengubah promo terbaru:
   Cukup edit objek PROMO_CONFIG di bawah ini, lalu simpan file ini.
   Semua halaman artikel otomatis ikut berubah.
   ===================================================================== */
(function () {
  "use strict";

  var PROMO_CONFIG = {
    badge: "Kelas Offline",
    location: "Yogyakarta & Bintaro",
    title: "Kuasai Panggung Nyata di First Class Public Speaking",
    description:
      "Latihan langsung bersama mentor Dialogika untuk melatih cara bicara, intonasi, jeda, dan kepercayaan diri saat tampil.",
    primaryBtn: {
      label: "Daftar / Konsultasi",
      href: "https://wa.me/6285162992597"
    },
    secondaryBtn: {
      label: "Lihat Detail Program",
      href: "https://www.dialogika.co/program/first-class.html"
    }
  };

  var WA_SVG =
    '<svg class="w-5 h-5 fill-current text-white shrink-0" viewBox="0 0 24 24" aria-hidden="true">' +
    '<path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2m.01 1.67c2.2 0 4.26.86 5.82 2.42a8.2 8.2 0 0 1 2.41 5.83c0 4.54-3.7 8.23-8.24 8.23-1.48 0-2.93-.39-4.19-1.15l-.3-.17-3.12.82.83-3.04-.2-.32a8.19 8.19 0 0 1-1.26-4.38c.01-4.54 3.7-8.24 8.25-8.24M9.11 7.39c-.17 0-.43.07-.66.31-.23.25-.87.85-.87 2.07s.89 2.39 1.01 2.56c.13.17 1.74 2.64 4.19 3.7.59.25 1.04.4 1.4.51.59.19 1.13.17 1.56.1.48-.07 1.48-.61 1.69-1.19.2-.59.2-1.09.14-1.19-.06-.1-.21-.16-.44-.27-.23-.12-1.37-.68-1.58-.76-.21-.07-.36-.11-.51.13-.15.23-.58.74-.71.89-.13.14-.26.16-.48.05-.23-.12-.96-.36-1.84-1.14-.68-.6-1.14-1.35-1.27-1.58-.13-.22-.01-.35.1-.46.11-.1.24-.27.36-.41.12-.14.16-.25.24-.4.08-.15.04-.29-.02-.4-.06-.11-.51-1.23-.7-1.68-.18-.45-.37-.39-.51-.39h-.44c-.15 0-.39.06-.6.29"/>' +
    "</svg>";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderPromo(cfg) {
    var secondaryHtml = "";
    if (cfg.secondaryBtn && cfg.secondaryBtn.label && cfg.secondaryBtn.href) {
      secondaryHtml =
        '<a class="w-full text-center px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-heading text-[14px] font-semibold text-white transition-colors" href="' +
        esc(cfg.secondaryBtn.href) +
        '">' +
        esc(cfg.secondaryBtn.label) +
        "</a>";
    }

    return (
      '<div class="relative bg-gradient-to-br from-brand to-royal-blue-hover text-on-primary p-space-md rounded-2xl shadow-md overflow-hidden">' +
        '<div class="flex items-center justify-between gap-2 mb-3">' +
          '<span class="px-2.5 py-0.5 rounded-full bg-accent-yellow text-on-surface font-label-pill text-[11px] font-bold uppercase tracking-wider">' +
            esc(cfg.badge) +
          "</span>" +
          '<span class="text-inverse-primary text-xs font-semibold">' +
            esc(cfg.location) +
          "</span>" +
        "</div>" +
        '<h3 class="font-heading text-headline-md font-bold text-white mb-2">' +
          esc(cfg.title) +
        "</h3>" +
        '<p class="font-body-small text-body-small text-on-primary-container mb-space-md">' +
          esc(cfg.description) +
        "</p>" +
        '<div class="flex flex-col gap-2">' +
          '<a class="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-whatsapp text-white font-heading text-headline-sm font-bold shadow-md transition-all hover:scale-[1.02]" href="' +
            esc(cfg.primaryBtn.href) +
            '" target="_blank" rel="noopener noreferrer">' +
            WA_SVG +
            "<span>" + esc(cfg.primaryBtn.label) + "</span>" +
          "</a>" +
          secondaryHtml +
        "</div>" +
      "</div>"
    );
  }

  if (!window.customElements) return;
  if (!customElements.get("dialogika-promo")) {
    class DialogikaPromo extends HTMLElement {
      connectedCallback() {
        this.style.display = "block";
        if (!this.dataset.rendered) {
          this.innerHTML = renderPromo(PROMO_CONFIG);
          this.dataset.rendered = "1";
        }
      }
    }
    customElements.define("dialogika-promo", DialogikaPromo);
  }
})();
