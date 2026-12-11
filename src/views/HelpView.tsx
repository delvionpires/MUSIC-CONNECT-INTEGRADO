import React, { useEffect, useState } from 'react';
import {
  HelpCircle,
  Calendar,
  Music,
  Share2,
  Printer,
  ShieldCheck,
  Phone,
  Mail,
  BookOpen,
  CheckCircle2,
  Lock,
  Terminal,
  Edit2,
  Save,
} from 'lucide-react';
import { doc, getDoc, setDoc, serverTimestamp } from '../services/records';
import { db } from '../firebase/config';
import { useAuth } from '../context/AuthContext';
import { LogoPlaceholder } from '../components/LogoPlaceholder';

export const HelpView: React.FC = () => {
  const { isAdmin } = useAuth();

  const [contactEmail, setContactEmail] = useState('lideranca@example.test');
  const [contactPhone, setContactPhone] = useState('');
  const [leadershipNotes, setLeadershipNotes] = useState(
    'Para dúvidas sobre ensaios, trocas de escala ou pedidos de ausência, avise o coordenador com pelo menos 48h de antecedência.'
  );
  const [editingSettings, setEditingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Load leadership contact from Firestore settings/main
  useEffect(() => {
    async function loadSettings() {
      try {
        const snap = await getDoc(doc(db, 'settings', 'main'));
        if (snap.exists()) {
          const data = snap.data();
          if (data.contactEmail) setContactEmail(data.contactEmail);
          if (data.contactPhone) setContactPhone(data.contactPhone);
          if (data.leadershipNotes) setLeadershipNotes(data.leadershipNotes);
        }
      } catch (err) {
        console.warn('Configurações ainda não inicializadas:', err);
      }
    }
    loadSettings();
  }, []);

  const handleSaveContact = async () => {
    try {
      await setDoc(
        doc(db, 'settings', 'main'),
        {
          ministryName: 'MAVN Music Connect',
          contactEmail,
          contactPhone,
          leadershipNotes,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setEditingSettings(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
    } catch (err) {
      console.error('Erro ao salvar contato:', err);
    }
  };

  return (
    <div className="space-y-8 pb-16 max-w-5xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
          <HelpCircle className="text-blue-700" size={26} />
          <span>Central de Ajuda & Orientações</span>
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 mt-1">
          Guia de uso do MAVN Music Connect para voluntários, músicos, ministros e coordenação.
        </p>
      </div>

      {/* Leadership Contact Card */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <Mail size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Contato da Coordenação / Coordenador(a)
              </h2>
              <p className="text-xs text-slate-500">
                Canal direto para dúvidas, justificativas e solicitação de novos acessos.
              </p>
            </div>
          </div>

          {isAdmin && !editingSettings && (
            <button
              onClick={() => setEditingSettings(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg border border-blue-200 self-start"
            >
              <Edit2 size={13} />
              <span>Editar Contatos</span>
            </button>
          )}
        </div>

        {saveSuccess && (
          <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
            <CheckCircle2 size={14} />
            <span>Dados de contato do(a) Coordenador(a) atualizados com sucesso!</span>
          </div>
        )}

        {editingSettings ? (
          <div className="space-y-3 pt-2 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  E-mail de Contato
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Telefone / WhatsApp da Coordenação
                </label>
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Aviso / Orientação aos Membros
              </label>
              <textarea
                rows={2}
                value={leadershipNotes}
                onChange={(e) => setLeadershipNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSettings(false)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 font-semibold"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveContact}
                className="px-4 py-1.5 bg-blue-700 text-white rounded-lg font-semibold flex items-center gap-1.5"
              >
                <Save size={14} />
                <span>Salvar Contato</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 text-xs">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-3">
              <Mail className="text-blue-600" size={18} />
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  E-mail Oficial
                </span>
                <span className="font-semibold text-slate-800 text-xs">
                  {contactEmail}
                </span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-center gap-3">
              <Phone className="text-emerald-600" size={18} />
              <div>
                <span className="text-[10px] text-slate-400 uppercase font-bold block">
                  Telefone / WhatsApp
                </span>
                <span className="font-semibold text-slate-800 text-xs">
                  {contactPhone}
                </span>
              </div>
            </div>

            {leadershipNotes && (
              <div className="sm:col-span-2 text-slate-600 italic bg-blue-50/50 p-3 rounded-xl border border-blue-100">
                "{leadershipNotes}"
              </div>
            )}
          </div>
        )}
      </section>

      {/* User Guides Accordion / Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Guide 1: Acesso e Login */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <ShieldCheck size={18} className="text-blue-700" />
            <span>Como Entrar e Solicitar Acesso</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            A demonstração usa dados temporários. Para entrar no ambiente local, abra Gestão com o servidor em execução.
          </p>
          <ul className="list-disc list-inside text-slate-600 space-y-1">
            <li>Use um endereço fictício terminado em @example.test.</li>
            <li>Se for seu primeiro acesso, seu status ficará como <em>Aguardando Aprovação</em>.</li>
            <li>A administração verifica o vínculo antes de liberar o acesso.</li>
          </ul>
        </div>

        {/* Guide 2: Escalas e Disponibilidade */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Calendar size={18} className="text-blue-700" />
            <span>Disponibilidade e Confirmação de Escala</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Mantenha suas confirmações em dia para que o(a) Coordenador(a) possa organizar os cultos e ensaios:
          </p>
          <ul className="list-disc list-inside text-slate-600 space-y-1">
            <li>Na aba <strong>Escalas e Eventos</strong> ou na <strong>Página Inicial</strong>, localize o serviço.</li>
            <li>Marque sua <strong>Disponibilidade</strong> prévia ("Disponível", "Indisponível" ou "Dúvida").</li>
            <li>Ao ser escalado, clique no botão <strong>Confirmar</strong> ou <strong>Indisponível</strong>.</li>
            <li>Você só pode alterar seu próprio status individual de presença.</li>
          </ul>
        </div>

        {/* Guide 3: Repertórios e Biblioteca */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Music size={18} className="text-blue-700" />
            <span>Repertórios de Louvor e Músicas</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Os repertórios organizam a sequência de cada culto e podem ser vinculados aos eventos:
          </p>
          <ul className="list-disc list-inside text-slate-600 space-y-1">
            <li>Modelos estruturados: <strong>Quintas-feiras</strong> (3 músicas + Oferta + Pós-palavra) e <strong>Domingos</strong> (4 músicas + Oferta + Pós-palavra).</li>
            <li>Acesse a <strong>Biblioteca de Músicas</strong> para buscar canções por nome e tom.</li>
            <li>Administradores com segundo fator podem adicionar, reordenar e editar canções.</li>
            <li>Notas privadas são visíveis exclusivamente para administradores com segundo fator.</li>
          </ul>
        </div>

        {/* Guide 4: Impressão e WhatsApp */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Share2 size={18} className="text-emerald-600" />
            <span>Impressão Limpa e Envio para WhatsApp</span>
          </div>
          <p className="text-slate-600 leading-relaxed">
            Compartilhe informações com facilidade e sem poluição visual:
          </p>
          <ul className="list-disc list-inside text-slate-600 space-y-1">
            <li><strong>Botão WhatsApp:</strong> Gera uma mensagem formatada com emojis e detalhes e abre o WhatsApp apenas quando você clica. Não há envios automáticos nem custos.</li>
            <li><strong>Botão Imprimir:</strong> Oculta botões, barras e menus para gerar uma folha A4 limpa e profissional.</li>
            <li>Notas confidenciais e registros de auditoria nunca são expostos nas mensagens ou impressões para membros comuns.</li>
          </ul>
        </div>
      </div>


      <section className="bg-slate-900 text-white rounded-3xl p-6 space-y-3">
        <h2 className="text-lg font-bold">Gestão e segurança</h2>
        <p>Para revisar vínculos, acesse Gestão, valide o segundo fator e escolha a operação desejada. Confira a pessoa e o escopo antes de confirmar.</p>
        <p>A confirmação da escala indica que o integrante aceitou o compromisso. A equipe registra a presença no relatório do evento.</p>
        <p>Envie devocionais de autoria humana para revisão. As permissões de revisão e publicação são concedidas separadamente.</p>
      </section>
    </div>
  );
};
