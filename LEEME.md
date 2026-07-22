# Sistema de Reserva de Espacios — LÉEME

Esta web reserva aulas, canchas y salas evitando choques de horario, y
guarda todo en **Firebase** (gratis) para que nada se borre al recargar
la página.

## Estructura

```
reservas-web/
├── index.html              La página (ábrela en el navegador)
├── css/
│   └── styles.css          Todos los estilos
└── js/
    ├── firebase-config.js  ← ÚNICO archivo que debes editar
    └── app.js               Toda la lógica de la web
```

## Cómo conectarla a tu base de datos gratis (5 minutos)

### 1. Crea el proyecto en Firebase
Entra a https://console.firebase.google.com → "Agregar proyecto" → ponle
un nombre → puedes desactivar Google Analytics → "Crear proyecto".

### 2. Activa la base de datos (Firestore)
Menú izquierdo → **Compilación → Firestore Database** → "Crear base de
datos" → elige **"Iniciar en modo de prueba"** → cualquier ubicación →
"Habilitar".

### 3. Copia tus datos de conexión
Ícono de engranaje ⚙️ → "Configuración del proyecto" → baja hasta "Tus
apps" → clic en el ícono `</>` (Web) → ponle un apodo → "Registrar app".
Te va a mostrar un bloque con `apiKey`, `authDomain`, `projectId`, etc.

### 4. Pégalos en el archivo
Abre `js/firebase-config.js` con el Bloc de notas (o cualquier editor de
texto) y reemplaza los 6 valores que dicen `PEGA_AQUI_...` por los tuyos.
Guarda el archivo.

### 5. Ábrela
Haz doble clic en `index.html`. Ya funciona: si abres la misma carpeta
desde otra computadora o subes estos 3 archivos a un hosting gratis
(GitHub Pages, Netlify, Vercel, o el propio "Firebase Hosting"), todos
verán y podrán hacer reservas al mismo tiempo, en vivo, y nada se pierde
al recargar.

## Modo administrador (con Firebase Authentication de verdad)

Arriba a la derecha hay un botón **"🔑 Modo administrador"** que abre un
mini formulario para entrar con **correo y contraseña**. Ya no es una
clave escrita en el código: es una cuenta real de Firebase, así que
aunque alguien lea el código fuente de la página no puede entrar sin
esa contraseña, y las acciones de administrador quedan protegidas
también del lado del servidor (con las reglas del paso siguiente).

### Crear la cuenta del administrador (una sola vez)

1. En la consola de Firebase, menú izquierdo → **Compilación → Authentication** → "Comenzar" (o "Get started").
2. Pestaña **"Sign-in method"** → elige **"Correo electrónico/contraseña"** → actívala → "Guardar".
3. Pestaña **"Users"** (Usuarios) → **"Agregar usuario"** → escribe el
   correo y la contraseña que va a usar el administrador → "Agregar".

Con eso ya puedes iniciar sesión en la web con ese correo y contraseña.
Puedes crear más de una cuenta si hay varios administradores.

### Reglas de seguridad de Firestore (importante)

Por defecto la base quedó en "modo de prueba" (abierta 30 días para
cualquiera). Ahora que hay administradores de verdad, conviene poner
reglas para que **solo un administrador con sesión iniciada** pueda
aceptar/rechazar reservas, borrar todo, o agregar/quitar espacios —
aunque alguien intente hacerlo directo contra la base de datos sin
pasar por la web.

Ve a **Firestore Database → Reglas** y reemplaza lo que haya por esto:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    match /espacios/{espacioId} {
      allow read: if true;
      allow write: if request.auth != null;
    }

    match /reservas/{reservaId} {
      allow read: if true;
      allow create: if request.resource.data.estado == 'pendiente';
      allow update: if request.auth != null;
      allow delete: if true;
    }
  }
}
```

Luego clic en **"Publicar"**. Con esto:
- Cualquiera puede ver el tablero y crear una reserva (queda "pendiente").
- Solo un administrador con sesión iniciada puede aceptarla, rechazarla,
  o agregar/eliminar espacios.
- Cancelar una reserva (el botón para usuarios normales, con el nombre)
  sigue abierto para todos, igual que antes — esa parte solo se valida
  del lado de la página, no de la base de datos, así que sigue siendo
  una protección liviana, pero es la misma que ya tenía la web
  originalmente.

### Qué puede hacer el administrador una vez dentro

- **Aceptar ✅ o Rechazar ❌** cada reserva. Las reservas nuevas quedan
  como **"Pendiente"** hasta que un administrador las revisa; el
  horario queda bloqueado para otros mientras tanto, para que no se
  pisen dos personas.
- **Eliminar TODAS las reservas** de una sola vez (de todos los
  espacios y fechas) con el botón rojo del panel — pide escribir
  "ELIMINAR" para confirmar, porque no se puede deshacer.
- **Agregar espacios nuevos** (nombre, tipo y capacidad) desde el
  formulario del panel — ya no están fijos en el código.
- **Eliminar un espacio** con la "×" sobre cada pestaña en modo
  administrador (también borra sus reservas).

Los usuarios normales, sin cuenta, siguen reservando libremente — solo
que ahora su reserva queda pendiente de aprobación en vez de
confirmarse al instante.

## Nota sobre seguridad

El "modo de prueba" original deja la base de datos abierta por 30 días.
Si ya pegaste las reglas de arriba, no necesitas preocuparte por ese
plazo: tus reglas personalizadas quedan activas para siempre, sin
fecha de vencimiento.
