/* 담배꽁초 위험지도 스크립트 */
(function () {
  "use strict";

  var AREAS = window.AREAS;
  var PLACES = window.PLACES;
  var REPORT_KEY = "smoke-free-map-reports-v1";

  var state = { area: "all", activeId: null, reports: [], picking: false, picked: null };

  /* ---------- DOM ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var mapEl = $("map");
  var listEl = $("place-list");
  var listTitle = $("list-title");
  var chips = Array.prototype.slice.call(document.querySelectorAll(".chip"));
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  var panelMap = $("panel-map");
  var panelInfo = $("panel-info");

  /* ---------- 지도 ---------- */
  var map = L.map(mapEl, {
    scrollWheelZoom: false,
    zoomControl: true,
    attributionControl: true
  }).setView([37.532, 127.128], 13);

  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'
  }).addTo(map);

  var placeLayer = L.layerGroup().addTo(map);
  var reportLayer = L.layerGroup().addTo(map);
  var tempLayer = L.layerGroup().addTo(map);
  var markerById = {};

  function makePinIcon(place) {
    var color = AREAS[place.area].color;
    return L.divIcon({
      className: "pin-wrap",
      html: '<span class="pin" style="--pin:' + color + '">' + place.id + "</span>",
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      tooltipAnchor: [0, -16]
    });
  }

  var AREA_ORDER = ["cheonho", "seongnae", "jamsil"];

  function filteredPlaces() {
    var items = PLACES.slice();
    if (state.area !== "all") {
      return items.filter(function (p) { return p.area === state.area; });
    }
    // 전체 보기에서는 동네별로 묶어서 보여 줍니다.
    return items.sort(function (a, b) {
      var diff = AREA_ORDER.indexOf(a.area) - AREA_ORDER.indexOf(b.area);
      return diff !== 0 ? diff : a.id - b.id;
    });
  }

  function renderMarkers() {
    placeLayer.clearLayers();
    markerById = {};
    var items = filteredPlaces();
    items.forEach(function (p) {
      var marker = L.marker([p.lat, p.lng], { icon: makePinIcon(p), title: p.name, keyboard: true });
      marker.bindTooltip(p.shortName, { direction: "top", offset: [0, -4], opacity: 0.95 });
      marker.on("click", function () { openSheet(p.id, true); });
      marker.addTo(placeLayer);
      markerById[p.id] = marker;
    });
    fitTo(items);
  }

  function fitTo(items) {
    if (!items.length) return;
    var bounds = L.latLngBounds(items.map(function (p) { return [p.lat, p.lng]; }));
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
  }

  /* ---------- 목록 ---------- */
  function renderList() {
    var items = filteredPlaces();
    listEl.innerHTML = "";
    var lastArea = null;

    items.forEach(function (p) {
      if (state.area === "all" && p.area !== lastArea) {
        lastArea = p.area;
        var count = items.filter(function (x) { return x.area === p.area; }).length;
        var label = document.createElement("li");
        label.className = "place-group-label";
        label.innerHTML = '<i class="dot" style="background:' + AREAS[p.area].color + '"></i>' + AREAS[p.area].label + " " + count + "곳";
        listEl.appendChild(label);
      }
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "place-card" + (state.activeId === p.id ? " is-active" : "");
      btn.setAttribute("data-id", String(p.id));
      btn.setAttribute("aria-label", p.id + "번 " + p.name + " 자세히 보기");

      var num = document.createElement("span");
      num.className = "card-num";
      num.style.setProperty("--area", AREAS[p.area].color);
      num.textContent = String(p.id);

      var img = document.createElement("img");
      img.className = "card-thumb";
      img.src = p.photos[0].src;
      img.alt = "";
      img.loading = "lazy";
      img.width = 76;
      img.height = 58;

      var text = document.createElement("span");
      text.className = "card-text";
      var nm = document.createElement("span");
      nm.className = "card-name";
      nm.textContent = p.name;
      var meta = document.createElement("span");
      meta.className = "card-meta";
      meta.textContent = AREAS[p.area].label + " · " + p.summary;
      text.appendChild(nm);
      text.appendChild(meta);

      var arrow = document.createElement("span");
      arrow.className = "card-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";

      btn.appendChild(num);
      btn.appendChild(img);
      btn.appendChild(text);
      btn.appendChild(arrow);
      btn.addEventListener("click", function () { openSheet(p.id, true); });
      li.appendChild(btn);
      listEl.appendChild(li);
    });

    listTitle.textContent = (state.area === "all" ? "전체" : AREAS[state.area].label) + " " + items.length + "곳";
  }

  function setArea(area) {
    state.area = area;
    chips.forEach(function (c) {
      var on = c.getAttribute("data-area") === area;
      c.classList.toggle("is-active", on);
      c.setAttribute("aria-pressed", on ? "true" : "false");
    });
    renderMarkers();
    renderList();
  }

  chips.forEach(function (c) {
    c.addEventListener("click", function () { setArea(c.getAttribute("data-area")); });
  });

  /* ---------- 상세 시트 ---------- */
  var sheet = $("sheet");
  var backdrop = $("sheet-backdrop");
  var sheetClose = $("sheet-close");
  var gallery = $("sheet-gallery");
  var galleryNav = $("gallery-nav");
  var galCount = $("gal-count");
  var galPrev = $("gal-prev");
  var galNext = $("gal-next");
  var openedBy = null;

  function openSheet(id, moveMap) {
    var p = PLACES.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    state.activeId = id;
    var area = AREAS[p.area];

    // 목록/핀 활성 표시
    Array.prototype.forEach.call(document.querySelectorAll(".place-card"), function (c) {
      c.classList.toggle("is-active", c.getAttribute("data-id") === String(id));
    });
    Object.keys(markerById).forEach(function (k) {
      var el = markerById[k].getElement();
      if (el) el.classList.toggle("is-active", String(k) === String(id));
    });

    // 갤러리
    gallery.innerHTML = "";
    p.photos.forEach(function (ph, i) {
      var fig = document.createElement("figure");
      var img = document.createElement("img");
      img.src = ph.src;
      img.alt = ph.alt;
      img.loading = i === 0 ? "eager" : "lazy";
      img.decoding = "async";
      var cap = document.createElement("figcaption");
      cap.textContent = ph.caption;
      fig.appendChild(img);
      fig.appendChild(cap);
      gallery.appendChild(fig);
    });
    gallery.scrollLeft = 0;
    galleryNav.hidden = p.photos.length < 2;
    galCount.textContent = "1 / " + p.photos.length;

    // 본문
    var num = $("sheet-num");
    num.textContent = String(p.id);
    num.style.setProperty("--area", area.color);
    var tag = $("sheet-area");
    tag.textContent = area.label;
    tag.style.setProperty("--area", area.color);
    tag.style.setProperty("--area-soft", area.soft);
    sheet.style.setProperty("--area", area.color);
    sheet.style.setProperty("--area-soft", area.soft);

    $("sheet-title").textContent = p.name;
    $("sheet-address").textContent = p.address;
    $("sheet-summary").textContent = p.summary;
    $("sheet-scene").textContent = p.scene;

    var tips = $("sheet-tips");
    tips.innerHTML = "";
    p.tips.forEach(function (t) {
      var li = document.createElement("li");
      li.textContent = t;
      tips.appendChild(li);
    });
    $("sheet-coord").textContent = "위도 " + p.lat + ", 경도 " + p.lng + " · " + p.coordNote;

    $("link-naver").href = "https://map.naver.com/p/search/" + encodeURIComponent(p.naverQuery);
    $("link-kakao").href = "https://map.kakao.com/link/search/" + encodeURIComponent(p.naverQuery);
    $("link-directions").href = "https://www.google.com/maps/dir/?api=1&destination=" + p.lat + "," + p.lng;

    openedBy = document.activeElement;
    backdrop.hidden = false;
    sheet.hidden = false;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(function () {
      backdrop.classList.add("is-open");
      sheet.classList.add("is-open");
    });
    sheetClose.focus({ preventScroll: true });

    if (moveMap) {
      map.flyTo([p.lat, p.lng], 16, { duration: 0.55 });
    }
  }

  function closeSheet() {
    if (sheet.hidden) return;
    backdrop.classList.remove("is-open");
    sheet.classList.remove("is-open");
    document.body.style.overflow = "";
    state.activeId = null;
    Array.prototype.forEach.call(document.querySelectorAll(".place-card"), function (c) {
      c.classList.remove("is-active");
    });
    Object.keys(markerById).forEach(function (k) {
      var el = markerById[k].getElement();
      if (el) el.classList.remove("is-active");
    });
    window.setTimeout(function () {
      sheet.hidden = true;
      backdrop.hidden = true;
    }, 200);
    if (openedBy && typeof openedBy.focus === "function") {
      openedBy.focus({ preventScroll: true });
    }
    openedBy = null;
  }

  sheetClose.addEventListener("click", closeSheet);
  backdrop.addEventListener("click", closeSheet);
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !sheet.hidden) closeSheet();
  });

  // 갤러리 스크롤/버튼
  function galleryIndex() {
    var w = gallery.clientWidth || 1;
    return Math.max(0, Math.min(gallery.children.length - 1, Math.round(gallery.scrollLeft / w)));
  }
  function updateGalCount() {
    galCount.textContent = (galleryIndex() + 1) + " / " + gallery.children.length;
  }
  gallery.addEventListener("scroll", function () {
    window.clearTimeout(gallery._t);
    gallery._t = window.setTimeout(updateGalCount, 60);
  }, { passive: true });
  function goGallery(dir) {
    var idx = Math.max(0, Math.min(gallery.children.length - 1, galleryIndex() + dir));
    gallery.scrollTo({ left: idx * gallery.clientWidth, behavior: "smooth" });
  }
  galPrev.addEventListener("click", function () { goGallery(-1); });
  galNext.addEventListener("click", function () { goGallery(1); });

  /* ---------- 탭 전환 ---------- */
  function showTab(tab) {
    var isInfo = tab === "info";
    panelMap.hidden = isInfo;
    panelInfo.hidden = !isInfo;
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === tab;
      t.classList.toggle("is-active", on);
      if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    if (!isInfo) {
      window.setTimeout(function () { map.invalidateSize(); }, 60);
    }
  }
  function syncTabFromHash() {
    showTab(location.hash === "#info" ? "info" : "map");
  }
  window.addEventListener("hashchange", syncTabFromHash);
  tabs.forEach(function (t) {
    t.addEventListener("click", function (e) {
      // 해시가 이미 같아도 탭이 바뀌도록 직접 처리
      e.preventDefault();
      var tab = t.getAttribute("data-tab");
      var target = tab === "info" ? "#info" : "#map";
      if (location.hash !== target) {
        history.replaceState(null, "", target);
      }
      showTab(tab);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  /* ---------- 모둠원 추가 제보 (localStorage) ---------- */
  var pickBanner = $("pick-banner");
  var pickStart = $("pick-start");
  var pickCancel = $("pick-cancel");
  var pickStatus = $("pick-status");
  var reportForm = $("report-form");
  var reportList = $("report-list");
  var pickedCoord = $("picked-coord");
  var reportName = $("report-name");
  var reportNote = $("report-note");
  var reportCancel = $("report-cancel");
  var tempMarker = null;

  function loadReports() {
    try {
      var raw = window.localStorage.getItem(REPORT_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      state.reports = Array.isArray(arr) ? arr.filter(function (r) {
        return r && typeof r.lat === "number" && typeof r.lng === "number";
      }) : [];
    } catch (e) {
      state.reports = [];
    }
  }
  function saveReports() {
    try {
      window.localStorage.setItem(REPORT_KEY, JSON.stringify(state.reports));
      return true;
    } catch (e) {
      return false;
    }
  }

  function renderReports() {
    reportLayer.clearLayers();
    reportList.innerHTML = "";
    state.reports.forEach(function (r) {
      var icon = L.divIcon({
        className: "pin-wrap",
        html: '<span class="pin report-pin">제</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      var marker = L.marker([r.lat, r.lng], { icon: icon, title: r.name });

      var pop = document.createElement("div");
      var t = document.createElement("span");
      t.className = "pop-title";
      t.textContent = r.name;
      pop.appendChild(t);
      if (r.note) {
        var n = document.createElement("span");
        n.className = "pop-note";
        n.textContent = r.note;
        pop.appendChild(n);
      }
      var c = document.createElement("div");
      c.className = "pop-note";
      c.textContent = "좌표 " + r.lat.toFixed(5) + ", " + r.lng.toFixed(5) + " · 이 브라우저에만 저장";
      pop.appendChild(c);
      var rm = document.createElement("button");
      rm.type = "button";
      rm.className = "mini-btn danger pop-remove";
      rm.textContent = "이 제보 삭제";
      rm.addEventListener("click", function () { removeReport(r.id); });
      pop.appendChild(rm);
      marker.bindPopup(pop);
      marker.addTo(reportLayer);

      var li = document.createElement("li");
      li.className = "report-item";
      var info = document.createElement("div");
      var b = document.createElement("b");
      b.textContent = r.name;
      var small = document.createElement("small");
      small.textContent = (r.note ? r.note + " · " : "") + r.lat.toFixed(5) + ", " + r.lng.toFixed(5);
      info.appendChild(b);
      info.appendChild(small);
      var acts = document.createElement("div");
      acts.className = "mini-actions";
      var go = document.createElement("button");
      go.type = "button"; go.className = "mini-btn"; go.textContent = "지도에서 보기";
      go.addEventListener("click", function () {
        showTab("map");
        location.hash = "#map";
        window.setTimeout(function () {
          map.flyTo([r.lat, r.lng], 17, { duration: 0.5 });
          marker.openPopup();
        }, 80);
      });
      var cp = document.createElement("button");
      cp.type = "button"; cp.className = "mini-btn"; cp.textContent = "복사";
      cp.addEventListener("click", function () { copyReport(r, cp); });
      var del = document.createElement("button");
      del.type = "button"; del.className = "mini-btn danger"; del.textContent = "삭제";
      del.addEventListener("click", function () { removeReport(r.id); });
      acts.appendChild(go); acts.appendChild(cp); acts.appendChild(del);
      li.appendChild(info); li.appendChild(acts);
      reportList.appendChild(li);
    });
  }

  function copyReport(r, btn) {
    var text = "[추가 제보] " + r.name + " / " + r.note + " / 위도 " + r.lat.toFixed(5) + ", 경도 " + r.lng.toFixed(5);
    function done(ok) {
      btn.textContent = ok ? "복사됨" : "복사 실패";
      window.setTimeout(function () { btn.textContent = "복사"; }, 1500);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      done(ok);
    }
  }

  function removeReport(id) {
    state.reports = state.reports.filter(function (r) { return r.id !== id; });
    saveReports();
    renderReports();
  }

  function startPicking() {
    state.picking = true;
    mapEl.classList.add("map-picking");
    pickBanner.hidden = false;
    pickStatus.textContent = "지도에서 위치를 눌러 주세요.";
    reportForm.hidden = true;
    // 지도가 안 보이면 지도 탭으로
    showTab("map");
    if (window.innerWidth < 900) {
      mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  function stopPicking() {
    state.picking = false;
    state.picked = null;
    mapEl.classList.remove("map-picking");
    pickBanner.hidden = true;
    pickStatus.textContent = "";
    tempLayer.clearLayers();
    tempMarker = null;
  }

  pickStart.addEventListener("click", startPicking);
  pickCancel.addEventListener("click", stopPicking);
  reportCancel.addEventListener("click", function () {
    reportForm.hidden = true;
    tempLayer.clearLayers();
    tempMarker = null;
    state.picked = null;
    pickStatus.textContent = "";
  });

  map.on("click", function (e) {
    if (!state.picking) return;
    state.picked = { lat: e.latlng.lat, lng: e.latlng.lng };
    state.picking = false;
    mapEl.classList.remove("map-picking");
    pickBanner.hidden = true;
    tempLayer.clearLayers();
    tempMarker = L.marker([state.picked.lat, state.picked.lng], {
      icon: L.divIcon({
        className: "pin-wrap",
        html: '<span class="pin report-pin">제</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      })
    }).addTo(tempLayer);
    pickedCoord.textContent = state.picked.lat.toFixed(5) + ", " + state.picked.lng.toFixed(5);
    reportForm.hidden = false;
    pickStatus.textContent = "위치를 찍었습니다. 아래에 내용을 적어 주세요.";
    reportName.focus({ preventScroll: true });
  });

  reportForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!state.picked) return;
    var name = reportName.value.trim();
    if (!name) { reportName.focus(); return; }
    var rec = {
      id: "r" + Date.now(),
      name: name,
      note: reportNote.value.trim(),
      lat: state.picked.lat,
      lng: state.picked.lng,
      at: new Date().toISOString()
    };
    state.reports.push(rec);
    var ok = saveReports();
    reportForm.reset();
    reportForm.hidden = true;
    tempLayer.clearLayers();
    tempMarker = null;
    state.picked = null;
    pickStatus.textContent = ok ? "저장했습니다. 이 브라우저에만 남아 있습니다." : "저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.";
    renderReports();
  });

  /* ---------- 시작 ---------- */
  loadReports();
  renderReports();
  renderMarkers();
  renderList();
  syncTabFromHash();
})();
