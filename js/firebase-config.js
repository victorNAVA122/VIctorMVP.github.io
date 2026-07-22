// firebase-config.js
//
// ÚNICO archivo que necesitas editar.
// Pega aquí los datos que te da Firebase cuando registras tu app web
// (Configuración del proyecto → Tus apps → ícono </>).
//
// Mientras tenga los valores "PEGA_AQUI_..." la web mostrará un aviso
// y no podrá guardar reservas.

const firebaseConfig = {
  apiKey: "AIzaSyCZCo6KjUSxcip2PwlRnGPbjkI1zwBpWBE",
  authDomain: "reserva-ca38e.firebaseapp.com",
  projectId: "reserva-ca38e",
  storageBucket: "reserva-ca38e.firebasestorage.app",
  messagingSenderId: "503613085858",
  appId: "1:503613085858:web:ddd00c430195287502dffb"
};

// El "Modo administrador" ahora usa Firebase Authentication de verdad
// (correo + contraseña), no una clave escrita en el código. Para crear
// la cuenta del administrador, sigue los pasos de la sección
// "Modo administrador" en LEEME.md.
