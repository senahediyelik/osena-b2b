/* OSENA B2B – bayi sipariş sistemi */
(function () {
  'use strict';
  var A = window.SENA_AYAR || {};
  var sb = window.supabase.createClient(A.SUPABASE_URL, A.SUPABASE_ANON_KEY);
  var $ = function (s, e) { return (e || document).querySelector(s); };
  var $$ = function (s, e) { return Array.prototype.slice.call((e || document).querySelectorAll(s)); };
  var ana = $('#ana');

  var oturum = null, profil = null, urunler = [], ayar = { kdv: 20, banka: '' }, secKat = 'Tümü', araMetni = '';

  // ---------- yardımcılar ----------
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tl(n) { return n == null || isNaN(n) ? '—' : Number(n).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺'; }
  function tarih(d) { return d ? new Date(d).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' }) : ''; }
  function bildir(m, hata) { var b = $('#bildirim'); b.textContent = m; b.className = hata ? 'hata' : ''; b.hidden = false; clearTimeout(bildir.t); bildir.t = setTimeout(function () { b.hidden = true; }, hata ? 5000 : 2600); }
  function oran() { return profil ? (1 - (+profil.grup_iskonto || 0) / 100) * (1 - (+profil.ozel_iskonto || 0) / 100) : 1; }
  function bayiFiyat(liste) { return liste == null ? null : Math.round(liste * oran() * 100) / 100; }
  function toplamIskonto() { return Math.round((1 - oran()) * 10000) / 100; }
  function vkey(v) { return (v.renk_kod || '') + '|' + (v.renk || ''); }
  function modal(html) { $('#mIc').innerHTML = html; $('#modal').hidden = false; }
  function modalKapat() { $('#modal').hidden = true; $('#mIc').innerHTML = ''; }
  $('#modal').addEventListener('click', function (e) { if (e.target.hasAttribute('data-kapat')) modalKapat(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') modalKapat(); });
  var DURUM = { stokta: 'Stokta', uretimde: 'Üretimde', yok: 'Stokta yok' };
  function durumHtml(v) {
    if (!v || !v.durum) return '<span class="durum d-bilinmiyor">Stok bilgisi yakında</span>';
    var t = DURUM[v.durum] || v.durum;
    if (v.durum === 'uretimde' && v.tahmini) t += ' · tahmini ' + tarih(v.tahmini);
    if (v.durum === 'stokta' && v.stok != null && profil && profil.admin) t += ' (' + v.stok + ')';
    return '<span class="durum d-' + h(v.durum) + '">' + h(t) + '</span>';
  }
  var SDURUM = { yeni: 'Yeni', onaylandi: 'Onaylandı', hazirlaniyor: 'Hazırlanıyor', sevk: 'Sevk edildi', teslim: 'Teslim edildi', iptal: 'İptal' };
  var ODEME = { vadeli: 'Vadeli (cari hesap)', havale: 'Havale / EFT', kart: 'Kredi kartı' };

  // ---------- sepet (tarayıcıda, kullanıcıya özel) ----------
  function sepetAnahtar() { return 'osena_sepet_' + (oturum ? oturum.user.id : 'x'); }
  function sepet() { try { return JSON.parse(localStorage.getItem(sepetAnahtar()) || '[]'); } catch (e) { return []; } }
  function sepetYaz(s) { try { localStorage.setItem(sepetAnahtar(), JSON.stringify(s)); } catch (e) {} sepetSay(); }
  function sepetSay() { $('#sepetSay').textContent = sepet().reduce(function (a, k) { return a + 1; }, 0); }
  function sepeteEkle(kod, v, adet) {
    adet = parseInt(adet, 10); if (!adet || adet < 1) return;
    var s = sepet(), k = s.find(function (x) { return x.kod === kod && x.v === vkey(v); });
    if (k) k.adet += adet; else s.push({ kod: kod, v: vkey(v), renk_kod: v.renk_kod || '', renk: v.renk || '', adet: adet });
    sepetYaz(s);
  }
  function urunBul(kod) { return urunler.find(function (u) { return u.kod === kod; }); }
  function varyantBul(u, key) { return u && (u.varyant || []).find(function (v) { return vkey(v) === key; }); }

  // ---------- yönlendirme ----------
  window.addEventListener('hashchange', yonlendir);
  function yonlendir() {
    var yol = (location.hash || '#/katalog').slice(2).split('/');
    $$('nav#menu a').forEach(function (a) { a.classList.toggle('akt', a.getAttribute('href') === '#/' + yol[0]); });
    if (!oturum) return girisSayfasi();
    if (!profil) return profilTamamla();
    if (profil.durum !== 'onayli' && !profil.admin) return beklemeSayfasi();
    window.scrollTo(0, 0);
    switch (yol[0]) {
      case 'sepet': return sepetSayfasi();
      case 'hizli': return hizliSayfasi();
      case 'siparisler': return yol[1] ? siparisDetay(yol[1]) : siparislerSayfasi();
      case 'hesap': return hesapSayfasi();
      case 'yonetim': return profil.admin ? yonetim(yol[1] || 'siparisler', yol[2]) : katalogSayfasi();
      default: return katalogSayfasi();
    }
  }

  // ---------- giriş / başvuru ----------
  function girisSayfasi(sekme) {
    $('#menu').hidden = true; $('#araKutu').hidden = true;
    ana.innerHTML = '<div class="giris"><div class="hero"><h1>OSENA Bayi Sipariş Sistemi</h1>' +
      '<p>Mobilya aksesuarlarında üretici fiyatlarıyla, 7/24 sipariş.</p><ul>' +
      '<li>Size özel iskontolu fiyatlarla tüm katalog</li><li>Renk seçenekleri, koli adetleri ve teknik çizimler</li>' +
      '<li>Stok ve üretim durumu, tahmini stoğa giriş tarihi</li><li>Hızlı sipariş, sipariş geçmişi ve tekrar sipariş</li></ul>' +
      '<p style="opacity:.8;font-size:13px">Henüz bayimiz değil misiniz? Başvuru formunu doldurun; onaylandığında fiyatlarınız açılır.</p></div>' +
      '<div class="kart"><div class="sekme"><button data-s="giris">Bayi Girişi</button><button data-s="basvuru">Bayi Başvurusu</button></div><div id="gForm"></div></div></div>';
    function goster(s) {
      $$('.sekme button').forEach(function (b) { b.classList.toggle('akt', b.dataset.s === s); });
      if (s === 'giris') {
        $('#gForm').innerHTML = '<form id="fG"><label>E-posta</label><input name="email" type="email" required autocomplete="username">' +
          '<label>Şifre</label><input name="sifre" type="password" required autocomplete="current-password">' +
          '<p><button class="btn" style="width:100%;justify-content:center">Giriş yap</button></p>' +
          '<p class="mini"><a href="#" id="sifreUnut">Şifremi unuttum</a></p></form>';
        $('#fG').onsubmit = function (e) {
          e.preventDefault(); var f = e.target, b = $('button', f); b.disabled = true;
          sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.sifre.value }).then(function (r) {
            b.disabled = false; if (r.error) bildir('Giriş yapılamadı: e-posta veya şifre hatalı.', true);
          });
        };
        $('#sifreUnut').onclick = function (e) {
          e.preventDefault(); var m = $('#fG').email.value.trim();
          if (!m) return bildir('Önce e-posta adresinizi yazın.', true);
          sb.auth.resetPasswordForEmail(m, { redirectTo: location.origin + location.pathname + '#/yeni-sifre' }).then(function (r) {
            bildir(r.error ? 'Gönderilemedi: ' + r.error.message : 'Şifre yenileme bağlantısı e-postanıza gönderildi.', !!r.error);
          });
        };
      } else {
        $('#gForm').innerHTML = '<form id="fB"><div class="ikili">' +
          '<div><label>Firma ünvanı *</label><input name="firma" required></div><div><label>Yetkili adı soyadı *</label><input name="yetkili" required></div>' +
          '<div><label>Telefon *</label><input name="telefon" required></div><div><label>İl *</label><input name="il" required></div>' +
          '<div><label>Vergi dairesi</label><input name="vergi_dairesi"></div><div><label>Vergi no / TC</label><input name="vergi_no"></div></div>' +
          '<label>Adres</label><textarea name="adres" rows="2"></textarea><div class="ikili">' +
          '<div><label>E-posta *</label><input name="email" type="email" required autocomplete="username"></div>' +
          '<div><label>Şifre (en az 8 karakter) *</label><input name="sifre" type="password" minlength="8" required autocomplete="new-password"></div></div>' +
          '<p><button class="btn tur" style="width:100%;justify-content:center">Başvuruyu gönder</button></p></form>';
        $('#fB').onsubmit = function (e) {
          e.preventDefault(); var f = e.target, b = $('button', f); b.disabled = true;
          var bilgi = {}; ['firma', 'yetkili', 'telefon', 'il', 'vergi_dairesi', 'vergi_no', 'adres'].forEach(function (k) { bilgi[k] = f[k].value.trim(); });
          try { sessionStorage.setItem('osena_basvuru', JSON.stringify(bilgi)); } catch (x) {}
          sb.auth.signUp({ email: f.email.value.trim(), password: f.sifre.value, options: { data: { osena: bilgi } } }).then(function (r) {
            b.disabled = false;
            if (r.error) return bildir('Başvuru alınamadı: ' + r.error.message, true);
            if (!r.data.session) bildir('Başvurunuz alındı. E-postanızı doğruladıktan sonra giriş yapabilirsiniz.');
          });
        };
      }
    }
    $$('.sekme button').forEach(function (b) { b.onclick = function () { goster(b.dataset.s); }; });
    goster(sekme || 'giris');
  }

  function profilTamamla() {
    var bilgi = {};
    try { bilgi = JSON.parse(sessionStorage.getItem('osena_basvuru') || 'null') || (oturum.user.user_metadata || {}).osena || {}; } catch (e) {}
    if (bilgi.firma) {
      var kayit = Object.assign({ id: oturum.user.id, email: oturum.user.email }, bilgi);
      return sb.from('b2b_profiller').insert(kayit).then(function (r) {
        if (r.error) { bildir('Başvuru kaydedilemedi: ' + r.error.message, true); return; }
        try { sessionStorage.removeItem('osena_basvuru'); } catch (e) {}
        profilYukle().then(yonlendir);
      });
    }
    $('#menu').hidden = true;
    ana.innerHTML = '<div class="kart" style="max-width:640px;margin:auto"><h1>Bayi başvurunuzu tamamlayın</h1><form id="fP"><div class="ikili">' +
      '<div><label>Firma ünvanı *</label><input name="firma" required></div><div><label>Yetkili *</label><input name="yetkili" required></div>' +
      '<div><label>Telefon *</label><input name="telefon" required></div><div><label>İl *</label><input name="il" required></div>' +
      '<div><label>Vergi dairesi</label><input name="vergi_dairesi"></div><div><label>Vergi no</label><input name="vergi_no"></div></div>' +
      '<label>Adres</label><textarea name="adres" rows="2"></textarea><p><button class="btn tur">Gönder</button> <button type="button" class="btn ikincil" id="cik">Çıkış</button></p></form></div>';
    $('#cik').onclick = cikis;
    $('#fP').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, b = {};
      ['firma', 'yetkili', 'telefon', 'il', 'vergi_dairesi', 'vergi_no', 'adres'].forEach(function (k) { b[k] = f[k].value.trim(); });
      try { sessionStorage.setItem('osena_basvuru', JSON.stringify(b)); } catch (x) {}
      profilTamamla();
    };
  }

  function beklemeSayfasi() {
    $('#menu').hidden = true; $('#araKutu').hidden = true;
    var red = profil.durum === 'red';
    ana.innerHTML = '<div class="kart" style="max-width:640px;margin:40px auto;text-align:center"><h1>' + (red ? 'Başvurunuz onaylanmadı' : 'Başvurunuz alındı') + '</h1>' +
      '<p>' + (red ? 'Detaylı bilgi için satış ekibimizle iletişime geçebilirsiniz.' : 'Sayın <b>' + h(profil.yetkili) + '</b>, <b>' + h(profil.firma) + '</b> adına yaptığınız bayi başvurusu inceleniyor. Onaylandığında bu sayfadan size özel fiyatlarla sipariş verebileceksiniz.') + '</p>' +
      '<p><button class="btn ikincil" id="cik">Çıkış yap</button></p></div>';
    $('#cik').onclick = cikis;
  }

  function cikis() { sb.auth.signOut().then(function () { location.hash = '#/'; }); }

  // ---------- veri ----------
  function profilYukle() {
    return sb.from('b2b_profiller').select('*').eq('id', oturum.user.id).maybeSingle().then(function (r) { profil = r.data || null; return profil; });
  }
  function urunleriYukle() {
    return sb.from('b2b_urunler').select('*').eq('aktif', true).order('sira').then(function (r) {
      if (r.error) { bildir('Ürünler yüklenemedi: ' + r.error.message, true); return; }
      urunler = r.data || [];
      return sb.from('b2b_ayarlar').select('*').then(function (a) {
        (a.data || []).forEach(function (x) { ayar[x.anahtar] = x.deger; });
        ayar.kdv = +ayar.kdv || 20;
      });
    });
  }

  // ---------- katalog ----------
  function kategoriler() {
    var c = {}; urunler.forEach(function (u) { c[u.kategori] = (c[u.kategori] || 0) + 1; });
    return [['Tümü', urunler.length]].concat(Object.keys(c).map(function (k) { return [k, c[k]]; }));
  }
  function minFiyat(u) {
    var f = (u.varyant || []).map(function (v) { return v.fiyat; }).filter(function (x) { return x != null; });
    return f.length ? Math.min.apply(null, f) : null;
  }
  function katalogSayfasi() {
    $('#araKutu').hidden = false;
    ana.innerHTML = '<div class="katalog"><aside class="kategoriler" id="kats"></aside><section><div class="ust-bilgi"><h1 id="kBaslik" style="margin:0"></h1>' +
      '<span class="iskonto-rozet">Size özel toplam iskonto: %' + toplamIskonto().toLocaleString('tr-TR') + '</span></div><div class="izgara" id="izg"></div></section></div>';
    $('#kats').innerHTML = kategoriler().map(function (k) { return '<button data-k="' + h(k[0]) + '" class="' + (k[0] === secKat ? 'akt' : '') + '">' + h(k[0]) + ' <small>' + k[1] + '</small></button>'; }).join('');
    $$('#kats button').forEach(function (b) { b.onclick = function () { secKat = b.dataset.k; $('#ara').value = ''; araMetni = ''; katalogSayfasi(); }; });
    izgaraCiz();
  }
  function izgaraCiz() {
    var q = araMetni.toLocaleLowerCase('tr');
    var list = urunler.filter(function (u) {
      if (q) return (u.kod + ' ' + u.ad + ' ' + (u.aciklama || '') + ' ' + u.kategori).toLocaleLowerCase('tr').indexOf(q) >= 0;
      return secKat === 'Tümü' || u.kategori === secKat;
    });
    var bas = $('#kBaslik'); if (!bas) return;
    bas.textContent = q ? '"' + araMetni + '" için ' + list.length + ' ürün' : secKat;
    $('#izg').innerHTML = list.length ? list.map(function (u) {
      var m = minFiyat(u);
      return '<div class="urun" data-kod="' + h(u.kod) + '"><div class="gor">' + (u.eko ? '<span class="etiket">EKO</span>' : '') +
        '<img loading="lazy" src="' + h(u.gorsel) + '" alt=""></div><div class="bd"><span class="kod">' + h(u.kod) + '</span><span class="ad">' + h(u.ad) + '</span>' +
        (u.aciklama ? '<span class="ack">' + h(u.aciklama) + '</span>' : '') +
        '<div class="renkler">' + (u.varyant || []).slice(0, 5).map(function (v) { return '<span>' + h(v.renk) + '</span>'; }).join('') + '</div>' +
        '<div class="fiyat">' + (m == null ? '<b style="font-size:14px">Fiyat sorunuz</b>' : (u.varyant.length > 1 ? '<small>başlayan</small>' : '') + '<b>' + tl(bayiFiyat(m)) + '</b><s>' + tl(m) + '</s><small>+KDV</small>') + '</div>' +
        '<span class="mini">Koli içi: ' + (u.koli || '—') + ' adet</span></div></div>';
    }).join('') : '<div class="bos">Ürün bulunamadı.</div>';
    $$('#izg .urun').forEach(function (d) { d.onclick = function () { urunDetay(d.dataset.kod); }; });
  }
  var araZ;
  $('#ara').addEventListener('input', function (e) {
    clearTimeout(araZ); araZ = setTimeout(function () {
      araMetni = e.target.value.trim();
      if (!/^#\/(katalog)?$/.test(location.hash || '#/')) { location.hash = '#/katalog'; return; }
      izgaraCiz();
    }, 180);
  });

  function urunDetay(kod) {
    var u = urunBul(kod); if (!u) return;
    var satirlar = (u.varyant || []).map(function (v, i) {
      return '<tr><td><b>' + h(v.renk_kod ? v.renk_kod + '-' : '') + h(v.renk) + '</b><br>' + durumHtml(v) + '</td>' +
        '<td class="sag"><s class="mini">' + tl(v.fiyat) + '</s><br><b>' + (v.fiyat == null ? 'Fiyat sorunuz' : tl(bayiFiyat(v.fiyat))) + '</b></td>' +
        '<td>' + (v.fiyat == null ? '' : '<div class="adet"><input type="number" min="0" value="0" data-i="' + i + '"><button data-i="' + i + '" data-koli>+1 koli</button></div>') + '</td></tr>';
    }).join('');
    modal('<div class="detay"><div class="gor"><img src="' + h(u.gorsel) + '" alt="">' +
      '<p class="mini">Görsel ve teknik çizim OSENA 2026 kataloğundan alınmıştır. <a href="img/s/' + u.sayfa + '.webp" target="_blank">Katalog sayfasının tamamını aç</a></p></div>' +
      '<div><span class="kod">' + h(u.kategori) + ' · Ürün kodu ' + h(u.kod) + '</span><h1 style="margin-top:4px">' + h(u.ad) + (u.eko ? ' <span class="etiket" style="position:static">EKO</span>' : '') + '</h1>' +
      (u.aciklama ? '<p>' + h(u.aciklama) + '</p>' : '') + '<p><b>Koli içi adet:</b> ' + (u.koli || '—') + '</p>' +
      (u.varyant && u.varyant.length ? '<table><thead><tr><th>Renk / stok</th><th class="sag">Size özel fiyat</th><th>Adet</th></tr></thead><tbody>' + satirlar + '</tbody></table>' +
        '<p class="mini">Fiyatlar TL olup KDV hariçtir. Üstü çizili fiyat liste fiyatıdır.</p>' : '') +
      (u.fiyat_sor ? '<div class="uyari">Bu ürün özel üretimdir; fiyat ve termin için satış ekibimizle iletişime geçin.</div>' : '<p><button class="btn tur" id="ekle">Sepete ekle</button> <a class="btn ikincil" href="#/sepet" data-kapat>Sepete git</a></p>') +
      '</div></div>');
    $$('#mIc [data-koli]').forEach(function (b) { b.onclick = function () { var i = $('#mIc input[data-i="' + b.dataset.i + '"]'); i.value = (+i.value || 0) + (u.koli || 1); }; });
    var e = $('#ekle'); if (e) e.onclick = function () {
      var n = 0;
      $$('#mIc input[data-i]').forEach(function (i) { var a = parseInt(i.value, 10); if (a > 0) { sepeteEkle(u.kod, u.varyant[+i.dataset.i], a); n++; i.value = 0; } });
      if (!n) return bildir('Önce adet girin.', true);
      bildir('Sepete eklendi.'); modalKapat();
    };
  }

  // ---------- hızlı sipariş ----------
  function hizliSayfasi() {
    $('#araKutu').hidden = false;
    ana.innerHTML = '<h1>Hızlı Sipariş</h1><div class="kart"><p>Her satıra <b>ürün kodu</b>, (varsa) <b>renk kodu</b> ve <b>adet</b> yazın. Excel\'den iki ya da üç sütunu kopyalayıp yapıştırabilirsiniz.</p>' +
      '<p class="mini">Örnek:<br>2103 01 48<br>12136 01 280<br>2590 1000</p><textarea id="hz" rows="10" placeholder="2103 01 48"></textarea>' +
      '<p><button class="btn tur" id="hzE">Sepete ekle</button></p><div id="hzS"></div></div>';
    $('#hzE').onclick = function () {
      var hatalar = [], eklenen = 0;
      $('#hz').value.split(/\n/).forEach(function (sat, i) {
        var p = sat.trim().split(/[\s;,\t]+/).filter(Boolean); if (!p.length) return;
        var kod = p[0], adet = parseInt(p[p.length - 1], 10), rk = p.length > 2 ? p[1].replace(/-.*/, '') : null;
        var u = urunBul(kod);
        if (!u) return hatalar.push((i + 1) + '. satır: "' + kod + '" kodlu ürün bulunamadı');
        var fv = (u.varyant || []).filter(function (v) { return v.fiyat != null; });
        var v = rk ? fv.find(function (x) { return x.renk_kod === rk.padStart(2, '0'); }) : (fv.length === 1 ? fv[0] : null);
        if (!v) return hatalar.push((i + 1) + '. satır: ' + kod + ' için renk kodu gerekli (' + fv.map(function (x) { return x.renk_kod + '-' + x.renk; }).join(', ') + ')');
        if (!(adet > 0)) return hatalar.push((i + 1) + '. satır: adet hatalı');
        sepeteEkle(u.kod, v, adet); eklenen++;
      });
      $('#hzS').innerHTML = (eklenen ? '<p><b>' + eklenen + ' satır sepete eklendi.</b> <a href="#/sepet">Sepete git →</a></p>' : '') +
        (hatalar.length ? '<div class="uyari">' + hatalar.map(h).join('<br>') + '</div>' : '');
    };
  }

  // ---------- sepet ----------
  function sepetSatirlari() {
    return sepet().map(function (k, i) {
      var u = urunBul(k.kod), v = varyantBul(u, k.v);
      return { i: i, k: k, u: u, v: v, birim: v ? bayiFiyat(v.fiyat) : null };
    });
  }
  function sepetSayfasi() {
    $('#araKutu').hidden = false;
    var s = sepetSatirlari();
    if (!s.length) { ana.innerHTML = '<h1>Sepet</h1><div class="bos">Sepetiniz boş. <a href="#/katalog">Kataloğa dön</a></div>'; return; }
    var ara = 0;
    var rows = s.map(function (r) {
      if (!r.u || !r.v) return '<tr><td colspan="6">' + h(r.k.kod) + ' artık satışta değil. <button class="btn kucuk kirmizi" data-sil="' + r.i + '">Kaldır</button></td></tr>';
      var t = r.birim * r.k.adet; ara += t;
      var koliUyari = r.u.koli && r.k.adet % r.u.koli ? '<br><span class="mini">Koli içi ' + r.u.koli + ' adet</span>' : '';
      return '<tr><td><img src="' + h(r.u.gorsel) + '" style="width:64px;height:48px;object-fit:contain"></td><td><span class="kod">' + h(r.u.kod) + '</span><br><b>' + h(r.u.ad) + '</b><br><span class="mini">' + h((r.v.renk_kod ? r.v.renk_kod + '-' : '') + r.v.renk) + '</span> ' + durumHtml(r.v) + '</td>' +
        '<td class="sag">' + tl(r.birim) + '<br><s class="mini">' + tl(r.v.fiyat) + '</s></td>' +
        '<td><div class="adet"><input type="number" min="1" value="' + r.k.adet + '" data-adet="' + r.i + '"></div>' + koliUyari + '</td><td class="sag"><b>' + tl(t) + '</b></td>' +
        '<td><button class="btn kucuk ikincil" data-sil="' + r.i + '" title="Kaldır">✕</button></td></tr>';
    }).join('');
    var kdv = ara * ayar.kdv / 100;
    var odemeler = (profil.vadeli ? '<label style="display:flex;gap:8px;align-items:center;color:var(--yazi)"><input type="radio" name="od" value="vadeli" style="width:auto" checked> Vadeli – cari hesabıma işlensin' + (profil.vade_gun ? ' (' + profil.vade_gun + ' gün)' : '') + '</label>' : '') +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--yazi)"><input type="radio" name="od" value="havale" style="width:auto"' + (profil.vadeli ? '' : ' checked') + '> Havale / EFT</label>' +
      '<label style="display:flex;gap:8px;align-items:center;color:#97a1ad"><input type="radio" disabled style="width:auto"> Kredi kartı (yakında)</label>';
    ana.innerHTML = '<h1>Sepet</h1><div class="tablo-kap"><table><thead><tr><th></th><th>Ürün</th><th class="sag">Birim (KDV hariç)</th><th>Adet</th><th class="sag">Tutar</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div style="display:grid;grid-template-columns:1fr 380px;gap:22px;margin-top:18px" class="sepet-alt"><div class="kart"><h2 style="margin-top:0">Ödeme ve not</h2>' + odemeler +
      '<label>Sipariş notu</label><textarea id="sNot" rows="3" placeholder="Teslimat, sevkiyat veya fatura ile ilgili notunuz"></textarea></div>' +
      '<div class="kart toplam-kutu" style="max-width:none"><div><span>Ara toplam</span><b>' + tl(ara) + '</b></div><div><span>KDV (%' + ayar.kdv + ')</span><b>' + tl(kdv) + '</b></div>' +
      '<div class="buyuk"><span>Genel toplam</span><span>' + tl(ara + kdv) + '</span></div><p><button class="btn tur" id="gonder" style="width:100%;justify-content:center;padding:14px">Siparişi gönder</button></p>' +
      '<p class="mini">Fiyatlar sipariş anında sistemde yeniden hesaplanır. Stok durumları bilgi amaçlıdır.</p></div></div>';
    $$('[data-sil]').forEach(function (b) { b.onclick = function () { var x = sepet(); x.splice(+b.dataset.sil, 1); sepetYaz(x); sepetSayfasi(); }; });
    $$('[data-adet]').forEach(function (i) { i.onchange = function () { var x = sepet(), a = parseInt(i.value, 10); if (a > 0) x[+i.dataset.adet].adet = a; sepetYaz(x); sepetSayfasi(); }; });
    $('#gonder').onclick = function () {
      var od = ($('input[name=od]:checked') || {}).value; if (!od) return bildir('Ödeme şekli seçin.', true);
      var b = this; b.disabled = true; b.textContent = 'Gönderiliyor…';
      var kalemler = sepet().map(function (k) { return { kod: k.kod, renk_kod: k.renk_kod, renk: k.renk, adet: k.adet }; });
      sb.rpc('b2b_siparis_ver', { p_kalemler: kalemler, p_odeme: od, p_not: $('#sNot').value }).then(function (r) {
        if (r.error) { b.disabled = false; b.textContent = 'Siparişi gönder'; return bildir(r.error.message, true); }
        sepetYaz([]); bildir('Siparişiniz alındı. Sipariş no: ' + r.data.no);
        location.hash = '#/siparisler/' + r.data.id;
      });
    };
  }

  // ---------- siparişler ----------
  function siparislerSayfasi() {
    $('#araKutu').hidden = false;
    ana.innerHTML = '<h1>Siparişlerim</h1><div id="sl" class="yukleniyor">Yükleniyor…</div>';
    sb.from('b2b_siparisler').select('id,no,durum,odeme,toplam,created_at,kalemler').eq('bayi_id', oturum.user.id).order('created_at', { ascending: false }).then(function (r) {
      var d = r.data || [];
      $('#sl').outerHTML = d.length ? '<div class="tablo-kap"><table><thead><tr><th>No</th><th>Tarih</th><th>Kalem</th><th>Ödeme</th><th>Durum</th><th class="sag">Toplam (KDV dahil)</th></tr></thead><tbody>' +
        d.map(function (s) { return '<tr style="cursor:pointer" onclick="location.hash=\'#/siparisler/' + s.id + '\'"><td><b>#' + s.no + '</b></td><td>' + tarih(s.created_at) + '</td><td>' + s.kalemler.length + '</td><td>' + h(ODEME[s.odeme] || s.odeme) + '</td><td><span class="rozet r-' + s.durum + '">' + h(SDURUM[s.durum] || s.durum) + '</span></td><td class="sag"><b>' + tl(s.toplam) + '</b></td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div class="bos">Henüz siparişiniz yok.</div>';
    });
  }
  function siparisHtml(s, bayi) {
    return '<div class="ust-bilgi"><h1 style="margin:0">Sipariş #' + s.no + '</h1><span class="rozet r-' + s.durum + '">' + h(SDURUM[s.durum] || s.durum) + '</span></div>' +
      '<p>' + tarih(s.created_at) + ' · ' + h(ODEME[s.odeme] || s.odeme) + (s.kargo_takip ? ' · Kargo takip: <b>' + h(s.kargo_takip) + '</b>' : '') + '</p>' +
      (bayi ? '<p><b>' + h(bayi.firma) + '</b> · ' + h(bayi.yetkili) + ' · ' + h(bayi.telefon) + ' · ' + h(bayi.email) + (bayi.mikro_cari_kod ? ' · Cari: ' + h(bayi.mikro_cari_kod) : '') + '</p>' : '') +
      '<div class="tablo-kap"><table><thead><tr><th>Kod</th><th>Ürün</th><th>Renk</th><th class="sag">Adet</th><th class="sag">Liste</th><th class="sag">Birim</th><th class="sag">Tutar</th></tr></thead><tbody>' +
      s.kalemler.map(function (k) { return '<tr><td>' + h(k.kod) + '</td><td>' + h(k.ad) + '</td><td>' + h((k.renk_kod ? k.renk_kod + '-' : '') + k.renk) + '</td><td class="sag">' + k.adet + '</td><td class="sag">' + tl(k.liste) + '</td><td class="sag">' + tl(k.birim) + '</td><td class="sag">' + tl(k.tutar) + '</td></tr>'; }).join('') +
      '</tbody></table></div><div class="kart toplam-kutu" style="margin-top:14px"><div><span>Ara toplam</span><b>' + tl(s.ara_toplam) + '</b></div><div><span>KDV</span><b>' + tl(s.kdv) + '</b></div><div class="buyuk"><span>Toplam</span><span>' + tl(s.toplam) + '</span></div></div>' +
      (s.notu ? '<p><b>Not:</b> ' + h(s.notu) + '</p>' : '');
  }
  function siparisDetay(id) {
    ana.innerHTML = '<div class="yukleniyor">Yükleniyor…</div>';
    sb.from('b2b_siparisler').select('*').eq('id', id).maybeSingle().then(function (r) {
      var s = r.data; if (!s) { ana.innerHTML = '<div class="bos">Sipariş bulunamadı.</div>'; return; }
      ana.innerHTML = '<p class="yazdirma"><a href="#/siparisler">← Siparişlerim</a></p>' + siparisHtml(s) +
        (s.odeme === 'havale' && !s.odendi && ayar.banka ? '<div class="uyari" style="margin-top:12px"><b>Havale bilgileri:</b><br>' + h(ayar.banka).replace(/\n/g, '<br>') + '<br>Açıklamaya sipariş numaranızı (#' + s.no + ') yazınız.</div>' : '') +
        '<p class="yazdirma"><button class="btn ikincil" onclick="window.print()">Yazdır / PDF</button> <button class="btn" id="tekrar">Tekrar sipariş ver</button></p>';
      $('#tekrar').onclick = function () {
        var n = 0; s.kalemler.forEach(function (k) { var u = urunBul(k.kod), v = u && (u.varyant || []).find(function (x) { return (x.renk_kod || '') === (k.renk_kod || '') && x.renk === k.renk; }); if (v && v.fiyat != null) { sepeteEkle(k.kod, v, k.adet); n++; } });
        bildir(n + ' kalem sepete eklendi (güncel fiyatlarla).'); location.hash = '#/sepet';
      };
    });
  }

  // ---------- hesap ----------
  function hesapSayfasi() {
    $('#araKutu').hidden = true;
    var p = profil;
    ana.innerHTML = '<h1>Hesabım</h1><div style="display:grid;grid-template-columns:1fr 320px;gap:20px" class="hesap"><div class="kart"><form id="fH"><div class="ikili">' +
      ['firma:Firma ünvanı', 'yetkili:Yetkili', 'telefon:Telefon', 'il:İl', 'vergi_dairesi:Vergi dairesi', 'vergi_no:Vergi no'].map(function (x) { var a = x.split(':'); return '<div><label>' + a[1] + '</label><input name="' + a[0] + '" value="' + h(p[a[0]]) + '"></div>'; }).join('') +
      '</div><label>Adres</label><textarea name="adres" rows="2">' + h(p.adres) + '</textarea><p><button class="btn">Kaydet</button></p></form>' +
      '<h2>Şifre değiştir</h2><form id="fS" class="ikili"><div><input type="password" name="s" minlength="8" placeholder="Yeni şifre" autocomplete="new-password"></div><div><button class="btn ikincil">Şifreyi güncelle</button></div></form></div>' +
      '<div class="kart"><p class="mini">E-posta</p><b>' + h(p.email) + '</b><p class="mini">Grup iskontosu</p><b>%' + (+p.grup_iskonto) + '</b><p class="mini">Ek özel iskonto</p><b>%' + (+p.ozel_iskonto) + '</b>' +
      '<p class="mini">Toplam iskonto</p><b style="font-size:20px;color:var(--yesil)">%' + toplamIskonto().toLocaleString('tr-TR') + '</b><p class="mini">Ödeme</p><b>' + (p.vadeli ? 'Vadeli' + (p.vade_gun ? ' · ' + p.vade_gun + ' gün' : '') : 'Peşin (havale)') + '</b>' +
      '<p><button class="btn ikincil" id="cik" style="width:100%;justify-content:center">Çıkış yap</button></p></div></div>';
    $('#cik').onclick = cikis;
    $('#fH').onsubmit = function (e) {
      e.preventDefault(); var f = e.target, d = {};
      ['firma', 'yetkili', 'telefon', 'il', 'vergi_dairesi', 'vergi_no', 'adres'].forEach(function (k) { d[k] = f[k].value.trim(); });
      sb.from('b2b_profiller').update(d).eq('id', p.id).then(function (r) { if (r.error) return bildir(r.error.message, true); Object.assign(profil, d); bildir('Kaydedildi.'); });
    };
    $('#fS').onsubmit = function (e) {
      e.preventDefault(); var v = e.target.s.value; if (v.length < 8) return bildir('Şifre en az 8 karakter olmalı.', true);
      sb.auth.updateUser({ password: v }).then(function (r) { bildir(r.error ? r.error.message : 'Şifreniz güncellendi.', !!r.error); e.target.reset(); });
    };
  }

  // ---------- yönetim ----------
  function yonetim(sekme, id) {
    $('#araKutu').hidden = true;
    var sek = [['siparisler', 'Siparişler'], ['bayiler', 'Bayiler'], ['urunler', 'Ürünler ve stok'], ['ayarlar', 'Ayarlar']];
    ana.innerHTML = '<h1>Yönetim</h1><div class="yon-sekme">' + sek.map(function (s) { return '<a href="#/yonetim/' + s[0] + '" class="' + (s[0] === sekme ? 'akt' : '') + '">' + s[1] + '</a>'; }).join('') + '</div><div id="yIc" class="yukleniyor">Yükleniyor…</div>';
    ({ siparisler: ySiparisler, bayiler: yBayiler, urunler: yUrunler, ayarlar: yAyarlar }[sekme] || ySiparisler)(id);
  }
  var bayiCache = {};
  function bayilerYukle() { return sb.from('b2b_profiller').select('*').order('created_at', { ascending: false }).then(function (r) { (r.data || []).forEach(function (b) { bayiCache[b.id] = b; }); return r.data || []; }); }

  function ySiparisler(id) {
    bayilerYukle().then(function () {
      if (id) return sb.from('b2b_siparisler').select('*').eq('id', id).maybeSingle().then(function (r) {
        var s = r.data; if (!s) return;
        $('#yIc').outerHTML = '<div id="yIc"><p class="yazdirma"><a href="#/yonetim/siparisler">← Tüm siparişler</a></p>' + siparisHtml(s, bayiCache[s.bayi_id]) +
          '<div class="kart yazdirma" style="margin-top:14px"><div class="ikili"><div><label>Durum</label><select id="yD">' + Object.keys(SDURUM).map(function (k) { return '<option value="' + k + '"' + (k === s.durum ? ' selected' : '') + '>' + SDURUM[k] + '</option>'; }).join('') + '</select></div>' +
          '<div><label>Kargo takip no</label><input id="yK" value="' + h(s.kargo_takip) + '"></div>' +
          '<div><label><input type="checkbox" id="yO" style="width:auto"' + (s.odendi ? ' checked' : '') + '> Ödeme alındı</label></div>' +
          '<div><label><input type="checkbox" id="yM" style="width:auto"' + (s.mikro_aktarildi ? ' checked' : '') + '> Mikro\'ya aktarıldı</label><input id="yE" placeholder="Mikro evrak / sipariş no" value="' + h(s.mikro_evrak) + '"></div></div>' +
          '<p><button class="btn" id="yKay">Kaydet</button> <button class="btn ikincil" onclick="window.print()">Yazdır</button></p></div></div>';
        $('#yKay').onclick = function () {
          sb.from('b2b_siparisler').update({ durum: $('#yD').value, kargo_takip: $('#yK').value.trim() || null, odendi: $('#yO').checked, mikro_aktarildi: $('#yM').checked, mikro_evrak: $('#yE').value.trim() || null, updated_at: new Date().toISOString() })
            .eq('id', s.id).then(function (r) { bildir(r.error ? r.error.message : 'Kaydedildi.', !!r.error); });
        };
      });
      sb.from('b2b_siparisler').select('*').order('created_at', { ascending: false }).limit(500).then(function (r) {
        var d = r.data || [];
        $('#yIc').outerHTML = '<div id="yIc"><p><button class="btn ikincil kucuk" id="csv">Excel (CSV) indir – Mikro aktarımı için</button></p>' + (d.length ? '<div class="tablo-kap"><table><thead><tr><th>No</th><th>Tarih</th><th>Bayi</th><th>Ödeme</th><th>Durum</th><th>Mikro</th><th class="sag">Toplam</th></tr></thead><tbody>' +
          d.map(function (s) { var b = bayiCache[s.bayi_id] || {}; return '<tr style="cursor:pointer" onclick="location.hash=\'#/yonetim/siparisler/' + s.id + '\'"><td><b>#' + s.no + '</b></td><td>' + tarih(s.created_at) + '</td><td>' + h(b.firma) + '</td><td>' + h(ODEME[s.odeme]) + (s.odendi ? ' ✓' : '') + '</td><td><span class="rozet r-' + s.durum + '">' + h(SDURUM[s.durum]) + '</span></td><td>' + (s.mikro_aktarildi ? '✓ ' + h(s.mikro_evrak || '') : '—') + '</td><td class="sag">' + tl(s.toplam) + '</td></tr>'; }).join('') +
          '</tbody></table></div>' : '<div class="bos">Henüz sipariş yok.</div>') + '</div>';
        $('#csv').onclick = function () {
          var satir = [['SiparisNo', 'Tarih', 'Firma', 'MikroCari', 'Odeme', 'Durum', 'StokKodu', 'Renk', 'Adet', 'ListeFiyat', 'BirimFiyat', 'Tutar']];
          d.forEach(function (s) { var b = bayiCache[s.bayi_id] || {}; s.kalemler.forEach(function (k) { satir.push([s.no, s.created_at.slice(0, 10), b.firma, b.mikro_cari_kod || '', s.odeme, s.durum, k.kod + (k.renk_kod ? '-' + k.renk_kod : ''), k.renk, k.adet, k.liste, k.birim, k.tutar]); }); });
          var csv = '﻿' + satir.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); if (typeof c === 'string' && /^\d+\.\d+$/.test(c)) c = c.replace('.', ','); return '"' + c.replace(/"/g, '""') + '"'; }).join(';'); }).join('\r\n');
          var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'osena-siparisler.csv'; a.click();
        };
      });
    });
  }

  function yBayiler(id) {
    bayilerYukle().then(function (d) {
      if (id) {
        var b = bayiCache[id]; if (!b) return;
        $('#yIc').outerHTML = '<div id="yIc"><p><a href="#/yonetim/bayiler">← Bayiler</a></p><div class="kart"><h2 style="margin-top:0">' + h(b.firma) + '</h2><p>' + h(b.yetkili) + ' · ' + h(b.telefon) + ' · ' + h(b.email) + '<br>' + h(b.il) + ' · ' + h(b.adres) + '<br>VD: ' + h(b.vergi_dairesi) + ' · VN: ' + h(b.vergi_no) + '</p>' +
          '<div class="ikili"><div><label>Durum</label><select id="bD"><option value="bekliyor">Bekliyor</option><option value="onayli">Onaylı</option><option value="red">Reddedildi</option></select></div>' +
          '<div><label>Mikro cari kodu</label><input id="bM" value="' + h(b.mikro_cari_kod) + '"></div>' +
          '<div><label>Grup iskontosu (%)</label><input id="bG" type="number" step="0.01" value="' + b.grup_iskonto + '"></div><div><label>Ek özel iskonto (%)</label><input id="bO" type="number" step="0.01" value="' + b.ozel_iskonto + '"></div>' +
          '<div><label><input type="checkbox" id="bV" style="width:auto"' + (b.vadeli ? ' checked' : '') + '> Vadeli sipariş verebilir</label></div><div><label>Vade (gün)</label><input id="bVG" type="number" value="' + b.vade_gun + '"></div></div>' +
          '<p><button class="btn" id="bK">Kaydet</button></p></div></div>';
        $('#bD').value = b.durum;
        $('#bK').onclick = function () {
          sb.from('b2b_profiller').update({ durum: $('#bD').value, mikro_cari_kod: $('#bM').value.trim() || null, grup_iskonto: +$('#bG').value || 0, ozel_iskonto: +$('#bO').value || 0, vadeli: $('#bV').checked, vade_gun: +$('#bVG').value || 0 })
            .eq('id', b.id).then(function (r) { bildir(r.error ? r.error.message : 'Kaydedildi.', !!r.error); if (!r.error) location.hash = '#/yonetim/bayiler'; });
        };
        return;
      }
      var bekleyen = d.filter(function (b) { return b.durum === 'bekliyor'; }).length;
      $('#yIc').outerHTML = '<div id="yIc">' + (bekleyen ? '<div class="uyari" style="margin-bottom:12px"><b>' + bekleyen + '</b> bayi başvurusu onay bekliyor.</div>' : '') +
        '<div class="tablo-kap"><table><thead><tr><th>Firma</th><th>Yetkili</th><th>İl</th><th>Durum</th><th>İskonto</th><th>Ödeme</th><th>Kayıt</th></tr></thead><tbody>' +
        d.map(function (b) { return '<tr style="cursor:pointer" onclick="location.hash=\'#/yonetim/bayiler/' + b.id + '\'"><td><b>' + h(b.firma) + '</b>' + (b.admin ? ' <span class="rozet">yönetici</span>' : '') + '<br><span class="mini">' + h(b.email) + '</span></td><td>' + h(b.yetkili) + '<br><span class="mini">' + h(b.telefon) + '</span></td><td>' + h(b.il) + '</td><td><span class="rozet r-' + b.durum + '">' + h(b.durum) + '</span></td><td>%' + (+b.grup_iskonto) + ' + %' + (+b.ozel_iskonto) + '</td><td>' + (b.vadeli ? 'Vadeli ' + b.vade_gun + 'g' : 'Peşin') + '</td><td>' + tarih(b.created_at) + '</td></tr>'; }).join('') +
        '</tbody></table></div></div>';
    });
  }

  function yUrunler() {
    sb.from('b2b_urunler').select('*').order('sira').then(function (r) {
      var d = r.data || [];
      $('#yIc').outerHTML = '<div id="yIc"><div class="ust-bilgi"><input id="yAra" placeholder="Kod veya ad ile ara" style="max-width:340px"><span class="mini">Fiyat, stok durumu ve tahmini giriş tarihini buradan değiştirebilirsiniz. Mikro bağlantısı kurulunca bunlar otomatik güncellenecek.</span></div><div id="yUL"></div></div>';
      function ciz() {
        var q = $('#yAra').value.trim().toLocaleLowerCase('tr');
        var l = d.filter(function (u) { return !q || (u.kod + ' ' + u.ad).toLocaleLowerCase('tr').indexOf(q) >= 0; }).slice(0, 60);
        $('#yUL').innerHTML = '<div class="tablo-kap"><table><thead><tr><th>Kod</th><th>Ürün</th><th>Renk</th><th>Mikro stok kodu</th><th>Liste fiyatı</th><th>Durum</th><th>Stok</th><th>Tahmini giriş</th><th></th></tr></thead><tbody>' +
          l.map(function (u) {
            var vs = u.varyant && u.varyant.length ? u.varyant : [{}];
            return vs.map(function (v, i) {
              return '<tr data-kod="' + h(u.kod) + '" data-i="' + i + '"><td>' + (i ? '' : '<b>' + h(u.kod) + '</b>') + '</td><td>' + (i ? '' : h(u.ad) + (u.aktif ? '' : ' <span class="rozet r-iptal">pasif</span>')) + '</td><td>' + h(v.renk || '—') + '</td>' +
                '<td><input data-f="mikro_kod" value="' + h(v.mikro_kod || '') + '" placeholder="otomatik" style="width:120px"' + (u.varyant.length ? '' : ' disabled') + '>' + (v.mikro_guncelleme ? '<br><span class="mini">Mikro: ' + tarih(v.mikro_guncelleme) + '</span>' : '') + '</td>' +
                '<td><input data-f="fiyat" type="number" step="0.01" value="' + (v.fiyat == null ? '' : v.fiyat) + '" style="width:100px"' + (u.varyant.length ? '' : ' disabled') + '></td>' +
                '<td><select data-f="durum" style="width:130px"' + (u.varyant.length ? '' : ' disabled') + '><option value="">—</option>' + Object.keys(DURUM).map(function (k) { return '<option value="' + k + '"' + (v.durum === k ? ' selected' : '') + '>' + DURUM[k] + '</option>'; }).join('') + '</select></td>' +
                '<td><input data-f="stok" type="number" value="' + (v.stok == null ? '' : v.stok) + '" style="width:80px"' + (u.varyant.length ? '' : ' disabled') + '></td>' +
                '<td><input data-f="tahmini" type="date" value="' + h(v.tahmini || '') + '" style="width:150px"' + (u.varyant.length ? '' : ' disabled') + '></td>' +
                '<td>' + (i ? '' : '<button class="btn kucuk" data-kay="' + h(u.kod) + '">Kaydet</button>') + '</td></tr>';
            }).join('');
          }).join('') + '</tbody></table></div>' + (l.length === 60 ? '<p class="mini">İlk 60 ürün gösteriliyor; aramayı daraltın.</p>' : '');
        $$('#yUL [data-kay]').forEach(function (b) {
          b.onclick = function () {
            var u = d.find(function (x) { return x.kod === b.dataset.kay; });
            var vs = (u.varyant || []).map(function (v, i) {
              var tr = $('#yUL tr[data-kod="' + CSS.escape(u.kod) + '"][data-i="' + i + '"]'); var n = Object.assign({}, v);
              var f = $('[data-f=fiyat]', tr).value, s = $('[data-f=stok]', tr).value;
              n.fiyat = f === '' ? null : +f; n.mikro_kod = $('[data-f=mikro_kod]', tr).value.trim() || null; n.durum = $('[data-f=durum]', tr).value || null; n.stok = s === '' ? null : +s; n.tahmini = $('[data-f=tahmini]', tr).value || null;
              return n;
            });
            sb.from('b2b_urunler').update({ varyant: vs, fiyat_sor: !vs.some(function (v) { return v.fiyat != null; }), guncellendi: new Date().toISOString() }).eq('kod', u.kod).then(function (r) {
              if (r.error) return bildir(r.error.message, true); u.varyant = vs; bildir(u.kod + ' kaydedildi.'); urunleriYukle();
            });
          };
        });
      }
      $('#yAra').oninput = ciz; ciz();
    });
  }

  function yAyarlar() {
    $('#yIc').outerHTML = '<div id="yIc" class="kart" style="max-width:640px"><label>KDV oranı (%)</label><input id="aK" type="number" value="' + ayar.kdv + '">' +
      '<label>Havale / EFT bilgileri (sipariş sonrası bayiye gösterilir)</label><textarea id="aB" rows="5">' + h(ayar.banka) + '</textarea><p><button class="btn" id="aKay">Kaydet</button></p></div>';
    $('#aKay').onclick = function () {
      sb.from('b2b_ayarlar').upsert([{ anahtar: 'kdv', deger: +$('#aK').value || 20 }, { anahtar: 'banka', deger: $('#aB').value }]).then(function (r) {
        if (r.error) return bildir(r.error.message, true); ayar.kdv = +$('#aK').value || 20; ayar.banka = $('#aB').value; bildir('Kaydedildi.');
      });
    };
  }

  // ---------- başlat ----------
  var basladi = false;
  function oturumDegisti(s) {
    oturum = s;
    if (!s) { profil = null; urunler = []; return yonlendir(); }
    ana.innerHTML = '<div class="yukleniyor">Yükleniyor…</div>';
    profilYukle().then(function () {
      if (profil && (profil.durum === 'onayli' || profil.admin)) {
        $('#menu').hidden = false; $('#yonLink').hidden = !profil.admin; sepetSay();
        return urunleriYukle();
      }
    }).then(yonlendir);
  }
  sb.auth.getSession().then(function (r) { basladi = true; oturumDegisti(r.data.session); });
  sb.auth.onAuthStateChange(function (ev, s) {
    if (!basladi || ev === 'TOKEN_REFRESHED' || ev === 'INITIAL_SESSION') return;
    if (ev === 'PASSWORD_RECOVERY') {
      var y = prompt('Yeni şifrenizi yazın (en az 8 karakter):');
      if (y && y.length >= 8) sb.auth.updateUser({ password: y }).then(function (r) { bildir(r.error ? r.error.message : 'Şifreniz güncellendi.', !!r.error); });
    }
    if ((oturum && oturum.user.id) === (s && s.user.id) && ev !== 'SIGNED_OUT') return;
    oturumDegisti(s);
  });
})();
