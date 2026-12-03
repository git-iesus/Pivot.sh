import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Task,
  Resource,
  ProjectMetadata,
  ViewMode,
  ZoomLevel,
  CalendarException,
  NexoProjectState,
  NexoPhase,
  NexoRoleView,
  DraftsState,
  ScrumbleState,
  KanbanStatus,
} from './types/project';
import { defaultTasks, defaultResources, defaultMetadata } from './data/sampleProjects';
import {
  recalculateSchedule,
  toISODate,
  toWorkDay,
  addWorkDays,
  parseISODate,
  getWorkDaysDifference,
  getVisibleTasks,
  getEffectiveActiveWeekDays,
  getEffectiveExceptions,
  parsePredecessors,
  detectCircularDependency,
  remapPredecessorsForNewTaskOrder,
  formatDatePTBR,
} from './utils/scheduler';
import { exportToXLSX, exportToCSV } from './utils/exportImport';
import { Ribbon } from './components/Ribbon/Ribbon';
import { Backstage } from './components/Ribbon/Backstage';
import { TaskSheet } from './components/TaskSheet/TaskSheet';
import { GanttChart } from './components/GanttChart/GanttChart';
import { ResourceSheetModal } from './components/ResourceSheet/ResourceSheetModal';
import { ProjectInfoModal } from './components/ProjectInfo/ProjectInfoModal';
import { StatusBar } from './components/StatusBar/StatusBar';
import { TaskDetailModal } from './components/TaskDetail/TaskDetailModal';
import { CostReportModal } from './components/CostReport/CostReportModal';
import { CalendarExceptionsModal } from './components/CalendarExceptions/CalendarExceptionsModal';
import { BaselineModal } from './components/Baseline/BaselineModal';
import { WeekView } from './components/WeekView/WeekView';
import { MonthView } from './components/MonthView/MonthView';
import { DayView } from './components/DayView/DayView';
import { NexoPlugin, defaultNexoState } from './components/Nexo/NexoPlugin';
import {
  DraftsPlugin,
  defaultDraftsState,
  DraftsExternalCommand,
} from './components/Drafts/DraftsPlugin';
import { ScrumblePlugin } from './components/Scrumble/ScrumblePlugin';
import {
  defaultScrumbleState,
  ScrumbleExternalCommand,
} from './components/Scrumble/scrumbleDefaults';
import { AuthScreen } from './components/Auth/AuthScreen';
import { deleteTaskAttachmentsBatch } from './services/attachmentsService';
import {
  AuthUser,
  cacheDraftsStateLocally,
  getActiveSessionUser,
  loadOrMigrateUserProject,
  saveUserProjectToCloud,
  signOutUser,
} from './services/cloudSync';
import {
  CheckCircle2,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Columns,
  AlertTriangle,
} from 'lucide-react';

export const App: React.FC = () => {
  // Estados de Autenticação e Sincronização em Nuvem
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isCloudLoading, setIsCloudLoading] = useState<boolean>(false);
  const currentUserRef = useRef<AuthUser | null>(null);
  // Metadados e Calendário Global (carregado primeiro para alimentar o motor de agendamento)
  const [metadata, setMetadata] = useState<ProjectMetadata>(() => {
    const saved = localStorage.getItem('ms_project_metadata');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...defaultMetadata,
          ...parsed,
          activeWeekDays: parsed.activeWeekDays || [1, 2, 3, 4, 5],
          exceptions: parsed.exceptions || [],
        };
      } catch (e) {
        // fallback
      }
    }
    return { ...defaultMetadata, exceptions: defaultMetadata.exceptions || [] };
  });

  // Estado Principal de Tarefas (Sempre validado pelo motor de agendamento ao inicializar)
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem('ms_project_tasks');
    const rawTasks: Task[] = saved ? JSON.parse(saved) : defaultTasks;
    const savedMeta = localStorage.getItem('ms_project_metadata');
    let activeDays = [1, 2, 3, 4, 5];
    let exceptions: CalendarException[] = [];
    if (savedMeta) {
      try {
        const parsedMeta = JSON.parse(savedMeta);
        activeDays = parsedMeta.activeWeekDays || [1, 2, 3, 4, 5];
        exceptions = parsedMeta.exceptions || [];
      } catch (e) {
        // fallback
      }
    }
    return recalculateSchedule(rawTasks, activeDays, exceptions);
  });

  const [resources, setResources] = useState<Resource[]>(() => {
    const saved = localStorage.getItem('ms_project_resources');
    return saved ? JSON.parse(saved) : defaultResources;
  });

  // Fonte Única da Verdade (Single Source of Truth) compartilhada entre Planilha, Minha Semana e Gantt
  const scheduledTasks = useMemo(() => {
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    return recalculateSchedule(tasks, activeDays, exceptions);
  }, [tasks, metadata.activeWeekDays, metadata.exceptions]);

  // Histórico de Desfazer/Refazer
  const [history, setHistory] = useState<Task[][]>([]);
  const [future, setFuture] = useState<Task[][]>([]);

  // Estados de Interface
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [checkedTaskIds, setCheckedTaskIds] = useState<string[]>([]);
  const lastCheckedTaskIdRef = useRef<string | null>(null);
  const [currentTab, setCurrentTab] = useState<string>('tarefa');
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [zoomLevel, setZoomLevel] = useState<ZoomLevel>('days');
  const [showCriticalPath, setShowCriticalPath] = useState<boolean>(true);
  const [showGridLines, setShowGridLines] = useState<boolean>(true);
  const [showBaseline, setShowBaseline] = useState<boolean>(true);
  const [defaultTaskMode, setDefaultTaskMode] = useState<'manual' | 'auto'>('auto');

  // Modais
  const [isBackstageOpen, setIsBackstageOpen] = useState<boolean>(false);
  const [isResourceModalOpen, setIsResourceModalOpen] = useState<boolean>(false);
  const [isProjectInfoModalOpen, setIsProjectInfoModalOpen] = useState<boolean>(false);
  const [isCostReportOpen, setIsCostReportOpen] = useState<boolean>(false);
  const [isExceptionsModalOpen, setIsExceptionsModalOpen] = useState<boolean>(false);
  const [isBaselineModalOpen, setIsBaselineModalOpen] = useState<boolean>(false);
  const [selectedDetailTaskId, setSelectedDetailTaskId] = useState<string | null>(null);

  // Estado do Plugin NEXO (persistido com Auto-Save no localStorage)
  const [nexoState, setNexoState] = useState<NexoProjectState>(() => {
    const saved = localStorage.getItem('ms_project_nexo');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...defaultNexoState,
          ...parsed,
          activePhase: parsed.activePhase > 4 ? 4 : parsed.activePhase || 1,
          roleView: 'architect',
        };
      } catch (e) {
        // fallback
      }
    }
    return defaultNexoState;
  });

  // Estado do Plugin DRAFTS (Quadro Branco Interativo estilo Miro)
  const [draftsState, setDraftsState] = useState<DraftsState>(() => {
    const saved = localStorage.getItem('pivot_drafts_local_fallback');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...defaultDraftsState,
          ...parsed,
          elements: Array.isArray(parsed.elements) ? parsed.elements : defaultDraftsState.elements,
          connectors: Array.isArray(parsed.connectors)
            ? parsed.connectors
            : defaultDraftsState.connectors,
          viewport: parsed.viewport || defaultDraftsState.viewport,
        };
      } catch {
        // fallback
      }
    }
    return defaultDraftsState;
  });
  const [draftsCommand, setDraftsCommand] = useState<DraftsExternalCommand | null>(null);

  // Estado do Plugin SCRUMBLE (Scrum Solo + Kanban + Timeboxing)
  const [scrumbleState, setScrumbleState] = useState<ScrumbleState>(() => {
    const saved = localStorage.getItem('pivot_scrumble_local_fallback');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          ...defaultScrumbleState,
          ...parsed,
          sprintHistory: Array.isArray(parsed.sprintHistory) ? parsed.sprintHistory : [],
          dailyLogs: Array.isArray(parsed.dailyLogs) ? parsed.dailyLogs : [],
          pomodoroConfig: {
            ...defaultScrumbleState.pomodoroConfig,
            ...(parsed.pomodoroConfig || {}),
          },
        };
      } catch {
        // fallback
      }
    }
    return defaultScrumbleState;
  });
  const [scrumbleCommand, setScrumbleCommand] = useState<ScrumbleExternalCommand | null>(null);

  // Alturas individuais das linhas estilo Excel
  const [rowHeights, setRowHeights] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem('ms_project_row_heights');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        // fallback
      }
    }
    return {};
  });

  const handleUpdateRowHeight = useCallback((taskId: string, height: number) => {
    setRowHeights((prev) => {
      const next = { ...prev, [taskId]: height };
      if (currentUserRef.current) {
        saveUserProjectToCloud(currentUserRef.current, {
          tasks: latestProjectRef.current.tasks,
          resources: latestProjectRef.current.resources,
          metadata: latestProjectRef.current.metadata,
          nexoState: latestProjectRef.current.nexoState,
          rowHeights: next,
          draftsState: latestProjectRef.current.draftsState,
        }).catch(() => {});
      }
      return next;
    });
  }, []);

  // Divisor de Painéis (Splitter) com persistência e Quick Snap
  const [splitWidth, setSplitWidth] = useState<number>(() => {
    const saved = localStorage.getItem('ms_project_split_width');
    if (saved !== null) {
      const num = parseInt(saved, 10);
      if (!isNaN(num) && (num === 0 || (num >= 240 && num <= window.innerWidth - 260))) {
        return num;
      }
    }
    return Math.floor(window.innerWidth * 0.44);
  });
  const isDraggingSplitter = useRef(false);

  const updateAndPersistSplitWidth = useCallback((width: number) => {
    setSplitWidth(width);
    localStorage.setItem('ms_project_split_width', String(width));
  }, []);

  const handleSnapSplit = useCallback(
    (preset: 'collapse-sheet' | 'balanced' | 'wide-sheet') => {
      if (preset === 'collapse-sheet') {
        updateAndPersistSplitWidth(0);
      } else if (preset === 'balanced') {
        updateAndPersistSplitWidth(Math.floor(window.innerWidth * 0.44));
      } else if (preset === 'wide-sheet') {
        updateAndPersistSplitWidth(Math.floor(window.innerWidth * 0.66));
      }
    },
    [updateAndPersistSplitWidth]
  );

  const handleDoubleClickSplitter = useCallback(() => {
    if (splitWidth === 0) {
      updateAndPersistSplitWidth(Math.floor(window.innerWidth * 0.44));
    } else {
      updateAndPersistSplitWidth(0);
    }
  }, [splitWidth, updateAndPersistSplitWidth]);

  // Sincronização de Scroll Vertical
  const taskSheetScrollRef = useRef<HTMLDivElement | null>(null);
  const ganttScrollRef = useRef<HTMLDivElement | null>(null);
  const isSyncingScroll = useRef(false);

  const handleScroll = (source: 'sheet' | 'gantt') => (e: React.UIEvent<HTMLDivElement>) => {
    if (isSyncingScroll.current) return;
    isSyncingScroll.current = true;

    const scrollTop = (e.target as HTMLDivElement).scrollTop;
    if (source === 'sheet' && ganttScrollRef.current) {
      ganttScrollRef.current.scrollTop = scrollTop;
    } else if (source === 'gantt' && taskSheetScrollRef.current) {
      taskSheetScrollRef.current.scrollTop = scrollTop;
    }

    setTimeout(() => {
      isSyncingScroll.current = false;
    }, 10);
  };

  // Status de Salvamento Automático (Estilo Google Sheets)
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving'>('saved');
  const [lastSavedTime, setLastSavedTime] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimeoutRef = useRef<any>(null);
  const saveTimeoutRef = useRef<any>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setToastMessage(null);
    }, 2800);
  }, []);

  // Salvar na nuvem (vinculado ao user_id) com indicador em tempo real (Auto-save)
  const latestProjectRef = useRef({
    tasks: scheduledTasks,
    resources,
    metadata,
    nexoState,
    rowHeights,
    draftsState,
    scrumbleState,
  });
  useEffect(() => {
    latestProjectRef.current = {
      tasks: scheduledTasks,
      resources,
      metadata,
      nexoState,
      rowHeights,
      draftsState,
      scrumbleState,
    };
  }, [scheduledTasks, resources, metadata, nexoState, rowHeights, draftsState, scrumbleState]);

  const handleAuthenticated = useCallback(
    async (user: AuthUser) => {
      setCurrentUser(user);
      currentUserRef.current = user;
      setIsCloudLoading(true);
      try {
        const result = await loadOrMigrateUserProject(user);
        const { payload, migratedFromLocal } = result;
        const activeDays = payload.metadata.activeWeekDays || [1, 2, 3, 4, 5];
        const exceptions = payload.metadata.exceptions || [];
        const recalculated = recalculateSchedule(payload.tasks, activeDays, exceptions);

        setMetadata(payload.metadata);
        setTasks(recalculated);
        setResources(payload.resources);
        setNexoState(payload.nexoState);
        setRowHeights(payload.rowHeights || {});
        if (payload.draftsState) {
          setDraftsState(payload.draftsState);
        }
        if (payload.scrumbleState) {
          setScrumbleState(payload.scrumbleState);
        }
        setHistory([]);
        setFuture([]);

        if (migratedFromLocal) {
          showToast('Progresso local migrado automaticamente para sua conta na nuvem!');
        }
      } catch (e) {
        showToast('Conectado! Usando cache sincronizado.');
      } finally {
        setIsCloudLoading(false);
      }
    },
    [showToast]
  );

  // Restaura a sessão ativa via JWT/Token ao carregar ou atualizar a página (F5)
  useEffect(() => {
    let mounted = true;
    getActiveSessionUser()
      .then((user) => {
        if (!mounted) return;
        if (user) {
          handleAuthenticated(user).finally(() => {
            if (mounted) setIsAuthChecking(false);
          });
        } else {
          setIsAuthChecking(false);
        }
      })
      .catch(() => {
        if (mounted) setIsAuthChecking(false);
      });
    return () => {
      mounted = false;
    };
  }, [handleAuthenticated]);

  const handleLogout = useCallback(async () => {
    if (saveTimeoutRef.current && currentUserRef.current) {
      clearTimeout(saveTimeoutRef.current);
      try {
        await saveUserProjectToCloud(currentUserRef.current, latestProjectRef.current);
      } catch {
        // ignore
      }
    }
    await signOutUser();
    currentUserRef.current = null;
    setCurrentUser(null);
    setIsBackstageOpen(false);
  }, []);

  const saveToStorage = useCallback((newTasks: Task[], newRes: Resource[], newMeta: ProjectMetadata) => {
    setSaveStatus('saving');
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      if (currentUserRef.current) {
        try {
          await saveUserProjectToCloud(currentUserRef.current, {
            tasks: newTasks,
            resources: newRes,
            metadata: newMeta,
            nexoState: latestProjectRef.current.nexoState,
            rowHeights: latestProjectRef.current.rowHeights,
            draftsState: latestProjectRef.current.draftsState,
            scrumbleState: latestProjectRef.current.scrumbleState,
          });
        } catch {
          // fallback silencioso
        }
      }
      setSaveStatus('saved');
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setLastSavedTime(timeStr);
    }, 400);
  }, []);

  const handleManualSave = useCallback(() => {
    saveToStorage(scheduledTasks, resources, metadata);
    showToast('Todas as alterações foram salvas!');
  }, [scheduledTasks, resources, metadata, saveToStorage, showToast]);

  // Atualizador com histórico de Undo (garantindo sincronia total via recalculateSchedule)
  const pushTaskState = useCallback(
    (newTasks: Task[], customActiveDays?: number[], customExceptions?: CalendarException[]) => {
      setHistory((prev) => [...prev.slice(-30), scheduledTasks]);
      setFuture([]);
      const activeDays = customActiveDays || metadata.activeWeekDays || [1, 2, 3, 4, 5];
      const exceptions = customExceptions !== undefined ? customExceptions : metadata.exceptions || [];
      const calculated = recalculateSchedule(newTasks, activeDays, exceptions);
      setTasks(calculated);
      saveToStorage(calculated, resources, metadata);
    },
    [scheduledTasks, resources, metadata, saveToStorage]
  );

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    const calculatedPrev = recalculateSchedule(previous, activeDays, exceptions);
    setHistory((prev) => prev.slice(0, prev.length - 1));
    setFuture((prev) => [scheduledTasks, ...prev]);
    setTasks(calculatedPrev);
    saveToStorage(calculatedPrev, resources, metadata);
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    const calculatedNext = recalculateSchedule(next, activeDays, exceptions);
    setFuture((prev) => prev.slice(1));
    setHistory((prev) => [...prev, scheduledTasks]);
    setTasks(calculatedNext);
    saveToStorage(calculatedNext, resources, metadata);
  };

  // Ações de Tarefas e Subprojetos (centralizadas no motor de agendamento)
  const handleUpdateTask = (taskId: string, updates: Partial<Task>) => {
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];

    const existingTask = scheduledTasks.find((t) => t.id === taskId);

    // Regra 5 — Prevenção de Loop Infinito: bloquear referência circular somente quando predecessorText for alterado e não estiver vazio
    if (
      updates.predecessorText !== undefined &&
      updates.predecessorText.trim() !== '' &&
      updates.predecessorText.trim() !== (existingTask?.predecessorText || '').trim()
    ) {
      const cycleCheck = detectCircularDependency(
        scheduledTasks,
        taskId,
        updates.predecessorText
      );
      if (cycleCheck.hasCycle) {
        showToast(
          cycleCheck.message ||
            'Referência circular bloqueada: remova a dependência mútua entre as tarefas.'
        );
        return;
      }
    }

    const updated = scheduledTasks.map((t, idx) => {
      if (t.id !== taskId) return t;
      const merged = { ...t, ...updates };

      // Sincronização bidirecional automática entre % Concluída (Planilha) e Quadro Kanban (Scrumble)
      if (!t.isSummary && updates.progress !== undefined && updates.kanbanStatus === undefined) {
        if (updates.progress >= 100) {
          if (merged.kanbanStatus !== 'icebox') {
            merged.kanbanStatus = 'done';
          }
          merged.completedAt = merged.completedAt || toISODate(new Date());
          merged.isBlocked = false;
          merged.blockerNote = undefined;
        } else if (t.progress >= 100 && updates.progress < 100) {
          if (merged.kanbanStatus !== 'icebox') {
            merged.kanbanStatus = updates.progress > 0 ? 'in_progress' : 'sprint_todo';
          }
          merged.completedAt = undefined;
        } else if (
          t.progress === 0 &&
          updates.progress > 0 &&
          updates.progress < 100 &&
          (!merged.kanbanStatus ||
            merged.kanbanStatus === 'backlog' ||
            merged.kanbanStatus === 'sprint_todo')
        ) {
          merged.kanbanStatus = 'in_progress';
        }
      }

      // Se o usuário editou a Data de Término de um Subprojeto em modo Reverso, atualiza a Data Limite (targetEndDate)
      if (t.isSummary && updates.endDate && merged.scheduleDirection === 'backward') {
        merged.targetEndDate = updates.endDate;
      }

      // Se o usuário editou a Data de Término diretamente na planilha (tarefa executável), sincroniza a Duração em dias úteis do respectivo Subprojeto
      if (updates.endDate && updates.durationDays === undefined && !t.isSummary) {
        const taskActiveDays = getEffectiveActiveWeekDays(scheduledTasks, idx, activeDays);
        const taskExceptions = getEffectiveExceptions(scheduledTasks, idx, exceptions);
        const start = parseISODate(merged.startDate);
        const end = parseISODate(updates.endDate);
        if (end >= start) {
          const diffDays = getWorkDaysDifference(start, end, taskActiveDays, taskExceptions);
          merged.durationDays = t.isMilestone ? 0 : Math.max(1, diffDays);
        }
      }
      return merged;
    });
    pushTaskState(updated);
  };

  const handleUpdateSubprojectExceptions = (
    subprojectId: string,
    newExceptions: CalendarException[]
  ) => {
    const updatedTasks = scheduledTasks.map((t) =>
      t.id === subprojectId ? { ...t, exceptions: newExceptions } : t
    );
    pushTaskState(updatedTasks);
    showToast('Datas de Exceção do Subprojeto atualizadas!');
  };

  const handleBatchUpdateSubprojectExceptions = (
    updater: (subprojectId: string, current: CalendarException[]) => CalendarException[],
    toastMsg?: string
  ) => {
    const updatedTasks = scheduledTasks.map((t) =>
      t.isSummary ? { ...t, exceptions: updater(t.id, t.exceptions || []) } : t
    );
    pushTaskState(updatedTasks);
    showToast(toastMsg || 'Datas de Exceção atualizadas em todos os Subprojetos!');
  };

  // Ações de Linha de Base (Teórico vs. Prático)
  const effectiveSelectedTaskIds = useMemo(() => {
    if (checkedTaskIds.length > 0) return checkedTaskIds;
    if (selectedTaskId) return [selectedTaskId];
    return [];
  }, [checkedTaskIds, selectedTaskId]);

  const baselineTasksCount = useMemo(() => {
    return scheduledTasks.filter((t) => !t.isSummary && Boolean(t.baselineEndDate)).length;
  }, [scheduledTasks]);

  const handleSetBaselineSnapshot = (scope: 'all' | 'selected') => {
    const targetSet = new Set(effectiveSelectedTaskIds);
    const updated = scheduledTasks.map((t) => {
      if (t.isSummary) return t;
      if (scope === 'selected' && !targetSet.has(t.id)) return t;
      return {
        ...t,
        baselineStartDate: t.startDate,
        baselineEndDate: t.endDate,
        baselineDurationDays: t.durationDays,
      };
    });
    pushTaskState(updated);
    showToast(
      scope === 'all'
        ? 'Linha de Base salva para todo o projeto!'
        : `Linha de Base salva para ${targetSet.size} tarefa(s)!`
    );
  };

  const handleSetCustomBaselineDate = (scope: 'all' | 'selected', customEndDate: string) => {
    const targetSet = new Set(effectiveSelectedTaskIds);
    const updated = scheduledTasks.map((t) => {
      if (t.isSummary) return t;
      if (scope === 'selected' && !targetSet.has(t.id)) return t;
      return {
        ...t,
        baselineStartDate: t.baselineStartDate || t.startDate,
        baselineEndDate: customEndDate,
      };
    });
    pushTaskState(updated);
    showToast('Data Fim Base definida com sucesso!');
  };

  const handleClearBaseline = (scope: 'all' | 'selected') => {
    const targetSet = new Set(effectiveSelectedTaskIds);
    const updated = scheduledTasks.map((t) => {
      if (scope === 'selected' && !targetSet.has(t.id)) return t;
      return {
        ...t,
        baselineStartDate: undefined,
        baselineEndDate: undefined,
        baselineDurationDays: undefined,
      };
    });
    pushTaskState(updated);
    showToast('Linha de Base removida!');
  };

  const handleAddTask = () => {
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    const selectedIndex = scheduledTasks.findIndex((t) => t.id === selectedTaskId);

    const effectiveDays =
      selectedIndex >= 0
        ? getEffectiveActiveWeekDays(scheduledTasks, selectedIndex, activeDays)
        : activeDays;
    const effectiveExceptions =
      selectedIndex >= 0
        ? getEffectiveExceptions(scheduledTasks, selectedIndex, exceptions)
        : exceptions;

    const now = toWorkDay(new Date(), effectiveDays, effectiveExceptions);
    const startStr = toISODate(now);
    const endStr = toISODate(addWorkDays(now, 1, effectiveDays, effectiveExceptions));

    const parentLevel =
      selectedIndex >= 0
        ? scheduledTasks[selectedIndex].isSummary
          ? Math.min(5, scheduledTasks[selectedIndex].outlineLevel + 1)
          : scheduledTasks[selectedIndex].outlineLevel
        : 0;

    const newTask: Task = {
      id: `task_${Date.now()}`,
      wbsIndex: '',
      name: 'Nova Tarefa',
      durationDays: 1,
      startDate: startStr,
      endDate: endStr,
      progress: 0,
      mode: defaultTaskMode,
      predecessorText: '',
      resourceNames: [],
      outlineLevel: parentLevel,
      isSummary: false,
      isMilestone: false,
      cost: 0,
    };

    let newTasks: Task[];
    if (selectedIndex >= 0) {
      newTasks = [
        ...scheduledTasks.slice(0, selectedIndex + 1),
        newTask,
        ...scheduledTasks.slice(selectedIndex + 1),
      ];
    } else {
      newTasks = [...scheduledTasks, newTask];
    }

    pushTaskState(remapPredecessorsForNewTaskOrder(scheduledTasks, newTasks));
    setSelectedTaskId(newTask.id);
  };

  const handleAddMilestone = () => {
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    const today = toWorkDay(new Date(), activeDays, exceptions);
    const dateStr = toISODate(today);

    const newTask: Task = {
      id: `mstone_${Date.now()}`,
      wbsIndex: '',
      name: 'Novo Marco',
      durationDays: 0,
      startDate: dateStr,
      endDate: dateStr,
      progress: 0,
      mode: 'auto',
      predecessorText: '',
      resourceNames: [],
      outlineLevel: 1,
      isSummary: false,
      isMilestone: true,
      cost: 0,
    };
    pushTaskState([...scheduledTasks, newTask]);
    setSelectedTaskId(newTask.id);
  };

  const handleAddSummaryTask = () => {
    const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
    const exceptions = metadata.exceptions || [];
    const today = toWorkDay(new Date(), activeDays, exceptions);
    const dateStr = toISODate(today);
    const nowTs = Date.now();

    const subprojectTask: Task = {
      id: `subproj_${nowTs}`,
      wbsIndex: '',
      name: 'Novo Subprojeto',
      durationDays: 1,
      startDate: dateStr,
      endDate: dateStr,
      progress: 0,
      mode: 'auto',
      predecessorText: '',
      resourceNames: [],
      outlineLevel: 0,
      isSummary: true,
      isMilestone: false,
      cost: 0,
    };

    const initialChildTask: Task = {
      id: `task_${nowTs + 1}`,
      wbsIndex: '',
      name: 'Primeira Tarefa do Subprojeto',
      durationDays: 2,
      startDate: dateStr,
      endDate: toISODate(addWorkDays(today, 2, activeDays, exceptions)),
      progress: 0,
      mode: defaultTaskMode,
      predecessorText: '',
      resourceNames: [],
      outlineLevel: 1,
      isSummary: false,
      isMilestone: false,
      cost: 0,
    };

    pushTaskState([...scheduledTasks, subprojectTask, initialChildTask]);
    setSelectedTaskId(subprojectTask.id);
    setSelectedDetailTaskId(subprojectTask.id);
  };

  // Seleção Múltipla com suporte a Ctrl+Clique (não adjacentes) e Shift+Clique em sequência (Intervalo)
  const handleToggleCheckTask = useCallback(
    (taskId: string, shiftKey: boolean, ctrlKey: boolean = false) => {
      const visible = getVisibleTasks(scheduledTasks);
      const anchorId = lastCheckedTaskIdRef.current || selectedTaskId;

      if (shiftKey && anchorId) {
        const startIdx = visible.findIndex((t) => t.id === anchorId);
        const endIdx = visible.findIndex((t) => t.id === taskId);

        if (startIdx >= 0 && endIdx >= 0) {
          const from = Math.min(startIdx, endIdx);
          const to = Math.max(startIdx, endIdx);
          const rangeIds = visible.slice(from, to + 1).map((t) => t.id);

          setCheckedTaskIds((prev) => {
            const nextSet = new Set(prev);
            rangeIds.forEach((id) => nextSet.add(id));
            return Array.from(nextSet);
          });
          lastCheckedTaskIdRef.current = taskId;
          setSelectedTaskId(taskId);
          return;
        }
      }

      setCheckedTaskIds((prev) => {
        // Quando usuário clica em uma tarefa (selectedTaskId) e segura Ctrl clicando em outra,
        // garante que a tarefa âncora anterior também entre na seleção múltipla.
        if (ctrlKey && prev.length === 0 && selectedTaskId && selectedTaskId !== taskId) {
          return [selectedTaskId, taskId];
        }
        const exists = prev.includes(taskId);
        return exists ? prev.filter((id) => id !== taskId) : [...prev, taskId];
      });
      lastCheckedTaskIdRef.current = taskId;
      setSelectedTaskId(taskId);
    },
    [scheduledTasks, selectedTaskId]
  );

  const handleSelectAllTasks = useCallback((taskIds: string[]) => {
    setCheckedTaskIds(taskIds);
  }, []);

  const handleClearCheckedTasks = useCallback(() => {
    setCheckedTaskIds([]);
    lastCheckedTaskIdRef.current = null;
  }, []);

  const handleDeleteSelected = () => {
    if (checkedTaskIds.length > 0) {
      const toRemove = new Set(checkedTaskIds);
      const removedAttachments = scheduledTasks
        .filter((t) => toRemove.has(t.id))
        .flatMap((t) => t.attachments || []);
      if (removedAttachments.length > 0) {
        deleteTaskAttachmentsBatch(removedAttachments).catch(() => {});
      }
      const count = toRemove.size;
      const newTasks = scheduledTasks.filter((t) => !toRemove.has(t.id));
      pushTaskState(remapPredecessorsForNewTaskOrder(scheduledTasks, newTasks));
      setCheckedTaskIds([]);
      lastCheckedTaskIdRef.current = null;
      if (selectedTaskId && toRemove.has(selectedTaskId)) {
        setSelectedTaskId(null);
      }
      showToast(`${count} ${count === 1 ? 'item excluído' : 'itens excluídos'} com sucesso!`);
      return;
    }
    if (!selectedTaskId) return;
    const removedTask = scheduledTasks.find((t) => t.id === selectedTaskId);
    if (removedTask?.attachments && removedTask.attachments.length > 0) {
      deleteTaskAttachmentsBatch(removedTask.attachments).catch(() => {});
    }
    const newTasks = scheduledTasks.filter((t) => t.id !== selectedTaskId);
    pushTaskState(remapPredecessorsForNewTaskOrder(scheduledTasks, newTasks));
    setSelectedTaskId(null);
  };

  const handleIndentTask = () => {
    const targetIds =
      checkedTaskIds.length > 0
        ? new Set(checkedTaskIds)
        : selectedTaskId
          ? new Set([selectedTaskId])
          : null;
    if (!targetIds || targetIds.size === 0) return;

    const newTasks = scheduledTasks.map((t) =>
      targetIds.has(t.id) ? { ...t, outlineLevel: Math.min(5, t.outlineLevel + 1) } : t
    );
    pushTaskState(newTasks);
  };

  const handleOutdentTask = () => {
    const targetIds =
      checkedTaskIds.length > 0
        ? new Set(checkedTaskIds)
        : selectedTaskId
          ? new Set([selectedTaskId])
          : null;
    if (!targetIds || targetIds.size === 0) return;

    const newTasks = scheduledTasks.map((t) =>
      targetIds.has(t.id) ? { ...t, outlineLevel: Math.max(0, t.outlineLevel - 1) } : t
    );
    pushTaskState(newTasks);
  };

  const handleLinkTasks = useCallback(() => {
    const rowNumMap = new Map<string, number>();
    scheduledTasks.forEach((t, idx) => rowNumMap.set(t.id, idx + 1));

    // Caso 1: 2 ou mais tarefas marcadas/selecionadas -> Vincular em cascata (Término a Início)
    if (checkedTaskIds.length >= 2) {
      const checkedSet = new Set(checkedTaskIds);
      const chain = scheduledTasks
        .filter((t) => checkedSet.has(t.id) && !t.isSummary)
        .sort((a, b) => (rowNumMap.get(a.id) || 0) - (rowNumMap.get(b.id) || 0));

      if (chain.length < 2) {
        showToast('Selecione pelo menos 2 tarefas (não Subprojetos) para vincular em cascata.');
        return;
      }

      const workingTasks = [...scheduledTasks];
      let linksAdded = 0;

      for (let i = 1; i < chain.length; i++) {
        const prevTask = chain[i - 1];
        const currTask = chain[i];
        const prevRowNum = rowNumMap.get(prevTask.id);
        const currRowNum = rowNumMap.get(currTask.id);
        if (!prevRowNum || !currRowNum) continue;

        const currIdx = currRowNum - 1;
        const currentExisting = workingTasks[currIdx];
        const existingPreds = parsePredecessors(currentExisting.predecessorText);
        if (existingPreds.some((p) => p.predId === prevRowNum)) continue;

        const rawPrev = (currentExisting.predecessorText || '').trim();
        const sep = rawPrev.includes(',') && !rawPrev.includes(';') ? ', ' : ';';
        const nextPredText = rawPrev ? `${rawPrev}${sep}${prevRowNum}` : `${prevRowNum}`;

        const cycleCheck = detectCircularDependency(workingTasks, currTask.id, nextPredText);
        if (cycleCheck.hasCycle) {
          showToast(
            cycleCheck.message ||
              'Referência circular bloqueada ao tentar vincular tarefas em cascata.'
          );
          return;
        }

        workingTasks[currIdx] = { ...currentExisting, predecessorText: nextPredText };
        linksAdded++;
      }

      if (linksAdded === 0) {
        showToast('As tarefas selecionadas já possuem estes vínculos Término-Início.');
        return;
      }

      pushTaskState(workingTasks);
      showToast(
        `Vínculo Término-Início (TI) em cascata aplicado a ${chain.length} tarefas! (Ctrl+F2)`
      );
      return;
    }

    // Caso 2: 1 tarefa selecionada -> Vincular à tarefa executável imediatamente anterior
    const singleId = checkedTaskIds.length === 1 ? checkedTaskIds[0] : selectedTaskId;
    if (!singleId) return;

    const idx = scheduledTasks.findIndex((t) => t.id === singleId);
    if (idx <= 0) return;

    const current = scheduledTasks[idx];
    if (current.isSummary) {
      showToast('Subprojetos são agrupadores EAP; selecione tarefas para vincular.');
      return;
    }

    let prevExecIdx = -1;
    for (let p = idx - 1; p >= 0; p--) {
      if (!scheduledTasks[p].isSummary) {
        prevExecIdx = p;
        break;
      }
    }
    if (prevExecIdx < 0) return;

    const predRowNum = prevExecIdx + 1;
    const existingPreds = parsePredecessors(current.predecessorText);
    if (existingPreds.some((p) => p.predId === predRowNum)) {
      showToast(`A Tarefa #${idx + 1} já depende da Tarefa #${predRowNum}.`);
      return;
    }

    const rawPrev = (current.predecessorText || '').trim();
    const sep = rawPrev.includes(',') && !rawPrev.includes(';') ? ', ' : ';';
    const newPreds = rawPrev ? `${rawPrev}${sep}${predRowNum}` : `${predRowNum}`;

    const cycleCheck = detectCircularDependency(scheduledTasks, current.id, newPreds);
    if (cycleCheck.hasCycle) {
      showToast(
        cycleCheck.message ||
          'Referência circular bloqueada: remova a dependência mútua entre as tarefas.'
      );
      return;
    }

    const updated = scheduledTasks.map((t) =>
      t.id === singleId ? { ...t, predecessorText: newPreds } : t
    );
    pushTaskState(updated);
    showToast(`Tarefa #${idx + 1} vinculada à #${predRowNum} (TI)!`);
  }, [checkedTaskIds, selectedTaskId, scheduledTasks, pushTaskState, showToast]);

  const handleUnlinkTasks = useCallback(() => {
    const targetIds =
      checkedTaskIds.length > 0
        ? new Set(checkedTaskIds)
        : selectedTaskId
          ? new Set([selectedTaskId])
          : null;
    if (!targetIds || targetIds.size === 0) return;

    const linkedTargets = scheduledTasks.filter(
      (t) => targetIds.has(t.id) && (t.predecessorText || '').trim() !== ''
    );
    if (linkedTargets.length === 0) {
      showToast('As tarefas selecionadas não possuem predecessoras para desvincular.');
      return;
    }

    const updated = scheduledTasks.map((t) =>
      targetIds.has(t.id) ? { ...t, predecessorText: '' } : t
    );
    pushTaskState(updated);
    showToast(
      `Vínculos removidos de ${linkedTargets.length} ${linkedTargets.length === 1 ? 'tarefa' : 'tarefas'}! (Ctrl+Shift+F2)`
    );
  }, [checkedTaskIds, selectedTaskId, scheduledTasks, pushTaskState, showToast]);

  const handleSetProgress = (progress: number) => {
    const todayIso = toISODate(new Date());
    if (checkedTaskIds.length > 0) {
      const targetIds = new Set(checkedTaskIds);
      const updated = scheduledTasks.map((t) => {
        if (!targetIds.has(t.id) || t.isSummary) return t;
        const nextKanban: KanbanStatus | undefined =
          t.kanbanStatus === 'icebox'
            ? 'icebox'
            : progress >= 100
              ? 'done'
              : t.progress >= 100
                ? progress > 0
                  ? 'in_progress'
                  : 'sprint_todo'
                : t.progress === 0 &&
                    progress > 0 &&
                    progress < 100 &&
                    (!t.kanbanStatus ||
                      t.kanbanStatus === 'backlog' ||
                      t.kanbanStatus === 'sprint_todo')
                  ? 'in_progress'
                  : t.kanbanStatus;
        return {
          ...t,
          progress,
          kanbanStatus: nextKanban,
          completedAt: progress >= 100 ? t.completedAt || todayIso : undefined,
          ...(progress >= 100 ? { isBlocked: false, blockerNote: undefined } : {}),
        };
      });
      pushTaskState(updated);
      showToast(`Progresso atualizado (${progress}%) nas tarefas selecionadas!`);
      return;
    }
    if (!selectedTaskId) return;
    handleUpdateTask(selectedTaskId, { progress });
  };

  const handleSetTaskMode = (mode: 'manual' | 'auto') => {
    setDefaultTaskMode(mode);
    if (checkedTaskIds.length > 0) {
      const targetIds = new Set(checkedTaskIds);
      const updated = scheduledTasks.map((t) =>
        targetIds.has(t.id) ? { ...t, mode } : t
      );
      pushTaskState(updated);
      return;
    }
    if (selectedTaskId) {
      handleUpdateTask(selectedTaskId, { mode });
    }
  };

  // Exportação e Importação
  const handleExportXLSX = () => {
    exportToXLSX(scheduledTasks, resources, metadata);
  };

  const handleExportCSV = () => {
    exportToCSV(scheduledTasks, metadata);
  };

  const handleExportJSON = () => {
    const jsonData = JSON.stringify({ metadata, resources, tasks: scheduledTasks }, null, 2);
    const blob = new Blob([jsonData], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${metadata.title || 'projeto'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e: any) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const parsed = JSON.parse(event.target?.result as string);
          if (parsed.tasks) {
            const nextMeta: ProjectMetadata = parsed.metadata
              ? {
                  ...defaultMetadata,
                  ...parsed.metadata,
                  activeWeekDays: parsed.metadata.activeWeekDays || [1, 2, 3, 4, 5],
                  exceptions: parsed.metadata.exceptions || [],
                }
              : metadata;
            const recalculated = recalculateSchedule(
              parsed.tasks,
              nextMeta.activeWeekDays || [1, 2, 3, 4, 5],
              nextMeta.exceptions || []
            );
            setTasks(recalculated);
            if (parsed.resources) setResources(parsed.resources);
            if (parsed.metadata) setMetadata(nextMeta);
            saveToStorage(recalculated, parsed.resources || resources, nextMeta);
            setIsBackstageOpen(false);
            showToast('Projeto importado com sucesso!');
          }
        } catch (err) {
          showToast('Erro ao carregar arquivo JSON.');
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const handleNewProject = () => {
    if (confirm('Deseja iniciar um novo projeto? As alterações atuais serão salvas como cópia.')) {
      setTasks([]);
      setSelectedTaskId(null);
      saveToStorage([], resources, metadata);
      setIsBackstageOpen(false);
      showToast('Novo projeto iniciado.');
    }
  };

  // Atualizador do Plugin NEXO com Auto-Save
  const handleUpdateNexoState = useCallback((next: NexoProjectState) => {
    setSaveStatus('saving');
    setNexoState(next);
    if (currentUserRef.current) {
      saveUserProjectToCloud(currentUserRef.current, {
        tasks: latestProjectRef.current.tasks,
        resources: latestProjectRef.current.resources,
        metadata: latestProjectRef.current.metadata,
        nexoState: next,
        rowHeights: latestProjectRef.current.rowHeights,
        draftsState: latestProjectRef.current.draftsState,
        scrumbleState: latestProjectRef.current.scrumbleState,
      }).catch(() => {});
    }
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      setSaveStatus('saved');
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setLastSavedTime(timeStr);
    }, 350);
  }, []);

  // Atualizador do Plugin DRAFTS com Auto-Save (nuvem + cache local)
  const handleUpdateDraftsState = useCallback((next: DraftsState) => {
    setSaveStatus('saving');
    setDraftsState(next);
    cacheDraftsStateLocally(currentUserRef.current?.id, next);
    try {
      localStorage.setItem('pivot_drafts_local_fallback', JSON.stringify(next));
    } catch {
      // ignore quota
    }
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      if (currentUserRef.current) {
        try {
          await saveUserProjectToCloud(currentUserRef.current, {
            tasks: latestProjectRef.current.tasks,
            resources: latestProjectRef.current.resources,
            metadata: latestProjectRef.current.metadata,
            nexoState: latestProjectRef.current.nexoState,
            rowHeights: latestProjectRef.current.rowHeights,
            draftsState: next,
            scrumbleState: latestProjectRef.current.scrumbleState,
          });
        } catch {
          // fallback silencioso
        }
      }
      setSaveStatus('saved');
      const now = new Date();
      const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      setLastSavedTime(timeStr);
    }, 450);
  }, []);

  const handleDraftsCommand = useCallback((action: DraftsExternalCommand['action']) => {
    setDraftsCommand((prev) => ({
      seq: (prev?.seq || 0) + 1,
      action,
    }));
  }, []);

  // Atualizador do Plugin SCRUMBLE com Auto-Save (nuvem + cache local, compatível com StrictMode)
  const handleUpdateScrumbleState = useCallback(
    (updater: (prev: ScrumbleState) => ScrumbleState) => {
      const next = updater(latestProjectRef.current.scrumbleState);
      latestProjectRef.current.scrumbleState = next;
      setScrumbleState(next);
      setSaveStatus('saving');
      try {
        localStorage.setItem('pivot_scrumble_local_fallback', JSON.stringify(next));
      } catch {
        // ignore quota
      }
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = setTimeout(async () => {
        if (currentUserRef.current) {
          try {
            await saveUserProjectToCloud(currentUserRef.current, {
              tasks: latestProjectRef.current.tasks,
              resources: latestProjectRef.current.resources,
              metadata: latestProjectRef.current.metadata,
              nexoState: latestProjectRef.current.nexoState,
              rowHeights: latestProjectRef.current.rowHeights,
              draftsState: latestProjectRef.current.draftsState,
              scrumbleState: next,
            });
          } catch {
            // fallback silencioso
          }
        }
        setSaveStatus('saved');
        const now = new Date();
        const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        setLastSavedTime(timeStr);
      }, 400);
    },
    []
  );

  const handleScrumbleCommand = useCallback((type: ScrumbleExternalCommand['type']) => {
    setScrumbleCommand((prev) => ({
      id: (prev?.id || 0) + 1,
      type,
    }));
  }, []);

  const handleBatchUpdateTasks = useCallback(
    (updater: (prev: Task[]) => Task[]) => {
      const nextTasks = updater(scheduledTasks);
      pushTaskState(nextTasks);
    },
    [scheduledTasks, pushTaskState]
  );

  const handleAddQuickScrumbleTask = useCallback(
    (
      name: string,
      opts: {
        subprojectId?: string;
        kanbanStatus: KanbanStatus;
        sprintId?: string;
        storyPoints?: number;
      }
    ) => {
      const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
      const exceptions = metadata.exceptions || [];
      const today = toWorkDay(new Date(), activeDays, exceptions);
      const startStr = toISODate(today);
      const endStr = toISODate(addWorkDays(today, 1, activeDays, exceptions));

      let insertIdx = scheduledTasks.length;
      let outlineLevel = 0;

      if (opts.subprojectId) {
        const subIdx = scheduledTasks.findIndex((t) => t.id === opts.subprojectId);
        if (subIdx >= 0) {
          const baseLevel = scheduledTasks[subIdx].outlineLevel;
          outlineLevel = Math.min(5, baseLevel + 1);
          insertIdx = subIdx + 1;
          while (
            insertIdx < scheduledTasks.length &&
            scheduledTasks[insertIdx].outlineLevel > baseLevel
          ) {
            insertIdx++;
          }
        }
      }

      const newTask: Task = {
        id: `task_${Date.now()}`,
        wbsIndex: '',
        name,
        durationDays: 1,
        startDate: startStr,
        endDate: endStr,
        progress: opts.kanbanStatus === 'in_progress' ? 25 : opts.kanbanStatus === 'done' ? 100 : 0,
        mode: defaultTaskMode,
        predecessorText: '',
        resourceNames: [],
        outlineLevel,
        isSummary: false,
        isMilestone: false,
        cost: 0,
        kanbanStatus: opts.kanbanStatus,
        sprintId: opts.sprintId,
        storyPoints: opts.storyPoints,
      };

      const nextList = [
        ...scheduledTasks.slice(0, insertIdx),
        newTask,
        ...scheduledTasks.slice(insertIdx),
      ];
      pushTaskState(remapPredecessorsForNewTaskOrder(scheduledTasks, nextList));
      setSelectedTaskId(newTask.id);
    },
    [scheduledTasks, metadata.activeWeekDays, metadata.exceptions, defaultTaskMode, pushTaskState]
  );

  const handleOpenSubprojectInScrumble = useCallback(
    (subprojectId: string, openIcebox?: boolean) => {
      handleUpdateScrumbleState((prev) => ({
        ...prev,
        activeSubprojectId: subprojectId,
        ...(openIcebox !== undefined ? { showIceboxColumn: openIcebox || prev.showIceboxColumn } : {}),
      }));
      setViewMode('scrumble');
    },
    [handleUpdateScrumbleState]
  );

  const handleStartNewNexoProject = useCallback(() => {
    handleUpdateNexoState({
      pointB: {
        deliverable: '',
        successMetric: '',
        targetDate: '',
        isCalibrated: false,
      },
      milestones: [],
      reachedPointA: false,
      logicValidated: false,
      ignitionApproved: false,
      activePhase: 1,
      roleView: 'architect',
      isFocusModeNewProject: true,
      retrospectives: nexoState.retrospectives || [],
    });
    showToast('Calibrador de Foco ativado: defina seu Ponto B.');
  }, [handleUpdateNexoState, nexoState.retrospectives, showToast]);

  const handleSelectNexoPhase = useCallback(
    (phase: NexoPhase) => {
      handleUpdateNexoState({
        ...nexoState,
        activePhase: phase,
        roleView: 'architect',
      });
    },
    [handleUpdateNexoState, nexoState]
  );

  const handleToggleNexoRoleView = useCallback(
    (role: NexoRoleView) => {
      handleUpdateNexoState({
        ...nexoState,
        roleView: role,
      });
    },
    [handleUpdateNexoState, nexoState]
  );

  // Sincroniza os Milestones da Arquitetura Nexo para a Planilha / Gráfico de Gantt como um Subprojeto
  const handleSyncNexoToGantt = useCallback(
    (stateToSync?: NexoProjectState) => {
      const targetState = stateToSync || nexoState;
      if (targetState.milestones.length === 0) {
        showToast('Adicione pelo menos 1 Milestone no Nexo para enviar ao Gantt.');
        return;
      }
      const activeDays = metadata.activeWeekDays || [1, 2, 3, 4, 5];
      const exceptions = metadata.exceptions || [];
      const today = toWorkDay(new Date(), activeDays, exceptions);
      const nexoDirection = targetState.scheduleDirection || 'backward';

      // Cria um Subprojeto com o Ponto B + subtarefas encadeadas (mantendo o modo Reverso ALAP ou Forward ASAP)
      const summaryId = `nexo_sum_${Date.now()}`;
      const summaryTask: Task = {
        id: summaryId,
        wbsIndex: '',
        name: `[NEXO Ponto B] ${targetState.pointB.deliverable || 'Projeto Nexo'}`,
        durationDays: 1,
        startDate: toISODate(today),
        endDate: targetState.pointB.targetDate || toISODate(today),
        scheduleDirection: nexoDirection,
        targetEndDate:
          nexoDirection === 'backward'
            ? targetState.pointB.targetDate || toISODate(today)
            : undefined,
        progress: 0,
        mode: 'auto',
        predecessorText: '',
        resourceNames: [],
        outlineLevel: 0,
        isSummary: true,
        isMilestone: false,
        cost: 0,
        notes: `Métrica de Sucesso: ${targetState.pointB.successMetric || '-'}`,
      };

      const baseRowNumber = scheduledTasks.length + 2; // +1 para summary, +1 para 1-based index
      const generatedTasks: Task[] = targetState.milestones.map((m, idx) => {
        const dur = Math.max(1, m.leadTimeDays || 1);
        const endDt = m.deadline ? parseISODate(m.deadline) : addWorkDays(today, dur, activeDays, exceptions);
        const startDt = m.startDate
          ? parseISODate(m.startDate)
          : addWorkDays(endDt, -(dur - 1), activeDays, exceptions);

        let predText = '';
        if (m.predecessorText !== undefined) {
          const sep = m.predecessorText.includes(';') ? ';' : ', ';
          predText = m.predecessorText
            .split(/[;,]+/)
            .map((part) => {
              const trimmed = part.trim();
              const match = trimmed.match(/^(\d+)\s*(.*)$/);
              if (!match) return '';
              const nexoNum = parseInt(match[1], 10);
              if (isNaN(nexoNum) || nexoNum < 1 || nexoNum > targetState.milestones.length) return '';
              return `${baseRowNumber + nexoNum - 1}${(match[2] || '').trim()}`;
            })
            .filter(Boolean)
            .join(sep);
        } else if (idx > 0) {
          predText = String(baseRowNumber + idx - 1);
        }

        return {
          id: `nexo_task_${m.id}_${Date.now()}`,
          wbsIndex: '',
          name: m.title,
          durationDays: dur,
          startDate: toISODate(startDt),
          endDate: toISODate(endDt),
          progress: m.completed ? 100 : 0,
          mode: 'auto',
          predecessorText: predText,
          resourceNames: m.owner ? [m.owner] : [],
          outlineLevel: 1,
          isSummary: false,
          isMilestone: false,
          cost: Number(m.budget) || 0,
          notes: m.resources ? `Recursos Nexo: ${m.resources}` : undefined,
          subTasks: m.checklist.map((c) => ({
            id: c.id,
            title: c.text,
            done: c.done,
          })),
        };
      });

      pushTaskState([...scheduledTasks, summaryTask, ...generatedTasks]);
      setViewMode('gantt');
      showToast(`${generatedTasks.length} Milestones do Nexo sincronizados no Gráfico de Gantt!`);
    },
    [nexoState, metadata.activeWeekDays, metadata.exceptions, scheduledTasks, pushTaskState, showToast]
  );

  // Redimensionamento do Splitter
  const handleMouseDownSplitter = () => {
    isDraggingSplitter.current = true;
    document.body.style.cursor = 'col-resize';
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingSplitter.current) return;
      if (e.clientX < 140) {
        updateAndPersistSplitWidth(0);
      } else {
        const newWidth = Math.max(260, Math.min(window.innerWidth - 280, e.clientX));
        updateAndPersistSplitWidth(newWidth);
      }
    };

    const handleMouseUp = () => {
      if (isDraggingSplitter.current) {
        isDraggingSplitter.current = false;
        document.body.style.cursor = 'default';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [updateAndPersistSplitWidth]);

  const handleUpdateProjectTitle = useCallback(
    (newTitle: string) => {
      const updatedMeta: ProjectMetadata = {
        ...metadata,
        title: newTitle,
      };
      setMetadata(updatedMeta);
      saveToStorage(scheduledTasks, resources, updatedMeta);
      showToast('Título do projeto atualizado!');
    },
    [metadata, scheduledTasks, resources, saveToStorage, showToast]
  );

  // Atalhos de teclado globais (Ctrl+S, Ctrl+Z, Ctrl+Y, Ctrl+F2 Vincular em Cascata, Ctrl+Shift+F2 Desvincular)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleManualSave();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        if (viewMode === 'drafts' || viewMode === 'scrumble') return; // Drafts e Scrumble possuem controle próprio de edição/desfazer
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        if (viewMode === 'drafts' || viewMode === 'scrumble') return;
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'F2') {
        if (viewMode === 'drafts' || viewMode === 'nexo' || viewMode === 'scrumble') return;
        e.preventDefault();
        if (e.shiftKey) {
          handleUnlinkTasks();
        } else {
          handleLinkTasks();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, handleManualSave, handleLinkTasks, handleUnlinkTasks, viewMode]);

  const selectedTaskObj = scheduledTasks.find((t) => t.id === selectedTaskId);

  if (isAuthChecking || isCloudLoading) {
    return (
      <div className="auth-loading-screen">
        <Loader2 size={28} className="spin-icon" />
        <span>Sincronizando seu ambiente na nuvem...</span>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const renderSplitterQuickSnap = () => (
    <div
      className={`splitter-handle ${splitWidth === 0 ? 'is-collapsed' : ''}`}
      onMouseDown={handleMouseDownSplitter}
      onDoubleClick={handleDoubleClickSplitter}
      title="Arraste para redimensionar os painéis (ou dê duplo clique para recolher/restaurar a Planilha)"
    >
      <div className="splitter-bar"></div>
      <div
        className="splitter-quick-snap-group"
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
      >
        {splitWidth > 0 && (
          <button
            type="button"
            className="splitter-snap-btn"
            onClick={() => handleSnapSplit('collapse-sheet')}
            title="Ocultar Planilha (Expandir painel direito em 100%)"
          >
            <ChevronLeft size={12} />
          </button>
        )}
        <button
          type="button"
          className={`splitter-snap-btn ${splitWidth === 0 ? 'restore-pill' : ''}`}
          onClick={() => handleSnapSplit('balanced')}
          title={
            splitWidth === 0
              ? 'Restaurar Planilha Lateral (Divisão Equilibrada)'
              : 'Divisão Equilibrada (Padrão)'
          }
        >
          <Columns size={11} />
          {splitWidth === 0 && <span>Planilha</span>}
        </button>
        {splitWidth < Math.floor(window.innerWidth * 0.6) && (
          <button
            type="button"
            className="splitter-snap-btn"
            onClick={() => handleSnapSplit(splitWidth === 0 ? 'balanced' : 'wide-sheet')}
            title={
              splitWidth === 0
                ? 'Expandir Planilha Lateral'
                : 'Ampliar Planilha para edição de colunas'
            }
          >
            <ChevronRight size={12} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="ms-project-app">
      {/* Faixa de Opções (Ribbon) Estilo Office 2010 */}
      <Ribbon
        projectTitle={metadata.title}
        onUpdateProjectTitle={handleUpdateProjectTitle}
        saveStatus={saveStatus}
        lastSavedTime={lastSavedTime}
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        viewMode={viewMode}
        setViewMode={setViewMode}
        zoomLevel={zoomLevel}
        setZoomLevel={setZoomLevel}
        showCriticalPath={showCriticalPath}
        setShowCriticalPath={setShowCriticalPath}
        showGridLines={showGridLines}
        setShowGridLines={setShowGridLines}
        showBaseline={showBaseline}
        setShowBaseline={setShowBaseline}
        onOpenBaselineModal={() => setIsBaselineModalOpen(true)}
        baselineCount={baselineTasksCount}
        onOpenBackstage={() => setIsBackstageOpen(true)}
        onSave={handleManualSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={history.length > 0}
        canRedo={future.length > 0}
        onAddTask={handleAddTask}
        onAddMilestone={handleAddMilestone}
        onAddSummaryTask={handleAddSummaryTask}
        onDeleteSelected={handleDeleteSelected}
        onIndentTask={handleIndentTask}
        onOutdentTask={handleOutdentTask}
        onLinkTasks={handleLinkTasks}
        onUnlinkTasks={handleUnlinkTasks}
        onSetProgress={handleSetProgress}
        onSetTaskMode={handleSetTaskMode}
        onOpenExceptionsModal={() => setIsExceptionsModalOpen(true)}
        exceptionsCount={(() => {
          const seen = new Set<string>();
          scheduledTasks.forEach((t) => {
            if (!t.isSummary || !t.exceptions) return;
            t.exceptions.forEach((ex) => {
              const normEnd = ex.endDate && ex.endDate >= ex.date ? ex.endDate : ex.date;
              const key = `${ex.date}|${normEnd}|${(ex.name || '').trim().toLowerCase()}|${ex.type}|${ex.isWorkingDay ? '1' : '0'}`;
              seen.add(key);
            });
          });
          return seen.size;
        })()}
        onOpenResourceSheet={() => setIsResourceModalOpen(true)}
        onOpenCostReport={() => setIsCostReportOpen(true)}
        selectedTaskId={selectedTaskId}
        nexoActivePhase={nexoState.activePhase}
        nexoRoleView={nexoState.roleView}
        onSelectNexoPhase={handleSelectNexoPhase}
        onToggleNexoRoleView={handleToggleNexoRoleView}
        onStartNewNexoProject={handleStartNewNexoProject}
        onSyncNexoToGantt={handleSyncNexoToGantt}
        onDraftsCommand={handleDraftsCommand}
        onScrumbleCommand={handleScrumbleCommand}
        userEmail={currentUser.email}
        onLogout={handleLogout}
      />

      {/* Alerta Visual de Prazo Estourado no Agendamento Reverso (De Trás para Frente) */}
      {viewMode !== 'nexo' &&
        viewMode !== 'drafts' &&
        viewMode !== 'scrumble' &&
        (() => {
          const overdueSummaries = scheduledTasks.filter(
            (t) => t.isSummary && t.scheduleDirection === 'backward' && t.isOverdueStart
          );
          if (overdueSummaries.length === 0) return null;
          const first = overdueSummaries[0];
          return (
            <div className="backward-overdue-workspace-banner">
              <div className="backward-overdue-banner-left">
                <AlertTriangle size={16} className="overdue-banner-icon" />
                <span>
                  <strong>Alerta de Prazo Estourado (Agendamento Reverso):</strong> O cálculo de trás para frente do Subprojeto{' '}
                  <strong>"{first.name}"</strong> (Data Limite:{' '}
                  <strong>{formatDatePTBR(first.targetEndDate || first.endDate)}</strong>) resultou na data de início{' '}
                  <strong>{formatDatePTBR(first.startDate)}</strong> (no passado). O prazo é inviável com as durações atuais.
                </span>
              </div>
              <button
                type="button"
                className="backward-overdue-banner-btn"
                onClick={() => setSelectedDetailTaskId(first.id)}
              >
                Ajustar Data Limite / Configurar
              </button>
            </div>
          );
        })()}

      {/* Área Principal de Trabalho (Split Panes: Planilha de Tarefas, Gráfico de Gantt, Minha Semana, Nexo, Drafts ou Scrumble) */}
      <div className="workspace-container">
        {viewMode === 'scrumble' ? (
          <ScrumblePlugin
            tasks={scheduledTasks}
            resources={resources}
            metadata={metadata}
            scrumbleState={scrumbleState}
            onUpdateScrumbleState={handleUpdateScrumbleState}
            onUpdateTask={handleUpdateTask}
            onBatchUpdateTasks={handleBatchUpdateTasks}
            onAddQuickTask={handleAddQuickScrumbleTask}
            onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
            onSwitchToGantt={(subId) => {
              if (subId) setSelectedTaskId(subId);
              setViewMode('gantt');
            }}
            externalCommand={scrumbleCommand}
            onClearExternalCommand={() => setScrumbleCommand(null)}
            onShowToast={showToast}
          />
        ) : viewMode === 'drafts' ? (
          <DraftsPlugin
            draftsState={draftsState}
            onUpdateDraftsState={handleUpdateDraftsState}
            currentUserId={currentUser.id}
            externalCommand={draftsCommand}
          />
        ) : viewMode === 'nexo' ? (
          <NexoPlugin
            nexoState={nexoState}
            onUpdateNexoState={handleUpdateNexoState}
            resources={resources}
            activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
            exceptions={metadata.exceptions || []}
            onSyncToGantt={handleSyncNexoToGantt}
          />
        ) : viewMode === 'gantt' ? (
          <>
            {splitWidth > 0 && (
              <div className="sheet-pane" style={{ width: `${splitWidth}px` }}>
                <TaskSheet
                  tasks={scheduledTasks}
                  resources={resources}
                  activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                  exceptions={metadata.exceptions || []}
                  selectedTaskId={selectedTaskId}
                  checkedTaskIds={checkedTaskIds}
                  onSelectTask={setSelectedTaskId}
                  onToggleCheckTask={handleToggleCheckTask}
                  onSelectAllTasks={handleSelectAllTasks}
                  onClearCheckedTasks={handleClearCheckedTasks}
                  onBulkDeleteTasks={handleDeleteSelected}
                  onBulkSetProgress={handleSetProgress}
                  onBulkIndentTasks={handleIndentTask}
                  onBulkOutdentTasks={handleOutdentTask}
                  onBulkLinkTasks={handleLinkTasks}
                  onBulkUnlinkTasks={handleUnlinkTasks}
                  onUpdateTask={handleUpdateTask}
                  onToggleCollapse={(id) => {
                    const t = scheduledTasks.find((item) => item.id === id);
                    if (t) handleUpdateTask(id, { collapsed: !t.collapsed });
                  }}
                  onAddTask={handleAddTask}
                  onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                  onOpenSubprojectInScrumble={handleOpenSubprojectInScrumble}
                  rowHeights={rowHeights}
                  onUpdateRowHeight={handleUpdateRowHeight}
                  scrollTop={0}
                  onScroll={handleScroll('sheet')}
                  scrollRef={taskSheetScrollRef}
                />
              </div>
            )}

            {renderSplitterQuickSnap()}

            <div className="gantt-pane">
              <GanttChart
                tasks={scheduledTasks}
                zoomLevel={zoomLevel}
                showCriticalPath={showCriticalPath}
                showGridLines={showGridLines}
                showBaseline={showBaseline}
                selectedTaskId={selectedTaskId}
                checkedTaskIds={checkedTaskIds}
                onSelectTask={setSelectedTaskId}
                onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                rowHeights={rowHeights}
                scrollTop={0}
                onScroll={handleScroll('gantt')}
                scrollRef={ganttScrollRef}
                activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                exceptions={metadata.exceptions || []}
              />
            </div>
          </>
        ) : viewMode === 'week' ? (
          <>
            {splitWidth > 0 && (
              <div className="sheet-pane" style={{ width: `${splitWidth}px` }}>
                <TaskSheet
                  tasks={scheduledTasks}
                  resources={resources}
                  activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                  exceptions={metadata.exceptions || []}
                  selectedTaskId={selectedTaskId}
                  checkedTaskIds={checkedTaskIds}
                  onSelectTask={setSelectedTaskId}
                  onToggleCheckTask={handleToggleCheckTask}
                  onSelectAllTasks={handleSelectAllTasks}
                  onClearCheckedTasks={handleClearCheckedTasks}
                  onBulkDeleteTasks={handleDeleteSelected}
                  onBulkSetProgress={handleSetProgress}
                  onBulkIndentTasks={handleIndentTask}
                  onBulkOutdentTasks={handleOutdentTask}
                  onBulkLinkTasks={handleLinkTasks}
                  onBulkUnlinkTasks={handleUnlinkTasks}
                  onUpdateTask={handleUpdateTask}
                  onToggleCollapse={(id) => {
                    const t = scheduledTasks.find((item) => item.id === id);
                    if (t) handleUpdateTask(id, { collapsed: !t.collapsed });
                  }}
                  onAddTask={handleAddTask}
                  onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                  onOpenSubprojectInScrumble={handleOpenSubprojectInScrumble}
                  rowHeights={rowHeights}
                  onUpdateRowHeight={handleUpdateRowHeight}
                  scrollTop={0}
                  onScroll={() => {}}
                  scrollRef={taskSheetScrollRef}
                />
              </div>
            )}

            {renderSplitterQuickSnap()}

            <div className="gantt-pane">
              <WeekView
                tasks={scheduledTasks}
                activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                exceptions={metadata.exceptions || []}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
              />
            </div>
          </>
        ) : viewMode === 'month' ? (
          <>
            {splitWidth > 0 && (
              <div className="sheet-pane" style={{ width: `${splitWidth}px` }}>
                <TaskSheet
                  tasks={scheduledTasks}
                  resources={resources}
                  activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                  exceptions={metadata.exceptions || []}
                  selectedTaskId={selectedTaskId}
                  checkedTaskIds={checkedTaskIds}
                  onSelectTask={setSelectedTaskId}
                  onToggleCheckTask={handleToggleCheckTask}
                  onSelectAllTasks={handleSelectAllTasks}
                  onClearCheckedTasks={handleClearCheckedTasks}
                  onBulkDeleteTasks={handleDeleteSelected}
                  onBulkSetProgress={handleSetProgress}
                  onBulkIndentTasks={handleIndentTask}
                  onBulkOutdentTasks={handleOutdentTask}
                  onBulkLinkTasks={handleLinkTasks}
                  onBulkUnlinkTasks={handleUnlinkTasks}
                  onUpdateTask={handleUpdateTask}
                  onToggleCollapse={(id) => {
                    const t = scheduledTasks.find((item) => item.id === id);
                    if (t) handleUpdateTask(id, { collapsed: !t.collapsed });
                  }}
                  onAddTask={handleAddTask}
                  onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                  onOpenSubprojectInScrumble={handleOpenSubprojectInScrumble}
                  rowHeights={rowHeights}
                  onUpdateRowHeight={handleUpdateRowHeight}
                  scrollTop={0}
                  onScroll={() => {}}
                  scrollRef={taskSheetScrollRef}
                />
              </div>
            )}

            {renderSplitterQuickSnap()}

            <div className="gantt-pane">
              <MonthView
                tasks={scheduledTasks}
                activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                exceptions={metadata.exceptions || []}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
              />
            </div>
          </>
        ) : viewMode === 'day' ? (
          <>
            {splitWidth > 0 && (
              <div className="sheet-pane" style={{ width: `${splitWidth}px` }}>
                <TaskSheet
                  tasks={scheduledTasks}
                  resources={resources}
                  activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                  exceptions={metadata.exceptions || []}
                  selectedTaskId={selectedTaskId}
                  checkedTaskIds={checkedTaskIds}
                  onSelectTask={setSelectedTaskId}
                  onToggleCheckTask={handleToggleCheckTask}
                  onSelectAllTasks={handleSelectAllTasks}
                  onClearCheckedTasks={handleClearCheckedTasks}
                  onBulkDeleteTasks={handleDeleteSelected}
                  onBulkSetProgress={handleSetProgress}
                  onBulkIndentTasks={handleIndentTask}
                  onBulkOutdentTasks={handleOutdentTask}
                  onBulkLinkTasks={handleLinkTasks}
                  onBulkUnlinkTasks={handleUnlinkTasks}
                  onUpdateTask={handleUpdateTask}
                  onToggleCollapse={(id) => {
                    const t = scheduledTasks.find((item) => item.id === id);
                    if (t) handleUpdateTask(id, { collapsed: !t.collapsed });
                  }}
                  onAddTask={handleAddTask}
                  onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                  onOpenSubprojectInScrumble={handleOpenSubprojectInScrumble}
                  rowHeights={rowHeights}
                  onUpdateRowHeight={handleUpdateRowHeight}
                  scrollTop={0}
                  onScroll={() => {}}
                  scrollRef={taskSheetScrollRef}
                />
              </div>
            )}

            {renderSplitterQuickSnap()}

            <div className="gantt-pane">
              <DayView
                tasks={scheduledTasks}
                activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
                exceptions={metadata.exceptions || []}
                selectedTaskId={selectedTaskId}
                onSelectTask={setSelectedTaskId}
                onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
                onUpdateTask={handleUpdateTask}
              />
            </div>
          </>
        ) : (
          <div className="sheet-pane-fullscreen">
            <TaskSheet
              tasks={scheduledTasks}
              resources={resources}
              activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
              exceptions={metadata.exceptions || []}
              selectedTaskId={selectedTaskId}
              checkedTaskIds={checkedTaskIds}
              onSelectTask={setSelectedTaskId}
              onToggleCheckTask={handleToggleCheckTask}
              onSelectAllTasks={handleSelectAllTasks}
              onClearCheckedTasks={handleClearCheckedTasks}
              onBulkDeleteTasks={handleDeleteSelected}
              onBulkSetProgress={handleSetProgress}
              onBulkIndentTasks={handleIndentTask}
              onBulkOutdentTasks={handleOutdentTask}
              onBulkLinkTasks={handleLinkTasks}
              onBulkUnlinkTasks={handleUnlinkTasks}
              onUpdateTask={handleUpdateTask}
              onToggleCollapse={(id) => {
                const t = scheduledTasks.find((item) => item.id === id);
                if (t) handleUpdateTask(id, { collapsed: !t.collapsed });
              }}
              onAddTask={handleAddTask}
              onOpenTaskDetail={(id) => setSelectedDetailTaskId(id)}
              onOpenSubprojectInScrumble={handleOpenSubprojectInScrumble}
              rowHeights={rowHeights}
              onUpdateRowHeight={handleUpdateRowHeight}
              scrollTop={0}
              onScroll={() => {}}
              scrollRef={taskSheetScrollRef}
            />
          </div>
        )}
      </div>

      {/* Barra de Status Inferior do Office 2010 */}
      <StatusBar
        saveStatus={saveStatus}
        lastSavedTime={lastSavedTime}
        taskCount={scheduledTasks.length}
        selectedTaskId={selectedTaskId}
        taskMode={defaultTaskMode}
        onToggleTaskMode={() =>
          setDefaultTaskMode(defaultTaskMode === 'auto' ? 'manual' : 'auto')
        }
        viewMode={viewMode}
        setViewMode={setViewMode}
        zoomLevel={zoomLevel}
        setZoomLevel={setZoomLevel}
      />

      {/* Modais do Sistema */}
      <Backstage
        isOpen={isBackstageOpen}
        onClose={() => setIsBackstageOpen(false)}
        metadata={metadata}
        tasks={scheduledTasks}
        resources={resources}
        onNewProject={handleNewProject}
        onSaveProject={() => {
          handleManualSave();
          setIsBackstageOpen(false);
        }}
        onExportXLSX={handleExportXLSX}
        onExportCSV={handleExportCSV}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        onOpenProjectInfo={() => {
          setIsBackstageOpen(false);
          setIsProjectInfoModalOpen(true);
        }}
      />

      <ResourceSheetModal
        isOpen={isResourceModalOpen}
        onClose={() => setIsResourceModalOpen(false)}
        resources={resources}
        onUpdateResources={(updated) => {
          setResources(updated);
          saveToStorage(scheduledTasks, updated, metadata);
        }}
      />

      <ProjectInfoModal
        isOpen={isProjectInfoModalOpen}
        onClose={() => setIsProjectInfoModalOpen(false)}
        metadata={metadata}
        tasks={scheduledTasks}
        onUpdateMetadata={(updated) => {
          const mergedMeta: ProjectMetadata = {
            ...updated,
            exceptions: updated.exceptions || metadata.exceptions || [],
          };
          setMetadata(mergedMeta);
          const activeDays = mergedMeta.activeWeekDays || [1, 2, 3, 4, 5];
          const recalculated = recalculateSchedule(
            scheduledTasks,
            activeDays,
            mergedMeta.exceptions || []
          );
          setTasks(recalculated);
          saveToStorage(recalculated, resources, mergedMeta);
        }}
        onUpdateSubprojectCalendars={(subCalendars) => {
          const updatedTasks = scheduledTasks.map((t) => {
            if (!t.isSummary) return t;
            if (Object.prototype.hasOwnProperty.call(subCalendars, t.id)) {
              return { ...t, activeWeekDays: subCalendars[t.id] };
            }
            return t;
          });
          pushTaskState(updatedTasks);
        }}
      />

      <CalendarExceptionsModal
        isOpen={isExceptionsModalOpen}
        onClose={() => setIsExceptionsModalOpen(false)}
        tasks={scheduledTasks}
        selectedTaskId={selectedTaskId}
        onUpdateSubprojectExceptions={handleUpdateSubprojectExceptions}
        onBatchUpdateSubprojectExceptions={handleBatchUpdateSubprojectExceptions}
        defaultDate={selectedTaskObj?.startDate || metadata.startDate || '2026-10-16'}
      />

      <BaselineModal
        isOpen={isBaselineModalOpen}
        onClose={() => setIsBaselineModalOpen(false)}
        tasks={scheduledTasks}
        selectedTaskIds={effectiveSelectedTaskIds}
        activeWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
        exceptions={metadata.exceptions || []}
        onSetBaselineSnapshot={handleSetBaselineSnapshot}
        onSetCustomBaselineDate={handleSetCustomBaselineDate}
        onClearBaseline={handleClearBaseline}
      />

      <TaskDetailModal
        task={scheduledTasks.find((t) => t.id === selectedDetailTaskId) || null}
        tasks={scheduledTasks}
        resources={resources}
        projectActiveWeekDays={metadata.activeWeekDays || [1, 2, 3, 4, 5]}
        exceptions={metadata.exceptions || []}
        currentUserId={currentUser.id}
        isOpen={selectedDetailTaskId !== null}
        onClose={() => setSelectedDetailTaskId(null)}
        onUpdateTask={handleUpdateTask}
      />

      <CostReportModal
        isOpen={isCostReportOpen}
        onClose={() => setIsCostReportOpen(false)}
        tasks={scheduledTasks}
        resources={resources}
        metadata={metadata}
      />

      {/* Notificação Toast Estilo Google Sheets */}
      {toastMessage && (
        <div className="office-toast-notification">
          <CheckCircle2 size={16} className="toast-icon" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};

export default App;
