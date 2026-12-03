import React, { useState } from 'react';
import {
  RotateCcw,
  RotateCw,
  Plus,
  Trash2,
  Indent,
  Outdent,
  Link2,
  Unlink2,
  Calendar,
  ZoomIn,
  ZoomOut,
  Users,
  CheckCircle,
  Flag,
  FolderPlus,
  Clock,
  Sparkles,
  Grid,
  BarChart3,
  CalendarDays,
  CalendarRange,
  Cloud,
  Check,
  Loader2,
  DollarSign,
  CalendarOff,
  Compass,
  Target,
  Zap,
  Snowflake,
  Play,
  Sun,
  History,
  LogOut,
  UserCheck,
  Pencil,
  PenTool,
  StickyNote,
  Square,
  Triangle,
  Circle,
  Type,
  MoveUpRight,
  ImagePlus,
  Maximize2,
} from 'lucide-react';
import { ViewMode, ZoomLevel, NexoPhase, NexoRoleView } from '../../types/project';
import { DraftsExternalCommand } from '../Drafts/DraftsPlugin';
import { ScrumbleExternalCommand } from '../Scrumble/scrumbleDefaults';

interface RibbonProps {
  projectTitle?: string;
  onUpdateProjectTitle?: (newTitle: string) => void;
  saveStatus?: 'saved' | 'saving';
  lastSavedTime?: string;
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  viewMode: ViewMode;
  setViewMode: (mode: ViewMode) => void;
  zoomLevel: ZoomLevel;
  setZoomLevel: (zoom: ZoomLevel) => void;
  showCriticalPath: boolean;
  setShowCriticalPath: (show: boolean) => void;
  showGridLines: boolean;
  setShowGridLines: (show: boolean) => void;
  showBaseline?: boolean;
  setShowBaseline?: (show: boolean) => void;
  onOpenBaselineModal?: () => void;
  baselineCount?: number;
  onOpenBackstage: () => void;
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onAddTask: () => void;
  onAddMilestone: () => void;
  onAddSummaryTask: () => void;
  onDeleteSelected: () => void;
  onIndentTask: () => void;
  onOutdentTask: () => void;
  onLinkTasks: () => void;
  onUnlinkTasks: () => void;
  onSetProgress: (progress: number) => void;
  onSetTaskMode: (mode: 'manual' | 'auto') => void;
  onOpenExceptionsModal: () => void;
  exceptionsCount?: number;
  onOpenResourceSheet: () => void;
  onOpenCostReport: () => void;
  selectedTaskId: string | null;
  nexoActivePhase?: NexoPhase;
  nexoRoleView?: NexoRoleView;
  onSelectNexoPhase?: (phase: NexoPhase) => void;
  onToggleNexoRoleView?: (role: NexoRoleView) => void;
  onStartNewNexoProject?: () => void;
  onSyncNexoToGantt?: () => void;
  onDraftsCommand?: (action: DraftsExternalCommand['action']) => void;
  onScrumbleCommand?: (type: ScrumbleExternalCommand['type']) => void;
  userEmail?: string;
  onLogout?: () => void;
}

export const Ribbon: React.FC<RibbonProps> = ({
  projectTitle = 'Projeto Sem Título',
  onUpdateProjectTitle,
  saveStatus = 'saved',
  lastSavedTime = 'agora',
  viewMode,
  setViewMode,
  setZoomLevel,
  showCriticalPath,
  setShowCriticalPath,
  showGridLines,
  setShowGridLines,
  showBaseline = true,
  setShowBaseline,
  onOpenBaselineModal,
  baselineCount = 0,
  onOpenBackstage,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onAddTask,
  onAddMilestone,
  onAddSummaryTask,
  onDeleteSelected,
  onIndentTask,
  onOutdentTask,
  onLinkTasks,
  onUnlinkTasks,
  onSetTaskMode,
  onOpenExceptionsModal,
  exceptionsCount = 0,
  onOpenResourceSheet,
  onOpenCostReport,
  nexoActivePhase = 1,
  onSelectNexoPhase,
  onStartNewNexoProject,
  onSyncNexoToGantt,
  onDraftsCommand,
  onScrumbleCommand,
  userEmail,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<
    'tarefa' | 'recursos' | 'exibir' | 'formato' | 'nexo' | 'drafts' | 'scrumble'
  >('tarefa');
  const effectiveTab: 'tarefa' | 'recursos' | 'exibir' | 'formato' | 'nexo' | 'drafts' | 'scrumble' =
    viewMode === 'scrumble'
      ? 'scrumble'
      : viewMode === 'nexo'
        ? 'nexo'
        : viewMode === 'drafts'
          ? 'drafts'
          : activeTab === 'scrumble' || activeTab === 'nexo' || activeTab === 'drafts'
            ? 'tarefa'
            : activeTab;
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(projectTitle);

  const handleCommitProjectTitle = () => {
    setIsEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== projectTitle && onUpdateProjectTitle) {
      onUpdateProjectTitle(trimmed);
    } else {
      setTitleDraft(projectTitle);
    }
  };

  return (
    <div className="ribbon-container">
      {/* Barra de Título Superior dividida em 3 zonas equilibradas: Esquerda (Ações) | Centro (App + Projeto + Status) | Direita (Conta) */}
      <div className="title-bar">
        {/* Zona 1 (Esquerda): Quick Access Toolbar */}
        <div className="quick-access">
          <button className="qa-btn" onClick={onUndo} disabled={!canUndo} title="Desfazer (Ctrl+Z)">
            <RotateCcw size={14} />
          </button>
          <button className="qa-btn" onClick={onRedo} disabled={!canRedo} title="Refazer (Ctrl+Y)">
            <RotateCw size={14} />
          </button>
        </div>

        {/* Zona 2 (Centro): Marca + Título do Projeto Ativo (Editável Inline) + Indicador Salvo */}
        <div className="title-center-group">
          <div className="app-icon" title="Pivot">
            <img src="/logo-pivot.svg" alt="Pivot Logo" className="app-logo-img" />
          </div>
          <span className="window-title">Pivot.sh</span>
          <span className="title-divider-dot">•</span>

          {isEditingTitle ? (
            <input
              type="text"
              className="title-project-input"
              value={titleDraft}
              autoFocus
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={handleCommitProjectTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCommitProjectTitle();
                if (e.key === 'Escape') {
                  setTitleDraft(projectTitle);
                  setIsEditingTitle(false);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="title-project-name-btn"
              onClick={() => {
                setTitleDraft(projectTitle);
                setIsEditingTitle(true);
              }}
              title="Clique para renomear o projeto ativo"
            >
              <span className="title-project-name-text">{projectTitle}</span>
              <Pencil size={11} className="title-project-edit-icon" />
            </button>
          )}

          <div
            className={`autosave-pill ${saveStatus}`}
            title={
              saveStatus === 'saving'
                ? 'Salvando alterações em tempo real...'
                : `Todas as alterações são salvas automaticamente na nuvem. Último salvamento: ${lastSavedTime}`
            }
          >
            {saveStatus === 'saving' ? (
              <>
                <Loader2 size={12} className="spin-icon" />
                <span>Salvando...</span>
              </>
            ) : (
              <>
                <Cloud size={13} className="cloud-icon" />
                <Check size={10} className="check-badge-icon" />
                <span>Salvo</span>
              </>
            )}
          </div>
        </div>

        {/* Zona 3 (Direita): Usuário Conectado + Sair */}
        <div className="title-user-actions">
          {userEmail && (
            <span className="title-user-email" title={`Conectado como ${userEmail}`}>
              <UserCheck size={12} />
              <span>{userEmail}</span>
            </span>
          )}
          {onLogout && (
            <button
              type="button"
              className="title-logout-btn"
              onClick={onLogout}
              title="Encerrar sessão (Sair)"
            >
              <LogOut size={12} />
              <span>Sair</span>
            </button>
          )}
        </div>
      </div>

      {/* Guias do Ribbon */}
      <div className="ribbon-tabs-bar">
        <button className="ribbon-tab file-tab" onClick={onOpenBackstage}>
          Arquivo
        </button>
        <button
          className={`ribbon-tab ${effectiveTab === 'tarefa' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('tarefa');
            if (viewMode === 'nexo' || viewMode === 'drafts' || viewMode === 'scrumble')
              setViewMode('gantt');
          }}
        >
          Tarefa
        </button>
        <button
          className={`ribbon-tab ${effectiveTab === 'recursos' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('recursos');
            if (viewMode === 'nexo' || viewMode === 'drafts' || viewMode === 'scrumble')
              setViewMode('gantt');
          }}
        >
          Recursos
        </button>
        <button
          className={`ribbon-tab ${effectiveTab === 'exibir' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('exibir');
            if (viewMode === 'nexo' || viewMode === 'drafts' || viewMode === 'scrumble')
              setViewMode('gantt');
          }}
        >
          Exibição
        </button>
        <button
          className={`ribbon-tab ${effectiveTab === 'formato' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('formato');
            if (viewMode === 'nexo' || viewMode === 'drafts' || viewMode === 'scrumble')
              setViewMode('gantt');
          }}
        >
          Formato
        </button>
        <button
          className={`ribbon-tab nexo-ribbon-tab ${effectiveTab === 'nexo' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('nexo');
            setViewMode('nexo');
          }}
          title="Abrir Plugin NEXO — Arquitetura de Projetos em 5 Fases"
        >
          <Compass size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          Nexo
        </button>
        <button
          className={`ribbon-tab scrumble-ribbon-tab ${effectiveTab === 'scrumble' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('scrumble');
            setViewMode('scrumble');
          }}
          title="Abrir Plugin Scrumble — Quadro Kanban Ágil & Solo Scrum integrado ao Cronograma"
        >
          <Zap size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          Scrumble
        </button>

        <button
          className={`ribbon-tab drafts-ribbon-tab ${effectiveTab === 'drafts' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('drafts');
            setViewMode('drafts');
          }}
          title="Abrir Plugin Drafts — Quadro Branco Interativo de Ideias"
        >
          <PenTool size={13} style={{ marginRight: 5, verticalAlign: '-2px' }} />
          Drafts
        </button>
      </div>

      {/* Conteúdo da Faixa de Opções (Painel de Comandos) */}
      <div className="ribbon-panel">
        {effectiveTab === 'tarefa' && (
          <div className="ribbon-tab-content">
            {/* Grupo: Modos de Exibição */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className={`large-tool-btn ${viewMode === 'gantt' ? 'selected' : ''}`}
                  onClick={() => setViewMode('gantt')}
                  title="Gráfico de Gantt"
                >
                  <BarChart3 size={26} className="tool-icon primary-color" />
                  <span>Gráfico de Gantt</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'day' ? 'selected' : ''}`}
                  onClick={() => setViewMode('day')}
                  title="Visualização do Dia (Foco Diário e Execução Clean)"
                >
                  <Sun size={26} className="tool-icon warning-color" />
                  <span>Visualização do Dia</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'week' ? 'selected' : ''}`}
                  onClick={() => setViewMode('week')}
                  title="Visualização da Semana (Minha Semana)"
                >
                  <CalendarDays size={26} className="tool-icon success-color" />
                  <span>Minha Semana</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'month' ? 'selected' : ''}`}
                  onClick={() => setViewMode('month')}
                  title="Visualização do Mês (Panorama Mensal e Volume Diário)"
                >
                  <CalendarRange size={26} className="tool-icon primary-color" />
                  <span>Visualização do Mês</span>
                </button>
              </div>
              <div className="group-label">Exibição</div>
            </div>

            {/* Grupo: Inserir */}
            <div className="ribbon-group">
              <div className="group-content">
                <button className="large-tool-btn" onClick={onAddTask} title="Adicionar Tarefa">
                  <Plus size={26} className="tool-icon success-color" />
                  <span>Nova Tarefa</span>
                </button>
                <div className="small-tools-column">
                  <button className="small-tool-btn" onClick={onAddMilestone} title="Adicionar Marco (Duração 0)">
                    <Flag size={14} className="accent-color" />
                    <span>Inserir Marco</span>
                  </button>
                  <button className="small-tool-btn" onClick={onAddSummaryTask} title="Adicionar Subprojeto (Agrupador EAP com subtarefas vinculadas)">
                    <FolderPlus size={14} className="primary-color" />
                    <span>Subprojeto</span>
                  </button>
                  <button className="small-tool-btn danger" onClick={onDeleteSelected} title="Excluir Tarefa Selecionada">
                    <Trash2 size={14} />
                    <span>Excluir</span>
                  </button>
                </div>
              </div>
              <div className="group-label">Inserir</div>
            </div>

            {/* Grupo: Agendamento & Modo */}
            <div className="ribbon-group">
              <div className="group-content horizontal">
                <button
                  className="large-tool-btn"
                  onClick={onOpenBaselineModal}
                  title="Definir ou gerenciar a Linha de Base (Teórico × Prático)"
                >
                  <Target size={26} className="tool-icon primary-color" />
                  <span>Linha de Base</span>
                  {baselineCount > 0 && (
                    <span className="ribbon-baseline-badge">{baselineCount}</span>
                  )}
                </button>
                <div className="small-tools-column">
                  <button className="small-tool-btn" onClick={() => onSetTaskMode('auto')} title="Agendamento Automático">
                    <Clock size={14} className="primary-color" />
                    <span>Agendamento Automático</span>
                  </button>
                  <button className="small-tool-btn" onClick={() => onSetTaskMode('manual')} title="Agendado Manualmente">
                    <Calendar size={14} />
                    <span>Agendado Manualmente</span>
                  </button>
                  <button
                    className="small-tool-btn"
                    onClick={onOpenExceptionsModal}
                    title="Gerenciar Datas de Exceção Globais (Feriados, Recessos, Emendas e Expedientes Atípicos)"
                  >
                    <CalendarOff size={14} className="accent-color" />
                    <span>Datas de Exceção</span>
                    {exceptionsCount > 0 && (
                      <span className="ribbon-exception-badge">{exceptionsCount}</span>
                    )}
                  </button>
                </div>
              </div>
              <div className="group-label">Agendamento</div>
            </div>

            {/* Grupo: Hierarquia (EAP / WBS) */}
            <div className="ribbon-group">
              <div className="group-content">
                <button className="large-tool-btn" onClick={onIndentTask} title="Recuar Tarefa (Vincular a um Subprojeto acima)">
                  <Indent size={26} className="tool-icon primary-color" />
                  <span>Recuar Tarefa</span>
                </button>
                <button className="large-tool-btn" onClick={onOutdentTask} title="Diminuir Recuo">
                  <Outdent size={26} className="tool-icon primary-color" />
                  <span>Diminuir Recuo</span>
                </button>
              </div>
              <div className="group-label">Hierarquia EAP</div>
            </div>

            {/* Grupo: Dependências */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={onLinkTasks}
                  title="Vincular Tarefas Selecionadas em Cascata Término-Início (Atalho: Ctrl + F2)"
                >
                  <Link2 size={26} className="tool-icon primary-color" />
                  <span>Vincular</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={onUnlinkTasks}
                  title="Desvincular Tarefas Selecionadas em Lote (Atalho: Ctrl + Shift + F2)"
                >
                  <Unlink2 size={26} className="tool-icon" />
                  <span>Desvincular</span>
                </button>
              </div>
              <div className="group-label">Dependências</div>
            </div>
          </div>
        )}

        {effectiveTab === 'recursos' && (
          <div className="ribbon-tab-content">
            <div className="ribbon-group">
              <div className="group-content">
                <button className="large-tool-btn" onClick={onOpenResourceSheet} title="Abrir planilha de recursos">
                  <Users size={28} className="tool-icon primary-color" />
                  <span>Planilha de Recursos</span>
                </button>
                <button className="large-tool-btn" onClick={onOpenCostReport} title="Visualizar Relatório de Custos do Projeto">
                  <DollarSign size={28} className="tool-icon success-color" />
                  <span>Relatório de Custos</span>
                </button>
              </div>
              <div className="group-label">Recursos &amp; Custos</div>
            </div>
          </div>
        )}

        {effectiveTab === 'exibir' && (
          <div className="ribbon-tab-content">
            {/* Grupo Modos de Exibição */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className={`large-tool-btn ${viewMode === 'gantt' ? 'selected' : ''}`}
                  onClick={() => setViewMode('gantt')}
                  title="Gráfico de Gantt"
                >
                  <BarChart3 size={24} className="tool-icon primary-color" />
                  <span>Gráfico de Gantt</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'day' ? 'selected' : ''}`}
                  onClick={() => setViewMode('day')}
                  title="Visualização do Dia (Foco Diário e Execução Clean)"
                >
                  <Sun size={24} className="tool-icon warning-color" />
                  <span>Visualização do Dia</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'week' ? 'selected' : ''}`}
                  onClick={() => setViewMode('week')}
                  title="Visualização da Semana (Minha Semana)"
                >
                  <CalendarDays size={24} className="tool-icon success-color" />
                  <span>Minha Semana</span>
                </button>
                <button
                  className={`large-tool-btn ${viewMode === 'month' ? 'selected' : ''}`}
                  onClick={() => setViewMode('month')}
                  title="Visualização do Mês (Panorama Mensal e Volume Diário)"
                >
                  <CalendarRange size={24} className="tool-icon primary-color" />
                  <span>Visualização do Mês</span>
                </button>
              </div>
              <div className="group-label">Modos de Exibição</div>
            </div>

            {/* Grupo Zoom */}
            <div className="ribbon-group">
              <div className="group-content">
                <button className="large-tool-btn" onClick={() => setZoomLevel('days')}>
                  <ZoomIn size={24} className="tool-icon" />
                  <span>Escala em Dias</span>
                </button>
                <button className="large-tool-btn" onClick={() => setZoomLevel('weeks')}>
                  <Calendar size={24} className="tool-icon" />
                  <span>Escala em Semanas</span>
                </button>
                <button className="large-tool-btn" onClick={() => setZoomLevel('months')}>
                  <ZoomOut size={24} className="tool-icon" />
                  <span>Escala em Meses</span>
                </button>
              </div>
              <div className="group-label">Zoom &amp; Escala</div>
            </div>

            {/* Grupo Destaques */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className={`large-tool-btn ${showCriticalPath ? 'selected critical-active' : ''}`}
                  onClick={() => setShowCriticalPath(!showCriticalPath)}
                >
                  <Sparkles size={24} className="tool-icon critical-color" />
                  <span>Caminho Crítico</span>
                </button>
                <button
                  className={`large-tool-btn ${showGridLines ? 'selected' : ''}`}
                  onClick={() => setShowGridLines(!showGridLines)}
                >
                  <Grid size={24} className="tool-icon" />
                  <span>Linhas de Grade</span>
                </button>
                <button
                  className={`large-tool-btn ${showBaseline ? 'selected' : ''}`}
                  onClick={() => setShowBaseline && setShowBaseline(!showBaseline)}
                  title="Exibir ou ocultar as barras cinzas da Linha de Base no Gráfico de Gantt"
                >
                  <Target size={24} className="tool-icon primary-color" />
                  <span>Linha de Base</span>
                </button>
              </div>
              <div className="group-label">Destaque</div>
            </div>
          </div>
        )}

        {effectiveTab === 'formato' && (
          <div className="ribbon-tab-content">
            <div className="ribbon-group">
              <div className="group-content horizontal">
                <div className="legend-item">
                  <div className="legend-swatch standard-bar"></div>
                  <span>Tarefa Padrão</span>
                </div>
                <div className="legend-item">
                  <div className="legend-swatch critical-bar"></div>
                  <span>Caminho Crítico</span>
                </div>
                <div className="legend-item">
                  <div className="legend-swatch summary-bar"></div>
                  <span>Subprojeto</span>
                </div>
                <div className="legend-item">
                  <div className="legend-swatch milestone-diamond"></div>
                  <span>Marco</span>
                </div>
                <div className="legend-item">
                  <div className="legend-swatch baseline-swatch"></div>
                  <span>Linha de Base</span>
                </div>
              </div>
              <div className="group-label">Estilos de Barra do Gantt</div>
            </div>
          </div>
        )}

        {effectiveTab === 'nexo' && (
          <div className="ribbon-tab-content">
            {/* Grupo: As 4 Fases da Metodologia Nexo */}
            <div className="ribbon-group">
              <div className="group-content">
                <div className="small-tools-column">
                  <button
                    className={`small-tool-btn ${nexoActivePhase === 1 ? 'selected-small' : ''}`}
                    onClick={() => {
                      setViewMode('nexo');
                      if (onSelectNexoPhase) onSelectNexoPhase(1);
                    }}
                  >
                    <Target size={13} className="primary-color" />
                    <span>Fase 1: Calibrador Ponto B</span>
                  </button>
                  <button
                    className={`small-tool-btn ${nexoActivePhase === 2 ? 'selected-small' : ''}`}
                    onClick={() => {
                      setViewMode('nexo');
                      if (onSelectNexoPhase) onSelectNexoPhase(2);
                    }}
                  >
                    <RotateCcw size={13} className="primary-color" />
                    <span>Fase 2: Engenharia Reversa (B → A)</span>
                  </button>
                </div>
                <div className="small-tools-column">
                  <button
                    className={`small-tool-btn ${nexoActivePhase === 3 ? 'selected-small' : ''}`}
                    onClick={() => {
                      setViewMode('nexo');
                      if (onSelectNexoPhase) onSelectNexoPhase(3);
                    }}
                  >
                    <CheckCircle size={13} className="success-color" />
                    <span>Fase 3: Validador Lógico (A → B)</span>
                  </button>
                  <button
                    className={`small-tool-btn ${nexoActivePhase === 4 ? 'selected-small' : ''}`}
                    onClick={() => {
                      setViewMode('nexo');
                      if (onSelectNexoPhase) onSelectNexoPhase(4);
                    }}
                  >
                    <DollarSign size={13} className="primary-color" />
                    <span>Fase 4: Matriz de Milestones</span>
                  </button>
                </div>
              </div>
              <div className="group-label">As 4 Fases (Metodologia Nexo)</div>
            </div>

            {/* Grupo: Ações Nexo & Integração Gantt */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('nexo');
                    if (onStartNewNexoProject) onStartNewNexoProject();
                  }}
                  title="Novo Projeto no Calibrador de Foco (escurece menu lateral e apresenta apenas o Canvas de Ponto B)"
                >
                  <Plus size={24} className="tool-icon success-color" />
                  <span>Novo Projeto</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    if (onSyncNexoToGantt) onSyncNexoToGantt();
                  }}
                  title="Converter Milestones do Nexo em tarefas no Gráfico de Gantt"
                >
                  <BarChart3 size={24} className="tool-icon primary-color" />
                  <span>Enviar p/ Gantt</span>
                </button>
              </div>
              <div className="group-label">Arquitetura &amp; Gantt</div>
            </div>
          </div>
        )}

        {effectiveTab === 'drafts' && (
          <div className="ribbon-tab-content">
            {/* Grupo: Inserir Elementos no Quadro Branco */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('add-sticky');
                  }}
                  title="Adicionar Nota Adesiva (Post-it) no centro do quadro"
                >
                  <StickyNote size={24} className="tool-icon accent-color" />
                  <span>Post-it</span>
                </button>
                <div className="small-tools-column">
                  <button
                    className="small-tool-btn"
                    onClick={() => {
                      setViewMode('drafts');
                      onDraftsCommand?.('add-rect');
                    }}
                    title="Inserir Quadrado / Retângulo"
                  >
                    <Square size={13} className="primary-color" />
                    <span>Retângulo</span>
                  </button>
                  <button
                    className="small-tool-btn"
                    onClick={() => {
                      setViewMode('drafts');
                      onDraftsCommand?.('add-triangle');
                    }}
                    title="Inserir Triângulo"
                  >
                    <Triangle size={13} className="primary-color" />
                    <span>Triângulo</span>
                  </button>
                  <button
                    className="small-tool-btn"
                    onClick={() => {
                      setViewMode('drafts');
                      onDraftsCommand?.('add-ellipse');
                    }}
                    title="Inserir Elipse / Círculo"
                  >
                    <Circle size={13} className="primary-color" />
                    <span>Elipse</span>
                  </button>
                </div>
              </div>
              <div className="group-label">Notas &amp; Formas</div>
            </div>

            {/* Grupo: Texto, Conectores & Mídia */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('add-text');
                  }}
                  title="Inserir Caixa de Texto com Formatação Rica"
                >
                  <Type size={24} className="tool-icon primary-color" />
                  <span>Texto</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('tool-connector');
                  }}
                  title="Ferramenta Linha / Conector entre elementos"
                >
                  <MoveUpRight size={24} className="tool-icon primary-color" />
                  <span>Conector</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('upload-image');
                  }}
                  title="Inserir Imagem via Upload (ou cole direto com Ctrl+V)"
                >
                  <ImagePlus size={24} className="tool-icon success-color" />
                  <span>Imagem</span>
                </button>
              </div>
              <div className="group-label">Texto, Linhas &amp; Mídia</div>
            </div>

            {/* Grupo: Quadro */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('fit-view');
                  }}
                  title="Enquadrar todos os elementos do quadro na tela"
                >
                  <Maximize2 size={24} className="tool-icon primary-color" />
                  <span>Enquadrar</span>
                </button>
                <button
                  className="large-tool-btn danger"
                  onClick={() => {
                    setViewMode('drafts');
                    onDraftsCommand?.('clear-board');
                  }}
                  title="Limpar todos os itens do quadro branco"
                >
                  <Trash2 size={24} />
                  <span>Limpar Quadro</span>
                </button>
              </div>
              <div className="group-label">Visualização</div>
            </div>
          </div>
        )}

        {effectiveTab === 'scrumble' && (
          <div className="ribbon-tab-content scrumble-ribbon-panel">
            {/* Grupo: Ritos Solo Scrum */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('open_planning');
                  }}
                  title="Planning (Segunda-feira): definir meta e comprometer tarefas da Sprint"
                >
                  <Calendar size={24} className="tool-icon primary-color" />
                  <span>Planning</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('open_daily');
                  }}
                  title="Daily Solo (máximo 5 minutos): ontem, foco de hoje e bloqueios"
                >
                  <Sun size={24} className="tool-icon warning-color" />
                  <span>Daily (5m)</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('open_review');
                  }}
                  title="Review & Retrospectiva (Sexta-feira): revisar entregas e encerrar Sprint"
                >
                  <Flag size={24} className="tool-icon success-color" />
                  <span>Review</span>
                </button>
              </div>
              <div className="group-label">Ritos Solo Scrum</div>
            </div>

            {/* Grupo: Quadro Kanban & Foco */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('new_card');
                  }}
                  title="Adicionar novo cartão sincronizado com a Planilha"
                >
                  <Plus size={24} className="tool-icon primary-color" />
                  <span>Novo Cartão</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('toggle_icebox');
                  }}
                  title="Mostrar ou ocultar coluna Talvez / Futuro (Icebox)"
                >
                  <Snowflake size={24} className="tool-icon primary-color" />
                  <span>Talvez/Futuro</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('toggle_pomodoro');
                  }}
                  title="Iniciar ou pausar bloco Timeboxing Pomodoro"
                >
                  <Play size={24} className="tool-icon danger-color" />
                  <span>Pomodoro</span>
                </button>
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setViewMode('scrumble');
                    onScrumbleCommand?.('open_history');
                  }}
                  title="Histórico de Sprints e Dailies"
                >
                  <History size={24} className="tool-icon primary-color" />
                  <span>Histórico</span>
                </button>
              </div>
              <div className="group-label">Kanban &amp; Timeboxing</div>
            </div>

            {/* Grupo: Alternar Metodologia */}
            <div className="ribbon-group">
              <div className="group-content">
                <button
                  className="large-tool-btn"
                  onClick={() => {
                    setActiveTab('tarefa');
                    setViewMode('gantt');
                  }}
                  title="Alternar para visão Linear (Gráfico de Gantt + Planilha)"
                >
                  <BarChart3 size={24} className="tool-icon primary-color" />
                  <span>Ir p/ Gantt</span>
                </button>
              </div>
              <div className="group-label">Metodologia</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
