/* 담배꽁초 위험지도 스크립트 */
(function () {
  "use strict";

  var AREAS = window.AREAS;
  var PLACES = window.PLACES;
  var SCHOOL = window.SCHOOL;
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
  var panelIngredients = $("panel-ingredients");
  var panelRules = $("panel-rules");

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

  /* ---------- 기준 위치: 영파여고 (항상 표시) ---------- */
  function renderSchool() {
    if (!SCHOOL) return;
    var icon = L.divIcon({
      className: "school-wrap",
      html: '<span class="school-pin"><span class="school-star">★</span></span>',
      iconSize: [40, 50],
      iconAnchor: [20, 47],
      tooltipAnchor: [0, 0]
    });
    var marker = L.marker([SCHOOL.lat, SCHOOL.lng], { icon: icon, title: SCHOOL.name, zIndexOffset: 1000, keyboard: true });
    marker.bindTooltip(SCHOOL.shortName, {
      permanent: true,
      direction: "left",
      offset: [-16, -26],
      className: "school-tip",
      opacity: 1
    });
    var pop = document.createElement("div");
    var t = document.createElement("span");
    t.className = "pop-title";
    t.textContent = SCHOOL.name + " (" + SCHOOL.shortName + ")";
    pop.appendChild(t);
    var a = document.createElement("div");
    a.className = "pop-note";
    a.textContent = SCHOOL.address;
    pop.appendChild(a);
    var c = document.createElement("div");
    c.className = "pop-note";
    c.textContent = "위도 " + SCHOOL.lat + ", 경도 " + SCHOOL.lng + " · 기준 위치";
    pop.appendChild(c);
    marker.bindPopup(pop);
    marker.addTo(placeLayer);
  }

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
    renderSchool();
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
    var pts = items.map(function (p) { return [p.lat, p.lng]; });
    if (SCHOOL) pts.push([SCHOOL.lat, SCHOOL.lng]);
    var bounds = L.latLngBounds(pts);
    map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15 });
    window.setTimeout(spreadPins, 30);
  }

  /* 지도를 멀리 봤을 때 가까이 붙은 핀들이 서로 가리지 않도록 살짝만 벌려 둡니다.
     (좌표 자체는 그대로이고, 가까이 확대하면 원래 자리로 돌아옵니다.) */
  function spreadPins() {
    var items = filteredPlaces();
    items.forEach(function (p) {
      var m = markerById[p.id];
      var el = m && m.getElement();
      var pin = el && el.querySelector(".pin");
      if (pin) pin.style.transform = "";
    });
    if (map.getZoom() >= 15) return;
    var pts = [];
    items.forEach(function (p) {
      var m = markerById[p.id];
      if (!m || !m.getElement()) return;
      pts.push({ p: p, xy: map.latLngToLayerPoint(m.getLatLng()) });
    });
    var groups = [];
    pts.forEach(function (pt) {
      var found = null;
      for (var i = 0; i < groups.length; i++) {
        for (var j = 0; j < groups[i].length; j++) {
          if (groups[i][j].xy.distanceTo(pt.xy) < 30) { found = groups[i]; break; }
        }
        if (found) break;
      }
      if (found) found.push(pt); else groups.push([pt]);
    });
    groups.forEach(function (g) {
      if (g.length < 2) return;
      var cx = 0, cy = 0;
      g.forEach(function (o) { cx += o.xy.x; cy += o.xy.y; });
      cx /= g.length; cy /= g.length;
      var R = Math.min(26, 10 + g.length * 4);
      g.forEach(function (o, i) {
        var ang = (-Math.PI / 2) + (2 * Math.PI * i) / g.length;
        var dx = (cx + Math.cos(ang) * R) - o.xy.x;
        var dy = (cy + Math.sin(ang) * R) - o.xy.y;
        dx = Math.max(-20, Math.min(20, dx));
        dy = Math.max(-20, Math.min(20, dy));
        var m = markerById[o.p.id];
        var pin = m && m.getElement() && m.getElement().querySelector(".pin");
        if (pin) pin.style.transform = "translate(" + Math.round(dx) + "px," + Math.round(dy) + "px)";
      });
    });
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
      img.src = p.thumb || p.photos[0].src;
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
  var TAB_IDS = ["map", "ingredients", "rules"];
  function showTab(tab) {
    if (TAB_IDS.indexOf(tab) === -1) tab = "map";
    panelMap.hidden = tab !== "map";
    panelIngredients.hidden = tab !== "ingredients";
    panelRules.hidden = tab !== "rules";
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === tab;
      t.classList.toggle("is-active", on);
      if (on) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    if (tab === "map") {
      window.setTimeout(function () { map.invalidateSize(); }, 60);
    }
  }
  function tabFromHash() {
    var h = (location.hash || "").replace("#", "");
    if (h === "info") return "ingredients"; // 예전 주소 호환
    return TAB_IDS.indexOf(h) !== -1 ? h : "map";
  }
  function syncTabFromHash() {
    showTab(tabFromHash());
  }
  window.addEventListener("hashchange", syncTabFromHash);
  map.on("zoomend", function () { window.setTimeout(spreadPins, 20); });
  window.addEventListener("resize", function () { window.setTimeout(spreadPins, 120); });
  tabs.forEach(function (t) {
    t.addEventListener("click", function (e) {
      // 해시가 이미 같아도 탭이 바뀌도록 직접 처리
      e.preventDefault();
      var tab = t.getAttribute("data-tab");
      var target = "#" + tab;
      if (location.hash !== target) {
        history.replaceState(null, "", target);
      }
      showTab(tab);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  /* ---------- 모둠원 추가 제보 (localStorage + 장소 검색) ---------- */
  var pickBanner = $("pick-banner");
  var pickStart = $("pick-start");
  var pickCancel = $("pick-cancel");
  var pickStatus = $("pick-status");
  var reportForm = $("report-form");
  var reportList = $("report-list");
  var pickedCoord = $("picked-coord");
  var reportName = $("report-name");
  var reportAddress = $("report-address");
  var reportNote = $("report-note");
  var reportCancel = $("report-cancel");
  var searchForm = $("search-form");
  var placeSearch = $("place-search");
  var searchBtn = $("search-btn");
  var searchResults = $("search-results");
  var searchStatus = $("search-status");
  var tempMarker = null;
  var searchSeq = 0;

  // 검색 결과를 가깝게 보여 주기 위한 기준점 (천호·성내 일대)
  var GEO_BIAS = { lat: 37.532, lng: 127.128 };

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

  function reportIcon() {
    return L.divIcon({
      className: "pin-wrap",
      html: '<span class="pin report-pin">제</span>',
      iconSize: [28, 28],
      iconAnchor: [14, 14]
    });
  }

  function renderReports() {
    reportLayer.clearLayers();
    reportList.innerHTML = "";
    state.reports.forEach(function (r) {
      var marker = L.marker([r.lat, r.lng], { icon: reportIcon(), title: r.name });

      var pop = document.createElement("div");
      var t = document.createElement("span");
      t.className = "pop-title";
      t.textContent = r.name;
      pop.appendChild(t);
      if (r.address) {
        var a = document.createElement("div");
        a.className = "pop-note";
        a.textContent = r.address;
        pop.appendChild(a);
      }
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
      small.textContent = (r.address ? r.address + " · " : "") + (r.note ? r.note + " · " : "") + r.lat.toFixed(5) + ", " + r.lng.toFixed(5);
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
    var text = "[추가 제보] " + r.name + (r.address ? " / " + r.address : "") + (r.note ? " / " + r.note : "") + " / 위도 " + r.lat.toFixed(5) + ", 경도 " + r.lng.toFixed(5);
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

  /* ---------- 장소 검색 (OpenStreetMap Nominatim + Photon) ---------- */
  function haversine(lat1, lng1, lat2, lng2) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function fetchJson(url, ms) {
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = window.setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 8000);
    return fetch(url, {
      headers: { "Accept": "application/json" },
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).finally(function () {
      window.clearTimeout(timer);
    });
  }

  function geocodeSearch(q) {
    var nomParams = new URLSearchParams({
      format: "jsonv2",
      q: q,
      addressdetails: "1",
      limit: "6",
      countrycodes: "kr",
      "accept-language": "ko",
      viewbox: "127.08,37.56,127.17,37.50"
    });
    var phoParams = new URLSearchParams({
      q: q,
      limit: "6",
      lat: String(GEO_BIAS.lat),
      lon: String(GEO_BIAS.lng),
      zoom: "11"
    });
    var nomUrl = "https://nominatim.openstreetmap.org/search?" + nomParams.toString();
    var phoUrl = "https://photon.komoot.io/api/?" + phoParams.toString();

    return Promise.allSettled([fetchJson(nomUrl, 9000), fetchJson(phoUrl, 9000)]).then(function (settled) {
      var out = [];

      // Nominatim (OpenStreetMap)
      if (settled[0].status === "fulfilled" && Array.isArray(settled[0].value)) {
        settled[0].value.forEach(function (it) {
          var lat = parseFloat(it.lat), lng = parseFloat(it.lon);
          if (!isFinite(lat) || !isFinite(lng)) return;
          var nm = it.name || String(it.display_name || "").split(",")[0].trim();
          if (!nm) return;
          var nomAddr = String(it.display_name || "").replace(/,\s*대한민국$/, "");
          out.push({ name: String(nm), address: nomAddr, lat: lat, lng: lng });
        });
      }

      // Photon (OpenStreetMap 기반)
      if (settled[1].status === "fulfilled" && settled[1].value && Array.isArray(settled[1].value.features)) {
        settled[1].value.features.forEach(function (f) {
          var pr = f.properties || {};
          var c = f.geometry && f.geometry.coordinates;
          if (!c) return;
          if (pr.countrycode && pr.countrycode !== "KR") return;
          var lat = c[1], lng = c[0];
          if (!isFinite(lat) || !isFinite(lng)) return;
          var nm = pr.name || [pr.street, pr.housenumber].filter(Boolean).join(" ");
          if (!nm) return;
          var streetPart = pr.street ? (pr.street + (pr.housenumber ? " " + pr.housenumber : "")) : "";
          var addr = [streetPart, pr.district, pr.city].filter(Boolean).join(", ");
          out.push({ name: String(nm), address: addr, lat: lat, lng: lng });
        });
      }

      // 가까운 곳부터 정렬하고 같은 장소는 하나만 남깁니다.
      out.forEach(function (r) {
        r.dist = haversine(GEO_BIAS.lat, GEO_BIAS.lng, r.lat, r.lng);
      });
      out.sort(function (a, b) { return a.dist - b.dist; });
      var picked = [];
      out.forEach(function (r) {
        var an = r.name.replace(/\s+/g, "").toLowerCase();
        var dup = picked.some(function (x) {
          if (haversine(x.lat, x.lng, r.lat, r.lng) > 0.05) return false;
          var xn = x.name.replace(/\s+/g, "").toLowerCase();
          return xn === an || xn.indexOf(an) !== -1 || an.indexOf(xn) !== -1;
        });
        if (!dup) picked.push(r);
      });
      // 이 지역(50km 안) 결과가 있으면 먼 곳 결과는 접어 둡니다.
      var local = picked.filter(function (r) { return r.dist <= 50; });
      if (local.length) picked = local;
      return picked.slice(0, 7);
    });
  }

  function fmtDist(km) {
    return km < 1 ? Math.round(km * 1000) + "m" : km.toFixed(1) + "km";
  }

  function renderSearchResults(results) {
    searchResults.innerHTML = "";
    if (!results.length) {
      searchStatus.textContent = "검색 결과가 없습니다. 네이버지도에서 주소를 복사해 다시 검색해 보거나, '지도에서 직접 찍기'로 위치를 지정해 주세요.";
      return;
    }
    searchStatus.textContent = results.length + "곳을 찾았습니다. 맞는 곳을 누르면 지도에 표시됩니다.";
    results.forEach(function (r) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "result-btn";
      var nm = document.createElement("strong");
      nm.textContent = r.name;
      var ad = document.createElement("span");
      ad.textContent = r.address || "주소 정보 없음";
      var ds = document.createElement("em");
      ds.textContent = "천호·성내 기준 " + fmtDist(r.dist);
      btn.appendChild(nm);
      btn.appendChild(ad);
      btn.appendChild(ds);
      btn.addEventListener("click", function () { applySearchResult(r); });
      li.appendChild(btn);
      searchResults.appendChild(li);
    });
  }

  function runSearch(q) {
    var seq = ++searchSeq;
    searchResults.innerHTML = "";
    searchStatus.textContent = "검색 중...";
    searchBtn.disabled = true;
    searchBtn.textContent = "검색 중";
    geocodeSearch(q).then(function (results) {
      if (seq !== searchSeq) return;
      renderSearchResults(results);
    }).catch(function () {
      if (seq !== searchSeq) return;
      searchStatus.textContent = "검색 서버에 연결하지 못했습니다. 잠시 후 다시 시도하거나 '지도에서 직접 찍기'로 위치를 지정해 주세요.";
    }).then(function () {
      if (seq !== searchSeq) return;
      searchBtn.disabled = false;
      searchBtn.textContent = "검색";
    });
  }

  function setTempMarker(lat, lng) {
    tempLayer.clearLayers();
    tempMarker = L.marker([lat, lng], { icon: reportIcon() }).addTo(tempLayer);
    pickedCoord.textContent = lat.toFixed(5) + ", " + lng.toFixed(5);
  }

  function applySearchResult(r) {
    state.picked = { lat: r.lat, lng: r.lng };
    state.picking = false;
    mapEl.classList.remove("map-picking");
    pickBanner.hidden = true;
    setTempMarker(r.lat, r.lng);
    reportName.value = r.name.slice(0, 40);
    reportAddress.value = (r.address || "").slice(0, 120);
    reportForm.hidden = false;
    pickStatus.textContent = "검색한 위치를 지도에 표시했습니다. 위치가 다르면 '지도에서 직접 찍기'로 옮기세요.";
    map.flyTo([r.lat, r.lng], 17, { duration: 0.55 });
    if (window.innerWidth < 900) {
      mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  searchForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var q = placeSearch.value.trim();
    if (q.length < 2) {
      searchStatus.textContent = "가게 이름이나 주소를 두 글자 이상 입력해 주세요.";
      placeSearch.focus();
      return;
    }
    runSearch(q);
  });

  /* ---------- 지도에서 직접 찍기 ---------- */
  function startPicking() {
    state.picking = true;
    mapEl.classList.add("map-picking");
    pickBanner.hidden = false;
    pickStatus.textContent = "지도에서 위치를 눌러 주세요.";
    showTab("map");
    if (window.innerWidth < 900) {
      mapEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
  function stopPicking() {
    state.picking = false;
    mapEl.classList.remove("map-picking");
    pickBanner.hidden = true;
    pickStatus.textContent = state.picked ? "위치 지정을 취소했습니다." : "";
  }

  pickStart.addEventListener("click", startPicking);
  pickCancel.addEventListener("click", stopPicking);
  reportCancel.addEventListener("click", function () {
    reportForm.hidden = true;
    reportForm.reset();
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
    setTempMarker(state.picked.lat, state.picked.lng);
    reportForm.hidden = false;
    pickStatus.textContent = "지도를 눌러 위치를 지정했습니다. 이름과 내용을 확인해 주세요.";
  });

  reportForm.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!state.picked) return;
    var name = reportName.value.trim();
    if (!name) { reportName.focus(); return; }
    var rec = {
      id: "r" + Date.now(),
      name: name,
      address: reportAddress.value.trim(),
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
