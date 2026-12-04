# Base de datos

| Archivo | Contenido |
|---|---|
| `schema.sql` | Estructura completa: tablas, índices, restricciones de exclusión (turnos sin superposición), funciones `ahora_ar()`, `hoy_ar()`, `normalizar_texto()` y el trigger que vuelve inmutable el historial de turnos. |
| `seed.sql` | Roles, catálogos, consultorios, profesionales con horarios, pacientes y ~500 turnos generados relativos a la fecha actual. |

```bash
npm run db:setup     # crea la base si no existe y carga todo (solo si está vacía)
npm run db:reset     # borra el schema public y vuelve a crear todo
node scripts/db-setup.js --reset --yes --sin-demo   # solo estructura y roles
```

Los usuarios del seed se insertan con un hash provisorio y `db-setup.js` les
asigna la contraseña demo con bcrypt: no hay hashes en el repositorio.

Requiere la extensión `btree_gist` (incluida en PostgreSQL; el schema la crea).

## Modelo

- `usuarios` (rol, `profesional_id` opcional, `sesion_version` para invalidar sesiones, `debe_cambiar_password`)
- `profesionales` · `profesional_especialidades` (matrícula, principal) · `profesional_consultorios`
- `horarios_profesionales` (día ISO 1–6, franja, consultorio) · `indisponibilidades` (días completos o una franja)
- `especialidades` · `consultorios` · `consultorio_especialidades` · `obras_sociales` · `feriados`
- `pacientes` · `paciente_obras_sociales` (número de afiliado)
- `turnos` (estado, motivo, cancelación, auditoría) · `turno_historial` (inmutable)
- `password_resets` (token hasheado, vencimiento, uso único)
