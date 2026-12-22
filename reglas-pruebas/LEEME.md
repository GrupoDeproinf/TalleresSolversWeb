# Pruebas de las reglas de Firestore y Storage

Prueban `firestore.rules` y `storage.rules` con cada tipo de cuenta (admin,
certificador, soporte, personal antiguo, taller, cliente, sin sesión) en el
emulador de Firebase. No tocan la base real.

```
cd reglas-pruebas
npm i --no-save @firebase/rules-unit-testing firebase
cp ../firestore.rules ../storage.rules .
npx firebase-tools@13.35.1 emulators:exec --only firestore,storage --project demo-solvers "node probar.mjs . && node probar-permisos.mjs ."
```

(firebase-tools 15 pide Java 21; la 13 funciona con Java 17.)

`probar-permisos.mjs` (versión 2 de las reglas) prueba qué puede ESCRIBIR cada
rol: el administrador todo; Certificador y Soporte lo de su día a día, pero no
validar o borrar pagos, alargar planes, dar cortesías ni tocar fichas del
personal. Siembra `Planes/IPbc9VN1kmvIwrZHzNpd` (el plan gratis que usan las
reglas y el servidor).
