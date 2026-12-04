/** Estados del turno (RN-08) con etiqueta y color consistentes en toda la app. */
export const ESTADOS = {
  pendiente: { etiqueta: 'Pendiente', color: '#dc6803', fondo: '#fffaeb', borde: '#fedf89' },
  confirmado: { etiqueta: 'Confirmado', color: '#2557e1', fondo: '#eff5ff', borde: '#bfd5fe' },
  atendido: { etiqueta: 'Atendido', color: '#079455', fondo: '#ecfdf3', borde: '#abefc6' },
  ausente: { etiqueta: 'Ausente', color: '#d92d20', fondo: '#fef3f2', borde: '#fecdca' },
  cancelado: { etiqueta: 'Cancelado', color: '#6b778b', fondo: '#f2f4f7', borde: '#d0d5dd' },
};

export const LISTA_ESTADOS = Object.entries(ESTADOS).map(([valor, e]) => ({ valor, ...e }));

export const SOLICITANTES = [
  { valor: 'paciente', etiqueta: 'Paciente' },
  { valor: 'profesional', etiqueta: 'Profesional' },
  { valor: 'clinica', etiqueta: 'Clínica' },
];

export const ACCIONES_HISTORIAL = {
  alta: 'Turno registrado',
  reprogramacion: 'Turno reprogramado',
  modificacion: 'Motivo modificado',
  confirmacion: 'Turno confirmado',
  asistencia: 'Asistencia registrada',
  correccion_asistencia: 'Asistencia corregida',
  cancelacion: 'Turno cancelado',
};
