import React, { forwardRef } from 'react';
import { MinistryEvent, Repertoire, ScheduleItem } from '../types';
import { formatDatePtBr } from '../utils/formatters';

interface SchedulePrintDocumentProps {
  event: MinistryEvent;
  schedules: ScheduleItem[];
  repertoire?: Repertoire | null;
}

export const SchedulePrintDocument = forwardRef<HTMLDivElement, SchedulePrintDocumentProps>(
  ({ event, schedules, repertoire }, ref) => {
    const formattedDate = formatDatePtBr(event.date);
    const generationDate = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    return (
      <div
        ref={ref}
        className="bg-white text-slate-900 p-8 max-w-4xl mx-auto font-sans print:p-6 print:m-0 print:max-w-none text-sm leading-normal"
        style={{ color: '#0f172a' }}
      >
        {/* Document Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-6 flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="font-black text-xl tracking-tight uppercase text-sky-800">
                MAVN Music Connect
              </span>
              <span className="text-xs bg-slate-900 text-white font-bold px-2 py-0.5 rounded-sm uppercase tracking-wider">
                Documento de Ensaio
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-950">
              {event.title}
            </h1>
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider mt-0.5">
              {event.type}
            </p>
          </div>

          <div className="text-right text-xs text-slate-600">
            <p className="font-bold text-slate-900">Emissão: {generationDate}</p>
            <p className="text-[11px] text-slate-500">Documento Oficial para Ensaio e Palco</p>
          </div>
        </div>

        {/* Vital Event Information */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-100 rounded-xl mb-6 text-xs border border-slate-300">
          <div>
            <span className="font-bold text-slate-500 uppercase tracking-wider block text-[10px]">
              Data do Evento
            </span>
            <span className="font-extrabold text-sm text-slate-900">{formattedDate}</span>
          </div>

          <div>
            <span className="font-bold text-slate-500 uppercase tracking-wider block text-[10px]">
              Horário do Culto
            </span>
            <span className="font-extrabold text-sm text-slate-900">
              {event.startTime} {event.endTime ? `às ${event.endTime}` : ''}
            </span>
          </div>

          <div>
            <span className="font-bold text-slate-500 uppercase tracking-wider block text-[10px]">
              Local / Templo
            </span>
            <span className="font-extrabold text-sm text-slate-900">{event.location}</span>
          </div>

          <div>
            <span className="font-bold text-slate-500 uppercase tracking-wider block text-[10px]">
              Passagem de Som / Ensaio
            </span>
            <span className="font-extrabold text-sm text-sky-800">
              {event.rehearsalTimes || 'Conforme agendamento'}
            </span>
          </div>
        </div>

        {/* Event Notes / Uniform Guidelines if present */}
        {event.notes && (
          <div className="mb-6 p-3 bg-amber-50 rounded-xl border border-amber-300 text-xs">
            <span className="font-black text-amber-900 uppercase tracking-wider block text-[10px] mb-0.5">
              Orientações da Liderança & Uniforme
            </span>
            <p className="text-slate-800">{event.notes}</p>
          </div>
        )}

        {/* Section: Scaled Team */}
        <section className="mb-6">
          <div className="flex items-center justify-between pb-1.5 border-b-2 border-slate-300 mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
              1. Escala Oficial da Equipe ({schedules.length} voluntários)
            </h2>
            <span className="text-[11px] font-semibold text-slate-500">
              Ordene a passagem de som de acordo com as funções
            </span>
          </div>

          {schedules.length === 0 ? (
            <p className="text-xs text-slate-500 italic py-2">
              Nenhum voluntário cadastrado nesta escala.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-200 border-b border-slate-300 text-slate-800 font-bold uppercase text-[10px]">
                  <th className="py-2 px-3">Função Musical</th>
                  <th className="py-2 px-3">Voluntário(a) Escalado(a)</th>
                  <th className="py-2 px-3 text-right">Status de Presença</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {schedules.map((item, idx) => (
                  <tr key={item.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    <td className="py-2 px-3 font-bold text-sky-900">{item.roleName}</td>
                    <td className="py-2 px-3 font-semibold text-slate-900">{item.memberName}</td>
                    <td className="py-2 px-3 text-right">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          item.status === 'Confirmado'
                            ? 'bg-emerald-100 text-emerald-900'
                            : item.status === 'Solicitou Troca'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-200 text-slate-800'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        {/* Section: Repertoire & Song List */}
        <section className="mb-6">
          <div className="flex items-center justify-between pb-1.5 border-b-2 border-slate-300 mb-3">
            <h2 className="text-sm font-black uppercase tracking-wider text-slate-900">
              2. Repertório Oficial de Louvor
            </h2>
            {repertoire && (
              <span className="text-[11px] font-bold text-sky-800">
                {repertoire.title}
              </span>
            )}
          </div>

          {repertoire && repertoire.songs && repertoire.songs.length > 0 ? (
            <div className="space-y-4">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-200 border-b border-slate-300 text-slate-800 font-bold uppercase text-[10px]">
                    <th className="py-2 px-3 w-10 text-center">#</th>
                    <th className="py-2 px-3">Título da Música</th>
                    <th className="py-2 px-3 w-20 text-center">Tom</th>
                    <th className="py-2 px-3">Ministro / Vocal Líder</th>
                    <th className="py-2 px-3">Observações de Arranjo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {repertoire.songs.map((song, i) => (
                    <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                      <td className="py-2 px-3 font-black text-center text-slate-500">
                        {song.position || i + 1}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-950">
                        <div>{song.title}</div>
                        {song.youtubeUrl && (
                          <div className="text-[10px] text-sky-700 font-normal">
                            Link: {song.youtubeUrl}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 font-black text-center text-sky-900 bg-sky-50">
                        {song.key || '-'}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-800">
                        {song.minister || 'Equipe Geral'}
                      </td>
                      <td className="py-2 px-3 text-slate-600 text-[11px]">
                        {song.notes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Special worship moments (Offering and Post-Sermon) */}
              {(repertoire.offeringSong || repertoire.postSermonSong) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                  {repertoire.offeringSong && (
                    <div className="p-3 bg-purple-50 rounded-xl border border-purple-200">
                      <span className="font-bold text-purple-900 block text-[10px] uppercase tracking-wider">
                        Música do Ofertório / Dízimo
                      </span>
                      <p className="font-black text-slate-900 text-sm mt-0.5">
                        {repertoire.offeringSong.title}
                      </p>
                      <div className="text-[11px] text-purple-800 font-bold mt-1">
                        Tom: {repertoire.offeringSong.key || 'Padrão'}{' '}
                        {repertoire.offeringSong.minister ? `• Ministro: ${repertoire.offeringSong.minister}` : ''}
                      </div>
                      {repertoire.offeringSong.notes && (
                        <p className="text-[10px] text-slate-600 mt-1">{repertoire.offeringSong.notes}</p>
                      )}
                    </div>
                  )}

                  {repertoire.postSermonSong && (
                    <div className="p-3 bg-teal-50 rounded-xl border border-teal-200">
                      <span className="font-bold text-teal-900 block text-[10px] uppercase tracking-wider">
                        Música de Apelo / Pós-Mensagem
                      </span>
                      <p className="font-black text-slate-900 text-sm mt-0.5">
                        {repertoire.postSermonSong.title}
                      </p>
                      <div className="text-[11px] text-teal-800 font-bold mt-1">
                        Tom: {repertoire.postSermonSong.key || 'Padrão'}{' '}
                        {repertoire.postSermonSong.minister ? `• Ministro: ${repertoire.postSermonSong.minister}` : ''}
                      </div>
                      {repertoire.postSermonSong.notes && (
                        <p className="text-[10px] text-slate-600 mt-1">{repertoire.postSermonSong.notes}</p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Repertoire General Notes (Public notes only) */}
              {repertoire.notes && (
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs text-slate-700">
                  <span className="font-bold uppercase tracking-wider text-[10px] text-slate-500 block mb-0.5">
                    Instruções Musicais Gerais do Repertório
                  </span>
                  <p>{repertoire.notes}</p>
                </div>
              )}
            </div>
          ) : (
            <div className="p-4 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500 italic">
              Nenhum repertório oficialmente cadastrado ou vinculado para este evento.
            </div>
          )}
        </section>

        {/* Document Footer */}
        <div className="mt-8 pt-4 border-t border-slate-300 flex items-center justify-between text-[10px] text-slate-500">
          <span>@ 2026 MAVN Music Connect • Ministério de Louvor & Adoração</span>
          <span>Impresso para ensaio e consulta presencial</span>
        </div>
      </div>
    );
  }
);

SchedulePrintDocument.displayName = 'SchedulePrintDocument';
