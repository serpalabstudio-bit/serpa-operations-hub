# V26.3 — Reincorporación de socios
- Busca cuentas Auth existentes por correo, con paginación.
- Solo bloquea duplicados en la organización actual.
- Reutiliza el ID y conserva perfil, credenciales e histórico; solicita recuperación por correo al reincorporar.
- Los socios nuevos conservan el flujo de invitación. Capacidad inicial 5 h y etiqueta automática según migración 010.
- No requiere SQL adicional si 012 y 013 están instaladas. No se restauran tareas transferidas.
- No se garantiza entrega de correo ni se modifica la configuración SMTP.
- Pendiente prueba de integración y compilación completa.
