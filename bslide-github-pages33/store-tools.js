/* Công cụ dùng chung: tải file miễn phí, sao chép, mã QR thanh toán, biểu mẫu báo giá. */

// Tải mẫu miễn phí: ghép các phần .bin theo thứ tự thành một tệp PPTX.
// Phần trăm hiện ngay trên mọi nút tải của trang (nút trong hộp mua lẫn thanh dính đáy trên điện thoại),
// để khách bấm ở đâu cũng thấy đang tải tới đâu. Trả về true khi tải xong.
async function downloadSample(sample, buttons, status) {
  buttons = [].concat(buttons).filter(Boolean);
  if (buttons.some(b => b.getAttribute("aria-busy") === "true")) return false;
  const labels = buttons.map(b => b.innerHTML);
  const total = sample.parts.reduce((s, p) => s + p.bytes, 0) || 1;
  let got = 0;
  const show = (text, pct) => {
    for (const b of buttons) {
      b.setAttribute("aria-busy", "true");
      b.classList.add("is-loading");
      b.style.setProperty("--p", pct + "%");
      b.textContent = text;
    }
  };
  const mb = n => (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace(".", ",");
  show("Đang tải 0%", 0);
  if (status) status.textContent = "Đang tải tệp PowerPoint (" + mb(total) + " MB). Giữ trang này mở tới khi xong.";
  try {
    const buffers = [];
    for (const part of sample.parts) {
      const response = await fetch(part.url);
      if (!response.ok) throw new Error("download");
      const chunks = [];
      let partGot = 0;
      if (response.body && response.body.getReader) {
        const reader = response.body.getReader();
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          chunks.push(value);
          partGot += value.length;
          const pct = Math.min(99, Math.floor((got + partGot) / total * 100));
          show("Đang tải " + pct + "%", pct);
        }
      } else {
        const buffer = await response.arrayBuffer();
        chunks.push(new Uint8Array(buffer));
        partGot = buffer.byteLength;
      }
      if (partGot !== part.bytes) throw new Error("incomplete");
      got += partGot;
      buffers.push(...chunks);
      show("Đang tải " + Math.min(99, Math.floor(got / total * 100)) + "%", got / total * 100);
    }
    const blob = new Blob(buffers, {type: "application/vnd.openxmlformats-officedocument.presentationml.presentation"});
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = sample.filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    if (status) status.textContent = "Đã tải xong. Tệp nằm trong mục Tải xuống của trình duyệt.";
    show("Đã tải xong", 100);
    setTimeout(() => buttons.forEach((b, i) => { b.innerHTML = labels[i]; b.classList.remove("is-loading"); b.removeAttribute("aria-busy"); }), 2600);
    return true;
  } catch {
    if (status) status.textContent = "Tải chưa thành công, có thể do mạng chập chờn. Bấm nút để thử lại.";
    buttons.forEach((b, i) => { b.innerHTML = labels[i]; b.classList.remove("is-loading"); b.removeAttribute("aria-busy"); });
    return false;
  }
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed"; area.style.opacity = "0";
    document.body.append(area); area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    area.remove();
    return ok;
  }
}

// Mã đơn ngắn, không dấu, dễ gõ vào nội dung chuyển khoản. Ví dụ: BSL7K3M9Q
function makeOrderCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const random = crypto.getRandomValues(new Uint8Array(6));
  return "BSL" + Array.from(random, n => chars[n % chars.length]).join("");
}

function paymentReady() {
  return typeof siteConfig !== "undefined" && siteConfig.bankBin && siteConfig.accountNumber && siteConfig.accountName;
}

// Ảnh QR theo chuẩn VietQR (napas 247): app ngân hàng nào cũng quét được, tự điền số tiền và nội dung.
function vietQrUrl(amount, memo) {
  const c = siteConfig;
  const params = new URLSearchParams({amount: String(amount), addInfo: memo, accountName: c.accountName});
  return "https://img.vietqr.io/image/" + encodeURIComponent(c.bankBin) + "-" + encodeURIComponent(c.accountNumber) + "-compact2.png?" + params;
}

function zaloLink() {
  const phone = (typeof siteConfig !== "undefined" && siteConfig.zalo || "").replace(/\D/g, "");
  return phone ? "https://zalo.me/" + phone : "";
}

// Báo giá: ba gói có slide chạy thử, phần soạn yêu cầu bằng nút chọn nhanh, lời nhắn gửi Bslide cập nhật ngay khi điền.
// Bản nháp lưu trên trình duyệt (localStorage "bsl:quote") để quay lại không phải điền lại.
(() => {
  const form = document.getElementById("quoteForm");
  if (!form) return;
  const bubble = document.getElementById("brief");
  const status = document.getElementById("copyStatus");
  const zaloBtn = document.getElementById("sendZalo");
  const copyBtn = document.getElementById("copyBrief");
  const mailBtn = document.getElementById("sendMail");
  const fbBtn = document.getElementById("sendFb");
  const count = form.elements.count, range = form.elements.countRange;
  const cfg = typeof siteConfig !== "undefined" ? siteConfig : {};
  const KEY = "bsl:quote";

  // Slide chạy thử của mỗi gói chỉ chạy khi thẻ đang hiện trên màn hình
  const tiers = form.querySelectorAll(".q-tier");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => e.target.classList.toggle("is-on", e.isIntersecting)), {threshold: .2});
    tiers.forEach(t => io.observe(t));
  } else tiers.forEach(t => t.classList.add("is-on"));

  const picked = name => [...form.querySelectorAll('[name="' + name + '"]:checked')].map(i => i.value);
  const text = name => (form.elements[name]?.value || "").trim();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Giá từng gói: siteConfig.quote (sửa trong trang quản lý, thẻ "Giá làm slide"). Để trống giá là "Thỏa thuận".
  const num = new Intl.NumberFormat("vi-VN");
  const vnd = v => num.format(v) + "đ";
  const span = (a, b) => b > a ? num.format(a) + "–" + num.format(b) + "đ" : vnd(a);
  function priceOf(id) {
    const p = (cfg.quote || {})[id];
    if (!p) return null;
    const from = Math.max(0, +p.from || 0);
    const min = +p.minSlides || 0, max = +p.maxSlides || 0;
    return {from, to: Math.max(+p.to || 0, from), per: p.per === "slide" ? "slide" : "file", max, extra: Math.max(0, +p.extra || 0),
      slides: max ? (min && min < max ? min + "–" + max : max) + " slide" : ""};
  }
  tiers.forEach(t => {
    const el = t.querySelector(".q-price"), p = priceOf(t.dataset.tier);
    if (!el || !p) return;
    el.innerHTML = p.from
      ? "<b>" + span(p.from, p.to) + "</b><small>/ " + p.per + (p.per === "file" && p.slides ? " · " + p.slides : "") + "</small>"
      : "<b>Thỏa thuận</b><small>báo giá theo dự án</small>";
    el.hidden = false;
    if (p.from) { const f = document.createElement("span"); f.className = "q-for"; f.hidden = true; el.after(f); }
  });
  function paintTierTotals() {
    const n = parseInt(count.value, 10) || 0;
    tiers.forEach(t => {
      const f = t.querySelector(".q-for"), e = n ? estimateFor(priceOf(t.dataset.tier), n) : null;
      if (!f) return;
      f.hidden = !e || !!e.text;
      if (!f.hidden) f.textContent = n + " slide: " + estText(e);
    });
  }
  // Tạm tính theo gói đang chọn và số slide
  function estimate() {
    return estimateFor(priceOf(form.querySelector('[name="plan"]:checked')?.closest(".q-tier")?.dataset.tier), parseInt(count.value, 10) || 0);
  }
  function estimateFor(p, n) {
    if (!p) return null;
    if (!p.from) return {text: "Thỏa thuận", note: "Bslide báo giá sau khi xem yêu cầu"};
    if (p.per === "slide") {
      if (!n) return {text: span(p.from, p.to) + " / slide", note: "Nhập số slide để tính tổng"};
      return {lo: p.from * n, hi: p.to * n, note: n + " slide × " + span(p.from, p.to) + (p.to > p.from ? ", tùy độ khó" : "")};
    }
    if (p.max && n > p.max) {
      const more = n - p.max;
      if (p.extra) return {lo: p.from + more * p.extra, hi: p.to + more * p.extra, note: "1 file " + p.slides + ", thêm " + more + " slide × " + vnd(p.extra)};
      return {lo: p.from, hi: p.to, more: true, note: "Trọn gói " + p.slides + ". Phần trên " + p.max + " slide báo thêm sau"};
    }
    return {lo: p.from, hi: p.to, note: "Trọn gói 1 file" + (p.slides ? ", " + p.slides : "")};
  }
  const estText = e => e.text || (e.more ? "Từ " : "") + span(e.lo, e.hi);
  const estBox = document.getElementById("qEst"), estVal = document.getElementById("qEstVal"), estNote = document.getElementById("qEstNote");
  let shown = null, raf = 0;
  const dock = document.getElementById("qDock"), dockVal = document.getElementById("qDockVal"), dockPlan = document.getElementById("qDockPlan");
  const setEst = t => { estVal.textContent = t; if (dockVal) dockVal.textContent = t; };
  function paintEst(e) {
    if (!estBox) return;
    estBox.hidden = !e;
    if (dockVal && !e) dockVal.textContent = "Báo giá theo yêu cầu";
    if (!e) return;
    estNote.textContent = e.note;
    cancelAnimationFrame(raf);
    const to = e.text ? null : [e.lo, e.hi], from = shown;
    shown = to;
    if (!to || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) { setEst(estText(e)); return; }
    // Số chạy nhẹ tới giá mới
    const t0 = performance.now(), r = v => Math.round(v / 1000) * 1000;
    const step = now => {
      const k = Math.min(1, (now - t0) / 420), q = 1 - Math.pow(1 - k, 3);
      const lo = r(from[0] + (to[0] - from[0]) * q), hi = r(from[1] + (to[1] - from[1]) * q);
      setEst(k < 1 ? (e.more ? "Từ " : "") + span(lo, Math.max(lo, hi)) : estText(e));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function message(e = estimate()) {
    const n = parseInt(count.value, 10);
    const date = text("deadline") ? "trước " + text("deadline").split("-").reverse().join("/") : "";
    const when = [picked("when")[0], date].filter(Boolean).join(", ");
    const who = [text("name") && "Mình là " + text("name"), text("phone") && "Zalo " + text("phone")].filter(Boolean).join(", ");
    return [
      "Chào Bslide, mình muốn hỏi giá làm slide.",
      "• Gói: " + (picked("plan")[0] || "Cơ bản"),
      picked("purpose")[0] && "• Dùng cho: " + picked("purpose")[0],
      "• Số slide: " + (n > 0 ? "khoảng " + n : "chưa rõ"),
      e && !e.text && "• Tạm tính trên web: " + estText(e).replace(/^Từ/, "từ"),
      picked("content")[0] && "• Nội dung: " + picked("content")[0],
      picked("style").length && "• Phong cách: " + picked("style").join(", "),
      picked("extra").length && "• Muốn có: " + picked("extra").join(", "),
      when && "• Cần nhận: " + when,
      text("notes") && "• Yêu cầu: " + text("notes"),
      text("link") && "• Tài liệu: " + text("link"),
      who && who + "."
    ].filter(Boolean).join("\n");
  }

  function save() {
    const data = {};
    for (const el of form.elements) {
      if (!el.name || el.type === "range") continue;
      if (el.type === "radio" || el.type === "checkbox") { if (el.checked) (data[el.name] ||= []).push(el.value); }
      else if (el.value) data[el.name] = el.value;
    }
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch {}
  }
  function restore() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(KEY)); } catch {}
    if (!data) return;
    for (const el of form.elements) {
      if (!el.name || el.type === "range" || !(el.name in data)) continue;
      if (el.type === "radio" || el.type === "checkbox") el.checked = [].concat(data[el.name]).includes(el.value);
      else el.value = data[el.name];
    }
  }
  const paintRange = () => range.style.setProperty("--p", ((range.value - range.min) / (range.max - range.min) * 100).toFixed(1) + "%");
  const syncRange = () => { if (count.value) range.value = clamp(+count.value, +range.min, +range.max); paintRange(); };

  let last = "";
  const escH = t => t.replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
  const done = document.getElementById("qDone"), doneText = document.getElementById("qDoneText");
  function update() {
    const e = estimate();
    paintEst(e);
    paintTierTotals();
    if (dockPlan) { const n = parseInt(count.value, 10) || 0; dockPlan.textContent = "Gói " + (picked("plan")[0] || "Cơ bản") + (n > 0 ? ", " + n + " slide" : ""); }
    const msg = message(e);
    if (msg !== last) {
      const before = new Set(last.split("\n"));
      bubble.innerHTML = msg.split("\n").map(l => '<span class="ln' + (last && !before.has(l) ? " is-new" : "") + '">' + escH(l) + "</span>").join("\n");
      last = msg;
      bubble.classList.remove("bump"); void bubble.offsetWidth; bubble.classList.add("bump");
      status.textContent = "";
      if (done) done.hidden = true;
    }
    if (cfg.email) mailBtn.href = "mailto:" + cfg.email + "?subject=" + encodeURIComponent("Hỏi giá làm slide") + "&body=" + encodeURIComponent(msg);
    save();
  }

  // Nút gửi: chép lời nhắn rồi mở Zalo/Facebook ở thẻ mới (là thẻ <a> nên không bị chặn cửa sổ bật lên)
  const zl = typeof zaloLink === "function" ? zaloLink() : "";
  if (zl) { zaloBtn.href = zl; zaloBtn.hidden = false; }
  else copyBtn.classList.replace("btn-ghost", "ring-btn");
  if (cfg.facebook) { fbBtn.href = cfg.facebook; fbBtn.hidden = false; }
  if (cfg.email) mailBtn.hidden = false;
  const steps = form.querySelector(".q-steps");
  function showDone(text) {
    status.textContent = "";
    if (!done) { status.textContent = text; return; }
    doneText.textContent = text;
    done.hidden = false;
    done.classList.remove("is-in"); void done.offsetWidth; done.classList.add("is-in");
    steps?.classList.add("is-sent");
  }
  const copyThen = where => copyText(message()).then(ok => {
    if (ok) showDone("Dán vào khung chat " + where + " rồi bấm gửi. Bslide sẽ báo giá và thời gian làm cho bạn.");
    else status.textContent = "Chưa chép được, hãy chọn chữ trong khung lời nhắn và sao chép tay.";
  });
  zaloBtn.addEventListener("click", () => copyThen("Zalo"));
  fbBtn.addEventListener("click", () => copyThen("Facebook"));
  const copyLabel = copyBtn.querySelector("span");
  copyBtn.addEventListener("click", async () => {
    const ok = await copyText(message());
    if (ok) showDone("Dán vào Zalo, Facebook hoặc email để gửi Bslide. Chúng mình sẽ báo giá và thời gian làm cho bạn.");
    else status.textContent = "Chưa chép được, hãy chọn chữ trong khung lời nhắn và sao chép tay.";
    if (ok) { copyLabel.textContent = "Đã chép"; setTimeout(() => { copyLabel.textContent = "Sao chép lời nhắn"; }, 1800); }
  });

  // Số slide: ô số, nút cộng trừ và thanh kéo luôn khớp nhau
  form.addEventListener("input", e => {
    if (e.target === range) count.value = range.value;
    if (e.target === count) syncRange(); else paintRange();
    update();
  });
  // Điện thoại: hàng gói kéo ngang, gói đang chọn luôn được cuộn vào tầm nhìn
  const row = form.querySelector(".q-tiers");
  function showTier(smooth) {
    const t = form.querySelector('[name="plan"]:checked')?.closest(".q-tier");
    if (!t || row.scrollWidth <= row.clientWidth + 2) return;
    const pad = parseFloat(getComputedStyle(row).scrollPaddingInlineStart) || 0;
    const left = row.scrollLeft + t.getBoundingClientRect().left - row.getBoundingClientRect().left - pad;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({left, behavior: smooth && !calm ? "smooth" : "instant"});
  }
  form.addEventListener("change", e => { update(); if (e.target.name === "plan") showTier(true); });
  form.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => {
    count.value = clamp((parseInt(count.value, 10) || 0) + +b.dataset.step, 1, 200);
    syncRange(); update();
  }));
  // Nút chọn một (mục đích, nội dung, thời gian): bấm lại lần nữa để bỏ chọn
  form.addEventListener("pointerdown", e => { const i = e.target.closest?.(".q-chip input[type=radio]"); if (i) i.dataset.was = i.checked ? "1" : ""; });
  form.addEventListener("click", e => {
    const i = e.target.closest?.(".q-chip input[type=radio]");
    if (i && e.detail && i.dataset.was === "1") { i.checked = false; i.dataset.was = ""; update(); }
  });
  form.addEventListener("submit", e => e.preventDefault());
  const dl = form.elements.namedItem("deadline");
  if (dl) {
    const d = new Date(), pad = x => String(x).padStart(2, "0");
    dl.min = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    form.addEventListener("change", e => {
      if (e.target.name === "when" && e.target.checked && dl.value) { dl.value = ""; update(); }
      if (e.target === dl && dl.value) { for (const r of form.querySelectorAll('input[name="when"]')) r.checked = false; update(); }
    });
  }
  const resetBtn = document.getElementById("qReset");
  let resetArm = 0;
  resetBtn.addEventListener("click", () => {
    if (!resetBtn.classList.contains("is-armed")) {
      resetBtn.classList.add("is-armed");
      resetBtn.lastChild.textContent = "Bấm lần nữa để xóa hết";
      clearTimeout(resetArm);
      resetArm = setTimeout(() => { resetBtn.classList.remove("is-armed"); resetBtn.lastChild.textContent = "Làm lại"; }, 3500);
      return;
    }
    clearTimeout(resetArm);
    resetBtn.classList.remove("is-armed"); resetBtn.lastChild.textContent = "Làm lại";
    form.reset();
    try { localStorage.removeItem(KEY); } catch {}
    syncRange(); update();
    status.textContent = "Đã xóa, bắt đầu lại từ đầu.";
  });

  if (dock) {
    const dz = document.getElementById("qDockZalo"), dm = document.getElementById("qDockMsg");
    if (zl) { dz.href = zl; dz.hidden = false; dz.addEventListener("click", () => copyThen("Zalo")); }
    else { dm.hidden = false; dm.addEventListener("click", () => form.querySelector(".q-sum").scrollIntoView({behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "start"})); }
    const sum = form.querySelector(".q-sum");
    if ("IntersectionObserver" in window) new IntersectionObserver(([en]) => dock.classList.toggle("is-on", !en.isIntersecting), {threshold: .15}).observe(sum);
    form.addEventListener("focusin", e => { if (e.target.matches("input[type=text], input[type=tel], input[type=url], input[type=number], input[type=date], textarea")) dock.classList.add("is-typing"); });
    form.addEventListener("focusout", () => dock.classList.remove("is-typing"));
  }
  restore();
  syncRange();
  update();
  // Trang báo giá vừa hiện (đổi từ ẩn sang hiện) thì cuộn hàng gói tới gói đang chọn
  let rowW = 0;
  if ("ResizeObserver" in window) new ResizeObserver(() => { const w = row.clientWidth; if (w && !rowW) showTier(false); rowW = w; }).observe(row);
  else showTier(false);
})();
