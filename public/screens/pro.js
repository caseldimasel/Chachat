// Pantallas de quien ofrece su trabajo y recorrido de relación estable.
import { route, act, api, navigate, rerender, S, store, esc, icon, logo, avatar, portrait, stars, money, toast, panel, announce, nowMs, setToken, loadMe, busy, statusText, defaultHome, fileUrl, confirmDlg, askText, loc, shrinkImage } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { ZONES, zoneById, TASKS, taskById, tasksPhrase, LANGUAGES } from '../shared/catalog.js';
import { visitBreakdown } from '../shared/money.js';
import { fmtTime, fmtSlot, fmtDayNum, durLabel, durShort, daysLabel, addDays, weekday, localParts, fmtDateLong, fmtDateShort, fmtStamp, cap, DAY_INITIALS, dayNameByIdx, dayShortByIdx, mondayOf, localToMs, parseTime } from '../shared/time.js';
import { bookingDetail, changePanel, cancelPanel } from './booking.js';
import { draft, saveDraft, todayStr, refMonday, proCard, personCard } from './search.js';

function needLogin(motivo) {
  if (S.me) return true;
  store.sset('ch.after', loc().pathname);
  navigate(`/acceso?motivo=${encodeURIComponent(motivo)}`);
  return false;
}
async function myProfile() {
  try { return await api('/pro/me'); } catch (e) { if (e.status === 403) return null; throw e; }
}
const proHeader = (title) => `<header class="appbar"><h1 style="margin-left:12px">${esc(title)}</h1><a class="icon-btn" href="/avisos" aria-label="Avisos">${icon('bell')}${S.me?.unreadNotifs ? `<span class="dot">${S.me.unreadNotifs}</span>` : ''}</a><span class="mode-pill">Modo profesional</span></header>`;
const STEPS = [['/profesional/presentacion', 'Presentación'], ['/profesional/tarifas', 'Servicios y tarifas'], ['/profesional/zonas', 'Área de trabajo'], ['/profesional/disponibilidad', 'Disponibilidad'], ['/profesional/publicar', 'Verificación y publicación']];
function stepNav(cur) {
  const i = STEPS.findIndex((s) => s[0] === cur);
  return `<p class="xs muted bold" style="margin-bottom:4px">Paso ${i + 1} de ${STEPS.length}</p><div class="bar" style="margin-bottom:12px" role="progressbar" aria-valuenow="${i + 1}" aria-valuemin="1" aria-valuemax="${STEPS.length}" aria-label="Progreso del perfil"><i style="width:${((i + 1) / STEPS.length) * 100}%"></i></div>`;
}
function nextStepOf(cur) { const i = STEPS.findIndex((s) => s[0] === cur); return STEPS[i + 1]?.[0] || '/profesional/perfil'; }
async function saveProfile(patch, { next } = {}) {
  try {
    const r = await api('/pro/profile', { method: 'PUT', body: patch });
    toast('Borrador guardado');
    if (next) navigate(next);
    return r;
  } catch (e) {
    const box = document.getElementById('formErr');
    if (box) box.innerHTML = `<div class="note bad" role="alert" style="margin-top:12px">${icon('alert')}<div>${esc(e.message)}${e.data.conflicts ? `<ul class="small">${e.data.conflicts.map((v) => `<li><a href="/visitas/${v.id}">${esc(fmtSlot(v))}</a></li>`).join('')}</ul>` : ''}</div></div>`;
    if (e.data.field) { const f = document.querySelector(`[name="${e.data.field}"]`); f?.setAttribute('aria-invalid', 'true'); f?.focus(); }
    else toast(e.message);
    throw e;
  }
}

// ───────── 26 · Entrada profesional ─────────
route('/profesional', async () => {
  const mine = S.me?.roles?.includes('pro') ? await myProfile() : null;
  const ex = { id: 'mercedes', firstName: 'Mercedes', lastInitial: 'A', photo: 'demo:mercedes', rateCents: 1750, stats: { avg: 4.9, reviewCount: 42 }, areas: [{ name: 'Pozuelo de Alarcón' }, { name: 'Somosaguas' }] };
  const body = `<section class="hero" style="padding-bottom:40px"><div class="top"><a href="/buscar" aria-label="Chachat, inicio">${logo({ width: 130, title: '' })}</a><a class="hero-link" href="/buscar">Busco limpieza</a></div>
    <h1 style="margin-top:18px">Ofrece ayuda en casa con Chachat</h1><p class="lead">Elige tu zona, tu horario y tu tarifa. Quien busca ayuda te escribe antes de reservar: la confianza empieza con un chat.</p></section>
  <div class="pad section">
    <div class="stack">${mine ? (mine.profile.status === 'draft' ? `<a class="btn primary block xl" href="${STEPS.find(([h]) => h.endsWith(mine.profile.draftStep))?.[0] || '/profesional/presentacion'}">Continuar mi perfil</a>` : `<a class="btn primary block xl" href="/profesional/hoy">Ir a Hoy</a>`) : `<button class="btn primary block xl" data-act="startPro">Crear mi perfil gratis</button>`}<p class="small muted center">Unos 10 minutos. Guardamos lo que hagas en cada paso.</p></div>
    <div class="card section"><h2 class="h3">Cuatro pasos y publicas tu perfil</h2><ol class="steps-big">
      <li><b>Tu foto y tu nombre</b><span class="small muted">Una foto tuya sonriendo, con buena luz. Es lo primero que ven.</span></li>
      <li><b>Lo que haces y tu precio por hora</b><span class="small muted">Limpieza, plancha, cristales… Tú decides cuánto cobras.</span></li>
      <li><b>Dónde trabajas</b><span class="small muted">Tu barrio y hasta dónde te desplazas.</span></li>
      <li><b>Qué días y horas puedes</b><span class="small muted">Solo te llegarán peticiones en esos huecos.</span></li></ol></div>
    <div class="section"><p class="xs muted bold">Así te verán las familias (ejemplo)</p><div class="people" style="grid-template-columns:minmax(0,220px)">${personCard(ex)}</div></div>
    <div class="card section"><h2 class="h3">Cómo trabajas con Chachat</h2><ol class="timeline" style="margin-top:12px">
      <li><span class="dotc"></span><div><b>Te escriben y os conocéis</b><p class="small muted">Por el chat, sin compartir tu teléfono. Respondes cuando puedas.</p></div></li>
      <li><span class="dotc"></span><div><b>Aceptas la visita, o propones otro día</b><p class="small muted">Decir que no no tiene ninguna penalización.</p></div></li>
      <li><span class="dotc"></span><div><b>Cobras después de cada visita</b><p class="small muted">La familia paga cuando terminas y lo confirma. En esta versión los pagos son de prueba y Chachat no cobra comisión.</p></div></li></ol></div>
    <div class="stack section">${mine ? (mine.profile.status === 'draft' ? `<a class="btn primary block xl" href="${STEPS.find(([h]) => h.endsWith(mine.profile.draftStep))?.[0] || '/profesional/presentacion'}">Continuar mi perfil</a>` : `<a class="btn primary block xl" href="/profesional/hoy">Ir a Hoy</a>`) : `<button class="btn primary block xl" data-act="startPro">Crear mi perfil gratis</button>`}</div></div>`;
  return { title: 'Ofrecer mis servicios', header: '', body, tabs: S.me?.activeMode === 'pro' ? 'pro' : undefined };
});
act('startPro', async () => {
  if (!needLogin('Entra para crear tu perfil profesional')) return;
  const r = await api('/pro/enable', { method: 'POST' });
  S.me = r.user;
  navigate('/profesional/presentacion');
});

// ───────── 27 · Presentación ─────────
route('/profesional/presentacion', async () => {
  if (!needLogin('Entra para editar tu perfil')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const body = `<form class="pad section" data-submit="savePresentation">${p.status === 'draft' ? stepNav('/profesional/presentacion') : ''}
    <h2 class="h3">Tu foto</h2><p class="small muted" style="margin:4px 0 10px">Con foto te escriben muchas más familias: es lo primero que ven.</p><div class="row" style="gap:16px">${portrait(p, 120)}<div><label class="btn ${p.photo ? 'soft' : 'primary'}" style="cursor:pointer">${icon('image', 'sm')} ${p.photo ? 'Cambiar foto' : 'Subir mi foto'}<input type="file" accept="image/jpeg,image/png" data-change="uploadPhoto" class="sr-only"/></label>${p.photo ? '<button type="button" class="link-btn small" data-act="removePhoto">Quitar foto</button>' : ''}<p class="xs muted" style="margin-top:4px">Luz natural y mirada a cámara. Quitamos la ubicación de la foto. Si no subes ninguna, mostraremos tus iniciales.</p></div></div>
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Nombre público</span><input class="input" name="firstName" value="${esc(p.firstName)}" required maxlength="30"/></label><label class="field" style="width:96px"><span class="lbl">Inicial</span><input class="input" name="lastInitial" value="${esc(p.lastInitial)}" maxlength="1"/></label></div>
    <label class="field"><span class="lbl">Años de experiencia</span><input class="input" type="number" min="0" max="60" name="experienceYears" value="${p.experienceYears}"/><span class="hint">Aparecerá como «declarado por ti», separado de tu historial en ${esc(CONFIG.brand.name)}.</span></label>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Idiomas</legend><div class="row wrap">${LANGUAGES.map((l) => `<label class="chip line" style="min-height:40px"><input type="checkbox" name="languages" value="${l}" ${p.languages.includes(l) ? 'checked' : ''}/> ${l}</label>`).join('')}</div></fieldset>
    <label class="field"><span class="lbl">Preséntate en dos o tres frases</span><span class="hint">Por ejemplo: quién eres, cuánto tiempo llevas limpiando casas y qué se te da mejor.</span><textarea class="input" name="bio" id="bio" required minlength="20">${esc(p.bio)}</textarea></label>
    <details class="more section"><summary>Más detalles (opcional)</summary>
    <div class="card flat section"><p class="bold">Te ayudamos a escribir tu presentación</p><p class="small muted">Responde y generamos un borrador solo con lo que digas.</p>
      <label class="field"><span class="lbl">¿En qué tareas tienes más experiencia?</span><input class="input" id="qa1" placeholder="Ej.: limpieza habitual y plancha"/></label>
      <label class="field"><span class="lbl">¿Cómo organizas una primera visita?</span><input class="input" id="qa2" placeholder="Ej.: Pregunto qué urge y empiezo por ahí"/></label>
      <label class="field"><span class="lbl">¿Qué necesitas que prepare la familia?</span><input class="input" id="qa3" placeholder="Ej.: Que me diga dónde están los productos"/></label>
      <button type="button" class="btn secondary block" style="margin-top:12px" data-act="draftBio">Generar borrador</button></div>
    <label class="field"><span class="lbl">Así trabajo (en primera persona)</span><textarea class="input" name="howIWork">${esc(p.howIWork)}</textarea></label>
    <label class="field"><span class="lbl">Una frase para tu tarjeta</span><input class="input" name="quote" value="${esc(p.quote)}" maxlength="120" placeholder="Por ejemplo: puntual, cuidadosa y con mucha paciencia con las mascotas"/></label>
    <label class="field"><span class="lbl">Edad pública (opcional)</span><input class="input" type="number" min="18" max="99" name="age" value="${p.age ?? ''}" placeholder="Prefiero no mostrarla"/><span class="hint">Solo si quieres publicarla. No se usa para ordenar ni filtrar.</span></label>
    <section class="section" aria-labelledby="ph-h"><h2 id="ph-h" class="h3">Fotos de tus trabajos (opcional)</h2><p class="small muted" style="margin-top:4px">Hasta 6 fotos de casas terminadas: cocina, baño, ropa planchada… Sin personas, fotos familiares ni datos de la vivienda. Quitamos la ubicación de las fotos al subirlas.</p>
      <div class="gallery" style="margin-top:12px">${(p.gallery || []).filter((g) => g.src).map((g) => `<figure><div class="ph"><img src="${esc(g.src)}" alt="${esc(g.caption || 'Foto de un trabajo')}" style="width:100%;height:100%;object-fit:cover;border-radius:14px"/></div><figcaption class="row between">${esc(g.caption || 'Sin descripción')}<button type="button" class="link-btn small" data-act="removeWork" data-id="${g.id}" aria-label="Quitar foto ${esc(g.caption)}">Quitar</button></figcaption></figure>`).join('')}</div>
      ${(p.gallery || []).filter((g) => g.src).length < 6 ? `<label class="btn soft block" style="cursor:pointer;margin-top:12px">${icon('image', 'sm')} Añadir foto<input type="file" accept="image/jpeg,image/png" data-change="uploadWork" class="sr-only"/></label>` : ''}</section>
    </details>
    <div id="formErr"></div></form>`;
  return { title: 'Tu presentación', body, actionBar: `<div class="btns"><button class="btn primary" data-act="submitForm">Guardar y continuar</button></div>` };
});
act('submitForm', () => document.querySelector('main form[data-submit]')?.requestSubmit());
act('draftBio', async () => {
  const r = await api('/pro/draft-bio', { method: 'POST', body: { answers: { tasks: document.getElementById('qa1').value, firstVisit: document.getElementById('qa2').value, prepare: document.getElementById('qa3').value } } });
  if (!r.draft) return toast('Responde al menos una pregunta');
  document.getElementById('bio').value = r.draft;
  toast(r.note);
});
act('savePresentation', async (f) => {
  const fd = new FormData(f);
  await saveProfile({ firstName: fd.get('firstName'), lastInitial: fd.get('lastInitial').toUpperCase(), experienceYears: Number(fd.get('experienceYears')) || 0, languages: fd.getAll('languages'), age: fd.get('age') ? Number(fd.get('age')) : null, bio: fd.get('bio'), howIWork: fd.get('howIWork'), quote: fd.get('quote'), draftStep: 'tarifas' }, { next: nextStepOf('/profesional/presentacion') }).catch(() => {});
});
act('uploadPhoto', (el) => {
  const file = el.files[0]; if (!file) return;
  shrinkImage(file, 900).then(async (photo) => { await api('/pro/profile', { method: 'PUT', body: { photo } }); toast('Foto guardada sin datos de ubicación'); rerender(); }).catch((e) => toast(e.message || 'No hemos podido leer la imagen'));
});
act('removePhoto', async () => { await api('/pro/profile', { method: 'PUT', body: { photo: null } }); rerender(); });
act('uploadWork', async (el) => {
  const file = el.files[0]; if (!file) return;
  try {
    const dataUrl = await shrinkImage(file);
    const caption = await askText('Describe la foto en pocas palabras (por ejemplo, «Cocina tras una limpieza de dos horas»)', { ok: 'Subir foto' });
    if (caption == null) return;
    await api('/pro/gallery', { method: 'POST', body: { dataUrl, caption } });
    toast('Foto añadida sin datos de ubicación'); rerender();
  } catch (e) { toast(e.message || 'No hemos podido leer la imagen'); }
});
act('removeWork', async (el) => { await api(`/pro/gallery/${el.dataset.id}`, { method: 'DELETE' }); rerender(); });

// ───────── 28 · Servicios y tarifas ─────────
route('/profesional/tarifas', async () => {
  if (!needLogin('Entra para editar tu perfil')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const svc = (id) => p.services.find((s) => s.taskId === id);
  const first = p.services[0];
  const sim = visitBreakdown({ rateCents: first?.rateCents || 1500, durMin: 120 });
  const body = `<form class="pad section" data-submit="saveRates" id="ratesForm">${p.status === 'draft' ? stepNav('/profesional/tarifas') : ''}
    <h2 class="h3">¿En qué puedes ayudar?</h2><p class="small muted" style="margin-top:4px">Marca solo lo que haces. Solo te llegarán solicitudes de estas tareas; si alguien te pregunta por otra cosa, será una consulta por chat.</p>
    ${TASKS.filter((t) => t.search || svc(t.id)).map((t) => { const s = svc(t.id); return `<div class="card ${s ? '' : 'flat'}" style="margin-top:8px"><label class="check" style="padding:0"><input type="checkbox" name="svc" value="${t.id}" ${s ? 'checked' : ''} data-change="ratesLive"/> <span><b>${esc(t.name)}</b><br><span class="small muted">${esc(t.desc || '')}</span></span></label>
      <div class="row wrap" style="gap:8px;margin-top:4px"><label class="field" style="margin-top:4px;width:170px"><span class="lbl small">¿Cuánto cobras por hora?</span><input class="input num" type="number" step="0.5" min="5" max="100" name="rate_${t.id}" value="${((s?.rateCents || p.rateCents) / 100).toString()}" data-input="ratesLive"/></label>
      <label class="field" style="margin-top:4px;width:150px"><span class="lbl small">Mínimo propio</span><select class="input" name="min_${t.id}"><option value="0">El general</option>${[120, 180, 240].map((v) => `<option value="${v}" ${s?.minDurationMin === v ? 'selected' : ''}>${durShort(v)}</option>`).join('')}</select></label>
      <label class="field" style="margin-top:4px;width:150px"><span class="lbl small">Materiales</span><select class="input" name="mat_${t.id}"><option value="cliente">Los pone el hogar</option><option value="profesional" ${s?.materials === 'profesional' ? 'selected' : ''}>Los traigo yo</option></select></label>
      <label class="field" style="margin-top:4px;width:130px"><span class="lbl small">Suplemento €</span><input class="input num" type="number" step="0.5" min="0" name="supp_${t.id}" value="${(s?.supplementCents || 0) / 100}"/></label></div>
      <label class="field" style="margin-top:4px"><span class="lbl small">Límites o tareas que no haces</span><input class="input" name="lim_${t.id}" value="${esc(s?.limits || '')}" placeholder="Ej.: no limpio el interior del horno"/></label></div>`; }).join('')}
    <div class="note section">${icon('info')}<div><b>Si te piden varias tareas en la misma visita</b><p class="small" style="margin:4px 0 0">Cada hora se cobra una sola vez, a la tarifa más alta de las tareas pedidas. Nunca se suman las tarifas: dos tareas en la misma hora no cuestan el doble.</p></div></div>
    <label class="field"><span class="lbl">Duración mínima por visita</span><select class="input" name="minDurationMin">${[60, 90, 120, 180].map((v) => `<option value="${v}" ${p.minDurationMin === v ? 'selected' : ''}>${durLabel(v)}</option>`).join('')}</select></label>
    <label class="check"><input type="checkbox" name="acceptsOneHour" ${p.acceptsOneHour ? 'checked' : ''}/> Acepto visitas de una hora</label>
    <label class="check"><input type="checkbox" name="acceptsSeries" ${p.acceptsSeries ? 'checked' : ''}/> Acepto reservas periódicas</label>
    <label class="check"><input type="checkbox" name="acceptsStable" ${p.acceptsStable ? 'checked' : ''}/> Me interesan propuestas estables</label>
    <label class="check"><input type="checkbox" name="petsOk" ${p.petsOk ? 'checked' : ''}/> Acepto casas con mascotas</label>
    <div class="note info section" aria-live="polite" id="simBox">${icon('euro')}<div>Si trabajas dos horas a <b class="num">${money(sim.rateCents)}/h</b>, el cliente paga <b class="num">${money(sim.total)}</b> y recibirás <b class="num">${money(sim.proReceives)}</b>. Estimación con la comisión de tu nivel para clientes que repiten. <a href="/profesional/calculadora">Ver el cálculo completo</a>.</div></div>
    <p class="xs muted">Los cambios de tarifa se aplican a futuras propuestas. Las visitas confirmadas conservan el precio pactado.</p>
    <div id="formErr"></div></form>`;
  return { title: 'Servicios y tarifas', body, actionBar: `<div class="btns"><button class="btn primary" data-act="submitForm">Guardar y continuar</button></div>` };
});
act('ratesLive', () => {
  const f = document.getElementById('ratesForm'); const fd = new FormData(f);
  const first = fd.getAll('svc')[0] || 'habitual';
  const rate = Math.round(Number(fd.get(`rate_${first}`) || 15) * 100);
  const b = visitBreakdown({ rateCents: rate, durMin: 120 });
  document.getElementById('simBox').innerHTML = `${icon('euro')}<div>Si trabajas dos horas a <b class="num">${money(rate)}/h</b>, el cliente paga <b class="num">${money(b.total)}</b> y recibirás <b class="num">${money(b.proReceives)}</b>.${b.commission ? ` Comisión: ${money(b.commission)}.` : ''} <a href="/profesional/calculadora?tarifa=${rate / 100}&min=120">Ver el cálculo completo</a></div>`;
});
act('saveRates', async (f) => {
  const fd = new FormData(f);
  const services = fd.getAll('svc').map((id) => ({ taskId: id, rateCents: Math.round(Number(fd.get(`rate_${id}`)) * 100), minDurationMin: Number(fd.get(`min_${id}`)) || 0, materials: fd.get(`mat_${id}`), supplementCents: Math.round(Number(fd.get(`supp_${id}`) || 0) * 100), limits: fd.get(`lim_${id}`) || '' }));
  const anyPro = services.some((s) => s.materials === 'profesional');
  await saveProfile({ services, minDurationMin: Number(fd.get('minDurationMin')), acceptsOneHour: !!fd.get('acceptsOneHour'), acceptsSeries: !!fd.get('acceptsSeries'), acceptsStable: !!fd.get('acceptsStable'), petsOk: !!fd.get('petsOk'), products: anyPro ? 'profesional' : 'cliente', draftStep: 'zonas' }, { next: nextStepOf('/profesional/tarifas') }).catch(() => {});
});

// ───────── 29 · Área de trabajo ─────────
route('/profesional/zonas', async () => {
  if (!needLogin('Entra para editar tu perfil')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const body = `<form class="pad section" data-submit="saveZones">${p.status === 'draft' ? stepNav('/profesional/zonas') : ''}
    <p class="muted small">Elige barrios o municipios. Usamos su punto público de referencia: nunca te pediremos tu dirección para situarte en el mapa.</p>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Zonas donde trabajas</legend>${ZONES.map((z) => `<label class="check" style="min-height:44px;padding:4px 0"><input type="checkbox" name="areas" value="${z.id}" ${p.areas.includes(z.id) ? 'checked' : ''} data-change="zonesLive"/> ${esc(z.name)} <span class="small muted">· ${esc(z.city)}</span></label>`).join('')}</fieldset>
    <label class="field"><span class="lbl">Radio alrededor de esos puntos públicos</span><select class="input" name="radiusKm" data-change="zonesLive">${[1, 2, 3, 5].map((v) => `<option value="${v}" ${p.radiusKm === v ? 'selected' : ''}>${v} km</option>`).join('')}</select><span class="hint">Si tus zonas se solapan, se aplica una única tarifa: la de tu perfil.</span></label>
    <label class="field"><span class="lbl">Margen de desplazamiento entre visitas</span><select class="input" name="bufferMin">${[15, 30, 45, 60].map((v) => `<option value="${v}" ${p.bufferMin === v ? 'selected' : ''}>${v} min</option>`).join('')}</select><span class="hint">No aceptaremos visitas que no te dejen este tiempo entre casas.</span></label>
    <div class="card section" id="zonePrev" aria-live="polite">${zonePreview(p.areas, p.radiusKm)}</div>
    <div id="formErr"></div></form>`;
  return { title: 'Área de trabajo', body, actionBar: `<div class="btns"><button class="btn primary" data-act="submitForm">Guardar y continuar</button></div>` };
});
function zonePreview(areas, r) {
  if (!areas.length) return '<p class="small muted">Elige al menos una zona para ver la vista previa.</p>';
  return `<p class="xs muted bold">Así lo verá quien busca</p><p class="bold" style="margin-top:4px">Trabaja en ${esc(areas.map((a) => zoneById(a).name).join(', '))}</p><p class="small">Quien busque en otro barrio verá «A X km del centro de tu búsqueda», calculado desde estos puntos públicos (radio ${r} km).</p>`;
}
act('zonesLive', () => { const fd = new FormData(document.querySelector('main form')); document.getElementById('zonePrev').innerHTML = zonePreview(fd.getAll('areas'), Number(fd.get('radiusKm'))); });
act('saveZones', async (f) => {
  const fd = new FormData(f);
  if (!fd.getAll('areas').length) return toast('Elige al menos una zona');
  await saveProfile({ areas: fd.getAll('areas'), radiusKm: Number(fd.get('radiusKm')), bufferMin: Number(fd.get('bufferMin')), draftStep: 'disponibilidad' }, { next: nextStepOf('/profesional/zonas') }).catch(() => {});
});

// ───────── 30 · Disponibilidad ─────────
route('/profesional/disponibilidad', async () => {
  if (!needLogin('Entra para editar tu perfil')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const wk = store.sget('ch.weekEdit') || p.weekly;
  const ex = store.sget('ch.exEdit') || p.exceptions;
  const opts = (sel) => { let o = ''; for (let t = 6 * 60; t <= 22 * 60; t += 30) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const dayRows = [1, 2, 3, 4, 5, 6, 7].map((d) => {
    const wins = wk[d] || [];
    return `<div class="card flat" style="margin-top:8px"><div class="row between"><label class="check" style="padding:0;min-height:44px"><input type="checkbox" data-change="dayToggle" data-d="${d}" ${wins.length ? 'checked' : ''}/> <b>${cap(dayNameByIdx(d))}</b></label>${wins.length && d === 1 ? '<button type="button" class="btn ghost sm" data-act="copyMonday">Copiar al resto</button>' : ''}</div>
      ${wins.map(([a, b], i) => `<div class="row" style="gap:6px;margin-top:6px"><select class="input" style="min-height:44px;padding:6px" aria-label="${cap(dayNameByIdx(d))}, inicio del tramo ${i + 1}" data-change="winEdit" data-d="${d}" data-i="${i}" data-k="0">${opts(a)}</select><span>a</span><select class="input" style="min-height:44px;padding:6px" aria-label="${cap(dayNameByIdx(d))}, fin del tramo ${i + 1}" data-change="winEdit" data-d="${d}" data-i="${i}" data-k="1">${opts(b)}</select><button type="button" class="icon-btn" data-act="winDel" data-d="${d}" data-i="${i}" aria-label="Quitar tramo">${icon('close')}</button></div>`).join('')}
      ${wins.length ? `<button type="button" class="link-btn small" data-act="winAdd" data-d="${d}">Añadir otro tramo (descanso entre medias)</button>` : ''}</div>`;
  }).join('');
  const preview = [];
  for (let i = 0; i < 14; i++) { const date = addDays(todayStr(), i); const e = ex.find((x) => x.date === date); const w = e ? e.windows : wk[weekday(date)] || []; if (w.length || e) preview.push(`<li class="small" style="padding:4px 0">${esc(fmtDayNum(date))}: ${w.length ? w.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(' y ') : '<span class="muted">no disponible</span>'}${e ? ' <span class="chip warn xs">excepción</span>' : ''}</li>`); }
  const body = `<div class="pad section">${p.status === 'draft' ? stepNav('/profesional/disponibilidad') : ''}
    <h2 class="h3">¿Qué días puedes trabajar?</h2><p class="muted small" style="margin-top:4px">Marca los días y las horas en las que puedes ir a casas. Por ejemplo: lunes a viernes · 09:00–14:00 y 16:00–19:00.</p>${dayRows}
    <div class="section"><h2 class="h3">Excepciones y vacaciones</h2>${ex.map((e, i) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small">${esc(cap(fmtDateLong(e.date)))}: ${e.windows.length ? e.windows.map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(' y ') : 'no disponible'}</span><button type="button" class="icon-btn" data-act="exDel" data-i="${i}" aria-label="Quitar excepción">${icon('close')}</button></div>`).join('') || '<p class="small muted">Sin excepciones.</p>'}
      <form class="card flat" style="margin-top:8px" data-submit="exAdd"><div class="row wrap" style="gap:8px"><label class="field grow" style="margin-top:0"><span class="lbl small">Desde</span><input class="input" type="date" name="from" min="${todayStr()}" required/></label><label class="field grow" style="margin-top:0"><span class="lbl small">Hasta (opcional)</span><input class="input" type="date" name="to"/></label></div><label class="check"><input type="checkbox" name="partial"/> Solo cambia el horario ese día</label><div class="row" style="gap:8px"><label class="field grow" style="margin-top:0"><span class="lbl small">De</span><select class="input" name="a">${opts(660)}</select></label><label class="field grow" style="margin-top:0"><span class="lbl small">A</span><select class="input" name="b">${opts(840)}</select></label></div><button class="btn secondary block" style="margin-top:8px">Añadir excepción</button></form></div>
    <div class="row wrap section" style="gap:8px"><label class="field grow" style="margin-top:0"><span class="lbl">Antelación mínima</span><select class="input" id="notice">${[2, 12, 24, 48].map((h) => `<option value="${h}" ${p.minNoticeHours === h ? 'selected' : ''}>${h} h</option>`).join('')}</select></label><label class="field grow" style="margin-top:0"><span class="lbl">Tiempo entre domicilios</span><select class="input" id="buffer">${[15, 30, 45, 60].map((v) => `<option value="${v}" ${p.bufferMin === v ? 'selected' : ''}>${v} min</option>`).join('')}</select></label></div>
    <div class="card section"><p class="xs muted bold">Así verán tus franjas las próximas dos semanas</p><ul style="list-style:none;padding:0;margin:6px 0 0">${preview.join('') || '<li class="small muted">Sin franjas publicadas.</li>'}</ul></div>
    <div id="formErr"></div></div>`;
  return { title: 'Disponibilidad', body, actionBar: `<div class="btns"><button class="btn primary" data-act="saveAvail">Guardar y continuar</button></div>` };
});
const wkGet = async () => store.sget('ch.weekEdit') || (await api('/pro/me')).profile.weekly;
const exGet = async () => store.sget('ch.exEdit') || (await api('/pro/me')).profile.exceptions;
act('dayToggle', async (el) => { const wk = await wkGet(); wk[el.dataset.d] = el.checked ? [[540, 840]] : []; store.sset('ch.weekEdit', wk); rerender(); });
act('winEdit', async (el) => { const wk = await wkGet(); wk[el.dataset.d][el.dataset.i][el.dataset.k] = Number(el.value); store.sset('ch.weekEdit', wk); rerender(); });
act('winAdd', async (el) => { const wk = await wkGet(); const last = wk[el.dataset.d].at(-1); wk[el.dataset.d].push([Math.min(last[1] + 120, 1200), Math.min(last[1] + 300, 1320)]); store.sset('ch.weekEdit', wk); rerender(); });
act('winDel', async (el) => { const wk = await wkGet(); wk[el.dataset.d].splice(Number(el.dataset.i), 1); store.sset('ch.weekEdit', wk); rerender(); });
act('copyMonday', async () => { const wk = await wkGet(); for (const d of [2, 3, 4, 5]) wk[d] = JSON.parse(JSON.stringify(wk[1])); store.sset('ch.weekEdit', wk); toast('Copiado de martes a viernes'); rerender(); });
act('exDel', async (el) => { const ex = await exGet(); ex.splice(Number(el.dataset.i), 1); store.sset('ch.exEdit', ex); rerender(); });
act('exAdd', async (f, data) => {
  const ex = await exGet();
  const to = data.to && data.to >= data.from ? data.to : data.from;
  for (let d = data.from; d <= to; d = addDays(d, 1)) { const w = data.partial ? [[Number(data.a), Number(data.b)]] : []; const i = ex.findIndex((x) => x.date === d); if (i >= 0) ex[i].windows = w; else ex.push({ date: d, windows: w }); }
  ex.sort((a, b) => a.date.localeCompare(b.date));
  store.sset('ch.exEdit', ex); rerender();
});
act('saveAvail', async (el) => {
  const wk = await wkGet(); const ex = await exGet();
  for (const [d, wins] of Object.entries(wk)) for (const [a, b] of wins) if (b <= a) return toast(`${cap(dayNameByIdx(Number(d)))}: el final debe ser posterior al inicio`);
  try {
    await saveProfile({ weekly: wk, exceptions: ex, minNoticeHours: Number(document.getElementById('notice').value), bufferMin: Number(document.getElementById('buffer').value), draftStep: 'publicar' });
    store.sdel('ch.weekEdit'); store.sdel('ch.exEdit');
    navigate(nextStepOf('/profesional/disponibilidad'));
  } catch {}
});

// ───────── 31 · Verificación y publicación ─────────
route('/profesional/publicar', async () => {
  if (!needLogin('Entra para publicar tu perfil')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const v = p.verifications;
  const st = (s) => s === 'valida' ? '<span class="badge-ok">Válida (simulada)</span>' : s === 'en_revision' ? '<span class="badge-warn">En revisión</span>' : s === 'rechazada' ? '<span class="badge-bad">No superada</span>' : '<span class="badge-warn">Pendiente</span>';
  const check = (k, t, what, who, btn) => `<div class="card" style="margin-top:8px"><div class="row between"><b>${t}</b>${st(v[k])}</div><p class="small" style="margin-top:4px"><b>Qué se revisa:</b> ${what}</p><p class="small"><b>Quién accede:</b> ${who}</p>${v[k] !== 'valida' && v[k] !== 'en_revision' ? `<button class="btn secondary sm" style="margin-top:8px" data-act="verify" data-k="${k}">${btn}</button>` : ''}</div>`;
  const body = `<div class="pad section">${p.status === 'draft' ? stepNav('/profesional/publicar') : ''}
    <div class="note info">${icon('info')}<div class="small">Modo de prueba: las comprobaciones son <b>simuladas</b> y no recogemos documentos reales. Solo mostramos una insignia cuando su comprobación es válida.</div></div>
    ${check('contact', 'Contacto confirmado', 'que el teléfono o correo te pertenece, con un código.', 'solo el sistema.', 'Confirmar contacto')}
    ${check('identity', 'Identidad comprobada', 'tu documento con un proveedor especializado (pendiente de integrar).', 'el proveedor y, si hay una incidencia, soporte.', 'Iniciar comprobación simulada')}
    ${check('payout', 'Método de cobro', 'la cuenta donde recibirás las transferencias, mediante el proveedor de pagos.', 'el proveedor de pagos.', 'Configurar cobro simulado')}
    <div class="card" style="margin-top:8px"><b>Referencias</b><p class="small" style="margin-top:4px">Aparecen separadas de las opiniones de ${esc(CONFIG.brand.name)} y marcadas como aportadas por ti.</p>${p.references.map((r) => `<p class="small muted">• ${esc(r)}</p>`).join('')}<form data-submit="addRef" class="row" style="margin-top:8px"><input class="input grow" name="text" placeholder="Ej.: Familia con la que trabajé 3 años"/><button class="btn soft sm">Añadir</button></form></div>
    ${m.missing.length ? `<div class="note warn section">${icon('alert')}<div><b>Falta para publicar:</b><ul class="small" style="margin:4px 0 0;padding-left:18px">${m.missing.map((x) => `<li><a href="${x.link}">${esc(x.label)}</a></li>`).join('')}</ul></div></div>` : ''}
    <div class="section"><h2 class="h3">Así te ven</h2><div style="margin-top:8px">${proCard({ ...m.public, displayName: m.public.displayName, zone: { label: p.areas.length ? `Trabaja en ${zoneById(p.areas[0]).name}` : 'Sin zona' }, coverage: null, next: null, perVisitCents: visitBreakdown({ rateCents: p.rateCents, durMin: Math.max(p.minDurationMin, 120) }).total, perVisitDur: Math.max(p.minDurationMin, 120), why: ['Vista previa'] }, null, { compact: true })}</div><a class="btn ghost block" href="/p/${p.id}">Ver mi perfil completo</a></div>
    <p class="small section">Estado: <b>${p.status === 'published' ? 'Publicado' : p.status === 'paused' ? 'Pausado' : p.status === 'suspended' ? 'Suspendido por soporte' : 'Borrador'}</b></p>
  </div>`;
  const btn = p.status === 'published' ? `<button class="btn secondary" data-act="pausePro">Pausar mi perfil</button>` : p.status === 'paused' ? `<button class="btn primary" data-act="resumePro">Reactivar mi perfil</button>` : `<button class="btn primary" data-act="publishPro" ${m.missing.length ? 'aria-disabled="true"' : ''}>Publicar</button>`;
  return { title: 'Verificación y publicación', body, actionBar: `<div class="btns"><a class="btn secondary" href="/profesional/presentacion">Editar</a>${btn}</div>` };
});
act('verify', async (el) => { await api('/pro/verify', { method: 'POST', body: { type: el.dataset.k } }); toast(el.dataset.k === 'identity' ? 'Enviado a revisión (simulada)' : 'Comprobación simulada válida'); rerender(); });
act('addRef', async (f, data) => { if (!data.text) return; await api('/pro/references', { method: 'POST', body: { text: data.text } }); rerender(); });
act('publishPro', async () => { try { await api('/pro/publish', { method: 'POST' }); toast('¡Perfil publicado!'); navigate('/profesional/hoy'); } catch (e) { toast(e.message); rerender(); } });
act('pausePro', async () => { if (!await confirmDlg('¿Pausar tu perfil? Dejarás de aparecer en búsquedas nuevas. Tus visitas confirmadas se mantienen.')) return; const r = await api('/pro/pause', { method: 'POST' }); toast(`Perfil pausado. Mantienes ${r.keptVisits} visitas confirmadas.`); rerender(); });
act('resumePro', async () => { try { await api('/pro/pause', { method: 'POST', body: { resume: true } }); toast('Perfil reactivado'); rerender(); } catch (e) { toast(e.message); } });

// ───────── 32 · Hoy ─────────
route('/profesional/hoy', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  if (S.me.activeMode !== 'pro') { try { S.me = (await api('/me/mode', { method: 'POST', body: { mode: 'pro' } })).user; } catch {} }
  const t = await api('/pro/today');
  const n = t.next;
  let nextCard = '';
  if (n) {
    const mins = Math.round((n.startMs - nowMs()) / 60000);
    const when = mins < 0 ? (n.status === 'en_curso' ? 'En curso' : 'Ahora') : mins < 60 ? `En ${mins} minutos` : mins < 24 * 60 ? `Hoy a las ${fmtTime(n.start)}` : `${fmtDayNum(n.date)} a las ${fmtTime(n.start)}`;
    nextCard = `<div class="banner-ink"><p class="xs bold" style="opacity:.9">Próxima visita</p><p class="h2" style="color:#fff;margin-top:4px">${esc(when)} · ${esc(n.zone || '')} · ${durShort(n.dur)} · <span class="num">${money(n.proCents)}</span></p><p class="small" style="margin-top:4px">${esc(n.clientName)} · ${esc(fmtSlot(n))}</p><div class="row wrap" style="margin-top:12px"><a class="btn secondary sm" href="/visitas/${n.id}">Ver visita</a><button class="btn secondary sm" data-act="visitNote" data-id="${n.id}" data-t="retraso">Avisar de retraso</button><a class="btn secondary sm" href="/mensajes/${n.conversationId}">Escribir</a></div></div>`;
  }
  const reqs = t.requests.map((r) => `<a class="card link" style="margin-top:8px" href="/profesional/solicitudes/${r.id}"><div class="row between"><b>${esc(r.clientName)} · ${esc(r.zone || '')}</b><span class="chip warn">${r.status === 'contrapropuesta' ? 'Responde al cambio' : 'Nueva'}</span></div><p class="small">${r.version.slots.length === 1 ? esc(fmtSlot(r.version.slots[0])) : `${r.version.slots.length} visitas · desde ${esc(fmtDayNum(r.version.slots[0].date))}`}</p><p class="small num">Recibirás <b>${money(r.version.proTotalCents)}</b> · responde antes de ${esc(fmtStamp(r.expiresAt))}</p></a>`).join('');
  const body = `<div class="pad section">
    ${t.status === 'draft' ? `<div class="note warn">${icon('alert')}<div>Tu perfil está en borrador. <a href="/profesional/presentacion">Continuar mi perfil</a></div></div>` : t.status === 'paused' ? `<div class="note warn">${icon('pause')}<div>Tu perfil está pausado: no recibes solicitudes nuevas. <a href="/profesional/publicar">Reactivar</a></div></div>` : ''}
    ${nextCard}
    <div class="section"><div class="row between"><h2 class="h3">Solicitudes</h2><a class="small" href="/profesional/solicitudes">Ver todas</a></div>${reqs || '<p class="small muted" style="margin-top:6px">No tienes solicitudes pendientes.</p>'}</div>
    <div class="kpis section"><div class="kpi"><div class="v">${durShort(t.weekMinutes || 0) === '0 min' ? '0 h' : durShort(t.weekMinutes)}</div><div class="l">confirmadas esta semana</div></div><div class="kpi"><div class="v num">${money(t.earnings.previsto)}</div><div class="l">ingresos previstos</div></div><div class="kpi"><div class="v num">${money(t.earnings.pendiente)}</div><div class="l">pendiente de cobro</div></div><div class="kpi"><div class="v num">${money(t.earnings.disponible + t.earnings.transferido)}</div><div class="l">cobrado (disponible + transferido)</div></div></div>
    <a class="btn ghost block" href="/profesional/ingresos">${icon('euroCircle')} Ver ingresos</a>
    ${!n && !t.requests.length ? `<div class="section"><h2 class="h3">Así te ven</h2><div style="margin-top:8px">${proCard({ ...t.profile, zone: { label: `Trabaja en ${t.profile.areas.map((a) => a.name).join(', ')}` }, coverage: null, next: t.openSlots[0] ? { date: t.openSlots[0].date, start: t.openSlots[0].start } : null, perVisitCents: visitBreakdown({ rateCents: t.profile.rateCents, durMin: Math.max(t.profile.minDurationMin, 120) }).total, perVisitDur: Math.max(t.profile.minDurationMin, 120), why: ['Vista previa'] }, null, { compact: true })}</div>
      <h2 class="h3 section">Tus próximos huecos publicados</h2>${t.openSlots.map((s) => `<p class="small">${esc(fmtDayNum(s.date))}: ${fmtTime(s.start)}–${fmtTime(s.end)}</p>`).join('') || '<p class="small muted">Sin huecos. <a href="/profesional/disponibilidad">Editar disponibilidad</a></p>'}</div>` : ''}
  </div>`;
  return { title: 'Hoy', header: proHeader('Hoy'), body, tabs: 'pro' };
});

// ───────── 33 · Solicitudes ─────────
route('/profesional/solicitudes', async ({ query }) => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const { requests } = await api('/pro/requests');
  const tab = query.tab || 'pendientes';
  const groups = { pendientes: requests.filter((r) => ['enviada', 'contrapropuesta'].includes(r.status)), aceptadas: requests.filter((r) => r.status === 'aceptada'), cerradas: requests.filter((r) => ['rechazada', 'retirada', 'caducada'].includes(r.status)) };
  const conts = (await api('/continuity')).list.filter((c) => c.role === 'pro');
  const body = `<div class="pad" style="padding-top:12px"><div class="seg">${[['pendientes', 'Pendientes'], ['aceptadas', 'Aceptadas'], ['cerradas', 'Cerradas']].map(([k, l]) => `<a href="?tab=${k}" ${tab === k ? 'aria-current="page"' : ''}>${l} (${groups[k].length})</a>`).join('')}</div>
    ${groups[tab].map((r) => `<a class="card link" style="margin-top:12px" href="/profesional/solicitudes/${r.id}"><div class="row between"><b>${esc(r.clientName)} · ${esc(r.zone || '')}</b><span class="chip ${r.status === 'aceptada' ? 'ok' : 'warn'}">${r.pendingWith === 'pro' ? 'Te toca responder' : esc(statusText.request[r.status])}</span></div><p class="small">${esc(`Te piden ayuda con ${tasksPhrase(r.tasks)}`)} · ${r.version.slots.length === 1 ? esc(fmtSlot(r.version.slots[0])) : `${r.version.slots.length} visitas`}</p><p class="small num">Recibirás <b>${money(r.version.proTotalCents)}</b></p></a>`).join('') || `<div class="empty"><p class="big">${tab === 'pendientes' ? 'No tienes solicitudes pendientes' : tab === 'aceptadas' ? 'Todavía no hay solicitudes aceptadas' : 'Nada cerrado todavía'}</p><p class="small muted">${tab === 'pendientes' ? 'Cuando alguien te escriba o te pida una visita, aparecerá aquí. Tener la disponibilidad al día ayuda a que te encuentren.' : 'Aquí verás el historial de tus solicitudes.'}</p>${tab === 'pendientes' ? '<a class="btn secondary" style="margin-top:12px" href="/profesional/disponibilidad">Revisar disponibilidad</a>' : ''}</div>`}
    ${conts.length ? `<div class="section"><h2 class="h3">Propuestas de relación estable</h2>${conts.map((c) => `<a class="card link" style="margin-top:8px" href="/continuidad/${c.id}"><b>${esc(c.clientName)}</b> · v${c.current} · ${c.versions.at(-1).weeklyMinutes / 60} h/semana<br><span class="small muted">${c.status === 'pendiente_formalizacion' ? 'Pendiente de formalización' : 'En revisión'}</span></a>`).join('')}</div>` : ''}</div>`;
  return { title: 'Solicitudes', header: proHeader('Solicitudes'), body, tabs: 'pro' };
});
route('/profesional/solicitudes/:id', async ({ params, query }) => {
  const r = await api(`/requests/${params.id}`);
  const q = r.request;
  if (q.role !== 'pro') { navigate(`/solicitudes/${q.id}`, { replace: true }); return { body: '' }; }
  if (q.status === 'aceptada') {
    const { body } = await bookingDetail(params.id);
    return { title: `Reserva con ${q.clientName}`, body, backTo: '/profesional/solicitudes' };
  }
  const v = q.version;
  const conflicts = r.conflicts || [];
  const bad = conflicts.filter((c) => !c.ok);
  const canAnswer = ['enviada', 'contrapropuesta'].includes(q.status) && q.pendingWith === 'pro';
  const editing = !!query.cambiar && canAnswer;
  const h = r.home || {};
  const timeOpts = (sel) => { let o = ''; for (let t = 7 * 60; t <= 21 * 60; t += 30) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const body = `<div class="pad section">
    <div class="card"><p class="xs muted bold">Solicitud de</p><p class="h3">${esc(q.clientName)}</p><p style="margin-top:4px">${esc(`Te piden ayuda con ${tasksPhrase(q.tasks)}.`)}</p>${q.details?.otras ? `<p class="small muted">También pregunta por: «${esc(q.details.otras)}». Es una consulta: respóndela por chat.</p>` : ''}
      <table class="table small" style="margin-top:8px"><tr><td>Barrio</td><td class="r">${esc(q.zone || '')}</td></tr><tr><td>Tareas</td><td class="r" style="white-space:normal">${esc(q.tasks.map((t) => taskById(t)?.name).join(', '))}</td></tr>${q.priorities?.length ? `<tr><td>Prioridades</td><td class="r" style="white-space:normal">${esc(q.priorities.join(' > '))}</td></tr>` : ''}<tr><td>Duración</td><td class="r">${durLabel(v.slots[0].dur)}${v.slots.some((s) => s.dur !== v.slots[0].dur) ? ' (varía)' : ''} por visita</td></tr><tr><td>Productos</td><td class="r">${(q.details?.products || h.products) === 'profesional' ? 'Los traes tú' : 'Los pone el hogar'}</td></tr><tr><td>Mascotas</td><td class="r">${esc(h.pets || q.details?.pets || 'No')}</td></tr><tr><td>Ascensor</td><td class="r">${h.lift ? 'Sí' : h.lift === false ? 'No' : '—'}</td></tr><tr><td>Desplazamiento estimado</td><td class="r">No disponible</td></tr><tr><td>Responder antes de</td><td class="r"><b>${esc(fmtStamp(q.expiresAt))}</b></td></tr></table>
      ${proEconomicsCard(q)}
      ${v.slots.length > 1 ? `<p class="num" style="margin-top:8px"><span class="small">Recibirás en total</span> <b style="font-size:20px">${money(v.proTotalCents)}</b> <span class="small muted">por el bloque de ${v.slots.length} visitas</span></p>` : ''}
      ${q.previous ? `<p class="xs muted">Versión ${v.v}. Antes: ${q.previous.count || q.previous.slots.length} visitas · ${money(q.previous.proTotalCents)}</p>` : ''}</div>
    <p class="small muted section">${q.status === 'contrapropuesta' && q.pendingWith === 'client' ? `Has propuesto un cambio. Esperando a ${esc(q.clientName)}.` : `Estado: ${esc(statusText.request[q.status])}`}</p>
    ${bad.length && canAnswer ? `<div class="note warn" role="alert">${icon('alert')}<div><b>${bad.length === 1 ? 'Una fecha no encaja' : `${bad.length} fechas no encajan`} en tu agenda.</b> Puedes proponer otra hora solo para ${bad.length === 1 ? 'esa' : 'esas'} y mantener el resto.</div></div>` : ''}
    <form id="counterForm" class="section" data-submit="sendCounter" data-id="${q.id}"><h2 class="h3">${v.slots.length > 1 ? `Las ${v.slots.length} fechas` : 'Fecha'}</h2><ul style="list-style:none;padding:0;margin:6px 0 0">${v.slots.map((s, i) => { const c = conflicts[i]; return `<li style="padding:8px 0;border-bottom:1px solid var(--linea)"><div class="row between"><span class="small">${esc(fmtSlot(s))}</span>${c?.ok ? '<span class="badge-ok small">Libre</span>' : `<span class="badge-warn small">${esc(c?.reasons?.[0] || 'Conflicto')}</span>`}</div>
      ${editing ? `<div class="row wrap" style="gap:8px;margin-top:6px"><label class="check" style="min-height:40px;padding:0"><input type="checkbox" name="chg" value="${i}" ${!c?.ok ? 'checked' : ''}/> Cambiar</label><label class="small">Nueva hora <select class="input" style="width:100px;min-height:44px;padding:6px" name="start_${i}">${timeOpts(s.start)}</select></label><label class="check" style="min-height:40px;padding:0"><input type="checkbox" name="drop" value="${i}"/> Quitar</label></div>` : ''}</li>`; }).join('')}</ul>
      ${editing ? `<label class="field"><span class="lbl">Mensaje (opcional)</span><input class="input" name="note" placeholder="Ese jueves puedo desde las 11:00"/></label><p class="small muted" style="margin-top:8px">Si quitas o cambias fechas, ${esc(q.clientName)} revisará el conjunto antes de confirmar. Nunca se confirman menos visitas sin que lo sepa.</p><div class="row" style="margin-top:12px"><a class="btn secondary grow" href="/profesional/solicitudes/${q.id}">Cancelar</a><button class="btn primary grow">Enviar propuesta</button></div>` : ''}</form>
    <div class="row section"><a class="btn soft grow" href="/mensajes/${q.conversationId}">${icon('chat')} Escribir</a></div>
  </div>`;
  const bar = canAnswer && !editing ? `<div class="btns"><button class="btn secondary" data-act="proReject" data-id="${q.id}">Rechazar</button><a class="btn secondary" href="?cambiar=1">Proponer cambio</a><button class="btn primary" data-act="proAccept" data-id="${q.id}" data-v="${v.v}" ${bad.length ? 'aria-disabled="true"' : ''}>Aceptar</button></div>` : null;
  return { title: 'Solicitud', body, actionBar: bar, backTo: '/profesional/solicitudes' };
});
// Desglose de la pantalla de solicitud: 45,00 − 3,60 − 3,15 = RECIBIRÁS 38,25, con el porqué.
export function proEconomicsCard(q) {
  const e = q.economics, f = e?.firstVisit;
  if (!f) return '';
  const row = (l, v, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="r num">${v}</td></tr>`;
  return `<div class="card flat" style="margin-top:10px"><p class="xs muted bold">${q.version.slots.length > 1 ? 'Primera visita' : 'Lo que recibes'}</p><table class="table"><tbody>
    ${row('Importe del servicio', money(f.service))}
    ${row(`Comisión ordinaria Chachat (${e.commissionPct} %)`, `−${money(f.commission)}`)}
    ${f.acquisition ? row(`Comisión de captación (${e.acquisitionPct} %)`, `−${money(f.acquisition)}`) : ''}
    ${f.commissionTax ? row('Impuestos sobre comisiones', `−${money(f.commissionTax)}`) : ''}
    ${row('RECIBIRÁS', money(f.proReceives), 'bold')}</tbody></table>
    <p class="xs muted">Nivel ${esc(e.levelLabel)}. Los gastos de gestión que paga el cliente no salen de tu dinero.</p>
    <details style="margin-top:4px"><summary class="small bold" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Por qué se aplican estas comisiones</summary><ul class="small" style="padding-left:18px;margin:4px 0">${e.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details></div>`;
}
act('proAccept', async (el) => {
  if (el.getAttribute('aria-disabled') === 'true') return toast('Hay fechas que no encajan. Propón un cambio para esas fechas.');
  await busy(el, async () => {
    try { await api(`/requests/${el.dataset.id}/accept`, { method: 'POST', body: { version: Number(el.dataset.v) } }); toast('Aceptada. Hemos avisado al cliente.'); }
    catch (e) { if (e.data?.code === 'payout_onboarding' || /cuenta de cobro/i.test(e.message)) { toast(e.message); return navigate('/profesional/cobros'); } toast(e.message); }
  });
  rerender();
});
act('proReject', async (el) => { if (!await confirmDlg('¿Rechazar la solicitud? No hay penalización y se anula la preautorización del cliente.')) return; await api(`/requests/${el.dataset.id}/reject`, { method: 'POST', body: {} }); toast('Rechazada'); rerender(); });
act('sendCounter', async (f, data) => {
  const r = await api(`/requests/${f.dataset.id}`);
  const fd = new FormData(f);
  const chg = fd.getAll('chg').map(Number), drop = fd.getAll('drop').map(Number);
  const slots = r.request.version.slots.map((s, i) => (drop.includes(i) ? null : chg.includes(i) ? { date: s.date, start: Number(fd.get(`start_${i}`)), dur: s.dur } : { date: s.date, start: s.start, dur: s.dur })).filter(Boolean);
  try { await api(`/requests/${f.dataset.id}/counter`, { method: 'POST', body: { slots, note: data.note } }); toast('Propuesta enviada'); navigate(`/profesional/solicitudes/${f.dataset.id}`, { replace: true }); }
  catch (e) { toast(e.message); }
});

// ───────── 34 · Agenda ─────────
route('/profesional/agenda', async ({ query }) => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const view = query.vista || 'dia';
  const today = todayStr();
  const from = query.desde || (view === 'semana' ? mondayOf(today) : today);
  const days = view === 'dia' ? 1 : view === 'semana' ? 7 : 28;
  const { days: ag } = await api(`/pro/agenda?from=${from}&days=${days}`);
  const step = view === 'dia' ? 1 : view === 'semana' ? 7 : 28;
  const nav = `<div class="row between" style="margin-top:12px"><a class="icon-btn" href="?vista=${view}&desde=${addDays(from, -step)}" aria-label="Anterior">${icon('back')}</a><b>${view === 'dia' ? esc(cap(fmtDateLong(from))) : `${esc(fmtDateShort(from))} – ${esc(fmtDateShort(addDays(from, days - 1)))}`}</b><a class="icon-btn" href="?vista=${view}&desde=${addDays(from, step)}" aria-label="Siguiente" style="transform:scaleX(-1)">${icon('back')}</a></div>`;
  const dayBlock = (d) => {
    const items = [];
    for (const v of d.visits) items.push({ t: v.start, html: `<div class="slot travel">${icon('walk', 'sm')} Desplazamiento · ${d.buffer} min</div><a class="slot visit" href="/visitas/${v.id}">${icon('door', 'sm')}<span class="grow"><b>${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}</b> · ${esc(v.clientName)} · ${esc(v.zone || '')}<br><span class="xs">${esc(statusText.visit[v.status])} · ${money(v.proCents)}</span></span></a><div class="slot travel">${icon('walk', 'sm')} Desplazamiento · ${d.buffer} min</div>` });
    for (const p of d.pending) items.push({ t: p.start, html: `<a class="slot req" href="/profesional/solicitudes/${p.requestId}">${icon('inbox', 'sm')}<span class="grow"><b>${fmtTime(p.start)}–${fmtTime(p.start + p.dur)}</b> · Solicitud de ${esc(p.clientName)}${p.conflict ? ' · <b>choca con otra visita</b>' : ''}<br><span class="xs">${p.pendingWith === 'pro' ? 'Te toca responder' : 'Esperando al cliente'}</span></span></a>` });
    for (const b of d.blocks) items.push({ t: b.start, html: `<div class="slot block">${icon('ban', 'sm')}<span class="grow">${fmtTime(b.start)}–${fmtTime(b.end)} · Bloqueado</span><button class="btn ghost sm" data-act="unblockSlot" data-id="${b.id}">Quitar</button></div>` });
    for (const [a, b] of d.windows) items.push({ t: a - 0.5, html: `<button class="slot free" data-act="freeSlot" data-date="${d.date}" data-a="${a}" data-b="${b}">${icon('clock', 'sm')}<span class="grow">Disponible ${fmtTime(a)}–${fmtTime(b)}</span>${icon('chev', 'sm')}</button>` });
    items.sort((x, y) => x.t - y.t);
    return `<div class="agenda-day"><p class="bold">${esc(cap(fmtDayNum(d.date)))}${d.exception ? ' <span class="chip warn xs">excepción</span>' : ''}</p>${items.map((x) => x.html).join('') || '<p class="small muted">Sin disponibilidad publicada.</p>'}</div>`;
  };
  let content;
  if (view === 'semana') {
    const H0 = 7 * 60, H1 = 21 * 60, px = 360 / (H1 - H0);
    content = `<div class="week-grid section" role="table" aria-label="Semana"><span></span>${ag.map((d) => `<span class="h" role="columnheader">${DAY_INITIALS[weekday(d.date) - 1]} ${d.date.slice(8)}</span>`).join('')}<span class="xs muted">${[7, 9, 11, 13, 15, 17, 19].map((h) => `<div style="height:${120 * px}px">${String(h).padStart(2, "0")}:00</div>`).join("")}</span>${ag.map((d) => `<div class="cell" role="cell">${d.windows.map(([a, b]) => `<div class="blk" style="top:${(a - H0) * px}px;height:${(b - a) * px}px;background:var(--linea)" aria-hidden="true"></div>`).join('')}${d.visits.map((v) => `<a class="blk" href="/visitas/${v.id}" style="top:${(v.start - H0) * px}px;height:${v.dur * px}px;background:var(--frambuesa);color:#fff" aria-label="Visita ${fmtTime(v.start)} ${esc(v.clientName)}">${fmtTime(v.start)}</a>`).join('')}${d.pending.map((p) => `<a class="blk" href="/profesional/solicitudes/${p.requestId}" style="top:${(p.start - H0) * px}px;height:${p.dur * px}px;background:#fff;color:var(--tinta);border:1px dashed var(--tinta)" aria-label="Solicitud ${fmtTime(p.start)}">?</a>`).join('')}</div>`).join('')}</div><p class="xs muted" style="margin-top:6px">Rosa: visitas · Borde discontinuo con «?»: solicitudes · Gris: disponible. Toca un día en la vista Día para gestionar huecos.</p>`;
  } else if (view === 'lista') {
    const all = ag.flatMap((d) => [...d.visits.map((v) => ({ ...v, date: d.date, kind: 'v' })), ...d.pending.map((p) => ({ ...p, date: d.date, kind: 'p' }))]);
    content = `<div class="section">${all.map((x) => x.kind === 'v' ? `<a class="list-item" href="/visitas/${x.id}">${icon('door')}<span class="grow"><b>${esc(fmtSlot(x))}</b><br><span class="small muted">${esc(x.clientName)} · ${esc(statusText.visit[x.status])}</span></span><span class="num bold">${money(x.proCents)}</span></a>` : `<a class="list-item" href="/profesional/solicitudes/${x.requestId}">${icon('inbox')}<span class="grow"><b>${esc(fmtSlot(x))}</b><br><span class="small muted">Solicitud de ${esc(x.clientName)}</span></span></a>`).join('') || '<p class="muted">Sin visitas ni solicitudes en estas cuatro semanas.</p>'}</div>`;
  } else content = `<div class="section">${ag.map(dayBlock).join('')}</div>`;
  const body = `<div class="pad" style="padding-top:12px"><div class="seg" role="group" aria-label="Vista">${[['dia', 'Día'], ['semana', 'Semana'], ['lista', 'Lista']].map(([k, l]) => `<a href="?vista=${k}" ${view === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>${nav}${content}</div>`;
  return { title: 'Agenda', header: proHeader('Agenda'), body, tabs: 'pro' };
});
act('freeSlot', (el) => {
  const { date, a, b } = el.dataset;
  const opts = (sel, lo, hi) => { let o = ''; for (let t = Number(lo); t <= Number(hi); t += 30) o += `<option value="${t}" ${t === Number(sel) ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const p = panel(`<h2>${esc(cap(fmtDayNum(date)))} · ${fmtTime(Number(a))}–${fmtTime(Number(b))}</h2><form><div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Bloquear desde</span><select class="input" name="s">${opts(a, a, b)}</select></label><label class="field grow"><span class="lbl">hasta</span><select class="input" name="e">${opts(b, a, b)}</select></label></div><button class="btn primary block" style="margin-top:12px">Bloquear este hueco</button></form><a class="btn ghost block" href="/profesional/disponibilidad">Editar disponibilidad semanal</a>`, { label: 'Gestionar hueco' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); try { await api('/pro/blocks', { method: 'POST', body: { date, start: fd.get('s'), end: fd.get('e') } }); p.close(); toast('Hueco bloqueado'); rerender(); } catch (err) { toast(err.message); } };
});
act('unblockSlot', async (el) => { await api(`/pro/blocks/${el.dataset.id}`, { method: 'DELETE' }); rerender(); });

// ───────── 35 · Ingresos ─────────
route('/profesional/ingresos', async ({ query }) => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const e = await api(`/pro/earnings?${new URLSearchParams({ from: query.desde || '', to: query.hasta || '' })}`);
  const T = e.totals;
  const lbl = { previsto: 'Previsto', pendiente: 'Pendiente de cobro', disponible: 'Disponible', transferido: 'Transferido', fallida: 'Transferencia fallida' };
  const body = `<div class="pad section"><div class="kpis"><div class="kpi"><div class="v num">${money(T.previsto)}</div><div class="l">Previsto</div></div><div class="kpi"><div class="v num">${money(T.pendiente)}</div><div class="l">Pendiente de cobro</div></div><div class="kpi"><div class="v num">${money(T.disponible)}</div><div class="l">Disponible</div></div><div class="kpi"><div class="v num">${money(T.transferido)}</div><div class="l">Transferido</div></div></div>
    <p class="xs muted" style="margin-top:8px">Un importe no está recibido solo porque el cliente haya pagado: primero queda pendiente ${CONFIG.booking.payoutHoldHours} h, luego disponible y después se transfiere.</p>
    <form class="row wrap section" style="gap:8px" data-submit="earnFilter"><label class="field grow" style="margin-top:0"><span class="lbl small">Desde</span><input class="input" type="date" name="desde" value="${esc(query.desde || '')}"/></label><label class="field grow" style="margin-top:0"><span class="lbl small">Hasta</span><input class="input" type="date" name="hasta" value="${esc(query.hasta || '')}"/></label><button class="btn soft sm" style="align-self:flex-end">Filtrar</button></form>
    <div class="row wrap" style="margin-top:8px"><button class="btn secondary sm" data-act="earnCsv">${icon('download', 'sm')} Descargar resumen</button><a class="btn primary sm" href="/profesional/saldo">Mi saldo y retiradas</a></div>
    <div class="section">${e.rows.map((r) => `<div class="card flat" style="margin-top:8px"><div class="row between"><b class="small">${esc(fmtSlot(r))}</b><span class="chip ${r.state === 'transferido' ? 'ok' : r.state === 'fallida' ? 'bad' : 'warn'}">${lbl[r.state]}</span></div><p class="small">${esc(r.clientName)}</p><table class="table small"><tr><td>Bruto</td><td class="r">${money(r.gross)}</td></tr><tr><td>Gastos</td><td class="r">−${money(r.fees)}</td></tr>${r.adjustments.map((a) => `<tr><td>Ajuste: ${esc(a.reason)}</td><td class="r">${money(a.amountCents)}</td></tr>`).join('')}<tr class="total"><td>Resultado</td><td class="r">${money(r.amount)}</td></tr></table>${r.state === 'fallida' ? '<p class="small badge-bad">La transferencia falló. Revisa tus datos de cobro en el proveedor de pagos.</p>' : ''}</div>`).join('') || '<p class="muted">Sin movimientos todavía.</p>'}</div></div>`;
  return { title: 'Ingresos', body, backTo: '/profesional/hoy', mount: () => { window.__earn = e; } };
});
act('earnFilter', (f, d) => navigate(`/profesional/ingresos?desde=${d.desde || ''}&hasta=${d.hasta || ''}`, { replace: true }));
act('earnCsv', () => {
  const e = window.__earn;
  const csv = ['fecha;inicio;duracion_min;cliente;bruto_eur;gastos_eur;resultado_eur;estado', ...e.rows.map((r) => [r.date, fmtTime(r.start), r.dur, r.clientName, (r.gross / 100).toFixed(2), (r.fees / 100).toFixed(2), (r.amount / 100).toFixed(2), r.state].join(';'))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'resumen-ingresos.csv'; a.dataset.native = '1'; a.click();
});

// ───────── 36 · Mi reputación ─────────
route('/profesional/opiniones', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const r = await api('/pro/reputation');
  const st = r.stats;
  const max = Math.max(1, ...r.months.map((m) => m.visits));
  const body = `<div class="pad section">
    <p class="xs muted bold">Así apareces en resultados</p><div style="margin-top:8px">${proCard({ ...r.card, zone: { label: `Trabaja en ${r.card.areas.map((a) => a.name).join(', ')}` }, coverage: null, next: null, perVisitCents: visitBreakdown({ rateCents: r.card.rateCents, durMin: Math.max(r.card.minDurationMin, 120) }).total, perVisitDur: Math.max(r.card.minDurationMin, 120), why: ['Vista previa'] }, null, { compact: true })}</div>
    <div class="kpis section"><div class="kpi"><div class="v">${st.avgLabel || '—'}</div><div class="l">${st.reviewCount} opiniones</div></div><div class="kpi"><div class="v">${st.completedVisits}</div><div class="l">visitas · ${st.repeatHouseholds} hogares repiten</div></div></div>
    ${r.months.length ? `<div class="card section"><p class="bold">Últimos meses</p>${r.months.map((m) => `<div class="row" style="margin-top:6px"><span class="xs" style="width:64px">${m.month}</span><div class="bar"><i style="width:${(m.visits / max) * 100}%"></i></div><span class="xs num" style="width:96px;text-align:right">${m.visits} visitas · ${m.households} hog.</span></div>`).join('')}</div>` : ''}
    ${r.tips.length ? `<div class="card flat section"><p class="bold">Ideas para tu presentación</p><ul class="small" style="padding-left:20px;margin:6px 0 0">${r.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
    <div class="section"><h2 class="h3">Opiniones</h2>${r.reviews.map((rv) => `<div class="card flat" style="margin-top:8px"><span class="stars">${'★'.repeat(rv.stars)}</span> <span class="xs muted">${esc(rv.task || '')} · ${esc(fmtDateShort(localParts(rv.at).date))}${rv.fictitious ? ' · ejemplo ficticio' : ''}</span><p class="small" style="margin-top:4px">${esc(rv.text)}</p>${rv.response ? `<p class="small" style="margin-top:6px;padding-left:10px;border-left:3px solid var(--petalo)"><b>Tu respuesta:</b> ${esc(rv.response.text)}</p>` : ''}<div class="row"><button class="link-btn small" data-act="respondReview" data-id="${rv.id}" data-t="${esc(rv.response?.text || '')}">${rv.response ? 'Corregir respuesta' : 'Responder'}</button><button class="link-btn small" data-act="reportReview" data-id="${rv.id}">Denunciar datos privados</button></div></div>`).join('') || '<p class="muted small">Aún no tienes opiniones.</p>'}</div>
  </div>`;
  return { title: 'Mi reputación', body, backTo: '/profesional/perfil' };
});
act('respondReview', (el) => {
  const p = panel(`<h2>Tu respuesta</h2><p class="small muted">Una respuesta por opinión. Será pública.</p><form><textarea class="input" name="t" maxlength="600">${esc(el.dataset.t)}</textarea><button class="btn primary block" style="margin-top:12px">Publicar respuesta</button></form>`, { label: 'Responder opinión' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); await api(`/reviews/${el.dataset.id}/response`, { method: 'POST', body: { text: new FormData(e.target).get('t') } }); p.close(); rerender(); };
});

// ───────── Perfil (menú profesional) ─────────
route('/profesional/perfil', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const m = await myProfile();
  if (!m) { navigate('/profesional', { replace: true }); return { body: '' }; }
  const p = m.profile;
  const row = (href, ic, t, sub = '') => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow"><b>${t}</b>${sub ? `<br><span class="small muted">${sub}</span>` : ''}</span>${icon('chev')}</a>`;
  const body = `<div class="pad section"><div class="card row">${avatar(p, 64)}<div class="grow"><p class="h3">${esc(p.firstName)} ${esc(p.lastInitial)}.</p><p class="small muted">${p.status === 'published' ? 'Perfil publicado' : p.status === 'paused' ? 'Perfil pausado' : 'Borrador'} · ${money(p.rateCents)}/h</p></div></div>
    <div class="card section" style="padding-top:4px;padding-bottom:4px">${row(`/p/${p.id}`, 'user', 'Así te ven')}${row('/profesional/saldo', 'euroCircle', 'Mi saldo')}${row('/profesional/nivel', 'star', 'Mi nivel en Chachat')}${row('/profesional/ingresos', 'euro', 'Ingresos por servicio')}${row('/profesional/cobros', 'lock', 'Cuenta de cobro')}${row('/profesional/opiniones', 'star', 'Mi reputación')}${row('/profesional/presentacion', 'edit', 'Presentación')}${row('/profesional/tarifas', 'euro', 'Servicios y tarifas')}${row('/profesional/zonas', 'pin', 'Área de trabajo')}${row('/profesional/disponibilidad', 'calendar', 'Disponibilidad')}${row('/profesional/publicar', 'shield', 'Verificación y publicación')}</div>
    <div class="card section"><p class="xs muted bold">Modo activo: profesional</p><button class="btn secondary block" style="margin-top:8px" data-act="switchMode" data-m="client">${icon('swap')} Cambiar a modo cliente</button></div>
    <a class="btn ghost block section" href="/cuenta">Cuenta y privacidad</a></div>`;
  return { title: 'Perfil', header: proHeader('Perfil'), body, tabs: 'pro' };
});

// ───────── 19 · Relación estable ─────────
route('/continuidad', async ({ query }) => {
  const d = draft();
  const saved = store.sget('ch.stable') || { startDate: refMonday(), days: Object.fromEntries((d.freq === 'weekly' && d.weekly.days.length ? d.weekly.days : [1, 2, 3, 4, 5]).map((x) => [x, d.freq === 'weekly' && d.weekly.start != null ? { start: d.weekly.start, end: d.weekly.start + d.weekly.dur } : { start: 540, end: 780 }])), tasks: d.tasks, durationMonths: 12, payCents: 1600, payUnit: 'hora', flexible: false, notes: '', zoneId: d.zoneId || 'retiro' };
  const mins = Object.values(saved.days).reduce((a, x) => a + (x.end - x.start), 0);
  const opts = (sel) => { let o = ''; for (let t = 6 * 60; t <= 22 * 60; t += 30) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  let results = '';
  if (query.buscar) {
    const spec = { type: 'weekly', startDate: saved.startDate, weeks: 1, days: Object.keys(saved.days).map(Number), start: Object.values(saved.days)[0].start, dur: Object.values(saved.days)[0].end - Object.values(saved.days)[0].start, perDay: Object.fromEntries(Object.entries(saved.days).map(([k, v]) => [k, { start: v.start, dur: v.end - v.start }])) };
    const r = await api('/search', { method: 'POST', body: { zoneId: saved.zoneId, tasks: saved.tasks, spec, stable: true } });
    const all = [...r.exact, ...r.partial];
    results = `<div class="section"><h2 class="h3">Abiertas a una relación estable en ${esc(zoneById(saved.zoneId).name)}</h2>${all.map((c) => `<div class="card" style="margin-top:8px"><div class="row">${avatar(c, 48)}<div class="grow"><b>${esc(c.displayName)}</b> · <span class="num">${money(c.rateCents)}/h</span><p class="small">${c.coverage.ok === c.coverage.total ? '<span class="badge-ok">Encaja con tu horario de la primera semana</span>' : `<span class="badge-warn">Encaja ${c.coverage.ok} de ${c.coverage.total} días</span>`}</p></div></div><div class="row" style="margin-top:8px"><a class="btn soft sm" href="/mensajes/nuevo?p=${c.id}">Concertar una conversación</a><button class="btn primary sm" data-act="sendStable" data-id="${c.id}">Enviar condiciones</button></div></div>`).join('') || '<p class="muted small">Nadie abierto a relaciones estables en esa zona con ese horario.</p>'}</div>`;
  }
  const body = `<form class="pad section" id="stableForm" data-change="stableLive">
    <p class="muted">Para buscar ayuda a largo plazo. Primero acordáis las condiciones; la reserva de visitas y la formalización son pasos separados.</p>
    <label class="field"><span class="lbl">Zona</span><select class="input" name="zoneId">${ZONES.map((z) => `<option value="${z.id}" ${z.id === saved.zoneId ? 'selected' : ''}>${esc(z.name)} (${esc(z.city)})</option>`).join('')}</select></label>
    <label class="field"><span class="lbl">Fecha de incorporación</span><input class="input" type="date" name="startDate" value="${saved.startDate}"/></label>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Días y horario</legend>${[1, 2, 3, 4, 5, 6, 7].map((wd) => { const x = saved.days[wd]; return `<div class="row wrap" style="gap:6px;padding:6px 0;border-bottom:1px solid var(--linea)"><label class="check" style="min-height:40px;padding:0;width:120px"><input type="checkbox" name="day" value="${wd}" ${x ? 'checked' : ''}/> ${cap(dayNameByIdx(wd))}</label>${x ? `<select class="input" style="width:96px;min-height:44px;padding:6px" name="s_${wd}" aria-label="Inicio ${dayNameByIdx(wd)}">${opts(x.start)}</select><span>a</span><select class="input" style="width:96px;min-height:44px;padding:6px" name="e_${wd}" aria-label="Fin ${dayNameByIdx(wd)}">${opts(x.end)}</select>` : ''}</div>`; }).join('')}</fieldset>
    <p class="h3 section" aria-live="polite" id="weeklyH">${mins / 60} horas semanales</p>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Tareas</legend><div class="row wrap">${TASKS.map((t) => `<label class="chip line" style="min-height:40px"><input type="checkbox" name="tasks" value="${t.id}" ${saved.tasks.includes(t.id) ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}</div></fieldset>
    <label class="field"><span class="lbl">Duración prevista</span><select class="input" name="durationMonths">${[[3, '3 meses'], [6, '6 meses'], [12, '1 año'], [0, 'Indefinida']].map(([v, l]) => `<option value="${v}" ${Number(saved.durationMonths) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Remuneración propuesta</span><input class="input num" type="number" step="0.5" name="pay" value="${saved.payCents / 100}"/></label><label class="field" style="width:140px"><span class="lbl">Unidad</span><select class="input" name="payUnit"><option value="hora" ${saved.payUnit === 'hora' ? 'selected' : ''}>€ por hora</option><option value="mes" ${saved.payUnit === 'mes' ? 'selected' : ''}>€ por mes</option></select></label></div>
    <label class="check"><input type="checkbox" name="flexible" ${saved.flexible ? 'checked' : ''}/> Hay flexibilidad de horario</label>
    <label class="field"><span class="lbl">Notas</span><textarea class="input" name="notes">${esc(saved.notes)}</textarea></label>
  </form>${results}`;
  return { title: 'Relación estable', body, actionBar: `<div class="sum"><span class="small muted">Resumen</span><span class="t" id="weeklyBar">${mins / 60} h/semana</span></div><div class="btns"><a class="btn primary" href="/continuidad?buscar=1">Buscar perfiles abiertos</a></div>` };
});
function readStable() {
  const f = document.getElementById('stableForm'); const fd = new FormData(f);
  const prev = store.sget('ch.stable') || { days: {} };
  const days = {};
  for (const wd of fd.getAll('day')) { const s = fd.get(`s_${wd}`), e = fd.get(`e_${wd}`); days[wd] = s ? { start: Number(s), end: Number(e) } : prev.days?.[wd] || { start: 540, end: 780 }; }
  return { zoneId: fd.get('zoneId'), startDate: fd.get('startDate'), days, tasks: fd.getAll('tasks').length ? fd.getAll('tasks') : ['habitual'], durationMonths: Number(fd.get('durationMonths')), payCents: Math.round(Number(fd.get('pay')) * 100), payUnit: fd.get('payUnit'), flexible: !!fd.get('flexible'), notes: fd.get('notes') };
}
act('stableLive', () => { const s = readStable(); store.sset('ch.stable', s); rerender(); });
act('sendStable', async (el) => {
  if (!S.me) { store.sset('ch.after', loc().pathname + loc().search); return navigate(`/acceso?motivo=${encodeURIComponent('Entra para enviar tu propuesta de condiciones')}`); }
  const terms = store.sget('ch.stable') || readStable();
  try { const r = await api('/continuity', { method: 'POST', body: { profileId: el.dataset.id, terms } }); navigate(`/continuidad/${r.continuity.id}`); }
  catch (e) { toast(e.message); }
});
route('/continuidad/:id', async ({ params, query }) => {
  const { continuity: c } = await api(`/continuity/${params.id}`);
  const v = c.versions.at(-1);
  const prev = c.versions.at(-2);
  const t = v.terms;
  const other = c.role === 'client' ? c.profile.displayName : c.clientName;
  const iAgreed = c.agreements[c.role] === c.current;
  const theyAgreed = c.agreements[c.role === 'client' ? 'pro' : 'client'] === c.current;
  const dayRow = ([wd, x]) => { const p = prev?.terms.days[wd]; const changed = p && (p.start !== x.start || p.end !== x.end); return `<tr><td>${cap(dayNameByIdx(Number(wd)))}</td><td class="r">${changed ? `<s class="muted">${fmtTime(p.start)}–${fmtTime(p.end)}</s> ` : ''}<b>${fmtTime(x.start)}–${fmtTime(x.end)}</b></td></tr>`; };
  const editing = !!query.editar && c.status !== 'pendiente_formalizacion';
  const opts = (sel) => { let o = ''; for (let tt = 6 * 60; tt <= 22 * 60; tt += 30) o += `<option value="${tt}" ${tt === sel ? 'selected' : ''}>${fmtTime(tt)}</option>`; return o; };
  const body = `<div class="pad section">
    ${c.status === 'pendiente_formalizacion' ? `<div class="note ok">${icon('checkCircle')}<div><b>Acuerdo preliminar aceptado por ambas partes.</b> Estado: <b>Pendiente de formalización</b>. No se ha firmado ningún contrato ni se ha cobrado nada.</div></div><div class="card flat section"><p class="bold">Antes de una contratación formal hay que definir</p><ul class="small" style="padding-left:20px;margin:6px 0 0"><li>País y normativa aplicable</li><li>Modelo de relación y partes responsables</li><li>Proceso validado de documentación, firma y trámites</li></ul><p class="xs muted" style="margin-top:6px">Requiere revisión especializada. Pendiente en esta demo.</p></div>` : ''}
    <div class="card section"><div class="row between"><p class="h3">Propuesta de condiciones</p><span class="chip">v${v.v}</span></div><p class="small muted">Con ${esc(other)} · ${esc(c.ref)}</p>
      ${editing ? `<form data-submit="contVersion" data-id="${c.id}"><table class="table small" style="margin-top:8px">${Object.entries(t.days).map(([wd, x]) => `<tr><td>${cap(dayNameByIdx(Number(wd)))}</td><td class="r"><select class="input" style="width:90px;min-height:40px;padding:4px" name="s_${wd}">${opts(x.start)}</select> – <select class="input" style="width:90px;min-height:40px;padding:4px" name="e_${wd}">${opts(x.end)}</select></td></tr>`).join('')}</table><label class="field"><span class="lbl">Remuneración (${t.payUnit === 'mes' ? '€/mes' : '€/hora'})</span><input class="input num" type="number" step="0.5" name="pay" value="${t.payCents / 100}"/></label><label class="field"><span class="lbl">Comentario de la nueva versión</span><input class="input" name="comment" placeholder="Ej.: el viernes termino a las 12:00"/></label><button class="btn primary block" style="margin-top:12px">Guardar nueva versión</button></form>` : `
      <table class="table small" style="margin-top:8px"><tr><td>Incorporación</td><td class="r">${esc(fmtDateLong(t.startDate))}</td></tr>${Object.entries(t.days).map(dayRow).join('')}<tr class="total"><td>Horas semanales</td><td class="r">${prev && prev.weeklyMinutes !== v.weeklyMinutes ? `<s class="muted">${prev.weeklyMinutes / 60} h</s> ` : ''}${v.weeklyMinutes / 60} h</td></tr><tr><td>Tareas</td><td class="r" style="white-space:normal">${esc(t.tasks.map((x) => taskById(x)?.name).join(', '))}</td></tr><tr><td>Duración prevista</td><td class="r">${t.durationMonths ? `${t.durationMonths} meses` : 'Indefinida'}</td></tr><tr><td>Remuneración propuesta</td><td class="r">${money(t.payCents)} por ${t.payUnit}</td></tr><tr><td>Flexibilidad</td><td class="r">${t.flexible ? 'Sí' : 'No'}</td></tr></table>${t.notes ? `<p class="small">${esc(t.notes)}</p>` : ''}${v.comment ? `<p class="small muted">«${esc(v.comment)}»</p>` : ''}`}
      <p class="small" style="margin-top:8px">${iAgreed ? '<span class="badge-ok">Has dado tu acuerdo a esta versión</span>' : '<span class="muted">Aún no has dado tu acuerdo</span>'} · ${theyAgreed ? `<span class="badge-ok">${esc(other)} está de acuerdo</span>` : `<span class="muted">${esc(other)} aún no</span>`}</p></div>
    ${c.status !== 'pendiente_formalizacion' && !editing ? `<div class="stack section">${!iAgreed ? `<button class="btn primary block" data-act="contAgree" data-id="${c.id}" data-v="${c.current}">De acuerdo con la propuesta</button>` : ''}<button class="btn secondary block" data-act="contPoint" data-id="${c.id}">Quiero revisar un punto</button><a class="btn ghost block" href="?editar=1">Modificar condiciones (nueva versión)</a></div>` : ''}
    <div class="row section"><a class="btn soft grow" href="/mensajes/${c.conversationId}">${icon('chat')} Volver a la conversación</a><a class="btn soft grow" href="${fileUrl(`/continuity/${c.id}/summary`)}" data-native="1" download>${icon('download')} Resumen (Borrador)</a></div>
    ${c.comments.length ? `<div class="section"><h2 class="h3">Comentarios</h2>${c.comments.map((x) => `<div class="card flat" style="margin-top:6px"><p class="xs muted">${x.by === 'client' ? esc(c.clientName) : esc(c.profile.firstName)} · v${x.v} · ${esc(fmtStamp(x.at))}</p>${x.point ? `<p class="small bold">${esc(x.point)}</p>` : ''}<p class="small">${esc(x.text)}</p></div>`).join('')}</div>` : ''}
    <div class="section"><h2 class="h3">Historial</h2><ul class="timeline" style="margin-top:8px">${c.history.map((h) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc({ en_revision: 'Propuesta enviada', nueva_version: 'Nueva versión', revisar_punto: 'Revisar un punto', de_acuerdo: 'De acuerdo', pendiente_formalizacion: 'Pendiente de formalización' }[h.status] || h.status)}</b><p class="xs muted">${esc(fmtStamp(h.at))} · ${esc(h.by === 'client' ? c.clientName : h.by === 'pro' ? c.profile.firstName : h.by)}${h.note ? ` · ${esc(h.note)}` : ''}</p></div></li>`).join('')}</ul></div>
    <p class="xs muted section">El acuerdo preliminar, la reserva de visitas y la formalización contractual son procesos separados.</p></div>`;
  return { title: 'Relación estable', body, backTo: c.role === 'pro' ? '/profesional/solicitudes' : '/reservas' };
});
act('contAgree', async (el) => { try { await api(`/continuity/${el.dataset.id}/agree`, { method: 'POST', body: { version: Number(el.dataset.v) } }); toast('Has dado tu acuerdo'); } catch (e) { toast(e.message); } rerender(); });
act('contPoint', (el) => {
  const p = panel(`<h2>Quiero revisar un punto</h2><form><label class="field"><span class="lbl">¿Qué punto?</span><select class="input" name="point"><option>Horario</option><option>Tareas</option><option>Remuneración</option><option>Fecha de incorporación</option><option>Otro</option></select></label><label class="field"><span class="lbl">Comentario</span><textarea class="input" name="text" required></textarea></label><button class="btn primary block" style="margin-top:12px">Enviar comentario</button></form>`, { label: 'Revisar un punto' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); await api(`/continuity/${el.dataset.id}/comment`, { method: 'POST', body: { point: fd.get('point'), text: fd.get('text') } }); p.close(); rerender(); };
});
act('contVersion', async (f, data) => {
  const { continuity: c } = await api(`/continuity/${f.dataset.id}`);
  const t = { ...c.versions.at(-1).terms };
  const fd = new FormData(f);
  t.days = Object.fromEntries(Object.keys(t.days).map((wd) => [wd, { start: Number(fd.get(`s_${wd}`)), end: Number(fd.get(`e_${wd}`)) }]));
  t.payCents = Math.round(Number(data.pay) * 100);
  try { await api(`/continuity/${f.dataset.id}/versions`, { method: 'POST', body: { terms: t, comment: data.comment } }); navigate(`/continuidad/${f.dataset.id}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
