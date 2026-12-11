// O build de produção também é uma demonstração local.
export function fixturesEnabled(mode: string, source?: string) {
  return ['development', 'test', 'production'].includes(mode)
    && (source === undefined || source === 'fixture')
}
