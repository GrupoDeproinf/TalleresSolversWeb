// Versión 2 de las reglas: qué puede ESCRIBIR cada rol del personal.
// El administrador puede todo; Certificador y Soporte, lo que hacen a diario
// en el panel, pero no validar pagos, dar cortesías ni crear personal.
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing'
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, Timestamp, writeBatch, deleteField } from 'firebase/firestore'
import fs from 'node:fs'

const dir = process.argv[2]
const env = await initializeTestEnvironment({
  projectId: 'demo-solvers-permisos',
  firestore: { rules: fs.readFileSync(`${dir}/firestore.rules`, 'utf8'), host: '127.0.0.1', port: 8085 },
})

const GRATIS = { uid: 'sg', nombre: 'GRATIS', monto: 0, status: 'Aprobado', cantidad_servicios: 3 }
const PRO = { uid: 'sp', nombre: 'Plan Pro', monto: 25, status: 'Aprobado', cantidad_servicios: 10 }
const CORTESIA = { uid: 'sc', nombre: 'Plan Pro', monto: 25, status: 'Aprobado', es_cortesia: true, vigencia: '30', cantidad_servicios: 10 }

const sembrar = () => env.withSecurityRulesDisabled(async (c) => {
  const db = c.firestore()
  await setDoc(doc(db, 'Admins/adm'), { email: 'a@x.com' })
  await setDoc(doc(db, 'Admins/admTipoCert'), { email: 'ac@x.com', typeUser: 'Certificador' })
  await setDoc(doc(db, 'Usuarios/cert'), { typeUser: 'Certificador', email: 'c@x.com' })
  await setDoc(doc(db, 'Usuarios/sop'), { typeUser: 'Soporte', email: 's@x.com' })
  await setDoc(doc(db, 'Personal/admViejo'), { activo: true, rol: 'Admin' })
  await setDoc(doc(db, 'Personal/certViejo'), { activo: true, rol: 'Certificador' })
  await setDoc(doc(db, 'Usuarios/tGratis'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: GRATIS })
  await setDoc(doc(db, 'Usuarios/tPro'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: PRO })
  await setDoc(doc(db, 'Usuarios/tCortesia'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: CORTESIA })
  await setDoc(doc(db, 'Usuarios/tNuevo'), { typeUser: 'Taller', status: 'En espera por aprobación' })
  await setDoc(doc(db, 'Usuarios/cliente'), { typeUser: 'Cliente', nombre: 'Ana' })
  await setDoc(doc(db, 'Subscripciones/pend'), { taller_uid: 'tPro', status: 'Por Aprobar', monto: 25 })
  await setDoc(doc(db, 'Subscripciones/sc'), { ...CORTESIA, taller_uid: 'tCortesia', cortesia: { motivo: 'acuerdo', otorgado_por_uid: 'adm' } })
  await setDoc(doc(db, 'Subscripciones/sg'), { ...GRATIS, taller_uid: 'tGratis', pendiente_inicio: true })
  await setDoc(doc(db, 'Servicios/sv1'), { uid_taller: 'tGratis', estatus: true })
  await setDoc(doc(db, 'Usuarios/tMarcado'), { typeUser: 'Taller', status: 'En espera por aprobación', es_prueba: true })
  await setDoc(doc(db, 'Servicios/svMarcado0'), { uid_taller: 'tMarcado', estatus: true, es_prueba: true })
  await setDoc(doc(db, 'Planes/p1'), { nombre: 'Plan Pro', monto: 25 })
  // Taller que tuvo una cortesía (dada por adm y por admViejo) y hoy tiene el gratis.
  await setDoc(doc(db, 'Usuarios/tCortesiaVieja'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: GRATIS })
  await setDoc(doc(db, 'Subscripciones/scVieja'), { ...CORTESIA, uid: 'scVieja', taller_uid: 'tCortesiaVieja', cortesia: { motivo: 'antes', otorgado_por_uid: 'adm' } })
  await setDoc(doc(db, 'Planes/IPbc9VN1kmvIwrZHzNpd'), { nombre: 'GRATIS', monto: 0, vigencia: '5', cantidad_servicios: 3 })
  await setDoc(doc(db, 'Usuarios/tPendiente'), { typeUser: 'Taller', status: 'En espera por aprobación', subscripcion_actual: { ...GRATIS, fecha_inicio: null, fecha_fin: null, pendiente_inicio: true } })
  await setDoc(doc(db, 'Subscripciones/sp'), { ...PRO, taller_uid: 'tPro', fecha_fin: Timestamp.fromMillis(Date.now() + 5 * 864e5) })
  await setDoc(doc(db, 'Categorias/c1'), { nombre: 'Frenos' })
  // Plan cuyo registro tiene un cupo que no es número.
  await setDoc(doc(db, 'Subscripciones/sMalo'), { uid: 'sMalo', nombre: 'Plan Pro', monto: 25, status: 'Aprobado', cantidad_servicios: 'muchos', taller_uid: 'tMalo' })
  await setDoc(doc(db, 'Usuarios/tMalo'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: { uid: 'sMalo', nombre: 'Plan Pro', monto: 25, cantidad_servicios: '0' } })
  // Plan cuyo registro existe pero no dice el cupo.
  await setDoc(doc(db, 'Subscripciones/sSinCupo'), { uid: 'sSinCupo', nombre: 'Plan Pro', monto: 25, status: 'Aprobado', taller_uid: 'tSinCupo' })
  await setDoc(doc(db, 'Usuarios/tSinCupo'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: { uid: 'sSinCupo', nombre: 'Plan Pro', monto: 25, cantidad_servicios: '1' } })
  await setDoc(doc(db, 'Subscripciones/sCupoNulo'), { uid: 'sCupoNulo', nombre: 'Plan Pro', monto: 25, status: 'Aprobado', taller_uid: 'tCupoNulo', cantidad_servicios: null })
  await setDoc(doc(db, 'Usuarios/tCupoNulo'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: { uid: 'sCupoNulo', nombre: 'Plan Pro', monto: 25, cantidad_servicios: '1' } })
  // Ficha con plan sin uid (null).
  await setDoc(doc(db, 'Usuarios/tSinUid'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: { uid: null, nombre: 'Plan Pro', monto: 25, cantidad_servicios: '1' } })
  // Ficha vieja: su plan no tiene registro en Subscripciones. Le quedan 2 cupos.
  await setDoc(doc(db, 'Usuarios/tViejo'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: { uid: 'noExiste', nombre: 'Plan Pro', monto: 25, cantidad_servicios: '2' } })
})

let fallas = 0
const caso = async (desc, fn, debe) => {
  await env.clearFirestore(); await sembrar()
  try { await (debe ? assertSucceeds(fn()) : assertFails(fn())); console.log(`✔ ${desc}`) }
  catch (e) { fallas++; console.log(`✘ ${desc} — ${e.message.split('\n')[0]}`) }
}
const db = (uid) => env.authenticatedContext(uid).firestore()
const ahora = Timestamp.now()
const en = (dias) => Timestamp.fromMillis(Date.now() + dias * 864e5)

const ROLES = [
  ['admin', 'adm', true],
  ['admin antiguo (Personal rol Admin)', 'admViejo', true],
  ['Admins con tipo Certificador', 'admTipoCert', false],
  ['certificador', 'cert', false],
  ['soporte', 'sop', false],
  ['certificador antiguo (Personal)', 'certViejo', false],
]

for (const [quien, uid, esAdmin] of ROLES) {
  const si = (b) => (b ? '' : 'NO ')
  // Mantenimiento › Datos de prueba: el administrador marca y desmarca.
  if (esAdmin) {
    const marca = { es_prueba: true, es_prueba_en: ahora, es_prueba_por: uid }
    const sinMarca = { es_prueba: deleteField(), es_prueba_en: deleteField(), es_prueba_por: deleteField() }
    await caso(`${quien}: marca como prueba un taller con cortesía`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), marca), true)
    await caso(`${quien}: quita la marca de prueba del taller`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), sinMarca), true)
    await caso(`${quien}: marca como prueba un cliente`, () => updateDoc(doc(db(uid), 'Usuarios/cliente'), marca), true)
    await caso(`${quien}: marca como prueba el registro de una cortesía`, () => updateDoc(doc(db(uid), 'Subscripciones/sc'), marca), true)
    await caso(`${quien}: marca como prueba un servicio`, () => updateDoc(doc(db(uid), 'Servicios/sv1'), marca), true)
    await caso(`${quien}: marca como prueba una solicitud`, () => setDoc(doc(db(uid), 'Solicitudes/sol1'), marca, { merge: true }), true)
  } else {
    const marca = { es_prueba: true }
    await caso(`${quien}: NO marca como prueba un taller`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), marca), false)
    await caso(`${quien}: NO marca como prueba un cliente`, () => updateDoc(doc(db(uid), 'Usuarios/cliente'), marca), false)
    await caso(`${quien}: NO pone la fecha de la marca`, () => updateDoc(doc(db(uid), 'Usuarios/cliente'), { es_prueba_en: ahora }), false)
    await caso(`${quien}: NO quita la marca de un taller marcado`, () => updateDoc(doc(db(uid), 'Usuarios/tMarcado'), { es_prueba: deleteField() }), false)
    await caso(`${quien}: NO crea un taller ya marcado`, () => setDoc(doc(db(uid), 'Usuarios/tNuevoMarcado'), { typeUser: 'Taller', status: 'En espera por aprobación', es_prueba: true }), false)
    await caso(`${quien}: NO marca como prueba un servicio`, () => updateDoc(doc(db(uid), 'Servicios/sv1'), marca), false)
    await caso(`${quien}: NO crea un servicio ya marcado`, () => setDoc(doc(db(uid), 'Servicios/svMarcado'), { uid_taller: 'tGratis', estatus: false, es_prueba: true }), false)
    await caso(`${quien}: NO quita la marca de un servicio`, () => updateDoc(doc(db(uid), 'Servicios/svMarcado0'), { es_prueba: deleteField() }), false)
  }
  if (!esAdmin) {
    await caso(`${quien}: edita un taller marcado sin tocar la marca`, () => updateDoc(doc(db(uid), 'Usuarios/tMarcado'), { status: 'Aprobado', motivoRechazo: '' }), true)
    await caso(`${quien}: apaga un servicio marcado sin tocar la marca`, () => updateDoc(doc(db(uid), 'Servicios/svMarcado0'), { estatus: false }), true)
  }
  // Lo que todo el personal sigue haciendo
  await caso(`${quien}: lee usuarios y pagos`, () => Promise.all([getDocs(collection(db(uid), 'Usuarios')), getDocs(collection(db(uid), 'Subscripciones'))]), true)
  await caso(`${quien}: aprueba un taller`, () => updateDoc(doc(db(uid), 'Usuarios/tNuevo'), { status: 'Aprobado', motivoRechazo: '' }), true)
  await caso(`${quien}: arranca el plan gratis al aprobar`, () => updateDoc(doc(db(uid), 'Usuarios/tPendiente'), { 'subscripcion_actual.fecha_inicio': ahora, 'subscripcion_actual.fecha_fin': en(5), 'subscripcion_actual.pendiente_inicio': false }), true)
  await caso(`${quien}: se suscribe al plan gratis desde la ficha`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { subscripcion_actual: { ...GRATIS, uid: 'g2', vigencia: '5', fecha_inicio: ahora, fecha_fin: en(5) } }), true)
  await caso(`${quien}: fechas del registro del plan gratis`, () => updateDoc(doc(db(uid), 'Subscripciones/sg'), { fecha_inicio: ahora, fecha_fin: en(5), pendiente_inicio: false }), true)
  await caso(`${quien}: cambia el cupo de servicios de un plan de pago`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': '4' }), true)
  await caso(`${quien}: cambia el cupo de una cortesía`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), { 'subscripcion_actual.cantidad_servicios': '4' }), true)
  await caso(`${quien}: deja el cupo igual al del plan (10)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': 10 }), true)
  await caso(`${quien}: baja el cupo a 0 (enciende servicios)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': '0' }), true)
  await caso(`${quien}: plan sin uid, suma un cupo`, () => updateDoc(doc(db(uid), 'Usuarios/tSinUid'), { 'subscripcion_actual.cantidad_servicios': '2' }), true)
  await caso(`${quien}: pone el plan gratis con su cupo (3)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { subscripcion_actual: { ...GRATIS, uid: 'sg', fecha_inicio: ahora, fecha_fin: en(5) } }), true)
  await caso(`${quien}: ficha vieja, suma un cupo (apaga un servicio)`, () => updateDoc(doc(db(uid), 'Usuarios/tViejo'), { 'subscripcion_actual.cantidad_servicios': '3' }), true)
  await caso(`${quien}: edita datos de una ficha`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { nombre: 'Frenos Ya', metodos_pago: {} }), true)
  // Como assignFreePlanToNewTaller: plan gratis esperando la aprobación.
  const GRATIS_PENDIENTE = { ...GRATIS, fecha_inicio: null, fecha_fin: null, pendiente_inicio: true }
  await caso(`${quien}: crea un negocio con plan gratis`, () => setDoc(doc(db(uid), 'Usuarios/tCreado'), { typeUser: 'Taller', status: 'Aprobado', subscripcion_actual: GRATIS_PENDIENTE }), true)
  await caso(`${quien}: registra el plan gratis (espera aprobación)`, () => setDoc(doc(db(uid), 'Subscripciones/nuevoGratis'), { ...GRATIS_PENDIENTE, taller_uid: 'tNuevo' }), true)
  // Como «Suscribirse» al gratis en la ficha: con fechas de 5 días.
  await caso(`${quien}: registra el plan gratis (con fechas)`, () => setDoc(doc(db(uid), 'Subscripciones/nuevoGratis2'), { ...GRATIS, vigencia: '5', taller_uid: 'tNuevo', fecha_inicio: ahora, fecha_fin: en(5) }), true)
  await caso(`${quien}: registra un pago por aprobar`, () => setDoc(doc(db(uid), 'Subscripciones/nuevoPend'), { taller_uid: 'tNuevo', status: 'Por Aprobar', monto: 25 }), true)
  await caso(`${quien}: adjunta un comprobante`, () => updateDoc(doc(db(uid), 'Subscripciones/pend'), { comprobante_pago: { metodo: 'Zelle' } }), true)
  await caso(`${quien}: enciende un servicio`, () => updateDoc(doc(db(uid), 'Servicios/sv1'), { estatus: false }), true)
  await caso(`${quien}: crea un cliente`, () => setDoc(doc(db(uid), 'Usuarios/clienteNuevo'), { typeUser: 'Cliente', nombre: 'Luis' }), true)

  // Solo el administrador
  await caso(`${quien}: ${si(esAdmin)}valida un pago`, () => updateDoc(doc(db(uid), 'Subscripciones/pend'), { status: 'Aprobado' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}borra un pago`, () => deleteDoc(doc(db(uid), 'Subscripciones/pend')), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cambia el monto de un pago`, () => updateDoc(doc(db(uid), 'Subscripciones/pend'), { monto: 1 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}activa un plan de pago en la ficha`, () => updateDoc(doc(db(uid), 'Usuarios/tGratis'), { subscripcion_actual: PRO }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}crea un registro de pago ya aprobado`, () => setDoc(doc(db(uid), 'Subscripciones/aprobado'), { taller_uid: 'tNuevo', status: 'Aprobado', monto: 25 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}da una cortesía a su nombre`, () => setDoc(doc(db(uid), 'Subscripciones/c2'), { ...CORTESIA, uid: 'c2', taller_uid: 'tGratis', cortesia: { motivo: 'prueba', otorgado_por_uid: uid } }), esAdmin)
  await caso(`${quien}: NO pone una cortesía en la ficha sin su registro`, () => updateDoc(doc(db(uid), 'Usuarios/tGratis'), { subscripcion_actual: { ...CORTESIA, uid: 'c2' } }), false)
  await caso(`${quien}: NO pone en la ficha la cortesía de otro taller`, () => updateDoc(doc(db(uid), 'Usuarios/tGratis'), { subscripcion_actual: { ...CORTESIA, uid: 'sc' } }), false)
  await caso(`${quien}: ${si(esAdmin)}reemplaza una cortesía por otro plan`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), { subscripcion_actual: GRATIS }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}alarga un plan de pago`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.fecha_fin': en(400) }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}alarga una cortesía`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), { 'subscripcion_actual.fecha_fin': en(400) }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone un plan de pago con monto 0`, () => updateDoc(doc(db(uid), 'Usuarios/tGratis'), { subscripcion_actual: { ...PRO, uid: 'x', monto: 0 } }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone el plan gratis por un año`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { subscripcion_actual: { ...GRATIS, uid: 'g3', fecha_fin: en(365) } }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cambia el estado del plan en la ficha`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.status': 'Vencido' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cambia fechas de un pago aprobado`, () => updateDoc(doc(db(uid), 'Subscripciones/sp'), { fecha_fin: en(400) }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cambia el negocio de un pago`, () => updateDoc(doc(db(uid), 'Subscripciones/pend'), { taller_uid: 'tGratis' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}registra un plan de pago como gratis`, () => setDoc(doc(db(uid), 'Subscripciones/falso'), { ...PRO, monto: 0, taller_uid: 'tNuevo' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}edita la ficha de un certificador`, () => updateDoc(doc(db(uid), 'Usuarios/cert'), { status: 'Eliminado' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}da una cortesía completa (registro + ficha juntos)`, () => {
    const d = db(uid), b = writeBatch(d)
    b.set(doc(d, 'Subscripciones/c9'), { ...CORTESIA, uid: 'c9', taller_uid: 'tGratis', cortesia: { motivo: 'prueba', otorgado_por_uid: uid } })
    b.update(doc(d, 'Usuarios/tGratis'), { subscripcion_actual: { ...CORTESIA, uid: 'c9' } })
    return b.commit()
  }, esAdmin)
  await caso(`${quien}: ${si(esAdmin)}arranca un plan sin fecha de fin`, () => updateDoc(doc(db(uid), 'Usuarios/tPendiente'), { 'subscripcion_actual.fecha_inicio': ahora, 'subscripcion_actual.pendiente_inicio': false }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}arranca un plan por un año`, () => updateDoc(doc(db(uid), 'Usuarios/tPendiente'), { 'subscripcion_actual.fecha_inicio': ahora, 'subscripcion_actual.fecha_fin': en(365), 'subscripcion_actual.pendiente_inicio': false }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone el plan gratis sin fechas ni espera`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { subscripcion_actual: { ...GRATIS, uid: 'g4' } }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}deja más cupos que el plan (11 de 10)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': '11' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone 999 cupos`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': 999 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone más cupos en una cortesía`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesia'), { 'subscripcion_actual.cantidad_servicios': '50' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone más cupos al plan gratis`, () => updateDoc(doc(db(uid), 'Usuarios/tGratis'), { 'subscripcion_actual.cantidad_servicios': '4' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}ficha vieja, suma 5 cupos`, () => updateDoc(doc(db(uid), 'Usuarios/tViejo'), { 'subscripcion_actual.cantidad_servicios': '7' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone un cupo negativo`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': '-999' }), esAdmin)
  await caso(`${quien}: pone el cupo como 3.0 (número con decimal cero)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': 3.0 }), true)
  await caso(`${quien}: pone el cupo como ' 4 ' (texto con espacios)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': ' 4 ' }), true)
  await caso(`${quien}: ${si(esAdmin)}pone un cupo '10.5' en texto`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': '10.5' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone un cupo vacío (lista)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': [] }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone un cupo decimal (10.9)`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': 10.9 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone el plan gratis con 999 cupos`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { subscripcion_actual: { ...GRATIS, uid: 'sg', fecha_inicio: ahora, fecha_fin: en(5), cantidad_servicios: 999 } }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}registra el plan gratis con 999 cupos`, () => setDoc(doc(db(uid), 'Subscripciones/gratis999'), { ...GRATIS, vigencia: '5', taller_uid: 'tNuevo', fecha_inicio: ahora, fecha_fin: en(5), cantidad_servicios: 999 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cupo en una ficha con plan de cupo inválido`, () => updateDoc(doc(db(uid), 'Usuarios/tMalo'), { 'subscripcion_actual.cantidad_servicios': '1' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cupo si el registro del plan no dice el cupo`, () => updateDoc(doc(db(uid), 'Usuarios/tSinCupo'), { 'subscripcion_actual.cantidad_servicios': '2' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cupo si el registro del plan tiene cupo nulo`, () => updateDoc(doc(db(uid), 'Usuarios/tCupoNulo'), { 'subscripcion_actual.cantidad_servicios': '0' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}pone un cupo que no es número`, () => updateDoc(doc(db(uid), 'Usuarios/tPro'), { 'subscripcion_actual.cantidad_servicios': 'muchos' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}arranca el registro sin fecha de fin`, () => updateDoc(doc(db(uid), 'Subscripciones/sg'), { fecha_inicio: ahora, pendiente_inicio: false }), esAdmin)
  await caso(`${quien}: NO reutiliza una cortesía vieja del mismo taller`, () => updateDoc(doc(db(uid), 'Usuarios/tCortesiaVieja'), { subscripcion_actual: { ...CORTESIA, uid: 'scVieja' } }), false)
  await caso(`${quien}: ${si(esAdmin)}borra un usuario`, () => deleteDoc(doc(db(uid), 'Usuarios/cliente')), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}crea personal (Certificador)`, () => setDoc(doc(db(uid), 'Usuarios/nuevoCert'), { typeUser: 'Certificador' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}convierte un cliente en Soporte`, () => updateDoc(doc(db(uid), 'Usuarios/cliente'), { typeUser: 'Soporte' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}cambia el rol de un certificador`, () => updateDoc(doc(db(uid), 'Usuarios/cert'), { typeUser: 'Cliente' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}edita un plan`, () => updateDoc(doc(db(uid), 'Planes/p1'), { monto: 30 }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}edita una categoría`, () => updateDoc(doc(db(uid), 'Categorias/c1'), { nombre: 'Frenos y ABS' }), esAdmin)
  await caso(`${quien}: ${si(esAdmin)}guarda la tasa BCV`, () => setDoc(doc(db(uid), 'TasasBCV/2026-12-22'), { tasa: 100 }), esAdmin)

  // Nadie
  await caso(`${quien}: NO da una cortesía a nombre de otro`, () => setDoc(doc(db(uid), 'Subscripciones/c3'), { ...CORTESIA, uid: 'c3', cortesia: { motivo: 'x', otorgado_por_uid: 'otro' } }), false)
  await caso(`${quien}: NO cambia quién dio una cortesía`, () => updateDoc(doc(db(uid), 'Subscripciones/sc'), { 'cortesia.otorgado_por_uid': 'alguienMas' }), false)
  await caso(`${quien}: NO le quita la marca a una cortesía`, () => updateDoc(doc(db(uid), 'Subscripciones/sc'), { es_cortesia: false }), false)
  await caso(`${quien}: NO borra una cortesía`, () => deleteDoc(doc(db(uid), 'Subscripciones/sc')), false)
  await caso(`${quien}: NO escribe en Admins`, () => setDoc(doc(db(uid), 'Admins/nuevo'), { email: 'n@x.com' }), false)
  await caso(`${quien}: NO escribe en Personal`, () => setDoc(doc(db(uid), 'Personal/nuevo'), { activo: true, rol: 'Admin' }), false)
}

// Sin ser personal
for (const [quien, uid] of [['taller', 'tGratis'], ['cliente', 'cliente']]) {
  await caso(`${quien}: lee su propia ficha`, () => getDoc(doc(db(uid), `Usuarios/${uid}`)), true)
  await caso(`${quien}: NO se pone una cortesía`, () => updateDoc(doc(db(uid), `Usuarios/${uid}`), { subscripcion_actual: CORTESIA }), false)
  await caso(`${quien}: NO crea un pago aprobado`, () => setDoc(doc(db(uid), 'Subscripciones/x'), { status: 'Aprobado', monto: 0 }), false)
  await caso(`${quien}: NO enciende servicios`, () => updateDoc(doc(db(uid), 'Servicios/sv1'), { estatus: true }), false)
  await caso(`${quien}: NO se marca como prueba`, () => updateDoc(doc(db(uid), `Usuarios/${uid}`), { es_prueba: true }), false)
  await caso(`${quien}: NO marca como prueba un servicio`, () => updateDoc(doc(db(uid), 'Servicios/sv1'), { es_prueba: true }), false)
  await caso(`${quien}: NO marca como prueba una solicitud`, () => setDoc(doc(db(uid), 'Solicitudes/sol2'), { es_prueba: true }), false)
}

await env.cleanup()
console.log(fallas ? `\n${fallas} FALLAS` : '\nTodo correcto')
process.exit(fallas ? 1 : 0)
