"use client";
import { healthTabFromUrl } from "../features/life/health/HealthWorkspace";

import { financeTabFromUrl } from "../features/life/finance/FinanceWorkspace";
import { nextTaskId } from "../features/life/taskRepeat";
import {rememberGeneratedMap} from '../features/worldMap/generatedMapHandoff';
import {studyErrorMessage} from '../features/study/studySync';
import {WorldMapRepository, cloneWorldReferences, inspectMapProject } from "../features/worldMap/worldMapRepository";
import StudySetView from "../features/study/components/StudySetView";
import { defaultStudyStyle } from "../features/study/studyStyles";
import ScoreWorkspace,{ScoreOverview} from "../features/score/ScoreWorkspace";
import {notifyDialog,confirmDialog} from '../lib/confirmDialog';


import {
  useState,
  useEffect,
  useRef,
  useCallback,
  type MutableRefObject,
  type ChangeEvent,
  type TouchEvent,
} from "react";
import { IndexedDBAdapter } from "../infrastructure/storage/IndexedDBAdapter";
import { nanoid } from "nanoid";
import type {
  Page,
  NovelChapter,
  CharacterProfileData,
  Attachment,
  WorkspaceBackup,
  PageFormat,
  CreatePageInput,
  PageKind,
} from "../lib/types";
import { instantiateCharacterTemplate, snapshotCharacterTemplate } from "../lib/characterWorkspace";
import { emptyNovelDocument, getNovelChapters, getWorkspaceEntryPage, splitLegacyNovel } from "../lib/novelChapters";
import { isNovelPage } from "../lib/types";
import type { StorageAdapter } from "../infrastructure/storage/StorageAdapter";
import { createResearchNoteContent, titleFromPdfFileName } from "../lib/pdfNote";
import { titleFromMarkdownFileName, createMarkdownContent, pageToMarkdown } from "../lib/markdown";
import { extractWikilinks } from "../lib/wikilinks";
import { downloadTextFile, safeFileName, downloadJsonFile, formatBackupFileName } from "../lib/fileDownload";
import { DEFAULT_LANGUAGE, detectDefaultLanguage, type Language } from "../lib/i18n";
import { LanguageProvider, useLanguage } from "../lib/LanguageContext";
import { getSupabase, isSupabaseConfigured } from "../infrastructure/supabase/client";
import { SyncEngine, type SyncState } from "../infrastructure/sync/syncEngine";
import type { Session } from "@supabase/supabase-js";
import { measureRefreshPull } from "../lib/pullToRefresh";
import type { CreateItemType } from "../lib/creationOptions";
import CreationChoiceDialog from "./CreationChoiceDialog";
import {TitleSwitchButton, WorkspaceNavigationProvider} from "./WorkspaceNavigation";
import FloatingPanel from "./FloatingPanel";
import ToolsOverview from "./ToolsOverview";
import FeatureIcon from "./FeatureIcon";
import TrashPage from "./TrashPage";
import { useAttachmentPreview } from "./useAttachmentPreview";
import type { PageSaveState } from "./SaveStatus";
import Sidebar from "./Sidebar";
import { noteToPresentation } from "../lib/presentation";
import WorkspacePane from "./WorkspacePane";
import RightPanel from "./RightPanel";
import StudyHomeOverview from "../features/study/components/StudyHomeOverview";
import {deleteOfficialPack,packDeleteMessage} from "../features/study/officialPacks";
import DictionaryAddRequest from '../features/dictionary/DictionaryAddRequest';
import Dashboard from "./Dashboard";
import HomeScreen from "./HomeScreen";
import CommandPalette, { type CommandPaletteAction } from "./CommandPalette";
import ResizablePanel from "./ResizablePanel";
import {installCreationTemplate} from "../features/creation/installTemplate";
import {creationTemplateLibrary, type CreationDownload} from "../features/creation/templateLibrary";
import CharacterTemplateUpdateControl from "./CharacterTemplateUpdateControl";
import CreativeView from "./CreativeView";
import QuickNotesView from "./QuickNotesView";
import { readWorkspaceView, workspaceKey, writeWorkspaceView } from "../features/life/workspaceSession";
import TodoView,{initialLifeView,type LifeViewState} from "./TodoView";
import NewPageDialog, { type NewPageKindChoice } from "./NewPageDialog";
import UtilityView from "./UtilityView";
import FeatureOverview from "./FeatureOverview";
import DevicePreview from "./DevicePreview";
import { createFantasyTemplate, createModernTemplate, createBlankTemplate, createDnd5eTemplate, createCoc7eTemplate } from "../lib/characterTemplates";
import AccountButton from "./AccountButton";
import FloatingSidebar from "./FloatingSidebar";
import {navigateDictionary} from "../features/dictionary/useUnsavedDraft";

export default function NexusApp({initialFeature="home",externalContent,onLeaveExternal,onOpenDictionary,trashRoute=false,onOpenTrash,onLeaveTrash}:{initialFeature?:"home"|"study";externalContent?:React.ReactNode;onLeaveExternal?:()=>void;onOpenDictionary?:()=>void;trashRoute?:boolean;onOpenTrash?:()=>void;onLeaveTrash?:()=>void}={}) {
  const [language, setLanguage] = useState<Language>(DEFAULT_LANGUAGE);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const storageRef = useRef<StorageAdapter | null>(null);

  const handleLanguageChange = useCallback((lang: Language) => {
    setLanguage(lang);
    void storageRef.current?.setLanguagePreference(lang);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const handleThemeChange = useCallback((newTheme: "light" | "dark") => {
    setTheme(newTheme);
    void storageRef.current?.setThemePreference(newTheme);
  }, []);

  return (
    <LanguageProvider initialLanguage={language} onLanguageChange={handleLanguageChange}>
      <NexusAppInner
        initialFeature={initialFeature}
        externalContent={externalContent}
        onLeaveExternal={onLeaveExternal}
        onOpenDictionary={onOpenDictionary} trashRoute={trashRoute} onOpenTrash={onOpenTrash} onLeaveTrash={onLeaveTrash}
        storageRef={storageRef}
        onLanguageLoaded={setLanguage}
        theme={theme}
        onThemeChange={handleThemeChange}
      />
    </LanguageProvider>
  );
}

function NexusAppInner({
  externalContent, onLeaveExternal, onOpenDictionary, trashRoute=false,onOpenTrash,onLeaveTrash,
  initialFeature,
  storageRef,
  onLanguageLoaded,
  theme,
  onThemeChange,
}: {
  externalContent?:React.ReactNode;onLeaveExternal?:()=>void;onOpenDictionary?:()=>void;trashRoute?:boolean;onOpenTrash?:()=>void;onLeaveTrash?:()=>void;
  initialFeature: "home"|"study";
  storageRef: MutableRefObject<StorageAdapter | null>;
  onLanguageLoaded: (lang: Language) => void;
  theme: "light" | "dark";
  onThemeChange: (t: "light" | "dark") => void;
}) {
  const { t, language } = useLanguage();

  const [isReady, setIsReady] = useState(false);
  const [storageInitError,setStorageInitError]=useState<string|null>(null);
  const [isAuthResolved, setIsAuthResolved] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pages, setPages] = useState<Page[]>([]);
  const [trashPages, setTrashPages] = useState<Page[]>([]);
  const [isTrashMode, setIsTrashMode] = useState(false);
  const [isHomeMode, setIsHomeMode] = useState(initialFeature==="home");
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isDevicePreviewOpen, setIsDevicePreviewOpen] = useState(false);
  const [viewportWidth, setViewportWidth] = useState(1440);

  // Every workspace view uses one overlay drawer, closed by default.
  const [isNavigationOpen, setIsNavigationOpen] = useState(false);
  const [noteSidebarOpen, setNoteSidebarOpen] = useState(true);
  const [isAppLauncherOpen, setIsAppLauncherOpen] = useState(false);
  const [launcherFromTitle, setLauncherFromTitle] = useState(false);
  const launcherTrigger=useRef<HTMLButtonElement|null>(null);
  const [launcherBounds,setLauncherBounds]=useState<{left:number;top:number;right:number;bottom:number;width:number;height:number}|null>(null);
  useEffect(()=>{
    if(!isAppLauncherOpen)return;
    const sync=()=>{const trigger=launcherTrigger.current;if(!trigger?.isConnected){setIsAppLauncherOpen(false);return;}const {left,top,right,bottom,width,height}=trigger.getBoundingClientRect();setLauncherBounds({left,top,right,bottom,width,height});};
    window.addEventListener('resize',sync);window.addEventListener('scroll',sync,true);
    const observer=new ResizeObserver(sync);if(launcherTrigger.current)observer.observe(launcherTrigger.current);
    return()=>{window.removeEventListener('resize',sync);window.removeEventListener('scroll',sync,true);observer.disconnect();};
  },[isAppLauncherOpen]);
  const [isRightPanelCollapsed, setIsRightPanelCollapsed] = useState(false);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [activePageId, setActivePageId] = useState<string | null>(null);
  const [studySource,setStudySource]=useState<"home"|"sets">("sets");
  const [studyLaunch, setStudyLaunch] = useState<string | null>(null);
  const [deckManagement,setDeckManagement]=useState<{id:string;owner:string|null;from:"home"|"sets"}|null>(null);
  const [pageHeaderCount,setPageHeaderCount]=useState(0);
  const pageHeaderChanged=useCallback((present:boolean)=>setPageHeaderCount(n=>Math.max(0,n+(present?1:-1))),[]);
  const [pendingRenameId, setPendingRenameId] = useState<string | null>(null);
  // Task 3: Split view (Obsidian style) - left/right closable
  const [secondaryActivePageId, setSecondaryActivePageId] = useState<string | null>(null);
  const [splitPrimaryWidth, setSplitPrimaryWidth] = useState(50);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const [isQuickNoteMode, setIsQuickNoteMode] = useState(false);
  const [isTodoMode, setIsTodoMode] = useState(false);
  const [lifeState,setLifeState]=useState<LifeViewState>(initialLifeView);
  const [isCreativeMode, setIsCreativeMode] = useState(false);
  const [creationTemplateTarget,setCreationTemplateTarget]=useState<string|null>(null);
  const [isStudySetMode, setIsStudySetMode] = useState(initialFeature==="study");
  const [isNovelMode, setIsNovelMode] = useState(false);
  const [isDocumentMode, setIsDocumentMode] = useState(false);
  const [isNoteMode, setIsNoteMode] = useState(false);
  const [isPresentationMode, setIsPresentationMode] = useState(false);
  const [isToolsMode,setIsToolsMode]=useState(false);
  const [toolKind,setToolKind]=useState<"counter"|"draw"|"timer">("counter");
  const [utilityMode, setUtilityMode] = useState<"web" | "counter" | "draw" | "score" | null>(null);
  const [isPageNightAdapt, setIsPageNightAdapt] = useState(false);
  // 2026-08-11：側邊欄「新增筆記」→ 模式選擇對話框（流動/分頁）
  const [characterTemplatePicker, setCharacterTemplatePicker] = useState(false);
  const [createDialog, setCreateDialog] = useState<{ open: boolean; initialKind: PageKind | null }>({ open: false, initialKind: null });
  // 2026-08-11：Markdown 拖曳匯入提示
  const [isDragImportOver, setIsDragImportOver] = useState(false);
  const dragDepthRef = useRef(0);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const markdownInputRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const activePageRef = useRef<Page | null>(null);
  // A page owns its own debounce. A single global timer made simultaneous
  // edits in split view cancel one another's saves.
  const [pageSaveStates, setPageSaveStates] = useState<Record<string, PageSaveState>>({});
  const saveTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingSavesRef = useRef(new Map<string, Page>());
  const activeSavesRef = useRef(new Map<string, Promise<void>>());
  const syncEngineRef = useRef<SyncEngine | null>(null);
  const sidebarCreateInFlightRef = useRef(false);
  const [syncState, setSyncState] = useState<SyncState>({ status: "idle", lastSyncAt: 0, error: null, pendingPushes: 0 });
  const [accountEmail, setAccountEmail] = useState<string | null>(null);

  const [globalPullDistance, setGlobalPullDistance] = useState(0);
  const [isGlobalRefreshing, setIsGlobalRefreshing] = useState(false);
  const globalPullStartRef = useRef<{ x: number; y: number; time: number; container: HTMLElement } | null>(null);
  const refreshReadyRef = useRef(false);
  const refreshBusyRef = useRef(false);
  const [refreshReady, setRefreshReady] = useState(false);
  const [refreshError, setRefreshError] = useState("");

  const activePage = pages.find((p) => p.id === activePageId) || null;
  const activeAttachment = activePage?.primary_attachment_id
    ? attachments.find((a) => a.id === activePage.primary_attachment_id) || null
    : null;
  const secondaryActivePage = pages.find((p) => p.id === secondaryActivePageId) || null;
  const secondaryActiveAttachment = secondaryActivePage?.primary_attachment_id
    ? attachments.find((a) => a.id === secondaryActivePage.primary_attachment_id) || null
    : null;
  useEffect(() => {
    activePageRef.current = activePage;
  }, [activePage]);

  const isFeatureInterface = isToolsMode || !!externalContent || isHomeMode || isQuickNoteMode || isTodoMode || isStudySetMode || isNovelMode || isDocumentMode || isNoteMode || isPresentationMode || !!utilityMode ||
    (isCreativeMode && (!activePage || activePage.kind !== "creative"));
  const showWorkspaceHeader = pageHeaderCount===0 && !trashRoute && isFeatureInterface && !externalContent && !(utilityMode && activePage);
  const isTabletViewport = viewportWidth < 1024;
  const isDockedNoteSidebar = activePage?.kind === "note" && !isTabletViewport && !isFeatureInterface;
  useEffect(() => { setNoteSidebarOpen(window.localStorage.getItem("nexus:noteSidebarOpen") !== "false"); }, []);
  const toggleNoteSidebar = (open: boolean) => {
    setNoteSidebarOpen(open);
    window.localStorage.setItem("nexus:noteSidebarOpen", String(open));
  };

  useEffect(() => {
    const updateViewport = () => setViewportWidth(window.innerWidth);
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  useEffect(() => {
    if (!isTabletViewport || !secondaryActivePageId) return;
    setSecondaryActivePageId(null);
  }, [isTabletViewport, secondaryActivePageId]);

  useEffect(() => {
    // On tablets and phones the auxiliary panel is a drawer, never a second
    // column competing with the editor's usable width.
    if (isTabletViewport) setIsRightPanelCollapsed(true);
  }, [isTabletViewport]);

  const { url: activePdfUrl, error: pdfLoadError } = useAttachmentPreview(activeAttachment, storageRef);
  const { url: secondaryPdfUrl, error: secondaryPdfLoadError } = useAttachmentPreview(secondaryActiveAttachment, storageRef);

  useEffect(() => {
    let cancelled = false;
    let syncRun = 0;
    let syncOwner: string | null = null;
    let authSubscription: { unsubscribe: () => void } | null = null;
    const adapter = new IndexedDBAdapter();

    async function init() {
      await adapter.init();
      if (cancelled) return;
      storageRef.current = adapter;

      // Resolve an existing session before reading IndexedDB. Without this,
      // a signed-in user could briefly see the anonymous workspace while the
      // app is starting up.
      let hasAuthenticatedSession = false;
      let initialSession: Session | null = null;
      if (isSupabaseConfigured()) {
        const initialSupabase = getSupabase();
        if (initialSupabase) {
          const { data: { session } } = await initialSupabase.auth.getSession();
          initialSession = session;
          if (cancelled) return;
          setAccountEmail(session?.user.email || null);
          setIsAuthenticated(!!session?.user);
          setIsAuthResolved(true);
          if (session?.user) {
            hasAuthenticatedSession = true;
            await adapter.claimAnonymousWorkspace?.(session.user.id);
            adapter.setWorkspaceOwner(session.user.id);
          }
        }
      } else {
        setIsAuthResolved(true);
      }

      let allPages: Page[] = [];
      let allAttachments: Attachment[] = [];
      if (hasAuthenticatedSession) {
        allPages = await adapter.listPages();
        allAttachments = await adapter.listAttachments();
      }

      // 2026-08-11：舊資料遷移——筆記/文檔若為 a4/16:9/4:3/custom，
      // 一律改為流動（分頁已改為「手動 A4 頁面」新模式，舊自動分頁資料以流動顯示）
      const LEGACY_PAGED = new Set(["a4", "16:9", "4:3", "custom"]);
      let migratedAny = false;
      for (const p of allPages) {
        if ((p.kind === "note" || p.kind === "document") && p.format && LEGACY_PAGED.has(p.format)) {
          await adapter.savePage({ ...p, format: "flow" });
          migratedAny = true;
        }
      }
      if (migratedAny) allPages = await adapter.listPages();

      setPages(allPages);
      setAttachments(allAttachments);

      const savedLanguage = await adapter.getLanguagePreference();
      if (savedLanguage === "en" || savedLanguage === "zh-TW") onLanguageLoaded(savedLanguage);
      else onLanguageLoaded(detectDefaultLanguage());

      const savedTheme = await adapter.getThemePreference();
      if (savedTheme === "dark" || savedTheme === "light") onThemeChange(savedTheme);

      const savedNightAdapt = await adapter.getPageNightAdaptPreference();
      if (savedNightAdapt === true) setIsPageNightAdapt(true);

      const savedId = hasAuthenticatedSession ? await adapter.getActivePageId() : null;
      const savedPage = getWorkspaceEntryPage(allPages, savedId);
      setActivePageId(savedPage?.id ?? null);
      await adapter.setActivePageId(savedPage?.id ?? null);

      setIsReady(true);

      if (isSupabaseConfigured()) {
        const supabase = getSupabase();
        if (supabase) {
          const startAccountSync = async (userId: string) => {
            // INITIAL_SESSION/SIGNED_IN/TOKEN_REFRESHED for this owner reuse the
            // running engine (including an initial sync already in flight).
            if (cancelled || syncOwner === userId) return;
            syncOwner = userId;
            const thisRun = ++syncRun;
            syncEngineRef.current?.destroy();
            if (adapter.getWorkspaceOwner() !== userId) {
              setDeckManagement(null);
              setLifeState(readWorkspaceView(workspaceKey(userId,"life.route"),initialLifeView()));
              setPages([]);
              setAttachments([]);
              setTrashPages([]);
              setActivePageId(null);
              setSecondaryActivePageId(null);
            }
            adapter.setWorkspaceOwner(userId);
            // A browser's IndexedDB is shared by every account. Select the
            // signed-in account's cache before any pull or push can run.
            try { await adapter.claimAnonymousWorkspace?.(userId); }
            catch (error) { if (thisRun === syncRun) syncOwner = null; throw error; }
            if (cancelled || thisRun !== syncRun) return;
            adapter.setWorkspaceOwner(userId);
            const engine = new SyncEngine(supabase, adapter, userId);
            syncEngineRef.current = engine;
            engine.subscribe(setSyncState);
            engine.setOnRemoteChange(async () => {
              if (cancelled || thisRun !== syncRun || syncEngineRef.current !== engine) return;
              const editsAtRead = new Map(pendingSavesRef.current);
              const syncedPages = await adapter.listPages();
              const syncedAttachments = await adapter.listAttachments();
              if (cancelled || thisRun !== syncRun || syncEngineRef.current !== engine) return;
              // A refresh can finish during the local debounce or an in-flight
              // write. Its IndexedDB snapshot must not replace newer edits.
              setPages(syncedPages.map(page => pendingSavesRef.current.get(page.id) ?? editsAtRead.get(page.id) ?? page));
              setAttachments(syncedAttachments);
            });
            // Offline launch uses the existing account-scoped IndexedDB cache.
            // Reconnection is handled by SyncEngine; do not block launch on a network pull.
            if (navigator.onLine) await engine.fullSync();
            else setSyncState({ status: "offline", lastSyncAt: 0, error: null, pendingPushes: (await adapter.getWorkspacePersistence().pending(userId)).length });
            if (cancelled || thisRun !== syncRun || syncEngineRef.current !== engine) return;
            // A newly registered account starts truly empty. Creating a
            // placeholder here used to leave every account with an unwanted
            // "Untitled" document, even when the user had not made anything.
            const editsAtRead = new Map(pendingSavesRef.current);
            const [accountPages, accountAttachments] = await Promise.all([adapter.listPages(), adapter.listAttachments()]);
            if (cancelled || thisRun !== syncRun || syncEngineRef.current !== engine) return;
            setPages(accountPages.map(page => pendingSavesRef.current.get(page.id) ?? editsAtRead.get(page.id) ?? page));
            setAttachments(accountAttachments);
            const storedActiveId = await adapter.getActivePageId();
            if (cancelled || thisRun !== syncRun || syncEngineRef.current !== engine) return;
            const nextActiveId = getWorkspaceEntryPage(accountPages, storedActiveId)?.id ?? null;
            setActivePageId(nextActiveId);
            await adapter.setActivePageId(nextActiveId);
            engine.startRealtime();
          };

          const session = initialSession;
          setAccountEmail(session?.user.email || null);
          setIsAuthenticated(!!session?.user);
          setIsAuthResolved(true);
          let authObserved = false;
          const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
            if (cancelled) return;
            authObserved = true;
            setAccountEmail(nextSession?.user.email || null);
            setIsAuthenticated(!!nextSession?.user);
            setIsAuthResolved(true);
            if (event === "SIGNED_OUT" || !nextSession?.user) {
              syncOwner = null;
              syncRun += 1;
              const signedOutRun = syncRun;
              syncEngineRef.current?.destroy();
              syncEngineRef.current = null;
              adapter.setWorkspaceOwner(null);
              // Remove account state immediately. The anonymous workspace is
              // loaded afterwards, so a slow IndexedDB read can never leave
              // private account pages visible in the signed-out UI.
              setDeckManagement(null);
              setLifeState(initialLifeView());
              setPages([]);
              setAttachments([]);
              setTrashPages([]);
              setActivePageId(null);
              setSecondaryActivePageId(null);
              void Promise.all([adapter.listPages(), adapter.listAttachments()]).then(([localPages, localAttachments]) => {
                if (!cancelled && syncRun === signedOutRun) {
                  setPages(localPages);
                  setAttachments(localAttachments);
                  setActivePageId(getWorkspaceEntryPage(localPages)?.id ?? null);
                }
              });
              setSyncState({ status: "offline", lastSyncAt: 0, error: null, pendingPushes: 0 });
              return;
            }
            void startAccountSync(nextSession.user.id);
          });
          authSubscription = subscription;
          // Listen before awaiting network work: sign-out/account changes must
          // invalidate a slow first pull before its results can reach the UI.
          if (!authObserved) {
            if (session?.user) await startAccountSync(session.user.id);
            else setSyncState({ status: "offline", lastSyncAt: 0, error: null, pendingPushes: 0 });
          }
        }
      }
    }

    init().catch((error) => {
      console.error(error);
      if(!storageRef.current){setStorageInitError(error instanceof Error?error.message:String(error));return;}
      setIsAuthResolved(true);
      setIsReady(true);
    });

    return () => {
      cancelled = true;
      syncRun += 1;
      authSubscription?.unsubscribe();
      syncEngineRef.current?.destroy();
      // Do not explicitly close this connection here. React Strict Mode can
      // run effect cleanup while its in-flight initial sync is still settling,
      // which otherwise aborts IndexedDB transactions with "connection is closing".
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const flushSave = useCallback(async (pageToSave: Page) => {
    const latestPage = pendingSavesRef.current.get(pageToSave.id);
    if (!latestPage) {
      await activeSavesRef.current.get(pageToSave.id);
      return;
    }
    const timer = saveTimersRef.current.get(latestPage.id);
    if (timer) clearTimeout(timer);
    saveTimersRef.current.delete(latestPage.id);
    if (!storageRef.current) throw new Error("Storage unavailable");
    pendingSavesRef.current.set(latestPage.id, latestPage);
    setPageSaveStates(states => ({ ...states, [latestPage.id]: { status: "saving" } }));
    const previous = activeSavesRef.current.get(latestPage.id);
    const operation = (async () => {
      // Serialize writes to the same page; a later successful retry supersedes a failed write.
      if (previous) await previous.catch(() => undefined);
      const nextPage = { ...latestPage, updated_at: Date.now(), revision: latestPage.revision + 1 };
      const storage = storageRef.current!;
      await storage.savePage(nextPage);
      if (nextPage.kind === "todo" && nextPage.completed && nextPage.task_repeat) {
        const successor = await storage.getPage(await nextTaskId(nextPage.id));
        if (successor && !successor.deleted_at && storageRef.current === storage &&
          (storage.getWorkspaceOwner?.() ?? null) === (successor.workspace_owner_id ?? null)) {
          setPages(current => current.some(item => item.id === successor.id) ? current : [...current, successor]);
        }
      }
      if (pendingSavesRef.current.get(latestPage.id) === latestPage) pendingSavesRef.current.delete(latestPage.id);
      syncEngineRef.current?.pushPage(nextPage);
    })();
    activeSavesRef.current.set(latestPage.id, operation);
    try {
      await operation;
      if (!pendingSavesRef.current.has(latestPage.id)) setPageSaveStates(states => ({ ...states, [latestPage.id]: { status: "saved" } }));
    } catch (error) {
      if (pendingSavesRef.current.get(latestPage.id) === latestPage) setPageSaveStates(states => ({ ...states, [latestPage.id]: { status: "error", error: String(error) } }));
      throw error;
    }
    finally { if (activeSavesRef.current.get(latestPage.id) === operation) activeSavesRef.current.delete(latestPage.id); }
  }, [storageRef]);
  const commitCharacterData = useCallback(async (page: Page, data: CharacterProfileData) => {
    const storage=storageRef.current;if(!storage)throw new Error("Storage unavailable");
    const current=pendingSavesRef.current.get(page.id)??await storage.getPage(page.id)??page;
    const next={...current,character_data:data,title:data.isTemplate?current.title:data.basic.name||current.title};
    pendingSavesRef.current.set(page.id,next);
    await flushSave(next);
    const persisted=await storage.getPage(page.id);if(persisted)setPages(previous=>previous.map(item=>item.id===page.id?persisted:item));
  },[flushSave,storageRef]);
  const workspaceFlushersRef = useRef(new Map<string, () => Promise<void>>());
  const registerWorkspaceFlush = useCallback((id:string, flush:()=>Promise<void>) => {
    workspaceFlushersRef.current.set(id,flush);
    return () => {if(workspaceFlushersRef.current.get(id)===flush)workspaceFlushersRef.current.delete(id);};
  },[]);
  const registerStudySettingsFlush=useCallback((flush:()=>Promise<void>)=>registerWorkspaceFlush('study-settings',flush),[registerWorkspaceFlush]);
  const flushAllSaves = useCallback(async () => {
    for(const flush of workspaceFlushersRef.current.values()) await flush();
    do {
      const pending = [...pendingSavesRef.current.values()];
      await Promise.all(pending.map((page) => flushSave(page)));
      await Promise.all([...activeSavesRef.current.values()]);
    } while (pendingSavesRef.current.size || activeSavesRef.current.size);
  }, [flushSave]);
  const scheduleSave = useCallback((page: Page) => {
    setPageSaveStates(states => ({ ...states, [page.id]: { status: "saving" } }));
    const previousTimer = saveTimersRef.current.get(page.id);
    if (previousTimer) clearTimeout(previousTimer);
    pendingSavesRef.current.set(page.id, page);
    const timer = setTimeout(() => void flushSave(page).catch((error) => { console.error(error); setRefreshError("儲存未完成，內容仍保留在目前頁面，請稍後重試。"); }), 800);
    saveTimersRef.current.set(page.id, timer);
  }, [flushSave]);

  // M1 fix: 統一的 page patch helper——更新欄位時同步 refresh updated_at，
  // 讓「最近編輯」排序在 session 內即時正確（state 不再落後 DB）。
  // revision 維持「持久化版本」語意，仍由 flushSave 在寫入 DB 時 +1。
  const patchPage = useCallback((id: string, patch: Partial<Page> | ((page: Page) => Partial<Page>)) => {
    setPages((prev) => {
      const next = prev.map((p) => (p.id === id ? { ...p, ...(typeof patch === "function" ? patch(p) : patch), updated_at: Date.now() } : p));
      const updated = next.find((p) => p.id === id);
      if (updated) scheduleSave(updated);
      return next;
    });
  }, [scheduleSave]);

  const chapterMutationRef = useRef(new Set<string>());
  const createNovelChapter = useCallback(async (novelId: string): Promise<NovelChapter> => {
    const storage = storageRef.current;
    const novel = pages.find((page) => page.id === novelId);
    if (!storage || !novel || !novel.novel_settings?.chaptersEnabled) throw new Error("Chapter workspace is not enabled");
    const chapters = getNovelChapters(pages, novelId);
    const now = Date.now();
    const chapter: NovelChapter = {
      id: `chapter_${nanoid()}`, kind: "novel_chapter", parent_id: novelId,
      sort_order: Math.max(-1, ...chapters.map((item) => item.sort_order)) + 1,
      title: `第${chapters.length + 1}章`, content_json: emptyNovelDocument(), content_text: "",
      created_at: now, updated_at: now, deleted_at: null, revision: 1,
      device_id: await storage.getDeviceId(), workspace_owner_id: novel.workspace_owner_id,
    };
    await storage.savePage(chapter);
    setPages((prev) => [...prev, chapter]);
    void syncEngineRef.current?.pushPage(chapter);
    return chapter;
  }, [pages]);

  const enableNovelChapters = useCallback(async (novelId: string) => {
    if (chapterMutationRef.current.has(novelId)) return;
    const storage = storageRef.current;
    if (!storage) throw new Error("Storage unavailable");
    chapterMutationRef.current.add(novelId);
    try {
      await flushAllSaves();
      const novel = await storage.getPage(novelId);
      if (!novel || novel.novel_settings?.chaptersEnabled) return;
      const now = Date.now();
      const device_id = await storage.getDeviceId();
      const parts = splitLegacyNovel(novel);
      if (!parts.length) parts.push({ title: "第1章", content_json: emptyNovelDocument(), content_text: "" });
      const chapters: NovelChapter[] = parts.map((part, sort_order) => ({
        ...part, id: `chapter_${nanoid()}`, kind: "novel_chapter", parent_id: novelId, sort_order,
        created_at: now, updated_at: now, deleted_at: null, revision: 1, device_id,
        workspace_owner_id: novel.workspace_owner_id,
      }));
      const updated: Page = { ...novel, novel_settings: { ...novel.novel_settings, chaptersEnabled: true },
        content_json: emptyNovelDocument(), content_text: "", updated_at: now, revision: novel.revision + 1 };
      await storage.savePages([...chapters, updated]);
      setPages((prev) => [...prev.map((page) => page.id === novelId ? updated : page), ...chapters]);
      await syncEngineRef.current?.pushPages([...chapters, updated]);
    } finally { chapterMutationRef.current.delete(novelId); }
  }, [flushAllSaves]);

  const saveCharacterTemplate = useCallback(async (source: Page, title: string, data: CharacterProfileData) => {
    const storage = storageRef.current;
    if (!storage) throw new Error("Storage unavailable");
    const now = Date.now();
    const template: Page = {
      id: `template_${nanoid()}`, title, kind: "creative", creative_type: source.creative_type === "world" ? "world" : "character",
      character_data: {...snapshotCharacterTemplate(data),resourceSource:data.resourceSource}, content_json: emptyNovelDocument(), content_text: "",
      created_at: now, updated_at: now, deleted_at: null, revision: 1,
      device_id: await storage.getDeviceId(), workspace_owner_id: source.workspace_owner_id,
      attachment_ids: [],
    };
    await storage.savePage(template);
    setPages((prev) => [template, ...prev]);
    void syncEngineRef.current?.pushPage(template);
  }, []);

  const downloadCreationTemplate = useCallback(async (data: CreationDownload) => {
    const storage=storageRef.current;
    const owner=await creationTemplateLibrary.owner();
    if (!storage || storage.getWorkspaceOwner?.()!==owner) throw Error("帳號已切換，請重新開啟資源庫。");
    const pending=pendingSavesRef.current.get(data.page_id);if(pending)await flushSave(pending);
    const saved=await installCreationTemplate(storage,data,owner);
    if(storage.getWorkspaceOwner?.()!==owner)throw Error("帳號已切換。");
    setPages(previous=>[...previous.filter(p=>p.id!==saved.id),saved]);
    void syncEngineRef.current?.pushPage(saved);
  },[flushSave,storageRef]);

  const resolveTemplateStorage=useCallback(()=>storageRef.current,[storageRef]);
  const beforeTemplateRead=useCallback(async(page:Page)=>{
    for(const id of [page.id,page.character_data?.templateSourceId]){if(!id)continue;const pending=pendingSavesRef.current.get(id);if(pending)await flushSave(pending);const active=activeSavesRef.current.get(id);if(active)await active;}
  },[flushSave]);
  const templateApplied=useCallback((saved:Page)=>{if(storageRef.current?.getWorkspaceOwner?.()!==saved.workspace_owner_id)return;setPages(previous=>previous.map(p=>p.id===saved.id?saved:p));void syncEngineRef.current?.pushPage(saved);},[storageRef]);

  const worldMapSaved = useCallback(async(saved:Page)=>{
    const storage=storageRef.current;
    if(!storage || storage.getWorkspaceOwner?.()!==saved.workspace_owner_id)throw Error("Account changed");
    if(activePageRef.current?.id===saved.id)activePageRef.current=saved;
    setPages(previous=>previous.map(page=>page.id===saved.id?saved:page));
    const attachments=await storage.listAttachments();
    if(storage.getWorkspaceOwner?.()===saved.workspace_owner_id)setAttachments(attachments);
    // Persistence already queued the whole atomic batch and notified the sync engine.
  },[storageRef]);

  const getNovelCoverBlob = useCallback(async (attachmentId: string) => {
    return storageRef.current?.readBinary(attachmentId) || null;
  }, [storageRef]);

  const uploadNovelCover = useCallback(async (pageId: string, file: File) => {
    const storage = storageRef.current;
    if (!storage?.createAttachment) throw new Error("Attachment storage is unavailable");
    const target = pages.find((item) => item.id === pageId);
    const previousAttachmentId = target?.novel_settings?.coverAttachmentId;
    const attachment = await storage.createAttachment({
      kind: "image",
      name: file.name,
      mime_type: file.type || "image/*",
      size_bytes: file.size,
    });
    await storage.attachBinary(attachment.id, file);
    setAttachments((previous) => [...previous.filter((item) => item.id !== attachment.id), attachment]);
    await syncEngineRef.current?.pushAttachment(attachment);
    await syncEngineRef.current?.flushPendingWorkspaceChanges();
    if (target) patchPage(pageId, { novel_settings: { ...target.novel_settings, coverAttachmentId: attachment.id } });

    // Replacing a cover should not leave the previous private image visible in
    // storage forever. Preserve it only when another page deliberately reuses it.
    if (previousAttachmentId) {
      const isStillReferenced = pages.some((item) => item.id !== pageId && (
        item.novel_settings?.coverAttachmentId === previousAttachmentId ||
        item.primary_attachment_id === previousAttachmentId ||
        item.attachment_ids?.includes(previousAttachmentId)
      ));
      const previousAttachment = attachments.find((item) => item.id === previousAttachmentId);
      if (previousAttachment && !isStillReferenced) {
        const removedAttachment = { ...previousAttachment, deleted_at: Date.now(), updated_at: Date.now() };
        await storage.deleteAttachment(previousAttachment.id);
        setAttachments((items) => items.filter((item) => item.id !== previousAttachmentId));
        await syncEngineRef.current?.pushAttachment(removedAttachment);
      }
    }
  }, [attachments, pages, patchPage]);

  const uploadCharacterGalleryImage = useCallback(async (pageId: string, file: File) => {
    const storage = storageRef.current;
    if (!storage?.createAttachment) throw new Error("Attachment storage is unavailable");
    if (!file.type.startsWith("image/")) throw new Error("Gallery files must be images");
    const attachment = await storage.createAttachment({ kind: "image", name: file.name, mime_type: file.type || "image/*", size_bytes: file.size });
    await storage.attachBinary(attachment.id, file);
    setAttachments((current) => [...current.filter((item) => item.id !== attachment.id), attachment]);
    await syncEngineRef.current?.pushAttachment(attachment);
    await syncEngineRef.current?.flushPendingWorkspaceChanges();
    const target = pages.find((item) => item.id === pageId);
    if (target) patchPage(pageId, { attachment_ids: [...(target.attachment_ids || []), attachment.id] });
    return attachment.id;
  }, [pages, patchPage]);

  const removeNovelCover = useCallback(async (pageId: string) => {
    const page = pages.find((item) => item.id === pageId);
    const attachmentId = page?.novel_settings?.coverAttachmentId;
    if (!page || !attachmentId) return;

    patchPage(pageId, { novel_settings: { ...page.novel_settings, coverAttachmentId: null } });

    // An attachment can theoretically be reused by another page. Only retire
    // a cover asset when no page still points to it in any attachment field.
    const isStillReferenced = pages.some((item) => item.id !== pageId && (
      item.novel_settings?.coverAttachmentId === attachmentId ||
      item.primary_attachment_id === attachmentId ||
      item.attachment_ids?.includes(attachmentId)
    ));
    const attachment = attachments.find((item) => item.id === attachmentId);
    if (!attachment || isStillReferenced || !storageRef.current) return;

    const removedAttachment = { ...attachment, deleted_at: Date.now(), updated_at: Date.now() };
    await storageRef.current.deleteAttachment(attachment.id);
    setAttachments((items) => items.filter((item) => item.id !== attachmentId));
    await syncEngineRef.current?.pushAttachment(removedAttachment);
  }, [attachments, pages, patchPage]);

  // 2026-08-11：Markdown 拖曳匯入（視窗級 dragover/drop）
  useEffect(() => {
    if (!isAuthenticated) return;
    const hasMarkdownFile = (dt: DataTransfer | null): boolean => {
      if (!dt) return false;
      return Array.from(dt.items || []).some((item) => {
        if (item.kind !== "file") return false;
        const name = (item.getAsFile()?.name || "").toLowerCase();
        return name.endsWith(".md") || name.endsWith(".markdown") || name.endsWith(".txt");
      });
    };
    const onDragOver = (e: DragEvent) => {
      if (hasMarkdownFile(e.dataTransfer)) {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      }
    };
    const onDragEnter = (e: DragEvent) => {
      if (hasMarkdownFile(e.dataTransfer)) {
        e.preventDefault();
        dragDepthRef.current += 1;
        setIsDragImportOver(true);
      }
    };
    const onDragLeave = (e: DragEvent) => {
      if (hasMarkdownFile(e.dataTransfer)) {
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setIsDragImportOver(false);
      }
    };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragImportOver(false);
      const file = Array.from(e.dataTransfer?.files || []).find((f) => {
        const n = f.name.toLowerCase();
        return n.endsWith(".md") || n.endsWith(".markdown") || n.endsWith(".txt") || f.type === "text/markdown" || f.type === "text/plain";
      });
      if (file) void importMarkdownFileRef.current(file);
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (activePageRef.current) void flushSave(activePageRef.current);
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [flushSave]);

  const activatePage = useCallback(async (id: string) => {
    setIsHomeMode(false);
    setIsTrashMode(false);
    setIsQuickNoteMode(false);
    setIsTodoMode(false);
    setIsStudySetMode(false);
    setIsNovelMode(false);
    setIsDocumentMode(false);
    setIsNoteMode(false);
    setIsPresentationMode(false);
    const target = pages.find((p) => p.id === id);
    setIsToolsMode(false);
    setUtilityMode(target?.kind==='web'||target?.kind==='counter'||target?.kind==='draw'||target?.kind==='score'?target.kind:null);
    if(target?.kind==='counter'||target?.kind==='draw')setToolKind(target.kind);
    if (target?.kind === "creative") {
      setIsCreativeMode(true);
    } else {
      setIsCreativeMode(false);
    }
    setActivePageId(id);
    if (storageRef.current) await storageRef.current.setActivePageId(id);
  }, [pages, storageRef]);

  const handleSelectPage = useCallback(async (id: string, studyMode: "manage" | "scheduled" = "manage", source:"home"|"sets"="sets") => {
    const owner=storageRef.current?.getWorkspaceOwner?.();
    await flushAllSaves();
    if(storageRef.current?.getWorkspaceOwner?.()!==owner)return;
    setDeckManagement(null);
    setStudySource(source);
    setStudyLaunch(studyMode === "scheduled" ? id : null);
    await activatePage(id);
  }, [activatePage, flushAllSaves, storageRef]);

  const openedStudyLink=useRef(false);
  useEffect(()=>{
    if(initialFeature!=="study"||openedStudyLink.current)return;
    const id=new URLSearchParams(window.location.search).get("deck");
    if(id&&pages.some(p=>p.id===id&&p.kind==='study_set'&&!p.deleted_at)){
      openedStudyLink.current=true;void handleSelectPage(id);
    }
  },[initialFeature,pages,handleSelectPage]);

  const createAndOpenPage = useCallback(async (input: CreatePageInput) => {
    if (!storageRef.current) return;
    const owner=storageRef.current.getWorkspaceOwner?.();
    await flushAllSaves();
    if(storageRef.current.getWorkspaceOwner?.()!==owner)return;
    const newPage = await storageRef.current.createPage(input);
    if(newPage.kind==='study_set'){
      const repo=storageRef.current.getStudyRepository();await repo.ensureDeck(newPage,false);
      await repo.saveDeckStyle(newPage.id,defaultStudyStyle(newPage.workspace_owner_id??null));
    }
    setIsToolsMode(false);
    if(input.kind==='counter'||input.kind==='draw')setToolKind(input.kind);
    setUtilityMode(input.kind === "web" || input.kind === "counter" || input.kind === "draw" || input.kind === "score" ? input.kind : null);
    setIsTrashMode(false);
    setIsHomeMode(false);
    setIsQuickNoteMode(false);
    setIsTodoMode(false);
    setIsStudySetMode(false);
    setIsNovelMode(false);
    setIsDocumentMode(false);
    setIsNoteMode(false);
    setIsPresentationMode(false);
    if (input.kind === "creative") {
      setIsCreativeMode(true);
    } else {
      setIsCreativeMode(false);
    }
    setPages((prev) => [newPage, ...prev]);
    setActivePageId(newPage.id);
    await storageRef.current.setActivePageId(newPage.id);
    syncEngineRef.current?.pushPage(newPage);
    return newPage;
  }, [flushAllSaves, storageRef]);

  // Task 1 optimization: kind decides default format
  // Document = A4 paper (like Word), Note = flow (infinite)
  const handleCreatePage = useCallback(async (format: PageFormat = "flow") => {
    await createAndOpenPage({ kind: "note", format });
  }, [createAndOpenPage]);

  const handleCreateDocument = useCallback(async () => {
    // 2026-08-11：文檔一律流動
    await createAndOpenPage({ kind: "document", format: "flow" });
  }, [createAndOpenPage]);

  const handleCreateStudySet = useCallback(async () => {
    await createAndOpenPage({ title: "Untitled Study Set", kind: "study_set" });
  }, [createAndOpenPage]);



  const handleConvertToPresentation = useCallback(async (id?: string) => {
    const targetId = id || activePageId;
    if (!targetId || !storageRef.current) return;
    const source = pages.find((p) => p.id === targetId);
    if (!source) return;
    if (activePageRef.current) await flushSave(activePageRef.current);
    const presData = noteToPresentation(source);
    const created = await storageRef.current.createPage({ 
      title: `${source.title || "Untitled"} - 簡報`, 
      kind: "presentation", 
      format: "16:9",
      folder: source.folder ?? null,
      tags: source.tags ?? [],
    });
    const pageToSave = { ...created, presentation_data: presData, updated_at: Date.now(), revision: created.revision + 1 };
    await storageRef.current.savePage(pageToSave);
    setIsTrashMode(false);
    setIsHomeMode(false);
    setPages((prev) => [pageToSave, ...prev]);
    setActivePageId(pageToSave.id);
    await storageRef.current.setActivePageId(pageToSave.id);
    syncEngineRef.current?.pushPage(pageToSave);
    return pageToSave;
  }, [activePageId, pages, flushSave]);

  const handleAddSubPage = useCallback(async (parentId: string, kind?: string) => {
    const parent = pages.find((p) => p.id === parentId);
    const pageKind = kind === "document" || kind === "study_set" || kind === "note" ? kind : (parent?.kind ?? "note");
    const newPage = await createAndOpenPage({
      title: "",
      kind: pageKind,
      format: parent?.format ?? "flow",
      parent_id: parentId,
      folder: parent?.folder ?? null,
      tags: parent?.tags ?? [],
    });
    if (newPage) setPendingRenameId(newPage.id);
  }, [createAndOpenPage, pages]);

  const handleMovePage = useCallback(async (draggedId: string, targetId: string, position: "above" | "below" | "child") => {
    if (!storageRef.current) return;
    const draggedPage = pages.find((p) => p.id === draggedId);
    const targetPage = pages.find((p) => p.id === targetId);
    if (!draggedPage || !targetPage) return;
    const now = Date.now();

    if (position === "child") {
      // Only same type can be child, presentation has no child concept
      if ((targetPage.kind || "note") === "presentation") return;
      if ((draggedPage.kind || "note") !== (targetPage.kind || "note")) return;
      const targetDepth = targetPage.parent_id ? 1 : 0;
      if (targetDepth >= 2) return;
      const updated: Page = { ...draggedPage, parent_id: targetId, updated_at: now, revision: draggedPage.revision + 1 };
      await storageRef.current.savePage(updated);
      setPages((prev) => prev.map((p) => (p.id === draggedId ? updated : p)));
      syncEngineRef.current?.pushPage(updated);
      return;
    }

    const newParentId = targetPage.parent_id ?? null;
    const normalizedDraggedPage: Page = draggedPage.parent_id !== newParentId
      ? { ...draggedPage, parent_id: newParentId, updated_at: now, revision: draggedPage.revision + 1 }
      : draggedPage;

    if (normalizedDraggedPage !== draggedPage) {
      await storageRef.current.savePage(normalizedDraggedPage);
      syncEngineRef.current?.pushPage(normalizedDraggedPage);
    }

    const siblings = pages.filter((p) => (p.parent_id ?? null) === newParentId && p.id !== draggedId);
    const targetIdx = siblings.findIndex((p) => p.id === targetId);
    const insertIdx = position === "above" ? targetIdx : targetIdx + 1;
    const newOrder = [...siblings];
    newOrder.splice(insertIdx, 0, normalizedDraggedPage);

    const changed = new Map<string, Page>();
    for (let i = 0; i < newOrder.length; i += 1) {
      const page = newOrder[i];
      if (page.sort_order !== i || (page.id === draggedId && page.parent_id !== draggedPage.parent_id)) {
        const updated: Page = { ...page, sort_order: i, updated_at: now, revision: page.revision + 1 };
        await storageRef.current.savePage(updated);
        syncEngineRef.current?.pushPage(updated);
        changed.set(updated.id, updated);
      }
    }
    setPages((prev) => prev.map((p) => changed.get(p.id) ?? p));
  }, [storageRef, pages]);

  const handleCreateCharacter = async (templateId = "blank") => {
    let initialData = createBlankTemplate();
    if (templateId === "fantasy") initialData = createFantasyTemplate();
    if (templateId === "modern") initialData = createModernTemplate();
    if (templateId === "blank") initialData = createBlankTemplate();
    if (templateId === "dnd5e") initialData = createDnd5eTemplate();
    if (templateId === "coc7e") initialData = createCoc7eTemplate();
    const customTemplate = pages.find((page) => page.id === templateId && page.creative_type!=="world" && page.character_data?.isTemplate && !page.deleted_at);
    if (customTemplate?.character_data) initialData = customTemplate.character_data;
    initialData = instantiateCharacterTemplate(initialData, customTemplate?.id);

    const p = await createAndOpenPage({
      kind: "creative" as any,
      title: initialData.basic.name || "新角色檔案",
      format: "flow",
    });
    if (p) {
      patchPage(p.id, {
        creative_type: "character",
        character_data: initialData,
        attachment_ids: [],
      });
    }

  };

  const handleCreateItem = useCallback(async (type: CreateItemType) => {
    if (type === "character") { setCharacterTemplatePicker(true); return; }
    if (type === "note_flow" || type === "note_paged") {
      if (sidebarCreateInFlightRef.current) return;
      sidebarCreateInFlightRef.current = true;
      try { await createAndOpenPage({ kind: "note", format: type === "note_flow" ? "flow" : "paged", title: "" }); }
      finally { sidebarCreateInFlightRef.current = false; }
      return;
    }
    if (["score", "novel", "world", "web", "counter", "draw", "quick_note", "todo"].includes(type)) {
      if (sidebarCreateInFlightRef.current) return;
      sidebarCreateInFlightRef.current = true;
      try {
        const titles: Record<string, string> = { score: "新樂譜", novel: "新小說作品", world: "新世界觀", web: "新網頁", counter: "新計數", draw: "新抽選", quick_note: "隨手記", todo: "新事項" };
        const page = await createAndOpenPage({ kind: type === "novel" || type === "world" ? "creative" : type as PageKind, format: "flow", title: titles[type],...(type==='todo'?{due_date:isTodoMode?lifeState.date:Date.now(),completed:false}:{}) });
        if (page && type === "novel") patchPage(page.id, { creative_type: "novel", novel_settings: { chaptersEnabled: true, theme: "parchment", fontSize: 18, fontFamily: "serif", lineHeight: 2, paragraphIndent: true, showWordCount: true } });
        if (page && type === "world") { const data = createBlankTemplate(); data.basic.name = titles.world; data.basic.role = "世界觀設定"; patchPage(page.id, { creative_type: "world", character_data: data }); }
      } finally { sidebarCreateInFlightRef.current = false; }
      return;
    }
    if (type === "presentation") {
      setCreateDialog({ open: true, initialKind: "presentation" });
      return;
    }
    if (type === "note") {
      // 2026-08-11：筆記建立後選「流動 / 分頁」（開啟模式選擇對話框）
      setCreateDialog({ open: true, initialKind: "note" });
      return;
    }
    if (type === "document") {
      // 文檔一律流動，直接建立（單一使用者事件，防重複）
      if (sidebarCreateInFlightRef.current) return;
      sidebarCreateInFlightRef.current = true;
      try {
        const newPage = await createAndOpenPage({ kind: "document", format: "flow", title: "" });
        if (newPage) setPendingRenameId(newPage.id);
      } finally {
        sidebarCreateInFlightRef.current = false;
      }
      return;
    }
    const input: CreatePageInput = type === "folder"
      ? { kind: "note", folder: "New Folder", title: "" }
      : { kind: "study_set", title: "" };
    const newPage = await createAndOpenPage(input);
    if (newPage) setPendingRenameId(newPage.id);
  }, [createAndOpenPage, patchPage,isTodoMode,lifeState.date]);

  // 2026-08-11：模式選擇對話框確認（筆記：流動/分頁）
  const handleConfirmCreateDialog = useCallback(async (kind: NewPageKindChoice, format: PageFormat) => {
    setCreateDialog({ open: false, initialKind: null });
    if (sidebarCreateInFlightRef.current) return;
    sidebarCreateInFlightRef.current = true;
    try {
      const newPage = await createAndOpenPage({ kind, format, title: "" });
      if (newPage) setPendingRenameId(newPage.id);
    } finally {
      sidebarCreateInFlightRef.current = false;
    }
  }, [createAndOpenPage]);

  const handleClearPendingRename = useCallback(() => setPendingRenameId(null), []);

  const handleReorderPages = useCallback(async (orderedIds: string[]) => {
    if (!storageRef.current) return;
    const idToIndex = new Map(orderedIds.map((id, idx) => [id, idx]));
    const now = Date.now();
    const changed = new Map<string, Page>();
    for (const page of pages) {
      const newOrder = idToIndex.get(page.id);
      if (newOrder !== undefined && page.sort_order !== newOrder) {
        const updated: Page = { ...page, sort_order: newOrder, updated_at: now, revision: page.revision + 1 };
        await storageRef.current.savePage(updated);
        syncEngineRef.current?.pushPage(updated);
        changed.set(updated.id, updated);
      }
    }
    if (changed.size > 0) setPages((prev) => prev.map((p) => changed.get(p.id) ?? p));
  }, [storageRef, pages]);

  const handlePinPages = useCallback(async (ids: string[]) => {
    if (!storageRef.current || ids.length === 0) return;
    const idSet = new Set(ids);
    const now = Date.now();
    const changed = new Map<string, Page>();
    const allPinned = ids.every((id) => (pages.find((item) => item.id === id)?.sort_order ?? 0) < 0);
    ids.forEach((id, index) => {
      const page = pages.find((item) => item.id === id);
      if (!page) return;
      const updated = { ...page, sort_order: allPinned ? undefined : -10000 + index, updated_at: now, revision: page.revision + 1 };
      changed.set(id, updated);
    });
    for (const page of changed.values()) {
      await storageRef.current.savePage(page);
      syncEngineRef.current?.pushPage(page);
    }
    if (idSet.size) setPages((current) => current.map((page) => changed.get(page.id) ?? page));
  }, [pages, storageRef]);

  const handleSetPagesFolder = useCallback(async (ids: string[], folder: string | null) => {
    if (!storageRef.current || ids.length === 0) return;
    const idSet = new Set(ids);
    const now = Date.now();
    const changed = new Map<string, Page>();
    for (const page of pages) {
      if (!idSet.has(page.id)) continue;
      const updated = { ...page, folder, updated_at: now, revision: page.revision + 1 };
      await storageRef.current.savePage(updated);
      syncEngineRef.current?.pushPage(updated);
      changed.set(page.id, updated);
    }
    setPages((current) => current.map((page) => changed.get(page.id) ?? page));
  }, [pages, storageRef]);

  const cancelGlobalPull = () => {
    globalPullStartRef.current = null;
    refreshReadyRef.current = false;
    setRefreshReady(false);
    setGlobalPullDistance(0);
  };
  const reloadWorkspace = async () => {
    if (refreshBusyRef.current) return;
    refreshBusyRef.current = true;
    setIsGlobalRefreshing(true);
    setRefreshError("");
    try {
      await flushAllSaves();
      window.location.reload();
    } catch (error) {
      console.error("Failed to save before refresh", error);
      setRefreshError("儲存未完成，已取消刷新，請稍後重試。");
      refreshBusyRef.current = false;
      setIsGlobalRefreshing(false);
    }
  };
  const beginGlobalPull = (event: TouchEvent<HTMLDivElement>) => {
    cancelGlobalPull();
    if (event.touches.length !== 1 || refreshBusyRef.current) return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, a, select, [contenteditable], [role='dialog'], [data-side-panel]")) return;
    if (!window.getSelection()?.isCollapsed) return;
    const container = target.closest<HTMLElement>("[data-pull-refresh]");
    const touch = event.touches[0];
    if (!container || container.scrollTop > 0 || touch.clientY - container.getBoundingClientRect().top > 80) return;
    // A nested scroller must keep its own gestures, even at its upper edge.
    for (let element = target; element && element !== container; element = element.parentElement!) {
      if (/(auto|scroll)/.test(window.getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight) return;
    }
    globalPullStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now(), container };
  };
  const moveGlobalPull = (event: TouchEvent<HTMLDivElement>) => {
    const start = globalPullStartRef.current;
    if (!start) return;
    if (event.touches.length !== 1 || start.container.scrollTop > 0) { cancelGlobalPull(); return; }
    const touch = event.touches[0];
    const pull = measureRefreshPull(touch.clientX - start.x, touch.clientY - start.y, Date.now() - start.time);
    if (pull.cancelled) { cancelGlobalPull(); return; }
    refreshReadyRef.current = pull.ready;
    setRefreshReady(pull.ready);
    setGlobalPullDistance(pull.distance);
  };
  const endGlobalPull = () => {
    const shouldRefresh = refreshReadyRef.current;
    cancelGlobalPull();
    if (shouldRefresh) void reloadWorkspace();
  };

  const closeMobilePanelsWhenEditing = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isTabletViewport || isFeatureInterface || (!isNavigationOpen && isRightPanelCollapsed)) return;
    const target = event.target as HTMLElement;
    if (target.closest("[data-side-panel], [role='dialog'], dialog")) return;
    if (target.closest("[contenteditable='true'], textarea, input")) {
      setIsNavigationOpen(false);
      setIsRightPanelCollapsed(true);
    }
  };



  const loadTrashPages = useCallback(async () => {
    if (!storageRef.current) return;
    const allPages = await storageRef.current.listPages({ includeDeleted: true });
    setTrashPages(allPages.filter((page) => page.deleted_at !== null));
  }, [storageRef]);

  const closeFeatureOverviews = () => { setIsToolsMode(false); setIsStudySetMode(false); setIsNovelMode(false); setIsDocumentMode(false); setIsNoteMode(false); setIsPresentationMode(false); setUtilityMode(null); };
  const handleShowNotes = useCallback(() => { setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); closeFeatureOverviews(); }, []);

  // Q-7: night adapt is a global preference, persisted via StorageAdapter (settings store)
  const handleTogglePageNightAdapt = useCallback(() => {
    setIsPageNightAdapt((prev) => {
      const next = !prev;
      void storageRef.current?.setPageNightAdaptPreference?.(next);
      return next;
    });
  }, [storageRef]);
  const handleShowHome = useCallback(() => { setIsTrashMode(false); setIsHomeMode(true); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); closeFeatureOverviews(); }, []);
  const handleShowQuickNotes = useCallback(() => { setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(true); setIsTodoMode(false); setIsCreativeMode(false); closeFeatureOverviews(); }, []);
  const handleShowTodoList = useCallback(() => { setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(true); setActivePageId(null); setIsCreativeMode(false); closeFeatureOverviews(); }, []);
  useEffect(() => {
    if (!isReady || !isAuthenticated) return;
    const mode=healthTabFromUrl()?"health":financeTabFromUrl()?"finance":undefined;
    if(!mode)return;
    queueMicrotask(() => {
      handleShowTodoList();
      setLifeState(current => ({ ...current, tab: mode, scroll: 0 }));
    });
  }, [isReady, isAuthenticated, handleShowTodoList]);
  const handleShowCreative = useCallback(() => {
    setIsTrashMode(false);
    setIsHomeMode(false);
    setIsQuickNoteMode(false);
    setIsTodoMode(false);
    setIsCreativeMode(true);
    closeFeatureOverviews();
    setActivePageId(null);
  }, []);
  useEffect(()=>{
    if(!isReady || !isAuthenticated)return;
    const target=new URLSearchParams(window.location.search).get("creation-template");
    let active=true;
    if(target && /^[0-9a-f-]{36}$/i.test(target)){void Promise.resolve().then(()=>{if(active){setCreationTemplateTarget(target);handleShowCreative();}});}
    return()=>{active=false};
  },[isReady,isAuthenticated,handleShowCreative]);
  const handleShowStudySets = useCallback(() => { closeFeatureOverviews(); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsNovelMode(false); setIsDocumentMode(false); setIsStudySetMode(true); setActivePageId(null); }, []);
  const handleShowNovels = useCallback(() => { closeFeatureOverviews(); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsStudySetMode(false); setIsDocumentMode(false); setIsNovelMode(true); setActivePageId(null); }, []);
  const handleShowDocuments = useCallback(() => { closeFeatureOverviews(); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsStudySetMode(false); setIsNovelMode(false); setIsDocumentMode(true); setActivePageId(null); }, []);
  const handleShowNotesOverview = useCallback(() => { closeFeatureOverviews(); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsStudySetMode(false); setIsNovelMode(false); setIsDocumentMode(false); setIsPresentationMode(false); setIsNoteMode(true); setActivePageId(null); }, []);
  const handleShowPresentations = useCallback(() => { closeFeatureOverviews(); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsStudySetMode(false); setIsNovelMode(false); setIsDocumentMode(false); setIsNoteMode(false); setIsPresentationMode(true); setActivePageId(null); }, []);
  const handleShowUtility = useCallback((kind: "web" | "counter" | "draw" | "score") => {setIsToolsMode(false); setIsTrashMode(false); setIsHomeMode(false); setIsQuickNoteMode(false); setIsTodoMode(false); setIsCreativeMode(false); setIsStudySetMode(false); setIsNovelMode(false); setIsDocumentMode(false); setIsNoteMode(false); setIsPresentationMode(false); setUtilityMode(kind); setActivePageId(null); }, []);

  const navigate = useCallback((action:()=>void,leaveExternal=true) => {
    const owner=storageRef.current?.getWorkspaceOwner?.();
    navigateDictionary(()=>{void (async()=>{
      try {
        await flushAllSaves();
        if(storageRef.current?.getWorkspaceOwner?.()!==owner)return;
        setDeckManagement(null);action(); setIsNavigationOpen(false); if(leaveExternal)onLeaveExternal?.();
      } catch { setRefreshError(t("ui.saveFailed")); }
    })();});
  },[flushAllSaves,onLeaveExternal,t,storageRef]);

  const handleSignOut=useCallback(()=>navigateDictionary(()=>{
    void (async()=>{
      const owner=storageRef.current?.getWorkspaceOwner?.();
      await flushAllSaves();
      if(storageRef.current?.getWorkspaceOwner?.()!==owner)return;
      const result=await getSupabase()?.auth.signOut();
      if(result?.error)throw result.error;
    })().catch(error=>setRefreshError(String(error)));
  }),[flushAllSaves,storageRef]);

  const handleShowTools=useCallback(()=>{closeFeatureOverviews();setIsTrashMode(false);setIsHomeMode(false);setIsQuickNoteMode(false);setIsTodoMode(false);setIsCreativeMode(false);setActivePageId(null);setIsToolsMode(true);},[]);
  useEffect(() => {
    const openUtility = (event: Event) => {
      const kind = (event as CustomEvent<"web" | "counter" | "draw" | "score">).detail;
      if (kind === "web" || kind === "counter" || kind === "draw" || kind === "score") navigate(()=>handleShowUtility(kind));
    };
    const tools=()=>navigate(handleShowTools);window.addEventListener("nexus-open-tools",tools);
    const study=()=>navigate(handleShowStudySets);
    window.addEventListener("nexus-open-study",study);
    const dictionary=()=>navigateDictionary(()=>{void flushAllSaves().then(()=>onOpenDictionary?onOpenDictionary():window.location.assign("/dictionary")).catch(()=>setRefreshError(t("ui.saveFailed")));});
    window.addEventListener("nexus-open-dictionary",dictionary);
    window.addEventListener("nexus-open-utility", openUtility);
    return () => {window.removeEventListener("nexus-open-tools",tools);window.removeEventListener("nexus-open-study",study);window.removeEventListener("nexus-open-dictionary",dictionary);window.removeEventListener("nexus-open-utility", openUtility);};
  }, [handleShowUtility,handleShowTools,handleShowStudySets,navigate,flushAllSaves,t,onOpenDictionary]);
  const [trashError,setTrashError]=useState(''),[trashLoading,setTrashLoading]=useState(false);
  const refreshTrash=useCallback(async()=>{setTrashLoading(true);setTrashError('');try{await loadTrashPages();}catch(e){setTrashError(String(e));}finally{setTrashLoading(false);}},[loadTrashPages]);
  useEffect(()=>{if(trashRoute&&isReady&&isAuthenticated)void refreshTrash();},[trashRoute,isReady,isAuthenticated,refreshTrash]);
  const handleShowTrash = useCallback(async () => {await refreshTrash();setIsTrashMode(true);},[refreshTrash]);

  const handleRestorePage = useCallback(async (id: string) => {
    if (!storageRef.current) return;
    const restored = await storageRef.current.restorePage(id);
    setTrashPages((prev) => prev.filter((page) => page.id !== id));
    setPages((prev) => [restored, ...prev.filter((page) => page.id !== id)]);
    setIsTrashMode(false);
    setIsHomeMode(false);
    setActivePageId(restored.id);
    await storageRef.current.setActivePageId(restored.id);
    syncEngineRef.current?.pushPage(restored);
  }, [storageRef]);

  const permanentlyDeleteNovelChapters = useCallback(async (novelIds: string[]) => {
    const storage = storageRef.current;
    if (!storage) return;
    const chapters = (await storage.listPages({ includeDeleted: true })).filter((page) => page.kind === "novel_chapter" && novelIds.includes(page.parent_id || ""));
    for (const chapter of chapters) {
      const timer = saveTimersRef.current.get(chapter.id);
      if (timer) clearTimeout(timer);
      saveTimersRef.current.delete(chapter.id);
      pendingSavesRef.current.delete(chapter.id);
      await storage.permanentDeletePage(chapter.id);
      await syncEngineRef.current?.flushPendingWorkspaceChanges();
    }
    const ids = new Set(chapters.map((chapter) => chapter.id));
    setPages((prev) => prev.filter((page) => !ids.has(page.id)));
    setTrashPages((prev) => prev.filter((page) => !ids.has(page.id)));
  }, []);

  const handlePermanentDeletePage = useCallback(async (id: string) => {
    if (!storageRef.current) return;
    const page = trashPages.find((item) => item.id === id);
    const attachmentIds = new Set([page?.primary_attachment_id, ...(page?.attachment_ids || []), page?.novel_settings?.coverAttachmentId].filter(Boolean) as string[]);
    await permanentlyDeleteNovelChapters([id]);
    await storageRef.current.permanentDeletePage(id);
    for (const attachmentId of attachmentIds) {
      const referencedElsewhere = [...pages, ...trashPages].some((item) => item.id !== id && (
        item.primary_attachment_id === attachmentId || item.attachment_ids?.includes(attachmentId) || item.novel_settings?.coverAttachmentId === attachmentId
      ));
      if (!referencedElsewhere) {
        await storageRef.current.permanentDeleteAttachment?.(attachmentId);
        syncEngineRef.current?.flushPendingWorkspaceChanges();
        setAttachments((items) => items.filter((attachment) => attachment.id !== attachmentId));
      }
    }
    setTrashPages((prev) => prev.filter((page) => page.id !== id));
    syncEngineRef.current?.flushPendingWorkspaceChanges();
  }, [pages, storageRef, trashPages, permanentlyDeleteNovelChapters]);

  const handleDuplicatePage = useCallback(async (id: string) => {
    if (!storageRef.current) return;
    const source = pages.find((page) => page.id === id);
    if (!source) return;
    if(source.official_pack_id){await notifyDialog("官方單字集目前不支援建立副本。");return;}
    if (activePageRef.current) await flushSave(activePageRef.current);
    const duplicated = await storageRef.current.createPage({
      title: `${source.title || "Untitled"} copy`,
      tags: [...(source.tags || [])],
      folder: source.folder ?? null,
      attachment_ids: [],
      primary_attachment_id: source.primary_attachment_id ?? null,
      parent_id: source.parent_id ?? null,
      kind: source.kind ?? "note",
      format: source.format ?? "flow",
      margins: source.margins,
    });
    const pageToSave: Page = {
      ...duplicated,
      content_json: source.content_json,
      content_text: source.content_text,
      links: [...(source.links || [])],
      creative_type: source.creative_type,
      color:source.color,
      ...(source.kind==='todo'?{due_date:source.due_date,priority:source.priority,task_start_at:source.task_start_at,
        task_plan:source.task_plan?{...source.task_plan,legacyHabitId:undefined}:undefined,task_repeat:source.task_repeat,task_repeat_day:source.task_repeat_day,task_steps:source.task_steps?.map(step=>({...step,id:crypto.randomUUID(),done:false})),completed:false}:{}),
      novel_settings: source.novel_settings ? structuredClone(source.novel_settings) : undefined,
      character_data: source.character_data ? (source.character_data.isTemplate ? {...snapshotCharacterTemplate(source.character_data),resourceSource:source.character_data.resourceSource} : structuredClone(source.character_data)) : undefined,
      presentation_data: source.presentation_data ? structuredClone(source.presentation_data) : duplicated.presentation_data,
      updated_at: Date.now(),
      revision: duplicated.revision + 1,
    };
    if(source.creative_type==="world" && pageToSave.character_data){
      pageToSave.character_data=cloneWorldReferences(pageToSave.character_data,pageToSave.id);
      // Project binaries are immutable; world entities and placement identities are independent.
      pageToSave.attachment_ids=[...(source.attachment_ids??[])];
    }
    const chapters = getNovelChapters(pages, source.id).map((chapter) => ({ ...structuredClone(chapter),
      id: `chapter_${nanoid()}`, parent_id: pageToSave.id, created_at: Date.now(), updated_at: Date.now(), revision: 1,
    }));
    await storageRef.current.savePages([pageToSave, ...chapters]);
    if (source.kind === "study_set") {
      const repository = storageRef.current.getStudyRepository();
      const original = await repository.ensureDeck(source);
      await repository.ensureDeck(pageToSave);
      await repository.addCards(pageToSave.id, original.cards.filter(card => !card.deleted_at).map(card => ({ front: card.front, back: card.back, dictionary_entry_id:card.dictionary_entry_id })));
      await repository.configure(pageToSave.id, { direction_confirmed: original.settings.direction_confirmed });
    }
    setIsTrashMode(false);
    setIsHomeMode(false);
    setPages((prev) => [pageToSave, ...chapters, ...prev]);
    setActivePageId(pageToSave.id);
    await storageRef.current.setActivePageId(pageToSave.id);
    syncEngineRef.current?.pushPages([pageToSave, ...chapters]);
  }, [flushSave, pages, storageRef]);

  const handleImportPdfClick = useCallback(() => pdfInputRef.current?.click(), []);
  const handleImportMarkdownClick = useCallback(() => markdownInputRef.current?.click(), []);

  // 2026-08-11：Markdown 匯入核心（供檔案選擇與拖曳匯入共用）
  const importMarkdownFile = useCallback(async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isMarkdown = lowerName.endsWith(".md") || lowerName.endsWith(".markdown") || lowerName.endsWith(".txt") || file.type === "text/markdown" || file.type === "text/plain";
    if (!isMarkdown) { await notifyDialog(t("app.chooseMarkdownFile")); return; }
    const storage = storageRef.current;
    if (!storage) return;
    try {
      if (activePageRef.current) await flushSave(activePageRef.current);
      const markdown = await file.text();
      const createdPage = await storage.createPage({
        title: titleFromMarkdownFileName(file.name),
        tags: ["imported"],
        folder: "Imports",
        kind: "document",
        format: "flow",
      });
      const importedPage: Page = {
        ...createdPage,
        content_json: createMarkdownContent(markdown),
        content_text: markdown,
        updated_at: Date.now(),
        revision: createdPage.revision + 1,
      };
      await storage.savePage(importedPage);
      setIsTrashMode(false);
      setIsHomeMode(false);
      setPages((prev) => [importedPage, ...prev]);
      setActivePageId(importedPage.id);
      await storage.setActivePageId(importedPage.id);
      syncEngineRef.current?.pushPage(importedPage);
    } catch (error) { console.error(error); await notifyDialog(t("app.markdownImportFailed")); }
  }, [flushSave, storageRef, t]);

  const importMarkdownFileRef = useRef(importMarkdownFile);
  useEffect(() => { importMarkdownFileRef.current = importMarkdownFile; }, [importMarkdownFile]);

  const handleImportMarkdownFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await importMarkdownFile(file);
  }, [importMarkdownFile]);

  const handleExportPageMarkdown = useCallback(async (id: string) => {
    const page = id === activePageRef.current?.id ? activePageRef.current : pages.find((p) => p.id === id);
    if (!page) { await notifyDialog(t("app.noActivePageToExport")); return; }
    if (activePageRef.current && activePageRef.current.id === id) await flushSave(activePageRef.current);
    downloadTextFile(`${safeFileName(page.title)}.md`, pageToMarkdown(page), "text/markdown;charset=utf-8");
  }, [flushSave, pages, t]);

  const handleExportPageAsNexusJson = useCallback(async (id: string) => {
    const page = id === activePageRef.current?.id ? activePageRef.current : pages.find((p) => p.id === id);
    if (!page) { await notifyDialog(t("app.noActivePageToExport")); return; }
    if (activePageRef.current && activePageRef.current.id === id) await flushSave(activePageRef.current);
    downloadJsonFile(`${safeFileName(page.title)}.nexus.json`, { schema_version: 1, exported_at: Date.now(), page });
  }, [flushSave, pages, t]);

  const handleExportPageAsPdf = useCallback(async (id: string) => {
    if (activePageRef.current?.id !== id) await handleSelectPage(id);
    if (activePageRef.current) await flushSave(activePageRef.current);
    // L10 fix: 用雙層 requestAnimationFrame 確保頁面切換 + React commit + 瀏覽器 paint
    // 完成後再觸發列印，比固定 setTimeout(50) 更可靠（避免慢機器列印到切換前的頁面）。
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.print()));
  }, [flushSave, handleSelectPage]);

  const handleToggleFavorite = useCallback((id: string) => {
    const target = pages.find((p) => p.id === id);
    if (target) patchPage(id, { is_favorite: !target.is_favorite });
  }, [pages, patchPage]);

  const handleRenamePage = useCallback(async (id: string, title: string) => {
    const current=pages.find(page=>page.id===id);if(!current)throw new Error('Page not found');
    const updated={...current,title,updated_at:Date.now()};
    pendingSavesRef.current.set(id,updated);
    setPages(previous=>previous.map(page=>page.id===id?updated:page));
    await flushSave(updated);
  },[pages,flushSave]);

  const handleExportBackup = useCallback(async () => {
    const storage = storageRef.current;
    if (!storage || !storage.exportWorkspaceBackup) { await notifyDialog(t("app.backupNotAvailable")); return; }
    try {
      await flushAllSaves();
      const backup = await storage.exportWorkspaceBackup();
      downloadJsonFile(formatBackupFileName(), backup);
    } catch (error) { console.error(error); await notifyDialog(t("app.backupExportFailed")); }
  }, [flushAllSaves, storageRef, t]);

  const handleImportBackupClick = useCallback(() => backupInputRef.current?.click(), []);
  const handleImportBackupFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const storage = storageRef.current;
    if (!storage || !storage.importWorkspaceBackup) { await notifyDialog(t("app.backupNotAvailable")); return; }
    if (!await confirmDialog(t("app.confirmImportBackup"))) return;
    try {
      const text = await file.text();
      await storage.importWorkspaceBackup(JSON.parse(text) as WorkspaceBackup);
      await notifyDialog(t("app.backupImportedReload"));
      window.location.reload();
    } catch (error) { console.error(error); await notifyDialog(error instanceof Error&&error.message.startsWith('study.')?studyErrorMessage(error,t):t("app.backupImportFailed")); }
  }, [storageRef, t]);

  const handleImportPdfFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) { await notifyDialog(t("app.choosePdfFile")); return; }
    const storage = storageRef.current;
    if (!storage || !storage.createAttachment) { await notifyDialog(t("app.attachmentNotAvailable")); return; }
    try {
      if (activePageRef.current) await flushSave(activePageRef.current);
      const attachment = await storage.createAttachment({ kind: "pdf", name: file.name, mime_type: file.type || "application/pdf", size_bytes: file.size });
      await storage.attachBinary(attachment.id, file);
      const createdPage = await storage.createPage({ title: titleFromPdfFileName(file.name), tags: ["research"], folder: "Research", attachment_ids: [attachment.id], primary_attachment_id: attachment.id });
      const researchPage: Page = {
        ...createdPage,
        content_json: createResearchNoteContent(file.name),
        content_text: `PDF Notes\nSource PDF: ${file.name}`,
        updated_at: Date.now(),
        revision: createdPage.revision + 1,
      };
      await storage.savePage(researchPage);
      setIsTrashMode(false);
      setIsHomeMode(false);
      setAttachments((prev) => [attachment, ...prev]);
      setPages((prev) => [researchPage, ...prev]);
      setActivePageId(researchPage.id);
      await storage.setActivePageId(researchPage.id);
      syncEngineRef.current?.pushAttachment(attachment);
      syncEngineRef.current?.flushPendingWorkspaceChanges();
      syncEngineRef.current?.pushPage(researchPage);
    } catch (error) { console.error(error); await notifyDialog(t("app.pdfImportFailed")); }
  }, [flushSave, storageRef, t]);

  const handleSelectPageByTitle = useCallback(async (targetTitle: string) => {
    const exists = pages.find((p) => p.title.trim().toLowerCase() === targetTitle.trim().toLowerCase());
    if (exists) { await handleSelectPage(exists.id); return; }
    if (await confirmDialog(t("app.confirmCreatePageFromLink", { title: targetTitle }))) {
      const newPage = await createAndOpenPage({ title: targetTitle });
      if (newPage) syncEngineRef.current?.pushPage(newPage);
    }
  }, [pages, handleSelectPage, t, createAndOpenPage]);




  // Task 1: PageFormat toggle - any paginated can convert to flow
  const handleFormatChange = useCallback((newFormat: PageFormat) => {
    if (activePageId) patchPage(activePageId, { format: newFormat });
  }, [activePageId, patchPage]);

  // Task 3: Split view handlers (Obsidian style, closable)
  const handleOpenInSplit = useCallback((id: string) => {
    if (id === activePageId) return;
    const previousPrimaryId = activePageId;
    setActivePageId(id);
    setSecondaryActivePageId(previousPrimaryId);
    if (storageRef.current) void storageRef.current.setActivePageId(id);
    setIsHomeMode(false);
    setIsTrashMode(false);
  }, [activePageId, storageRef]);

  const handleCloseSplit = useCallback(() => {
    if (secondaryActivePageId) {
      setActivePageId(secondaryActivePageId);
      if (storageRef.current) void storageRef.current.setActivePageId(secondaryActivePageId);
    }
    setSecondaryActivePageId(null);
  }, [secondaryActivePageId, storageRef]);

  const handleSwapSplit = useCallback(() => {
    if (!activePageId || !secondaryActivePageId) return;
    const primary = activePageId;
    const secondary = secondaryActivePageId;
    setActivePageId(secondary);
    setSecondaryActivePageId(primary);
    if (storageRef.current) {
      void storageRef.current.setActivePageId(secondary);
    }
  }, [activePageId, secondaryActivePageId]);

  const handleSplitResizeStart = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const bounds = splitContainerRef.current?.getBoundingClientRect();
    if (!bounds) return;
    const onMove = (moveEvent: MouseEvent) => {
      const percentage = ((moveEvent.clientX - bounds.left) / bounds.width) * 100;
      setSplitPrimaryWidth(Math.min(75, Math.max(25, percentage)));
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  }, []);






  const handleSecondaryFormatChange = useCallback((newFormat: PageFormat) => {
    if (secondaryActivePageId) patchPage(secondaryActivePageId, { format: newFormat });
  }, [secondaryActivePageId, patchPage]);



  // Novel operations identify their target page explicitly. They must not rely
  // on the currently-focused editor, because mobile navigation and split view
  // can change that focus while a new chapter is being created.
  const saveNovelContent = useCallback((pageId: string, json: any, text: string) => {
    patchPage(pageId, { content_json: json, content_text: text, links: extractWikilinks(text) });
  }, [patchPage]);

  const handleDeletePage = useCallback(async (id: string) => {
    if (!storageRef.current) return;
    const official=pages.find(p=>p.id===id&&p.official_pack_id);
    if(official){
      if(!await confirmDialog(packDeleteMessage(official.title)))return;
      try{await deleteOfficialPack(getSupabase()!,id);await syncEngineRef.current?.fullSync();setPages(await storageRef.current.listPages());handleShowStudySets();}
      catch(error){await notifyDialog(String(error));}return;
    }
    const timer = saveTimersRef.current.get(id);
    if (timer) clearTimeout(timer);
    saveTimersRef.current.delete(id);
    pendingSavesRef.current.delete(id);
    if (activePageRef.current && activePageRef.current.id === id) activePageRef.current = null;
    const deletedPage = pages.find((p) => p.id === id);
    const now = Date.now();
    await storageRef.current.deletePage(id);
    // M4-1 fix: push the soft-deleted version to cloud so other devices don't resurrect it
    if (deletedPage) {
      const deletedVersion = { ...deletedPage, deleted_at: now, updated_at: now, revision: deletedPage.revision + 1 };
      syncEngineRef.current?.pushPage(deletedVersion);
    }
    setPages((prev) => prev.filter((p) => p.id !== id));
    if (deletedPage) setTrashPages((prev) => [{ ...deletedPage, deleted_at: now, updated_at: now, revision: deletedPage.revision + 1 }, ...prev.filter((p) => p.id !== id)]);
    if (activePageId === id) {
      if (isTodoMode) {
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else if (isQuickNoteMode) {
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else if (isCreativeMode) {
        // 在創作模式下刪除，維持在創作總覽，不切換到其他非創作頁面
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else {
        // 一般筆記/文檔模式：只在一般筆記（排除 quick_note, todo, creative）中切換至下一個專案頁面
        const remainingProjectPages = pages.filter(
          (p) => p.id !== id && !p.deleted_at && (p.kind as any) !== "quick_note" && (p.kind as any) !== "todo" && (p.kind as any) !== "creative" && p.kind !== "novel_chapter"
        );
        if (remainingProjectPages.length > 0) {
          await handleSelectPage(remainingProjectPages[0].id);
        } else {
          setActivePageId(null);
          if (storageRef.current) await storageRef.current.setActivePageId(null);
          setIsHomeMode(true);
        }
      }
    }
  }, [activePageId, pages, handleSelectPage, storageRef, isTodoMode, isQuickNoteMode, isCreativeMode]);

  const handleBulkDeletePages = useCallback(async (ids: string[]) => {
    if (!storageRef.current || ids.length === 0) return;
    if(pages.some(p=>ids.includes(p.id)&&p.official_pack_id)){await notifyDialog("請從官方單字集的更多選單逐集刪除，以確認移除學習進度。");return;}
    const idSet = new Set(ids);
    for (const id of ids) {
      const timer = saveTimersRef.current.get(id);
      if (timer) clearTimeout(timer);
      saveTimersRef.current.delete(id);
      pendingSavesRef.current.delete(id);
    }
    if (activePageRef.current && idSet.has(activePageRef.current.id)) activePageRef.current = null;
    const now = Date.now();
    const toDelete = pages.filter((p) => idSet.has(p.id));
    for (const id of ids) await storageRef.current.deletePage(id);
    // M4-1 fix: push each soft-deleted version to cloud so other devices don't resurrect them
    for (const p of toDelete) {
      syncEngineRef.current?.pushPage({ ...p, deleted_at: now, updated_at: now, revision: p.revision + 1 });
    }
    setPages((prev) => prev.filter((p) => !idSet.has(p.id)));
    setTrashPages((prev) => [...toDelete.map((p) => ({ ...p, deleted_at: now, updated_at: now, revision: p.revision + 1 })), ...prev.filter((p) => !idSet.has(p.id))]);
    if (activePageId && idSet.has(activePageId)) {
      if (isTodoMode) {
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else if (isQuickNoteMode) {
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else if (isCreativeMode) {
        setActivePageId(null);
        if (storageRef.current) await storageRef.current.setActivePageId(null);
      } else {
        const remainingProjectPages = pages.filter(
          (p) => !idSet.has(p.id) && !p.deleted_at && (p.kind as any) !== "quick_note" && (p.kind as any) !== "todo" && (p.kind as any) !== "creative" && p.kind !== "novel_chapter"
        );
        if (remainingProjectPages.length > 0) {
          await handleSelectPage(remainingProjectPages[0].id);
        } else {
          setActivePageId(null);
          await storageRef.current.setActivePageId(null);
          setIsHomeMode(true);
        }
      }
    }
  }, [activePageId, pages, handleSelectPage, storageRef, isTodoMode, isQuickNoteMode, isCreativeMode]);

  const handleBulkRestorePages = useCallback(async (ids: string[]) => {
    if (!storageRef.current || ids.length === 0) return;
    const idSet = new Set(ids);
    const restoredPages: Page[] = [];
    for (const id of ids) {
      const restored = await storageRef.current.restorePage(id);
      restoredPages.push(restored);
      syncEngineRef.current?.pushPage(restored);
    }
    setTrashPages((prev) => prev.filter((p) => !idSet.has(p.id)));
    setPages((prev) => [...restoredPages, ...prev.filter((p) => !idSet.has(p.id))]);
  }, [storageRef]);

  const handleBulkPermanentDeletePages = useCallback(async (ids: string[]) => {
    if (!storageRef.current || ids.length === 0) return;
    const idSet = new Set(ids);
    const deletedPages = trashPages.filter((page) => idSet.has(page.id));
    const candidateAttachmentIds = new Set(deletedPages.flatMap((page) => [page.primary_attachment_id, ...(page.attachment_ids || []), page.novel_settings?.coverAttachmentId].filter(Boolean) as string[]));
    await permanentlyDeleteNovelChapters(ids);
    for (const id of ids) { await storageRef.current.permanentDeletePage(id); syncEngineRef.current?.flushPendingWorkspaceChanges(); }
    for (const attachmentId of candidateAttachmentIds) {
      const referencedElsewhere = [...pages, ...trashPages].some((page) => !idSet.has(page.id) && (
        page.primary_attachment_id === attachmentId || page.attachment_ids?.includes(attachmentId) || page.novel_settings?.coverAttachmentId === attachmentId
      ));
      if (!referencedElsewhere) {
        await storageRef.current.permanentDeleteAttachment?.(attachmentId);
        syncEngineRef.current?.flushPendingWorkspaceChanges();
        setAttachments((items) => items.filter((attachment) => attachment.id !== attachmentId));
      }
    }
    setTrashPages((prev) => prev.filter((p) => !idSet.has(p.id)));
  }, [pages, storageRef, trashPages, permanentlyDeleteNovelChapters]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      if ((isMac ? event.metaKey : event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
        return;
      }
      if ((isMac ? event.metaKey : event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setIsDevicePreviewOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const commandPaletteActions: CommandPaletteAction[] = [
    { id: "go-home", label: t("commandPalette.goHome"), icon: "??", keywords: "dashboard home", run: handleShowHome },
    { id: "go-notes", label: t("commandPalette.goNotes"), icon: "??", keywords: "notes", run: handleShowNotes },
    { id: "go-trash", label: t("commandPalette.goTrash"), icon: "??", keywords: "trash", run: () => navigate(()=>onOpenTrash?.(),false) },
    { id: "new-document", label: t("commandPalette.newDocument"), icon: "??", keywords: "new create document", run: () => void handleCreateDocument() },
    { id: "new-note", label: t("commandPalette.newNote"), icon: "??", keywords: "new create note", run: () => setCreateDialog({ open: true, initialKind: "note" }) },
    { id: "new-study-set", label: t("commandPalette.newStudySet"), icon: "??", keywords: "study set flashcard", run: () => void handleCreateStudySet() },
    { id: "import-pdf", label: t("commandPalette.importPdf"), icon: "??", keywords: "pdf import", run: handleImportPdfClick },
    { id: "import-markdown", label: t("commandPalette.importMarkdown"), icon: "??", keywords: "markdown md import", run: handleImportMarkdownClick },
    { id: "export-current-page", label: t("commandPalette.exportCurrentPage"), icon: "?", keywords: "export markdown pdf", run: () => {
      const page = activePageRef.current;
      if (!page) return;
      if (page.kind === "document") void handleExportPageMarkdown(page.id);
      else void handleExportPageAsPdf(page.id);
    }},
    { id: "export-backup", label: t("commandPalette.exportBackup"), icon: "??", keywords: "backup export", run: () => void handleExportBackup() },
    { id: "device-preview", label: "裝置預覽", icon: "▣", keywords: "responsive device mobile tablet preview", run: () => setIsDevicePreviewOpen(true) },
  ];

  const openDeckManagement=async(id:string)=>{
    const storage=storageRef.current;if(!storage)return;const owner=storage.getWorkspaceOwner?.()??null;
    try{await flushAllSaves();if((storage.getWorkspaceOwner?.()??null)!==owner)return;setDeckManagement({id,owner,from:isHomeMode?'home':'sets'});}
    catch{setRefreshError(t('ui.saveFailed'));}
  };
  const createManagedStudySet=async()=>{
    const storage=storageRef.current;if(!storage)return;const owner=storage.getWorkspaceOwner?.()??null;
    try{
      await flushAllSaves();if((storage.getWorkspaceOwner?.()??null)!==owner)return;
      const page=await storage.createPage({title:'Untitled Study Set',kind:'study_set',format:'flow'});
      const repo=storage.getStudyRepository();await repo.ensureDeck(page,false);await repo.saveDeckStyle(page.id,defaultStudyStyle(owner));
      if((storage.getWorkspaceOwner?.()??null)!==owner)return;
      setPages(previous=>[page,...previous]);syncEngineRef.current?.pushPage(page);setDeckManagement({id:page.id,owner,from:isHomeMode?'home':'sets'});
    }catch(e){setRefreshError(String(e));}
  };
  const managementActive=deckManagement&&(storageRef.current?.getWorkspaceOwner?.()??null)===deckManagement.owner;
  const managementPage=managementActive?pages.find(p=>p.id===deckManagement.id&&!p.deleted_at&&p.kind==='study_set'&&(p.workspace_owner_id??null)===deckManagement.owner):undefined;
  const showAssistantPanel=!isFeatureInterface&&!managementActive&&!trashRoute&&!isTrashMode&&!!activePage&&(!activePage.kind||activePage.kind==='note'||activePage.kind==='presentation');
  const refreshStudyPages=async()=>{const storage=storageRef.current;if(!storage)return;const owner=storage.getWorkspaceOwner?.();await syncEngineRef.current?.fullSync();const next=await storage.listPages();if(storage.getWorkspaceOwner?.()===owner)setPages(next);};

  if (storageInitError && !externalContent) return (
    <main role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6"
      style={{color:'var(--color-text)',background:'var(--color-editor-bg)'}}>
      <h1>{t('storage.unavailable')}</h1>
      <p className="max-w-xl whitespace-pre-wrap break-words">{storageInitError}</p>
      <p>{t('storage.keepData')}</p>
      <button type="button" className="min-h-11 rounded border px-4 py-2" onClick={()=>window.location.reload()}>
        {t('storage.reload')}
      </button>
    </main>
  );
  if ((!isReady || !isAuthResolved) && !externalContent) {
    return <div className="flex h-screen w-screen items-center justify-center text-base" style={{ color: "var(--color-sidebar-text)" }}>{t("common.loading")}</div>;
  }

  if (!isAuthenticated && !externalContent) {
    return <AccountButton required />;
  }

  const renderPane = (page: Page | null, secondary = false) => {
    const onTitleChange = (title: string) => { if (page) patchPage(page.id, { title }); };
    const patch = (value: Partial<Page>) => { if (page) patchPage(page.id, value); };
    return <WorkspacePane page={page}
      study={{ onOfficialChanged:refreshStudyPages, initialMode: !secondary && studyLaunch === page?.id ? "scheduled" : "manage", repository: storageRef.current!.getStudyRepository(), backLabel:studySource==="home"?t("study.backHome"):undefined, onBackToInterface: studySource==="home"?handleShowHome:handleShowStudySets }}
      presentation={{ onTitleChange, onUpdatePresentation: value => patch({ presentation_data: value }), onBackToInterface: handleShowHome }}
      character={{
        worldMapStorage: storageRef.current ?? undefined,
        beforeWorldMapSave: () => page ? beforeTemplateRead(page) : Promise.resolve(),
        onWorldMapSaved: worldMapSaved, registerWorldMapFlush:registerWorkspaceFlush, worldMapCloudState: syncState,
        templateActions: page ? <CharacterTemplateUpdateControl page={page} resolveStorage={resolveTemplateStorage} onBeforeRead={() => beforeTemplateRead(page)} onApplied={templateApplied}/> : undefined,
        onCommitCharacterData: data => page ? commitCharacterData(page, data) : Promise.resolve(),
        onSaveTemplate: (name, data) => page ? saveCharacterTemplate(page, name, data) : Promise.resolve(),
        getAttachmentBlob: getNovelCoverBlob,
        onUploadGalleryImage: file => uploadCharacterGalleryImage(page!.id, file),
        onUpdateCharacterData: data => { if (page) patch({ character_data: data, title: data.isTemplate ? page.title : data.basic.name || page.title }); },
        onBackToCreativeOverview: handleShowCreative,
      }}
      novel={{
        chapterRecords: page ? getNovelChapters(pages, page.id) : [],
        onEnableChapters: () => enableNovelChapters(page!.id), onCreateChapter: () => createNovelChapter(page!.id), onPatchChapter: patchPage,
        onTitleChange, onContentChange: (json, text) => saveNovelContent(page!.id, json, text), onUpdateSettings: value => patch({ novel_settings: value }),
        getCoverBlob: getNovelCoverBlob, onUploadCover: file => uploadNovelCover(page!.id, file), onRemoveCover: () => void removeNovelCover(page!.id),
        onBackToNovelList: handleShowNovels, onDeleteNovel: () => { void handleDeletePage(page!.id); handleShowNovels(); },
      }}
      editor={{
        attachment: secondary ? secondaryActiveAttachment : activeAttachment, pdfUrl: secondary ? secondaryPdfUrl : activePdfUrl,
        pdfLoadError: secondary ? secondaryPdfLoadError : pdfLoadError, onTitleChange,
        onTagsChange: tags => patch({ tags }), onContentChange: ({json, text}) => patch({ content_json: json, content_text: text, links: extractWikilinks(text) }),
        onFormatChange: secondary ? handleSecondaryFormatChange : handleFormatChange, onMarginsChange: margins => patch({ margins }), margins: page?.margins,
        onExportMarkdown: () => { if (page) void handleExportPageMarkdown(page.id); }, onExportPdf: () => { if (page) void handleExportPageAsPdf(page.id); },
        onExportNexus: () => { if (page) void handleExportPageAsNexusJson(page.id); }, onNewNote: () => handleCreatePage("flow"), onNewDocument: () => handleCreateDocument(),
        onImportPdf: handleImportPdfClick, onImportMd: handleImportMarkdownClick, onConvertToPresentation: () => handleConvertToPresentation(page?.id),
        nightAdapt: isPageNightAdapt, onToggleNightAdapt: handleTogglePageNightAdapt, onBackToInterface: page?.kind==='todo'?()=>navigate(handleShowTodoList):handleShowHome,
        onTaskChange: value=>patch(value),
        taskAttachments: page?.kind === "todo" ? {
          files: attachments.filter(file => page.attachment_ids?.includes(file.id)),
          download: id => storageRef.current?.readBinary(id) ?? Promise.resolve(null),
          detach: id => patchPage(page.id, current => ({ attachment_ids: current.attachment_ids?.filter(item => item !== id) ?? [] })),
          upload: async file => {
            const storage = storageRef.current;
            if (!storage?.createAttachment) throw Error("附件儲存空間無法使用");
            if (file.size > 10 * 1024 * 1024) throw Error("任務附件最多 10 MiB");
            const owner = storage.getWorkspaceOwner?.() ?? null;
            const isCurrent = () => storageRef.current === storage && (storage.getWorkspaceOwner?.() ?? null) === owner;
            const attachment = await storage.createAttachment({
              kind: file.type === "application/pdf" ? "pdf" : file.type.startsWith("image/") ? "image" : "file",
              name: file.name, mime_type: file.type || "application/octet-stream", size_bytes: file.size,
            });
            try {
              if (!isCurrent()) throw Error("帳號已切換");
              await storage.attachBinary(attachment.id, file);
              const task = isCurrent() ? await storage.getPage(page.id) : null;
              if (!isCurrent() || !task || task.deleted_at != null) throw Error("任務已無法使用");
            } catch (error) {
              if (isCurrent()) await storage.deleteAttachment(attachment.id).catch(() => undefined);
              throw error;
            }
            setAttachments(current => [...current, attachment]);
            patchPage(page.id, current => ({ attachment_ids: [...(current.attachment_ids ?? []), attachment.id] }));
          },
        } : undefined,
        isSplitView: !!secondaryActivePageId, onCloseSplit: handleCloseSplit, onSwapSplit: handleSwapSplit,
        saveState: page ? pageSaveStates[page.id] : undefined, onSave: () => page ? flushSave(page) : Promise.resolve(),
      }} />;
  };

  function openWorkspaceSwitcher(trigger: HTMLButtonElement) {
    launcherTrigger.current = trigger;
    setLauncherFromTitle(trigger.hasAttribute("data-title-switch"));
    const { left, top, right, bottom, width, height } = trigger.getBoundingClientRect();
    setLauncherBounds({left, top, right, bottom, width, height});
    setIsAppLauncherOpen(true);
    setIsNavigationOpen(false);
  }
  const switcherFromTitle = isAppLauncherOpen && launcherFromTitle;
  const workspaceActions=(<div className="relative">
            <button type="button" onClick={event=>openWorkspaceSwitcher(event.currentTarget)} className="grid h-10 w-10 grid-cols-2 gap-1 rounded-full p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800" style={{opacity:isAppLauncherOpen&&!switcherFromTitle?0:undefined}} aria-expanded={isAppLauncherOpen} aria-haspopup="dialog" aria-label={t("ui.overview")} title={t("ui.overview")}>
              <i className="rounded-sm bg-current opacity-70" /><i className="rounded-sm bg-current opacity-70" /><i className="rounded-sm bg-current opacity-70" /><i className="rounded-sm bg-current opacity-70" />
            </button>
            <FloatingPanel open={isAppLauncherOpen} onClose={()=>setIsAppLauncherOpen(false)} label={t('ui.overview')} corner>
              {launcherBounds&&!switcherFromTitle&&<button type="button" aria-label={t('ui.overview')} aria-expanded="true" onClick={()=>setIsAppLauncherOpen(false)} className="fixed grid grid-cols-2 gap-1 rounded-full p-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-text)]" style={{left:launcherBounds.left,top:launcherBounds.top,width:launcherBounds.width,height:launcherBounds.height}}><i className="rounded-sm bg-current opacity-70"/><i className="rounded-sm bg-current opacity-70"/><i className="rounded-sm bg-current opacity-70"/><i className="rounded-sm bg-current opacity-70"/></button>}
              <div className="fixed grid w-[min(320px,calc(100vw-24px))] grid-cols-2 gap-1 overflow-y-auto rounded-xl bg-[var(--color-bg)] p-3" style={{right:Math.max(12,typeof window==='undefined'?12:window.innerWidth-(launcherBounds?.right??window.innerWidth)),top:(launcherBounds?.bottom??48)+8,maxHeight:'calc(100dvh - '+((launcherBounds?.bottom??48)+20)+'px)'}}>
                {[
                  {id:'calendar',action:handleShowTodoList},
                  {id:'study',action:handleShowStudySets},
                  {id:'dictionary',action:()=>window.dispatchEvent(new Event('nexus-open-dictionary'))},
                  {id:'creative',action:handleShowCreative},
                  {id:'novels',action:handleShowNovels},
                  {id:'notes',action:handleShowNotesOverview},
                  {id:'documents',action:handleShowDocuments},
                  {id:'presentations',action:handleShowPresentations},
                  {id:'web',action:()=>handleShowUtility('web')},
                  {id:'score',action:()=>handleShowUtility('score')},
                  {id:'tools',action:handleShowTools},
                ].map(item=><button key={item.id} type="button" autoFocus={item.id==='calendar'} onClick={()=>{if(item.id==='dictionary')item.action();else navigate(item.action);setIsAppLauncherOpen(false);}} className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-3 text-left text-sm hover:bg-zinc-500/10 outline-none focus-visible:outline-2 focus-visible:outline-[var(--color-text)]"><FeatureIcon feature={item.id}/>{t('ui.feature.'+item.id)}</button>)}
              </div>
            </FloatingPanel>
          </div>);
  return (

    <WorkspaceNavigationProvider onHeaderPresenceChange={pageHeaderChanged} actions={workspaceActions} openSwitcher={openWorkspaceSwitcher} titleSwitcherOpen={switcherFromTitle} open={()=>{if (isDockedNoteSidebar) toggleNoteSidebar(true); else setIsNavigationOpen(true);setIsAppLauncherOpen(false);}}>
    <div className="relative flex h-[100dvh] w-screen overflow-hidden" style={{ backgroundColor: "var(--color-bg)", paddingBottom: "env(safe-area-inset-bottom)" }} onTouchStartCapture={beginGlobalPull} onTouchMoveCapture={moveGlobalPull} onTouchEndCapture={endGlobalPull} onTouchCancelCapture={cancelGlobalPull} onPointerDownCapture={closeMobilePanelsWhenEditing}>
      {refreshError && <div role="alert" className="fixed inset-x-4 top-4 z-[100] rounded-xl bg-red-100 p-3 text-sm text-red-900" onClick={() => setRefreshError("")}>{refreshError}</div>}
      <div className="pointer-events-none fixed inset-x-0 top-2 z-[70] flex justify-center text-xs font-medium transition-opacity" style={{ opacity: globalPullDistance > 20 || isGlobalRefreshing ? 1 : 0, color: "var(--color-text)" }}>{isGlobalRefreshing ? "正在重新載入…" : refreshReady ? "放開以重新載入" : "繼續下拉以重新載入"}</div>
      <input ref={pdfInputRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={handleImportPdfFile} />
      <input ref={markdownInputRef} type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" className="hidden" onChange={handleImportMarkdownFile} />
      <input ref={backupInputRef} type="file" accept=".json,application/json" className="hidden" onChange={handleImportBackupFile} />

      {showWorkspaceHeader && (
        <header data-workspace-header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center border-b px-3" style={{ backgroundColor: "var(--color-bg)", borderColor: "var(--color-border)" }}>
          <button type="button" onClick={() => { setIsNavigationOpen((open) => !open); setIsAppLauncherOpen(false); }} className="flex h-10 w-10 items-center justify-center rounded-full text-xl hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label={t("ui.navigation")} title={t("ui.navigation")}><FeatureIcon feature="menu"/></button>
          <button type="button" onClick={()=>navigate(handleShowHome)} className="ml-2 text-base font-semibold tracking-tight" style={{ color: "var(--color-text)" }}>Nexus</button>
          {isTodoMode ? <div id="life-header-navigation" /> : !isHomeMode && (
            <TitleSwitchButton className="ml-2 max-w-[min(55vw,22rem)] border-l border-[var(--color-border)] pl-2 text-sm"
              label={language === "en" ? "Switch workspace" : "切換工作區"} expanded={switcherFromTitle} onToggle={event=>openWorkspaceSwitcher(event.currentTarget)}>
              <span className="truncate">{activePage?.title || t("ui.overview")}</span>
            </TitleSwitchButton>
          )}
          <div className="flex-1" />
          {workspaceActions}
        </header>
      )}

      <FloatingSidebar docked={isDockedNoteSidebar} open={isDockedNoteSidebar ? noteSidebarOpen : isNavigationOpen} onClose={() => isDockedNoteSidebar ? toggleNoteSidebar(false) : setIsNavigationOpen(false)}>
        <Sidebar
          pages={((isTrashMode||trashRoute) ? trashPages : pages).filter((page) => page.kind !== "novel_chapter" && (isTrashMode || !page.character_data?.isTemplate))}
          activePageId={trashRoute || isTrashMode || isHomeMode ? null : activePageId}
          isTrashMode={isTrashMode||trashRoute}
          isHomeMode={!trashRoute&&isHomeMode}
          isCollapsed={false}
          onToggleCollapse={() => isDockedNoteSidebar ? toggleNoteSidebar(false) : setIsNavigationOpen(false)}
          onSelectPage={(id)=>navigate(()=>void handleSelectPage(id))}
          onImportPdf={handleImportPdfClick}
          onImportMarkdown={handleImportMarkdownClick}
          onShowHome={()=>navigate(handleShowHome)}
          onShowTrash={()=>void handleShowTrash()} onExitTrash={()=>setIsTrashMode(false)} onOpenTrash={()=>navigate(()=>onOpenTrash?.(),false)}
          onDeletePage={handleDeletePage}
          onRestorePage={handleRestorePage}
          onPermanentDeletePage={handlePermanentDeletePage}
          onDuplicatePage={handleDuplicatePage}
          onBulkDeletePages={handleBulkDeletePages}
          onBulkRestorePages={handleBulkRestorePages}
          onBulkPermanentDeletePages={handleBulkPermanentDeletePages}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onToggleFavorite={handleToggleFavorite}
          onRenamePage={(id,title)=>{void handleRenamePage(id,title).catch(()=>setRefreshError(t("ui.saveFailed")));}}
          onExportPageMarkdown={handleExportPageMarkdown}
          onExportPageAsPdf={handleExportPageAsPdf}
          onExportPageAsNexusJson={handleExportPageAsNexusJson}
          onAddSubPage={handleAddSubPage}
          theme={theme}
          onThemeChange={onThemeChange}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackupClick}
          onReorderPages={handleReorderPages}
          pendingRenameId={pendingRenameId}
          onClearPendingRename={handleClearPendingRename}
          utilityMode={utilityMode}
          onCreateItem={type=>navigate(()=>void handleCreateItem(type))}
          syncState={syncState}
          accountEmail={accountEmail}
          onSetFolder={handleSetPagesFolder}
          onSignOut={handleSignOut}
          onMovePage={handleMovePage}
          onOpenInSplit={id=>navigate(()=>void handleOpenInSplit(id))}
          isQuickNoteMode={isQuickNoteMode}
          isTodoMode={isTodoMode}
          isCreativeMode={isCreativeMode}
          isStudySetMode={isStudySetMode}
          isNovelMode={isNovelMode}
          isDocumentMode={isDocumentMode}
          isNoteMode={isNoteMode}
          isPresentationMode={isPresentationMode}
          onShowQuickNotes={()=>navigate(handleShowQuickNotes)}
          onShowTodoList={()=>navigate(handleShowTodoList)}
          onShowCreative={()=>navigate(handleShowCreative)}
          onShowStudySets={()=>navigate(handleShowStudySets)}
          onShowNovels={()=>navigate(handleShowNovels)}
          onShowDocuments={()=>navigate(handleShowDocuments)}
          onShowNotesOverview={()=>navigate(handleShowNotesOverview)}
          onShowPresentations={()=>navigate(handleShowPresentations)}
        />
      </FloatingSidebar>

      {showAssistantPanel && isTabletViewport && (
        <button
          type="button"
          onClick={() => { setIsNavigationOpen(false); setIsRightPanelCollapsed((collapsed) => !collapsed); }}
          className="absolute right-3 top-2 z-30 flex h-10 w-10 items-center justify-center rounded-lg border text-base shadow-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
          style={{ backgroundColor: "var(--color-panel-bg)", borderColor: "var(--color-border)", color: "var(--color-text)" }}
          aria-label="開啟輔助頁"
          title="開啟輔助頁"
        >
          {isRightPanelCollapsed ? "☷" : "×"}
        </button>
      )}

      <div className={`flex min-h-0 min-w-0 flex-1 overflow-hidden ${showWorkspaceHeader?"mt-14 h-[calc(100dvh-3.5rem)]":"h-full"}`}>
      {managementActive&&<>{managementPage?<StudySetView key={`${deckManagement.owner}:${managementPage.id}`} managementOnly registerSettingsSave={registerStudySettingsFlush} page={managementPage} repository={storageRef.current!.getStudyRepository()} onOfficialChanged={refreshStudyPages} backLabel={t(deckManagement.from==='home'?'deck.backHome':'study.backToStudySets')} onBackToInterface={async()=>{await flushAllSaves();setDeckManagement(null);}}/>:<main className="flex-1 p-6"><p role="alert">{t('study.noDeck')}</p><button onClick={()=>setDeckManagement(null)}>{t('home.close')}</button></main>}</>}
      <div style={{display:managementActive?'none':'contents'}}>
      {trashRoute ? <TrashPage pages={trashPages.filter(p=>p.kind!=='novel_chapter')} loading={trashLoading} error={trashError} onRetry={()=>void refreshTrash()} onBack={()=>navigate(()=>onLeaveTrash?.(),false)} onRestore={id=>handleBulkRestorePages([id])} onDelete={handlePermanentDeletePage}/> : externalContent ?? (isHomeMode ? (
        <HomeScreen key={storageRef.current!.getWorkspaceOwner?.() ?? 'anonymous'} owner={storageRef.current!.getWorkspaceOwner?.() ?? null} pages={pages} repository={storageRef.current!.getStudyRepository()}
          suspended={!!managementActive} onCreateStudySet={()=>void createManagedStudySet()} onStudy={(id, mode) => {if(mode==='manage')void openDeckManagement(id);else void handleSelectPage(id, mode, 'home');}} onOpenPage={id => void handleSelectPage(id)} onOpenTodos={date=>navigate(()=>{handleShowTodoList();const day=date??new Date();setLifeState({...initialLifeView(),date:day.getTime(),month:new Date(day.getFullYear(),day.getMonth(),1).getTime()});})}
          classic={<Dashboard onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage} pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)} onSelectPage={handleSelectPage} onDeletePages={handleBulkDeletePages} onPinPages={handlePinPages} onReorderPages={handleReorderPages} onSetFolder={handleSetPagesFolder} />} />
      ) : isQuickNoteMode ? (
        <QuickNotesView onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage}
          pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)}
          onCreate={(txt) => {
            const title = txt.slice(0, 30) || "隨手記";
            void createAndOpenPage({ title, kind: "quick_note" as any, folder: "QuickNotes" }).then((p) => {
              if (p) {
                const updated = { ...p, content_text: txt, content_json: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: txt }] }] } };
                void storageRef.current?.savePage(updated).then(() => {
                  setPages((prev) => prev.map((pp) => pp.id === p.id ? updated : pp));
                  syncEngineRef.current?.pushPage(updated);
                });
              }
            });
          }}
          onUpdate={patchPage}
          onDelete={(id) => { void handleDeletePage(id); }}
          onSelectPage={handleSelectPage}
        />
      ) : isTodoMode ? (
        <TodoView headerIntegrated storage={storageRef.current!} key={storageRef.current!.getWorkspaceOwner?.()??'anonymous'} state={lifeState} onStateChange={next=>{writeWorkspaceView(workspaceKey(storageRef.current?.getWorkspaceOwner?.(),"life.route"),next);setLifeState(next);}} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage}
          pages={pages.filter(page=>page.kind==='todo'&&!page.deleted_at)}
          onAdoptTask={task=>setPages(previous=>[task,...previous.filter(row=>row.id!==task.id)])}
          onCreate={async(title,due,fields)=>{
            const storage=storageRef.current!;
            const owner=storage.getWorkspaceOwner?.();
            const task=await storage.createPage({ ...fields, title, kind:'todo', due_date:due===undefined?Date.now():due, completed:false });
            if(storageRef.current===storage&&storage.getWorkspaceOwner?.()===owner){
              setPages(previous=>[task,...previous]);
              syncEngineRef.current?.pushPage(task);
            }
          }}
          onUpdate={async(id,patch)=>{
            if (!("task_plan" in patch)) { patchPage(id,patch); return; }
            const storage=storageRef.current!;
            const owner=storage.getWorkspaceOwner?.();
            const current=pendingSavesRef.current.get(id)??await storage.getPage(id);
            if (!current || current.deleted_at!=null || (current.workspace_owner_id??null)!==(owner??null)) throw Error("找不到此任務");
            const next={...current,...patch};
            pendingSavesRef.current.set(id,next);
            await flushSave(next);
            const saved=await storage.getPage(id);
            if(saved&&storageRef.current===storage&&storage.getWorkspaceOwner?.()===owner)
              setPages(previous=>previous.map(row=>row.id===id?saved:row));
          }}
          onDelete={(id) => { void handleDeletePage(id); }}
          onSelectPage={handleSelectPage}
        />
      ) : isToolsMode ? (
        <ToolsOverview storage={storageRef.current!} kind={toolKind} onKind={setToolKind} pages={pages} onOpen={handleSelectPage} onCreate={kind=>void handleCreateItem(kind)} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}/>
      ) : activePage?.kind === "score" ? (
        <ScoreWorkspace key={activePage.id} page={activePage} onChange={patch=>patchPage(activePage.id,patch)} onSave={async()=>{if(activePageRef.current)await flushSave(activePageRef.current);}} onBack={async()=>{if(activePageRef.current)await flushSave(activePageRef.current);if(utilityMode)setActivePageId(null);else handleShowHome();}}/>
      ) : utilityMode === "score" ? (
        <ScoreOverview onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage} pages={pages.filter(p=>p.kind==='score'&&!p.deleted_at)} onCreate={()=>void createAndOpenPage({kind:'score',title:'新樂譜'})} onOpen={handleSelectPage}/>
      ) : utilityMode ? (
        activePage?.kind === utilityMode ? (
          <UtilityView page={activePage} onBack={() => { if(utilityMode==='counter'||utilityMode==='draw')handleShowTools();else setActivePageId(null); }} onUpdate={(patch) => patchPage(activePage.id, patch)} />
        ) : (
          <FeatureOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}
            title={t("ui.feature."+utilityMode)}
            description={t("ui.description."+utilityMode)}
            feature={utilityMode}
            actionLabel={t("ui.create."+utilityMode)}
            pages={pages.filter((page) => page.kind === utilityMode && !page.deleted_at)}
            onCreate={() => { const kind = utilityMode; void createAndOpenPage({ kind, title: kind === "web" ? "新網頁" : kind === "counter" ? "新計數" : "新抽選", format: "flow" }); }}
            onSelectPage={handleSelectPage}
          />
        )
      ) : isStudySetMode ? (
        <StudyHomeOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} suspended={!!managementActive} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage} pages={pages.filter(p=>p.kind==='study_set'&&!p.deleted_at)} repository={storageRef.current!.getStudyRepository()}
          onCreate={()=>void createManagedStudySet()} onManage={id=>void openDeckManagement(id)} onSelectPage={handleSelectPage}
          onChanged={async()=>{await syncEngineRef.current?.fullSync();if(storageRef.current)setPages(await storageRef.current.listPages());}}/>

      ) : isNovelMode ? (
        <FeatureOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}
          title={t("ui.feature.novels")}
          description={t("ui.description.novels")}
          feature="novels"
          actionLabel={t("ui.create.novels")}
          pages={pages.filter((p) => isNovelPage(p) && !p.deleted_at)}
          onCreate={() => void handleCreateItem("novel")}
          onSelectPage={handleSelectPage}
        />
      ) : isDocumentMode ? (
        <FeatureOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}
          title={t("ui.feature.documents")}
          description={t("ui.description.documents")}
          feature="documents"
          actionLabel={t("ui.create.documents")}
          pages={pages.filter((p) => p.kind === "document" && !p.deleted_at)}
          onCreate={() => void handleCreateDocument()}
          onSelectPage={handleSelectPage}
        />
      ) : isNoteMode ? (
        <FeatureOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}
          title={t("ui.feature.notes")}
          description={t("ui.description.notes")}
          feature="notes"
          actionLabel={t("ui.create.notes")}
          pages={pages.filter((p) => (!p.kind || p.kind === "note") && !p.parent_id && !p.deleted_at)}
          onCreate={() => setCreateDialog({ open: true, initialKind: "note" })}
          onSelectPage={handleSelectPage}
        />
      ) : isPresentationMode ? (
        <FeatureOverview owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage} onDeletePage={handleDeletePage}
          title={t("ui.feature.presentations")}
          description={t("ui.description.presentations")}
          feature="presentations"
          actionLabel={t("ui.create.presentations")}
          pages={pages.filter((p) => p.kind === "presentation" && !p.deleted_at)}
          onCreate={() => setCreateDialog({ open: true, initialKind: "presentation" })}
          onSelectPage={handleSelectPage}
        />
      ) : isCreativeMode && (!activePage || activePage.kind !== "creative") ? (
        <CreativeView owner={storageRef.current?.getWorkspaceOwner?.() ?? null} onRenamePage={handleRenamePage} onDuplicatePage={handleDuplicatePage}
          pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)}
          templates={pages.filter((page) => page.character_data?.isTemplate && !page.deleted_at)}
          initialLibraryPost={creationTemplateTarget}
          onDownloadTemplate={downloadCreationTemplate}
          onRenameTemplate={(id, title) => patchPage(id, { title })}
          onCreateTemplate={() => { void createAndOpenPage({ kind: "creative", title: "新模板", format: "flow" }).then((page) => { if (page) patchPage(page.id, { creative_type: "character", character_data: { ...createBlankTemplate(), isTemplate: true } }); }); }}
          onCreateCharacter={handleCreateCharacter}
          onCreateWorldMap={async(name,blob,generated)=>{
            const storage=storageRef.current;if(!storage)throw Error('Storage unavailable');
            const owner=storage.getWorkspaceOwner?.(),repository=new WorldMapRepository(storage);
            await flushAllSaves();if(storage.getWorkspaceOwner?.()!==owner)throw Error('Account changed');
            if(!generated&&(await inspectMapProject(blob)).engine!=='nexus-global')throw Error('Unsupported world map format');
            const result=await repository.createWorldWithMap(name,blob);
            if(generated)rememberGeneratedMap(result.map.id,generated);
            setPages(previous=>[result.world,...previous.filter(p=>p.id!==result.world.id)]);
            setActivePageId(result.world.id);
            // The transaction already committed. Optional navigation state cannot trigger duplicate creation.
            void storage.setActivePageId(result.world.id).catch(()=>{});
          }}
          onCreateWorld={async (templateId="blank") => {
            const custom=pages.find(p=>p.id===templateId&&p.creative_type==="world"&&p.character_data?.isTemplate&&!p.deleted_at);
            const initialData = custom?.character_data?instantiateCharacterTemplate(custom.character_data,custom.id):createBlankTemplate();
            initialData.basic.name = "新世界觀";
            initialData.basic.role = "世界觀設定";
            const p = await createAndOpenPage({ kind: "creative", title: initialData.basic.name, format: "flow" });
            if (p) patchPage(p.id, { creative_type: "world", character_data: initialData });
          }}
          onSelectPage={handleSelectPage}
          onDeletePage={(id) => { void handleDeletePage(id); }}
        />
      ) : secondaryActivePageId && secondaryActivePage && !isTabletViewport ? (
        <div ref={splitContainerRef} className="flex flex-1 overflow-hidden gap-2">
          {/* Primary pane */}
          <div className="flex flex-col shrink-0 overflow-hidden rounded-2xl" style={{ flexBasis: `calc(${splitPrimaryWidth}% - 18px)`, border: "1px solid var(--color-border)" }}>
            {renderPane(activePage)}
          </div>
          {/* Divider with controls */}
          <div onMouseDown={handleSplitResizeStart} className="flex w-7 shrink-0 cursor-col-resize flex-col items-center gap-1 py-2" title="拖曳調整左右編輯器寬度">
            <button onMouseDown={(event) => event.stopPropagation()} onClick={handleSwapSplit} className="w-7 h-7 rounded-md flex items-center justify-center text-xs hover:bg-zinc-200" title="交換左右">⇄</button>
            <div className="flex-1 w-px bg-zinc-300" />
            <button onMouseDown={(event) => event.stopPropagation()} onClick={handleCloseSplit} className="w-7 h-7 rounded-md flex items-center justify-center text-xs hover:bg-zinc-200" title="關閉目前編輯器">✕</button>
          </div>
          {/* Secondary pane - Obsidian style closable */}
          <div className="flex flex-col flex-1 overflow-hidden rounded-2xl" style={{ border: "1px solid var(--color-border)" }}>
            {renderPane(secondaryActivePage, true)}
          </div>
        </div>
      ) : renderPane(activePage))}

      {showAssistantPanel && isTabletViewport && (
        <>
          {!isRightPanelCollapsed && <button type="button" className="fixed inset-0 z-40 cursor-default bg-black/25" onClick={() => setIsRightPanelCollapsed(true)} aria-label="關閉輔助頁" />}
          <ResizablePanel side="right" defaultWidth={320} minWidth={240} maxWidth={520} collapsedWidth={0} isCollapsed={isRightPanelCollapsed} overlay>
            <RightPanel page={activePage} pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)} isCollapsed={isRightPanelCollapsed} onToggleCollapse={() => setIsRightPanelCollapsed((prev) => !prev)} onSelectPageTitle={handleSelectPageByTitle} onUpdateAssistantBlocks={(blocks) => { if (activePage) patchPage(activePage.id, { assistant_blocks: blocks }); }} />
          </ResizablePanel>
        </>
      )}

      {showAssistantPanel && !isTabletViewport && (
        <ResizablePanel side="right" defaultWidth={320} minWidth={240} maxWidth={520} isCollapsed={isRightPanelCollapsed}>
          <RightPanel page={activePage} pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)} isCollapsed={isRightPanelCollapsed} onToggleCollapse={() => setIsRightPanelCollapsed((prev) => !prev)} onSelectPageTitle={handleSelectPageByTitle} onUpdateAssistantBlocks={(blocks) => { if (activePage) patchPage(activePage.id, { assistant_blocks: blocks }); }} />
        </ResizablePanel>
      )}
      </div></div>

      {initialFeature==='study'&&isAuthenticated&&storageRef.current&&<DictionaryAddRequest storage={storageRef.current} onChanged={async()=>{setPages(await storageRef.current!.listPages());}}/>}
      <CommandPalette isOpen={isCommandPaletteOpen} onClose={() => setIsCommandPaletteOpen(false)} pages={pages.filter((page) => page.kind !== "novel_chapter" && !page.character_data?.isTemplate)} actions={commandPaletteActions} onSelectPage={handleSelectPage} />
      {isDevicePreviewOpen && <DevicePreview onClose={() => setIsDevicePreviewOpen(false)} />}

      {characterTemplatePicker && <CreationChoiceDialog title="選擇角色卡模板" options={[{ id: "blank", label: "全空白" }, { id: "dnd5e", label: "D&D 5e" }, { id: "coc7e", label: "CoC 7e" }, ...pages.filter((page) => page.creative_type!=="world" && page.character_data?.isTemplate && !page.deleted_at).map((page) => ({ id: page.id, label: page.title }))]} onClose={() => setCharacterTemplatePicker(false)} onChoose={(id) => { setCharacterTemplatePicker(false); void handleCreateCharacter(id); }} />}
      <NewPageDialog
        isOpen={createDialog.open}
        initialKind={createDialog.initialKind}
        onClose={() => setCreateDialog({ open: false, initialKind: null })}
        onConfirm={handleConfirmCreateDialog}
      />

      {/* 2026-08-11：Markdown 拖曳匯入提示 */}
      {isDragImportOver && (
        <div className="pointer-events-none fixed inset-0 z-[10000] flex items-center justify-center" style={{ backgroundColor: "rgba(59,130,246,0.10)" }}>
          <div className="rounded-2xl px-8 py-6 text-sm font-medium" style={{ border: "2px dashed #3b82f6", color: "#3b82f6", backgroundColor: "var(--color-bg)" }}>
            {t("app.dropMarkdownHint")}
          </div>
        </div>
      )}

    </div>
    </WorkspaceNavigationProvider>
  );
}

