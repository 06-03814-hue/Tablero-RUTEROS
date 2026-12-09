/* Tablero de producción RUTEROS · versión de solo lectura
   Los datos se leen de tareas.json (ruta relativa, compatible con GitHub Pages). */
(function(){
'use strict';
var supabaseClient=window.supabase.createClient(window.OWL_SUPABASE_URL,window.OWL_SUPABASE_ANON_KEY);
var session=null,currentUser=null,currentMember=null,isAdmin=false;
var STATUS_TO_UI={pending:'pendiente',in_progress:'en-proceso',blocked:'bloqueada',completed:'terminada'};
var STATUS_TO_DB={'pendiente':'pending','en-proceso':'in_progress','bloqueada':'blocked','terminada':'completed'};
var PRIORITY_TO_UI={low:'baja',medium:'media',high:'alta'};
var PRIORITY_TO_DB={'baja':'low','media':'medium','alta':'high'};
var ESTADOS=[['pendiente','Pendiente'],['en-proceso','En proceso'],['bloqueada','Bloqueada'],['terminada','Terminada']];
var CATS=['programación','modelado 3D','ilustración','diseño','audio','documentación','producción'];
var PRIS=['baja','media','alta'];
var EST_IDS=ESTADOS.map(function(e){return e[0]});

var tasks = [], equipo = [], meta = { actualizado: '', lastModified: '' }, loaded = false;
var filters = { resp: '', cat: '', pri: '', est: '' };

/* ---- Utilidades ---- */
function $(id){return document.getElementById(id)}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function lab(v){var r=ESTADOS.filter(function(e){return e[0]===v})[0];return r?r[1]:v}
function cap(s){return s.charAt(0).toUpperCase()+s.slice(1)}
function pad(n){return String(n).padStart(2,'0')}
function todayStr(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())}
function dayNum(s){var p=s.split('-');return Math.round(Date.UTC(+p[0],+p[1]-1,+p[2])/86400000)}
function daysLate(t){if(!t.fecha||t.estado==='terminada')return 0;var d=dayNum(todayStr())-dayNum(t.fecha);return d>0?d:0}
function isLate(t){return daysLate(t)>0}
function fmtDate(s){if(!s)return 'Sin fecha';var p=s.split('-');return p[2]+'/'+p[1]+'/'+p[0]}
function toast(msg){var t=$('toast');t.textContent=msg;t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(function(){t.hidden=true},2600)}
var MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function fmtUpdated(s){
  if(!s)return '';
  var m=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if(!m)return s;
  var out=(+m[3])+' de '+MESES[+m[2]-1]+' de '+m[1];
  if(m[4])out+=', '+m[4]+':'+m[5];
  return out;
}

/* ---- Carga y validación de tareas.json ---- */
function validar(data){
  var problemas=[];
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('El archivo debe ser un objeto con las claves «equipo» y «tareas».');
  if(!Array.isArray(data.equipo))throw new Error('Falta la lista «equipo» en tareas.json.');
  if(!Array.isArray(data.tareas))throw new Error('Falta la lista «tareas» en tareas.json.');
  var eq=[];
  data.equipo.forEach(function(m,i){
    if(m&&typeof m.nombre==='string'&&m.nombre.trim())eq.push({nombre:m.nombre.trim(),rol:typeof m.rol==='string'?m.rol:''});
    else problemas.push('Integrante #'+(i+1)+' sin nombre; se omitió.');
  });
  var nombres=eq.map(function(m){return m.nombre});
  var ts=[],ids={};
  data.tareas.forEach(function(t,i){
    var n='Tarea #'+(i+1)+(t&&t.nombre?' («'+t.nombre+'»)':'');
    if(!t||typeof t!=='object'){problemas.push(n+': formato no válido; se omitió.');return}
    var err=[];
    if(typeof t.nombre!=='string'||!t.nombre.trim())err.push('falta el nombre');
    if(EST_IDS.indexOf(t.estado)<0)err.push('estado «'+t.estado+'» no válido');
    if(CATS.indexOf(t.categoria)<0)err.push('categoría «'+t.categoria+'» no válida');
    if(PRIS.indexOf(t.prioridad)<0)err.push('prioridad «'+t.prioridad+'» no válida');
    if(nombres.indexOf(t.responsable)<0)err.push('responsable «'+t.responsable+'» no está en el equipo');
    if(t.fecha&&!/^\d{4}-\d{2}-\d{2}$/.test(t.fecha))err.push('fecha «'+t.fecha+'» debe tener formato AAAA-MM-DD');
    if(t.id!=null&&ids[t.id])err.push('id repetido «'+t.id+'»');
    if(err.length){problemas.push(n+': '+err.join(', ')+'; se omitió.');return}
    ids[t.id]=1;
    ts.push({id:t.id!=null?String(t.id):'t'+(i+1),nombre:t.nombre.trim(),descripcion:typeof t.descripcion==='string'?t.descripcion:'',categoria:t.categoria,responsable:t.responsable,fecha:t.fecha||'',estado:t.estado,prioridad:t.prioridad,porConfirmar:t.porConfirmar===true});
  });
  return {equipo:eq,tareas:ts,actualizado:typeof data.actualizado==='string'?data.actualizado:'',problemas:problemas};
}

async function cargar(){
  var avisos=$('avisos');
  avisos.textContent='';
  $('updated').textContent='Cargando datos compartidos…';
  $('btn-csv').disabled=true;

  try{

    /* ---- MODO PÚBLICO: visitante sin sesión ---- */
    if(!session){

      isAdmin=false;
      currentUser=null;
      currentMember=null;

      $('btn-nueva-tarea').hidden=true;
      $('btn-login').hidden=false;
      $('btn-logout').hidden=true;
      $('auth-user').hidden=true;

      var memberRes=await supabaseClient
        .from('ruteros_public_members')
        .select('name')
        .order('name');

      if(memberRes.error)throw memberRes.error;

      var taskRes=await supabaseClient
        .from('ruteros_public_tasks')
        .select('title,assignee_name,category,priority,status,progress,due_date')
        .order('title');

      if(taskRes.error)throw taskRes.error;

      equipo=(memberRes.data||[]).map(function(m){
        return {
          nombre:m.name,
          rol:'Integrante'
        };
      });

      tasks=(taskRes.data||[]).map(function(t){
        return {
          id:'',
          nombre:t.title,
          descripcion:'',
          categoria:t.category||'documentación',
          responsable:t.assignee_name||'Sin asignar',
          responsableId:null,
          fecha:t.due_date||'',
          estado:STATUS_TO_UI[t.status]||'pendiente',
          prioridad:PRIORITY_TO_UI[t.priority]||'media',
          porConfirmar:false,
          progress:Number(t.progress)||0
        };
      });

      loaded=true;
      iniciarFiltros();

      $('btn-csv').disabled=false;
      $('login-panel').hidden=true;
      $('updated').textContent=
        'Consulta pública · '+tasks.length+' actividades';

      render();
      return;
    }

    /* ---- MODO AUTENTICADO: equipo y administrador ---- */

    var memberRes=await supabaseClient
      .from('members')
      .select('id,name,role,user_id')
      .order('name');

    if(memberRes.error)throw memberRes.error;

    var roleRes=await supabaseClient
      .from('user_roles')
      .select('role')
      .eq('user_id',session.user.id)
      .maybeSingle();

    if(roleRes.error)throw roleRes.error;

    isAdmin=roleRes.data&&roleRes.data.role==='admin';

    $('btn-nueva-tarea').hidden=!isAdmin;

    currentUser=session.user;

    currentMember=(memberRes.data||[]).find(function(m){
      return m.user_id===session.user.id;
    })||null;

    equipo=(memberRes.data||[]).map(function(m){
      return {
        id:m.id,
        nombre:m.name,
        rol:m.id===(currentMember&&currentMember.id)
          ?(isAdmin?'Administrador':'Colaborador')
          :'Integrante'
      };
    });

    var taskRes=await supabaseClient
      .from('tasks')
      .select('*')
      .order('created_at',{ascending:true});

    if(taskRes.error)throw taskRes.error;

    var byId={};

    (memberRes.data||[]).forEach(function(m){
      byId[m.id]=m.name;
    });

    tasks=(taskRes.data||[]).map(function(t){
      return {
        id:t.id,
        nombre:t.title,
        descripcion:t.description||'',
        categoria:t.category||'documentación',
        responsable:byId[t.assignee_id]||'Sin asignar',
        responsableId:t.assignee_id,
        fecha:t.due_date||'',
        estado:STATUS_TO_UI[t.status]||'pendiente',
        prioridad:PRIORITY_TO_UI[t.priority]||'media',
        porConfirmar:false,
        progress:Number(t.progress)||0
      };
    });

    loaded=true;
    iniciarFiltros();

    $('btn-csv').disabled=false;
    $('login-panel').hidden=true;
    $('btn-login').hidden=true;
    $('btn-logout').hidden=false;

    $('updated').textContent=
      'Datos compartidos · '+tasks.length+
      ' tareas · sesión: '+
      (currentMember?currentMember.name:session.user.email);

    $('auth-user').textContent=
      (currentMember?currentMember.name:session.user.email)+
      (isAdmin?' · Administrador':' · Colaborador');

    $('auth-user').hidden=false;

    render();

  }catch(e){

    loaded=false;
    tasks=[];
    equipo=[];

    mostrarError(e);

    $('updated').textContent=
      'No se pudieron cargar los datos compartidos.';

    $('stats').textContent='';
    $('team').textContent='';
    $('board').textContent='';
    $('f-info').textContent='';

    if(!session){
      $('login-panel').hidden=false;
      $('btn-login').hidden=false;
    }
  }
}

function pintarActualizacion(){
  var u=$('updated');u.textContent='';
  if(meta.actualizado){
    u.appendChild(document.createTextNode('Última actualización: '));u.appendChild(el('b',null,fmtUpdated(meta.actualizado)));
  }else if(meta.lastModified){
    var d=new Date(meta.lastModified);
    u.appendChild(document.createTextNode('Última modificación del archivo: '));u.appendChild(el('b',null,isNaN(d)?meta.lastModified:d.getDate()+' de '+MESES[d.getMonth()]+' de '+d.getFullYear()+', '+pad(d.getHours())+':'+pad(d.getMinutes())));
  }else{u.appendChild(el('span',null,'Fecha de última actualización no registrada en tareas.json'))}
  u.appendChild(el('span','src','· '+tasks.length+' tareas · fuente: '+DATA_URL));
}
function mostrarError(e){
  var avisos=$('avisos');avisos.textContent='';
  var b=el('div','banner error');b.setAttribute('role','alert');
  var body=el('div','body');body.appendChild(el('h2',null,'No se pudo cargar tareas.json'));
  body.appendChild(el('p',null,e&&e.message?e.message:String(e)));
  var pista=location.protocol==='file:'
    ?'Estás abriendo el archivo directamente desde el disco; el navegador bloquea la lectura de tareas.json. Abre la carpeta con un servidor local (por ejemplo, la extensión Live Server de VS Code) o usa el enlace publicado en GitHub Pages.'
    :'Verifica que tareas.json esté en la misma carpeta que index.html, que su contenido sea JSON válido y que tengas conexión a internet.';
  body.appendChild(el('p',null,pista));b.appendChild(body);
  var r=el('button','btn','Reintentar');r.type='button';r.addEventListener('click',function(){cargar()});b.appendChild(r);
  avisos.appendChild(b);
}
function mostrarAviso(lista){
  var b=el('div','banner aviso');b.setAttribute('role','status');
  var body=el('div','body');body.appendChild(el('h2',null,'Algunos datos de tareas.json no se pudieron usar'));
  var ul=el('ul');lista.forEach(function(p){ul.appendChild(el('li',null,p))});body.appendChild(ul);b.appendChild(body);
  $('avisos').appendChild(b);
}


/* ---- Administración de actividades ---- */

/* Preparar los campos del formulario */
function prepararFormularioNuevaTarea(){

  var responsable=$('nt-responsable');
  var categoria=$('nt-categoria');
  var prioridad=$('nt-prioridad');

  responsable.textContent='';
  categoria.textContent='';
  prioridad.textContent='';

  var inicial=el('option',null,'Selecciona un integrante');
  inicial.value='';
  responsable.appendChild(inicial);

  equipo.forEach(function(m){
    var option=el('option',null,m.nombre);
    option.value=m.id;
    responsable.appendChild(option);
  });

  var catInicial=el('option',null,'Selecciona una categoría');
  catInicial.value='';
  categoria.appendChild(catInicial);

  CATS.forEach(function(c){
    var option=el('option',null,cap(c));
    option.value=c;
    categoria.appendChild(option);
  });

  var priInicial=el('option',null,'Selecciona una prioridad');
  priInicial.value='';
  prioridad.appendChild(priInicial);

  PRIS.forEach(function(p){
    var option=el('option',null,cap(p));
    option.value=PRIORITY_TO_DB[p];
    prioridad.appendChild(option);
  });
}

/* Abrir formulario */
$('btn-nueva-tarea').addEventListener('click',function(){

  if(!isAdmin){
    toast('Solo el administrador puede crear actividades.');
    return;
  }

  $('form-nueva-tarea').reset();

  prepararFormularioNuevaTarea();

  $('dlg-nueva-tarea').showModal();
});

/* Crear actividad */
$('form-nueva-tarea').addEventListener('submit',async function(ev){

  ev.preventDefault();

  if(!isAdmin || !session){
    toast('No tienes permisos para crear actividades.');
    return;
  }

  var titulo=$('nt-titulo').value.trim();
  var descripcion=$('nt-descripcion').value.trim();
  var responsable=$('nt-responsable').value;
  var categoria=$('nt-categoria').value;
  var prioridad=$('nt-prioridad').value;
  var fecha=$('nt-fecha').value;

  if(!titulo || !responsable || !categoria || !prioridad){
    toast('Completa todos los campos obligatorios.');
    return;
  }

  var boton=$('nt-guardar');
  boton.disabled=true;
  boton.textContent='Creando…';

  try{

    var result=await supabaseClient
      .from('tasks')
      .insert({
        title:titulo,
        description:descripcion,
        assignee_id:responsable,
        category:categoria,
        priority:prioridad,
        status:'pending',
        progress:0,
        due_date:fecha || null,
        created_by:session.user.id
      })
      .select('id')
      .single();

    if(result.error){
      throw result.error;
    }

    $('dlg-nueva-tarea').close();
    $('form-nueva-tarea').reset();

    toast('Actividad creada correctamente.');

    await cargar();

  }catch(error){

    console.error('Error al crear actividad:',error);

    toast('No se pudo crear la actividad. Verifica los datos y tus permisos.');

  }finally{

    boton.disabled=false;
    boton.textContent='Crear actividad';

  }

});

/* Eliminar actividad */
async function eliminarTarea(t){

  if(!isAdmin){
    toast('Solo el administrador puede eliminar actividades.');
    return;
  }

  var confirmar=window.confirm(
    '¿Estás seguro de que deseas eliminar esta actividad?\n\n'+
    t.nombre+
    '\n\nSus comentarios asociados también serán eliminados. El historial de actividad se conservará.'
  );

  if(!confirmar)return;

  try{

    var result=await supabaseClient
      .from('tasks')
      .delete()
      .eq('id',t.id)
      .select('id')
      .single();

    if(result.error){
      throw result.error;
    }

    toast('Actividad eliminada correctamente.');

    await cargar();

  }catch(error){

    console.error('Error al eliminar actividad:',error);

    toast('No se pudo eliminar la actividad. Verifica tus permisos o la conexión.');

  }

}

/* ---- Selects y filtros ---- */
function fill(sel,items,first,keep){
  var prev=sel.value;sel.textContent='';
  var o=el('option',null,first);o.value='';sel.appendChild(o);
  items.forEach(function(it){var p=el('option',null,it[1]);p.value=it[0];sel.appendChild(p)});
  if(keep)sel.value=prev;
}
function iniciarFiltros(){
  var mi=equipo.map(function(m){return [m.nombre,m.nombre]});
  fill($('f-resp'),mi,'Todos',true);fill($('f-cat'),CATS.map(function(c){return [c,cap(c)]}),'Todas',true);
  fill($('f-pri'),PRIS.map(function(p){return [p,cap(p)]}),'Todas',true);fill($('f-est'),ESTADOS,'Todos',true);
  filters.resp=$('f-resp').value;filters.cat=$('f-cat').value;filters.pri=$('f-pri').value;filters.est=$('f-est').value;
}
function visible(){
  return tasks.filter(function(t){
    return (!filters.resp||t.responsable===filters.resp)&&(!filters.cat||t.categoria===filters.cat)&&(!filters.pri||t.prioridad===filters.pri)&&(!filters.est||t.estado===filters.est);
  });
}

/* ---- Estadísticas ---- */
function stats(){
  var total=tasks.length,fin=tasks.filter(function(t){return t.estado==='terminada'}).length;
  var pen=tasks.filter(function(t){return t.estado==='pendiente'}).length;
  var atr=tasks.filter(isLate).length;
  var pct=total?Math.round(fin/total*100):0;
  var box=$('stats');box.textContent='';
  function card(cls,label,val){var d=el('div','stat '+cls);d.appendChild(el('span',null,label));d.appendChild(el('strong',null,String(val)));return d}
  box.appendChild(card('total','Total de tareas',total));
  box.appendChild(card('fin','Terminadas',fin));
  box.appendChild(card('pen','Pendientes',pen));
  box.appendChild(card('late'+(atr?'':' zero'),'Atrasadas',atr));
  var a=card('avance','Avance general',pct+'%');var b=el('div','bar');var i=el('i');i.style.width=pct+'%';b.appendChild(i);a.appendChild(b);box.appendChild(a);
}
function team(){
  var box=$('team');box.textContent='';
  equipo.forEach(function(m){
    var mine=tasks.filter(function(t){return t.responsable===m.nombre});
    var fin=mine.filter(function(t){return t.estado==='terminada'}).length;
    var atr=mine.filter(isLate).length;
    var pct=mine.length?Math.round(fin/mine.length*100):0;
    var d=el('div','member');d.appendChild(el('h3',null,m.nombre));d.appendChild(el('p',null,m.rol));
    var b=el('div','bar');var i=el('i');i.style.width=pct+'%';b.appendChild(i);d.appendChild(b);
    var n=el('div','nums');
    var l=el('span');l.appendChild(el('b',null,fin+' de '+mine.length));l.appendChild(document.createTextNode(' terminadas'));
    n.appendChild(l);n.appendChild(el('b',null,pct+'%'));d.appendChild(n);
    if(atr)d.appendChild(el('div','nums warn',atr+(atr===1?' tarea atrasada':' tareas atrasadas')));
    box.appendChild(d);
  });
}


/* ---- Edición de estado y progreso ---- */

/* Comprueba si el usuario puede modificar una tarea */
function puedeEditar(t){
  return isAdmin || (
    currentMember &&
    t.responsableId === currentMember.id
  );
}

/* Sincroniza automáticamente el estado y el progreso */
function sincronizarEstadoProgreso(estado, progreso, origen){
  progreso=Number(progreso);

  if(!Number.isFinite(progreso)){
    progreso=0;
  }

  progreso=Math.max(0,Math.min(100,Math.round(progreso)));

  if(origen==='estado'){

    if(estado==='pendiente'){
      progreso=0;
    }
    else if(estado==='terminada'){
      progreso=100;
    }
    else if(estado==='en-proceso'){
      if(progreso===0)progreso=1;
      if(progreso===100)progreso=99;
    }

  }else{

    if(progreso===100){
      estado='terminada';
    }
    else if(progreso===0 && estado!=='bloqueada'){
      estado='pendiente';
    }
    else if(estado!=='bloqueada'){
      estado='en-proceso';
    }

  }

  return {
    estado:estado,
    progreso:progreso
  };
}

/* Guarda los cambios en Supabase */
async function guardarProgreso(t, nuevoEstado, nuevoProgreso, boton){

  if(!puedeEditar(t)){
    toast('No tienes permiso para modificar esta tarea.');
    return;
  }

  /* Normaliza los valores antes de guardarlos */
  var ajustado=sincronizarEstadoProgreso(
    nuevoEstado,
    nuevoProgreso,
    'estado'
  );

  nuevoEstado=ajustado.estado;
  nuevoProgreso=ajustado.progreso;

  /* Validar estado */
  if(EST_IDS.indexOf(nuevoEstado)<0){
    toast('El estado seleccionado no es válido.');
    return;
  }

  /* Validar progreso */
  nuevoProgreso=Number(nuevoProgreso);

  if(
    !Number.isInteger(nuevoProgreso) ||
    nuevoProgreso<0 ||
    nuevoProgreso>100
  ){
    toast('El progreso debe estar entre 0 y 100.');
    return;
  }

  /* Comprobar si existen cambios */
  if(
    t.estado===nuevoEstado &&
    t.progress===nuevoProgreso
  ){
    toast('No hay cambios que guardar.');
    return;
  }

  /* Desactivar botón mientras se guarda */
  boton.disabled=true;

  var textoOriginal=boton.textContent;
  boton.textContent='Guardando…';

  try{

    var result=await supabaseClient
      .from('tasks')
      .update({
        status:STATUS_TO_DB[nuevoEstado],
        progress:nuevoProgreso
      })
      .eq('id',t.id)
      .select('id')
      .single();

    if(result.error){
      throw result.error;
    }

    toast('Tarea actualizada correctamente.');

    /* Recargar información desde Supabase */
    await cargar();

  }catch(error){

    console.error('Error al actualizar tarea:',error);

    toast(
      'No se pudieron guardar los cambios. Verifica tus permisos o la conexión.'
    );

    boton.disabled=false;
    boton.textContent=textoOriginal;
  }
}

/* ---- Tablero (solo lectura) ---- */
var ICON='<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 6v4M8 11.7v.1" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
function cardEl(t){
  var late=isLate(t);
  var c=el('article','card'+(late?' atrasada':''));
  c.dataset.id=t.id;

  c.appendChild(el('h3',null,t.nombre));

  if(t.descripcion){
    c.appendChild(el('p','desc',t.descripcion));
  }

  var tags=el('div','tags');
  tags.appendChild(el('span','tag cat',cap(t.categoria)));
  tags.appendChild(el('span','tag p-'+t.prioridad,'Prioridad '+t.prioridad));

  if(t.porConfirmar){
    tags.appendChild(el('span','tag confirm','Estado por confirmar'));
  }

  c.appendChild(tags);

  var meta=el('div','meta');

  var r1=el('span');
  r1.appendChild(document.createTextNode('Responsable: '));
  r1.appendChild(el('b',null,t.responsable));
  meta.appendChild(r1);

  var r2=el('span');
  r2.appendChild(document.createTextNode('Entrega: '));
  r2.appendChild(el('b',null,fmtDate(t.fecha)));
  meta.appendChild(r2);

  c.appendChild(meta);

  if(late){
    var w=el('div','late-badge');
    w.setAttribute('role','alert');
    w.innerHTML=ICON;
    w.appendChild(el('span',null,
      'Atrasada: '+daysLate(t)+
      (daysLate(t)===1?' día':' días')+
      ' de retraso'
    ));
    c.appendChild(w);
  }

  /* Progreso actual */
  var progressBox=el('div','task-progress');
  var progressHeader=el('div','progress-header');

  progressHeader.appendChild(el('span',null,'Progreso'));
  var progressHeaderValue=el('b',null,t.progress+'%');
progressHeader.appendChild(progressHeaderValue);

  var progressBar=el('div','bar');
  var progressFill=el('i');
  progressFill.style.width=t.progress+'%';
  progressBar.appendChild(progressFill);

  progressBox.appendChild(progressHeader);
  progressBox.appendChild(progressBar);
  c.appendChild(progressBox);

  /* Controles de edición */
  if(puedeEditar(t)){
    var actions=el('div','card-actions');
    var form=el('div','task-edit-form');

    var statusLabel=el('label',null,'Estado de la tarea');
    var statusSelect=el('select','edit-select');

    ESTADOS.forEach(function(estado){
      var option=el('option',null,estado[1]);
      option.value=estado[0];
      statusSelect.appendChild(option);
    });

    statusSelect.value=t.estado;
    statusLabel.appendChild(statusSelect);

    var progressLabel=el('label',null,'Actualizar progreso');
    var progressInput=el('input','edit-range');
    progressInput.type='range';
    progressInput.min='0';
    progressInput.max='100';
    progressInput.step='1';
    progressInput.value=String(t.progress);

    var progressValue=el('span','edit-progress-value',t.progress+'%');

    function actualizarVistaPrevia(origen){
  var ajustado=sincronizarEstadoProgreso(
    statusSelect.value,
    progressInput.value,
    origen
  );


  /* Botón de eliminación exclusivo del administrador */
  if(isAdmin){

    var deleteButton=el('button','btn delete-task','Eliminar');
    deleteButton.type='button';

    deleteButton.addEventListener('click',function(){
      eliminarTarea(t);
    });

    c.appendChild(deleteButton);

  }

  statusSelect.value=ajustado.estado;
  progressInput.value=String(ajustado.progreso);

  progressValue.textContent=ajustado.progreso+'%';
  progressHeaderValue.textContent=ajustado.progreso+'%';
  progressFill.style.width=ajustado.progreso+'%';
}

statusSelect.addEventListener('change',function(){
  actualizarVistaPrevia('estado');
});

progressInput.addEventListener('input',function(){
  actualizarVistaPrevia('progreso');
});

    progressLabel.appendChild(progressInput);
    progressLabel.appendChild(progressValue);

    var saveButton=el('button','btn','Guardar cambios');
    saveButton.type='button';

    saveButton.addEventListener('click',function(){
      guardarProgreso(
        t,
        statusSelect.value,
        progressInput.value,
        saveButton
      );
    });

    form.appendChild(statusLabel);
    form.appendChild(progressLabel);

    actions.appendChild(form);
    actions.appendChild(saveButton);
    c.appendChild(actions);
  }

  return c;
}
function board(){
  var vis=visible(),box=$('board');box.textContent='';
  ESTADOS.forEach(function(e){
    var col=el('section','col');col.dataset.estado=e[0];
    var items=vis.filter(function(t){return t.estado===e[0]});
    var h=el('header');var h2=el('h2');h2.appendChild(el('span','dot'));h2.appendChild(document.createTextNode(e[1]));h.appendChild(h2);h.appendChild(el('span','count',String(items.length)));col.appendChild(h);
    var cards=el('div','cards');
    if(!items.length)cards.appendChild(el('div','empty',tasks.length&&!vis.length?'Ninguna tarea coincide con los filtros.':'Sin tareas en esta columna.'));
    items.forEach(function(t){cards.appendChild(cardEl(t))});
    col.appendChild(cards);box.appendChild(col);
  });
  var any=filters.resp||filters.cat||filters.pri||filters.est;
  $('f-info').textContent='Mostrando '+vis.length+' de '+tasks.length+' tareas'+(any?' con los filtros aplicados.':'.');
}
function render(){stats();team();board()}

[['f-resp','resp'],['f-cat','cat'],['f-pri','pri'],['f-est','est']].forEach(function(p){$(p[0]).addEventListener('change',function(){filters[p[1]]=this.value;if(loaded)board()})});
$('f-clear').addEventListener('click',function(){filters={resp:'',cat:'',pri:'',est:''};['f-resp','f-cat','f-pri','f-est'].forEach(function(i){$(i).value=''});if(loaded)board()});

/* ---- CSV ---- */
function csvCell(v){v=v==null?'':String(v);return /[",\n\r;]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function buildCsv(){
  var head=['ID','Nombre de la tarea','Descripción','Categoría','Responsable','Fecha de entrega','Estado','Prioridad','Atrasada','Días de retraso','Estado por confirmar'];
  var rows=tasks.map(function(t){return [t.id,t.nombre,t.descripcion,cap(t.categoria),t.responsable,t.fecha,lab(t.estado),cap(t.prioridad),isLate(t)?'Sí':'No',daysLate(t),t.porConfirmar?'Sí':'No']});
  return '﻿'+[head].concat(rows).map(function(r){return r.map(csvCell).join(',')}).join('\r\n')+'\r\n';
}
$('btn-csv').addEventListener('click',function(){
  if(!loaded)return;
  var csv=buildCsv(),done=false;
  try{var u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));var a=document.createElement('a');a.href=u;a.download='tareas-ruteros-'+todayStr()+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},4000);done=true}catch(e){}
  $('csv-text').value=csv;
  if(done)toast('CSV generado: '+tasks.length+' tareas');else $('dlg-csv').showModal();
});
$('csv-copy').addEventListener('click',function(){
  var ta=$('csv-text');ta.select();
  var p=navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(ta.value):Promise.reject();
  p.then(function(){toast('CSV copiado')},function(){try{document.execCommand('copy');toast('CSV copiado')}catch(e){toast('Selecciona el texto y cópialo')}});
});
document.addEventListener('click',function(ev){var c=ev.target.closest('[data-close]');if(c){var d=c.closest('dialog');if(d)d.close()}});
$('dlg-csv').addEventListener('click',function(ev){if(ev.target===this)this.close()});
$('btn-recargar').addEventListener('click',function(){cargar().then(function(){if(loaded)toast('Datos recargados')})});


/* ---- Autenticación individual ---- */
$('login-form').addEventListener('submit',async function(ev){
  ev.preventDefault();$('login-error').textContent='';
  var email=$('login-email').value.trim(),password=$('login-password').value;
  var result=await supabaseClient.auth.signInWithPassword({email:email,password:password});
  if(result.error){$('login-error').textContent='No se pudo iniciar sesión. Verifica tu correo y contraseña.';return}
  session=result.data.session;await cargar();toast('Sesión iniciada');
});
$('btn-login').addEventListener('click',function(){$('login-panel').hidden=false;$('login-email').focus()});

$('btn-logout').addEventListener('click',async function(){

  await supabaseClient.auth.signOut();

  session=null;
  currentUser=null;
  currentMember=null;
  isAdmin=false;

  $('btn-nueva-tarea').hidden=true;
  $('btn-login').hidden=false;
  $('btn-logout').hidden=true;
  $('auth-user').hidden=true;

  $('login-panel').hidden=true;

  tasks=[];
  equipo=[];
  loaded=false;

  $('stats').textContent='';
  $('team').textContent='';
  $('board').textContent='';
  $('f-info').textContent='';

  await cargar();

  toast('Sesión cerrada. Consulta pública disponible.');

});

supabaseClient.auth.onAuthStateChange(function(event,newSession){
  session=newSession;
  if(event==='SIGNED_IN'||event==='TOKEN_REFRESHED'){cargar()}
  if(event==='SIGNED_OUT'){session=null}
});
supabaseClient.auth.getSession().then(function(r){
  if(r.error){
    mostrarError(r.error);
    return;
  }

  session=r.data.session;
  cargar();
});

})();