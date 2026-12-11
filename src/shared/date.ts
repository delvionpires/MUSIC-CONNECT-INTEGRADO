// Adaptado de Primeiro-APP/src/utils/formatters.ts para datas civis ISO.
export function formatDatePtBr(date: string) {
  return date.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1')
}
