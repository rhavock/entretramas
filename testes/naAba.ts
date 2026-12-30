// Uma aba do site, sem as telas: só o estado e a sincronização. Os testes abrem várias, em molduras, sobre a mesma guarda.
import { agendarSinc, prepararSinc, sincronizar } from '../src/sinc'
import { descargas, salvarJa, useApp } from '../src/store'

const aba = { useApp, salvarJa, descargas, sincronizar, prepararSinc, agendarSinc }
export type Aba = typeof aba
;(window as unknown as { aba: Aba }).aba = aba
