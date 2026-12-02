# SERPA Operations HUB V26.4

- Recuperación automática de tareas activas sin responsable cuyo último cambio de asignación auditado identifica al socio reincorporado.
- Alta y recuperación en una transacción SQL, RPC exclusiva de service_role; autorización de administrador en la ruta existente.
- La migración también recupera tareas de socios que ya pertenecen al equipo. No modifica tareas completadas ni asignadas a otro usuario.
- No se infiere propietario cuando falta auditoría. Se exige evidencia auditada de baja previa; una desasignación manual de un antiguo socio también puede recuperarse: revisar el resultado de la consulta previa antes de ejecutar.
- Instalar 014 después de 012 y 013, luego desplegar el ZIP. No modificar SMTP ni variables.
- Validación local de sintaxis TypeScript y ZIP; sin prueba de base de datos ni build completo.
