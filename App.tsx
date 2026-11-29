import React, { useState, useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, Download, Sparkles, Cloud, CloudOff } from 'lucide-react';
import CalendarGrid from './components/CalendarGrid';
import EventEditor from './components/EventEditor';
import type { AppData, ChurchEvent } from './types';
import { HARD_DEFAULT_CONFIG } from './data/defaults';
import { defaultData, loadData, saveData, parseBackup, serializeBackup, restoreSeptemberSchedule } from './services/storage';
import { generateMonthSchedule, getNextMonthStr, findLatestScheduledMonth } from './services/scaleEngine';

const CLOUD_STATE_KEY = 'app_state_v1';

const App: React.FC = () => {
  const [initial] = useState(() => {
    try {
      return { data: loadData(localStorage), error: '' };
    } catch {
      return { data: defaultData(), error: 'Não foi possível ler os dados salvos.' };
    }
  });

  const [appData, setAppData] = useState<AppData>(initial.data);
  const [notice, setNotice] = useState('');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [cloudVersion, setCloudVersion] = useState<number>(0);
  const [isDownloading, setIsDownloading] = useState(false);

  const { events, people, config: uiConfig } = appData;
  const currentDate = new Date(appData.lastDate);

  function update<K extends keyof AppData>(key: K, value: React.SetStateAction<AppData[K]>) {
    setAppData(prev => ({
      ...prev,
      [key]: typeof value === 'function' ? (value as (old: AppData[K]) => AppData[K])(prev[key]) : value
    }));
  }

  const setEvents = (value: React.SetStateAction<ChurchEvent[]>) => update('events', value);
  const setPeople = (value: string[]) => update('people', value);
  const setCurrentDate = (date: Date) => update('lastDate', date.toISOString());

  const [zoomLevel] = useState(0.7);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const isMouseDownRef = useRef(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const [editorState, setEditorState] = useState<{ isOpen: boolean; date: string; event?: ChurchEvent }>({
    isOpen: false,
    date: ''
  });

  // Salvar no localStorage sempre que appData mudar
  useEffect(() => {
    try {
      saveData(localStorage, appData);
    } catch (e) {
      console.error('Falha ao salvar no localStorage', e);
    }
  }, [appData]);

  // Monitorar status online/offline
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Sincronização automática com Cloudflare KV sempre que online
  useEffect(() => {
    if (!isOnline) return;

    let stopped = false;
    async function syncCloud() {
      if (stopped) return;
      setIsSyncing(true);
      try {
        // Tenta buscar o estado remoto primeiro
        const getRes = await fetch('/api/state', { method: 'GET', signal: AbortSignal.timeout(6000) });
        if (getRes.ok) {
          const remote = await getRes.json();
          if (remote?.data && remote.version > cloudVersion) {
            // Versão da nuvem mais recente
            const merged = restoreSeptemberSchedule(remote.data);
            setAppData(merged);
            setCloudVersion(remote.version);
            setIsSyncing(false);
            return;
          }
        }

        // Envia o estado local atualizado
        const putRes = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: cloudVersion, data: appData }),
          signal: AbortSignal.timeout(6000)
        });
        if (putRes.ok) {
          const updated = await putRes.json();
          if (updated?.version) setCloudVersion(updated.version);
        }
      } catch {
        // Modo offline transparente: não interrompe a usabilidade
      } finally {
        if (!stopped) setIsSyncing(false);
      }
    }

    const timer = setTimeout(syncCloud, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [appData, isOnline]);

  // AÇÃO PRINCIPAL: Gerar escala do próximo mês
  const handleGenerateNextMonth = () => {
    // Localiza o último mês que já tem escalas ou usa o mês atual exibido
    const latestMonth = findLatestScheduledMonth(events, currentDate);
    const nextMonthStr = getNextMonthStr(latestMonth);

    // Gera os cultos completos do próximo mês com base nas regras canônicas da igreja
    const newMonthEvents = generateMonthSchedule(nextMonthStr, events, people);

    // Adiciona os novos eventos sem duplicar
    setEvents(prev => {
      const existingIds = new Set(newMonthEvents.map(e => e.id));
      const filtered = prev.filter(e => !existingIds.has(e.id) && !e.date.startsWith(`${nextMonthStr}-`));
      return [...filtered, ...newMonthEvents];
    });

    // Move a navegação visual para o novo mês gerado
    const [y, m] = nextMonthStr.split('-').map(Number);
    setCurrentDate(new Date(y, m - 1, 1));

    const monthName = new Date(y, m - 1, 1).toLocaleString('pt-BR', { month: 'long', year: 'numeric' });
    setNotice(`Escala de ${monthName} gerada com sucesso!`);
  };

  const handleExport = async () => {
    const element = document.getElementById('printable-content');
    if (!element || isDownloading) return;
    setIsDownloading(true);
    try {
      const { exportSchedule } = await import('./services/exportSchedule');
      await exportSchedule(element, currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' }), 'png');
    } catch {
      setNotice('Não foi possível exportar a imagem.');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, select, textarea, [role="button"]')) return;
    isMouseDownRef.current = true;
    dragStart.current = { x: e.clientX - panOffset.x, y: e.clientY - panOffset.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isMouseDownRef.current) {
      if (!isDragging) setIsDragging(true);
      setPanOffset({
        x: e.clientX - dragStart.current.x,
        y: e.clientY - dragStart.current.y
      });
    }
  };

  const handleMouseUp = () => {
    isMouseDownRef.current = false;
    setIsDragging(false);
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[#2b2b2b]">
      {/* Editor Modal de Culto */}
      <EventEditor
        isOpen={editorState.isOpen}
        onClose={() => setEditorState(prev => ({ ...prev, isOpen: false }))}
        date={editorState.date}
        event={editorState.event}
        onSave={ev =>
          setEvents(prev => {
            const idx = prev.findIndex(e => e.id === ev.id);
            if (idx >= 0) {
              const upd = [...prev];
              upd[idx] = ev;
              return upd;
            }
            return [...prev, ev];
          })
        }
        people={people}
        onUpdatePeople={setPeople}
        onDelete={id => setEvents(prev => prev.filter(e => e.id !== id))}
      />

      {/* Cabeçalho Minimalista e Direto ao Ponto */}
      <header className="h-14 bg-white border-b border-gray-200 flex items-center justify-between px-4 shrink-0 z-50 shadow-sm print:hidden">
        {/* Lado Esquerdo: Logo e Navegação de Mês */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="material-icons-round text-rose-600 text-2xl">church</span>
            <h1 className="font-bold text-gray-800 text-sm hidden sm:block tracking-tight">Gerador de Escalas</h1>
          </div>

          <div className="flex items-center bg-gray-100 rounded-lg p-0.5 border border-gray-200">
            <button
              aria-label="Mês anterior"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))}
              className="p-1 hover:bg-white rounded transition-colors text-gray-700"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="px-3 min-w-[130px] text-center font-bold text-xs uppercase text-gray-800 select-none">
              {currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}
            </span>
            <button
              aria-label="Próximo mês"
              onClick={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))}
              className="p-1 hover:bg-white rounded transition-colors text-gray-700"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* Lado Direito: Status Nuvem, Botão Gerar Escala e Download Discreto */}
        <div className="flex items-center gap-2">
          {/* Indicador de Conexão / Nuvem */}
          <div className="flex items-center gap-1 text-[11px] font-medium text-gray-500 mr-1" title={isOnline ? (isSyncing ? 'Sincronizando...' : 'Sincronizado na nuvem') : 'Offline (salvo no dispositivo)'}>
            {isOnline ? (
              <Cloud size={14} className={isSyncing ? 'text-amber-500 animate-pulse' : 'text-emerald-600'} />
            ) : (
              <CloudOff size={14} className="text-gray-400" />
            )}
            <span className="hidden md:inline">{isOnline ? (isSyncing ? 'Sincronizando' : 'Salvo') : 'Offline'}</span>
          </div>

          {/* ÚNICO BOTÃO PRINCIPAL: GERAR ESCALA */}
          <button
            onClick={handleGenerateNextMonth}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg flex items-center gap-2 text-xs font-bold uppercase transition-all shadow-sm active:scale-95"
          >
            <Sparkles size={14} /> Gerar Escala
          </button>

          {/* Botão pequeno e discreto com ícone de download */}
          <button
            onClick={handleExport}
            disabled={isDownloading}
            aria-label="Baixar imagem da escala"
            title="Baixar imagem da escala"
            className="p-2 text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 border border-gray-200 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center"
          >
            <Download size={16} />
          </button>
        </div>
      </header>

      {/* Aviso temporário */}
      {notice && (
        <div role="status" className="px-4 py-1.5 bg-emerald-50 text-emerald-800 text-xs flex justify-between items-center border-b border-emerald-100">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Fechar aviso" className="font-bold text-sm ml-2">×</button>
        </div>
      )}

      {/* Área Central: Visualização da Folha da Escala */}
      <main
        aria-label="Escala mensal"
        className={`flex-1 relative overflow-hidden flex items-center justify-center select-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <div
          style={{
            transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomLevel})`,
            transformOrigin: 'center center',
            transition: isDragging ? 'none' : 'transform 0.1s ease-out'
          }}
          className="flex items-center justify-center pointer-events-auto"
        >
          <div
            id="printable-content"
            className="bg-white shadow-2xl relative rounded-sm flex flex-col justify-between"
            style={{
              width: '1122px',
              height: '793px',
              minWidth: '1122px',
              minHeight: '793px',
              maxWidth: '1122px',
              maxHeight: '793px',
              padding: '30px'
            }}
          >
            {/* Cabeçalho da Folha */}
            <div className="flex justify-between items-baseline mb-2">
              <div>
                <h1 className="font-serif font-black tracking-tight text-[#111827] leading-none" style={{ fontSize: `${uiConfig.fontSizeTitle}px` }}>
                  DIREÇÃO DOS CULTOS
                </h1>
                <p className="font-sans font-bold tracking-widest text-[#374151] mt-1" style={{ fontSize: '10px' }}>
                  I IGREJA BATISTA EM SÃO JOSÉ DO DIVINO - PI
                </p>
              </div>
              <h2 className="font-serif italic font-bold text-[#111827] leading-none capitalize" style={{ fontSize: `${uiConfig.fontSizeMonth}px` }}>
                {currentDate.toLocaleString('pt-BR', { month: 'long', year: 'numeric' })}
              </h2>
            </div>

            <div className="border-b-[1.5px] border-black my-1" />

            {/* Versículo */}
            <div className="text-center font-serif italic text-black font-semibold my-1" style={{ fontSize: `${uiConfig.fontSizeVerse}px` }}>
              "Portanto, meus amados irmãos, sede firmes e constantes, sempre abundantes na obra do Senhor..." (I CO 15:58)
            </div>

            {/* Calendário da Escala */}
            <div className="flex-1 flex flex-col justify-center">
              <CalendarGrid
                currentDate={currentDate}
                events={events}
                config={uiConfig}
                onDateClick={dateStr => setEditorState({ isOpen: true, date: dateStr })}
                onEventClick={ev => setEditorState({ isOpen: true, date: ev.date, event: ev })}
              />
            </div>

            {/* Rodapé da Folha */}
            <div className="text-center font-sans font-bold text-black uppercase tracking-wider mt-2" style={{ fontSize: `${uiConfig.fontSizeFooter}px` }}>
              OBS: QUANDO NÃO PUDER DIRIGIR O CULTO, POR FAVOR, AVISE COM NO MÍNIMO 24 HORAS DE ANTECEDÊNCIA.
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;
