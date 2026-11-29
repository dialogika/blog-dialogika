/**
 * Dialogika — Integrasi Firebase untuk Halaman Detail Artikel
 * ===========================================================
 * Dipakai bersama oleh article-new.js dan article-v2.js untuk:
 *   1. Foto profil penulis dari koleksi `author_profiles`
 *   2. Clap/apresiasi tersimpan di `article_claps/{slug}`
 *   3. Newsletter tersimpan di `newsletter_subscribers`
 */
(function () {
  "use strict";

  var scriptEl = document.currentScript;
  var BASE_JS = scriptEl && scriptEl.src ? scriptEl.src.replace(/[^/]+$/, "") : "../assets/js/";
  var loadPromise = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (existing.getAttribute("data-loaded") === "1") return resolve();
        existing.addEventListener("load", function () { resolve(); });
        existing.addEventListener("error", function () { reject(new Error("Gagal memuat " + src)); });
        return;
      }
      var el = document.createElement("script");
      el.src = src;
      el.async = false;
      el.onload = function () {
        el.setAttribute("data-loaded", "1");
        resolve();
      };
      el.onerror = function () {
        reject(new Error("Gagal memuat " + src));
      };
      document.head.appendChild(el);
    });
  }

  function ensureBlogDB() {
    if (window.BlogDB) return Promise.resolve(window.BlogDB);
    if (loadPromise) return loadPromise;

    var chain = Promise.resolve();
    if (!window.DIALOGIKA_FIREBASE_CONFIG) {
      chain = chain.then(function () {
        return loadScript(BASE_JS + "firebase-config.js");
      });
    }
    chain = chain.then(function () {
      if (window.BlogDB) return window.BlogDB;
      return loadScript(BASE_JS + "firebase-client.js").then(function () {
        return window.BlogDB;
      });
    });

    loadPromise = chain;
    return loadPromise;
  }

  function initAuthorPhoto(db, authorName, avatarSelector) {
    if (!db || !db.isConfigured() || !authorName) return;
    var avatars = document.querySelectorAll(avatarSelector);
    if (!avatars.length) return;

    db.getAuthorByName(authorName)
      .then(function (author) {
        if (!author || !author.photoURL) return;
        avatars.forEach(function (el) {
          var fallbackText = el.textContent;
          var img = document.createElement("img");
          img.src = author.photoURL;
          img.alt = author.name || authorName;
          img.className = "w-full h-full object-cover rounded-full";
          img.loading = "lazy";
          img.onerror = function () {
            el.textContent = fallbackText;
          };
          el.classList.add("overflow-hidden");
          el.textContent = "";
          el.appendChild(img);
        });
      })
      .catch(function () {});
  }

  function initClap(dbPromise, opts) {
    var slug = opts.slug;
    var maxClaps = opts.maxClaps || 50;
    var toggleMode = Boolean(opts.toggleMode);
    var btns = document.querySelectorAll(opts.clapBtnSelector);
    if (!btns.length) return;

    var key = "dialogika-clap-" + slug;
    var userClaps = 0;
    try {
      var saved = parseInt(localStorage.getItem(key) || "0", 10);
      if (!isNaN(saved) && saved > 0) userClaps = Math.min(saved, maxClaps);
    } catch (e) {}

    var serverBaseCount = null;
    var pendingDelta = 0;
    var flushTimer = null;

    function render(displayCount) {
      var active = userClaps > 0;
      btns.forEach(function (btn) {
        var countEl = opts.clapCountSelector
          ? btn.querySelector(opts.clapCountSelector) || document.querySelector(opts.clapCountSelector)
          : null;
        if (countEl) {
          countEl.textContent = String(displayCount);
        }
        btn.classList.toggle("bg-royal-blue-subtle", active);
        if (opts.activeClass) btn.classList.toggle(opts.activeClass, active);
        btn.setAttribute("aria-pressed", String(active));
      });
      if (opts.clapCountSelector) {
        document.querySelectorAll(opts.clapCountSelector).forEach(function (el) {
          el.textContent = String(displayCount);
        });
      }
    }

    function currentDisplay() {
      if (serverBaseCount !== null) return Math.max(0, serverBaseCount);
      return userClaps;
    }

    render(currentDisplay());

    dbPromise
      .then(function (db) {
        if (!db || !db.isConfigured()) return;
        return db.getClaps(slug).then(function (count) {
          serverBaseCount = Math.max(count, userClaps);
          render(currentDisplay());
        });
      })
      .catch(function () {});

    function flushToFirebase() {
      var delta = pendingDelta;
      if (!delta) return;
      pendingDelta = 0;
      dbPromise
        .then(function (db) {
          if (!db || !db.isConfigured()) return;
          return db.incrementClap(slug, delta).then(function (newCount) {
            serverBaseCount = newCount;
            render(currentDisplay());
          });
        })
        .catch(function () {});
    }

    function handleClick() {
      var delta = 0;
      if (toggleMode) {
        if (userClaps > 0) {
          userClaps = 0;
          delta = -1;
        } else {
          userClaps = 1;
          delta = 1;
        }
      } else {
        if (userClaps >= maxClaps) return;
        userClaps += 1;
        delta = 1;
      }

      try {
        localStorage.setItem(key, String(userClaps));
      } catch (e) {}

      if (serverBaseCount !== null) {
        serverBaseCount = Math.max(0, serverBaseCount + delta);
      }
      pendingDelta += delta;
      render(currentDisplay());

      btns.forEach(function (btn) {
        var icon = btn.querySelector(".clap-icon, .material-symbols-outlined");
        if (icon) {
          icon.style.transform = "scale(1.3)";
          setTimeout(function () {
            icon.style.transform = "";
          }, 160);
        }
      });

      clearTimeout(flushTimer);
      flushTimer = setTimeout(flushToFirebase, 350);
    }

    btns.forEach(function (btn) {
      btn.addEventListener("click", handleClick);
    });
  }

  function initNewsletter(dbPromise, opts) {
    var form = document.querySelector(opts.newsletterFormSelector);
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var input = form.querySelector('input[type="email"]');
      var submitBtn = form.querySelector('button[type="submit"]');
      var statusEl = form.querySelector('[role="status"]');
      var email = input ? input.value.trim() : "";
      if (!email) return;

      var originalBtnText = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Menyimpan...";
      }
      if (statusEl) statusEl.textContent = "";

      dbPromise
        .then(function (db) {
          if (!db || !db.isConfigured()) {
            throw new Error("Firebase belum dikonfigurasi.");
          }
          return db.subscribeNewsletter(email, opts.slug);
        })
        .then(function () {
          form.reset();
          var msg = "Terima kasih! Email kamu berhasil terdaftar di newsletter.";
          if (statusEl) statusEl.textContent = msg;
          if (opts.onToast) opts.onToast(msg);
        })
        .catch(function (err) {
          var msg = (err && err.message) || "Gagal mendaftar newsletter. Coba lagi nanti.";
          if (statusEl) statusEl.textContent = msg;
          if (opts.onToast) opts.onToast(msg);
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = originalBtnText;
          }
        });
    });
  }

  window.DialogikaBlogFirebase = {
    init: function (opts) {
      opts = opts || {};
      var dbPromise = ensureBlogDB();
      initClap(dbPromise, opts);
      initNewsletter(dbPromise, opts);
      dbPromise
        .then(function (db) {
          initAuthorPhoto(db, opts.authorName, opts.avatarSelector);
        })
        .catch(function () {});
    },
  };
})();
