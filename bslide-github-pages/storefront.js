/* Bslide · điều khiển cửa hàng: điều hướng, kho mẫu, trang chi tiết, giỏ hàng, thanh toán. */
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
  const ICONS = "assets/ui/icons.svg#";
  const icon = name => '<svg class="icon" aria-hidden="true"><use href="' + ICONS + name + '"></use></svg>';
  const esc = text => String(text ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

  /* ---------- Đường dẫn sạch (Bản 24) ----------
     Web thật dùng bslide.com/kho-mau, /mau/<id>, /tai-khoan/cai-dat… thay cho dấu # (Đạt thấy # xấu, 11/12/2026).
     Trong mã vẫn dùng tên tuyến cũ ("slides", "/mau/<id>", "tai-khoan/cai-dat", "how"); routeToUrl và curRoute đổi qua lại.
     Worker trả index.html cho mọi đường dẫn lạ (not_found_handling trong wrangler.toml), thẻ <base> ở đầu index.html giữ đường dẫn ảnh, CSS đúng.
     Chạy thử tĩnh ở 127.0.0.1:8000/dist/ thì giữ kiểu # cũ, vì máy chủ tĩnh không trả index.html cho /kho-mau.
     Link cũ có dấu # (đã chia sẻ, trong email, Google/Facebook trả về) tự đổi sang đường dẫn sạch khi mở.
     goRoute phát sự kiện "hashchange" để các chỗ đang nghe sự kiện này vẫn chạy như cũ. */
  const HASH_MODE = true;
  const PRETTY = {slides: "kho-mau", how: "cach-mua"};
  const UGLY = {"kho-mau": "slides", "cach-mua": "how"};
  const isRoute = h => /^(\/?(\?|$)|\/?mau\/|(slides|how|thanh-toan|tai-khoan|tai-nguyen|huong-dan|bao-gia)(\/|\?|$))/.test(h);
  function routeToUrl(r) {
    r = String(r).replace(/^#/, "");
    const i = r.indexOf("?"), q = i < 0 ? "" : r.slice(i), [head, ...rest] = (i < 0 ? r : r.slice(0, i)).replace(/^\//, "").split("/");
    return ("/" + [PRETTY[head] || head, ...rest].join("/")).replace(/(.)\/$/, "$1") + (q === "?" ? "" : q);
  }
  function curRoute() {
    if (HASH_MODE) return decodeURIComponent(location.hash.slice(1));
    const [head, ...rest] = decodeURIComponent(location.pathname).replace(/^\/|\/$/g, "").split("/");
    return (head === "mau" ? "/mau/" + rest.join("/") : [UGLY[head] || head, ...rest].join("/")) + location.search;
  }
  function goRoute(r, replace = false) {
    r = String(r).replace(/^#/, "");
    if (HASH_MODE) { replace ? history.replaceState(null, "", "#" + r) : (location.hash = r); return; }
    const url = routeToUrl(r);
    if (url === location.pathname + location.search) return;
    history[replace ? "replaceState" : "pushState"](null, "", url);
    if (!replace) dispatchEvent(new Event("hashchange"));
  }
  if (!HASH_MODE) {
    // Link cũ "/#tai-khoan", "/?dn=google#tai-khoan": đổi sang "/tai-khoan?dn=google"
    const h = location.hash.slice(1);
    if (h && isRoute(decodeURIComponent(h))) {
      const url = routeToUrl(decodeURIComponent(h)), extra = location.search.slice(1);
      history.replaceState(null, "", url + (extra ? (url.includes("?") ? "&" : "?") + extra : ""));
    }
    addEventListener("popstate", () => dispatchEvent(new Event("hashchange")));
    // Bấm link "#…" trong trang: đổi đường dẫn tại chỗ, không tải lại. Chạy sau các chỗ tự xử lý link (đã preventDefault thì bỏ qua).
    addEventListener("click", e => {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.("a[href^='#']");
      if (!a || (a.target && a.target !== "_self")) return;
      const h = decodeURIComponent(a.getAttribute("href").slice(1));
      e.preventDefault();
      if (isRoute(h)) { goRoute(h); return; }
      const el = document.getElementById(h);  // neo trong trang, ví dụ "Bỏ qua tới nội dung"
      if (el) { el.scrollIntoView(); el.focus?.({preventScroll: true}); }
    });
  }
  const numberFmt = new Intl.NumberFormat("vi-VN");
  // Số cột lưới thẻ mẫu theo bề rộng màn hình, khớp với CSS (Bản 25: máy tính từ 1100px là 4 cột)
  const gridCols = () => innerWidth >= 1100 ? 4 : innerWidth >= 560 ? 3 : 2;
  const money = v => numberFmt.format(v) + "đ";
  const priceOf = item => item.sample ? 0 : (Number(item.price) || 0);
  const priceLabel = item => priceOf(item) === 0 ? "Miễn phí" : money(priceOf(item));
  const normalized = text => String(text).toLocaleLowerCase("vi").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d")
    .replace(/vec[\s-]*to(r)?\b/g, "vector").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const slug = text => normalized(text).replaceAll(" ", "-");
  const findById = id => products.find(p => p.id === id);
  // Tên hiển thị luôn bắt đầu bằng "Mẫu Slide" (dữ liệu gốc trong catalog.js giữ nguyên).
  const nameOf = item => /^m(ẫ|a)u\s+slide\b/i.test(String(item.name || "").normalize("NFC")) ? item.name : "Mẫu Slide " + item.name;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  // Danh mục cố định cho học sinh, sinh viên, giáo viên. Mẫu thuộc một danh mục khi
  // "Chủ đề" (cat) hoặc một trong "Danh mục phụ" (tags) trùng tên. Chủ đề mới ngoài danh sách tự thêm vào cuối.
  const CATEGORY_LIST = ["Giáo dục", "Bài giảng", "Giáo án", "Môn học", "Toán học", "Ngữ văn", "Tiếng Anh", "Lịch sử", "Địa lý", "Khoa học tự nhiên",
    "Báo cáo", "Đề tài nghiên cứu", "Đồ án tốt nghiệp", "Thuyết trình nhóm", "Tuyên truyền", "Sự kiện", "Giới thiệu bản thân",
    "Kinh doanh", "Marketing", "Doanh nghiệp", "Công nghệ", "Thiên nhiên môi trường"];
  const catsOf = item => [item.cat, ...(item.tags || [])].filter(Boolean).map(slug);
  const inCategory = (item, key) => catsOf(item).includes(key);
  const categories = new Map(CATEGORY_LIST.map(c => [slug(c), c]));
  for (const p of products) for (const c of [p.cat, ...(p.tags || [])]) if (c && !categories.has(slug(c))) categories.set(slug(c), c);
  // Icon đặc cho từng danh mục (assets/ui/cat-icons.svg, lấy từ bộ icon PowerPoint). Danh mục mới chưa có icon dùng icon bảng trình chiếu.
  const CAT_ICONS = new Set(["mien-phi", ...CATEGORY_LIST.map(slug)]);
  const categoryCount = key => products.filter(p => inCategory(p, key)).length;
  const byNewest = list => [...list].sort((a, b) => String(b.addedAt || "").localeCompare(String(a.addedAt || "")));

  /* ---------- Thông báo nhỏ ---------- */
  function toast(message, action, warn) {
    const el = document.createElement("div");
    el.className = "toast" + (warn ? " toast-warn" : "");
    el.innerHTML = (warn ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.5v5.5M12 16.6v.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>' : icon("check")) + "<span></span>";
    el.querySelector("span").textContent = message;
    if (action) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "toast-action"; b.textContent = action.label;
      b.style.cssText = "margin-left:6px;padding:4px 10px;border-radius:8px;background:#ffffff1f;color:#fff;font-weight:650";
      b.addEventListener("click", () => { action.run(); el.remove(); });
      el.append(b);
    }
    $("#toasts").append(el);
    setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, 3200);
  }

  /* ---------- Thẻ mẫu: chỉ bìa, tên và giá ---------- */
  /* Bìa mẫu: ảnh tràn hết mép trên của thẻ (bo theo góc thẻ). Phía trên ảnh có vệt bóng loáng chéo (.cv-gloss)
     và đốm sáng theo con trỏ (.cv-glare). Rê chuột thì cả thẻ nghiêng theo chuột, vệt bóng chạy ngang (cardTilt). */
  /* Bìa ngoài là ảnh vuông 1:1 (Bản 20). Bìa cũ 16:9 vẫn hiện trọn nhờ fitImage bên dưới. */
  function coverInner(src, alt, lazy) {
    return '<span class="cv-img"><img src="' + esc(src) + '" alt="' + esc(alt || "") + '" width="1080" height="1080"' + (lazy ? ' loading="lazy"' : "") + ' decoding="async"></span>' +
      '<i class="cv-gloss" aria-hidden="true"></i><i class="cv-glare" aria-hidden="true"></i>';
  }
  /* Ảnh khác tỉ lệ với khung chứa nó (bìa cũ 16:9 trong khung vuông, bìa vuông trong khung slide 16:9):
     hiện trọn ảnh, phía sau là chính ảnh đó phóng to làm mờ (CSS .is-fit). Ảnh cùng tỉ lệ thì giữ nguyên. */
  const FIT_BOX = ".cv-img, .pv-frame, .sc-inner";
  function fitImage(img) {
    const box = img?.parentElement;
    if (!box || !img.naturalWidth || !box.matches(FIT_BOX)) return;
    if (box.classList.contains("pv-frame") && img !== box.querySelector("img:last-of-type")) return;
    // Khung đang ẩn (chưa đo được) thì lấy tỉ lệ thiết kế: bìa ngoài vuông, khung xem slide 16:9
    const want = box.clientWidth && box.clientHeight ? box.clientWidth / box.clientHeight : box.closest(".card, .spot-media") ? 1 : 16 / 9;
    const off = Math.abs(Math.log(img.naturalWidth / img.naturalHeight / want)) > .12;
    // Đang đổi từ bìa sang slide: chờ slide mới hiện hẳn rồi mới bỏ nền mờ, để ảnh cũ không bị cắt giữa chừng
    if (!off && box.classList.contains("is-fit") && box.querySelectorAll("img").length > 1) { setTimeout(() => fitImage(img), 700); return; }
    box.classList.toggle("is-fit", off);
    if (off) box.style.setProperty("--fit", 'url("' + (img.currentSrc || img.src).replace(/["\\]/g, "\\$&") + '")');
  }
  document.addEventListener("load", e => { if (e.target.tagName === "IMG") fitImage(e.target); }, true);
  function cardHTML(item, i = 0) {
    const href = "#/mau/" + encodeURIComponent(item.id);
    const name = nameOf(item);
    const free = priceOf(item) === 0;
    const action = free
      ? '<a class="cart-add is-free" href="' + href + '" aria-label="Tải miễn phí: ' + esc(name) + '">' + icon("download") + '</a>'
      : '<button type="button" class="cart-add' + (cart.has(item.id) ? " in-cart" : "") + '" data-add="' + esc(item.id) + '" aria-label="' + (cart.has(item.id) ? "Đã có trong giỏ: " : "Thêm vào giỏ: ") + esc(name) + '">' + icon("cart-plus") + icon("check") + '</button>';
    return '<article class="card" style="--i:' + i + '">' +
      '<a class="card-cover" href="' + href + '" tabindex="-1" aria-hidden="true">' + coverInner(item.cover, "", i >= 9) + '</a>' +
      '<div class="card-body"><h3><a href="' + href + '">' + esc(name) + '</a></h3>' +
      '<div class="card-foot"><span class="price">' + priceLabel(item) + '</span>' + action + '</div></div></article>';
  }

  /* ---------- Hiện dần khi cuộn ---------- */
  let revealObserver = null;
  function observeReveals(root = document) {
    glossReveal(root);
    if (!revealObserver) return;
    for (const el of $$(".reveal:not(.in)", root)) revealObserver.observe(el);
  }
  /* Vệt bóng loáng chạy ngang qua bìa một lần khi thẻ vừa cuộn tới (các thẻ cùng lượt chạy nối đuôi nhau).
     Có cả trên điện thoại, nơi không rê chuột được. */
  let glossObserver = null, glossBatch = 0, glossBatchAt = 0;
  function glossReveal(root = document) {
    if (reduceMotion.matches || !("IntersectionObserver" in window)) return;
    glossObserver ||= new IntersectionObserver(entries => {
      const now = performance.now();
      if (now - glossBatchAt > 400) glossBatch = 0;
      glossBatchAt = now;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target;
        glossObserver.unobserve(el);
        el.style.setProperty("--gd", (.15 + glossBatch++ * .2).toFixed(2) + "s");
        el.classList.add("gl-run");
        el.addEventListener("animationend", ev => { if (ev.target.classList.contains("cv-gloss")) el.classList.remove("gl-run"); }, {once: false});
      }
    }, {rootMargin: "0px 0px -18% 0px", threshold: .35});
    for (const el of $$(".card:not(.gl-seen)", root)) { el.classList.add("gl-seen"); glossObserver.observe(el); }
  }
  function startReveals() {
    titleReveals();
    if (!("IntersectionObserver" in window)) { $$(".reveal").forEach(el => el.classList.add("in")); return; }
    revealObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("in"); revealObserver.unobserve(entry.target); }
    }, {rootMargin: "0px 0px -8% 0px", threshold: .08});
    observeReveals();
  }

  /* ---------- Tiêu đề các mục ở trang chủ: cuộn tới thì khung chọn có 4 nút kéo vẽ quanh tiêu đề,
     từng chữ trồi lên, dòng mô tả hiện sau rồi khung mờ đi. Chữ tách thành từng từ nhưng vẫn đọc liền một câu. ---------- */
  function titleReveals() {
    const heads = $$(".block-head h2");
    for (const h of heads) {
      if (h.querySelector(".t-in")) continue;
      const words = h.textContent.trim().split(/\s+/);
      // Dấu trước tiêu đề: hai lục giác bo góc chồng nhau (lớp sau viền mảnh xoay lệch, lớp trước xanh bóng có vệt sáng chạy)
      h.innerHTML = '<i class="t-mark" aria-hidden="true"><i class="tm-back"></i><i class="tm-gem"><i></i></i></i><span class="t-in">' + words.map((w, i) => '<span class="tw"><span style="--w:' + i + '">' + esc(w) + '</span></span>').join(" ") +
        '<i class="t-sel" aria-hidden="true"><i></i><i></i><i></i><i></i></i></span>';
      h.closest(".block-head").classList.add("t-ready");
    }
    const show = el => el.closest(".block-head").classList.add("t-on");
    if (!("IntersectionObserver" in window) || reduceMotion.matches) { heads.forEach(show); return; }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) if (e.isIntersecting) { show(e.target); io.unobserve(e.target); }
    }, {rootMargin: "0px 0px -12% 0px", threshold: .6});
    heads.forEach(h => io.observe(h));
  }

  /* ---------- Màn mở đầu ----------
     Nền xanh thương hiệu kín màn hình, lưới ô vuông mảnh, vài ô sáng lên rồi tắt quanh logo.
     Hết khoảng 1,15 giây thì màn xanh vỡ thành các ô vuông, ô gần giữa thu nhỏ trước, lan dần ra mép để hiện trang. */
  function runIntro() {
    const root = document.documentElement;
    if (!root.classList.contains("intro")) { startReveals(); return; }
    const cv = $(".intro-tiles");
    const finish = () => {
      root.classList.remove("intro", "intro-out");
      try { sessionStorage.setItem("bsl:intro", "1"); } catch {}
    };
    const ctx = cv && cv.getContext("2d");
    if (!ctx) { setTimeout(() => { root.classList.add("intro-out"); startReveals(); }, 1100); setTimeout(finish, 1700); return; }
    const W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cell = Math.round(Math.max(44, Math.min(86, W / 16)));
    const cols = Math.ceil(W / cell) + 1, rows = Math.ceil(H / cell) + 1;
    const ox = (W - cols * cell) / 2, oy = (H - rows * cell) / 2, maxD = Math.hypot(W / 2, H / 2);
    const tiles = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = ox + c * cell, y = oy + r * cell;
      const d = Math.hypot(x + cell / 2 - W / 2, y + cell / 2 - H / 2) / maxD;
      // Ô sáng: tập trung quanh giữa màn hình, mỗi ô sáng lên một nhịp riêng
      tiles.push({x, y, d, j: Math.random(), lit: Math.random() < .62 - d * .5, f0: .05 + Math.random() * .75, fl: .3 + Math.random() * .4, a: .07 + Math.random() * .13});
    }
    const bg = ctx.createRadialGradient(W / 2, H * .46, 0, W / 2, H * .46, maxD);
    bg.addColorStop(0, "#3a80f5"); bg.addColorStop(.55, "#256eed"); bg.addColorStop(1, "#1a58d0");
    // Điện thoại: giữ màn xanh ngắn hơn để khách thấy trang sớm (cả màn mở đầu khoảng 1,6 giây)
    const HOLD = matchMedia("(pointer: coarse)").matches ? 820 : 1150, OUT = 760;
    const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const box = (x, y, s, rad) => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, s, s, rad); else ctx.rect(x, y, s, s); ctx.fill(); };
    let t0 = performance.now();
    let out = false;
    // Chạm, bấm chuột hay gõ phím trong lúc chờ: vỡ màn xanh ngay, không bắt khách đợi hết 2 giây
    const skip = () => { if (!out) t0 = Math.min(t0, performance.now() - HOLD); };
    addEventListener("pointerdown", skip, {once: true, passive: true});
    addEventListener("keydown", skip, {once: true});
    const frame = now => {
      const t = now - t0;
      ctx.clearRect(0, 0, W, H);
      if (t < HOLD) {
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        // Lưới mảnh
        ctx.strokeStyle = "rgba(255,255,255,.075)"; ctx.lineWidth = 1; ctx.beginPath();
        for (let c = 0; c <= cols; c++) { const x = Math.round(ox + c * cell) + .5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
        for (let r = 0; r <= rows; r++) { const y = Math.round(oy + r * cell) + .5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
        ctx.stroke();
        // Ô sáng lên rồi tắt
        const s = t / 1000;
        for (const q of tiles) {
          if (!q.lit) continue;
          const p = (s - q.f0) / q.fl;
          if (p <= 0 || p >= 1) continue;
          ctx.fillStyle = "rgba(255,255,255," + (Math.sin(p * Math.PI) * q.a).toFixed(3) + ")";
          box(q.x + 3, q.y + 3, cell - 6, 6);
        }
      } else {
        if (!out) { out = true; root.classList.add("intro-out"); startReveals(); }
        // Màn xanh vỡ thành ô vuông: ô thu nhỏ về tâm, góc bo dần, gần giữa đi trước
        const k = (t - HOLD) / OUT;
        ctx.fillStyle = bg;
        let alive = false;
        for (const q of tiles) {
          const p = Math.min(1, Math.max(0, (k - q.d * .5 - q.j * .16) / .5));
          if (p >= 1) continue;
          alive = true;
          const e = ease(p), size = (cell + 1) * (1 - e);
          box(q.x + cell / 2 - size / 2, q.y + cell / 2 - size / 2, size, Math.min(size / 2, cell * .34 * e));
        }
        if (!alive) { finish(); return; }
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    // Phòng khi khung hình bị dừng (tab ẩn): vẫn mở trang
    setTimeout(() => { if (root.classList.contains("intro")) { if (!out) startReveals(); finish(); } }, HOLD + OUT * 1.6 + 600);
  }

  /* ---------- Đầu trang: bóng khi cuộn và thanh tiến độ ---------- */
  const header = $(".site-header");
  const progress = $(".scroll-progress");
  let ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      header.classList.toggle("scrolled", scrollY > 8);
      const max = document.documentElement.scrollHeight - innerHeight;
      progress.style.setProperty("--p", max > 0 ? (scrollY / max).toFixed(4) : 0);
      ticking = false;
    });
  }, {passive: true});

  /* Menu điện thoại */
  const nav = $("#mainNav");
  const navToggle = $(".nav-toggle");
  function setMenu(open) {
    nav.classList.toggle("open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Đóng menu" : "Mở menu");
    navToggle.innerHTML = icon(open ? "x" : "menu");
  }
  navToggle.addEventListener("click", () => setMenu(!nav.classList.contains("open")));
  nav.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
  document.addEventListener("pointerdown", e => { if (!nav.contains(e.target) && !navToggle.contains(e.target)) setMenu(false); });

  /* ---------- Trang chủ ---------- */
  let catsObserved = false;
  function renderHome() {
    // Danh mục: mục có nhiều mẫu đứng trước, mục chưa có mẫu ghi "Sắp có".
    const freeCount = products.filter(p => priceOf(p) === 0).length;
    const cats = [...categories].map(([key, label], i) => ({key, label, n: categoryCount(key), i}))
      .sort((a, b) => (b.n > 0) - (a.n > 0) || b.n - a.n || a.i - b.i);
    const tile = (href, label, n, key) => '<a class="cat' + (n ? "" : " is-empty") + '" href="' + href + '">' +
      '<span class="cat-ico"><svg aria-hidden="true"><use href="assets/ui/cat-icons.svg#c-' + (CAT_ICONS.has(key) ? key : "bai-giang") + '"></use></svg></span>' +
      '<span class="cat-txt"><b>' + esc(label) + '</b><small>' + (n ? n + " mẫu" : "Sắp có") + '</small></span>' +
      '<svg class="icon cat-go" aria-hidden="true"><use href="' + ICONS + 'arrow-right"></use></svg></a>';
    // Danh mục chạy vòng thành 3 hàng ngược chiều nhau. Mỗi hàng có hai dải giống hệt để nối liền,
    // dải thứ hai chỉ để nhìn (không đọc, không bấm phím tới).
    const tiles = [...(freeCount ? [tile("#slides?gia=mien-phi", "Miễn phí", freeCount, "mien-phi")] : []), ...cats.map(c => tile("#slides?chu-de=" + c.key, c.label, c.n, c.key))];
    const rows = [[], [], []];
    tiles.forEach((t, i) => rows[i % 3].push(t));
    $("#topics").innerHTML = rows.filter(r => r.length).map((r, i) => '<div class="cat-row' + (i % 2 ? " rev" : "") + '" style="--dur:' + (52 + i * 8) + 's"><div class="cat-lane">' + r.join("") +
      '</div><div class="cat-lane" aria-hidden="true">' + r.join("").replace(/<a class="cat/g, '<a tabindex="-1" class="cat') + '</div></div>').join("");
    // Hàng danh mục chỉ chạy khi đang thấy trên màn hình
    if (!catsObserved) { catsObserved = true; new IntersectionObserver(([e]) => $("#topics").classList.toggle("is-off", !e.isIntersecting)).observe($("#topics")); }
    renderShowcase();
    renderFeatured();
    // Máy tính rộng (từ 1100px) lưới 4 cột: 12 mẫu (3 hàng). Hẹp hơn 3 cột: 9 mẫu (Bản 25)
    const shown = gridCols() === 4 ? 12 : 9;
    $("#newGrid").innerHTML = byNewest(products).slice(0, shown).map(cardHTML).join("");
    const more = $("#homeMore");
    more.hidden = products.length <= shown;
    more.firstChild.textContent = "Xem cả " + products.length + " mẫu";
    renderTrending();
    observeReveals($('[data-page="home"]'));
  }

  /* ---------- Mẫu nổi bật ----------
     Lấy các mẫu có đánh dấu "nổi bật" (featured) trong trang quản lý. Một mẫu hiện lớn: ảnh bìa nghiêng theo chuột,
     tên, mô tả, số slide, giá và nút mua. Hàng thẻ tên bên dưới để đổi mẫu; thanh chạy trong thẻ đang chọn
     hết thì tự sang mẫu kế (rê chuột vào thì dừng, khuất màn hình cũng dừng). Giảm chuyển động thì không tự chuyển. */
  let spotIndex = 0, spotItems = [], spotObserved = false;
  function spotMainHTML(p) {
    const href = "#/mau/" + encodeURIComponent(p.id);
    const name = nameOf(p);
    const free = priceOf(p) === 0;
    const shots = [p.cover, ...(p.previews || []).map(v => v.src || v)].slice(0, 4);
    return '<a class="spot-media" href="' + href + '" aria-label="Xem ' + esc(name) + '"><span class="cv-clip">' + coverInner(p.cover, "", false) + '</span></a>' +
      '<div class="spot-info">' +
        '<h3 class="spot-name"><a href="' + href + '">' + esc(name) + '</a></h3>' +
        (p.description ? '<p class="spot-desc">' + esc(p.description) + '</p>' : "") +
        '<ul class="spot-facts">' + (p.slides ? '<li>' + icon("layers") + p.slides + ' slide</li>' : "") + (p.cat ? '<li>' + icon("layout-template") + esc(p.cat) + '</li>' : "") + '</ul>' +
        (shots.length > 1 ? '<div class="spot-shots">' + shots.map((s, i) => '<button type="button"' + (i ? "" : ' class="is-sq"') + ' data-shot="' + esc(s) + '"' + (i ? "" : ' aria-pressed="true"') + ' aria-label="Xem ảnh ' + (i + 1) + '"><img src="' + esc(s) + '" alt="" loading="lazy"></button>').join("") + '</div>' : "") +
        '<div class="spot-foot"><span class="price">' + priceLabel(p) + '</span><span class="spot-acts">' +
          '<a class="btn btn-ghost" href="' + href + '">Xem chi tiết</a>' +
          (free ? '<a class="btn ring-btn" href="' + href + '">' + icon("download") + 'Tải miễn phí</a>'
                : '<button type="button" class="btn ring-btn" data-add="' + esc(p.id) + '">' + icon("cart-plus") + 'Thêm vào giỏ</button>') +
        '</span></div>' +
      '</div>';
  }
  function showSpot(i) {
    spotIndex = (i + spotItems.length) % spotItems.length;
    const main = $("#spotMain");
    main.innerHTML = spotMainHTML(spotItems[spotIndex]);
    const media = $(".spot-media", main);
    if (!reduceMotion.matches) media.classList.add("gl-run");
    media.style.setProperty("--gd", ".35s");
    for (const t of $$("#spotTabs .spot-tab")) t.setAttribute("aria-pressed", String(+t.dataset.spot === spotIndex));
  }
  function renderFeatured() {
    const block = $("#featBlock");
    spotItems = byNewest(products.filter(p => p.featured));
    block.hidden = !spotItems.length;
    if (!spotItems.length) return;
    const spot = $("#spot");
    spot.classList.toggle("is-auto", spotItems.length > 1 && !reduceMotion.matches && !matchMedia("(hover: none)").matches);
    spot.classList.toggle("is-single", spotItems.length < 2);
    $("#spotTabs").innerHTML = spotItems.length < 2 ? "" : spotItems.map((p, i) =>
      '<button type="button" class="spot-tab" data-spot="' + i + '" aria-pressed="false"><span class="spot-thumb"><img src="' + esc(p.cover) + '" alt="" loading="lazy"></span>' +
      '<span class="spot-tname"><b>' + esc(nameOf(p)) + '</b><small>' + priceLabel(p) + '</small></span><i class="spot-prog" aria-hidden="true"></i></button>').join("");
    showSpot(spotIndex);
    if (!spotObserved) {
      spotObserved = true;
      // Hết thanh chạy thì sang mẫu kế
      $("#spotTabs").addEventListener("animationend", e => { if (e.target.classList.contains("spot-prog")) showSpot(spotIndex + 1); });
      $("#spotTabs").addEventListener("click", e => { const t = e.target.closest(".spot-tab"); if (t) { spot.classList.remove("is-auto"); showSpot(+t.dataset.spot); } });
      // Bấm ảnh nhỏ thì ảnh lớn đổi sang slide đó
      $("#spotMain").addEventListener("click", e => {
        const b = e.target.closest("[data-shot]");
        if (!b) return;
        const img = $(".spot-media .cv-img img", e.currentTarget);
        img.src = b.dataset.shot;
        img.classList.remove("swap"); void img.offsetWidth; img.classList.add("swap");
        for (const x of $$("[data-shot]", e.currentTarget)) x.setAttribute("aria-pressed", String(x === b));
      });
      if ("IntersectionObserver" in window) new IntersectionObserver(([e]) => spot.classList.toggle("is-off", !e.isIntersecting), {threshold: .25}).observe(spot);
    }
  }

  /* ---------- Tìm nhanh theo chủ đề (trước đây là "Mẫu đang được tìm kiếm") ----------
     Từ khóa lấy từ siteConfig.trending (trang quản lý, thẻ "Trang chủ"); chưa đặt thì dùng danh sách mặc định bên dưới.
     Chỉ hiện từ khóa có ít nhất một mẫu khớp. Số bên cạnh là số mẫu khớp thật trong kho (chỉ hiện khi từ 2 mẫu trở lên). */
  const TRENDING_DEFAULT = ["Báo cáo", "Đồ án tốt nghiệp", "Pitch deck", "Marketing", "Giáo án", "Toán 10", "Hồ sơ năng lực"];
  let trendKey = null, trendList = [];
  // Khớp nguyên cụm từ khóa (theo từng chữ) trong tên, chủ đề, danh mục phụ và mô tả, để "Giáo án" không khớp nhầm "giao việc"
  const trendMatch = k => {
    const n = " " + normalized(k) + " ";
    return products.filter(p => (" " + normalized([p.name, p.cat, ...(p.tags || []), p.subject || "", p.description || ""].join(" ")) + " ").includes(n));
  };
  function showTrend(key, animate) {
    const x = trendList.find(t => t.k === key) || trendList[0];
    trendKey = x.k;
    for (const b of $$("#trendKeys .trend-key")) b.setAttribute("aria-pressed", String(b.dataset.trend === trendKey));
    const grid = $("#trendGrid");
    const cols = gridCols() === 4 ? 4 : 3, gap = cols - Math.min(cols, x.items.length);
    grid.innerHTML = x.items.slice(0, cols).map(cardHTML).join("") + (gap ? '<a class="trend-ask' + (gap === 1 ? "" : " is-wide") + '" href="#bao-gia" style="--span:' + gap + '">' +
      '<b>Chưa thấy mẫu ưng ý cho “' + esc(x.k) + '”?</b><span>Gửi nội dung bài, Bslide thiết kế riêng theo đúng ý bạn.</span><span class="trend-ask-go">Thiết kế theo yêu cầu' + icon("arrow-right") + '</span></a>' : "");
    const more = $("#trendMore");
    more.href = "#slides?q=" + encodeURIComponent(x.k);
    more.firstChild.textContent = x.items.length > 3 ? "Xem cả " + x.items.length + " mẫu" : "Mở trong kho mẫu";
    // Đổi từ khóa thì vệt bóng chạy qua các thẻ mới nối đuôi nhau
    if (animate && !reduceMotion.matches) $$(".card", grid).forEach((c, i) => { c.classList.add("gl-seen", "gl-run"); c.style.setProperty("--gd", (.12 + i * .12).toFixed(2) + "s"); });
    glossReveal(grid);
  }
  function renderTrending() {
    const raw = typeof siteConfig !== "undefined" && Array.isArray(siteConfig.trending) && siteConfig.trending.length ? siteConfig.trending : TRENDING_DEFAULT;
    trendList = [...new Set(raw.map(s => String(s || "").trim()).filter(Boolean))]
      .map(k => ({k, items: byNewest(trendMatch(k))})).filter(t => t.items.length).slice(0, 8);
    $("#trendBlock").hidden = !trendList.length;
    if (!trendList.length) return;
    $("#trendKeys").innerHTML = trendList.map(t => '<button type="button" class="trend-key" data-trend="' + esc(t.k) + '" aria-pressed="false">' + icon("search") +
      '<span>' + esc(t.k) + '</span>' + (t.items.length > 1 ? '<small aria-label="' + t.items.length + ' mẫu">' + t.items.length + '</small>' : "") + '</button>').join("");
    showTrend(trendKey, false);
  }
  $("#trendKeys").addEventListener("click", e => {
    const b = e.target.closest(".trend-key");
    if (b && b.dataset.trend !== trendKey) showTrend(b.dataset.trend, true);
  });

  /* ---------- Nền hero: cửa sổ PowerPoint tự dựng slide ----------
     Lặp 3 bố cục: bìa (chữ trái, ảnh phải) → hai cột so sánh → ba bước ngang.
     Mỗi khối: chuột chạy tới, bấm, khối hiện ra (dòng chữ kéo dài, ảnh nở ra), kéo góc cho khớp đường căn.
     Khối: [trái, trên, rộng, cao] theo % khung slide. "order" là thứ tự dựng. */
  const LAYOUTS = [
    {order: ["t1", "t2", "t3", "t4", "img1"], b: {img1: [52, 11, 40, 78], t1: [8, 33, 34, 8.5], t2: [8, 44.5, 25, 8.5], t3: [8, 60, 24, 3.4], t4: [8, 66, 16, 3.4]}},
    {order: ["t1", "img1", "t3", "t4", "img2", "t5", "t6"], b: {t1: [8, 9, 38, 7], img1: [8, 23, 40, 42], img2: [52, 23, 40, 42], t3: [8, 71, 32, 3.4], t4: [8, 77, 22, 3.4], t5: [52, 71, 32, 3.4], t6: [52, 77, 22, 3.4]}},
    {order: ["t1", "img1", "t3", "img2", "t5", "img3", "t7"], b: {t1: [8, 10, 36, 7], img1: [11, 30, 20, 34], img2: [40, 30, 20, 34], img3: [69, 30, 20, 34], t3: [8, 71, 26, 3.4], t5: [37, 71, 26, 3.4], t7: [66, 71, 26, 3.4]}}
  ];
  function layoutDemo() {
    const demo = $("#layoutDemo");
    if (!demo) return;
    const blocks = Object.fromEntries($$(".ld-b", demo).map(el => [el.dataset.b, el]));
    const guides = $(".ld-guides", demo), sel = $(".ld-sel", demo), cursor = $(".ld-cursor", demo), marks = $(".ld-marks", demo);
    const pop = name => $(".ld-pop." + name, demo);
    const popText = pop("pop-text"), popColor = pop("pop-color"), popDesign = pop("pop-design"), sizeTag = pop("ld-size"), savedToast = pop("ld-toast");
    const thumbs = $$(".ed-thumbs b");
    const tabs = $$(".ed-tab");
    const setRect = (el, r, k = 1) => { el.style.setProperty("--x", r[0]); el.style.setProperty("--y", r[1]); el.style.setProperty("--w", r[2] * k); el.style.setProperty("--h", r[3] * k); };
    const moveCursor = (x, y) => { cursor.style.setProperty("--cx", x); cursor.style.setProperty("--cy", y); };
    // Tâm của một phần tử con, tính theo % khung .ld (dùng offset nên không lệch vì góc nghiêng 3D)
    const centerOf = el => {
      let x = el.offsetWidth / 2, y = el.offsetHeight / 2;
      for (let n = el; n && n !== demo; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
      return [x * 100 / demo.offsetWidth, y * 100 / demo.offsetHeight];
    };
    const showGuides = r => { guides.innerHTML = '<i class="v" style="left:' + r[0] + '%"></i><i class="v" style="left:' + (r[0] + r[2]) + '%"></i><i class="h" style="top:' + r[1] + '%"></i><i class="h" style="top:' + (r[1] + r[3]) + '%"></i>'; demo.classList.add("guides-on"); };
    const hideAll = () => { for (const el of Object.values(blocks)) el.classList.add("off"); };
    const markThumb = n => thumbs.forEach((t, i) => t.classList.toggle("on", i === n));
    const setTab = name => tabs.forEach(t => t.classList.toggle("on", t.dataset.tab === name));
    const place = (el, x, y) => { el.style.setProperty("--px", x); el.style.setProperty("--py", y); };
    const open = (el, on = true) => el.classList.toggle("open", on);
    const click = () => { cursor.classList.remove("click"); void cursor.getBoundingClientRect(); cursor.classList.add("click"); };
    // Trạng thái tĩnh: bố cục 1 dựng sẵn (giảm chuyển động hoặc trước khi chạy)
    const buildStatic = n => {
      const L = LAYOUTS[n];
      for (const [name, el] of Object.entries(blocks)) { const r = L.b[name]; el.classList.toggle("off", !r); if (r) setRect(el, r); }
      markThumb(n);
    };
    buildStatic(0);
    if (reduceMotion.matches) { demo.classList.add("still"); return; }
    let visible = true;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(demo);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const ready = async () => { while (!visible || document.hidden || $('[data-page="home"]').hidden) await wait(400); };
    // Bố cục nào đổi màu tiêu đề (chọn màu xanh trong bảng màu bật lên); bố cục còn lại bấm in đậm
    const RECOLOR = {0: true, 2: true};
    const morphTag = pop("ld-morph");
    // Morph: khối có ở cả hai bố cục trượt và đổi cỡ tới chỗ mới, khối thừa mờ đi, khối mới hiện ra tại chỗ.
    // Ảnh đầu tiên về chỗ nhỏ hơn một chút để bước sau kéo góc cho khớp đường căn.
    const morphTo = async next => {
      const L = LAYOUTS[next];
      demo.classList.remove("sel-on", "guides-on");
      demo.classList.add("morphing");
      open(morphTag);
      Object.entries(blocks).forEach(([name, el], i) => {
        const r = L.b[name];
        el.style.setProperty("--mi", i);
        el.style.removeProperty("--fill");
        if (!r) { el.classList.add("off"); return; }
        const k = name === "img1" ? .82 : 1;
        if (el.classList.contains("off")) {
          el.style.transition = "none"; setRect(el, r, k); void el.offsetWidth; el.style.transition = "";
          setTimeout(() => el.classList.remove("off"), 300);
        } else setRect(el, r, k);
      });
      await wait(1050);
      demo.classList.remove("morphing");
      open(morphTag, false);
    };
    // Tinh chỉnh sau Morph: kéo góc ảnh cho khớp đường căn, rồi định dạng tiêu đề
    const refine = async n => {
      const L = LAYOUTS[n];
      const r = L.b.img1, img = blocks.img1;
      moveCursor(r[0] + r[2] * .4, r[1] + r[3] * .45);
      await wait(520);
      click();
      setRect(sel, r, .82);
      demo.classList.add("sel-on");
      await wait(280);
      moveCursor(r[0] + r[2] * .82, r[1] + r[3] * .82);
      await wait(420);
      showGuides(r);
      moveCursor(r[0] + r[2], r[1] + r[3]);
      setRect(img, r); setRect(sel, r);
      sizeTag.textContent = Math.round(r[2] * 12.8) + " × " + Math.round(r[3] * 7.2);
      place(sizeTag, r[0] + r[2], r[1]);
      open(sizeTag);
      await wait(720);
      open(sizeTag, false);
      demo.classList.remove("guides-on", "sel-on");
      await ready();
      const t = L.b.t1, title = blocks.t1;
      moveCursor(t[0] + Math.min(t[2] * .3, 6), t[1] + t[3] / 2);
      await wait(520);
      click();
      setRect(sel, t);
      demo.classList.add("sel-on");
      place(popText, t[0], t[1]);
      open(popText);
      await wait(260);
      moveCursor(t[0] + t[2], t[1] + t[3] / 2);
      await wait(440);
      if (RECOLOR[n]) {
        place(popColor, t[0], t[1] + t[3]);
        open(popColor);
        await wait(320);
        moveCursor(...centerOf($("[data-pick]", popColor)));
        await wait(460);
        click();
        title.style.setProperty("--fill", "var(--brand)");
        await wait(320);
        open(popColor, false);
      } else {
        moveCursor(...centerOf($("b", popText)));
        await wait(440);
        click();
        await wait(300);
      }
      open(popText, false);
      demo.classList.remove("sel-on");
    };
    (async function loop() {
      await wait(document.documentElement.classList.contains("hero-late") ? 3400 : 2300);
      let n = 0;
      for (;;) {
        // 1. Thẻ Thiết kế: bảng "Ý tưởng thiết kế" bật lên, chuột bấm bố cục kế tiếp
        await ready();
        const next = (n + 1) % LAYOUTS.length;
        setTab("design");
        demo.classList.add("cursor-on");
        const ideas = $$(".pd-list b", popDesign);
        ideas.forEach(b => b.classList.remove("on"));
        open(popDesign);
        await wait(420);
        moveCursor(...centerOf(ideas[next]));
        await wait(560);
        click(); ideas[next].classList.add("on");
        await wait(320);
        open(popDesign, false);

        // 2. Morph sang bố cục mới, rồi tinh chỉnh ảnh và tiêu đề
        await morphTo(next);
        n = next;
        const L = LAYOUTS[n];
        markThumb(n);
        setTab("home");
        await wait(360);
        await ready();
        await refine(n);

        // 4. Thẻ Hiệu ứng: đánh số thứ tự, các khối chạy lại hiệu ứng xuất hiện
        await ready();
        setTab("anim");
        moveCursor(94, 8);
        marks.innerHTML = L.order.filter(k => k.startsWith("img") || L.b[k][3] > 5)
          .map((k, i) => '<i style="left:' + Math.max(1, L.b[k][0] - 4.5) + '%;top:' + L.b[k][1] + '%;--i:' + i + '">' + (i + 1) + '</i>').join("");
        demo.classList.add("marks-on");
        await wait(500);
        for (const name of L.order) { blocks[name].classList.remove("replay"); void blocks[name].offsetWidth; }
        demo.classList.add("replaying");
        L.order.forEach((name, i) => { blocks[name].style.setProperty("--ri", i); blocks[name].classList.add("replay"); });
        await wait(600 + L.order.length * 110);
        demo.classList.remove("marks-on", "replaying");
        for (const name of L.order) blocks[name].classList.remove("replay");
        setTab("home");

        // 5. Lưu: thông báo nhỏ bật lên ở đáy khung
        moveCursor(96, 92);
        open(savedToast);
        thumbs[n]?.classList.add("saved");
        await wait(1300);
        open(savedToast, false);
        thumbs[n]?.classList.remove("saved");
        demo.classList.remove("cursor-on");
        await wait(1800);
      }
    })();
  }

  /* ---------- Nền hero có chiều sâu ----------
     Mặt lưới chấm gợn sóng vẽ bằng canvas (phối cảnh, chấm gần to và đậm hơn),
     gradient trôi và nội dung lệch nhẹ theo chuột, cửa sổ PowerPoint dựng thẳng dần khi cuộn tới nó. */
  function heroDepth() {
    const hero = $(".hero"), cv = $(".hero-mesh");
    if (!hero || !cv) return;
    const ctx = cv.getContext("2d");
    const still = reduceMotion.matches;
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    let W = 0, H = 0, t = 0, last = 0, mx = 0, my = 0, tmx = 0, tmy = 0, visible = true, raf = 0, cols = 70, rows = 30, odd = false;
    // Thấu kính theo chuột: chấm quanh con trỏ phồng lên, nhô cao và sáng hơn (lx, ly trong toạ độ canvas)
    let lx = 0, ly = 0, tlx = 0, tly = 0, lens = 0, tlens = 0;
    const size = () => {
      // Điện thoại: vẽ ở độ phân giải thấp hơn (mặt lưới vốn mờ nên không thấy khác) để slideshow phía trên mượt
      const dpr = Math.min(fine ? 2 : 1.25, devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = W < 700 ? 54 : 130; rows = W < 700 ? 22 : 36;
    };
    const BUCKETS = 6, HOT = BUCKETS;
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      const f = Math.max(W, 900) * .4, horizon = H * .36 + my * 10, cx = W / 2 - mx * 26, z0 = .9, dz = .19;
      const R = Math.max(120, W * .1), R2 = R * R, useLens = lens > .01;
      const paths = Array.from({length: BUCKETS + 1}, () => new Path2D());
      for (let j = 0; j < rows; j++) {
        const z = z0 + j * dz;
        const b = Math.min(BUCKETS - 1, Math.floor(j / rows * BUCKETS));
        for (let i = 0; i < cols; i++) {
          const x = (i / (cols - 1) - .5) * 12;
          const h = .34 * Math.sin(x * .75 + t * .5 + z * .45) * Math.cos(z * .6 - t * .35) + .1 * Math.sin((x - z) * 1.7 + t * .8);
          const sx = cx + x / z * f;
          let sy = horizon + (1.05 - h) / z * f * .55;
          if (sx < -6 || sx > W + 6 || sy < -30 || sy > H + 6) continue;
          let rad = Math.max(.5, (1.9 + h * 2) / z), bucket = b;
          if (useLens) {
            const dx = sx - lx, dy = sy - ly, d2 = dx * dx + dy * dy;
            if (d2 < R2) {
              const q = 1 - d2 / R2, e = q * q * (3 - 2 * q) * lens;
              rad *= 1 + e * 1.5;
              sy -= e * 18;
              if (e > .22) bucket = HOT;
            }
          }
          paths[bucket].moveTo(sx + rad, sy);
          paths[bucket].arc(sx, sy, rad, 0, 6.2832);
        }
      }
      paths.forEach((p, b) => { ctx.fillStyle = b === HOT ? "rgba(37,110,237,.9)" : "rgba(37,110,237," + (.62 - b * .09).toFixed(3) + ")"; ctx.fill(p); });
    };
    const frame = now => {
      const dt = Math.min(.05, (now - last) / 1000 || 0);
      last = now;
      t += dt;
      const k = 1 - Math.exp(-dt * 4), kl = 1 - Math.exp(-dt * 9);
      mx += (tmx - mx) * k; my += (tmy - my) * k;
      lx += (tlx - lx) * kl; ly += (tly - ly) * kl; lens += (tlens - lens) * (1 - Math.exp(-dt * 5));
      // Điện thoại không có chuột nên không cần ghi --mx/--my; mặt lưới vẽ 30 hình/giây là đủ mượt
      if (fine) { hero.style.setProperty("--mx", mx.toFixed(4)); hero.style.setProperty("--my", my.toFixed(4)); }
      if (fine || (odd = !odd)) draw();
      raf = visible && !document.hidden ? requestAnimationFrame(frame) : 0;
    };
    const start = () => { if (!raf && !still) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    size(); draw();
    let resizeTimer;
    addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { size(); draw(); }, 120); });
    if (still) return;
    // Cửa sổ PowerPoint ngả ra sau, cuộn xuống thì dựng thẳng dần
    const art = $(".hero-art") || hero;
    const onScroll = () => {
      if ($('[data-page="home"]').hidden) return;
      const top = art.getBoundingClientRect().top;
      hero.style.setProperty("--sp", Math.min(1, Math.max(0, (innerHeight * .95 - top) / (innerHeight * .7))).toFixed(3));
    };
    addEventListener("scroll", onScroll, {passive: true});
    onScroll();
    // Ra khỏi màn hình thì dừng canvas và các hiệu ứng CSS lặp trong hero (.is-off)
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; hero.classList.toggle("is-off", !visible); if (visible) start(); }).observe(hero);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) start(); });
    if (fine) hero.addEventListener("pointermove", e => {
      const r = hero.getBoundingClientRect();
      tmx = (e.clientX - r.left) / r.width * 2 - 1;
      tmy = (e.clientY - r.top) / r.height * 2 - 1;
      tlx = e.clientX - r.left; tly = e.clientY - r.top;
      // Vừa đưa chuột vào: thấu kính đặt ngay dưới con trỏ, không trượt từ chỗ cũ tới
      if (lens < .05) { lx = tlx; ly = tly; }
      tlens = 1;
    }, {passive: true});
    hero.addEventListener("pointerleave", () => { tmx = 0; tmy = 0; tlens = 0; });
    start();
  }

  /* ---------- Dải slogan chạy ngang ----------
     Hai hàng chạy ngược chiều nhau. Cuộn trang thì cả hai chạy nhanh hơn và chữ hơi nghiêng theo đà cuộn, rồi chậm dần về tốc độ thường.
     Mỗi hàng nhân bản dải chữ cho đủ dài để nối liền, bản sao chỉ để nhìn. */
  function sloganBand() {
    const band = $(".slogan");
    if (!band) return;
    const rows = $$(".sl-row", band).map(row => ({row, lane: row.querySelector(".sl-lane"), dir: Number(row.dataset.dir) || 1, x: 0, w: 1}));
    // Mở thẳng một trang khác (vd. link mẫu chia sẻ trên Facebook) thì trang chủ đang ẩn, dải chữ rộng 0:
    // chưa dựng gì, chờ trang chủ hiện ra (ResizeObserver báo bề rộng thật) rồi mới nhân bản. Số bản sao có trần để không bao giờ phình trang.
    const fill = () => {
      for (const r of rows) {
        const w = r.lane.getBoundingClientRect().width;
        if (w < 40) continue;
        r.row.querySelectorAll(".sl-lane.copy").forEach(el => el.remove());
        r.w = w;
        const need = Math.min(10, Math.ceil(innerWidth * 1.6 / r.w) + 1);
        for (let i = 0; i < need; i++) { const c = r.lane.cloneNode(true); c.classList.add("copy"); r.row.append(c); }
        r.x = r.dir > 0 ? -r.w * .5 : -r.w * .25;
        r.row.style.transform = "translate3d(" + r.x.toFixed(1) + "px,0,0)";
      }
    };
    let fillRaf = 0;
    const refill = () => { cancelAnimationFrame(fillRaf); fillRaf = requestAnimationFrame(fill); };
    fill();
    if ("ResizeObserver" in window) { const ro = new ResizeObserver(refill); rows.forEach(r => ro.observe(r.lane)); }
    else document.fonts?.ready.then(fill);
    let resizeTimer;
    addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(fill, 200); });
    if (reduceMotion.matches) return;
    let visible = false, raf = 0, last = 0, boost = 0, lastY = scrollY;
    const touchOnly = matchMedia("(hover: none) and (pointer: coarse)").matches;
    const frame = now => {
      const dt = Math.min(.05, (now - last) / 1000 || .016);
      last = now;
      boost *= Math.exp(-dt * 2.2);
      const v = touchOnly ? 44 * Math.min(7, Math.abs(boost)) : (innerWidth < 700 ? 30 : 52) * (1 + Math.min(7, Math.abs(boost)));
      const sk = (-Math.max(-7, Math.min(7, boost * 1.4))).toFixed(2);
      for (const r of rows) {
        r.x += r.dir * v * dt;
        if (r.x <= -r.w) r.x += r.w;
        if (r.x > 0) r.x -= r.w;
        r.row.style.transform = "translate3d(" + r.x.toFixed(1) + "px,0,0) skewX(" + sk + "deg)";
      }
      raf = visible && !document.hidden && (!touchOnly || Math.abs(boost) > .01) ? requestAnimationFrame(frame) : 0;
    };
    const start = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(frame); } };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); }).observe(band);
    document.addEventListener("visibilitychange", start);
    addEventListener("scroll", () => {
      const d = scrollY - lastY;
      lastY = scrollY;
      if (visible) { boost = Math.max(-7, Math.min(7, boost + d * .018)); start(); }
    }, {passive: true});
  }

  /* ---------- Mua mẫu trong ba bước: nền trắng, lưới lục giác chìm ----------
     Cuộn tới thì một vòng sóng sáng xanh lan qua lưới (lớp .sb-on). Rê chuột thì các ô lục giác quanh con trỏ sáng xanh,
     vị trí đốm sáng đi theo lò xo mềm nên trôi mượt, rời chuột thì mờ dần. */
  function stepsGlow() {
    const band = $(".steps-band");
    if (!band || reduceMotion.matches || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { band.classList.add("sb-on"); io.disconnect(); } }, {threshold: .3});
    io.observe(band);
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let x = 0, y = 0, tx = 0, ty = 0, raf = 0, last = 0, inside = false;
    const tick = now => {
      const dt = Math.min(.05, (now - last) / 1000 || .016);
      last = now;
      const k = 1 - Math.exp(-dt * 5);
      x += (tx - x) * k; y += (ty - y) * k;
      band.style.setProperty("--sx", x.toFixed(1) + "px");
      band.style.setProperty("--sy", y.toFixed(1) + "px");
      raf = inside || Math.abs(tx - x) + Math.abs(ty - y) > .6 ? requestAnimationFrame(tick) : 0;
    };
    band.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const r = band.getBoundingClientRect();
      tx = e.clientX - r.left; ty = e.clientY - r.top;
      if (!inside) { inside = true; band.classList.add("sb-hot"); if (!raf) { x = tx; y = ty; } }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }, {passive: true});
    band.addEventListener("pointerleave", () => { inside = false; band.classList.remove("sb-hot"); });
  }

  /* ---------- Thẻ designer (cạnh thẻ thiết kế theo yêu cầu) ----------
     Cuộn tới thì ảnh trồi lên từ mép dưới thẻ và số liệu đếm lên (.dz-on). Giảm chuyển động thì hiện sẵn.
     Tấm slide sau lưng ảnh (.dz-deck) chỉ chạy hiệu ứng khi thẻ đang hiện trên màn hình (.dz-live).
     Bản 19: nền có chiều sâu, rê chuột thì các lớp nền lệch theo độ sâu (data-depth) và đốm sáng đi theo chuột, mọi giá trị đi bằng lò xo mềm. */
  function designerCard() {
    const box = $(".dz");
    if (!box) return;
    if (reduceMotion.matches || !("IntersectionObserver" in window)) { box.classList.add("dz-on"); return; }
    box.classList.add("dz-ready");
    new IntersectionObserver(([e]) => box.classList.toggle("dz-live", e.isIntersecting)).observe(box);
    const counts = $$("[data-count]", box);
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      for (const el of counts) el.textContent = "0";
      box.classList.add("dz-on");
      setTimeout(() => {
        const t0 = performance.now(), dur = 1500;
        const step = now => {
          const p = Math.min(1, Math.max(0, (now - t0) / dur)), k = 1 - Math.pow(1 - p, 4);
          for (const el of counts) el.textContent = String(Math.round(Number(el.dataset.count) * k));
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }, 450);
    }, {rootMargin: "0px 0px -8% 0px", threshold: .35});
    io.observe(box);

    // Độ sâu theo chuột (chỉ máy tính có chuột)
    if (!matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const spot = $(".dz-spot", box);
    const layers = $$("[data-depth]", box).map(el => ({el, d: Number(el.dataset.depth) || 0}));
    const t = {x: 0, y: 0}, p = {x: 0, y: 0}, s = {x: 0, y: 0}, st = {x: 0, y: 0};
    let raf = 0, last = 0, inside = false;
    const tick = now => {
      const dt = last ? Math.min(50, now - last) : 16;
      last = now;
      const k = 1 - Math.exp(-dt / 160), ks = 1 - Math.exp(-dt / 90);
      p.x += (t.x - p.x) * k; p.y += (t.y - p.y) * k;
      s.x += (st.x - s.x) * ks; s.y += (st.y - s.y) * ks;
      for (const l of layers) l.el.style.translate = `${(p.x * l.d).toFixed(2)}px ${(p.y * l.d * .6).toFixed(2)}px`;
      if (spot) spot.style.transform = `translate3d(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px,0)`;
      const moving = Math.abs(t.x - p.x) + Math.abs(t.y - p.y) > .002 || Math.abs(st.x - s.x) + Math.abs(st.y - s.y) > .3;
      raf = inside || moving ? requestAnimationFrame(tick) : 0;
      if (!raf) last = 0;
    };
    const go = () => { if (!raf) raf = requestAnimationFrame(tick); };
    box.addEventListener("pointerenter", e => {
      if (e.pointerType !== "mouse") return;
      const r = box.getBoundingClientRect();
      s.x = st.x = e.clientX - r.left; s.y = st.y = e.clientY - r.top;
      inside = true;
      box.classList.add("dz-hover");
      go();
    });
    box.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const r = box.getBoundingClientRect();
      st.x = e.clientX - r.left; st.y = e.clientY - r.top;
      t.x = Math.max(-1, Math.min(1, st.x / r.width * 2 - 1));
      t.y = Math.max(-1, Math.min(1, st.y / r.height * 2 - 1));
      go();
    }, {passive: true});
    box.addEventListener("pointerleave", () => {
      inside = false;
      t.x = t.y = 0;
      box.classList.remove("dz-hover");
      go();
    });
  }

  /* ---------- Ô tìm kiếm hero: chữ gợi ý gõ dần ----------
     "Tìm kiếm mẫu thuyết trình " rồi lần lượt gõ, xóa từng môn. Chữ gợi ý là lớp .type-ph đè lên ô nhập,
     ô có chữ thì ẩn (input giữ placeholder " " để dùng :placeholder-shown). Hero khuất hoặc tab ẩn thì tạm dừng. */
  function heroTyping() {
    const input = $("#heroQuery"), ph = $(".type-ph");
    if (!input || !ph) return;
    // Màn hẹp (điện thoại) dùng câu ngắn hơn để từ khóa dài như "tiếng Anh" không bị cắt
    const narrow = matchMedia("(max-width: 430px)").matches;
    const prefix = narrow ? "Tìm mẫu thuyết trình " : "Tìm kiếm mẫu thuyết trình ";
    // Chỉ gợi ý chủ đề đang có mẫu thật (gõ vào là ra kết quả). Môn nào có mẫu thì tự hiện, không cần sửa ở đây.
    // Màn hẹp bỏ cụm dài để không bị cắt.
    const words = ["báo cáo", "đồ án", "toán 10", "giáo án", "kinh doanh", "marketing", "pitch deck", "hồ sơ năng lực",
      "ngữ văn", "tiếng Anh", "lịch sử", "vật lý", "hóa học", "sinh học", "địa lý"]
      .filter(w => (!narrow || w.length <= 10) && search(w).length > 0 && search(w).length < products.length).slice(0, 7);
    if (!words.length) return;
    input.placeholder = " ";
    input.addEventListener("focus", () => ph.classList.add("is-hush"));
    input.addEventListener("blur", () => ph.classList.remove("is-hush"));
    if (reduceMotion.matches) { ph.textContent = prefix + words.slice(0, 2).join(", ") + "…"; ph.classList.add("is-still"); return; }
    const hero = $(".hero"), home = $('[data-page="home"]');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const idle = async () => { while (document.hidden || hero?.classList.contains("is-off") || home?.hidden) await wait(500); };
    const type = async (from, to, speed) => {
      const step = to.length > from.length ? 1 : -1;
      for (let n = from.length + step; step > 0 ? n <= to.length : n >= to.length; n += step) {
        await idle();
        ph.textContent = (step > 0 ? to : from).slice(0, n);
        await wait(step > 0 ? speed + Math.random() * speed * .8 : 34);
      }
    };
    (async () => {
      await wait(document.documentElement.classList.contains("hero-late") ? 2600 : 1300);
      await type("", prefix, 34);
      for (let w = 0; ; w++) {
        const word = prefix + words[w % words.length];
        await type(prefix, word, 72);
        await wait(1800);
        await type(word, prefix, 0);
        await wait(320);
      }
    })();
  }

  /* ---------- Nút liên hệ nổi, chủ yếu qua Zalo ----------
     Bấm nút tròn mở danh sách: Zalo, Messenger, Gửi yêu cầu thiết kế. Bấm ra ngoài hoặc Esc thì đóng.
     Lời chào có ảnh đại diện hiện một lần mỗi phiên (sessionStorage "bsl:hello"), tự ẩn sau 12 giây.
     Link lấy từ siteConfig (zalo, facebook); kênh nào chưa có thì ẩn. Các nút [data-zalo] khác trên trang cũng lấy link ở đây. */
  function contactFab() {
    const c = typeof siteConfig !== "undefined" ? siteConfig : {};
    const zl = typeof zaloLink === "function" ? zaloLink() : "";
    for (const a of $$("[data-zalo]")) {
      if (zl) a.href = zl;
      (a.closest(".cfab-list > li") || a).hidden = !zl;
    }
    const page = (c.facebook || "").match(/facebook\.com\/([^/?#]+)/i)?.[1];
    for (const a of $$("[data-msg]")) {
      if (page) a.href = "https://m.me/" + page;
      (a.closest(".cfab-list > li") || a).hidden = !page;
    }
    const root = $("#cfab");
    if (!root) return;
    const btn = $("#cfabBtn"), hello = $("#cfabHello");
    const hideHello = () => {
      if (hello.hidden) return;
      hello.classList.add("is-out");
      setTimeout(() => { hello.hidden = true; hello.classList.remove("is-out"); }, 320);
    };
    const open = v => {
      root.classList.toggle("is-open", v);
      btn.setAttribute("aria-expanded", String(v));
      btn.setAttribute("aria-label", v ? "Đóng liên hệ" : "Liên hệ Bslide");
      if (v) hideHello();
    };
    btn.addEventListener("click", () => {
      // Đang lùi vào mép (điện thoại, lúc cuộn xuống): bấm lần đầu chỉ kéo nút ra lại
      if (root.classList.contains("is-tucked")) { root.classList.remove("is-tucked"); return; }
      open(!root.classList.contains("is-open"));
    });
    document.addEventListener("click", e => { if (!root.contains(e.target)) open(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && root.classList.contains("is-open")) { open(false); btn.focus(); } });
    $("#cfabList").addEventListener("click", e => { if (e.target.closest("a")) open(false); });
    hello.addEventListener("click", e => { if (e.target.closest(".cfab-x")) hideHello(); else open(true); });
    // Lời chào chỉ hiện ở trang chủ, sau khi khách đã cuộn xem một đoạn (không bật lên che trang chi tiết hay thanh mua)
    const featBusy = () => { const f = $("#featBlock"); if (!f || f.hidden) return false; const r = f.getBoundingClientRect(); return r.top < innerHeight - 80 && r.bottom > innerHeight - 300; };
    let seen = false;
    try { seen = sessionStorage.getItem("bsl:hello") === "1"; } catch {}
    if (!seen && zl) setTimeout(function check() {
      if (root.classList.contains("is-open")) return;
      if (document.body.dataset.view !== "home" || scrollY < 320 || document.hidden || featBusy()) return setTimeout(check, 1200);
      hello.hidden = false;
      try { sessionStorage.setItem("bsl:hello", "1"); } catch {}
      setTimeout(hideHello, 12000);
    }, 6000);
    // Điện thoại: cuộn xuống thì nút Zalo lùi vào mép phải, chỉ chừa một mẩu để bấm, nên không che nút giỏ trên thẻ mẫu; cuộn lên thì hiện lại
    const narrow = matchMedia("(max-width: 820px)");
    let lastY = scrollY;
    // Chỗ nút đứng khi chưa lùi (đo lúc nút đang hiện đủ), để biết có đè nút nào của thẻ mẫu không
    let home = null;
    const spot = () => { if (!root.classList.contains("is-tucked")) { const r = btn.getBoundingClientRect(); if (r.width) home = r; } return home; };
    const covers = () => {
      const r = spot();
      if (!r) return false;
      for (const el of $$("main:not([hidden]) .cart-add")) {
        const q = el.getBoundingClientRect();
        if (q.bottom > r.top - 8 && q.top < r.bottom + 8 && q.right > r.left - 8 && q.left < r.right + 8) return true;
      }
      return false;
    };
    const setTuck = tuck => { if (tuck !== root.classList.contains("is-tucked")) { root.classList.toggle("is-tucked", tuck); if (tuck) hideHello(); } };
    addEventListener("scroll", () => {
      const d = scrollY - lastY;
      if (Math.abs(d) < 6) return;
      lastY = scrollY;
      if (!narrow.matches || root.classList.contains("is-open")) return setTuck(false);
      setTuck((d > 0 && scrollY > 160) || covers());
    }, {passive: true});
    // Đứng yên ở đầu kho mẫu cũng có thể đè nút giỏ của thẻ đầu tiên: kiểm tra sau khi đổi trang
    const settle = () => setTimeout(() => { if (narrow.matches && !root.classList.contains("is-open")) setTuck(covers()); }, 700);
    addEventListener("hashchange", settle);
    addEventListener("resize", () => { home = null; });
    settle();
  }

  /* Ảnh slideshow lấy từ siteConfig.showcase [{src, link}] (sửa trong trang Quản lý).
     Chưa cài thì dùng bìa và ảnh slide của các mẫu đang bán. */
  let showcaseReady = false;
  /* ---------- Slideshow: các slide xếp trên mặt cong 3D, quay chậm như bàn xoay ----------
     Thẻ ở giữa thẳng và gần nhất; càng ra hai bên càng xoay đi, lùi xa và thấp xuống.
     Tự quay chậm, cuộn trang thì quay theo, kéo được (có quán tính), rê chuột thì dừng dần.
     Khi đang quay, thẻ hơi nghiêng theo hướng chạy. Phía sau là các bảng giao diện mờ trôi nổi. */
  function renderShowcase() {
    const track = $("#showcase");
    if (!track || showcaseReady) return;
    showcaseReady = true;
    const section = track.closest(".showcase");
    let items = (typeof siteConfig !== "undefined" && Array.isArray(siteConfig.showcase) ? siteConfig.showcase : []).filter(x => x && x.src);
    if (!items.length) {
      // Chưa chọn ảnh riêng: lấy 2 ảnh slide đầu của mỗi mẫu (đúng khổ 16:9 của khung).
      // Bìa giờ là ảnh vuông nên chỉ dùng khi mẫu chưa có ảnh slide nào.
      for (const p of byNewest(products)) {
        const link = "#/mau/" + encodeURIComponent(p.id), shots = (p.previews || []).slice(0, 2);
        if (shots.length) for (const v of shots) items.push({src: v.src || v, link, alt: nameOf(p)});
        else if (p.cover) items.push({src: p.cover, link, alt: nameOf(p)});
      }
    }
    if (!items.length) { section.hidden = true; return; }
    const still = reduceMotion.matches;
    let cards = [], n = 0, phase = 0, vel = 0, lean = 0, last = 0, visible = true, hover = false, drag = null, moved = 0, geo = null;
    let tookOver = false;  // khách đã chạm kéo bằng tay: thôi tự quay, chỉ chạy theo tay và theo cuộn
    let paused = false;    // khách bấm nút tạm dừng
    const cruise = () => tookOver || paused ? 0 : geo.mobile ? .12 : .09; // số thẻ mỗi giây
    const build = () => {
      const cw = section.clientWidth;
      const mobile = cw < 700;
      const w = mobile ? Math.min(300, cw * .7) : Math.min(450, Math.max(280, Math.min(cw * .29, innerHeight * .4)));
      const a = (mobile ? 31 : 21) * Math.PI / 180;
      const spacing = w * (mobile ? 1.05 : 1.09);
      const r = spacing / Math.sin(a);
      geo = {mobile, w, a, spacing, rx: r, rz: r * (mobile ? .8 : 1), drop: w * .5, maxA: (mobile ? 78 : 72) * Math.PI / 180};
      n = Math.max(items.length, Math.ceil(2 * geo.maxA / a) + 3);
      const list = Array.from({length: n}, (_, i) => items[i % items.length]);
      track.style.setProperty("--card-w", w.toFixed(0) + "px");
      track.innerHTML = list.map(it => {
        const inner = '<span class="sc-inner"><img src="' + esc(it.src) + '" alt="' + esc(it.alt || "") + '" width="1280" height="720" decoding="async" draggable="false"><i class="sc-glare"></i></span>';
        return it.link ? '<a class="sc-card" href="' + esc(it.link) + '" tabindex="-1" draggable="false">' + inner + '</a>' : '<div class="sc-card">' + inner + '</div>';
      }).join("");
      cards = $$(".sc-card", track);
      // Nhớ giá trị đã ghi để mỗi khung hình chỉ ghi phần thay đổi (điện thoại mượt hơn)
      memo = cards.map(() => ({v: "", t: "", o: "", z: ""}));
      place();
    };
    let memo = [];
    const place = () => {
      const {a, rx, rz, drop, maxA} = geo;
      const skew = Math.max(-5, Math.min(5, lean));
      for (let i = 0; i < n; i++) {
        const card = cards[i], m = memo[i];
        let p = ((i - phase) % n + n) % n;
        if (p > n / 2) p -= n;
        const th = p * a, ab = Math.abs(th);
        if (ab > maxA + a) { if (m.v !== "hidden") card.style.visibility = m.v = "hidden"; continue; }
        if (m.v) card.style.visibility = m.v = "";
        const c = Math.cos(th), deg = th * 180 / Math.PI;
        const tf = "translate3d(" + (rx * Math.sin(th)).toFixed(1) + "px," + (drop * (1 - c)).toFixed(1) + "px," + (-rz * (1 - c)).toFixed(1) + "px) rotateY(" + (deg * .9).toFixed(2) + "deg) rotateZ(" + (deg * .055).toFixed(2) + "deg) skewX(" + skew.toFixed(2) + "deg)";
        if (tf !== m.t) card.style.transform = m.t = tf;
        const op = Math.max(0, Math.min(1, (maxA + a * .3 - ab) / a)).toFixed(2);
        if (op !== m.o) card.style.opacity = m.o = op;
        const z = String(1000 - Math.round(ab * 20) * 15);
        if (z !== m.z) card.style.zIndex = m.z = z;
      }
    };
    build();
    let resizeTimer;
    addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(build, 150); });
    if (still) return;

    const frame = now => {
      const dt = Math.min(.05, (now - last) / 1000 || 0);
      last = now;
      if (!drag) {
        vel += ((hover ? 0 : cruise()) - vel) * (1 - Math.exp(-dt * (hover ? 3.5 : 1.3)));
        phase += vel * dt;
      }
      lean += (-vel * 7 - lean) * (1 - Math.exp(-dt * 5));
      if (visible && !document.hidden) place();
      requestAnimationFrame(frame);
    };
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; section.classList.toggle("is-off", !visible); }).observe(section);
    // Cuộn trang thì bàn xoay quay theo, rồi chậm dần về tốc độ thường
    let lastY = scrollY;
    addEventListener("scroll", () => {
      const d = scrollY - lastY;
      lastY = scrollY;
      if (visible && !drag && !hover) vel = Math.max(-3, Math.min(3, vel + d * .0035));
    }, {passive: true});
    track.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") hover = true; });
    track.addEventListener("pointerleave", () => { hover = false; });
    const ctl = $("#scPause");
    if (ctl) {
      ctl.hidden = still;
      ctl.addEventListener("click", () => { paused = !paused; ctl.setAttribute("aria-pressed", String(paused)); });
      ctl.addEventListener("keydown", e => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        vel = (e.key === "ArrowRight" ? 1 : -1) * 2.4;
      });
    }
    track.addEventListener("pointerdown", e => {
      if (e.button !== 0) return;
      if (e.pointerType !== "mouse") tookOver = true;
      drag = {x: e.clientX, y: e.clientY, t: performance.now(), v: 0, id: e.pointerId, locked: e.pointerType === "mouse"};
      moved = 0;
    });
    section.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const sr = section.getBoundingClientRect();
      section.style.setProperty("--sx", (e.clientX - sr.left).toFixed(0) + "px");
      section.style.setProperty("--sy", (e.clientY - sr.top).toFixed(0) + "px");
      section.style.setProperty("--mx", ((e.clientX - sr.left) / sr.width - .5).toFixed(3));
      section.style.setProperty("--my", ((e.clientY - sr.top) / sr.height - .5).toFixed(3));
    }, {passive: true});
    track.addEventListener("pointermove", e => {
      const card = e.target.closest(".sc-card");
      if (card && e.pointerType === "mouse") {
        const r = card.getBoundingClientRect();
        const gx = (e.clientX - r.left) / r.width, gy = (e.clientY - r.top) / r.height;
        card.style.setProperty("--gx", (gx * 100).toFixed(1) + "%");
        card.style.setProperty("--gy", (gy * 100).toFixed(1) + "%");
      }
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.locked) {
        // Cảm ứng: chỉ giữ khi vuốt ngang, vuốt dọc vẫn cuộn trang
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) > 8) drag.locked = true; else return;
      }
      if (!track.hasPointerCapture(e.pointerId)) track.setPointerCapture(e.pointerId);
      const now = performance.now(), dt = Math.max(1, now - drag.t) / 1000;
      const dp = -dx / geo.spacing;
      phase += dp;
      drag.v = drag.v * .7 + (dp / dt) * .3;
      vel = drag.v;
      drag.x = e.clientX; drag.y = e.clientY; drag.t = now;
      moved += Math.abs(dx);
      track.classList.toggle("dragging", moved > 6);
    });
    const release = () => {
      if (!drag) return;
      vel = Math.max(-4, Math.min(4, drag.v || vel));
      drag = null;
      setTimeout(() => track.classList.remove("dragging"), 0);
    };
    track.addEventListener("pointerup", release);
    track.addEventListener("pointercancel", release);
    track.addEventListener("click", e => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } }, true);
    requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  }

  // Ánh sáng bám theo chuột: ô tìm kiếm, danh mục
  document.addEventListener("pointermove", e => {
    if (e.pointerType !== "mouse" || reduceMotion.matches) return;
    const t = e.target;
    const halo = t.closest?.(".search-halo");
    if (halo) {
      const r = halo.getBoundingClientRect();
      halo.style.setProperty("--light-x", ((e.clientX - r.left) * 100 / r.width).toFixed(1) + "%");
      halo.style.setProperty("--light-y", ((e.clientY - r.top) * 100 / r.height).toFixed(1) + "%");
    }
    const cat = t.closest?.(".cat");
    if (cat) cat.style.setProperty("--cx", (e.clientX - cat.getBoundingClientRect().left).toFixed(0) + "px");
  }, {passive: true});

  /* ---------- Thẻ mẫu nghiêng theo chuột ----------
     Cả thẻ (khung trắng lẫn bìa) nghiêng về phía con trỏ và nhấc lên, bóng đổ dịch ngược chiều nghiêng.
     Ảnh bìa trôi nhẹ bên trong cho có chiều sâu. Vệt bóng loáng chạy ngang theo chuột: vào thẻ thì vệt chạy từ mép trái vào,
     rời thẻ thì chạy tiếp ra mép phải; đứng yên thì vệt vẫn đung đưa rất nhẹ. Ảnh lớn ở mục "Mẫu nổi bật" (.spot-media) dùng chung.
     Mọi giá trị đi tới đích bằng lò xo mềm theo thời gian thực nên mượt, không giật khi vào hay rời thẻ. */
  (function cardTilt() {
    if (reduceMotion.matches || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const SEL = ".card, .spot-media";
    const OFF_L = -.95, OFF_R = 1.95, BAND = .8;
    const live = new Map();
    let raf = 0, last = 0, hot = null;
    const stateOf = el => {
      let st = live.get(el);
      if (!st) {
        const big = el.classList.contains("spot-media");
        st = {big, img: el.querySelector(".cv-img"), gloss: el.querySelector(".cv-gloss"), glare: el.querySelector(".cv-glare"),
          ax: 0, ay: 0, l: 0, gx: .5, gy: .5, b: OFF_L, tx: 0, ty: 0, tl: 0, tgx: .5, tgy: .5, tb: OFF_L, ph: Math.random() * 6};
        el.style.willChange = "transform";
        if (!big) el.style.transition = "border-color .6s";
        live.set(el, st);
      }
      return st;
    };
    const rest = st => { st.tx = 0; st.ty = 0; st.tl = 0; st.tgx = .5; st.tgy = .5; st.tb = OFF_R; };
    const clear = (el, st) => {
      el.style.transform = el.style.boxShadow = el.style.willChange = el.style.transition = "";
      for (const x of [st.img, st.gloss, st.glare]) if (x) { x.style.transform = ""; x.style.opacity = ""; }
      live.delete(el);
    };
    const tick = now => {
      const dt = Math.min(.05, (now - last) / 1000 || .016);
      last = now;
      const k = 1 - Math.exp(-dt * 4.2), kb = 1 - Math.exp(-dt * 1.9);
      for (const [el, st] of live) {
        st.ax += (st.tx - st.ax) * k; st.ay += (st.ty - st.ay) * k; st.l += (st.tl - st.l) * k;
        st.gx += (st.tgx - st.gx) * k; st.gy += (st.tgy - st.gy) * k; st.b += (st.tb - st.b) * kb;
        const L = st.l;
        el.style.transform = "perspective(" + (st.big ? 1900 : 1000) + "px) rotateX(" + st.ax.toFixed(2) + "deg) rotateY(" + st.ay.toFixed(2) + "deg) translate3d(0," + (-(st.big ? 3 : 7) * L).toFixed(2) + "px,0)";
        if (!st.big) {
          const c = (a, b) => Math.round(a + (b - a) * L);
          el.style.boxShadow = "0 1px 2px #0f2a4a0a, " + (-st.ay * 1.4).toFixed(1) + "px " + (16 + 18 * L).toFixed(1) + "px " + (34 + 26 * L).toFixed(1) + "px " + (-28 - 6 * L).toFixed(1) +
            "px rgba(" + c(11, 29) + "," + c(42, 79) + "," + c(82, 181) + "," + (.25 + .22 * L).toFixed(3) + ")";
        }
        if (st.img) st.img.style.transform = "translate3d(" + ((st.gx - .5) * -12 * L).toFixed(2) + "px," + ((st.gy - .5) * -8 * L).toFixed(2) + "px,0) scale(" + (1 + .05 * L).toFixed(4) + ")";
        if (st.gloss) {
          // Tâm vệt bóng tính theo bề ngang bìa (0 là mép trái, 1 là mép phải); đổi sang % bề rộng của chính vệt
          const pos = st.b + Math.sin(now / 1900 + st.ph) * .035 * L;
          st.gloss.style.transform = "translate3d(" + ((pos - BAND / 2) / BAND * 100).toFixed(2) + "%,0,0) skewX(-14deg)";
          st.gloss.style.opacity = Math.min(1, .3 + L * 1.1).toFixed(3);
        }
        if (st.glare) {
          st.glare.style.transform = "translate3d(" + ((st.gx - .5) * 50).toFixed(2) + "%," + ((st.gy - .5) * 50).toFixed(2) + "%,0)";
          st.glare.style.opacity = (L * .75).toFixed(3);
        }
        if (el !== hot && Math.abs(st.ax) + Math.abs(st.ay) < .02 && L < .004 && st.b > OFF_R - .06) clear(el, st);
      }
      raf = live.size ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
    document.addEventListener("pointermove", e => {
      if (e.pointerType !== "mouse") return;
      const el = e.target.closest?.(SEL);
      if (hot && hot !== el) { const old = live.get(hot); if (old) rest(old); hot = null; kick(); }
      if (!el) return;
      const st = stateOf(el);
      // Vệt cũ đã chạy ra mép phải thì đưa về mép trái để lần vào sau vệt lại chạy từ trái sang
      if (hot !== el && st.b > 1.2) st.b = OFF_L;
      hot = el;
      const r = el.getBoundingClientRect();
      const gx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), gy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      const s = st.big ? .45 : 1;
      st.tgx = gx; st.tgy = gy;
      st.tx = (.5 - gy) * 10 * s; st.ty = (gx - .5) * 12 * s; st.tl = 1;
      st.tb = -.15 + gx * 1.3;
      kick();
    }, {passive: true});
    document.addEventListener("pointerout", e => {
      const el = e.target.closest?.(SEL);
      if (!el || el.contains(e.relatedTarget)) return;
      const st = live.get(el);
      if (st) rest(st);
      if (hot === el) hot = null;
      kick();
    }, {passive: true});
  })();

  /* ---------- Tìm kiếm ----------
     Khớp theo nguyên chữ (từng tiếng) chứ không theo mảnh chữ, để "đồ án" không khớp nhầm "doanh".
     Gõ có dấu thì so có dấu ("sinh học" khác "học sinh", "màu" khác "mẫu"); gõ không dấu, hoặc có dấu mà không ra mẫu nào, thì so không dấu.
     Mẫu khớp khi cả cụm nằm liền nhau trong một ô (tên, chủ đề, danh mục phụ, môn, mã, mô tả), hoặc cụm tách được thành
     từng đoạn liền nhau, mỗi đoạn nằm trong tên, chủ đề, danh mục phụ, môn hay mã ("báo cáo sinh viên", "toán 10 vector").
     Đoạn chỉ một chữ phải đủ đặc trưng (có số hoặc từ 5 ký tự), để "giáo án" không ghép "giáo" (Giáo dục) với "án" (đồ án).
     Chữ cuối đang gõ dở thì khớp phần đầu ("toán 1" ra "Toán 10").
     Chữ mẫu nào cũng có ("mẫu", "slide", "PowerPoint", "thuyết trình") được bỏ qua, nên gõ "powerpoint" thì ra cả kho;
     nhưng nếu cả cụm đúng như gõ là một danh mục hay tên mẫu ("thuyết trình nhóm") thì lấy đúng cụm đó.
     Kết quả xếp theo độ khớp: trùng tên trước, rồi chủ đề, danh mục, mã, rồi mới tới mô tả. */
  const accented = text => String(text ?? "").normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const hasMarks = text => /đ/i.test(text) || /[̀-ͯ]/.test(String(text).normalize("NFD"));
  const SEARCH_STOP = ["mẫu", "slide", "slides", "powerpoint", "power point", "ppt", "pptx", "template", "file", "thuyết trình", "trình chiếu"];
  function searchWords(term, fold, keepStop) {
    const words = fold(term).split(" ").filter(Boolean);
    if (keepStop) return words;
    for (const stop of SEARCH_STOP) {
      const sw = fold(stop).split(" ");
      for (let i = 0; i + sw.length <= words.length; i++)
        if (sw.every((w, j) => words[i + j] === w)) words.splice(i--, sw.length);
    }
    return words;
  }
  function matchScore(item, words, fold) {
    const n = words.length;
    const hit = (w, i) => w === words[i] || (i === n - 1 && w !== undefined && w.startsWith(words[i]));
    // Vị trí đoạn words[a..b) nằm liền nhau trong danh sách chữ ws, không có thì -1
    const at = (ws, a, b) => {
      for (let s = 0; s + b - a <= ws.length; s++) {
        let ok = true;
        for (let i = a; i < b && ok; i++) ok = hit(ws[s + i - a], i);
        if (ok) return s;
      }
      return -1;
    };
    const fields = [[item.name, 60], [item.cat, 40], [item.subject, 40], ...(item.tags || []).map(t => [t, 40]), [item.code, 30], [item.description, 10]]
      .filter(f => f[0]).map(([text, weight]) => [fold(text).split(" "), weight]);
    let best = 0;
    for (const [ws, weight] of fields) { const s = at(ws, 0, n); if (s >= 0) best = Math.max(best, weight + (s === 0 ? 2 : 0)); }
    if (best >= 20 || n < 2) return best;
    const title = fields.filter(f => f[1] > 10).map(f => f[0]);
    const split = a => {
      if (a === n) return true;
      for (let b = n; b > a; b--) {
        if (b - a === 1 && !/\d/.test(words[a]) && words[a].length < 5) continue;
        if (title.some(ws => at(ws, a, b) >= 0) && split(b)) return true;
      }
      return false;
    };
    return split(0) ? 20 : best;
  }
  function search(term, list = products) {
    const run = (fold, keepStop) => {
      const words = searchWords(term, fold, keepStop);
      if (!words.length) return null;
      const found = list.map((item, i) => ({item, i, s: matchScore(item, words, fold)})).filter(r => r.s >= (keepStop ? 40 : 1));
      const strong = found.filter(r => r.s >= 20);
      return (strong.length ? strong : found).sort((a, b) => b.s - a.s || a.i - b.i).map(r => r.item);
    };
    const folds = hasMarks(term) ? [accented, normalized] : [normalized];
    for (const [k, fold] of folds.entries()) {
      const core = run(fold, false);
      // Chỉ gõ chữ chung chung ("powerpoint", "mẫu slide") thì hiện cả kho
      if (core === null) { if (k === 0) return list; continue; }
      if (searchWords(term, fold, true).length !== searchWords(term, fold).length) {
        const whole = run(fold, true);
        if (whole?.length) return whole;
      }
      if (core.length) return core;
    }
    return [];
  }
  function suggestionRows(items) {
    return items.map((item, i) => '<li role="option" id="sg-' + i + '" data-id="' + esc(item.id) + '" aria-selected="false"><img src="' + esc(item.cover) + '" alt=""><span><b>' + esc(nameOf(item)) + '</b><small>' + priceLabel(item) + '</small></span></li>').join("");
  }
  // Danh sách gợi ý điều khiển bằng phím mũi tên, dùng cho ô tìm ở hero và hộp tìm nhanh.
  function attachSuggest(input, list, {always = false, onPick, onEmpty} = {}) {
    let items = [], active = -1;
    const close = () => { if (!always) list.hidden = true; active = -1; input.removeAttribute("aria-activedescendant"); input.setAttribute("aria-expanded", "false"); };
    const open = () => {
      const term = input.value.trim();
      items = term ? search(term).slice(0, 6) : (always ? byNewest(products).slice(0, 6) : []);
      active = -1;
      if (!items.length && !term) { close(); onEmpty?.(); return; }
      // Không có mẫu khớp: nói rõ, gợi ý 3 mẫu mới nhất (vẫn chọn được bằng phím mũi tên) và lối sang thiết kế theo yêu cầu
      let head = "";
      if (!items.length) {
        items = byNewest(products).slice(0, 3);
        head = '<li class="hint" role="presentation"><b>Chưa có mẫu “' + esc(term) + '”</b><span>Xem thử mẫu mới bên dưới, hoặc <a href="#bao-gia">nhờ Bslide thiết kế riêng</a>.</span></li>';
        onEmpty?.();
      }
      list.innerHTML = head + suggestionRows(items);
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      // Ô tìm ở hero: hero cắt phần tràn, nên giới hạn chiều cao danh sách vừa chỗ trống còn lại (cuộn bên trong)
      const box = list.closest(".hero");
      if (box) list.style.maxHeight = Math.max(170, box.getBoundingClientRect().bottom - list.getBoundingClientRect().top - 14) + "px";
    };
    const mark = () => $$("li[role=option]", list).forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("aria-autocomplete", "list");
    input.addEventListener("input", open);
    input.addEventListener("focus", () => { if (input.value.trim() || always) open(); });
    if (!always) input.addEventListener("blur", () => setTimeout(close, 120));
    list.addEventListener("pointerdown", e => e.preventDefault());
    list.addEventListener("click", e => {
      if (e.target.closest("a")) { close(); list.closest("dialog")?.close(); return; }
      const li = e.target.closest("[data-id]");
      if (li) { close(); onPick(li.dataset.id); }
    });
    input.addEventListener("keydown", e => {
      if (e.isComposing) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (list.hidden) open();
        if (!items.length) return;
        e.preventDefault();
        active = active < 0 ? (e.key === "ArrowDown" ? 0 : items.length - 1) : (active + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
        mark();
        input.setAttribute("aria-activedescendant", "sg-" + active);
        $("#sg-" + active, list)?.scrollIntoView({block: "nearest"});
      } else if (e.key === "Enter" && active >= 0) {
        e.preventDefault();
        const id = items[active].id; close(); onPick(id);
      } else if (e.key === "Escape" && !list.hidden && !always) { e.preventDefault(); close(); }
    });
    return {open, close};
  }
  const goDetail = id => goRoute("/mau/" + encodeURIComponent(id));
  const heroQuery = $("#heroQuery");
  attachSuggest(heroQuery, $("#heroSuggest"), {onPick: goDetail});
  $("#heroSearch").addEventListener("submit", e => {
    e.preventDefault();
    const q = heroQuery.value.trim();
    goRoute("slides" + (q ? "?q=" + encodeURIComponent(q) : ""));
  });

  // Hộp tìm nhanh (phím / hoặc Ctrl+K)
  const searchDialog = $("#searchDialog");
  const paletteQuery = $("#paletteQuery");
  const palette = attachSuggest(paletteQuery, $("#paletteList"), {always: true, onPick: id => { searchDialog.close(); goDetail(id); }});
  // Mở bằng phím tắt (/ hoặc Ctrl+K) thì hiện ngay, không chạy hiệu ứng; bấm chuột thì có hiệu ứng nhẹ
  function openSearch(e) {
    setMenu(false);
    searchDialog.classList.toggle("is-instant", e?.type === "keydown");
    if (!searchDialog.open) searchDialog.showModal();
    paletteQuery.value = "";
    palette.open();
    paletteQuery.focus();
  }
  $("#openSearch").addEventListener("click", openSearch);
  $('[data-tab="search"]').addEventListener("click", openSearch);
  searchDialog.addEventListener("click", e => { if (e.target === searchDialog || e.target.closest("[data-close-search]")) searchDialog.close(); });
  $(".palette-search", searchDialog).addEventListener("submit", e => {
    e.preventDefault();
    const q = paletteQuery.value.trim();
    searchDialog.close();
    goRoute("slides" + (q ? "?q=" + encodeURIComponent(q) : ""));
  });
  document.addEventListener("keydown", e => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable=true]");
    if ((e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k")) {
      if ($("dialog[open]") && !searchDialog.open) return;
      e.preventDefault();
      openSearch(e);
    }
  });

  /* ---------- Kho mẫu ---------- */
  const state = {category: "", price: "", sort: "", term: ""};
  const chips = $("#chips");
  chips.innerHTML = [["", "Tất cả"], ...[...categories].filter(([key]) => categoryCount(key) > 0).sort((a, b) => categoryCount(b[0]) - categoryCount(a[0]))].map(([key, label]) => '<button type="button" class="chip" data-category="' + key + '" aria-pressed="false">' + (key ? '<svg class="chip-ico" aria-hidden="true"><use href="assets/ui/cat-icons.svg#c-' + (CAT_ICONS.has(key) ? key : "bai-giang") + '"></use></svg>' : '') + esc(label) + '</button>').join("");
  const catalogQuery = $("#catalogQuery");
  const priceFilter = $("#priceFilter");
  const sortBy = $("#sortBy");

  /* Ô chọn tự vẽ thay cho danh sách mặc định của hệ điều hành. Ô select gốc vẫn giữ giá trị
     và sự kiện change, nên phần lọc phía dưới không đổi. Có phím mũi tên, Enter, Esc. */
  const selectSyncs = [];
  function enhanceSelect(select) {
    const wrap = select.closest(".select");
    if (!wrap) return;
    const name = select.getAttribute("aria-label") || "";
    select.tabIndex = -1;
    select.setAttribute("aria-hidden", "true");
    wrap.classList.add("is-custom");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "sel-btn";
    btn.setAttribute("aria-haspopup", "listbox");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<span class="sel-val"></span>' + icon("chevron-down");
    const menu = document.createElement("ul");
    menu.className = "sel-menu";
    menu.tabIndex = -1;
    menu.setAttribute("role", "listbox");
    menu.setAttribute("aria-label", name);
    menu.innerHTML = [...select.options].map((o, i) => '<li role="option" id="' + select.id + "-o" + i + '">' + esc(o.text) + icon("check") + "</li>").join("");
    wrap.append(btn, menu);
    const opts = $$("li", menu);
    let active = 0;
    const sync = () => {
      const i = Math.max(0, select.selectedIndex);
      $(".sel-val", btn).textContent = select.options[i].text;
      btn.setAttribute("aria-label", name + ": " + select.options[i].text);
      opts.forEach((li, j) => li.setAttribute("aria-selected", String(j === i)));
    };
    const setActive = i => {
      active = (i + opts.length) % opts.length;
      opts.forEach((li, j) => li.classList.toggle("is-active", j === active));
      menu.setAttribute("aria-activedescendant", opts[active].id);
    };
    const open = on => {
      wrap.classList.toggle("open", on);
      btn.setAttribute("aria-expanded", String(on));
      if (on) { setActive(Math.max(0, select.selectedIndex)); menu.focus({preventScroll: true}); }
    };
    const pick = i => {
      if (select.selectedIndex !== i) { select.selectedIndex = i; select.dispatchEvent(new Event("change", {bubbles: true})); }
      sync();
      open(false);
      btn.focus({preventScroll: true});
    };
    btn.addEventListener("click", () => open(!wrap.classList.contains("open")));
    btn.addEventListener("keydown", e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); open(true); } });
    menu.addEventListener("click", e => { const li = e.target.closest("li"); if (li) pick(opts.indexOf(li)); });
    menu.addEventListener("pointermove", e => { const li = e.target.closest("li"); if (li && !li.classList.contains("is-active")) setActive(opts.indexOf(li)); });
    menu.addEventListener("keydown", e => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setActive(active + (e.key === "ArrowDown" ? 1 : -1)); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); setActive(e.key === "Home" ? 0 : opts.length - 1); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(active); }
      else if (e.key === "Escape") { e.preventDefault(); open(false); btn.focus({preventScroll: true}); }
      else if (e.key === "Tab") open(false);
    });
    menu.addEventListener("focusout", e => { if (!wrap.contains(e.relatedTarget)) open(false); });
    document.addEventListener("pointerdown", e => { if (!wrap.contains(e.target)) open(false); });
    select.addEventListener("change", sync);
    sync();
    selectSyncs.push(sync);
  }
  enhanceSelect(priceFilter);
  enhanceSelect(sortBy);

  // Hàng chủ đề: mờ dần ở mép còn nội dung bị khuất, kéo ngang được bằng chuột
  const chipEdges = () => {
    const max = chips.scrollWidth - chips.clientWidth;
    chips.classList.toggle("fade-l", chips.scrollLeft > 4);
    chips.classList.toggle("fade-r", chips.scrollLeft < max - 4);
  };
  chips.addEventListener("scroll", chipEdges, {passive: true});
  new ResizeObserver(chipEdges).observe(chips);
  let chipDrag = null;
  chips.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button === 0) chipDrag = {x: e.clientX, left: chips.scrollLeft, moved: 0}; });
  addEventListener("pointermove", e => {
    if (!chipDrag) return;
    chipDrag.moved = Math.max(chipDrag.moved, Math.abs(e.clientX - chipDrag.x));
    if (chipDrag.moved > 5) { chips.scrollLeft = chipDrag.left - (e.clientX - chipDrag.x); chips.classList.add("dragging"); }
  });
  addEventListener("pointerup", () => { if (chipDrag) setTimeout(() => { chipDrag = null; chips.classList.toggle("dragging", false); }, 0); });
  chips.addEventListener("click", e => { if (chipDrag && chipDrag.moved > 5) { e.preventDefault(); e.stopPropagation(); } }, true);

  function browseHash() {
    const p = new URLSearchParams();
    if (state.category) p.set("chu-de", state.category);
    if (state.price) p.set("gia", state.price);
    if (state.sort) p.set("sap-xep", state.sort);
    if (state.term.trim()) p.set("q", state.term.trim());
    const s = p.toString();
    return "#slides" + (s ? "?" + s : "");
  }
  function readBrowse(params) {
    const c = params.get("chu-de"), pr = params.get("gia"), so = params.get("sap-xep");
    state.category = categories.has(c) ? c : "";
    state.price = ["mien-phi", "co-phi"].includes(pr) ? pr : "";
    state.sort = ["moi", "gia-tang", "gia-giam", "so-slide"].includes(so) ? so : "";
    state.term = params.get("q") || "";
    if (document.activeElement !== catalogQuery) catalogQuery.value = state.term;
    priceFilter.value = state.price;
    sortBy.value = state.sort;
    selectSyncs.forEach(f => f());
  }
  function renderCatalog() {
    let list = search(state.term).filter(item =>
      (!state.category || inCategory(item, state.category)) &&
      (state.price !== "mien-phi" || priceOf(item) === 0) &&
      (state.price !== "co-phi" || priceOf(item) > 0));
    if (state.sort === "moi") list = byNewest(list);
    if (state.sort === "gia-tang") list.sort((a, b) => priceOf(a) - priceOf(b));
    if (state.sort === "gia-giam") list.sort((a, b) => priceOf(b) - priceOf(a));
    if (state.sort === "so-slide") list.sort((a, b) => b.slides - a.slides);
    for (const chip of chips.children) chip.setAttribute("aria-pressed", String(chip.dataset.category === state.category));
    requestAnimationFrame(chipEdges);
    $("#resultCount").textContent = list.length + " mẫu";
    // Không có mẫu nào: nói rõ đang tìm gì, cho xóa bộ lọc hoặc nhờ thiết kế riêng, kèm 3 mẫu mới nhất để khách không bị cụt đường
    const what = state.term.trim() ? "“" + esc(state.term.trim()) + "”" : state.category && categories.get(state.category) ? esc(categories.get(state.category)) : "với bộ lọc này";
    $("#grid").innerHTML = list.map(cardHTML).join("") ||
      '<div class="empty">' + icon("search") + '<h3>Chưa có mẫu ' + what + '</h3><p>Kho đang có ' + products.length + ' mẫu. Bỏ bộ lọc để xem hết, hoặc gửi ý tưởng để Bslide thiết kế riêng cho bạn.</p>' +
      '<div class="empty-acts"><button type="button" class="btn" data-clear>Xem tất cả mẫu</button><a class="btn btn-ghost" href="#bao-gia">Thiết kế theo yêu cầu</a></div></div>' +
      '<h3 class="empty-more">Mẫu mới nhất</h3>' + byNewest(products).slice(0, 3).map(cardHTML).join("");
    glossReveal($("#grid"));
  }
  function commitBrowse() {
    goRoute(browseHash(), true);
    renderCatalog();
  }
  chips.addEventListener("click", e => { const b = e.target.closest("[data-category]"); if (!b) return; state.category = b.dataset.category; commitBrowse(); });
  priceFilter.addEventListener("change", () => { state.price = priceFilter.value; commitBrowse(); });
  sortBy.addEventListener("change", () => { state.sort = sortBy.value; commitBrowse(); });
  catalogQuery.addEventListener("input", () => { state.term = catalogQuery.value; commitBrowse(); });
  $("#catalogSearch").addEventListener("submit", e => { e.preventDefault(); catalogQuery.blur(); });
  $("#grid").addEventListener("click", e => { if (e.target.closest("[data-clear]")) { readBrowse(new URLSearchParams()); commitBrowse(); } });

  /* ---------- Giỏ hàng ---------- */
  const CART_KEY = "slide-cung-dat:gio-hang";
  let cart;
  try { cart = new Set((JSON.parse(localStorage.getItem(CART_KEY)) || []).filter(id => findById(id) && priceOf(findById(id)) > 0)); } catch { cart = new Set(); }
  const drawer = $("#cartDrawer");
  function syncCart(bump = false) {
    for (const el of $$(".cart-count")) {
      el.textContent = cart.size;
      if (bump) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
    }
    $("#openCart").setAttribute("aria-label", "Mở giỏ hàng, " + cart.size + " mẫu");
    for (const b of $$("[data-add]")) {
      const inCart = cart.has(b.dataset.add), p = findById(b.dataset.add);
      b.classList.toggle("in-cart", inCart);
      if (p && b.classList.contains("cart-add")) b.setAttribute("aria-label", (inCart ? "Đã có trong giỏ: " : "Thêm vào giỏ: ") + nameOf(p));
    }
    try { localStorage.setItem(CART_KEY, JSON.stringify([...cart])); } catch {}
    if (drawer.open) renderCart();
  }
  const cartItems = () => [...cart].map(findById).filter(Boolean);
  const cartTotal = () => cartItems().reduce((s, p) => s + priceOf(p), 0);
  let cartUndo = null, cartUndoTimer = 0;
  function renderCart() {
    const items = cartItems();
    const undo = cartUndo ? '<div class="cart-undo" role="status"><span>Đã bỏ <b>' + esc(cartUndo.name) + '</b> khỏi giỏ</span><button type="button" data-undo>Hoàn tác</button></div>' : "";
    $("#cartBody").innerHTML = undo + (items.length ? items.map(item =>
      '<div class="cart-line"><a href="#/mau/' + encodeURIComponent(item.id) + '"><img src="' + esc(item.cover) + '" alt=""></a><div><b>' + esc(nameOf(item)) + '</b><span class="price">' + priceLabel(item) + '</span></div>' +
      '<button type="button" class="icon-btn" data-remove="' + esc(item.id) + '" aria-label="Bỏ ' + esc(nameOf(item)) + ' khỏi giỏ">' + icon("trash") + '</button></div>').join("")
      : '<div class="cart-empty">' + icon("shopping-bag") + '<b>Giỏ hàng đang trống</b><p>Chọn một mẫu bạn thích rồi quay lại đây nhé.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>');
    $("#cartFoot").innerHTML = items.length
      ? '<div class="cart-total"><span>Tổng cộng</span><span class="price">' + money(cartTotal()) + '</span></div><a class="btn btn-lg btn-block" href="#thanh-toan">Tiếp tục thanh toán' + icon("arrow-right") + '</a>' +
        '<p class="cart-note">' + icon("qr-code") + (account.on ? "Quét mã VietQR, tải file ngay khi tiền về" : "Thanh toán chuyển khoản qua mã QR") + '</p>'
      : "";
  }
  function openCart() { setMenu(false); cartUndo = null; renderCart(); if (!drawer.open) drawer.showModal(); }
  document.addEventListener("click", e => { if (e.target.closest("[data-open-cart]")) openCart(); });
  // Sửa giỏ ngay ở bước 1 thanh toán: đóng giỏ thì tóm tắt đơn cập nhật theo (đơn đang chờ tiền thì để nguyên)
  drawer.addEventListener("close", () => { if (document.body.dataset.view === "checkout" && !loadOrder()) renderCheckout(); });
  function addToCart(item, {silent = false} = {}) {
    if (priceOf(item) === 0) return;
    if (owns(item)) { toast("Bạn đã mua mẫu này", {label: "Tải về", run: () => goRoute("tai-khoan")}); return; }
    const had = cart.has(item.id);
    cart.add(item.id);
    syncCart(!had);
    if (!had) track("gio", item.id);
    if (!silent) toast(had ? "Mẫu này đã có trong giỏ" : "Đã thêm vào giỏ hàng", {label: "Xem giỏ", run: openCart});
  }
  $("#openCart").addEventListener("click", openCart);
  // Ảnh bìa thu nhỏ bay theo đường cong vào nút giỏ hàng đang hiện (đầu trang hoặc thanh dưới trên điện thoại).
  function flyToCart(fromImg) {
    const target = [$("#openCart"), $('[data-tab="cart"]')].find(el => el && el.offsetParent !== null);
    if (!target || !fromImg || reduceMotion.matches) { target?.classList.add("got"); setTimeout(() => target?.classList.remove("got"), 600); return; }
    const a = fromImg.getBoundingClientRect(), t = target.getBoundingClientRect();
    const ghost = fromImg.cloneNode();
    ghost.className = "fly-ghost";
    Object.assign(ghost.style, {left: a.left + "px", top: a.top + "px", width: a.width + "px", height: a.height + "px"});
    document.body.append(ghost);
    const dx = t.left + t.width / 2 - (a.left + a.width / 2), dy = t.top + t.height / 2 - (a.top + a.height / 2);
    const anim = ghost.animate([
      {transform: "translate(0,0) scale(1)", opacity: 1, borderRadius: "14px"},
      {transform: "translate(" + dx * .45 + "px," + (dy * .45 - 90) + "px) scale(.45) rotate(-6deg)", opacity: 1, borderRadius: "18px", offset: .55},
      {transform: "translate(" + dx + "px," + dy + "px) scale(.08) rotate(-12deg)", opacity: .35, borderRadius: "40px"}
    ], {duration: 780, easing: "cubic-bezier(.45,.05,.3,1)"});
    let done = false;
    const land = () => { if (done) return; done = true; ghost.remove(); target.classList.remove("got"); void target.offsetWidth; target.classList.add("got"); setTimeout(() => target.classList.remove("got"), 700); };
    anim.onfinish = land;
    setTimeout(land, 1100); // phòng khi trình duyệt tạm dừng hoạt ảnh (tab ẩn)
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-add]");
    if (!b) return;
    e.preventDefault();
    const item = findById(b.dataset.add);
    if (!item) return;
    const had = cart.has(item.id);
    if (had && b.hasAttribute("data-go-cart") && !owns(item)) { openCart(); return; }
    b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
    if (!had) flyToCart(b.closest(".card, .spot-main")?.querySelector(".card-cover img, .spot-media img") || (b.closest("#detail") && $("#detail .pv-frame img:last-of-type")));
    addToCart(item);
  });
  $('[data-tab="cart"]').addEventListener("click", openCart);
  drawer.addEventListener("click", e => {
    if (e.target === drawer || e.target.closest("[data-close]") || e.target.closest("a")) { drawer.close(); return; }
    const rm = e.target.closest("[data-remove]");
    if (rm) {
      const it = findById(rm.dataset.remove);
      cart.delete(rm.dataset.remove);
      cartUndo = it ? {id: it.id, name: nameOf(it)} : null;
      clearTimeout(cartUndoTimer);
      cartUndoTimer = setTimeout(() => { cartUndo = null; if (drawer.open) $(".cart-undo", drawer)?.remove(); }, 8000);
      syncCart(); renderCart();
    }
    if (e.target.closest("[data-undo]") && cartUndo) { cart.add(cartUndo.id); cartUndo = null; syncCart(true); renderCart(); }
  });

  /* ---------- Trang chi tiết ---------- */
  // Đổi ảnh slide mượt: ảnh mới giải mã xong mới hiện, đè lên ảnh cũ (rõ dần, hết nhòe, thu từ hơi to về đúng cỡ,
  // lệch nhẹ theo hướng lật), xong thì bỏ ảnh cũ. Bấm nhanh liên tục thì chỉ ảnh bấm sau cùng được hiện.
  function swapSlide(box, src, alt, dir) {
    const cur = box.querySelector("img:last-of-type");
    box.dataset.want = src;
    if (cur && cur.getAttribute("src") === src) return;
    const img = new Image(1280, 720);
    img.alt = alt; img.decoding = "async"; img.src = src;
    const show = () => {
      if (box.dataset.want !== src) return;
      img.className = "sw-in";
      img.style.setProperty("--dx", (dir || 0) * 2.5 + "%");
      box.append(img);
      fitImage(img);
      let done = false;
      const finish = () => { if (done) return; done = true; box.querySelectorAll("img").forEach(el => { if (el !== img) el.remove(); }); img.classList.remove("sw-in"); };
      if (reduceMotion.matches) return finish();
      img.addEventListener("animationend", finish, {once: true});
      setTimeout(finish, 900);
    };
    (img.decode ? img.decode() : Promise.resolve()).then(show, show);
  }

  // Trình chiếu toàn màn hình (#lightbox): lật bằng phím mũi tên, vuốt, nút hai bên; thanh tiến độ ở đáy.
  const lightbox = $("#lightbox");
  const lbStage = $(".lb-stage", lightbox);
  let gallery = {images: [], index: 0, name: "", sync: null};
  function showLightbox(i) {
    const n = gallery.images.length;
    if (!n) return;
    const prev = gallery.index;
    gallery.index = (i + n) % n;
    const view = gallery.images[gallery.index];
    const dir = lightbox.open ? Math.sign(i - prev) : 0;
    swapSlide(lbStage, view.src, view.label + " · " + gallery.name, dir);
    $(".lb-name", lightbox).textContent = gallery.name;
    // Trang chi tiết: ảnh 0 là bìa, các slide đánh số từ 1
    $(".lb-caption", lightbox).textContent = !gallery.cover ? (gallery.index + 1) + " / " + n + " · " + view.label
      : gallery.index ? gallery.index + " / " + (n - 1) + " · " + view.label : view.label;
    $(".lb-prog i", lightbox).style.transform = "scaleX(" + ((gallery.index + 1) / n) + ")";
    lightbox.classList.toggle("is-single", n < 2);
    const buy = $(".lb-buy", lightbox);
    buy.hidden = !gallery.cta;
    if (gallery.cta) buy.innerHTML = gallery.cta.html;
    gallery.sync?.(gallery.index);
    if (!lightbox.open) lightbox.showModal();
  }
  $(".lb-prev", lightbox).addEventListener("click", () => showLightbox(gallery.index - 1));
  $(".lb-next", lightbox).addEventListener("click", () => showLightbox(gallery.index + 1));
  lightbox.addEventListener("click", e => {
    if (e.target.closest("[data-close]")) return closeShow();
    // Mua hoặc tải ngay từ trình chiếu: thu slide về trang rồi bấm nút tương ứng
    if (e.target.closest(".lb-buy")) { const run = gallery.cta?.run; closeShow(); if (run) setTimeout(run, 460); return; }
    // Bấm vào slide thì lật tiếp như khi trình chiếu thật; bấm ra nền tối thì thoát
    if (e.target.closest(".lb-stage") && gallery.images.length > 1) return showLightbox(gallery.index + 1);
    if (e.target === lightbox || e.target.classList.contains("lb-wrap")) closeShow();
  });
  lightbox.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); showLightbox(gallery.index - 1); }
    if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); showLightbox(gallery.index + 1); }
    if (e.key === "Home") showLightbox(0);
    if (e.key === "End") showLightbox(gallery.images.length - 1);
  });
  let touchX = null;
  lightbox.addEventListener("touchstart", e => { touchX = e.touches[0].clientX; }, {passive: true});
  lightbox.addEventListener("touchend", e => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 40) showLightbox(gallery.index + (dx < 0 ? 1 : -1));
    touchX = null;
  });

  // Mở trình chiếu: slide nở ra từ đúng chỗ của nó trên trang, nền tối dần lên; thoát thì slide thu về chỗ cũ.
  let lbFrom = null, lbClosing = false;
  const lbChrome = () => $$(".lb-top, .lb-foot, .lb-prev, .lb-next", lightbox);
  function openShow(i, fromEl) {
    const n = gallery.images.length;
    if (!n) return;
    // Ảnh đầu đặt sẵn (không chờ giải mã) để lúc nở ra không bị trống
    const v = gallery.images[((i % n) + n) % n];
    const first = new Image(1280, 720);
    first.src = v.src; first.alt = v.label + " · " + gallery.name;
    lbStage.replaceChildren(first);
    showLightbox(i);
    lbFrom = fromEl || null;
    if (!fromEl || reduceMotion.matches) return;
    const a = fromEl.getBoundingClientRect(), b = lbStage.getBoundingClientRect();
    if (!a.width || !b.width) return;
    const k = a.width / b.width;
    fromEl.style.visibility = "hidden";
    lbStage.animate([
      {transform: "translate(" + (a.left - b.left) + "px," + (a.top - b.top) + "px) scale(" + k + ")", borderRadius: 8 / k + "px"},
      {transform: "none", borderRadius: "12px"}
    ], {duration: 620, easing: "cubic-bezier(.16, 1, .3, 1)"});
    lightbox.animate([{backgroundColor: "rgba(5, 10, 18, 0)"}, {backgroundColor: "rgba(5, 10, 18, .985)"}], {duration: 460, easing: "ease-out"});
    lbChrome().forEach(el => el.animate([{opacity: 0}, {opacity: 1}], {duration: 320, delay: 260, easing: "ease-out", fill: "backwards"}));
  }
  function closeShow() {
    if (!lightbox.open || lbClosing) return;
    const to = lbFrom?.isConnected ? lbFrom.getBoundingClientRect() : null;
    const seen = to && to.width && to.bottom > 0 && to.top < innerHeight;
    if (reduceMotion.matches || !seen) return shutShow();
    lbClosing = true;
    const b = lbStage.getBoundingClientRect(), k = to.width / b.width;
    const anim = lbStage.animate([
      {transform: "none", borderRadius: "12px"},
      {transform: "translate(" + (to.left - b.left) + "px," + (to.top - b.top) + "px) scale(" + k + ")", borderRadius: 8 / k + "px"}
    ], {duration: 480, easing: "cubic-bezier(.5, 0, .2, 1)", fill: "forwards"});
    lightbox.animate([{backgroundColor: "rgba(5, 10, 18, .985)"}, {backgroundColor: "rgba(5, 10, 18, 0)"}], {duration: 480, easing: "ease-in", fill: "forwards"});
    lbChrome().forEach(el => el.animate([{opacity: 1}, {opacity: 0}], {duration: 160, fill: "forwards"}));
    const end = () => { if (lbClosing) shutShow(); };
    anim.onfinish = end;
    setTimeout(end, 800);
  }
  // Đóng hẳn và trả slide trên trang về ngay (sự kiện "close" của dialog có lúc tới trễ nên không chờ nó)
  function afterClose() {
    lbClosing = false;
    lightbox.getAnimations({subtree: true}).forEach(a => a.cancel());
    if (lbFrom) lbFrom.style.visibility = "";
    lbFrom = null;
  }
  function shutShow() { if (lightbox.open) lightbox.close(); afterClose(); }
  lightbox.addEventListener("cancel", e => { e.preventDefault(); closeShow(); });
  // Sự kiện "close" tới trễ sau khi đã mở lại thì bỏ qua
  lightbox.addEventListener("close", () => { if (!lightbox.open) afterClose(); });
  // Đổi trang (kể cả nút quay lại trên điện thoại) thì thoát trình chiếu
  addEventListener("hashchange", () => { if (lightbox.open) shutShow(); });

  /* Hỏi đáp ngắn ở trang chi tiết và thanh toán: chép lại các câu trong mục hỏi đáp trang chủ (#faq trong index.html),
     để sửa nội dung một chỗ là đổi khắp nơi. Câu nói về thanh toán tự động chỉ dùng khi web chạy cùng máy chủ. */
  function faqHTML(indexes, title) {
    const all = $$('main[data-page="home"] .faq details');
    // Câu 0, 1, 3 nói về thanh toán tự động, Mẫu của tôi: chỉ dùng khi web chạy cùng máy chủ
    const picked = indexes.filter(i => account.on || ![0, 1, 3].includes(i)).map(i => all[i]).filter(Boolean);
    if (!picked.length) return "";
    return '<div class="mini-faq"><h3>' + esc(title) + '</h3><div class="faq">' + picked.map(d => { const c = d.cloneNode(true); c.removeAttribute("open"); c.removeAttribute("id"); return c.outerHTML; }).join("") + '</div></div>';
  }
  // Tải xong mẫu miễn phí: gợi ý bước tiếp (mẫu cùng chủ đề, làm slide riêng). Trình duyệt trong app Zalo, Facebook, TikTok
  // hay chặn lưu tệp dù trang báo xong, nên nhắc mở bằng Chrome hoặc Safari và có nút chép link.
  function afterDownload(item, page) {
    track("tai", item.id);
    const st = $("#dlStatus");
    if (inAppBrowser && st) st.textContent = "Chưa thấy tệp? Trình duyệt trong Zalo, Facebook thường chặn lưu tệp. Mở trang này bằng Chrome hoặc Safari rồi bấm tải lại.";
    else toast("Đã tải xong " + nameOf(item));
    if (!st || $(".dl-next", page)) return;
    const box = document.createElement("div");
    box.className = "dl-next";
    box.innerHTML = (inAppBrowser ? '<button type="button" class="btn btn-block" data-copy-link>' + icon("copy") + 'Chép link trang</button>' : "") +
      '<p><b>Cần thêm slide cho bài này?</b> Xem các mẫu ' + esc(item.cat) + ' khác, hoặc để Bslide làm riêng theo nội dung của bạn.</p>' +
      '<div class="dl-acts"><a class="btn btn-ghost" href="#slides?chu-de=' + slug(item.cat) + '">Mẫu ' + esc(item.cat) + '</a><a class="btn btn-ghost" href="#bao-gia">Thiết kế theo yêu cầu</a></div>';
    st.after(box);
  }
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-copy-link]");
    if (b) copyText(b.dataset.copyLink || location.href).then(ok => toast(ok ? "Đã chép link, mở bằng Chrome hoặc Safari" : "Chưa chép được link", null, !ok));
  });
  // Trình duyệt trong app Zalo, Facebook: nhắc mở bằng Chrome hoặc Safari nếu bấm tải mà không thấy tệp
  const appNote = url => !inAppBrowser ? "" : '<div class="notice app-note">' + icon("download") + '<span><b>Bấm tải mà không thấy tệp?</b> Trình duyệt trong Zalo, Facebook hay chặn lưu tệp. Mở trang Mẫu của tôi bằng Chrome hoặc Safari, đăng nhập cùng email để tải.</span>' +
    '<button type="button" class="btn btn-ghost" data-copy-link="' + esc(url) + '">' + icon("copy") + 'Chép link</button></div>';
  /* ---------- Đánh giá mẫu (Bản 23) ----------
     Chỉ khách đã mua mẫu mới viết được (máy chủ kiểm tra bảng purchases), mỗi khách một đánh giá, sửa và xóa được.
     Trang chi tiết: dòng sao nhỏ dưới tên mẫu (bấm thì cuộn tới), mục "Đánh giá từ khách đã mua" gồm điểm trung bình,
     thanh tỉ lệ 5→1 sao, ô viết đánh giá, danh sách (5 cái đầu, "Xem thêm"). Chưa có đánh giá nào và khách không viết được thì ẩn cả mục.
     #/mau/<id>?danh-gia mở trang rồi cuộn tới ô viết (link "Đánh giá" ở Mẫu của tôi). */
  const STAR = '<svg class="st" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.84 5.76 6.36.92-4.6 4.49 1.09 6.33L12 17.31 6.31 20.3l1.09-6.33-4.6-4.49 6.36-.92z"/></svg>';
  const STAR_WORDS = ["", "Rất tệ", "Chưa tốt", "Tạm được", "Tốt", "Rất tốt"];
  const starsHTML = (n, cls = "") => '<span class="stars' + cls + '" style="--v:' + (n / 5 * 100).toFixed(1) + '%" role="img" aria-label="' + String(n.toFixed(1)).replace(".", ",") + ' trên 5 sao"><span>' + STAR.repeat(5) + '</span><span class="stars-on">' + STAR.repeat(5) + "</span></span>";
  const avgText = n => n.toFixed(1).replace(".", ",");
  let reviewsReq = 0;

  async function loadReviews(item, page) {
    const box = $(".reviews", page), mini = $(".rv-mini", page);
    if (!box || !account.on) return;
    const req = ++reviewsReq;
    let data;
    try { data = await api("reviews/" + encodeURIComponent(item.id)); } catch { return; }
    if (req !== reviewsReq || !box.isConnected) return;
    const list = data.reviews, n = list.length;
    const avg = n ? list.reduce((s, r) => s + r.stars, 0) / n : 0;
    if (mini) {
      mini.hidden = !n;
      if (n) mini.innerHTML = starsHTML(avg, " is-sm") + "<b>" + avgText(avg) + "</b><span>" + n + " đánh giá</span>";
    }
    const loggedOut = !account.user;
    if (!n && !data.canReview && !(loggedOut && priceOf(item) > 0)) { box.hidden = true; return; }
    box.hidden = false;
    const counts = [5, 4, 3, 2, 1].map(k => [k, list.filter(r => r.stars === k).length]);
    const head = n
      ? '<div class="rv-score"><b>' + avgText(avg) + "</b>" + starsHTML(avg) + "<small>" + n + " đánh giá từ khách đã mua</small></div>" +
        '<ul class="rv-bars" aria-label="Phân bố số sao">' + counts.map(([k, c]) => '<li><span>' + k + STAR + '</span><i style="--w:' + (c / n * 100).toFixed(1) + '%"></i><small>' + c + "</small></li>").join("") + "</ul>"
      : '<div class="rv-score is-empty">' + starsHTML(0) + "<small>Chưa có đánh giá nào</small></div>";
    let write = "";
    if (data.canReview) write = data.mine && !box.dataset.editing ? mineHTML(data.mine) : formHTML(data.mine, n);
    else if (loggedOut && priceOf(item) > 0) write = '<div class="rv-note">' + icon("shield-check") + '<p>Chỉ khách đã mua mẫu mới viết được đánh giá. <button type="button" class="link-btn" data-rv-login>Đăng nhập</button> nếu bạn đã mua.</p></div>';
    const shown = Number(box.dataset.more || 5);
    const items = list.map(r => '<li class="rv-item' + (r.mine ? " is-mine" : "") + '">' + avatarHTML(r) +
      '<div><p class="rv-who"><b>' + esc(r.name) + '</b><span class="rv-ok">' + icon("check") + "Đã mua mẫu</span></p>" +
      '<p class="rv-meta">' + starsHTML(r.stars, " is-sm") + "<span>" + accDate(r.at) + (r.edited ? " · đã sửa" : "") + "</span></p>" +
      (r.text ? '<p class="rv-text">' + esc(r.text).replace(/\n/g, "<br>") + "</p>" : "") + "</div></li>");
    box.innerHTML = '<h2 id="rvTitle">Đánh giá từ khách đã mua</h2><div class="rv-grid"><div class="rv-side">' + head + write + "</div>" +
      '<div class="rv-list">' + (n ? '<ul>' + items.slice(0, shown).join("") + "</ul>" + (n > shown ? '<button type="button" class="btn btn-ghost rv-more">Xem thêm ' + Math.min(5, n - shown) + " đánh giá</button>" : "")
        : '<p class="rv-first">' + (data.canReview ? "Bạn đã mua mẫu này. Đánh giá đầu tiên của bạn giúp người sau chọn mẫu dễ hơn." : "Mẫu này chưa có đánh giá. Khách mua mẫu sẽ viết đánh giá ở đây.") + "</p>") + "</div></div>";
    wireReviews(item, page, box, data);
  }

  function formHTML(mine, n) {
    const v = mine?.stars || 0;
    return '<form class="rv-form" novalidate><h3>' + (mine ? "Sửa đánh giá của bạn" : n ? "Viết đánh giá" : "Viết đánh giá đầu tiên") + "</h3>" +
      '<div class="rv-pick-row"><div class="rv-pick" role="radiogroup" aria-label="Số sao">' + [1, 2, 3, 4, 5].map(k =>
        '<label' + (k <= v ? ' class="on"' : "") + '><input type="radio" name="stars" value="' + k + '"' + (k === v ? " checked" : "") + ' aria-label="' + k + " sao, " + STAR_WORDS[k] + '">' + STAR + "</label>").join("") +
      '</div><span class="rv-word" aria-hidden="true">' + (STAR_WORDS[v] || "Chọn số sao") + "</span></div>" +
      '<label class="rv-label"><span>Nhận xét (không bắt buộc)</span><textarea name="text" rows="4" maxlength="1000" placeholder="Mẫu dùng cho việc gì, chỉnh sửa có dễ không, điều bạn thích…">' + esc(mine?.text || "") + "</textarea></label>" +
      '<div class="rv-actions"><button class="btn" type="submit">' + (mine ? "Lưu đánh giá" : "Gửi đánh giá") + "</button>" + (mine ? '<button class="btn btn-ghost" type="button" data-rv-cancel>Hủy</button>' : "") +
      '<p class="status-line" role="status"></p></div><p class="rv-fine">Tên hiện ngắn gọn (ví dụ "Nguyễn Văn A."), không hiện email.</p></form>';
  }
  const mineHTML = m => '<div class="rv-mine"><p><b>Đánh giá của bạn</b>' + (m.hidden ? '<span class="pill">Đang ẩn</span>' : "") + "</p>" + starsHTML(m.stars, " is-sm") +
    (m.text ? '<p class="rv-text">' + esc(m.text).replace(/\n/g, "<br>") + "</p>" : "") +
    '<div class="rv-actions"><button class="btn btn-ghost" type="button" data-rv-edit>' + icon("pencil") + 'Sửa</button><button class="btn btn-ghost rv-del" type="button" data-rv-del>Xóa</button></div></div>';

  function wireReviews(item, page, box, data) {
    box.onclick = async e => {
      if (e.target.closest("[data-rv-login]")) { openAuth(curRoute()); return; }
      if (e.target.closest(".rv-more")) { box.dataset.more = Number(box.dataset.more || 5) + 5; loadReviews(item, page); return; }
      if (e.target.closest("[data-rv-edit]")) { box.dataset.editing = "1"; await loadReviews(item, page); $(".rv-pick input:checked", box)?.focus(); return; }
      if (e.target.closest("[data-rv-cancel]")) { delete box.dataset.editing; loadReviews(item, page); return; }
      const del = e.target.closest("[data-rv-del]");
      if (del) {
        if (!del.dataset.sure) { del.dataset.sure = "1"; del.textContent = "Bấm lần nữa để xóa"; setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = "Xóa"; } }, 3500); return; }
        try { await postApi("reviews", {id: item.id, remove: true}); toast("Đã xóa đánh giá"); loadReviews(item, page); } catch (err) { toast(err.message); }
      }
    };
    const form = $(".rv-form", box);
    if (!form) return;
    const pick = $(".rv-pick", form), word = $(".rv-word", form), labels = $$("label", pick);
    const paint = k => { labels.forEach((l, i) => l.classList.toggle("on", i < k)); word.textContent = STAR_WORDS[k] || "Chọn số sao"; };
    const val = () => Number($("input:checked", pick)?.value || 0);
    labels.forEach((l, i) => l.addEventListener("pointerenter", () => paint(i + 1)));
    pick.addEventListener("pointerleave", () => paint(val()));
    pick.addEventListener("change", e => { paint(val()); e.target.closest("label").animate?.([{transform: "scale(1.3)"}, {transform: "scale(1)"}], {duration: 260, easing: "cubic-bezier(.23,1,.32,1)"}); });
    form.onsubmit = async e => {
      e.preventDefault();
      const status = $(".status-line", form), btn = $("button[type=submit]", form);
      if (!val()) return formError(status, "Chọn số sao trước đã.", $("input", pick));
      btn.disabled = true; formBusy(status, "Đang gửi…");
      try {
        await postApi("reviews", {id: item.id, stars: val(), text: form.text.value});
        delete box.dataset.editing;
        toast(data.mine ? "Đã lưu đánh giá" : "Cảm ơn bạn đã đánh giá");
        await loadReviews(item, page);
      } catch (err) { formError(status, err.message || "Chưa gửi được. Kiểm tra mạng rồi bấm lại."); btn.disabled = false; }
    };
  }

  function renderDetail(id) {
    const page = $("#detail");
    const item = findById(id);
    document.body.classList.remove("has-buybar");
    if (!item) {
      page.innerHTML = '<div class="empty"><h1>Không tìm thấy mẫu này</h1><p>Có thể mẫu đã được đổi tên hoặc gỡ xuống.</p><a class="btn" href="#slides">Về kho mẫu</a></div>';
      return;
    }
    document.title = nameOf(item) + " · Bslide";
    // Bản 26 (Đạt yêu cầu 12/12/2026): khung xem chỉ có ảnh slide 16:9, bỏ bìa vuông (đổi từ slide sang bìa bị khựng, ảnh lệch tỉ lệ).
    // Mẫu chưa có ảnh slide nào thì mới hiện bìa (hasCover), đánh số như cũ: ảnh 0 là bìa.
    const hasCover = !(item.previews || []).length;
    const images = hasCover ? [{label: "Bìa", src: item.cover}] : item.previews.slice();
    const start = 0;
    const slideCount = hasCover ? 0 : images.length;
    const no = i => hasCover ? i : i + 1;
    const atCount = k => hasCover ? "" : no(k) + " / " + slideCount;
    const free = priceOf(item) === 0;
    const owned = !free && owns(item);
    const ctaOf = owned ? {html: icon("download") + "Tải mẫu đã mua", sel: ".buy-actions a[download]"}
      : free ? (item.sample ? {html: icon("download") + "Tải miễn phí", sel: "[data-download]"} : null)
      : {html: icon("zap") + "Mua ngay · " + priceLabel(item), sel: "[data-buy]"};
    gallery = {images, index: start, name: nameOf(item), cover: hasCover, cta: ctaOf && {html: ctaOf.html, run: () => $(ctaOf.sel, page)?.click()}};
    const ownedAction = '<a class="btn btn-lg btn-block" href="' + downloadUrl(item) + '" download>' + icon("download") + 'Tải mẫu đã mua</a>';
    const actions = owned ? ownedAction + '<a class="btn btn-ghost btn-lg btn-block" href="#tai-khoan">Mẫu của tôi</a>' : free
      ? (item.sample ? '<button class="btn btn-lg btn-block" type="button" data-download>' + icon("download") + 'Tải miễn phí' + (item.sample?.size ? ' (' + Math.ceil(item.sample.size / 1048576) + ' MB)' : "") + '</button>' : '<a class="btn btn-lg btn-block" href="#bao-gia">' + icon("message-circle") + 'Liên hệ nhận file</a>')
      : '<button class="btn btn-lg btn-block" type="button" data-buy>' + icon("zap") + 'Mua ngay · ' + priceLabel(item) + '</button><button class="btn btn-ghost btn-lg btn-block d-add' + (cart.has(item.id) ? " in-cart" : "") + '" type="button" data-add="' + esc(item.id) + '" data-go-cart><span class="lbl-add">' + icon("shopping-bag") + 'Thêm vào giỏ</span><span class="lbl-in">' + icon("check") + 'Đã có trong giỏ, xem giỏ</span></button>';
    const specs = [
      item.code && ["Mã mẫu", item.code],
      ["Chủ đề", item.cat],
      item.subject && ["Môn học", item.subject],
      ["Số slide", item.slides + " slide"],
      ["Định dạng", "PowerPoint (.pptx)"],
      ["Tỉ lệ", "16:9"],
      item.sample && ["Dung lượng", Math.ceil(item.sample.size / 1048576) + " MB"]
    ].filter(Boolean);
    const mine = new Set(catsOf(item));
    const related = products.filter(p => p.id !== item.id)
      .map((p, i) => ({p, i, n: catsOf(p).filter(c => mine.has(c)).length + (p.cat === item.cat ? .5 : 0)}))
      .sort((a, b) => b.n - a.n || a.i - b.i).slice(0, 3).map(r => r.p);
    // Khung xem như cửa sổ PowerPoint: thanh tên tệp, cột slide nhỏ bên trái, slide nằm trên nền xám làm việc,
    // thanh trạng thái có nút Trình chiếu. Mẫu có ít ảnh hơn số slide thì ô cuối cột ghi số slide còn lại, mời nhắn Zalo xem thêm.
    const zl = typeof zaloLink === "function" ? zaloLink() : "";
    const rest = Math.max(0, (+item.slides || 0) - slideCount);
    const multi = images.length > 1;
    const moreTile = !rest ? "" : free && item.sample
      ? '<button type="button" class="pv-more" data-go-dl aria-label="Còn ' + rest + ' slide trong tệp, tải miễn phí để xem đủ"><b>+' + rest + '</b><span>slide nữa</span><small>Tải về để xem đủ</small></button>'
      : (zl ? '<a class="pv-more" href="' + esc(zl) + '" target="_blank" rel="noopener" aria-label="Còn ' + rest + ' slide trong tệp, nhắn Zalo để xem thêm ảnh">' : '<span class="pv-more">') +
      '<b>+' + rest + '</b><span>slide nữa</span><small>' + (zl ? "Nhắn Zalo xem thêm" : "trong tệp") + '</small>' + (zl ? "</a>" : "</span>");
    const viewer =
      '<div class="pv' + (multi ? " is-multi" : "") + (!multi && !rest ? " no-rail" : "") + '">' +
        '<div class="pv-bar"><span class="ed-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="pv-file"><img src="assets/ui/pptx-sm.webp" alt="" width="16" height="16"><span>' + esc(nameOf(item)) + '.pptx</span></span></div>' +
        '<div class="pv-body">' +
          '<div class="pv-rail"><div class="pv-rail-in" role="group" aria-label="Chọn slide">' +
            images.map((v, i) => '<button type="button"' + (hasCover ? ' class="is-cover"' : "") + ' data-i="' + i + '" aria-label="Xem ' + esc(v.label) + '"' + (i === start ? ' aria-current="true"' : "") + '><span class="pv-no">' + (hasCover ? "" : i + 1) + '</span><span class="pv-thumb"><img src="' + esc(v.src) + '" alt="" width="320" height="' + (hasCover ? 320 : 180) + '"' + (i > 4 ? ' loading="lazy"' : "") + '></span></button>').join("") +
            moreTile +
          '</div></div>' +
          '<div class="pv-stage">' +
            '<button type="button" class="pv-frame" aria-label="' + (multi ? "Trình chiếu toàn màn hình" : "Phóng to ảnh") + '"><img src="' + esc(images[start].src) + '" alt="' + esc(images[start].label + " · " + nameOf(item)) + '" width="1280" height="720"></button>' +
            (multi ? '<button type="button" class="pv-nav prev" aria-label="Slide trước">' + icon("chevron-left") + '</button><button type="button" class="pv-nav next" aria-label="Slide sau">' + icon("chevron-right") + '</button>' : "") +
          '</div>' +
        '</div>' +
        '<div class="pv-status"><span class="pv-at"><b>' + esc(images[start].label) + '</b>' + (multi ? '<span>' + atCount(start) + '</span>' : "") + '</span>' +
          '<span class="pv-meta">' + item.slides + ' slide · 16:9</span>' +
          '<button type="button" class="pv-play" data-play>' + icon(multi ? "presentation" : "maximize") + '<span>' + (multi ? "Trình chiếu" : "Phóng to") + '</span></button></div>' +
      '</div>';
    const paragraphs = String(item.description || "").split(/\n+/).filter(Boolean).map(t => "<p>" + esc(t) + "</p>").join("");
    page.innerHTML =
      '<nav class="crumbs" aria-label="Vị trí"><a href="#/">Trang chủ</a><span aria-hidden="true">/</span><a href="#slides?chu-de=' + slug(item.cat) + '">' + esc(item.cat) + '</a><span aria-hidden="true">/</span><span>' + esc(nameOf(item)) + '</span></nav>' +
      '<div class="detail-layout"><div class="d-gallery">' + viewer + '</div>' +
      '<aside class="buy-box"><h1>' + esc(nameOf(item)) + '</h1>' + (account.on ? '<button type="button" class="rv-mini" hidden aria-label="Xem đánh giá"></button>' : "") +
        '<div class="buy-price"><span class="price">' + priceLabel(item) + '</span></div>' +
        '<div class="buy-actions">' + actions + '</div><p class="status-line" id="dlStatus" role="status"></p>' +
        '<dl class="specs">' + specs.map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join("") + '</dl>' +
        '<div class="assure">' + (free ? "" : account.on
          ? '<div>' + icon("qr-code") + 'Quét mã QR, tải file ngay khi tiền về</div><div>' + icon("download") + 'Tải lại bất cứ lúc nào trong Mẫu của tôi</div>'
          : '<div>' + icon("shield-check") + 'Thanh toán chuyển khoản qua mã QR</div>') +
        '<div>' + icon("pencil") + 'Sửa chữ, ảnh, màu trong PowerPoint</div><div>' + icon("message-circle") + 'Hỗ trợ qua Zalo khi cần</div></div>' +
      '</aside>' +
      '<section class="detail-desc"><h2>Mô tả mẫu</h2>' + paragraphs + faqHTML(free ? [2] : [0, 1, 2], "Hỏi nhanh") + '</section></div>' +
      (account.on ? '<section class="reviews" aria-labelledby="rvTitle" hidden></section>' : "") +
      '<section class="related"><h2>Có thể bạn cũng thích</h2><div class="grid">' + related.map(cardHTML).join("") + '</div></section>' +
      '<div class="buy-bar">' + '<div><span class="price" style="font-size:1.2rem">' + priceLabel(item) + '</span><br><small style="color:var(--muted)">' + item.slides + ' slide' + (free && item.sample?.size ? ", " + Math.ceil(item.sample.size / 1048576) + " MB" : "") + '</small></div>' +
        (owned ? '<a class="btn" href="' + downloadUrl(item) + '" download>' + icon("download") + 'Tải về</a>' : free ? (item.sample ? '<button class="btn" type="button" data-download>' + icon("download") + 'Tải miễn phí</button>' : '<a class="btn" href="#bao-gia">Liên hệ</a>')
              : '<div style="display:grid;grid-template-columns:auto 1fr;gap:8px"><button class="btn btn-ghost d-add' + (cart.has(item.id) ? " in-cart" : "") + '" type="button" data-add="' + esc(item.id) + '" data-go-cart aria-label="Thêm vào giỏ"><span class="lbl-add">' + icon("shopping-bag") + '</span><span class="lbl-in">' + icon("check") + '</span></button><button class="btn" type="button" data-buy>Mua ngay</button></div>') +
      '</div>';
    document.body.classList.add("has-buybar");
    // Đánh giá: tải sau khi dựng trang; ?danh-gia thì cuộn tới ô viết
    if (account.ready && account.on) loadReviews(item, page).then(() => {
      if (!/[?&]danh-gia/.test(curRoute())) return;
      const box = $(".reviews", page);
      if (box && !box.hidden) setTimeout(() => { box.scrollIntoView({behavior: reduceMotion.matches ? "instant" : "smooth", block: "start"}); $(".rv-pick input", box)?.focus({preventScroll: true}); }, 350);
    });
    $(".rv-mini", page)?.addEventListener("click", () => $(".reviews", page)?.scrollIntoView({behavior: reduceMotion.matches ? "instant" : "smooth", block: "start"}));

    // Khung xem slide: bấm ảnh nhỏ, nút hai bên, vuốt hoặc phím mũi tên (khi đang chọn khung) để đổi slide
    const pv = $(".pv", page), frame = $(".pv-frame", pv), stage = $(".pv-stage", pv);
    const setImage = i => {
      const prev = gallery.index;
      gallery.index = (i + images.length) % images.length;
      const v = images[gallery.index];
      swapSlide(frame, v.src, v.label + " · " + nameOf(item), Math.sign(i - prev));
      sync(gallery.index);
    };
    function sync(k) {
      const at = $(".pv-at", pv);
      at.firstChild.textContent = images[k].label;
      if (at.children[1]) at.children[1].textContent = atCount(k);
      $$(".pv-rail button", pv).forEach((b, j) => b.setAttribute("aria-current", String(j === k)));
      const b = $('.pv-rail [data-i="' + k + '"]', pv), rail = $(".pv-rail-in", pv);
      // Cuộn cột ảnh nhỏ tới slide đang xem mà không kéo cả trang
      if (b && rail) {
        const r = rail.getBoundingClientRect(), q = b.getBoundingClientRect();
        if (q.top < r.top || q.bottom > r.bottom) rail.scrollTop += q.top - r.top - 8;
        if (q.left < r.left || q.right > r.right) rail.scrollLeft += q.left - r.left - 8;
      }
    }
    // Khi trình chiếu lật slide thì khung xem ở trang cũng đổi theo, thoát ra là thấy đúng slide vừa xem
    gallery.sync = k => { if (frame.isConnected && $(".pv-frame img:last-of-type", pv)?.getAttribute("src") !== images[k].src) { swapSlide(frame, images[k].src, images[k].label + " · " + nameOf(item), 0); sync(k); } };
    stage.addEventListener("click", e => {
      if (e.target.closest(".prev")) return setImage(gallery.index - 1);
      if (e.target.closest(".next")) return setImage(gallery.index + 1);
      openShow(gallery.index, frame);
    });
    frame.addEventListener("keydown", e => {
      if (multi && e.key === "ArrowLeft") { e.preventDefault(); setImage(gallery.index - 1); }
      if (multi && e.key === "ArrowRight") { e.preventDefault(); setImage(gallery.index + 1); }
    });
    $(".pv-rail", pv).addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) setImage(Number(b.dataset.i)); });
    $("[data-play]", pv).addEventListener("click", () => openShow(gallery.index, frame));
    let sx = null;
    stage.addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, {passive: true});
    stage.addEventListener("touchend", e => { if (sx === null || !multi) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 40) setImage(gallery.index + (dx < 0 ? 1 : -1)); sx = null; });
    page.onclick = e => {
      // "Mua ngay" chỉ thanh toán đúng mẫu này, giỏ hàng giữ nguyên
      if (e.target.closest("[data-buy]")) goRoute("thanh-toan?mau=" + encodeURIComponent(item.id));
      if (e.target.closest("[data-download]") && item.sample)
        downloadSample(item.sample, $$("[data-download]", page), $("#dlStatus")).then(ok => { if (ok) afterDownload(item, page); });
      if (e.target.closest("[data-go-dl]")) {
        const b = $$("[data-download]", page).find(x => x.getClientRects().length);
        if (b) { b.scrollIntoView({block: "nearest", behavior: reduceMotion.matches ? "instant" : "smooth"}); b.focus({preventScroll: true}); b.classList.remove("pulse"); void b.offsetWidth; b.classList.add("pulse"); }
      }
    };
  }

  /* ---------- Tài khoản: chỉ bật khi web chạy cùng máy chủ Bslide (thư mục may-chu) ---------- */
  const account = {ready: false, on: false, user: null, google: false, facebook: false, owned: new Set(), orders: []};
  async function api(path, opts = {}) {
    const res = await fetch("/api/" + path, {credentials: "same-origin", ...opts, headers: opts.body ? {"content-type": "application/json"} : {}});
    let data = {};
    try { data = await res.json(); } catch {}
    if (!res.ok) throw new Error(data.error || "Có lỗi, thử lại sau.");
    return data;
  }
  const postApi = (path, data) => api(path, {method: "POST", body: JSON.stringify(data || {})});
  async function loadMe() {
    account.on = false;
    account.ready = true;
    for (const el of $$("[data-account]")) el.hidden = true;
  }
  const owns = item => account.owned.has(item.id);
  const downloadUrl = item => "/api/download/" + encodeURIComponent(item.id);

  /* ---------- Đếm lượt truy cập (Bản 17) ----------
     Gửi vài sự kiện nhỏ về /api/xem bằng sendBeacon: lượt truy cập (mỗi phiên một lần, kèm nguồn khách và loại máy),
     trang đang xem, mẫu được xem, thêm giỏ, tải miễn phí, từ khóa tìm, bấm liên hệ. Không dùng cookie, không gửi email
     hay mã nhận diện; máy chủ chỉ cộng số đếm theo ngày. Chỉ gửi khi có máy chủ (account.on).
     Máy của Bslide không muốn bị đếm: mở bslide.com/?khong-dem=1 một lần trên trình duyệt đó (?khong-dem=0 để đếm lại). */
  const track = (() => {
    const q = [];
    let timer = 0;
    const keep = (s, k, v) => { try { return v === undefined ? s.getItem(k) : s.setItem(k, v); } catch { return null; } };
    const qs = new URLSearchParams(location.search);
    if (qs.has("khong-dem")) {
      try { qs.get("khong-dem") === "0" ? localStorage.removeItem("bsl:khong-dem") : localStorage.setItem("bsl:khong-dem", "1"); } catch {}
      const off = qs.get("khong-dem") !== "0";
      qs.delete("khong-dem");
      history.replaceState(null, "", location.pathname + (qs.toString() ? "?" + qs : "") + location.hash);
      setTimeout(() => toast(off ? "Trình duyệt này sẽ không được đếm lượt xem" : "Trình duyệt này được đếm lượt xem trở lại"), 1200);
    }
    function flush() {
      timer = 0;
      if (!q.length) return;
      if (!account.ready) { timer = setTimeout(flush, 400); return; }
      const e = q.splice(0, 10);
      if (account.on && keep(localStorage, "bsl:khong-dem") !== "1") {
        const body = JSON.stringify({e});
        if (!(navigator.sendBeacon && navigator.sendBeacon("/api/xem", body))) fetch("/api/xem", {method: "POST", body, keepalive: true, credentials: "same-origin"}).catch(() => {});
      }
      if (q.length) flush();
    }
    // Khách đến từ đâu: tham số utm_source, trang dẫn tới, hoặc trình duyệt bên trong app (Zalo, Facebook, TikTok)
    function sourceOf() {
      const ua = navigator.userAgent;
      let host = "";
      try { host = new URL(document.referrer).hostname; } catch {}
      if (host === location.hostname) host = "";
      const hint = (qs.get("utm_source") || "") + " " + host + " " + (/\bZalo/i.test(ua) ? "zalo" : /FBAN|FBAV|FB_IAB|Instagram/i.test(ua) ? "facebook" : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? "tiktok" : "");
      const rules = [["zalo", /zalo/i], ["facebook", /facebook|\bfb\b|fb\.|instagram|messenger/i], ["tiktok", /tiktok/i], ["youtube", /youtube|youtu\.be/i], ["google", /google/i], ["coc-coc", /coccoc/i], ["bing", /bing/i]];
      for (const [k, re] of rules) if (re.test(hint)) return k;
      return hint.trim() ? "khac" : "truc-tiep";
    }
    function track(k, v = "") {
      q.push({k, v: String(v)});
      if (!timer) timer = setTimeout(flush, 300);
    }
    if (!keep(sessionStorage, "bsl:visit")) {
      keep(sessionStorage, "bsl:visit", "1");
      track("visit");
      if (!keep(localStorage, "bsl:seen")) { keep(localStorage, "bsl:seen", "1"); track("new"); }
      track("src", sourceOf());
      track("dev", matchMedia("(pointer: coarse)").matches || innerWidth < 820 ? "dien-thoai" : "may-tinh");
    }
    addEventListener("pagehide", () => { if (q.length && account.ready) { clearTimeout(timer); flush(); } });
    return track;
  })();
  // Trang đang xem: mỗi lần sang trang khác (đổi bộ lọc trong kho mẫu không tính thêm), mẫu được xem, từ khóa tìm
  let trackedPage = "", trackedTerm = "";
  function trackRoute(r) {
    const key = r.page + ":" + (r.detailId || "");
    if (key !== trackedPage) {
      trackedPage = key;
      track("view", r.page);
      if (r.page === "detail" && findById(r.detailId)) track("mau", r.detailId);
    }
    const term = r.page === "catalog" ? String(state.term || "").trim() : "";
    if (term && term.toLowerCase() !== trackedTerm) { trackedTerm = term.toLowerCase(); track(search(term).length ? "tim" : "tim0", term); }
  }
  // Bấm liên hệ (Zalo, Messenger, email) ở bất kỳ đâu, ghi kèm trang đang mở
  document.addEventListener("click", e => {
    const a = e.target.closest("a[href]");
    const h = a ? a.getAttribute("href") : "";
    const ch = /zalo\.me\//i.test(h) ? "zalo" : /\/\/(m\.me|www\.messenger\.com)\//i.test(h) ? "messenger" : /^mailto:/i.test(h) ? "email" : "";
    if (ch) track("lh", ch + ":" + (document.body.dataset.view || "home"));
  }, true);

  /* Đăng nhập kiểu FlashSlide (Bản 15): logo, "Đăng nhập hoặc đăng ký", nút "Tiếp tục với Google", vạch "hoặc", ô email, nút lớn.
     Bước 2: 6 ô mã (thật ra là một ô nhập phủ lên 6 ô vẽ), đủ 6 số thì tự đăng nhập, gửi lại mã sau 45 giây.
     Dùng chung cho hộp đăng nhập nổi (#authDialog), trang Mẫu của tôi khi chưa đăng nhập và bước 1 thanh toán.
     Nút Google chỉ hiện khi máy chủ có khóa Google (/api/me trả google: true). Trình duyệt bên trong app Zalo, Facebook, TikTok…
     bị Google chặn đăng nhập, nên ở đó thay nút Google bằng dòng nhắc mở trang bằng Chrome hoặc Safari.
     Khách hay rời trang để mở app email lấy mã, trình duyệt điện thoại có thể tải lại trang: email và bước đang làm
     được nhớ trong sessionStorage ("bsl:login", 15 phút) để quay lại vẫn ở ô nhập mã.
     Kiểm tra ô nhập bằng lời tiếng Việt (form novalidate) thay cho thông báo tiếng Anh của trình duyệt. */
  const LOGIN_KEY = "bsl:login";
  const loginMemo = {
    get() { try { const m = JSON.parse(sessionStorage.getItem(LOGIN_KEY)); return m && Date.now() - m.at < 15 * 60e3 ? m : null; } catch { return null; } },
    set(email, kind = "code") { try { sessionStorage.setItem(LOGIN_KEY, JSON.stringify({email, kind, at: Date.now()})); } catch {} },
    clear() { try { sessionStorage.removeItem(LOGIN_KEY); } catch {} }
  };
  const RESEND_SECONDS = 45;
  const inAppBrowser = /FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|TikTok|musical_ly|Bytedance|; wv\)/i.test(navigator.userAgent);
  const GOOGLE_G = '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const FB_LOGO = '<svg class="g-logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#0866FF" d="M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"/></svg>';
  const EYE = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/><path class="eye-off" d="M4 4l16 16"/></svg>';
  const AUTH_LOGO = '<div class="auth-logo"><img src="assets/brand/bslide-mark.svg" alt="" width="100" height="100"><img src="assets/brand/bslide-wordmark.png" alt="Bslide" width="880" height="252"></div>';
  const emailOk = v => /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i.test(v);

  /* opts: {title, sub, level ("h1"/"h2"), logo (hiện logo), titleId, next (trang quay về sau khi đăng nhập Google/Facebook), onDone}
     Bản 21: ba cách vào
       - Nút "Tiếp tục với Google" và "Tiếp tục với Facebook" (chỉ hiện khi máy chủ có khóa tương ứng).
       - Thẻ "Đăng nhập": email + mật khẩu; "Quên mật khẩu?" mở phần đặt lại; dưới cùng vẫn có cách cũ "nhận mã qua email".
       - Thẻ "Tạo tài khoản": tên, email, mật khẩu → máy chủ gửi mã 6 số để xác nhận email → nhập đủ mã là tạo xong và đăng nhập.
     Mật khẩu không bao giờ lưu trên trình duyệt; lỡ tải lại trang ở bước nhập mã của tạo tài khoản thì quay về điền lại. */
  function authPanel(box, opts) {
    const {title, sub = "", level = "h2", logo = false, titleId = "", next = "tai-khoan", onDone} = opts;
    const memo = loginMemo.get();
    let email = memo?.email || "", name = "", timer = 0, mode = "login";
    let pending = null; // {password, name, kind: "signup" | "reset"} chờ xác nhận mã
    box.classList.add("auth");
    const head = (t, s) => (logo ? AUTH_LOGO : "") + "<" + level + ' class="auth-title"' + (titleId ? ' id="' + titleId + '"' : "") + ' tabindex="-1">' + t + "</" + level + ">" + (s ? '<p class="auth-sub">' + s + "</p>" : "");
    const social = () => {
      const g = account.google && !inAppBrowser, f = account.facebook;
      if (!g && !f) return "";
      return '<div class="auth-socials">' +
        (g ? '<a class="auth-google" data-social="Google" href="/api/auth/google?next=' + encodeURIComponent(next) + '">' + GOOGLE_G + '<span>Tiếp tục với Google</span></a>' : "") +
        (f ? '<a class="auth-google auth-fb" data-social="Facebook" href="/api/auth/facebook?next=' + encodeURIComponent(next) + '">' + FB_LOGO + '<span>Tiếp tục với Facebook</span></a>' : "") +
        '</div><div class="auth-or" role="separator"><span>hoặc dùng email</span></div>';
    };
    const field = (nm, type, ph, ac, extra = "") => '<label class="auth-field' + (type === "password" ? " auth-pw" : "") + '"><span class="sr-only">' + ph + '</span><input name="' + nm + '" type="' + type + '" placeholder="' + ph + '" autocomplete="' + ac + '"' + extra + ">" +
      (type === "password" ? '<button type="button" class="pw-eye" aria-label="Hiện mật khẩu" aria-pressed="false">' + EYE + "</button>" : "") + "</label>";
    const wireEyes = () => $$(".pw-eye", box).forEach(b => b.addEventListener("click", () => {
      const inp = b.previousElementSibling, show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.setAttribute("aria-pressed", String(show)); b.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
      inp.focus({preventScroll: true});
    }));
    const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle("is-busy", on); };
    const checkEmail = (form, status) => {
      email = form.email.value.trim();
      if (!email || !form.email.checkValidity() || !emailOk(email)) { formError(status, email ? "Email chưa đúng, ví dụ: ten@gmail.com" : "Nhập email của bạn.", form.email); return false; }
      return true;
    };
    const checkPw = (input, status) => {
      const v = input.value;
      if (v.length < 8) { formError(status, v ? "Mật khẩu cần ít nhất 8 ký tự." : "Đặt một mật khẩu, ít nhất 8 ký tự.", input); return false; }
      if (v.length > 72) { formError(status, "Mật khẩu dài tối đa 72 ký tự.", input); return false; }
      return true;
    };
    const sendCode = async (btn, status, label) => {
      busy(btn, true); formBusy(status, label);
      try { const d = await postApi("auth/send-code", {email}); loginMemo.set(email, pending ? pending.kind : "code"); step2(d.devCode, true); }
      catch (err) { formError(status, err.message || "Chưa gửi được mã. Kiểm tra mạng rồi bấm lại."); busy(btn, false); }
    };

    const step1 = (keepStatus) => {
      clearInterval(timer);
      loginMemo.clear();
      pending = null;
      box.dataset.step = "1";
      const signup = mode === "signup";
      box.innerHTML = head(esc(title), esc(sub)) + social() +
        '<div class="auth-tabs" role="tablist" aria-label="Đăng nhập hoặc tạo tài khoản" data-on="' + mode + '"><button type="button" role="tab" data-mode="login" aria-selected="' + !signup + '">Đăng nhập</button><button type="button" role="tab" data-mode="signup" aria-selected="' + signup + '">Tạo tài khoản</button><i aria-hidden="true"></i></div>' +
        '<form class="auth-form" novalidate>' +
        (signup ? field("name", "text", "Tên của bạn (không bắt buộc)", "name", ' maxlength="80" value="' + esc(name) + '"') : "") +
        field("email", "email", "Địa chỉ email", signup ? "email" : "username", ' required inputmode="email" value="' + esc(email) + '"') +
        field("password", "password", signup ? "Mật khẩu (ít nhất 8 ký tự)" : "Mật khẩu", signup ? "new-password" : "current-password", ' required maxlength="72"') +
        (signup ? "" : '<p class="auth-forgot"><button type="button" class="auth-link" data-forgot>Quên mật khẩu?</button></p>') +
        '<button class="btn btn-lg btn-block auth-submit" type="submit"><span>' + (signup ? "Tạo tài khoản" : "Đăng nhập") + "</span>" + icon("arrow-right") + '</button><p class="status-line" role="status">' + esc(keepStatus || "") + "</p></form>" +
        '<p class="auth-foot">' + (signup ? 'Bslide gửi mã 6 số vào email để xác nhận trước khi tạo tài khoản. Xem <a href="chinh-sach-bao-mat.html" target="_blank" rel="noopener">chính sách bảo mật</a>.' : 'Không nhớ mật khẩu? <button type="button" class="auth-link" data-code>Nhận mã đăng nhập qua email</button>') +
        (account.google && inAppBrowser ? " Muốn đăng nhập bằng Google, mở trang này bằng Chrome hoặc Safari." : "") + "</p>";
      const form = $("form", box), status = $(".status-line", box);
      // Bấm Google/Facebook: trang chuyển đi mất một nhịp, đổi chữ để khách biết đang chạy
      $$("[data-social]", box).forEach(a => a.addEventListener("click", () => { a.classList.add("is-going"); $("span", a).textContent = "Đang mở " + a.dataset.social + "…"; }));
      $$("[data-mode]", box).forEach(t => t.addEventListener("click", () => {
        if (t.dataset.mode === mode) return;
        email = form.email.value.trim(); if (form.name) name = form.name.value.trim();
        mode = t.dataset.mode; step1();
        $('[data-mode="' + mode + '"]', box).focus({preventScroll: true});
      }));
      $("[data-forgot]", box)?.addEventListener("click", () => { email = form.email.value.trim(); stepReset(); });
      $("[data-code]", box)?.addEventListener("click", () => {
        if (!checkEmail(form, status)) return;
        pending = null; sendCode($("button[type=submit]", form), status, "Đang gửi mã…");
      });
      wireEyes();
      form.onsubmit = async e => {
        e.preventDefault();
        if (!checkEmail(form, status)) return;
        const btn = $("button[type=submit]", form);
        if (signup) {
          if (!checkPw(form.password, status)) return;
          name = form.name.value.trim();
          pending = {password: form.password.value, name, kind: "signup"};
          return sendCode(btn, status, "Đang gửi mã xác nhận…");
        }
        if (!form.password.value) return formError(status, "Nhập mật khẩu.", form.password);
        busy(btn, true); formBusy(status, "Đang đăng nhập…");
        try { await postApi("auth/login", {email, password: form.password.value}); await loadMe(); toast("Đã đăng nhập"); onDone(); }
        catch (err) { formError(status, err.message || "Chưa đăng nhập được. Kiểm tra mạng rồi bấm lại.", form.password); form.password.select(); busy(btn, false); }
      };
    };

    // Quên mật khẩu: email + mật khẩu mới → mã 6 số → đặt xong và đăng nhập
    const stepReset = () => {
      clearInterval(timer);
      box.dataset.step = "reset";
      box.innerHTML = '<button type="button" class="auth-back" data-back aria-label="Quay lại đăng nhập">' + icon("chevron-left") + "</button>" +
        head("Đặt lại mật khẩu", "Nhập email và mật khẩu mới. Bslide gửi mã 6 số vào email để xác nhận là bạn.") +
        '<form class="auth-form" novalidate>' + field("email", "email", "Địa chỉ email", "username", ' required inputmode="email" value="' + esc(email) + '"') +
        field("password", "password", "Mật khẩu mới (ít nhất 8 ký tự)", "new-password", ' required maxlength="72"') +
        '<button class="btn btn-lg btn-block auth-submit" type="submit"><span>Gửi mã xác nhận</span>' + icon("arrow-right") + '</button><p class="status-line" role="status"></p></form>';
      const form = $("form", box), status = $(".status-line", box);
      $("[data-back]", box).onclick = () => { mode = "login"; step1(); };
      wireEyes();
      (email ? form.password : form.email).focus({preventScroll: true});
      form.onsubmit = e => {
        e.preventDefault();
        if (!checkEmail(form, status) || !checkPw(form.password, status)) return;
        pending = {password: form.password.value, name: "", kind: "reset"};
        sendCode($("button[type=submit]", form), status, "Đang gửi mã…");
      };
    };

    const step2 = (devCode, fresh) => {
      box.dataset.step = "2";
      const kind = pending?.kind;
      const why = kind === "signup" ? " để xác nhận email và tạo tài khoản" : kind === "reset" ? " để đặt mật khẩu mới" : "";
      box.innerHTML = '<button type="button" class="auth-back" data-back aria-label="Quay lại">' + icon("chevron-left") + "</button>" +
        head(kind === "signup" ? "Xác nhận email" : "Nhập mã xác nhận", "Mã 6 số đã gửi tới <b>" + esc(email) + "</b>" + why + ". Chưa thấy thì xem mục Quảng cáo hoặc Thư rác.") +
        '<form class="auth-form" novalidate><label class="otp"><span class="sr-only">Mã 6 số trong email</span>' +
        '<input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6">' +
        '<span class="otp-cells" aria-hidden="true">' + "<i></i>".repeat(6) + "</span></label>" +
        '<button class="btn btn-lg btn-block auth-submit" type="submit"><span>' + (kind === "signup" ? "Tạo tài khoản" : kind === "reset" ? "Đặt mật khẩu mới" : "Đăng nhập") + '</span></button><p class="status-line" role="status">' + (devCode ? "Chạy thử trên máy: mã là " + esc(devCode) : "") + "</p></form>" +
        '<p class="auth-foot auth-acts"><button type="button" class="auth-link" data-resend></button><button type="button" class="auth-link" data-back>Đổi email</button></p>';
      const form = $("form", box), status = $(".status-line", box), input = form.code, otp = $(".otp", box), cells = $$(".otp-cells i", box);
      const resend = $("[data-resend]", box);
      // Vẽ 6 ô theo nội dung ô nhập thật; ô đang chờ gõ sáng viền xanh
      const paint = () => {
        const v = input.value, focus = document.activeElement === input;
        cells.forEach((c, i) => {
          const ch = v[i] || "";
          if (c.textContent !== ch) { c.textContent = ch; if (ch) { c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); } }
          c.classList.toggle("is-filled", !!ch);
          c.classList.toggle("is-on", focus && i === Math.min(v.length, 5));
        });
      };
      input.addEventListener("input", () => {
        const clean = input.value.replace(/\D/g, "").slice(0, 6);
        if (clean !== input.value) input.value = clean;
        otp.classList.remove("is-error");
        paint();
        if (clean.length === 6) form.requestSubmit();
      });
      input.addEventListener("focus", paint);
      input.addEventListener("blur", paint);
      // Đếm ngược nút gửi lại mã (lỡ tải lại trang thì tính tiếp từ lúc gửi)
      const startAt = fresh ? Date.now() : (memo?.at || Date.now());
      const tick = () => {
        const left = Math.ceil(RESEND_SECONDS - (Date.now() - startAt) / 1000);
        resend.disabled = left > 0;
        resend.textContent = left > 0 ? "Gửi lại mã sau " + left + " giây" : "Gửi lại mã";
        if (left <= 0) clearInterval(timer);
      };
      clearInterval(timer); timer = setInterval(tick, 1000); tick();
      resend.onclick = async () => {
        resend.disabled = true; formBusy(status, "Đang gửi mã mới…");
        try { const d = await postApi("auth/send-code", {email}); loginMemo.set(email, pending ? pending.kind : "code"); clearInterval(timer); step2(d.devCode, true); formBusy($(".status-line", box), d.devCode ? "Chạy thử trên máy: mã là " + d.devCode : "Đã gửi mã mới, xem email nhé."); }
        catch (err) { formError(status, err.message || "Chưa gửi được mã. Thử lại sau ít phút."); tick(); }
      };
      $$("[data-back]", box).forEach(b => { b.onclick = () => kind === "reset" ? stepReset() : step1(); });
      form.onsubmit = async e => {
        e.preventDefault();
        const code = input.value.replace(/\D/g, "");
        if (code.length !== 6) { otp.classList.add("is-error"); return formError(status, "Mã gồm 6 chữ số, nằm trong email Bslide vừa gửi.", input); }
        const btn = $("button[type=submit]", form); busy(btn, true); formBusy(status, "Đang kiểm tra…");
        try {
          await postApi("auth/verify", {email, code, ...(pending ? {password: pending.password, name: pending.name} : {})});
          clearInterval(timer); loginMemo.clear(); pending = null; await loadMe();
          toast(kind === "signup" ? "Đã tạo tài khoản, chào mừng bạn đến Bslide" : kind === "reset" ? "Đã đặt mật khẩu mới" : "Đã đăng nhập"); onDone();
        } catch (err) {
          otp.classList.remove("is-error"); void otp.offsetWidth; otp.classList.add("is-error");
          formError(status, err.message || "Mã chưa đúng. Kiểm tra lại hoặc gửi mã mới.", input);
          busy(btn, false);
          setTimeout(() => { input.value = ""; paint(); input.focus({preventScroll: true}); }, 420);
        }
      };
      if (matchMedia("(hover: hover) and (pointer: fine)").matches || fresh) input.focus({preventScroll: true});
      paint();
    };
    // Tải lại trang giữa chừng: đăng nhập bằng mã thì quay lại ô nhập mã; tạo tài khoản / đặt lại thì phải điền lại mật khẩu
    if (memo && memo.kind && memo.kind !== "code") {
      if (memo.kind === "reset") stepReset();
      else { mode = "signup"; step1("Trang vừa tải lại, bạn nhập lại mật khẩu nhé."); }
    } else if (memo) step2();
    else step1();
  }

  /* Hộp đăng nhập nổi: bấm "Mẫu của tôi" (đầu trang, thanh dưới điện thoại) khi chưa đăng nhập thì mở hộp này thay vì chuyển trang.
     Máy tính: hộp giữa màn hình. Điện thoại: tấm trượt lên từ đáy. */
  const authDialog = $("#authDialog");
  function openAuth(next = "tai-khoan") {
    if (!authDialog) { goRoute("tai-khoan"); return; }
    authPanel($("#authBody"), {title: "Đăng nhập hoặc đăng ký", sub: "Tải lại mẫu đã mua, xem đơn hàng và thanh toán nhanh hơn.", logo: true, titleId: "authTitle", next,
      onDone: () => { authDialog.close(); if (next === "tai-khoan") goRoute("tai-khoan"); else render(); }});
    if (!authDialog.open) authDialog.showModal();
    // Máy tính: con trỏ vào sẵn ô email. Điện thoại: không bật bàn phím ngay, để khách thấy cả hộp trước
    const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
    const target = fine ? $("input", authDialog) : $(".auth-title", authDialog);
    target?.focus({preventScroll: true});
  }
  if (authDialog) authDialog.addEventListener("click", e => { if (e.target === authDialog || e.target.closest("[data-close]")) authDialog.close(); });
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href="#tai-khoan"]');
    if (!a || !account.on || account.user || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (curRoute().split("?")[0] === "tai-khoan") return;
    e.preventDefault();
    openAuth("tai-khoan");
  });
  // Quay về từ Google: /?dn=google#<trang>. Báo kết quả rồi xóa ?dn khỏi địa chỉ
  function authReturn() {
    const p = new URLSearchParams(location.search), dn = p.get("dn");
    if (!dn) return;
    p.delete("dn");
    history.replaceState(history.state, "", location.pathname + (p.toString() ? "?" + p : "") + location.hash);
    if (dn === "google" && account.user) toast("Đã đăng nhập bằng Google");
    else if (dn === "google-loi" || (dn === "google" && !account.user)) toast("Chưa đăng nhập được bằng Google.", account.user ? null : {label: "Thử lại", run: () => openAuth()}, true);
    else if (dn === "google-tat") toast("Đăng nhập Google đang tạm tắt, bạn dùng email nhé.", null, true);
    else if (dn === "facebook" && account.user) toast("Đã đăng nhập bằng Facebook");
    else if (dn === "facebook-email") toast("Tài khoản Facebook này chưa có email. Bạn đăng nhập bằng email hoặc Google nhé.", {label: "Đăng nhập", run: () => openAuth()}, true);
    else if (dn === "facebook-loi" || (dn === "facebook" && !account.user)) toast("Chưa đăng nhập được bằng Facebook.", account.user ? null : {label: "Thử lại", run: () => openAuth()}, true);
    else if (dn === "facebook-tat") toast("Đăng nhập Facebook đang tạm tắt, bạn dùng email nhé.", null, true);
  }

  const loadingHTML = '<div class="empty"><p>Đang tải…</p></div>';
  /* Trang tài khoản (Bản 22, theo kiểu FlashSlide): cột menu bên trái (máy tính) hoặc hàng thẻ kéo ngang (điện thoại),
     ba mục theo đường dẫn: #tai-khoan (Mẫu của tôi), #tai-khoan/don-hang (Lịch sử mua hàng), #tai-khoan/cai-dat (Cài đặt tài khoản).
     Cài đặt: ảnh đại diện (ảnh Google nếu đăng nhập Google, không thì chữ cái đầu), họ và tên, email (không đổi được),
     số điện thoại/Zalo, đổi hoặc tạo mật khẩu. Ưu đãi và tiếp thị liên kết chưa làm (Đạt chưa chọn, 11/12/2026). */
  const ACC_TABS = [["", "Mẫu của tôi", "folder-open"], ["don-hang", "Lịch sử mua hàng", "list-tree"], ["cai-dat", "Cài đặt tài khoản", "settings"]];
  const accDate = t => t ? new Date(t).toLocaleDateString("vi-VN", {day: "2-digit", month: "2-digit", year: "numeric"}) : "";
  const accTime = t => t ? new Date(t).toLocaleString("vi-VN", {hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric"}) : "";
  const initials = u => (u.name || u.email || "?").trim().split(/\s+/).slice(-1)[0].charAt(0).toUpperCase();
  const avatarHTML = (u, cls = "") => '<span class="acc-ava' + cls + '">' + (u.avatar ? '<img src="' + esc(u.avatar) + '" alt="" referrerpolicy="no-referrer" width="96" height="96">' : "<b>" + esc(initials(u)) + "</b>") + "</span>";

  function renderAccount() {
    const page = $("#tai-khoan");
    page.onclick = null;
    if (!account.ready) { page.innerHTML = loadingHTML; return; }
    if (!account.on) { page.innerHTML = '<div class="empty"><h1>Tài khoản đang bảo trì</h1><p>Nhắn Bslide qua Zalo để nhận lại file đã mua.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>'; return; }
    if (!account.user) {
      document.title = "Đăng nhập · Bslide";
      page.innerHTML = '<div class="auth-page"><div class="panel auth-card"></div></div>';
      authPanel($(".auth-card", page), {title: "Đăng nhập hoặc đăng ký", sub: "Tải lại các mẫu đã mua và xem đơn hàng của bạn.", level: "h1", logo: true, next: curRoute() || "tai-khoan", onDone: renderAccount});
      return;
    }
    const u = account.user;
    const here = curRoute().split("?")[0];
    const tab = ACC_TABS.some(t => t[0] && here === "tai-khoan/" + t[0]) ? here.split("/")[1] : "";
    const tabName = ACC_TABS.find(t => t[0] === tab)[1];
    document.title = tabName + " · Bslide";
    const nav = '<nav class="acc-nav" aria-label="Tài khoản">' +
      '<div class="acc-who">' + avatarHTML(u) + '<span><b>' + esc(u.name || "Khách Bslide") + '</b><small>' + esc(u.email) + '</small></span></div>' +
      ACC_TABS.map(([k, t, ic]) => '<a href="#tai-khoan' + (k ? "/" + k : "") + '"' + (k === tab ? ' aria-current="page"' : "") + '>' + icon(ic) + "<span>" + t + "</span>" +
        (k === "" && account.owned.size ? "<em>" + account.owned.size + "</em>" : "") + "</a>").join("") +
      '<button type="button" class="acc-logout" data-logout>' + icon("arrow-right") + "<span>Đăng xuất</span></button></nav>";
    const body = tab === "don-hang" ? accOrders() : tab === "cai-dat" ? accSettings(u) : accOwned();
    page.innerHTML = '<div class="acc"><aside>' + nav + '</aside><section class="acc-main" aria-labelledby="accTitle"><h1 id="accTitle" tabindex="-1">' + tabName + "</h1>" + body + "</section></div>";
    if (tab === "cai-dat") wireSettings(page, u);
    // Điện thoại: hàng thẻ kéo ngang, đưa thẻ đang mở vào giữa
    const cur = $(".acc-nav [aria-current]", page), navEl = $(".acc-nav", page);
    if (cur && navEl.scrollWidth > navEl.clientWidth) navEl.scrollLeft = cur.offsetLeft - (navEl.clientWidth - cur.offsetWidth) / 2;
    page.onclick = async e => {
      const resume = e.target.closest("[data-resume]");
      if (resume) {
        const o = account.orders.find(x => x.code === resume.dataset.resume);
        if (o) { saveOrder({auto: true, step: "pay", ...o}); goRoute("thanh-toan"); }
        return;
      }
      const copy = e.target.closest("[data-copy-code]");
      if (copy) { navigator.clipboard?.writeText(copy.dataset.copyCode).then(() => toast("Đã chép mã đơn " + copy.dataset.copyCode)); return; }
      if (!e.target.closest("[data-logout]")) return;
      await postApi("auth/logout").catch(() => {});
      await loadMe(); goRoute("tai-khoan"); renderAccount(); toast("Đã đăng xuất");
    };
  }

  function accOwned() {
    const mine = [...account.owned].map(findById).filter(Boolean);
    const link = p => '#/mau/' + encodeURIComponent(p.id);
    if (!mine.length) return '<div class="acc-empty">' + icon("shopping-bag") + '<p>Bạn chưa mua mẫu nào. Mẫu đã thanh toán sẽ nằm ở đây để tải lại bất cứ lúc nào.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>';
    return '<p class="acc-lead">' + mine.length + ' mẫu đã mua, tải lại bao nhiêu lần cũng được.</p><div class="grid owned-grid">' + mine.map(p => '<article class="card"><a class="card-cover" href="' + link(p) + '" tabindex="-1">' + coverInner(p.cover, nameOf(p), true) + '</a><div class="card-body"><h3><a href="' + link(p) + '">' + esc(nameOf(p)) + '</a></h3><a class="btn btn-block" href="' + downloadUrl(p) + '" download>' + icon("download") + 'Tải PowerPoint</a><a class="btn btn-ghost btn-block rv-go" href="' + link(p) + '?danh-gia">' + STAR + 'Đánh giá mẫu</a></div></article>').join("") + "</div>" + appNote(location.origin + "/#tai-khoan");
  }

  function accOrders() {
    const list = account.orders;
    if (!list.length) return '<div class="acc-empty">' + icon("list-tree") + '<p>Chưa có đơn hàng nào. Đơn bạn tạo khi thanh toán sẽ hiện ở đây.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>';
    const paid = list.filter(o => o.status === "paid");
    return '<p class="acc-lead">' + list.length + " đơn · đã thanh toán " + money(paid.reduce((s, o) => s + o.total, 0)) + "</p>" +
      '<div class="acc-orders">' + list.map(o => {
        const ok = o.status === "paid";
        const thumbs = o.items.map(i => findById(i.id)).filter(Boolean).slice(0, 3);
        return '<article class="acc-order">' +
          '<div class="ao-thumbs">' + (thumbs.length ? thumbs.map(p => '<img src="' + esc(p.cover) + '" alt="">').join("") : icon("file-sliders")) + "</div>" +
          '<div class="ao-main"><div class="ao-top"><button type="button" class="ao-code" data-copy-code="' + esc(o.code) + '" title="Chép mã đơn">' + esc(o.code) + icon("copy") + "</button>" +
          (ok ? '<span class="pill ok">Đã thanh toán</span>' : '<span class="pill">Chờ thanh toán</span>') + "</div>" +
          '<p class="ao-items">' + o.items.map(i => {
            const p = findById(i.id);
            return p ? '<a href="#/mau/' + encodeURIComponent(p.id) + '">' + esc(i.name) + "</a>" : esc(i.name);
          }).join(", ") + "</p>" +
          '<small>' + (ok && o.paidAt ? "Thanh toán lúc " + accTime(o.paidAt) : "Tạo lúc " + accTime(o.createdAt)) + "</small></div>" +
          '<div class="ao-side"><b class="price">' + money(o.total) + "</b>" +
          (ok ? '<a class="btn btn-ghost" href="#tai-khoan">' + icon("download") + "Tải mẫu</a>" : '<button class="btn btn-ghost" type="button" data-resume="' + esc(o.code) + '">' + icon("qr-code") + "Mở lại mã QR</button>") +
          "</div></article>";
      }).join("") + "</div>";
  }

  function accSettings(u) {
    const pwField = (nm, ph, ac) => '<label class="acc-field"><span>' + ph + '</span><span class="auth-pw"><input name="' + nm + '" type="password" autocomplete="' + ac + '" maxlength="72"><button type="button" class="pw-eye" aria-label="Hiện mật khẩu" aria-pressed="false">' + EYE + "</button></span></label>";
    return '<form class="acc-card" data-form="profile" novalidate><h2>Thông tin cá nhân</h2><p class="acc-sub">Dùng để Bslide liên hệ hỗ trợ đơn hàng.</p>' +
      '<div class="acc-ava-row">' + avatarHTML(u, " is-lg") + '<div><b>Ảnh đại diện</b><small>' + (u.avatar ? "Đang dùng ảnh từ tài khoản Google." : "Đăng nhập bằng Google để dùng ảnh tài khoản Google.") + "</small></div></div>" +
      '<div class="acc-grid"><label class="acc-field"><span>Họ và tên</span><input name="name" autocomplete="name" maxlength="80" value="' + esc(u.name || "") + '" placeholder="Ví dụ: Nguyễn Văn An"></label>' +
      '<label class="acc-field"><span>Email</span><input value="' + esc(u.email) + '" readonly aria-readonly="true"><small>Email dùng để đăng nhập, không đổi được.</small></label>' +
      '<label class="acc-field"><span>Số điện thoại / Zalo</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" value="' + esc(u.phone || "") + '" placeholder="Ví dụ: 0901 234 567"></label>' +
      '<div class="acc-field acc-meta"><span>Thành viên từ</span><b>' + esc(accDate(u.since) || "Hôm nay") + "</b></div></div>" +
      '<div class="acc-actions"><button class="btn auth-submit" type="submit"><span>Lưu thay đổi</span></button><p class="status-line" role="status"></p></div></form>' +
      '<form class="acc-card" data-form="password" novalidate><h2>' + (u.hasPassword ? "Đổi mật khẩu" : "Tạo mật khẩu") + "</h2>" +
      '<p class="acc-sub">' + (u.hasPassword ? "Đổi xong, các máy khác đang đăng nhập tài khoản này sẽ tự đăng xuất." : "Tạo mật khẩu để lần sau đăng nhập bằng email và mật khẩu, không cần chờ mã.") + "</p>" +
      '<div class="acc-grid">' + (u.hasPassword ? pwField("current", "Mật khẩu hiện tại", "current-password") : "") + pwField("password", "Mật khẩu mới (ít nhất 8 ký tự)", "new-password") + "</div>" +
      '<input type="email" name="username" value="' + esc(u.email) + '" autocomplete="username" hidden>' +
      '<div class="acc-actions"><button class="btn auth-submit" type="submit"><span>' + (u.hasPassword ? "Đổi mật khẩu" : "Tạo mật khẩu") + '</span></button><p class="status-line" role="status"></p></div></form>';
  }

  function wireSettings(page, u) {
    $$(".pw-eye", page).forEach(b => b.addEventListener("click", () => {
      const inp = b.previousElementSibling, show = inp.type === "password";
      inp.type = show ? "text" : "password";
      b.setAttribute("aria-pressed", String(show)); b.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    }));
    const busy = (btn, on) => { btn.disabled = on; btn.classList.toggle("is-busy", on); };
    const prof = $('[data-form="profile"]', page), pw = $('[data-form="password"]', page);
    prof.onsubmit = async e => {
      e.preventDefault();
      const status = $(".status-line", prof), btn = $("button[type=submit]", prof);
      const phone = prof.phone.value.replace(/[\s.\-]/g, "");
      if (phone && !/^(\+?84|0)\d{9,10}$/.test(phone)) return formError(status, "Số điện thoại chưa đúng, ví dụ: 0901234567.", prof.phone);
      busy(btn, true); formBusy(status, "Đang lưu…");
      try {
        const d = await postApi("account", {name: prof.name.value, phone});
        Object.assign(account.user, {name: d.name, phone: d.phone});
        formBusy(status, "Đã lưu");
        $(".acc-who > span:last-child b", page).textContent = d.name || "Khách Bslide";
        if (!u.avatar) $(".acc-who .acc-ava b", page).textContent = initials(account.user);
        toast("Đã lưu thông tin");
      } catch (err) { formError(status, err.message || "Chưa lưu được. Kiểm tra mạng rồi bấm lại."); }
      busy(btn, false);
    };
    pw.onsubmit = async e => {
      e.preventDefault();
      const status = $(".status-line", pw), btn = $("button[type=submit]", pw);
      if (pw.current && !pw.current.value) return formError(status, "Nhập mật khẩu hiện tại.", pw.current);
      const v = pw.password.value;
      if (v.length < 8) return formError(status, v ? "Mật khẩu cần ít nhất 8 ký tự." : "Nhập mật khẩu mới, ít nhất 8 ký tự.", pw.password);
      busy(btn, true); formBusy(status, "Đang lưu…");
      try {
        await postApi("account/password", {current: pw.current?.value || "", password: v});
        const first = !account.user.hasPassword;
        account.user.hasPassword = true;
        toast(first ? "Đã tạo mật khẩu" : "Đã đổi mật khẩu");
        renderAccount();
      } catch (err) { formError(status, err.message || "Chưa lưu được. Kiểm tra mạng rồi bấm lại.", pw.current && /hiện tại/.test(err.message || "") ? pw.current : pw.password); busy(btn, false); }
    };
  }

  /* ---------- Thanh toán ---------- */
  const ORDER_KEY = "bsl:don-dang-cho";
  const loadOrder = () => { try { return JSON.parse(localStorage.getItem(ORDER_KEY)); } catch { return null; } };
  const saveOrder = order => { try { order ? localStorage.setItem(ORDER_KEY, JSON.stringify(order)) : localStorage.removeItem(ORDER_KEY); } catch {} };
  // Trên điện thoại chỉ bước đang làm hiện chữ, kèm "Bước n/3" (CSS), các bước khác thu gọn thành số
  const stepper = n => '<ol class="stepper" aria-label="Bước ' + n + ' trên 3">' + [account.on ? "Đăng nhập" : "Thông tin", "Thanh toán", "Nhận file"].map((t, i) =>
    '<li data-state="' + (i + 1 < n ? "done" : i + 1 === n ? "now" : "") + '"' + (i + 1 === n ? ' aria-current="step"' : "") + '><b>' + (i + 1 < n ? "✓" : i + 1) + '</b><span><small>Bước ' + (i + 1) + '/3 · </small>' + t + '</span></li>').join("") + '</ol>';
  // "Mua ngay" ở trang chi tiết mở #thanh-toan?mau=<id>: chỉ thanh toán mẫu đó, giỏ hàng để nguyên
  let checkoutOnly = null;
  const checkoutItems = () => checkoutOnly ? [findById(checkoutOnly)].filter(p => p && priceOf(p) > 0) : cartItems();
  const buyNowNote = () => {
    if (!checkoutOnly) return "";
    const others = cartItems().filter(p => p.id !== checkoutOnly).length;
    return others ? '<p class="buy-now-note">Đang mua riêng mẫu này. Giỏ hàng vẫn giữ ' + others + ' mẫu khác, <a href="#thanh-toan">thanh toán cả giỏ</a>.</p>' : "";
  };
  // Báo lỗi dưới biểu mẫu: chữ đỏ có icon, đánh dấu ô sai và đưa con trỏ về ô đó
  function formError(status, message, input) {
    status.classList.add("is-error");
    status.setAttribute("role", "alert");
    status.innerHTML = '<svg class="icon err-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.6v.01"/></svg><span>' + esc(message) + "</span>";
    if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); input.addEventListener("input", () => input.removeAttribute("aria-invalid"), {once: true}); }
  }
  function formBusy(status, message) {
    status.classList.remove("is-error");
    status.setAttribute("role", "status");
    status.textContent = message;
  }
  const summary = items => items.map(p => '<div class="summary-line"><img src="' + esc(p.cover) + '" alt=""><div><b>' + esc(nameOf(p)) + '</b><span class="price">' + priceLabel(p) + '</span></div></div>').join("") +
    '<div class="summary-total"><span>Tổng cộng</span><span class="price">' + money(items.reduce((s, p) => s + priceOf(p), 0)) + '</span></div>';
  const coMini = items => '<div class="co-mini">' + (items.length === 1 && items[0].cover ? '<img src="' + esc(items[0].cover) + '" alt="">' : "") +
    '<span><b>' + (items.length === 1 ? esc(nameOf(items[0])) : items.length + " mẫu") + '</b><small>' + icon("qr-code") + (account.on ? "Quét VietQR, nhận file ngay" : "Chuyển khoản qua mã QR") + '</small></span>' +
    '<b class="price">' + money(items.reduce((s, p) => s + priceOf(p), 0)) + '</b></div>';
  function askCancel(row, note) {
    if (!row || $(".cancel-ask", row)) return;
    row.dataset.html = row.innerHTML;
    row.innerHTML = '<div class="cancel-ask" role="alert"><p><b>Bạn đã chuyển khoản chưa?</b> ' + note + '</p><div><button class="btn" type="button" data-cancel-no>Giữ đơn này</button><button class="btn btn-ghost" type="button" data-cancel-yes>Chưa chuyển, hủy đơn</button></div></div>';
    $("[data-cancel-no]", row).focus();
  }
  function keepOrder(row) { if (row?.dataset.html) { row.innerHTML = row.dataset.html; $("[data-cancel]", row)?.focus(); } }
  const contactMessage = order => "Chào Bslide, mình đã chuyển khoản cho đơn " + order.code + " (" + money(order.total) + ").\nMẫu: " + order.items.map(i => i.name).join(", ") + "\nTên: " + order.name + (order.email ? "\nEmail nhận file: " + order.email : "");

  function renderCheckout() {
    const page = $("#checkout");
    document.title = "Thanh toán · Bslide";
    page.onclick = null;
    clearTimeout(pollTimer); clearTimeout(helpTimer);
    if (!account.ready) { page.innerHTML = loadingHTML; return; }
    if (account.on) return renderCheckoutAuto(page);
    const order = loadOrder();
    if (order && order.auto) saveOrder(null);
    else if (order && order.step === "pay") return renderPay(page, order);
    if (order && order.step === "done") return renderDone(page, order);
    const items = checkoutItems();
    if (!items.length) {
      page.innerHTML = '<div class="page-head"><div><h1>Giỏ hàng đang trống</h1></div></div><div class="empty">' + icon("shopping-bag") + '<p>Chọn mẫu trong kho rồi quay lại để thanh toán.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>';
      return;
    }
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("bsl:khach")) || {}; } catch {}
    page.innerHTML = '<div class="page-head"><div><h1>Hoàn tất đơn hàng</h1></div></div>' + stepper(1) + coMini(items) +
      '<div class="checkout-grid"><form class="panel" id="infoForm" novalidate><h2>Thông tin nhận file</h2><p>Bslide dùng thông tin này để gửi link tải sau khi nhận được tiền.</p>' +
      '<label class="field">Họ và tên<input name="name" required autocomplete="name" placeholder="Nguyễn Văn A" value="' + esc(saved.name || "") + '"></label>' +
      '<label class="field">Số điện thoại Zalo<input name="phone" required type="tel" inputmode="tel" autocomplete="tel" pattern="[0-9+ .]{9,15}" placeholder="09xx xxx xxx" value="' + esc(saved.phone || "") + '"></label>' +
      '<label class="field"><span>Email nhận file <small>(không bắt buộc)</small></span><input name="email" type="email" autocomplete="email" placeholder="ban@email.com" value="' + esc(saved.email || "") + '"></label>' +
      '<button class="btn btn-lg btn-block" type="submit">Tiếp tục thanh toán' + icon("arrow-right") + '</button><p class="status-line" role="status"></p></form>' +
      '<aside class="panel"><div class="sum-head"><h2>Đơn hàng (' + items.length + ' mẫu)</h2>' + (checkoutOnly ? "" : '<button type="button" class="link-btn" data-open-cart>Sửa giỏ</button>') + '</div>' + summary(items) + buyNowNote() + '</aside></div>';
    $("#infoForm").addEventListener("submit", e => {
      e.preventDefault();
      const form = e.target, status = $(".status-line", form);
      const nameInput = form.elements.namedItem("name");  // form.name là tên của biểu mẫu, không phải ô Họ tên
      if (!nameInput.value.trim()) return formError(status, "Nhập họ tên để Bslide biết gửi file cho ai.", nameInput);
      if (!form.phone.checkValidity() || !form.phone.value.trim()) return formError(status, "Số Zalo chưa đúng, ví dụ: 0901 234 567.", form.phone);
      if (!form.email.checkValidity()) return formError(status, "Email chưa đúng, ví dụ: ten@gmail.com (có thể để trống).", form.email);
      const f = new FormData(e.target);
      const customer = {name: f.get("name").trim(), phone: f.get("phone").trim(), email: f.get("email").trim()};
      try { localStorage.setItem("bsl:khach", JSON.stringify(customer)); } catch {}
      const fresh = checkoutItems();
      const newOrder = {code: makeOrderCode(), step: "pay", createdAt: new Date().toISOString(), ...customer,
        items: fresh.map(p => ({id: p.id, name: nameOf(p), price: priceOf(p)})), total: fresh.reduce((s, p) => s + priceOf(p), 0)};
      saveOrder(newOrder);
      scrollTo({top: 0, behavior: "smooth"});
      renderPay(page, newOrder);
    });
  }

  // Khối mã QR + thông tin chuyển khoản (dùng cho cả hai cách thanh toán)
  function payBoxHTML(order, hint) {
    if (!paymentReady()) return '<div class="notice">' + icon("clock") + '<span>Cửa hàng đang cập nhật tài khoản nhận tiền. Nhắn Bslide để nhận thông tin chuyển khoản cho đơn <b>' + esc(order.code) + '</b>.</span></div>';
    const bankRows = [
      ["Ngân hàng", siteConfig.bankName || siteConfig.bankBin, false],
      ["Số tài khoản", siteConfig.accountNumber, true],
      ["Chủ tài khoản", siteConfig.accountName, false],
      ["Số tiền", money(order.total), String(order.total)],
      ["Nội dung", order.code, true]
    ];
    // Máy tính: quét mã bằng điện thoại. Điện thoại (màn cảm ứng): không tự quét được màn hình của chính nó,
    // nên hướng dẫn lưu ảnh mã QR rồi chọn "quét từ ảnh" trong app ngân hàng, hoặc chép số tài khoản để chuyển tay.
    const qrUrl = vietQrUrl(order.total, order.code);
    return '<div class="pay-box"><div class="qr"><img src="' + esc(qrUrl) + '" alt="Mã QR chuyển khoản ' + money(order.total) + '" width="240" height="240"></div>' +
      '<div><h2><span class="pay-desk">Mở app ngân hàng và quét mã</span><span class="pay-touch">Chuyển khoản bằng app ngân hàng</span></h2>' +
      '<p style="color:var(--muted);margin-bottom:14px">Số tiền và nội dung đã điền sẵn trong mã. ' + hint + '</p>' +
      '<div class="pay-touch pay-save"><button class="btn btn-block" type="button" data-save-qr="' + esc(qrUrl) + '" data-code="' + esc(order.code) + '">' + icon("download") + 'Lưu ảnh mã QR</button>' +
      '<p>Mở app ngân hàng, chọn quét QR rồi lấy ảnh vừa lưu trong thư viện. Hoặc chép số tài khoản và nội dung bên dưới để chuyển tay.</p></div>' +
      '<div class="bank-rows">' + bankRows.map(([k, v, copy]) => '<div class="bank-row"><div><span>' + k + '</span><br><b>' + esc(v) + '</b></div>' + (copy ? '<button type="button" data-copy="' + esc(copy === true ? v : copy) + '">' + icon("copy") + 'Chép</button>' : "") + '</div>').join("") + '</div></div></div>';
  }

  /* Lưu ảnh mã QR (điện thoại): vẽ lại mã lên canvas thành ảnh PNG nền trắng, rồi mở bảng chia sẻ của máy
     (có "Lưu hình ảnh" vào thư viện). Máy không chia sẻ được tệp thì tải ảnh về; lỗi thì mở ảnh ở tab mới để nhấn giữ và lưu.
     Ảnh được chuẩn bị ngay khi ngón tay chạm nút, để bảng chia sẻ mở kịp trong lượt bấm. */
  const qrBlobs = new Map();
  function qrBlob(url) {
    if (!qrBlobs.has(url)) qrBlobs.set(url, (async () => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = url.replace(/\.png(?=\?|$)/, ".svg");  // bản SVG của VietQR cho phép đọc chéo nguồn (CORS)
      await img.decode();
      const w = img.naturalWidth || 540, h = img.naturalHeight || 640, s = Math.max(1, 1080 / w);
      const c = document.createElement("canvas");
      c.width = Math.round(w * s); c.height = Math.round(h * s);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      return await new Promise((ok, fail) => c.toBlob(b => b ? ok(b) : fail(new Error("toBlob")), "image/png"));
    })());
    return qrBlobs.get(url);
  }
  document.addEventListener("pointerdown", e => { const b = e.target.closest?.("[data-save-qr]"); if (b) qrBlob(b.dataset.saveQr).catch(() => {}); }, {passive: true});
  document.addEventListener("click", async e => {
    const b = e.target.closest("[data-save-qr]");
    if (!b) return;
    const url = b.dataset.saveQr, name = "Bslide-" + (b.dataset.code || "ma-qr") + ".png";
    try {
      const blob = await qrBlob(url);
      const file = new File([blob], name, {type: "image/png"});
      if (navigator.canShare?.({files: [file]})) {
        try { await navigator.share({files: [file], title: "Mã QR thanh toán " + (b.dataset.code || "")}); }
        catch (err) { if (err.name !== "AbortError") throw err; }
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast("Đã lưu ảnh mã QR");
    } catch {
      qrBlobs.delete(url);
      window.open(url, "_blank", "noopener");
      toast("Nhấn giữ vào ảnh mã QR để lưu");
    }
  });

  /* Thanh toán tự động: đăng nhập → máy chủ tạo đơn → khách quét QR → SePay báo tiền về → trang tự mở nút tải. */
  let pollTimer = 0, helpTimer = 0;
  function renderCheckoutAuto(page) {
    const order = loadOrder();
    if (order && order.auto && order.step === "pay") return renderPayAuto(page, order);
    if (order) saveOrder(null);
    const items = checkoutItems().filter(p => !owns(p));
    if (!items.length) {
      page.innerHTML = '<div class="page-head"><div><h1>Giỏ hàng đang trống</h1></div></div><div class="empty">' + icon("shopping-bag") + '<p>Chọn mẫu trong kho rồi quay lại để thanh toán.</p><a class="btn" href="#slides">Xem kho mẫu</a></div>';
      return;
    }
    page.innerHTML = '<div class="page-head"><div><h1>Hoàn tất đơn hàng</h1></div></div>' + stepper(account.user ? 2 : 1) + coMini(items) +
      '<div class="checkout-grid"><div class="panel" id="infoBox"></div><aside class="panel"><div class="sum-head"><h2>Đơn hàng (' + items.length + ' mẫu)</h2>' + (checkoutOnly ? "" : '<button type="button" class="link-btn" data-open-cart>Sửa giỏ</button>') + '</div>' + summary(items) + buyNowNote() + '</aside></div>';
    const box = $("#infoBox");
    if (!account.user) return authPanel(box, {title: "Đăng nhập để nhận file", sub: "Mẫu đã mua gắn với tài khoản này, tải lại bất cứ lúc nào trong Mẫu của tôi.",
      next: curRoute() || "thanh-toan", onDone: () => { renderCheckoutAuto(page); $("#infoBox h2", page)?.focus(); }});
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("bsl:khach")) || {}; } catch {}
    box.innerHTML = '<h2 tabindex="-1">Sẵn sàng thanh toán</h2><p>Thanh toán xong, nút tải hiện ngay trên trang này và trong <b>Mẫu của tôi</b>. Email xác nhận gửi tới <b>' + esc(account.user.email) + '</b>. <button type="button" class="link-btn" data-switch>Không phải bạn? Đổi tài khoản</button></p>' +
      '<form id="infoForm" novalidate><button class="btn btn-lg btn-block" type="submit">' + icon("qr-code") + 'Tạo đơn và lấy mã QR</button><p class="status-line" role="status"></p>' +
      '<details class="opt-fields"><summary>Thêm tên và số Zalo <small>không bắt buộc, để hỗ trợ khi cần</small></summary><label class="field"><span>Họ và tên <small>(không bắt buộc)</small></span><input name="name" autocomplete="name" placeholder="Nguyễn Văn A" value="' + esc(saved.name || "") + '"></label>' +
      '<label class="field"><span>Số Zalo <small>(không bắt buộc, để hỗ trợ khi cần)</small></span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" pattern="[0-9+ .]{9,15}" placeholder="09xx xxx xxx" value="' + esc(saved.phone || "") + '"></label></details></form>';
    $("[data-switch]", box).addEventListener("click", async () => {
      await postApi("auth/logout").catch(() => {});
      await loadMe(); renderCheckoutAuto(page); toast("Đã đăng xuất. Đăng nhập bằng email của bạn");
    });
    $("#infoForm").addEventListener("submit", async e => {
      e.preventDefault();
      const f = new FormData(e.target), btn = $("button", e.target), status = $(".status-line", e.target);
      if (!e.target.phone.checkValidity()) { $(".opt-fields", e.target).open = true; return formError(status, "Số Zalo chưa đúng, ví dụ: 0901 234 567 (có thể để trống).", e.target.phone); }
      const customer = {name: f.get("name").trim(), phone: f.get("phone").trim()};
      try { localStorage.setItem("bsl:khach", JSON.stringify(customer)); } catch {}
      btn.disabled = true; formBusy(status, "Đang tạo đơn…");
      try {
        const d = await postApi("orders", {items: items.map(p => p.id), ...customer});
        const newOrder = {auto: true, step: "pay", ...d.order};
        saveOrder(newOrder);
        scrollTo({top: 0, behavior: "smooth"});
        renderPayAuto(page, newOrder);
      } catch (err) { formError(status, err.message || "Chưa tạo được đơn. Kiểm tra mạng rồi bấm lại."); btn.disabled = false; }
    });
  }
  function renderPayAuto(page, order) {
    page.innerHTML = '<div class="page-head"><div><h1>Chuyển khoản để thanh toán</h1></div></div>' + stepper(2) +
      '<div class="checkout-grid"><section class="panel">' + payBoxHTML(order, "Giữ nguyên nội dung <b>" + esc(order.code) + "</b> để hệ thống tự nhận đơn.") +
      '<div class="wait-line" role="status"><span class="spinner" aria-hidden="true"></span><span>Đang chờ tiền về. Trang tự chuyển khi nhận được, thường dưới 1 phút.</span></div>' +
      '<div class="row-actions" style="justify-content:flex-start;margin-top:18px"><button class="btn btn-ghost" type="button" data-cancel>Hủy đơn, chọn lại</button></div>' +
      '</section><aside class="panel"><h2>Đơn ' + esc(order.code) + '</h2>' + summary(order.items.map(i => findById(i.id) || {name: i.name, price: i.price, cover: ""})) + faqHTML([0, 3], "Hỏi nhanh") + '</aside></div>';
    page.onclick = async e => {
      const c = e.target.closest("[data-copy]");
      if (c) { if (await copyText(c.dataset.copy)) toast("Đã chép " + c.dataset.copy); }
      if (e.target.closest("[data-cancel]")) return askCancel(e.target.closest(".row-actions"), "Đã chuyển thì đừng hủy, đơn tự xác nhận khi tiền về. Đơn chưa trả vẫn mở lại được trong Mẫu của tôi.");
      if (e.target.closest("[data-cancel-no]")) return keepOrder(e.target.closest(".row-actions"));
      if (e.target.closest("[data-cancel-yes]")) { clearTimeout(pollTimer); clearTimeout(helpTimer); saveOrder(null); renderCheckoutAuto(page); }
    };
    clearTimeout(pollTimer);
    // Chờ quá 3 phút: hiện lời nhắn Zalo kèm mã đơn, để khách đã chuyển khoản không phải chờ mãi
    clearTimeout(helpTimer);
    helpTimer = setTimeout(() => {
      const line = $(".wait-line", page);
      if (!line || loadOrder()?.code !== order.code || $(".wait-help", page)) return;
      const zl = typeof zaloLink === "function" ? zaloLink() : "";
      line.insertAdjacentHTML("afterend", '<div class="wait-help" role="status"><p><b>Đã chuyển khoản mà chưa thấy cập nhật?</b> Ngân hàng đôi khi báo chậm vài phút. Nhắn Bslide kèm mã đơn <b>' + esc(order.code) + '</b>, chúng mình kiểm tra giúp bạn.</p>' +
        '<div class="wait-acts">' + (zl ? '<a class="btn" href="' + esc(zl) + '" target="_blank" rel="noopener">' + icon("message-circle") + 'Nhắn Zalo</a>' : "") +
        '<button class="btn btn-ghost" type="button" data-copy="' + esc(order.code) + '">' + icon("copy") + 'Chép mã đơn</button></div></div>');
    }, 180000);
    const tick = async () => {
      const current = loadOrder();
      if (route().page !== "checkout" || !current || current.code !== order.code) return;
      try {
        const d = await api("orders/" + order.code);
        if (d.order.status === "paid") return renderPaidAuto(page, d.order);
      } catch {}
      pollTimer = setTimeout(tick, document.hidden ? 10000 : 4000);
    };
    pollTimer = setTimeout(tick, 3000);
  }
  async function renderPaidAuto(page, order) {
    saveOrder(null);
    for (const i of order.items) cart.delete(i.id);
    syncCart();
    await loadMe();
    page.onclick = null;
    page.innerHTML = '<div class="panel success">' + stepper(3) +
      '<div class="success-check">' + icon("check") + '</div><h1 style="font-size:clamp(1.5rem,3vw,2.2rem)">Thanh toán thành công</h1>' +
      '<p style="color:var(--muted);max-width:34rem;margin:8px auto 0">Bslide đã nhận ' + money(order.total) + ' cho đơn <b>' + esc(order.code) + '</b>. Bấm để tải, hoặc tải lại sau trong Mẫu của tôi.</p>' +
      '<div class="paid-list">' + order.items.map(i => '<a class="btn btn-lg" href="' + downloadUrl(i) + '" download>' + icon("download") + esc(i.name) + '</a>').join("") + '</div>' + appNote(location.origin + "/#tai-khoan") +
      '<div class="row-actions"><a class="btn btn-ghost" href="#tai-khoan">Mẫu của tôi</a><a class="btn btn-ghost" href="#slides">Xem thêm mẫu</a></div></div>';
  }

  function renderPay(page, order) {
    const ready = paymentReady();
    page.innerHTML = '<div class="page-head"><div><h1>Chuyển khoản để thanh toán</h1></div></div>' + stepper(2) +
      '<div class="checkout-grid"><section class="panel">' + payBoxHTML(order, "Giữ nguyên nội dung <b>" + esc(order.code) + "</b> để Bslide đối chiếu nhanh.") +
      '<div class="row-actions" style="justify-content:flex-start;margin-top:22px"><button class="btn btn-lg" type="button" data-paid>' + icon("check") + (ready ? "Tôi đã chuyển khoản" : "Tiếp tục") + '</button><button class="btn btn-ghost btn-lg" type="button" data-cancel>Hủy đơn, chọn lại</button></div>' +
      '</section><aside class="panel"><h2>Đơn ' + esc(order.code) + '</h2>' + summary(order.items.map(i => findById(i.id) || {name: i.name, price: i.price, cover: ""})) +
      '<p style="margin-top:12px;color:var(--muted);font-size:.88rem">Người nhận: ' + esc(order.name) + ' · ' + esc(order.phone) + '</p></aside></div>';
    page.onclick = async e => {
      const c = e.target.closest("[data-copy]");
      if (c) { if (await copyText(c.dataset.copy)) toast("Đã chép " + c.dataset.copy); }
      if (e.target.closest("[data-cancel]")) return askCancel(e.target.closest(".row-actions"), "Đã chuyển thì bấm “Tôi đã chuyển khoản” để nhận file, đừng hủy đơn.");
      if (e.target.closest("[data-cancel-no]")) return keepOrder(e.target.closest(".row-actions"));
      if (e.target.closest("[data-cancel-yes]")) { saveOrder(null); renderCheckout(); }
      if (e.target.closest("[data-paid]")) {
        order.step = "done"; saveOrder(order);
        for (const i of order.items) cart.delete(i.id);
        syncCart();
        scrollTo({top: 0, behavior: "smooth"});
        renderDone(page, order);
      }
    };
  }

  function renderDone(page, order) {
    const link = zaloLink();
    const message = contactMessage(order);
    page.innerHTML = '<div class="panel success">' + stepper(3) +
      '<div class="success-check">' + icon("check") + '</div><h1 style="font-size:clamp(1.5rem,3vw,2.2rem)">Cảm ơn ' + esc(order.name) + '!</h1>' +
      '<p style="color:var(--muted);max-width:34rem;margin:8px auto 0">Gửi mã đơn cho Bslide qua Zalo. Chúng mình kiểm tra giao dịch rồi gửi link tải PowerPoint cho bạn.</p>' +
      '<div class="order-code">' + esc(order.code) + '</div>' +
      '<div class="row-actions">' + (link ? '<a class="btn btn-lg" href="' + esc(link) + '" target="_blank" rel="noopener" data-send>' + icon("message-circle") + 'Gửi mã qua Zalo</a>' : "") +
      '<button class="btn btn-ghost btn-lg" type="button" data-copy-msg>' + icon("copy") + 'Chép lời nhắn</button></div>' +
      '<p style="color:var(--muted);font-size:.88rem;margin-top:16px">Mẹo: bấm “Chép lời nhắn” trước, rồi dán vào Zalo cho nhanh.</p>' +
      '<div class="row-actions"><button class="btn btn-ghost" type="button" data-new>Mua thêm mẫu khác</button></div></div>';
    page.onclick = async e => {
      if (e.target.closest("[data-copy-msg]") || e.target.closest("[data-send]")) { if (await copyText(message)) toast("Đã chép lời nhắn"); }
      if (e.target.closest("[data-new]")) { saveOrder(null); goRoute("slides"); }
    };
  }

  /* ---------- Sao chép mã màu ---------- */
  document.addEventListener("click", async e => {
    const b = e.target.closest(".palette [data-copy]");
    if (b && await copyText(b.dataset.copy)) toast("Đã chép " + b.dataset.copy);
  });

  /* ---------- Liên hệ ở cuối trang ---------- */
  (() => {
    const box = $("#footContact");
    const c = typeof siteConfig !== "undefined" ? siteConfig : {};
    const rows = [];
    const own = id => '<svg class="icon" aria-hidden="true"><use href="assets/ui/about-icons.svg#' + id + '"></use></svg>';
    if (c.zalo) rows.push('<a href="' + esc(zaloLink()) + '" target="_blank" rel="noopener">' + icon("message-circle") + 'Zalo ' + esc(c.zalo) + '</a>');
    if (c.email) rows.push('<a href="mailto:' + esc(c.email) + '">' + own("mail") + esc(c.email) + '</a>');
    if (c.address) rows.push('<span class="foot-addr">' + own("pin") + 'Địa chỉ: ' + esc(c.address) + '</span>');
    box.insertAdjacentHTML("beforeend", rows.join("") || '<a href="#bao-gia">Gửi yêu cầu</a>');
    // Hàng icon mạng xã hội dưới logo
    const social = $("#footSocial");
    const nets = [["facebook", "Facebook"], ["youtube", "YouTube"], ["tiktok", "TikTok"]].filter(([k]) => c[k]);
    if (social) {
      social.innerHTML = nets.map(([k, n]) => '<a class="soc soc-' + k + '" href="' + esc(c[k]) + '" target="_blank" rel="noopener" aria-label="Bslide trên ' + n + '">' + own(k) + '</a>').join("");
      social.hidden = !nets.length;
    }
  })();

  $("#toTop")?.addEventListener("click", () => scrollTo({top: 0, behavior: reduceMotion.matches ? "instant" : "smooth"}));

  /* ---------- Điều hướng giữa các trang ---------- */
  const hubs = ["tai-nguyen", "huong-dan", "bao-gia"];
  const plans = {"co-ban": "Cơ bản", "nang-cao": "Nâng cao", "doanh-nghiep": "Doanh nghiệp"};
  let lastPage = null;
  function route() {
    const raw = curRoute();
    const [path, query = ""] = raw.split("?");
    let page = "home", scrollTarget = null, detailId = null, sub = null;
    if (path.startsWith("/mau/")) { page = "detail"; detailId = path.slice(5); }
    else if (path === "slides") page = "catalog";
    else if (path === "thanh-toan") page = "checkout";
    else if (path === "tai-khoan" || path.startsWith("tai-khoan/")) page = "account";
    else if (hubs.includes(path.split("/")[0])) { [page, sub] = path.split("/"); }
    else if (path === "how") scrollTarget = "#how";
    return {page, query, detailId, sub, scrollTarget};
  }
  function render() {
    const r = route();
    setMenu(false);
    for (const d of $$("dialog[open]")) d.close();
    document.title = "Bslide · Mẫu PowerPoint đẹp, sẵn sàng thuyết trình";
    document.body.classList.remove("has-buybar");
    document.body.dataset.view = r.page;  // (data-view, không dùng data-page để khỏi trùng với khung các trang) CSS dùng để ẩn nút Zalo nổi trên điện thoại ở trang chi tiết, thanh toán, tài khoản
    for (const el of $$(".page")) el.hidden = el.dataset.page !== r.page;
    const navKey = r.page === "catalog" ? (new URLSearchParams(r.query).get("gia") === "mien-phi" ? "free" : "slides") : r.page === "detail" ? "slides" : r.page;
    for (const a of $$("[data-nav]")) a.dataset.nav === navKey ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    for (const a of $$(".tabbar a")) a.dataset.tab === (r.page === "home" ? "home" : r.page === "catalog" || r.page === "detail" ? "slides" : r.page === "account" ? "account" : "") ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
    if (r.page === "home") renderHome();
    if (r.page === "catalog") { readBrowse(new URLSearchParams(r.query)); renderCatalog(); document.title = "Kho mẫu · Bslide"; }
    if (r.page === "detail") renderDetail(r.detailId);
    if (r.page === "checkout") { checkoutOnly = new URLSearchParams(r.query).get("mau"); renderCheckout(); }
    if (r.page === "account") renderAccount();
    trackRoute(r);
    let hubTarget = null;
    if (hubs.includes(r.page)) {
      const hub = document.getElementById(r.page);
      document.title = $("h1", hub).textContent + " · Bslide";
      if (r.page === "bao-gia" && plans[r.sub]) {
        const input = $$('[name="plan"]', hub).find(i => i.value === plans[r.sub]);
        if (input && !input.checked) { input.checked = true; input.dispatchEvent(new Event("change", {bubbles: true})); }
      } else if (r.sub) {
        const el = document.getElementById(r.sub);
        if (el && hub.contains(el)) { if (el.tagName === "DETAILS") el.open = true; hubTarget = el; }
      }
    }
    const target = r.scrollTarget ? $(r.scrollTarget) : hubTarget;
    const samePage = lastPage === r.page && r.page === "catalog";
    lastPage = r.page;
    requestAnimationFrame(() => {
      if (target) target.scrollIntoView({block: "start"});
      else if (!samePage) scrollTo({top: 0, behavior: "instant"});
    });
  }
  function navigate() {
    const next = route().page;
    if (document.startViewTransition && !reduceMotion.matches && lastPage && next !== lastPage) document.startViewTransition(render);
    else render();
  }
  addEventListener("hashchange", navigate);
  (function smoothWheel() {
    if (reduceMotion.matches || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let target = scrollY, current = scrollY, raf = 0;
    const maxY = () => document.documentElement.scrollHeight - innerHeight;
    const scrollable = el => {
      for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
        const st = getComputedStyle(el);
        if (/(auto|scroll)/.test(st.overflowY) && el.scrollHeight > el.clientHeight + 1) return true;
      }
      return false;
    };
    // Bám theo đích theo thời gian thực (không phụ thuộc tần số màn hình), đuôi chậm dần mềm
    let lastT = 0;
    const step = now => {
      const dt = Math.min(.05, (now - (lastT || now - 16)) / 1000);
      lastT = now;
      current += (target - current) * (1 - Math.exp(-dt * 10));
      if (Math.abs(target - current) < .4) current = target;
      scrollTo({top: current, behavior: "instant"});
      if (current === target) { raf = 0; lastT = 0; } else raf = requestAnimationFrame(step);
    };
    addEventListener("wheel", e => {
      if (e.ctrlKey || e.defaultPrevented || Math.abs(e.deltaX) > Math.abs(e.deltaY) || $("dialog[open]") || scrollable(e.target)) return;
      e.preventDefault();
      if (!raf) { target = current = scrollY; }
      const delta = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      target = Math.max(0, Math.min(maxY(), target + delta));
      if (!raf) raf = requestAnimationFrame(step);
    }, {passive: false});
    // Kéo thanh cuộn, bấm phím hay đổi trang thì đồng bộ lại vị trí
    addEventListener("scroll", () => { if (!raf) target = current = scrollY; }, {passive: true});
    addEventListener("hashchange", () => { cancelAnimationFrame(raf); raf = 0; });
  })();
  syncCart();
  render();
  // Hỏi máy chủ xem đã đăng nhập chưa; trang cần tài khoản thì vẽ lại khi có kết quả.
  loadMe().then(() => { if (["checkout", "account", "detail"].includes(route().page)) render(); authReturn(); });
  runIntro();
  layoutDemo();
  heroDepth();
  sloganBand();
  stepsGlow();
  designerCard();
  heroTyping();
  contactFab();
  // Hiệu ứng vào của hero chỉ chạy một lần khi mở trang
  setTimeout(() => document.documentElement.classList.add("hero-done"), document.documentElement.classList.contains("hero-late") ? 5200 : 3800);
})();
