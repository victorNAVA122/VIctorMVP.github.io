// app.js
// Toda la lógica de la interfaz y la conexión en tiempo real con Firestore.
// Usa la variable "firebaseConfig" definida en firebase-config.js.
// El modo administrador usa Firebase Authentication (correo/contraseña).

// Espacios iniciales: solo se usan una vez, para "sembrar" la base de datos
// la primerísima vez que alguien abre la web con la colección vacía.
// Después de eso, los espacios viven en Firestore (colección "espacios")
// y el administrador puede agregar o quitar más desde la web.
const SEED_SPACES = [
  {id:'a101', nombre:'Aula 101', tipo:'Aula', capacidad:40},
  {id:'a205', nombre:'Aula 205', tipo:'Aula', capacidad:35},
  {id:'cf', nombre:'Cancha de Fútbol', tipo:'Cancha', capacidad:22},
  {id:'cv', nombre:'Cancha de Vóley', tipo:'Cancha', capacidad:12},
  {id:'sra', nombre:'Sala de Reuniones A', tipo:'Sala', capacidad:10},
  {id:'srb', nombre:'Sala de Reuniones B', tipo:'Sala', capacidad:8},
];
const HOURS = [];
for (let h = 7; h < 21; h++) HOURS.push(h);

let db = null;
let auth = null;
let unsubscribeReservas = null;
let unsubscribeSpaces = null;
let reservasDelDia = [];
let ALL_RESERVAS = [];
let unsubscribeAllReservas = null;
let SPACES = [];
let seeded = false;
let currentSpace = null;
let currentDate = todayISO();
let selStart = null, selEnd = null;
let isAdmin = false;

function todayISO(){ return new Date().toISOString().slice(0,10); }
function pad(n){ return String(n).padStart(2,'0'); }
function escapeHtml(str){ const d=document.createElement('div'); d.textContent=str; return d.innerHTML; }

// ---------- Conexión a Firebase ----------
function initFirebase(){
  const isConfigured = !Object.values(firebaseConfig).some(v => String(v).startsWith('PEGA_AQUI'));
  if(!isConfigured){
    document.getElementById('setupWarning').style.display = 'block';
    document.getElementById('connStatus').textContent = 'Sin conectar';
    document.getElementById('connStatus').className = 'conn-status err';
    return false;
  }
  try{
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    auth = firebase.auth();
    document.getElementById('connStatus').textContent = 'Conectado';
    document.getElementById('connStatus').className = 'conn-status ok';
    return true;
  }catch(e){
    document.getElementById('connStatus').textContent = 'Error de conexión';
    document.getElementById('connStatus').className = 'conn-status err';
    console.error(e);
    return false;
  }
}

// ---------- Título split-flap ----------
function buildFlapTitle(){
  const text = "VICTOR MVP";
  const el = document.getElementById('flapTitle');
  el.innerHTML = '';
  let flapIndex = 0;
  text.split('').forEach((ch)=>{
    if(ch === ' '){
      const spacer = document.createElement('span');
      spacer.className = 'flap-space';
      el.appendChild(spacer);
      return;
    }
    const span = document.createElement('span');
    span.className = 'flap';
    span.textContent = ch;
    span.style.animationDelay = (flapIndex*0.05)+'s';
    el.appendChild(span);
    flapIndex++;
  });
}

// ---------- Modo administrador (Firebase Authentication) ----------
function initAdmin(){
  document.getElementById('adminToggle').onclick = ()=>{
    if(isAdmin) return; // ya está adentro, usa "Salir"
    const panel = document.getElementById('adminLoginPanel');
    panel.style.display = panel.style.display==='none' ? 'block' : 'none';
  };
  document.getElementById('loginBtn').onclick = iniciarSesionAdmin;
  document.getElementById('adminLogoutBtn').onclick = ()=>{ auth.signOut(); };
  document.getElementById('addSpaceBtn').onclick = agregarEspacio;
  document.getElementById('deleteAllBtn').onclick = eliminarTodasReservas;
}
async function iniciarSesionAdmin(){
  const email = document.getElementById('loginEmail').value.trim();
  const pass = document.getElementById('loginPass').value;
  const errEl = document.getElementById('loginErrorMsg');
  errEl.classList.remove('show');
  if(!email || !pass){
    errEl.textContent = 'Escribe correo y contraseña.';
    errEl.classList.add('show');
    return;
  }
  try{
    await auth.signInWithEmailAndPassword(email, pass);
    document.getElementById('loginPass').value = '';
  }catch(e){
    errEl.textContent = 'No se pudo entrar: correo o contraseña incorrectos.';
    errEl.classList.add('show');
  }
}
function watchAuthState(){
  auth.onAuthStateChanged(user=>{
    isAdmin = !!user;
    document.getElementById('adminEmail').textContent = user ? user.email : '';
    updateAdminUI();
  });
}
function updateAdminUI(){
  const toggle = document.getElementById('adminToggle');
  const loginPanel = document.getElementById('adminLoginPanel');
  const panel = document.getElementById('adminPanel');
  toggle.textContent = isAdmin ? '🔑 Administrador' : '🔑 Modo administrador';
  toggle.classList.toggle('on', isAdmin);
  loginPanel.style.display = isAdmin ? 'none' : (loginPanel.style.display==='block' ? 'block' : 'none');
  panel.style.display = isAdmin ? 'block' : 'none';
  buildTabs();
  renderList();
}

// ---------- Espacios (dinámicos, en Firestore) ----------
function listenToSpaces(){
  if(!db) return;
  if(unsubscribeSpaces) unsubscribeSpaces();
  unsubscribeSpaces = db.collection('espacios').orderBy('creadoEn','asc').onSnapshot(async snapshot=>{
    if(snapshot.empty && !seeded){
      seeded = true;
      await sembrarEspacios();
      return; // el propio snapshot se volverá a disparar con los datos sembrados
    }
    SPACES = snapshot.docs.map(doc=>({ id: doc.id, ...doc.data() }));
    if(SPACES.length===0){
      renderResumen();
      renderSpaceBlocks();
      return;
    }
    if(!currentSpace || !SPACES.find(s=>s.id===currentSpace)){
      currentSpace = SPACES[0].id;
    }
    buildTabs();
    listenToDay();
    renderResumen();
    renderSpaceBlocks();
  }, err=>{
    console.error(err);
  });
}
async function sembrarEspacios(){
  try{
    const batch = db.batch();
    SEED_SPACES.forEach(sp=>{
      const ref = db.collection('espacios').doc(sp.id);
      batch.set(ref, {
        nombre: sp.nombre, tipo: sp.tipo, capacidad: sp.capacidad,
        creadoEn: firebase.firestore.FieldValue.serverTimestamp()
      });
    });
    await batch.commit();
  }catch(e){ console.error('No se pudo sembrar espacios iniciales:', e); }
}
async function agregarEspacio(){
  const nombre = document.getElementById('newSpaceName').value.trim();
  const tipo = document.getElementById('newSpaceType').value.trim();
  const capRaw = document.getElementById('newSpaceCap').value;
  const capacidad = parseInt(capRaw, 10);
  const errEl = document.getElementById('spaceErrorMsg');
  errEl.classList.remove('show');
  if(!nombre || !tipo || !capRaw || isNaN(capacidad) || capacidad<1){
    errEl.textContent = 'Completa nombre, tipo y una capacidad válida.';
    errEl.classList.add('show');
    return;
  }
  try{
    await db.collection('espacios').add({
      nombre, tipo, capacidad,
      creadoEn: firebase.firestore.FieldValue.serverTimestamp()
    });
    document.getElementById('newSpaceName').value = '';
    document.getElementById('newSpaceType').value = '';
    document.getElementById('newSpaceCap').value = '';
  }catch(e){
    errEl.textContent = 'No se pudo agregar: ' + e.message;
    errEl.classList.add('show');
  }
}
async function eliminarEspacio(id, nombre){
  if(!confirm(`¿Eliminar el espacio "${nombre}"? También se borrarán sus reservas.`)) return;
  try{
    const snap = await db.collection('reservas').where('espacioId','==',id).get();
    const batch = db.batch();
    snap.docs.forEach(d=>batch.delete(d.ref));
    batch.delete(db.collection('espacios').doc(id));
    await batch.commit();
  }catch(e){
    alert('No se pudo eliminar el espacio: ' + e.message);
  }
}

// ---------- Pestañas ----------
function buildTabs(){
  const wrap = document.getElementById('spaceTabs');
  wrap.innerHTML = '';
  SPACES.forEach(sp=>{
    const tabWrap = document.createElement('div');
    tabWrap.className = 'space-tab-wrap';
    const b = document.createElement('button');
    b.className = 'space-tab' + (sp.id===currentSpace ? ' active':'');
    b.textContent = sp.nombre;
    b.onclick = ()=>{ currentSpace = sp.id; clearSelection(); listenToDay(); buildTabs(); };
    tabWrap.appendChild(b);
    if(isAdmin){
      const del = document.createElement('button');
      del.className = 'space-tab-del';
      del.textContent = '×';
      del.title = 'Eliminar espacio';
      del.onclick = (e)=>{ e.stopPropagation(); eliminarEspacio(sp.id, sp.nombre); };
      tabWrap.appendChild(del);
    }
    wrap.appendChild(tabWrap);
  });
  const sp = SPACES.find(s=>s.id===currentSpace);
  document.getElementById('spaceMeta').textContent = sp
    ? `${sp.tipo} · capacidad ${sp.capacidad} personas · horario 07:00–21:00`
    : 'Todavía no hay espacios. Agrega uno desde el modo administrador.';
}

function findReservationAt(hour){
  // "rechazada" no bloquea el horario: el espacio vuelve a quedar libre.
  return reservasDelDia.find(r => hour>=r.horaInicio && hour<r.horaFin && r.estado!=='rechazada');
}
function isPast(date, hour){
  const now = new Date();
  const slotDate = new Date(date+'T00:00:00');
  const today = new Date(now.toISOString().slice(0,10)+'T00:00:00');
  if(slotDate < today) return true;
  if(slotDate.getTime() === today.getTime()) return hour <= now.getHours();
  return false;
}

// ---------- Selección ----------
function clearSelection(){
  selStart = null; selEnd = null;
  document.getElementById('reserveBar').classList.remove('show');
  document.getElementById('errorMsg').classList.remove('show');
}
function handleSlotClick(hour){
  if(isPast(currentDate, hour) || findReservationAt(hour)) return;
  if(selStart===null){
    selStart = hour; selEnd = hour;
  } else {
    const lo = Math.min(selStart, hour);
    const hi = Math.max(selStart, hour);
    for(let h=lo; h<=hi; h++){
      if(findReservationAt(h) || isPast(currentDate,h)){
        showError('Esa franja incluye horas ya ocupadas o pasadas. Elige otro rango.');
        selStart = hour; selEnd = hour;
        renderBoard();
        return;
      }
    }
    selStart = lo; selEnd = hi;
  }
  renderBoard();
  updateReserveBar();
}
function showError(msg){
  const e = document.getElementById('errorMsg');
  e.textContent = msg;
  e.classList.add('show');
}
function updateReserveBar(){
  const bar = document.getElementById('reserveBar');
  if(selStart===null){ bar.classList.remove('show'); return; }
  bar.classList.add('show');
  document.getElementById('errorMsg').classList.remove('show');
  document.getElementById('rangeLabel').textContent = `${pad(selStart)}:00 – ${pad(selEnd+1)}:00`;
}

// ---------- Render ----------
function makeFlapTime(hour){
  const wrap = document.createElement('div');
  wrap.className = 'flap-time';
  pad(hour).split('').forEach(d=>{
    const s = document.createElement('span');
    s.className='digit'; s.textContent=d;
    wrap.appendChild(s);
  });
  const colon = document.createElement('span');
  colon.className='colon'; colon.textContent=':';
  wrap.appendChild(colon);
  ['0','0'].forEach(d=>{
    const s = document.createElement('span');
    s.className='digit'; s.textContent=d;
    wrap.appendChild(s);
  });
  return wrap;
}

function renderBoard(){
  const board = document.getElementById('board');
  board.innerHTML = '';
  HOURS.forEach((hour, idx)=>{
    const reservation = findReservationAt(hour);
    const pending = reservation && reservation.estado==='pendiente';
    const past = isPast(currentDate, hour);
    const isSelected = selStart!==null && hour>=selStart && hour<=selEnd;

    let stateClass = 'free';
    if(reservation) stateClass = pending ? 'pending' : 'occupied';
    else if(isSelected) stateClass = 'selected';

    const row = document.createElement('div');
    row.className = 'slot ' + stateClass + (past && !reservation ? ' past':'');
    row.style.animationDelay = (idx*0.025)+'s';
    row.appendChild(makeFlapTime(hour));

    const statusWrap = document.createElement('div');
    statusWrap.className = 'slot-status';
    if(reservation){
      const etiqueta = pending ? 'Pendiente de aprobación' : 'Ocupado';
      statusWrap.innerHTML = `${etiqueta} <span class="who">— ${escapeHtml(reservation.motivo || 'Reserva')} (${escapeHtml(reservation.nombre)})</span>`;
    } else if(isSelected){
      statusWrap.textContent = 'Seleccionado para reservar';
    } else if(past){
      statusWrap.textContent = 'Horario pasado';
    } else {
      statusWrap.textContent = 'Libre';
    }
    row.appendChild(statusWrap);

    const tag = document.createElement('span');
    tag.className = 'tag ' + stateClass;
    tag.textContent = reservation ? (pending ? 'Pend.' : 'Ocupado') : (isSelected ? 'Sel.' : 'Libre');
    row.appendChild(tag);

    if(!reservation && !past){
      row.onclick = ()=>handleSlotClick(hour);
    }
    board.appendChild(row);
  });
}

const ESTADO_LABEL = { pendiente:'Pendiente', aprobada:'Aprobada', rechazada:'Rechazada' };

function renderList(){
  const list = document.getElementById('resList');
  document.getElementById('listDateLabel').textContent = formatDateLabel(currentDate);
  list.innerHTML = '';
  if(reservasDelDia.length===0){
    const p = document.createElement('p');
    p.className='empty';
    p.textContent = 'Sin reservas todavía para este espacio en esta fecha.';
    list.appendChild(p);
    return;
  }
  reservasDelDia.slice().sort((a,b)=>a.horaInicio-b.horaInicio).forEach((r, idx)=>{
    const estado = r.estado || 'pendiente';
    const row = document.createElement('div');
    row.className = 'res-item' + (estado==='rechazada' ? ' rejected' : '');
    row.style.animationDelay = (idx*0.04)+'s';

    const info = document.createElement('div');
    info.className = 'info';
    info.innerHTML = `<span class="t">${pad(r.horaInicio)}:00–${pad(r.horaFin)}:00</span> <span class="m">${escapeHtml(r.motivo||'Reserva')} · ${escapeHtml(r.nombre)}</span> <span class="tag ${estado==='aprobada'?'occupied':estado==='pendiente'?'pending':'rejected'}">${ESTADO_LABEL[estado]}</span>`;
    row.appendChild(info);

    const actions = document.createElement('div');
    actions.className = 'actions';

    if(isAdmin){
      if(estado==='pendiente'){
        const ok = document.createElement('button');
        ok.className = 'btn btn-accept'; ok.textContent = '✅ Aceptar';
        ok.onclick = ()=>cambiarEstado(r.id, 'aprobada');
        actions.appendChild(ok);
        const no = document.createElement('button');
        no.className = 'btn btn-reject'; no.textContent = '❌ Rechazar';
        no.onclick = ()=>cambiarEstado(r.id, 'rechazada');
        actions.appendChild(no);
      } else if(estado==='aprobada'){
        const no = document.createElement('button');
        no.className = 'btn btn-reject'; no.textContent = '❌ Rechazar';
        no.onclick = ()=>cambiarEstado(r.id, 'rechazada');
        actions.appendChild(no);
      }
      const del = document.createElement('button');
      del.className = 'btn btn-cancel'; del.textContent = '🗑 Eliminar';
      del.onclick = ()=>eliminarReserva(r.id);
      actions.appendChild(del);
    } else if(estado!=='rechazada'){
      const btn = document.createElement('button');
      btn.className = 'btn btn-cancel';
      btn.textContent = 'Cancelar';
      btn.onclick = ()=>cancelarClick(r.id, r.nombre);
      actions.appendChild(btn);
    }
    row.appendChild(actions);
    list.appendChild(row);
  });
}

function formatDateLabel(iso){
  const d = new Date(iso+'T00:00:00');
  return d.toLocaleDateString('es-ES', {weekday:'long', day:'numeric', month:'long'});
}

// ---------- Firestore: escuchar cambios en vivo ----------
function listenToDay(){
  if(!db || !currentSpace) return;
  if(unsubscribeReservas) unsubscribeReservas();

  unsubscribeReservas = db.collection('reservas')
    .where('espacioId', '==', currentSpace)
    .where('fecha', '==', currentDate)
    .onSnapshot(snapshot=>{
      reservasDelDia = snapshot.docs.map(doc=>({ id: doc.id, ...doc.data() }));
      renderBoard();
      renderList();
    }, err=>{
      console.error(err);
      showError('No se pudo leer la base de datos. Revisa la configuración de Firebase.');
    });
}

// ---------- Acciones sobre reservas ----------
async function cancelarClick(id, nombreReserva){
  const nombre = prompt(`Para cancelar, escribe el nombre con el que se reservó ("${nombreReserva}"):`);
  if(nombre===null) return;
  if(nombre.trim().toLowerCase() !== nombreReserva.trim().toLowerCase()){
    alert('El nombre no coincide con el de la reserva. No se canceló.');
    return;
  }
  try{
    await db.collection('reservas').doc(id).delete();
  }catch(e){
    alert('No se pudo cancelar: ' + e.message);
  }
}

async function cambiarEstado(id, nuevoEstado){
  try{
    await db.collection('reservas').doc(id).update({ estado: nuevoEstado });
  }catch(e){
    alert('No se pudo actualizar la reserva: ' + e.message);
  }
}

async function eliminarReserva(id){
  if(!confirm('¿Eliminar esta reserva? Esta acción no se puede deshacer.')) return;
  try{
    await db.collection('reservas').doc(id).delete();
  }catch(e){
    alert('No se pudo eliminar: ' + e.message);
  }
}

async function eliminarTodasReservas(){
  const conf = prompt('Esto borrará TODAS las reservas de TODOS los espacios y fechas.\nEscribe ELIMINAR para confirmar:');
  if(conf !== 'ELIMINAR'){ if(conf!==null) alert('No se escribió "ELIMINAR" exactamente. Cancelado.'); return; }
  try{
    const snap = await db.collection('reservas').get();
    const docs = snap.docs;
    // Firestore permite máximo 500 operaciones por lote.
    for(let i=0; i<docs.length; i+=450){
      const batch = db.batch();
      docs.slice(i, i+450).forEach(d=>batch.delete(d.ref));
      await batch.commit();
    }
    alert('Se eliminaron todas las reservas.');
  }catch(e){
    alert('No se pudo completar el borrado: ' + e.message);
  }
}

async function confirmarReserva(){
  const nombre = document.getElementById('nameInput').value.trim();
  const motivo = document.getElementById('reasonInput').value.trim();
  if(!db){ showError('Todavía no conectaste tu base de datos de Firebase.'); return; }
  if(!currentSpace){ showError('Todavía no hay espacios disponibles para reservar.'); return; }
  if(!nombre){ showError('Escribe tu nombre para poder reservar.'); return; }
  if(selStart===null){ showError('Selecciona primero una franja horaria.'); return; }

  const confirmBtn = document.getElementById('confirmBtn');
  confirmBtn.disabled = true;

  try{
    // Vuelve a leer los datos más recientes justo antes de guardar,
    // para reducir el riesgo de que dos personas reserven a la vez.
    const snap = await db.collection('reservas')
      .where('espacioId','==',currentSpace)
      .where('fecha','==',currentDate)
      .get();
    const actuales = snap.docs.map(d=>d.data()).filter(r=>r.estado!=='rechazada');
    const hayChoque = actuales.some(r => selStart < r.horaFin && r.horaInicio < (selEnd+1));
    if(hayChoque){
      showError('Justo se ocupó parte de esa franja. Elige otro horario.');
      confirmBtn.disabled = false;
      return;
    }

    await db.collection('reservas').add({
      espacioId: currentSpace,
      fecha: currentDate,
      horaInicio: selStart,
      horaFin: selEnd+1,
      nombre, motivo,
      estado: 'pendiente',
      creadoEn: firebase.firestore.FieldValue.serverTimestamp()
    });
    clearSelection();
  }catch(e){
    showError('No se pudo guardar: ' + e.message);
  }finally{
    confirmBtn.disabled = false;
  }
}

// ---------- Resumen general y bloques por espacio ----------
function listenToAllReservas(){
  if(!db) return;
  if(unsubscribeAllReservas) unsubscribeAllReservas();
  unsubscribeAllReservas = db.collection('reservas').onSnapshot(snapshot=>{
    ALL_RESERVAS = snapshot.docs.map(doc=>({ id: doc.id, ...doc.data() }));
    renderResumen();
    renderSpaceBlocks();
  }, err=>{
    console.error(err);
  });
}

function renderResumen(){
  const grid = document.getElementById('statsGrid');
  if(!grid) return;

  const activas = ALL_RESERVAS.filter(r=>r.estado!=='rechazada');
  const pendientes = ALL_RESERVAS.filter(r=>r.estado==='pendiente').length;
  const hoy = todayISO();
  const reservasHoy = activas.filter(r=>r.fecha===hoy).length;

  const items = [
    {icon:'🗂️', value:SPACES.length, label:'Espacios'},
    {icon:'📌', value:activas.length, label:'Reservas activas'},
    {icon:'⏳', value:pendientes, label:'Por aprobar'},
    {icon:'📅', value:reservasHoy, label:'Reservas de hoy'},
  ];

  grid.innerHTML = '';
  items.forEach((it, i)=>{
    const card = document.createElement('div');
    card.className = 'stat-card';
    card.style.animationDelay = (i*0.05)+'s';
    card.innerHTML = `
      <div class="stat-icon">${it.icon}</div>
      <div class="stat-value">${it.value}</div>
      <div class="stat-label">${escapeHtml(it.label)}</div>
    `;
    grid.appendChild(card);
  });
}

function renderSpaceBlocks(){
  const wrap = document.getElementById('spaceBlocks');
  if(!wrap) return;
  wrap.innerHTML = '';

  if(SPACES.length===0){
    wrap.innerHTML = '<p class="empty">Todavía no hay espacios. Agrega uno desde el modo administrador.</p>';
    return;
  }

  SPACES.forEach((sp, i)=>{
    const reservasEspacio = ALL_RESERVAS.filter(r=>r.espacioId===sp.id && r.estado!=='rechazada');
    const pendientes = reservasEspacio.filter(r=>r.estado==='pendiente').length;

    const block = document.createElement('button');
    block.type = 'button';
    block.className = 'space-block' + (sp.id===currentSpace ? ' active' : '');
    block.style.animationDelay = (i*0.04)+'s';
    block.innerHTML = `
      <div class="space-block-head">
        <span class="tag-tipo">${escapeHtml(sp.tipo || 'Espacio')}</span>
        <span class="space-block-cap">👥 ${sp.capacidad ?? '—'}</span>
      </div>
      <h4 class="space-block-name">${escapeHtml(sp.nombre)}</h4>
      <div class="space-block-stats">
        <span class="sb-count">${reservasEspacio.length}</span>
        <span>reserva${reservasEspacio.length===1 ? '' : 's'}</span>
        ${pendientes>0 ? `<span class="sb-pending">· ${pendientes} pendiente${pendientes===1?'':'s'}</span>` : ''}
      </div>
    `;
    block.onclick = ()=>{
      currentSpace = sp.id;
      clearSelection();
      listenToDay();
      buildTabs();
      renderSpaceBlocks();
      const target = document.getElementById('disponibilidad');
      if(target) target.scrollIntoView({behavior:'smooth', block:'start'});
    };
    wrap.appendChild(block);
  });
}

// ---------- Barra de navegación ----------
function initSideNav(){
  const nav = document.getElementById('sideNav');
  if(!nav) return;

  const linkItems = Array.from(nav.querySelectorAll('.nav-item[data-target]'));
  const sections = linkItems
    .map(btn => document.getElementById(btn.dataset.target))
    .filter(Boolean);

  function setActive(id){
    linkItems.forEach(btn => btn.classList.toggle('active', btn.dataset.target === id));
  }

  linkItems.forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const target = document.getElementById(btn.dataset.target);
      if(target){
        target.scrollIntoView({behavior:'smooth', block:'start'});
        setActive(btn.dataset.target);
      }
    });
  });

  // Botón de administrador: sube al inicio y abre/cierra el panel de admin
  const navAdmin = document.getElementById('navAdmin');
  if(navAdmin){
    navAdmin.addEventListener('click', ()=>{
      const inicio = document.getElementById('inicio');
      if(inicio) inicio.scrollIntoView({behavior:'smooth', block:'start'});
      const toggle = document.getElementById('adminToggle');
      if(toggle) toggle.click();
      linkItems.forEach(b=>b.classList.remove('active'));
      navAdmin.classList.add('active');
    });
  }

  if('IntersectionObserver' in window && sections.length){
    const observer = new IntersectionObserver((entries)=>{
      entries.forEach(entry=>{
        if(entry.isIntersecting){
          setActive(entry.target.id);
        }
      });
    }, { rootMargin:'-45% 0px -50% 0px', threshold:0 });

    sections.forEach(sec => observer.observe(sec));
  }else{
    setActive('inicio');
  }
}

// ---------- Init ----------
function init(){
  buildFlapTitle();
  const dateInput = document.getElementById('datePick');
  dateInput.value = currentDate;
  dateInput.min = todayISO();
  dateInput.onchange = ()=>{ currentDate = dateInput.value || todayISO(); clearSelection(); listenToDay(); };

  document.getElementById('confirmBtn').onclick = confirmarReserva;
  document.getElementById('cancelSelBtn').onclick = ()=>{ clearSelection(); renderBoard(); };

  initAdmin();
  initSideNav();
  buildTabs();
  renderBoard();
  renderList();
  renderResumen();
  renderSpaceBlocks();

  if(initFirebase()){
    watchAuthState();
    listenToSpaces();
    listenToAllReservas();
  }
}

init();
