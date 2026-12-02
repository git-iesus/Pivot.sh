import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Task, Resource, CalendarException } from '../../types/project';
import {
  ChevronRight,
  ChevronDown,
  Clock,
  Calendar,
  Flag,
  CheckCircle,
  Plus,
  ListTodo,
  Trash2,
  Indent,
  Outdent,
  X,
  CheckSquare,
  Layers,
  SlidersHorizontal,
  Link2,
  Unlink2,
  Paperclip,
  Zap,
  Snowflake,
  StickyNote,
} from 'lucide-react';
import {
  formatDatePTBR,
  getVisibleTasks,
  getSubtreeTaskCount,
  getSubtreeIceboxCount,
  getEffectiveActiveWeekDays,
  formatActiveWeekDaysShort,
  getBaselineVarianceDays,
  formatPredecessorTooltip,
} from '../../utils/scheduler';

interface TaskSheetProps {
  tasks: Task[];
  resources: Resource[];
  activeWeekDays?: number[];
  exceptions?: CalendarException[];
  selectedTaskId: string | null;
  checkedTaskIds?: string[];
  onSelectTask: (taskId: string) => void;
  onToggleCheckTask?: (taskId: string, shiftKey: boolean, ctrlKey?: boolean) => void;
  onSelectAllTasks?: (taskIds: string[]) => void;
  onClearCheckedTasks?: () => void;
  onBulkDeleteTasks?: () => void;
  onBulkSetProgress?: (progress: number) => void;
  onBulkIndentTasks?: () => void;
  onBulkOutdentTasks?: () => void;
  onBulkLinkTasks?: () => void;
  onBulkUnlinkTasks?: () => void;
  onUpdateTask: (taskId: string, updates: Partial<Task>) => void;
  onToggleCollapse: (taskId: string) => void;
  onAddTask: () => void;
  onOpenTaskDetail: (taskId: string) => void;
  onOpenSubprojectInScrumble?: (subprojectId: string, openIcebox?: boolean) => void;
  rowHeights?: Record<string, number>;
  onUpdateRowHeight?: (taskId: string, height: number) => void;
  scrollTop: number;
  onScroll: (e: React.UIEvent<HTMLDivElement>) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

export interface ColumnWidths {
  select: number;
  id: number;
  info: number;
  mode: number;
  name: number;
  duration: number;
  startDate: number;
  endDate: number;
  predecessors: number;
  resources: number;
  cost: number;
  progress: number;
}

interface ColumnDef {
  key: keyof ColumnWidths;
  label: string;
  title?: string;
  minWidth: number;
  className: string;
}

const COLUMNS: ColumnDef[] = [
  {
    key: 'select',
    label: '',
    title: 'Selecionar tarefas (Ctrl + Clique para não adjacentes • Shift + Clique para intervalo em sequência)',
    minWidth: 30,
    className: 'col-select',
  },
  { key: 'id', label: 'ID', minWidth: 32, className: 'col-id' },
  { key: 'info', label: 'i', title: 'Indicadores', minWidth: 22, className: 'col-info' },
  { key: 'mode', label: 'Modo', title: 'Modo da Tarefa / Subprojeto', minWidth: 40, className: 'col-mode' },
  { key: 'name', label: 'Nome da Tarefa / Subprojeto', minWidth: 160, className: 'col-name' },
  { key: 'duration', label: 'Duração', minWidth: 92, className: 'col-duration' },
  { key: 'startDate', label: 'Início', minWidth: 80, className: 'col-date' },
  { key: 'endDate', label: 'Término', minWidth: 80, className: 'col-date' },
  { key: 'predecessors', label: 'Predecessoras', minWidth: 85, className: 'col-pred' },
  { key: 'resources', label: 'Nomes dos Recursos', minWidth: 100, className: 'col-res' },
  { key: 'cost', label: 'Custo', minWidth: 75, className: 'col-cost' },
  { key: 'progress', label: '% Concluída', minWidth: 80, className: 'col-progress' },
];

const DEFAULT_COL_WIDTHS: ColumnWidths = {
  select: 32,
  id: 38,
  info: 24,
  mode: 46,
  name: 350,
  duration: 104,
  startDate: 92,
  endDate: 124,
  predecessors: 95,
  resources: 140,
  cost: 95,
  progress: 90,
};

function getNotesPlainText(notes?: string): string {
  if (!notes) return '';
  return notes
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const TaskSheet: React.FC<TaskSheetProps> = ({
  tasks,
  activeWeekDays = [1, 2, 3, 4, 5],
  exceptions = [],
  selectedTaskId,
  checkedTaskIds = [],
  onSelectTask,
  onToggleCheckTask,
  onSelectAllTasks,
  onClearCheckedTasks,
  onBulkDeleteTasks,
  onBulkSetProgress,
  onBulkIndentTasks,
  onBulkOutdentTasks,
  onBulkLinkTasks,
  onBulkUnlinkTasks,
  onUpdateTask,
  onToggleCollapse,
  onAddTask,
  onOpenTaskDetail,
  onOpenSubprojectInScrumble,
  rowHeights,
  onUpdateRowHeight,
  onScroll,
  scrollRef,
}) => {
  const [editingCell, setEditingCell] = useState<{ taskId: string; field: keyof Task } | null>(null);

  // Atalho F2 (somente F2 puro, sem Ctrl/Shift) para renomear a tarefa selecionada inline (padrão Excel / MS Project)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === 'F2' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.shiftKey &&
        selectedTaskId &&
        !editingCell
      ) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
        e.preventDefault();
        setEditingCell({ taskId: selectedTaskId, field: 'name' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTaskId, editingCell]);

  // Mapa rápido de ID -> índice na lista completa de tasks
  const taskIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    tasks.forEach((t, idx) => map.set(t.id, idx));
    return map;
  }, [tasks]);

  // Filtra apenas as tarefas visíveis (ocultando subtarefas abaixo de Subprojetos recolhidos)
  const visibleTasks = useMemo(() => getVisibleTasks(tasks), [tasks]);
  const checkedSet = useMemo(() => new Set(checkedTaskIds), [checkedTaskIds]);
  const allVisibleChecked =
    visibleTasks.length > 0 && visibleTasks.every((t) => checkedSet.has(t.id));
  const someVisibleChecked =
    visibleTasks.some((t) => checkedSet.has(t.id)) && !allVisibleChecked;

  // Larguras das colunas estilo Excel (com persistência no localStorage)
  const [colWidths, setColWidths] = useState<ColumnWidths>(() => {
    const saved = localStorage.getItem('ms_project_col_widths');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_COL_WIDTHS,
          ...parsed,
          duration: Math.max(96, Number(parsed.duration) || DEFAULT_COL_WIDTHS.duration),
        };
      } catch (e) {
        // fallback
      }
    }
    return DEFAULT_COL_WIDTHS;
  });

  const resizingCol = useRef<{ key: keyof ColumnWidths; startX: number; startWidth: number } | null>(null);
  const resizingRow = useRef<{ taskId: string; startY: number; startHeight: number } | null>(null);

  const handleMouseDownResize = (key: keyof ColumnWidths, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    resizingCol.current = {
      key,
      startX: e.clientX,
      startWidth: colWidths[key],
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingCol.current) return;
      const { key, startX, startWidth } = resizingCol.current;
      const delta = moveEvent.clientX - startX;
      const minW = COLUMNS.find((c) => c.key === key)?.minWidth || 30;
      const newWidth = Math.max(minW, startWidth + delta);

      setColWidths((prev) => {
        const next = { ...prev, [key]: newWidth };
        localStorage.setItem('ms_project_col_widths', JSON.stringify(next));
        return next;
      });
    };

    const handleMouseUp = () => {
      resizingCol.current = null;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  // Redimensionamento de linhas individualmente estilo Excel
  const handleMouseDownRowResize = (taskId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const currentH = (rowHeights && rowHeights[taskId]) || 40;
    resizingRow.current = {
      taskId,
      startY: e.clientY,
      startHeight: currentH,
    };

    document.body.style.cursor = 'row-resize';
    document.body.style.userSelect = 'none';

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingRow.current) return;
      const { taskId, startY, startHeight } = resizingRow.current;
      const deltaY = moveEvent.clientY - startY;
      const newHeight = Math.max(26, startHeight + deltaY);
      if (onUpdateRowHeight) {
        onUpdateRowHeight(taskId, newHeight);
      }
    };

    const handleMouseUp = () => {
      resizingRow.current = null;
      document.body.style.cursor = 'default';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleCellBlur = () => {
    setEditingCell(null);
  };

  const handleDurationChange = (task: Task, text: string) => {
    const num = parseInt(text.replace(/\D/g, ''), 10);
    const valid = isNaN(num) ? 1 : num;
    onUpdateTask(task.id, { durationDays: valid });
  };

  // Grid Template e Largura Total calculados dinamicamente
  const gridTemplateColumns = `${colWidths.select}px ${colWidths.id}px ${colWidths.info}px ${colWidths.mode}px ${colWidths.name}px ${colWidths.duration}px ${colWidths.startDate}px ${colWidths.endDate}px ${colWidths.predecessors}px ${colWidths.resources}px ${colWidths.cost}px ${colWidths.progress}px`;
  const totalRowWidth = Object.values(colWidths).reduce((a, b) => a + b, 0);

  return (
    <div className="task-sheet-container">
      {/* Barra de Ações em Massa (exibida automaticamente quando há tarefas marcadas) */}
      {checkedTaskIds.length > 0 && (
        <div className="bulk-actions-bar">
          <div className="bulk-actions-info">
            <CheckSquare size={15} className="bulk-check-icon" />
            <span className="bulk-count-text">
              <strong>{checkedTaskIds.length}</strong>{' '}
              {checkedTaskIds.length === 1 ? 'tarefa selecionada' : 'tarefas selecionadas'}
            </span>
            <span className="bulk-shift-hint">
              (Dica: Ctrl+Clique: não adjacentes • Shift+Clique: intervalo • Ctrl+F2: vincular)
            </span>
          </div>

          <div className="bulk-actions-buttons">
            {onBulkLinkTasks && (
              <button
                type="button"
                className="bulk-action-btn"
                onClick={onBulkLinkTasks}
                title="Vincular tarefas selecionadas em cascata Término-Início (Ctrl + F2)"
              >
                <Link2 size={13} />
                <span>Vincular (Ctrl+F2)</span>
              </button>
            )}

            {onBulkUnlinkTasks && (
              <button
                type="button"
                className="bulk-action-btn"
                onClick={onBulkUnlinkTasks}
                title="Remover vínculos de predecessoras das tarefas selecionadas (Ctrl + Shift + F2)"
              >
                <Unlink2 size={13} />
                <span>Desvincular</span>
              </button>
            )}

            {onBulkSetProgress && (
              <>
                <button
                  type="button"
                  className="bulk-action-btn success"
                  onClick={() => onBulkSetProgress(100)}
                  title="Marcar todas as tarefas selecionadas como 100% concluídas"
                >
                  <CheckCircle size={13} />
                  <span>Concluir (100%)</span>
                </button>
                <button
                  type="button"
                  className="bulk-action-btn"
                  onClick={() => onBulkSetProgress(0)}
                  title="Zerar progresso (0%) das tarefas selecionadas"
                >
                  <span>0%</span>
                </button>
              </>
            )}

            {onBulkIndentTasks && (
              <button
                type="button"
                className="bulk-action-btn"
                onClick={onBulkIndentTasks}
                title="Recuar tarefas selecionadas (transformar em subtarefas de um Subprojeto)"
              >
                <Indent size={13} />
                <span>Recuar</span>
              </button>
            )}

            {onBulkOutdentTasks && (
              <button
                type="button"
                className="bulk-action-btn"
                onClick={onBulkOutdentTasks}
                title="Diminuir recuo das tarefas selecionadas"
              >
                <Outdent size={13} />
                <span>Diminuir Recuo</span>
              </button>
            )}

            {onBulkDeleteTasks && (
              <button
                type="button"
                className="bulk-action-btn danger"
                onClick={onBulkDeleteTasks}
                title="Excluir todas as tarefas selecionadas simultaneamente"
              >
                <Trash2 size={13} />
                <span>Excluir selecionadas ({checkedTaskIds.length})</span>
              </button>
            )}

            {onClearCheckedTasks && (
              <button
                type="button"
                className="bulk-action-btn ghost"
                onClick={onClearCheckedTasks}
                title="Desmarcar todas as tarefas"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Container Rolável Único: o cabeçalho e as linhas compartilham o mesmo scroll horizontal */}
      <div className="task-sheet-body" ref={scrollRef} onScroll={onScroll}>
        {/* Cabeçalho da Tabela - Fixo no topo e redimensionável por coluna */}
        <div
          className="task-sheet-header"
          style={{ width: `${totalRowWidth}px`, gridTemplateColumns }}
        >
          {COLUMNS.map((col) => (
            <div key={col.key} className={`sheet-col ${col.className}`} title={col.title}>
              {col.key === 'select' ? (
                <input
                  type="checkbox"
                  className="task-header-checkbox"
                  checked={allVisibleChecked}
                  ref={(el) => {
                    if (el) el.indeterminate = someVisibleChecked;
                  }}
                  onChange={() => {
                    if (!onSelectAllTasks || !onClearCheckedTasks) return;
                    if (allVisibleChecked) {
                      onClearCheckedTasks();
                    } else {
                      onSelectAllTasks(visibleTasks.map((t) => t.id));
                    }
                  }}
                  title={
                    allVisibleChecked
                      ? 'Desmarcar todas as tarefas visíveis'
                      : 'Selecionar todas as tarefas visíveis'
                  }
                />
              ) : (
                <span className="col-header-text">{col.label}</span>
              )}
              {/* Alça de redimensionamento estilo Excel */}
              {col.key !== 'select' && (
                <div
                  className="col-resizer"
                  onMouseDown={(e) => handleMouseDownResize(col.key, e)}
                  title="Arraste para redimensionar a coluna (como no Excel)"
                />
              )}
            </div>
          ))}
        </div>

        {/* Linhas de Tarefas e Subprojetos Visíveis */}
        {visibleTasks.map((task, index) => {
          const isSelected = selectedTaskId === task.id;
          const isChecked = checkedSet.has(task.id);
          const isEditing = (field: keyof Task) =>
            editingCell?.taskId === task.id && editingCell?.field === field;

          const rowHeight = (rowHeights && rowHeights[task.id]) || 40;
          const displayRowNum = task.rowNumber ?? index + 1;
          const hiddenSubtaskCount =
            task.isSummary && task.collapsed ? getSubtreeTaskCount(tasks, task.id) : 0;
          const iceboxSubtaskCount = task.isSummary ? getSubtreeIceboxCount(tasks, task.id) : 0;

          const fullTaskIdx = taskIndexMap.get(task.id) ?? index;
          const effectiveActiveDays = task.isSummary
            ? getEffectiveActiveWeekDays(tasks, fullTaskIdx, activeWeekDays)
            : activeWeekDays;
          const hasCustomSubprojectCalendar = Boolean(
            task.isSummary && task.activeWeekDays && task.activeWeekDays.length > 0
          );
          const notesPlainText = getNotesPlainText(task.notes);

          return (
            <div
              key={task.id}
              className={`sheet-row ${isSelected ? 'selected' : ''} ${isChecked ? 'multi-selected' : ''} ${task.isSummary ? 'summary-row subproject-row' : ''} ${task.isCritical ? 'critical-row' : ''} ${task.progress === 100 ? 'completed-row' : ''}`}
              style={{
                width: `${totalRowWidth}px`,
                gridTemplateColumns,
                height: `${rowHeight}px`,
                minHeight: `${rowHeight}px`,
              }}
              onClick={(e) => {
                if (e.shiftKey && onToggleCheckTask) {
                  onToggleCheckTask(task.id, true, false);
                } else if ((e.ctrlKey || e.metaKey) && onToggleCheckTask) {
                  onToggleCheckTask(task.id, false, true);
                } else {
                  onSelectTask(task.id);
                }
              }}
            >
              {/* Caixa de Seleção (Ctrl+Clique não adjacentes | Shift+Clique intervalo) */}
              <div
                className="sheet-cell col-select"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onToggleCheckTask) {
                    onToggleCheckTask(task.id, e.shiftKey, e.ctrlKey || e.metaKey);
                  }
                }}
                title="Clique para selecionar. Ctrl + Clique para não adjacentes. Shift + Clique para selecionar intervalo em sequência."
              >
                <input
                  type="checkbox"
                  className="task-row-checkbox"
                  checked={isChecked}
                  readOnly
                />
              </div>

              {/* ID com alça de redimensionamento estilo Excel */}
              <div className="sheet-cell col-id">
                <span>{displayRowNum}</span>
                <div
                  className="row-resizer"
                  onMouseDown={(e) => handleMouseDownRowResize(task.id, e)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (onUpdateRowHeight) onUpdateRowHeight(task.id, 40);
                  }}
                  title="Arraste para redimensionar a altura da linha (ou clique duplo para restaurar)"
                />
              </div>

              {/* Indicadores (Clique abre os detalhes completos da tarefa/subprojeto) */}
              <div
                className="sheet-cell col-info"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTask(task.id);
                  onOpenTaskDetail(task.id);
                }}
                title="Clique para abrir detalhes, checklist e notas desta tarefa"
              >
                {task.progress === 100 ? (
                  <span title="Concluída (100%) — Clique para abrir detalhes" style={{ display: 'inline-flex' }}>
                    <CheckCircle size={14} className="task-indicator-done" />
                  </span>
                ) : task.isSummary ? (
                  <span
                    title="Subprojeto (possui subtarefas vinculadas) — Clique para configurar calendário"
                    style={{ display: 'inline-flex' }}
                  >
                    <Layers size={13} className="subproject-indicator-icon" />
                  </span>
                ) : null}
                {task.isMilestone && <Flag size={13} className="text-accent" />}
              </div>

              {/* Modo */}
              <div
                className="sheet-cell col-mode"
                title={
                  task.isSummary
                    ? `Subprojeto — Dias ativos: ${formatActiveWeekDaysShort(effectiveActiveDays)}`
                    : task.mode === 'auto'
                      ? 'Agendamento Automático'
                      : 'Agendado Manualmente'
                }
              >
                {task.isSummary ? (
                  <Layers size={14} className="mode-icon subproject" />
                ) : task.mode === 'auto' ? (
                  <Clock size={14} className="mode-icon auto" />
                ) : (
                  <Calendar size={14} className="mode-icon manual" />
                )}
              </div>

              {/* Nome da Tarefa / Subprojeto: 1 clique seleciona a linha | Duplo clique (ou F2) edita o nome inline | Botão lateral abre o modal de detalhes */}
              <div
                className="sheet-cell col-name"
                style={{ paddingLeft: `${8 + task.outlineLevel * 18}px` }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingCell({ taskId: task.id, field: 'name' });
                }}
              >
                {task.isSummary && (
                  <button
                    type="button"
                    className={`collapse-btn ${task.collapsed ? 'is-collapsed' : 'is-expanded'}`}
                    aria-expanded={!task.collapsed}
                    title={
                      task.collapsed
                        ? 'Expandir subtarefas do Subprojeto'
                        : 'Recolher (ocultar) subtarefas do Subprojeto'
                    }
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleCollapse(task.id);
                    }}
                  >
                    {task.collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </button>
                )}
                {isEditing('name') ? (
                  <input
                    type="text"
                    className="cell-input"
                    defaultValue={task.name}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onBlur={(e) => {
                      const nextName = e.target.value.trim();
                      if (nextName) onUpdateTask(task.id, { name: nextName });
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const nextName = (e.target as HTMLInputElement).value.trim();
                        if (nextName) onUpdateTask(task.id, { name: nextName });
                        handleCellBlur();
                      } else if (e.key === 'Escape') {
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <div
                    className="task-name-content"
                    title="1 clique para selecionar • Duplo clique (ou F2) para renomear inline"
                  >
                    {task.isSummary && (
                      <span
                        className="subproject-classification-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title="Classificado automaticamente como Subprojeto — Clique para configurar"
                      >
                        Subprojeto
                      </span>
                    )}
                    <span
                      className={`task-name-text ${task.isSummary ? 'font-bold subproject-title-text' : ''} ${task.progress === 100 ? 'completed-text' : ''}`}
                    >
                      {task.name}
                    </span>
                    {task.isSummary && (
                      <button
                        type="button"
                        className={`subproject-calendar-pill ${hasCustomSubprojectCalendar || (task.exceptions?.length || 0) > 0 ? 'custom' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title={`Dias ativos deste Subprojeto: ${formatActiveWeekDaysShort(effectiveActiveDays)}${(task.exceptions?.length || 0) > 0 ? ` • ${task.exceptions!.length} data(s) de exceção exclusiva(s)` : ''} — Clique para configurar`}
                      >
                        <Calendar size={10} />
                        <span>
                          {formatActiveWeekDaysShort(effectiveActiveDays)}
                          {(task.exceptions?.length || 0) > 0 ? ` • ${task.exceptions!.length} exc.` : ''}
                        </span>
                      </button>
                    )}
                    {task.isSummary && task.scheduleDirection === 'backward' && (
                      <button
                        type="button"
                        className={`subproject-backward-pill ${task.isOverdueStart ? 'overdue' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title={
                          task.isOverdueStart
                            ? `⚠️ Prazo Estourado! Agendamento Reverso (ALAP) com Data Limite em ${formatDatePTBR(task.targetEndDate || task.endDate)} exige início em ${formatDatePTBR(task.startDate)} (no passado)`
                            : `Agendamento Reverso (ALAP): calculado de trás para frente a partir da Data Limite ${formatDatePTBR(task.targetEndDate || task.endDate)} — Clique para configurar`
                        }
                      >
                        <span>
                          {task.isOverdueStart ? '⚠️ ' : '⏪ '}
                          Meta: {formatDatePTBR(task.targetEndDate || task.endDate)}
                        </span>
                      </button>
                    )}
                    {task.isSummary && task.methodology === 'agile' && (
                      <button
                        type="button"
                        className="subproject-agile-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenSubprojectInScrumble?.(task.id, false);
                        }}
                        title="Subprojeto em modo Ágil (Scrumble) — Clique para abrir no Quadro Kanban"
                      >
                        <Zap size={10} />
                        <span>Ágil</span>
                      </button>
                    )}
                    {task.isSummary && iceboxSubtaskCount > 0 && (
                      <button
                        type="button"
                        className="subproject-icebox-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenSubprojectInScrumble?.(task.id, true);
                        }}
                        title={`${iceboxSubtaskCount} ${iceboxSubtaskCount === 1 ? 'tarefa em Talvez / Futuro' : 'tarefas em Talvez / Futuro'} (ocultas do Gantt) — Clique para gerenciar no Scrumble`}
                      >
                        <Snowflake size={10} />
                        <span>{iceboxSubtaskCount} futuro</span>
                      </button>
                    )}
                    {hiddenSubtaskCount > 0 && (
                      <span
                        className="collapsed-subtasks-pill"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleCollapse(task.id);
                        }}
                        title={`${hiddenSubtaskCount} ${hiddenSubtaskCount === 1 ? 'subtarefa oculta' : 'subtarefas ocultas'} — clique para expandir`}
                      >
                        +{hiddenSubtaskCount} {hiddenSubtaskCount === 1 ? 'oculta' : 'ocultas'}
                      </span>
                    )}
                    {!task.isSummary && task.subTasks && task.subTasks.length > 0 && (
                      <span
                        className="subtask-pill-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title={`${task.subTasks.filter((s) => s.done).length} de ${task.subTasks.length} sub-tarefas concluídas — Clique para abrir checklist`}
                      >
                        <ListTodo size={11} className="subtask-pill-icon" />
                        <span>
                          {task.subTasks.filter((s) => s.done).length}/{task.subTasks.length}
                        </span>
                      </span>
                    )}
                    {notesPlainText.length > 0 && (
                      <span
                        className="notes-indicator-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title={`Anotações: ${notesPlainText.length > 140 ? `${notesPlainText.slice(0, 140)}…` : notesPlainText} — Clique para abrir`}
                      >
                        <StickyNote size={11} className="notes-indicator-icon" />
                      </span>
                    )}
                    {task.attachments && task.attachments.length > 0 && (
                      <span
                        className="attachment-pill-badge"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(task.id);
                          onOpenTaskDetail(task.id);
                        }}
                        title={`Anexos (${task.attachments.length}): ${task.attachments.map((a) => a.name).join(', ')} — Clique para abrir documentos`}
                      >
                        <Paperclip size={10} className="attachment-pill-icon" />
                        <span>{task.attachments.length}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      className="task-open-detail-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTask(task.id);
                        onOpenTaskDetail(task.id);
                      }}
                      onDoubleClick={(e) => e.stopPropagation()}
                      title={
                        task.isSummary
                          ? 'Abrir configurações e calendário do Subprojeto'
                          : 'Abrir detalhes, checklist, linha de base e notas da tarefa'
                      }
                    >
                      <SlidersHorizontal size={11} />
                      <span>Abrir</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Duração com botões (+) e (-) rápidos */}
              <div
                className="sheet-cell col-duration text-right"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'durationDays' })
                }
              >
                {isEditing('durationDays') ? (
                  <input
                    type="text"
                    className="cell-input text-right"
                    defaultValue={`${task.durationDays} dias`}
                    autoFocus
                    onBlur={(e) => {
                      handleDurationChange(task, e.target.value);
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleDurationChange(task, (e.target as HTMLInputElement).value);
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <div className="duration-cell-wrapper">
                    {!task.isSummary && (
                      <div
                        className="duration-stepper-controls"
                        onDoubleClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="duration-step-btn minus"
                          disabled={task.isMilestone ? task.durationDays <= 0 : task.durationDays <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            const minAllowed = task.isMilestone ? 0 : 1;
                            const nextVal = Math.max(minAllowed, (task.durationDays || 1) - 1);
                            onUpdateTask(task.id, { durationDays: nextVal });
                          }}
                          title="Diminuir 1 dia útil de duração (-)"
                        >
                          −
                        </button>
                        <button
                          type="button"
                          className="duration-step-btn plus"
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextVal = (task.durationDays || 0) + 1;
                            onUpdateTask(task.id, { durationDays: nextVal });
                          }}
                          title="Aumentar 1 dia útil de duração (+)"
                        >
                          +
                        </button>
                      </div>
                    )}
                    <span className="duration-value-text">
                      {task.isMilestone
                        ? '0 dias'
                        : `${task.durationDays} ${task.durationDays === 1 ? 'dia' : 'dias'}`}
                    </span>
                  </div>
                )}
              </div>

              {/* Data Início */}
              <div
                className="sheet-cell col-date"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'startDate' })
                }
              >
                {isEditing('startDate') ? (
                  <input
                    type="date"
                    className="cell-input"
                    defaultValue={task.startDate}
                    autoFocus
                    onBlur={(e) => {
                      if (e.target.value) onUpdateTask(task.id, { startDate: e.target.value });
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = (e.target as HTMLInputElement).value;
                        if (val) onUpdateTask(task.id, { startDate: val });
                        handleCellBlur();
                      } else if (e.key === 'Escape') {
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <div className="start-date-cell-content">
                    <span className={task.isOverdueStart ? 'overdue-start-date-text' : ''}>
                      {formatDatePTBR(task.startDate)}
                    </span>
                    {task.isOverdueStart && (
                      <span
                        className="sheet-overdue-start-badge"
                        title={`Prazo Estourado (Agendamento Reverso): esta atividade precisaria ter começado em ${formatDatePTBR(task.startDate)} (data já passada) para cumprir a Data Limite!`}
                      >
                        ⚠️ Passado
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Data Término */}
              <div
                className="sheet-cell col-date"
                onDoubleClick={() =>
                  (!task.isSummary || task.scheduleDirection === 'backward') &&
                  setEditingCell({ taskId: task.id, field: 'endDate' })
                }
              >
                {isEditing('endDate') ? (
                  <input
                    type="date"
                    className="cell-input"
                    defaultValue={task.endDate}
                    autoFocus
                    onBlur={(e) => {
                      if (e.target.value) onUpdateTask(task.id, { endDate: e.target.value });
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = (e.target as HTMLInputElement).value;
                        if (val) onUpdateTask(task.id, { endDate: val });
                        handleCellBlur();
                      } else if (e.key === 'Escape') {
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <div className="end-date-cell-content">
                    <span>{formatDatePTBR(task.endDate)}</span>
                    {(() => {
                      const variance = getBaselineVarianceDays(task, activeWeekDays, exceptions);
                      if (variance === null) return null;
                      const basePt = formatDatePTBR(task.baselineEndDate || '');
                      const actualPt = formatDatePTBR(task.endDate);
                      if (variance === 0) {
                        return (
                          <span
                            className="sheet-variance-badge on-track"
                            title={`Linha de Base: ${basePt} • Prático: ${actualPt} (No prazo)`}
                          >
                            0d
                          </span>
                        );
                      }
                      if (variance < 0) {
                        return (
                          <span
                            className="sheet-variance-badge ahead"
                            title={`Linha de Base: ${basePt} • Prático: ${actualPt} (${Math.abs(variance)}d adiantada)`}
                          >
                            {variance}d
                          </span>
                        );
                      }
                      return (
                        <span
                          className="sheet-variance-badge delayed"
                          title={`Linha de Base: ${basePt} • Prático: ${actualPt} (+${variance}d de atraso/desvio)`}
                        >
                          +{variance}d
                        </span>
                      );
                    })()}
                  </div>
                )}
              </div>

              {/* Predecessoras (Estrutura MS Project: [ID][TI|II|TT|IT][+/-dias ou %], ex: 2;4II+50%;7TT-1d) */}
              <div
                className="sheet-cell col-pred"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'predecessorText' })
                }
                title={
                  !task.isSummary
                    ? task.predecessorText
                      ? `${formatPredecessorTooltip(task.predecessorText)} — Duplo clique para editar (Ex: 2;4TI+3d;5II+50%;7TT-1d)`
                      : 'Duplo clique para digitar predecessoras — Ex: 5, 4TI+3d, 4II+50%, 2;4II;7TT-1d'
                    : undefined
                }
              >
                {isEditing('predecessorText') ? (
                  <input
                    type="text"
                    className="cell-input"
                    defaultValue={task.predecessorText}
                    autoFocus
                    placeholder="Ex: 2;4II+50%;7TT-1d"
                    onBlur={(e) => {
                      onUpdateTask(task.id, { predecessorText: e.target.value });
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        onUpdateTask(task.id, {
                          predecessorText: (e.target as HTMLInputElement).value,
                        });
                        handleCellBlur();
                      } else if (e.key === 'Escape') {
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <span title={formatPredecessorTooltip(task.predecessorText)}>
                    {task.predecessorText || ''}
                  </span>
                )}
              </div>

              {/* Recursos */}
              <div
                className="sheet-cell col-res"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'resourceNames' })
                }
              >
                {isEditing('resourceNames') ? (
                  <input
                    type="text"
                    className="cell-input"
                    defaultValue={task.resourceNames.join('; ')}
                    placeholder="Recursos separados por ;"
                    autoFocus
                    onBlur={(e) => {
                      const resList = e.target.value
                        .split(';')
                        .map((s) => s.trim())
                        .filter(Boolean);
                      onUpdateTask(task.id, { resourceNames: resList });
                      handleCellBlur();
                    }}
                  />
                ) : (
                  <span title={task.resourceNames.join(', ')}>
                    {task.resourceNames.join('; ')}
                  </span>
                )}
              </div>

              {/* Custo */}
              <div
                className="sheet-cell col-cost text-right"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'cost' })
                }
              >
                {isEditing('cost') ? (
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="cell-input text-right"
                    defaultValue={task.cost ?? 0}
                    autoFocus
                    onBlur={(e) => {
                      const val = Math.max(0, parseFloat(e.target.value) || 0);
                      onUpdateTask(task.id, { cost: val });
                      handleCellBlur();
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const val = Math.max(
                          0,
                          parseFloat((e.target as HTMLInputElement).value) || 0
                        );
                        onUpdateTask(task.id, { cost: val });
                        handleCellBlur();
                      }
                    }}
                  />
                ) : (
                  <span>
                    {(task.cost ?? 0).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </span>
                )}
              </div>

              {/* % Concluída */}
              <div
                className="sheet-cell col-progress"
                onDoubleClick={() =>
                  !task.isSummary && setEditingCell({ taskId: task.id, field: 'progress' })
                }
              >
                {isEditing('progress') ? (
                  <input
                    type="number"
                    min="0"
                    max="100"
                    className="cell-input text-right"
                    defaultValue={task.progress}
                    autoFocus
                    onBlur={(e) => {
                      const val = Math.min(
                        100,
                        Math.max(0, parseInt(e.target.value, 10) || 0)
                      );
                      onUpdateTask(task.id, { progress: val });
                      handleCellBlur();
                    }}
                  />
                ) : (
                  <div className="progress-cell-wrapper">
                    <div
                      className="progress-mini-bar"
                      style={{ width: `${task.progress}%` }}
                    ></div>
                    <span className="progress-text">{task.progress}%</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Linha para Adicionar Nova Tarefa */}
        <div
          className="sheet-row add-row"
          style={{ width: `${totalRowWidth}px`, gridTemplateColumns }}
          onClick={onAddTask}
        >
          <div className="sheet-cell col-select"></div>
          <div className="sheet-cell col-id">+</div>
          <div className="sheet-cell add-cell-prompt" style={{ gridColumn: 'span 10' }}>
            <Plus size={14} /> <span>Clique para adicionar uma nova tarefa...</span>
          </div>
        </div>
      </div>
    </div>
  );
};
