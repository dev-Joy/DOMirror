import {
  DEFAULT_PORT,
  DOMIRROR_ATTR,
  formatSourceLocation,
  type CaptureRect,
  type CaptureTarget,
  type ContentChangeInput,
  type ContentToWorkerCommentsMessage,
  type ContentToWorkerMessage,
  type ContentToWorkerStatusMessage,
  type CssLayerContext,
  type PseudoState,
  type ScreenCommentInput,
  type SendChangesResult,
  type SendResult,
  type StatusResult,
  type StyleChangeInput,
} from '@domirror/shared';
import { changeKey, diffLog, mergeLoaded, restoreStale, type LocalChange } from './change-log.js';
import { ChangeSync, type LogDiff } from './change-sync.js';
import {
  contentChangeKey,
  diffContentLog,
  mergeLoadedContent,
  restoreStaleContent,
  type LocalContentChange,
  type LocalRemoveContentChange,
  type LocalTextContentChange,
} from './content-log.js';
import {
  ContentEditTracker,
  inspectTextEditability,
  previewTextOf,
  type ContentElement,
} from './content-preview.js';
import {
  addComment,
  beginCommentSend,
  commentsForPage,
  finishCommentSend,
  mergeCommentServerStatus,
  normalizeLoaded,
  preview,
  type LocalComment,
} from './comment-log.js';
import {
  COMMENT_BODY_MAX,
  COMMENTS_CSS,
  createCommentForm,
  createCommentPins,
  renderCommentList,
  resolveCommentTarget,
  type CommentFormControl,
  type CommentListItem,
  type CommentPins,
} from './comment-ui.js';
import {
  readAuthoredMap,
  readBeforeWithContext,
  readPseudoStyles,
  type PseudoStyleSnapshot,
} from './css-read.js';
import { collectTokenNames, parseTokenRef, resolveTokens, TOKEN_VALUE_MAX } from './css-tokens.js';
import { EditTracker } from './edit-tracker.js';
import {
  buildExportFilename,
  serializeChangesCss,
  serializeChangesJson,
  triggerBlobDownload,
} from './export.js';
import { createExplodedView, EXPLODED_VIEW_CSS, type ExplodedView } from './exploded-view.js';
import { collectDomFallbackLayers } from './layer-collect.js';
import { normalizeLayerSnapshot } from './layer-model.js';
import { PseudoStateController } from './pseudo-state.js';
import {
  canSelectMatching,
  emptySelection,
  matchKey,
  MAX_MULTI_SELECT,
  pruneSelection,
  replaceSelection,
  singleSelection,
  toggleSelection,
  type MultiSelection,
} from './multi-select.js';
import {
  blockedMessage,
  createSelectionHighlight,
  EDITOR_CSS,
  LOCATION_CSS,
  renderChanges,
  renderEditor,
  renderLocation,
  renderVerify,
  type ExportFormat,
  type SelectionHighlight,
} from './panel.js';
import { createMeasureOverlay, MEASURE_CSS, type MeasureOverlay } from './overlay.js';
import { createPicker, elementBlockedReason, PICKER_CSS, type BlockedReason, type Picker } from './picker.js';
import { buildPrompt, changesPromptInput, copyStatusText, type PromptInput } from './prompt.js';
import { EDITABLE_PROPERTIES } from './properties.js';
import {
  reconcileSentChangeStatus,
  shouldContinueStatusPoll,
  STATUS_POLL_INTERVAL_MS,
  type SentStatusSummary,
} from './status-tracker.js';
import {
  createLivePollController,
  createPropsInspector,
  PROPS_INSPECTOR_CSS,
  type LivePollController,
  type PropsInspector,
} from './props-inspector.js';
import { isValidPort } from './relay.js';
import { toCaptureRect } from './screenshot.js';
import {
  LINE_UNVERIFIED,
  normalizeRuntimeResult,
  runtimeChangeSource,
  runtimeSourceLocation,
  runtimeSourceRefOf,
} from './runtime-format.js';
import {
  cancelLayerSnapshotRequest,
  cancelRuntimeInfoRequest,
  cancelTreeRequests,
  clearComponentTreeCache,
  requestComponentTree,
  requestLayerSnapshot,
  requestRuntimeInfo,
  resolveTreeNodeElement,
  type RuntimeBridgeResult,
  type RuntimeExtras,
} from './runtime-bridge.js';
import { countSameSource, locate, locateComponent, sameSourceSelector, selectorHint } from './source-locator.js';
import { normalizeRoot, toProjectPath } from './source-path.js';
import {
  loadComments,
  loadContentEntries,
  loadEntries,
  loadPort,
  loadRoot,
  saveComments,
  saveContentEntries,
  saveEntries,
  savePort,
  saveRoot,
} from './storage.js';
import { createTreeView, TREE_CSS, type TreeView } from './tree-ui.js';
import { summarize, type ReadComputed, type VerifyItem } from './verify.js';
import { currentViewport } from './viewport.js';
import { wordDiff } from './word-diff.js';

// 진입점: 아이콘 클릭으로 주입되면 즉시 활성화되고, 이후 'domirror:toggle' 메시지로 켜고 끈다.
// 비활성화 시 이 스크립트가 만든 DOM(Shadow 호스트 1개)을 모두 제거하고 편집한 인라인 스타일을 원복한다(NFR-3).
// 변경 내역은 chrome.storage.local에 남아 다음 활성화 때 복원된다(E-6).

const HOST_TAG = 'domirror-panel';
/** 같은 문서에 다시 주입될 때(연속 클릭·익스텐션 재로드) 이전 인스턴스를 정리하기 위한 전역 키. */
const INSTANCE_KEY = '__domirrorDispose';
/** 토큰 배지 표시 대상(select 제외) 속성 목록(INT-018 FR-3·FR-5). */
const NON_SELECT_PROPERTIES = EDITABLE_PROPERTIES.filter((p) => !p.options).map((p) => p.name);

const PANEL_CSS = `
:host {
  all: initial;
  position: fixed;
  top: 16px;
  right: 16px;
  z-index: 2147483647;
}
.panel {
  box-sizing: border-box;
  width: 300px;
  padding: 12px;
  border: 1px solid #d0d4da;
  border-radius: 8px;
  background: #ffffff;
  color: #1f2328;
  font: 13px/1.4 system-ui, -apple-system, sans-serif;
  box-shadow: 0 4px 16px rgb(0 0 0 / 0.15);
  max-height: calc(100vh - 32px);
  overflow: auto;
}
.panel-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 8px; }
.title { margin: 0; font-size: 14px; font-weight: 600; }
.btn-3d {
  padding: 2px 8px;
  border: 1px solid #d0d4da;
  border-radius: 5px;
  background: #f6f8fa;
  color: #1f2328;
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.btn-3d[aria-pressed='true'] {
  border-color: #0969da;
  background: #0969da;
  color: #ffffff;
}
.panel-tabs {
  display: flex;
  gap: 4px;
  margin: 0 0 8px;
  border-bottom: 1px solid #d0d4da;
  padding-bottom: 6px;
}
.panel-tab {
  flex: 1 1 0;
  padding: 4px 8px;
  border: 1px solid #d0d4da;
  border-radius: 5px;
  background: #f6f8fa;
  color: #1f2328;
  font: 12px/1.4 system-ui, -apple-system, sans-serif;
  cursor: pointer;
}
.panel-tab[aria-selected='true'] {
  border-color: #0969da;
  background: #ddf4ff;
  color: #0969da;
  font-weight: 600;
}
.panel-tab:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.panel-tab-body[hidden] { display: none; }
.slot:empty { display: none; }
.root-row { margin-top: 8px; }
.root-row label { display: flex; gap: 6px; align-items: center; font-size: 12px; }
.root-row input { flex: 1 1 auto; min-width: 0; font: inherit; }
.send { display: flex; gap: 8px; align-items: center; margin-top: 8px; flex-wrap: wrap; row-gap: 6px; }
.send label { display: flex; gap: 4px; align-items: center; }
.send input { width: 72px; font: inherit; }
.send button { font: inherit; cursor: pointer; }
.send button:disabled { cursor: progress; }
.send button[data-copy]:disabled { cursor: not-allowed; }
.status { min-height: 1.4em; margin: 8px 0 0; word-break: break-word; }
.status[data-kind='error'] { color: #cf222e; }
.status[data-kind='ok'] { color: #1a7f37; }
`;

type StatusKind = 'info' | 'ok' | 'error';

interface Panel {
  host: HTMLElement;
  shadow: ShadowRoot;
  /** 위치 표시 자리(배치 E). */
  locationSlot: HTMLElement;
  /** 중첩 Props 인스펙터 자리(INT-016). */
  propsInspectorSlot: HTMLElement;
  editorSlot: HTMLElement;
  /** 코멘트 입력·목록 자리(FR-1·FR-7). */
  commentsSlot: HTMLElement;
  changesSlot: HTMLElement;
  /** 반영 확인 결과 목록 자리(FR-5). */
  verifySlot: HTMLElement;
  /** 간격 보기 토글·수치 자리(배치 G). */
  measureSlot: HTMLElement;
  /** 컴포넌트 트리 탭 자리(INT-015 FR-1). */
  treeSlot: HTMLElement;
  setStatus(kind: StatusKind, text: string): void;
  /** 반영 확인 버튼의 활성 상태를 현재 조건으로 맞춘다(FR-2). */
  refreshVerify(): void;
  /** 복사 버튼 2개의 활성 상태를 복사 대상 유무로 맞춘다(INT-013 FR-12). */
  refreshCopy(): void;
  /** 코멘트를 서비스 워커로 보낸다(FR-3·E-5). 실패는 상태 문구로만 알린다. */
  sendComments(ids: readonly string[]): Promise<void>;
  /** 서버 처리 상태(`GET /status`)를 서비스 워커를 통해 조회한다(FR-9·FR-10). */
  fetchStatus(): Promise<StatusResult>;
  /** 3D 레이어 토글 버튼 활성 상태를 동기화한다(INT-014 FR-1). */
  setExplodedActive(active: boolean): void;
  /** 비-React 페이지에서는 트리 탭을 비활성화하고 사유 툴팁을 표시한다(INT-015 FR-1). */
  setTreeTabEnabled(enabled: boolean, reason?: string): void;
  /** 활성 탭(`props` | `tree`)을 전환한다(INT-015 FR-1). */
  setActiveTab(tab: 'props' | 'tree'): void;
  /** 프로젝트 루트 입력란 값을 동기화한다(INT-017 FR-6). */
  setProjectRoot(value: string): void;
  dispose(): void;
}

interface SendHandlers {
  /** 전송할 변경 목록 스냅샷과 위치가 없어 제외된 건수. 1건 이상이면 응답 처리까지 편집·되돌리기를 잠근다. */
  collect(): {
    changes: StyleChangeInput[];
    contentChanges: ContentChangeInput[];
    captureTargets: CaptureTarget[];
    excluded: number;
  };
  /** 전송 성공 시 보낸 항목을 내역에서 뺀다(FR-9·E-4·INT-019 E-6). */
  onSent(changes: StyleChangeInput[], contentChanges: ContentChangeInput[]): void;
  /** 응답 처리 끝(성공·실패·예외 공통): 잠금을 풀고 편집 필드·변경 목록을 다시 그린다. */
  onSendEnd(): void;
  /** 반영 확인(FR-3·FR-4). 전송 중이면 null(잠금, E-1)이고 상태 변경이 없다. */
  verifySent(read: ReadComputed): VerifyItem[] | null;
  /** 반영 확인 버튼 활성 조건: 전송 기록 1건 이상 && 전송 중 아님(FR-2). */
  canVerify(): boolean;
  /** 선택 요소 복사 입력. 선택이 없으면 null(INT-013 FR-12). */
  selectionPromptInput(): PromptInput | null;
  /** 변경 내역 복사 입력. 내역이 없으면 null(INT-013 FR-12). */
  changesPromptInput(): PromptInput | null;
  /** 복사 버튼 활성 조건: 선택 요소 있음 / 변경 내역 1건 이상(INT-013 FR-12). */
  copyState(): { selection: boolean; changes: boolean };
  /** 3D 레이어 분해도 오버레이 토글(INT-014 FR-1). */
  onToggleExploded(): void;
  /** 프로젝트 루트 설정 변경(INT-017 FR-6). */
  onRootChange(raw: string): void;
  comments: {
    /** `pending`·`failed` 코멘트를 `sending`으로 바꾸고 보낼 본문과 캡처 대상을 돌려준다(FR-3·E-5·INT-023 FR-1). */
    beginSend(ids: readonly string[]): { comments: ScreenCommentInput[]; captureTargets: CaptureTarget[] };
    /** 응답을 코멘트 상태에 반영한다(성공 `sent`·실패 `failed`). */
    finishSend(ids: readonly string[], result: SendResult): void;
  };
}

function firstVisibleCaptureRect(elements: readonly unknown[]): CaptureRect | null {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (const candidate of elements) {
    if (!(candidate instanceof Element) || !candidate.isConnected) continue;
    const rect = toCaptureRect(candidate.getBoundingClientRect(), vw, vh);
    if (rect) return rect;
  }
  return null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 클립보드 쓰기(NFR-3). `writeText`를 먼저 시도하고, 없거나 거부되면 Shadow root 안의 임시 textarea로 폴백한다.
 * 폴백도 실패하면 예외를 던져 호출 측이 `error` 상태로 알린다(E-4).
 */
async function copyText(text: string, root: ShadowRoot): Promise<void> {
  const clip = navigator.clipboard;
  if (clip && typeof clip.writeText === 'function') {
    try {
      await clip.writeText(text);
      return;
    } catch {
      // 비보안 출처 등에서 거부되면 폴백(NFR-3)
    }
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;top:-1000px;left:-1000px;opacity:0;';
  const previous = document.activeElement;
  root.append(area);
  try {
    area.select();
    area.setSelectionRange(0, area.value.length);
    if (!document.execCommand('copy')) throw new Error('브라우저가 복사를 거부했습니다');
  } finally {
    area.remove();
    if (previous instanceof HTMLElement) previous.focus();
  }
}

function createPanel(handlers: SendHandlers): Panel {
  const host = document.createElement(HOST_TAG);
  const shadow = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(
    PANEL_CSS +
      LOCATION_CSS +
      PROPS_INSPECTOR_CSS +
      EDITOR_CSS +
      PICKER_CSS +
      MEASURE_CSS +
      COMMENTS_CSS +
      EXPLODED_VIEW_CSS +
      TREE_CSS,
  );
  shadow.adoptedStyleSheets = [sheet];

  const panel = document.createElement('div');
  panel.className = 'panel';

  const panelHead = document.createElement('div');
  panelHead.className = 'panel-head';

  const title = document.createElement('p');
  title.className = 'title';
  title.textContent = 'DOMirror';

  const explodedButton = document.createElement('button');
  explodedButton.type = 'button';
  explodedButton.className = 'btn-3d';
  explodedButton.textContent = '3D 레이어';
  explodedButton.setAttribute('aria-pressed', 'false');
  panelHead.append(title, explodedButton);

  const tabBar = document.createElement('div');
  tabBar.className = 'panel-tabs';
  tabBar.setAttribute('role', 'tablist');

  const propsTabBtn = document.createElement('button');
  propsTabBtn.type = 'button';
  propsTabBtn.className = 'panel-tab';
  propsTabBtn.textContent = '속성';
  propsTabBtn.setAttribute('role', 'tab');
  propsTabBtn.setAttribute('aria-selected', 'true');

  const treeTabBtn = document.createElement('button');
  treeTabBtn.type = 'button';
  treeTabBtn.className = 'panel-tab';
  treeTabBtn.textContent = '트리';
  treeTabBtn.setAttribute('role', 'tab');
  treeTabBtn.setAttribute('aria-selected', 'false');
  treeTabBtn.disabled = true;
  treeTabBtn.title = 'React 컴포넌트 트리를 확인하는 중…';
  tabBar.append(propsTabBtn, treeTabBtn);

  // 이후 배치가 채울 빈 자리: 위치 표시(E), Props 인스펙터(INT-016), 편집 필드(F), 코멘트(FR-1·FR-7), 변경 목록(F), 반영 확인(FR-5), 간격 보기(G).
  const slots = ['location', 'propsInspector', 'editor', 'comments', 'changes', 'verify', 'measure'].map((name) => {
    const section = document.createElement('section');
    section.className = 'slot';
    section.dataset.slot = name;
    return section;
  });

  const treeSlot = document.createElement('section');
  treeSlot.className = 'panel-tab-body slot';
  treeSlot.dataset.slot = 'tree';
  treeSlot.hidden = true;

  const rootRow = document.createElement('div');
  rootRow.className = 'root-row';
  const rootLabel = document.createElement('label');
  rootLabel.textContent = '프로젝트 루트';
  const rootInput = document.createElement('input');
  rootInput.type = 'text';
  rootInput.placeholder = '/src/ 자동 감지 (선택)';
  rootInput.dataset.role = 'project-root';
  rootLabel.append(rootInput);
  rootRow.append(rootLabel);

  const sendRow = document.createElement('div');
  sendRow.className = 'send';
  const portLabel = document.createElement('label');
  portLabel.textContent = '포트';
  const portInput = document.createElement('input');
  portInput.type = 'number';
  portInput.min = '1';
  portInput.max = '65535';
  portInput.value = String(DEFAULT_PORT);
  portLabel.append(portInput);
  const sendButton = document.createElement('button');
  sendButton.type = 'button';
  sendButton.textContent = '에이전트에 보내기';
  // 전송한 항목의 인라인을 해제하고 소스 반영 결과를 확인한다(FR-2). 전송 기록이 생기기 전에는 누를 수 없다.
  const verifyButton = document.createElement('button');
  verifyButton.type = 'button';
  verifyButton.textContent = '반영 확인';
  verifyButton.disabled = true;
  // 복사는 내역을 바꾸지 않으므로 전송 중에도 잠그지 않고, 복사 대상 유무로만 활성화한다(FR-1·INT-013 FR-12).
  const copySelectionButton = document.createElement('button');
  copySelectionButton.type = 'button';
  copySelectionButton.textContent = '선택 요소 복사';
  copySelectionButton.dataset.copy = 'selection';
  copySelectionButton.disabled = true;
  const copyChangesButton = document.createElement('button');
  copyChangesButton.type = 'button';
  copyChangesButton.textContent = '변경 내역 복사';
  copyChangesButton.dataset.copy = 'changes';
  copyChangesButton.disabled = true;
  sendRow.append(portLabel, sendButton, verifyButton, copySelectionButton, copyChangesButton);

  const status = document.createElement('p');
  status.className = 'status';
  status.setAttribute('role', 'status');

  const [locationSlot, propsInspectorSlot, editorSlot, commentsSlot, changesSlot, verifySlot, measureSlot] = slots;
  renderLocation(locationSlot, { kind: 'idle' });

  const propsBody = document.createElement('div');
  propsBody.className = 'panel-tab-body';
  propsBody.append(...slots, rootRow, sendRow);

  panel.append(panelHead, tabBar, propsBody, treeSlot, status);
  shadow.append(panel);

  let disposed = false;
  const setStatus = (kind: StatusKind, text: string): void => {
    if (disposed) return;
    status.dataset.kind = kind;
    status.textContent = text;
  };
  const readPort = (): number | null => {
    const port = Number(portInput.value);
    return isValidPort(port) ? port : null;
  };

  // 반영 확인 버튼의 활성 조건은 세션(전송 기록·전송 중 잠금)이 판단한다(FR-2).
  const syncVerify = (): void => {
    verifyButton.disabled = !handlers.canVerify();
  };
  // 복사 버튼은 선택 요소·변경 내역 유무로만 활성화한다(INT-013 FR-12).
  const syncCopy = (): void => {
    const state = handlers.copyState();
    copySelectionButton.disabled = !state.selection;
    copyChangesButton.disabled = !state.changes;
  };
  // 해제 후 비교할 computed. 트래커는 인라인 style 인터페이스만 알므로 여기서 Element로 좁힌다.
  const readComputed: ReadComputed = (el, property) =>
    getComputedStyle(el as unknown as Element).getPropertyValue(property).trim();

  // 저장된 포트 복원. 사용자가 이미 입력을 바꿨다면 덮어쓰지 않는다.
  const initialValue = portInput.value;
  loadPort()
    .then((port) => {
      if (!disposed && portInput.value === initialValue) portInput.value = String(port);
    })
    .catch((error: unknown) => setStatus('error', `포트 설정을 불러오지 못했습니다: ${errorMessage(error)}`));

  const onPortChange = (): void => {
    const port = readPort();
    if (port === null) {
      setStatus('error', '포트는 1~65535 사이의 정수여야 합니다');
      return;
    }
    savePort(port).catch((error: unknown) => setStatus('error', `포트를 저장하지 못했습니다: ${errorMessage(error)}`));
  };

  const onSend = async (): Promise<void> => {
    syncVerify();
    const port = readPort();
    if (port === null) {
      setStatus('error', '포트는 1~65535 사이의 정수여야 합니다');
      return;
    }
    const { changes, contentChanges, captureTargets, excluded } = handlers.collect();
    const excludedNote = excluded > 0 ? ` (소스 위치 없는 ${excluded}건 제외)` : '';
    if (changes.length === 0 && contentChanges.length === 0) {
      setStatus('info', `보낼 변경 내역이 없습니다${excludedNote}`);
      return;
    }
    const message: ContentToWorkerMessage = {
      type: 'domirror:send',
      port,
      changes,
      ...(contentChanges.length > 0 ? { contentChanges } : {}),
      ...(captureTargets.length > 0 ? { captureTargets } : {}),
    };
    sendButton.disabled = true;
    setStatus('info', `전송 중… (127.0.0.1:${port}) · 응답이 올 때까지 편집·되돌리기를 잠급니다`);
    try {
      const result = (await chrome.runtime.sendMessage(message)) as SendChangesResult | undefined;
      if (!result) {
        setStatus('error', '전송 실패: 익스텐션 응답이 없습니다');
      } else {
        const styleSent = changes.length > 0 && result.ok ? changes : [];
        const contentRes = result.content;
        const contentSent = contentChanges.length > 0 && contentRes?.ok === true ? contentChanges : [];
        if (!disposed && (styleSent.length > 0 || contentSent.length > 0)) {
          handlers.onSent(styleSent, contentSent);
        }

        const styleFailed = changes.length > 0 && !result.ok;
        const contentFailed = contentChanges.length > 0 && (!contentRes || !contentRes.ok);
        const contentError = contentRes && !contentRes.ok ? contentRes.error : '익스텐션 응답이 없습니다';

        if (!styleFailed && !contentFailed) {
          const accepted = (result.ok ? result.accepted : 0) + (contentRes?.ok ? contentRes.accepted : 0);
          setStatus('ok', `전송 완료: ${accepted}건${excludedNote}`);
        } else if (!styleFailed && contentFailed) {
          const styleAccepted = result.ok ? result.accepted : 0;
          const prefix = changes.length > 0 ? `스타일 ${styleAccepted}건 전송 완료 · ` : '';
          setStatus('error', `${prefix}텍스트·삭제 변경 전송 실패: ${contentError}`);
        } else if (styleFailed && !contentFailed) {
          const styleError = !result.ok ? result.error : '알 수 없는 오류';
          const contentAccepted = contentRes?.ok ? contentRes.accepted : 0;
          const suffix = contentChanges.length > 0 ? ` (텍스트·삭제 ${contentAccepted}건 전송 완료)` : '';
          setStatus('error', `전송 실패 (포트 ${port}): ${styleError}${suffix}`);
        } else {
          const styleError = !result.ok ? result.error : '알 수 없는 오류';
          setStatus('error', `전송 실패 (포트 ${port}): ${styleError} · 텍스트·삭제 변경 전송 실패: ${contentError}`);
        }
      }
    } catch (error) {
      // 익스텐션 재로드 후 남은 스크립트 등(Extension context invalidated).
      setStatus('error', `전송 실패: ${errorMessage(error)}`);
    } finally {
      if (!disposed) {
        sendButton.disabled = false;
        handlers.onSendEnd();
        syncVerify();
      }
    }
  };
  const onSendClick = (): void => void onSend();

  // 반영 확인(FR-2~FR-5). 전송한 항목만 해제·비교하고, 결과를 목록·상태 줄에 보여준다.
  const onVerify = (): void => {
    const items = handlers.verifySent(readComputed);
    if (!items) {
      setStatus('error', '전송 중에는 반영 확인을 할 수 없습니다. 응답 후 다시 시도하세요.');
      syncVerify();
      return;
    }
    if (items.length === 0) {
      setStatus('info', '반영 확인할 전송 항목이 없습니다');
      syncVerify();
      return;
    }
    renderVerify(verifySlot, items);
    const { match, mismatch, unverifiable } = summarize(items);
    const kind: StatusKind = mismatch > 0 ? 'error' : unverifiable > 0 ? 'info' : 'ok';
    setStatus(kind, `반영 확인: 일치 ${match} · 불일치 ${mismatch} · 확인 불가 ${unverifiable}`);
    syncVerify();
  };
  const onVerifyClick = (): void => onVerify();

  // AI 프롬프트 복사(FR-1·FR-4·FR-8). 읽기 전용이라 내역·저장소·전송 상태를 바꾸지 않는다(FR-9).
  // 선택 요소·변경 내역을 버튼별로 따로 복사한다(INT-013 FR-12·FR-13).
  const onCopy = async (kind: 'selection' | 'changes'): Promise<void> => {
    const input = kind === 'selection' ? handlers.selectionPromptInput() : handlers.changesPromptInput();
    if (!input) {
      setStatus(
        'info',
        kind === 'selection'
          ? '복사할 선택 요소가 없습니다 — 페이지에서 요소를 선택하세요'
          : '복사할 변경 내역이 없습니다 — 값을 편집하세요',
      );
      syncCopy();
      return;
    }
    // 버튼을 누른 시점의 스냅샷으로 만든다(E-5).
    const text = buildPrompt(input);
    try {
      await copyText(text, shadow);
      setStatus('ok', copyStatusText(input));
    } catch (error) {
      setStatus('error', `복사 실패: ${errorMessage(error)}`);
    }
  };
  const onCopySelectionClick = (): void => void onCopy('selection');
  const onCopyChangesClick = (): void => void onCopy('changes');

  // 코멘트 전송(FR-3). 코멘트 상태·목록은 EditSession이 갖고, 여기서는 포트·메시지·상태 문구만 맡는다(E-5).
  const sendComments = async (ids: readonly string[]): Promise<void> => {
    if (disposed || ids.length === 0) return;
    const port = readPort();
    if (port === null) {
      setStatus('error', '코멘트 전송 실패: 포트는 1~65535 사이의 정수여야 합니다');
      return;
    }
    const { comments, captureTargets } = handlers.comments.beginSend(ids);
    if (comments.length === 0) {
      setStatus('info', '보낼 코멘트가 없습니다');
      return;
    }
    const message: ContentToWorkerCommentsMessage = {
      type: 'domirror:send-comments',
      port,
      comments,
      ...(captureTargets.length > 0 ? { captureTargets } : {}),
    };
    setStatus('info', `코멘트 전송 중… (127.0.0.1:${port})`);
    let result: SendResult;
    try {
      const response = (await chrome.runtime.sendMessage(message)) as SendResult | undefined;
      result = response ?? { ok: false, error: '익스텐션 응답이 없습니다' };
    } catch (error) {
      // 익스텐션 재로드 후 남은 스크립트 등(Extension context invalidated).
      result = { ok: false, error: errorMessage(error) };
    }
    if (disposed) return;
    handlers.comments.finishSend(ids, result);
    if (result.ok) setStatus('ok', `코멘트 전송 완료: ${result.accepted}건`);
    else setStatus('error', `코멘트 전송 실패 (포트 ${port}): ${result.error}`);
  };

  /** 서버 처리 상태 조회(`GET /status`, FR-9·FR-10). 실패해도 예외를 던지지 않는다. */
  const fetchStatus = async (): Promise<StatusResult> => {
    if (disposed) return { ok: false, error: '패널이 닫혔습니다' };
    const port = readPort();
    if (port === null) return { ok: false, error: '잘못된 포트입니다' };
    const message: ContentToWorkerStatusMessage = { type: 'domirror:status', port };
    try {
      const response = (await chrome.runtime.sendMessage(message)) as StatusResult | undefined;
      return response ?? { ok: false, error: '익스텐션 응답이 없습니다' };
    } catch (error) {
      return { ok: false, error: errorMessage(error) };
    }
  };

  const onExplodedClick = (): void => handlers.onToggleExploded();
  const setExplodedActive = (active: boolean): void => {
    if (disposed) return;
    explodedButton.setAttribute('aria-pressed', active ? 'true' : 'false');
  };

  const setActiveTab = (tab: 'props' | 'tree'): void => {
    if (disposed) return;
    const isTree = tab === 'tree' && !treeTabBtn.disabled;
    propsTabBtn.setAttribute('aria-selected', isTree ? 'false' : 'true');
    treeTabBtn.setAttribute('aria-selected', isTree ? 'true' : 'false');
    propsBody.hidden = isTree;
    treeSlot.hidden = !isTree;
  };

  const setTreeTabEnabled = (enabled: boolean, reason?: string): void => {
    if (disposed) return;
    treeTabBtn.disabled = !enabled;
    treeTabBtn.title = enabled ? '' : (reason ?? 'React 페이지에서만 사용할 수 있습니다');
    if (!enabled) setActiveTab('props');
  };

  const onPropsTabClick = (): void => setActiveTab('props');
  const onTreeTabClick = (): void => {
    if (!treeTabBtn.disabled) setActiveTab('tree');
  };
  const setProjectRoot = (value: string): void => {
    if (disposed) return;
    rootInput.value = value;
  };
  const onRootInputChange = (): void => handlers.onRootChange(rootInput.value);

  rootInput.addEventListener('change', onRootInputChange);
  portInput.addEventListener('change', onPortChange);
  sendButton.addEventListener('click', onSendClick);
  verifyButton.addEventListener('click', onVerifyClick);
  copySelectionButton.addEventListener('click', onCopySelectionClick);
  copyChangesButton.addEventListener('click', onCopyChangesClick);
  explodedButton.addEventListener('click', onExplodedClick);
  propsTabBtn.addEventListener('click', onPropsTabClick);
  treeTabBtn.addEventListener('click', onTreeTabClick);

  return {
    host,
    shadow,
    locationSlot,
    propsInspectorSlot,
    editorSlot,
    commentsSlot,
    changesSlot,
    verifySlot,
    measureSlot,
    treeSlot,
    setStatus,
    refreshVerify: syncVerify,
    refreshCopy: syncCopy,
    sendComments,
    fetchStatus,
    setExplodedActive,
    setTreeTabEnabled,
    setActiveTab,
    setProjectRoot,
    dispose() {
      disposed = true;
      rootInput.removeEventListener('change', onRootInputChange);
      portInput.removeEventListener('change', onPortChange);
      sendButton.removeEventListener('click', onSendClick);
      verifyButton.removeEventListener('click', onVerifyClick);
      copySelectionButton.removeEventListener('click', onCopySelectionClick);
      copyChangesButton.removeEventListener('click', onCopyChangesClick);
      explodedButton.removeEventListener('click', onExplodedClick);
      propsTabBtn.removeEventListener('click', onPropsTabClick);
      treeTabBtn.removeEventListener('click', onTreeTabClick);
      host.remove();
    },
  };
}

/** 비보안 출처(http 스테이징 등)에서는 `crypto.randomUUID`가 없으므로 난수 바이트로 대체한다. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function isStyled(el: Element): el is HTMLElement | SVGElement {
  return el instanceof HTMLElement || el instanceof SVGElement;
}

/** 활성화 1회분의 편집 상태: 선택 요소, 변경 내역, 적용 이력. */
class EditSession {
  readonly #panel: Panel;
  readonly #highlight: SelectionHighlight;
  /** 의사 상태 강제 미리보기·상태별 편집 오버라이드 컨트롤러(INT-024). */
  readonly #pseudo = new PseudoStateController();
  /** 현재 활성 의사 상태의 속성별 작성값 맵(INT-024 FR-5). */
  #pseudoAuthored: Map<string, string> | null = null;
  #pseudoSnapshot: PseudoStyleSnapshot | null = null;
  /** 적용 이력·전송 중 잠금과 내역 조정(FR-6~9). */
  readonly #tracker = new EditTracker({
    setEdit: (el, state, prop, value) => this.#pseudo.setEdit(el as unknown as Element, state, prop, value),
    removeEdit: (el, state, prop) => this.#pseudo.removeEdit(el as unknown as Element, state, prop),
    clearEdits: () => this.#pseudo.clearEdits(),
    setEditsSuspended: (suspended) => this.#pseudo.setEditsSuspended(suspended),
  });
  /** 텍스트·요소 삭제 미리보기·전송 중 잠금과 내역 조정(INT-019). */
  readonly #contentTracker = new ContentEditTracker();
  readonly #origin = location.origin;
  readonly #sync: ChangeSync;
  readonly #contentSync: ChangeSync<LocalContentChange>;
  /** 편집한 요소가 HMR 등으로 교체되는지 감시한다(E-6). 패널 Shadow 내부는 관찰되지 않는다. */
  readonly #observer = new MutationObserver(() => this.#checkDetached());
  /** 코멘트 입력 폼(1회 마운트, FR-1). */
  readonly #commentForm: CommentFormControl;
  /** 화면 위 코멘트 핀(FR-6). */
  readonly #pins: CommentPins;
  /** 목록 영역. 핀은 패널 Shadow root에 그린다. */
  readonly #commentList: HTMLElement;
  /** 작성 시 선택한 요소 참조(id별). 새로고침 후에는 없으므로 소스 위치로 폴백한다(E-2). */
  readonly #commentAnchors = new Map<string, Element>();
  #comments: LocalComment[] = [];
  /** 저장을 순서대로 실행한다(전송 시작·끝 상태가 연달아 저장된다). */
  #saveQueue: Promise<void> = Promise.resolve();
  #selected: Element | null = null;
  /** 다중 선택 집합(INT-021). `#selected`는 항상 `#multi.anchor`와 일치한다. */
  #multi: MultiSelection<Element> = emptySelection();
  /** 다중 선택 상한 초과 안내 문구(패널 위치 영역에 표시). */
  #multiNotice: string | undefined = undefined;
  /** 플러그인 위치가 없는 요소의 런타임 정보(FR-2). 플러그인 위치가 있으면 항상 null(FR-6). */
  #runtime: RuntimeBridgeResult | null = null;
  /** `#runtime`을 얻은 요소. 선택이 바뀌면 무효다. */
  #runtimeEl: Element | null = null;
  /** 변경 항목(changeKey)별 props 요약. props는 메모리에만 둔다 — chrome.storage·전송 금지(NFR-4). */
  #changeProps = new Map<string, string>();
  /** 선택마다 증가한다. 늦게 도착한 브리지 응답을 버리는 데 쓴다(NFR-4). */
  #runtimeSeq = 0;
  /** 런타임 정보를 기다리는 동안 중복 제출을 막는다. */
  #submittingComment = false;
  #log: LocalChange[] = [];
  #contentLog: LocalContentChange[] = [];
  /** 원본↔변경 일괄 토글 상태(true면 원본 보기 중, INT-025). */
  #previewSuspended = false;
  /** 마지막 반영 확인 결과. 다음 반영 확인·전송·끄기 때까지 유지한다(FR-5). */
  #verify: VerifyItem[] = [];
  readonly #onRuntimeSynced?: (el: Element) => void;
  /** 중첩 Props 인스펙터 UI(INT-016). */
  readonly #propsInspector: PropsInspector;
  /** 실시간 Props 폴링 컨트롤러(INT-016). */
  readonly #livePoll: LivePollController;
  readonly #onVisibilityChange = (): void => {
    if (!this.#disposed && !document.hidden && this.#livePoll.isRunning()) void this.#refreshPropsOnly();
  };
  /** 이 탭 세션에서 보낸 스타일·콘텐츠 변경 id 집합(메모리 전용, FR-10·FR-11). */
  #sentChangeIds = new Set<string>();
  /** 서버 `/status`에서 집계한 보낸 변경 상태 요약(FR-11). */
  #sentStatusSummary: SentStatusSummary | null = null;
  /** 서버 상태 5초 폴링 타이머(FR-10). */
  #statusPollTimer: ReturnType<typeof setInterval> | null = null;
  #statusPollInFlight = false;
  /** origin별 사용자 설정 프로젝트 루트(INT-017 FR-6). */
  #root: string | null = null;
  #rootEdited = false;
  readonly #rootReady: Promise<string | null>;
  #disposed = false;

  constructor(panel: Panel, options: { onRuntimeSynced?: (el: Element) => void } = {}) {
    this.#panel = panel;
    this.#onRuntimeSynced = options.onRuntimeSynced;
    this.#highlight = createSelectionHighlight(panel.shadow);
    this.#propsInspector = createPropsInspector(panel.propsInspectorSlot, {
      onRefresh: () => void this.#refreshPropsOnly(),
      onToggleLive: (enabled) => this.#toggleLiveProps(enabled),
    });
    this.#livePoll = createLivePollController({
      onTick: () => this.#refreshPropsOnly(),
      shouldStop: () => this.#disposed || !this.#selected || !this.#selected.isConnected,
      shouldPause: () => document.hidden,
      onStop: () => this.#renderPropsInspector(),
    });
    document.addEventListener('visibilitychange', this.#onVisibilityChange);
    const origin = this.#origin;
    this.#sync = new ChangeSync(
      { load: () => loadEntries<unknown>(origin), save: (entries) => saveEntries(origin, entries) },
      () => this.#log,
    );
    this.#contentSync = new ChangeSync<LocalContentChange>(
      { load: () => loadContentEntries<unknown>(origin), save: (entries) => saveContentEntries(origin, entries) },
      () => this.#contentLog,
    );
    this.#observer.observe(document.documentElement, { childList: true, subtree: true });
    this.#renderChanges();

    // 코멘트 UI는 1회 마운트하고, 이후에는 상태만 갱신한다(초안·커서 유지).
    const box = document.createElement('div');
    box.className = 'comment-box';
    const formHost = document.createElement('div');
    this.#commentList = document.createElement('div');
    box.append(formHost, this.#commentList);
    panel.commentsSlot.replaceChildren(box);
    this.#commentForm = createCommentForm(formHost, { onSubmit: (body) => this.#submitComment(body) });
    this.#pins = createCommentPins(panel.shadow, {
      onElementChange: () => this.#renderComments(),
      onPageChange: () => this.#renderComments(),
    });
    this.#renderCommentForm();

    // origin별 프로젝트 루트 설정을 먼저 불러오고, 실패해도 null로 진행해 코멘트·변경 복원을 막지 않는다(INT-017 FR-6).
    this.#rootReady = loadRoot(origin)
      .then((root) => {
        if (this.#disposed || this.#rootEdited) return this.#root;
        this.#root = root;
        this.#panel.setProjectRoot(root ?? '');
        return root;
      })
      .catch((error: unknown) => {
        this.#panel.setStatus('error', `프로젝트 루트 설정을 불러오지 못했습니다: ${errorMessage(error)}`);
        return this.#root;
      });

    // Q1=A: origin별 로컬 보관분을 복원한다. 손상 항목은 normalizeLoaded가 버린다.
    this.#rootReady
      .then((root) => loadComments<unknown>(origin).then((entries) => ({ entries, root })))
      .then(({ entries, root }) => {
        if (this.#disposed) return;
        // 불러오기 전에 이미 작성한 코멘트가 우선한다(같은 id는 현재 것만 남긴다).
        const currentIds = new Set(this.#comments.map((c) => c.id));
        this.#comments = [...normalizeLoaded(entries, root).filter((c) => !currentIds.has(c.id)), ...this.#comments];
        this.#renderComments();
        this.#renderCommentForm();
        void this.#pollStatusOnce();
      })
      .catch((error: unknown) => this.#panel.setStatus('error', `코멘트를 불러오지 못했습니다: ${errorMessage(error)}`));

    this.#rootReady
      .then((root) => loadEntries<unknown>(origin).then((entries) => ({ entries, root })))
      .then(({ entries, root }) => {
        if (this.#disposed) return;
        // 불러오기 전에 이미 편집한 항목이 우선하고, 합친 결과를 다시 저장한다.
        const { log, dirty, removed } = mergeLoaded(restoreStale(entries, root), this.#log);
        this.#setLog(log, { dirty, removed });
      })
      .catch((error: unknown) => this.#panel.setStatus('error', `변경 내역을 불러오지 못했습니다: ${errorMessage(error)}`));

    this.#rootReady
      .then((root) => loadContentEntries<unknown>(origin).then((entries) => ({ entries, root })))
      .then(({ entries, root }) => {
        if (this.#disposed) return;
        const { log, dirty, removed } = mergeLoadedContent(restoreStaleContent(entries, root), this.#contentLog);
        this.#setContentLog(log, { dirty, removed });
      })
      .catch((error: unknown) =>
        this.#panel.setStatus('error', `텍스트·삭제 변경 내역을 불러오지 못했습니다: ${errorMessage(error)}`),
      );
  }

  onRootChange(raw: string): void {
    this.#rootEdited = true;
    const normalized = normalizeRoot(raw);
    this.#root = normalized;
    this.#panel.setProjectRoot(normalized ?? '');
    saveRoot(this.#origin, normalized).catch((error: unknown) =>
      this.#panel.setStatus('error', `프로젝트 루트를 저장하지 못했습니다: ${errorMessage(error)}`),
    );
  }

  async resolveProjectRoot(): Promise<string | null> {
    await this.#rootReady;
    return this.#root;
  }

  selectedElement(): Element | null {
    return this.#selected;
  }

  select(el: Element): void {
    this.#clearPseudo();
    this.#selected = el;
    this.#multi = singleSelection(el);
    this.#multiNotice = undefined;
    this.#highlight.set(el);
    this.#livePoll.stop();
    this.#resetRuntime();
    this.#renderSelection();
    this.#renderPropsInspector(true);
    this.#renderEditor();
    this.#renderCommentForm();
    this.#panel.refreshCopy();
    // 플러그인 위치 유무와 관계없이 브리지에 1회 묻는다(INT-012 FR-1·D-03). 플러그인 위치가 있으면 props·instanceCount만 쓴다.
    void this.#loadRuntime(el, this.#runtimeSeq, { syncTree: true });
  }

  blocked(reason: BlockedReason): void {
    // <html>/<body> 클릭은 기존 선택을 유지하고 안내만 한다(INT-013 E-8).
    if (reason === 'root-element' && this.#selected) {
      this.#panel.setStatus('info', blockedMessage(reason));
      return;
    }
    this.#clearPseudo();
    this.#selected = null;
    this.#multi = emptySelection();
    this.#multiNotice = undefined;
    this.#highlight.set(null);
    this.#livePoll.stop();
    this.#resetRuntime();
    renderLocation(this.#panel.locationSlot, { kind: 'blocked', reason });
    this.#renderPropsInspector(true);
    this.#renderEditor();
    this.#renderCommentForm();
    this.#panel.refreshCopy();
  }

  /** 수식키(Shift/Cmd/Ctrl)+클릭 다중 선택 토글(INT-021 FR-1·FR-2·FR-4). */
  toggle(el: Element): void {
    const prevAnchor = this.#selected;
    const cleaned = pruneSelection(this.#multi, (item) => item.isConnected);
    const result = toggleSelection(cleaned, el, MAX_MULTI_SELECT);
    if (result.kind === 'limit') {
      this.#multi = result.selection;
      this.#multiNotice = `최대 ${MAX_MULTI_SELECT}개까지 선택할 수 있습니다.`;
      this.#panel.setStatus('info', this.#multiNotice);
      this.#highlight.setMany(this.#multi.items, this.#multi.anchor);
      this.#renderSelection();
      return;
    }
    this.#multi = result.selection;
    this.#multiNotice = undefined;
    this.#syncMultiChange(prevAnchor);
  }

  /** 기준 요소와 같은 종류의 요소를 문서에서 모두 선택한다(INT-021 FR-3·FR-4·E-9). */
  selectMatching(): void {
    const anchor = this.#selected;
    if (!anchor || !anchor.isConnected) {
      this.#panel.setStatus('error', '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.');
      return;
    }
    const sourceAttr = anchor.getAttribute(DOMIRROR_ATTR);
    const anchorClasses = Array.from(anchor.classList);
    if (!canSelectMatching(anchorClasses, sourceAttr)) {
      this.#panel.setStatus('info', '소스 위치나 클래스가 없는 요소에서는 같은 요소 모두 선택을 사용할 수 없습니다.');
      return;
    }
    const trimmedSource = sourceAttr?.trim() ?? '';
    let candidates: Element[];
    if (trimmedSource) {
      candidates = Array.from(document.querySelectorAll(sameSourceSelector(trimmedSource)));
    } else {
      const key = matchKey(anchor.tagName, anchorClasses, null);
      candidates = Array.from(document.querySelectorAll(anchor.tagName)).filter(
        (el) => matchKey(el.tagName, Array.from(el.classList), el.getAttribute(DOMIRROR_ATTR)) === key,
      );
    }
    const filtered = candidates.filter(
      (el) => el.isConnected && !this.#panel.host.contains(el) && elementBlockedReason(el, document) === null,
    );
    const { selection, total } = replaceSelection(anchor, filtered, MAX_MULTI_SELECT);
    this.#multi = selection;
    const cleared = selection.items.length > 1 && this.#clearPseudo();
    if (total > MAX_MULTI_SELECT) {
      this.#multiNotice = `${total}개 중 ${MAX_MULTI_SELECT}개 선택`;
      this.#panel.setStatus('info', `${this.#multiNotice} (최대 ${MAX_MULTI_SELECT}개)`);
    } else {
      this.#multiNotice = undefined;
      this.#panel.setStatus('info', `같은 요소 ${selection.items.length}개 선택됨`);
    }
    this.#highlight.setMany(this.#multi.items, this.#multi.anchor);
    this.#renderSelection();
    if (cleared) this.#renderEditor();
  }

  /** 다중 선택 집합을 모두 비운다(INT-021 FR-7). */
  clearMulti(): void {
    const prevAnchor = this.#selected;
    this.#multi = emptySelection();
    this.#multiNotice = undefined;
    this.#syncMultiChange(prevAnchor);
  }

  /** `#multi` 변경 후 `#selected`·강조·패널 UI를 동기화한다. */
  #syncMultiChange(prevAnchor: Element | null): void {
    const nextAnchor = this.#multi.anchor;
    const cleared =
      (!nextAnchor || nextAnchor !== prevAnchor || this.#multi.items.length > 1) && this.#clearPseudo();
    this.#selected = nextAnchor;
    this.#highlight.setMany(this.#multi.items, nextAnchor);
    if (!nextAnchor) {
      this.#livePoll.stop();
      this.#resetRuntime();
      renderLocation(this.#panel.locationSlot, { kind: 'idle' });
      this.#renderPropsInspector(true);
      this.#renderEditor();
      this.#renderCommentForm();
      this.#panel.refreshCopy();
      return;
    }
    if (nextAnchor !== prevAnchor) {
      this.#livePoll.stop();
      this.#resetRuntime();
      this.#renderSelection();
      this.#renderPropsInspector(true);
      this.#renderEditor();
      this.#renderCommentForm();
      this.#panel.refreshCopy();
      void this.#loadRuntime(nextAnchor, this.#runtimeSeq, { syncTree: true });
      return;
    }
    this.#renderSelection();
    if (cleared) this.#renderEditor();
  }

  /** 선택이 바뀌면 이전 런타임 정보와 진행 중 요청을 무효화한다. */
  #resetRuntime(): void {
    this.#runtime = null;
    this.#runtimeEl = null;
    this.#runtimeSeq += 1;
  }

  /** main world 브리지에 런타임 정보를 묻고, 응답이 현재 선택과 맞을 때만 반영한다(FR-1·FR-2). */
  async #loadRuntime(el: Element, seq: number, options: { syncTree: boolean } = { syncTree: true }): Promise<void> {
    const [raw] = await Promise.all([requestRuntimeInfo(el), this.#rootReady]);
    if (this.#disposed || seq !== this.#runtimeSeq || this.#selected !== el) return;
    const runtime = raw ? normalizeRuntimeResult(raw, this.#root) : null;
    this.#runtime = runtime;
    this.#runtimeEl = runtime ? el : null;
    this.#renderSelection();
    this.#renderPropsInspector();
    this.#renderCommentForm();
    // 요소 최초 선택 시에만 `BRIDGE_MARKER_ATTR` 제거 직후 트리 동기화를 실행한다(INT-015·INT-016).
    if (options.syncTree) this.#onRuntimeSynced?.(el);
  }

  /** 수동 새로고침 및 실시간 폴링 틱: 컴포넌트 트리 재조회 없이 선택 요소의 props만 갱신한다(INT-016). */
  async #refreshPropsOnly(): Promise<void> {
    const el = this.#selected;
    if (this.#disposed || !el) return;
    if (!el.isConnected) {
      this.#livePoll.stop();
      this.#renderPropsInspector();
      return;
    }
    this.#runtimeSeq += 1;
    await this.#loadRuntime(el, this.#runtimeSeq, { syncTree: false });
  }

  #toggleLiveProps(enabled: boolean): void {
    if (enabled) this.#livePoll.start();
    else this.#livePoll.stop();
    this.#renderPropsInspector();
  }

  #renderPropsInspector(resetExpanded = false): void {
    const el = this.#selected;
    const tree = el && this.#runtimeEl === el ? this.#runtime?.propsTree : undefined;
    this.#propsInspector.update({
      visible: tree !== undefined,
      tree,
      live: this.#livePoll.isRunning(),
      resetExpanded,
    });
  }

  /** 제출 시점에 런타임 정보가 아직 없으면 한 번 더 묻는다(300ms 타임아웃, FR-1). */
  async #ensureRuntime(el: Element): Promise<RuntimeBridgeResult | null> {
    if (locate(el) !== null) return null;
    if (this.#runtimeEl === el && this.#runtime) return this.#runtime;
    this.#runtimeSeq += 1;
    await this.#loadRuntime(el, this.#runtimeSeq, { syncTree: false });
    return this.#runtimeEl === el ? this.#runtime : null;
  }

  /** 현재 선택의 위치 표시를 다시 그린다(플러그인 위치 → 런타임 순, FR-6·FR-7). */
  #renderSelection(): void {
    const el = this.#selected;
    if (!el) return;
    const located = locate(el);
    const component = locateComponent(el);
    const sameSource = located ? countSameSource(formatSourceLocation(located.location)) : 0;
    const hasPropsTree = this.#runtimeEl === el && this.#runtime?.propsTree !== undefined;
    const multi = {
      count: this.#multi.items.length,
      canSelectMatching: canSelectMatching(Array.from(el.classList), el.getAttribute(DOMIRROR_ATTR)),
      ...(this.#multiNotice !== undefined ? { notice: this.#multiNotice } : {}),
    };
    const activePseudo = this.#pseudo.getActive();
    const isMulti = this.#multi.items.length > 1;
    const pseudoActive = !isMulti && activePseudo && activePseudo.element === el ? activePseudo : null;
    const pseudo = {
      active: pseudoActive ? pseudoActive.state : null,
      disabled: isMulti,
      ...(isMulti ? { disabledReason: '의사 상태 강제는 단일 요소 선택에서만 지원됩니다.' } : {}),
      ...(pseudoActive
        ? {
            inaccessibleSheets: pseudoActive.inaccessibleSheets,
            matchedRuleCount: pseudoActive.matchedRuleCount,
          }
        : {}),
    };
    renderLocation(
      this.#panel.locationSlot,
      {
        kind: 'selected',
        hint: selectorHint(el),
        located,
        sameSource,
        component,
        runtime: located ? null : this.#runtime,
        hasPropsTree,
        ...this.#runtimeExtras(el),
        multi,
        pseudo,
      },
      {
        onSelectMatching: () => this.selectMatching(),
        onClearMulti: () => this.clearMulti(),
        onTogglePseudo: (state) => this.#togglePseudo(state),
      },
    );
  }

  /** 의사 상태 강제 토글(INT-024 FR-1·FR-3·FR-5·E-4). */
  #togglePseudo(state: PseudoState): void {
    const el = this.#selected;
    if (!el || !el.isConnected || this.#multi.items.length > 1) return;
    const current = this.#pseudo.getActive();
    if (current && current.element === el && current.state === state) {
      this.#clearPseudo();
      this.#renderSelection();
      this.#renderEditor();
      return;
    }
    this.#clearPseudo();
    if (isStyled(el)) this.#tracker.suspendBaseInline(el);
    const snapshot = readPseudoStyles(
      el,
      state,
      EDITABLE_PROPERTIES.map((p) => p.name),
    );
    this.#pseudo.activate(el, state, snapshot);
    this.#pseudoAuthored = snapshot.authored;
    this.#pseudoSnapshot = snapshot;
    this.#renderSelection();
    this.#renderEditor();
  }

  /** 활성 의사 상태를 해제하고 유예했던 기본 인라인 편집값을 복원한다(INT-024 FR-7·E-4). */
  #clearPseudo(): boolean {
    const active = this.#pseudo.getActive();
    if (!active) {
      this.#pseudoAuthored = null;
      this.#pseudoSnapshot = null;
      return false;
    }
    this.#pseudo.deactivate();
    this.#pseudoAuthored = null;
    this.#pseudoSnapshot = null;
    if (isStyled(active.element)) this.#tracker.resumeBaseInline(active.element);
    return true;
  }

  /** 현재 선택에 유효한 런타임 정보(없으면 null). */
  #runtimeInfo(el: Element | null): RuntimeBridgeResult['info'] {
    if (!el || this.#runtimeEl !== el) return null;
    // 선택 후 data-domirror가 붙은 경우에도 플러그인 경로 출력을 바꾸지 않는다(D-S4).
    if (locate(el) !== null) return null;
    return this.#runtime?.info ?? null;
  }

  /** 현재 선택에 유효한 props·인스턴스 수. 플러그인 위치 여부와 무관하게 브리지 값을 쓴다(INT-012 FR-1·FR-6). */
  #runtimeExtras(el: Element | null): RuntimeExtras {
    if (!el || this.#runtimeEl !== el || !this.#runtime) return {};
    const { props, instanceCount } = this.#runtime;
    const extras: RuntimeExtras = {};
    if (props !== undefined) extras.props = props;
    if (instanceCount !== undefined) extras.instanceCount = instanceCount;
    return extras;
  }

  /** 플러그인 위치 없이 런타임 위치만으로 코멘트를 남길 수 있는지(FR-8). */
  #runtimeHasSource(): boolean {
    return runtimeSourceRefOf(this.#runtimeEl === this.#selected ? this.#runtime : null) !== null;
  }

  get #isSending(): boolean {
    return this.#tracker.sending || this.#contentTracker.sending;
  }

  /** 선택 요소의 소스 위치·런타임 컴포넌트·폴백 출처를 공통 해석한다(FR-14·NFR-6). */
  #resolveChangeSource(el: Element): {
    source: StyleChangeInput['source'] | null;
    component: RuntimeBridgeResult['info'];
    fallbackFrom?: string;
  } {
    const located = locate(el);
    const component = this.#runtimeInfo(el);
    const activeRuntime = this.#runtimeEl === el ? this.#runtime : null;
    // 플러그인 위치가 없으면 이미 받은 런타임 위치로 채운다(대기 없음, INT-013 FR-5). 결과 미도착이면 null(현행).
    const runtime = located === null ? activeRuntime : null;
    const rawSource: StyleChangeInput['source'] | null = located
      ? {
          ...located.location,
          inherited: located.inherited,
          protected: located.protected,
          ...(located.inherited && activeRuntime?.origin === 'node_modules'
            ? {
                origin: activeRuntime.origin,
                ...(activeRuntime.externalPackage !== undefined
                  ? { externalPackage: activeRuntime.externalPackage }
                  : {}),
              }
            : {}),
        }
      : runtimeChangeSource(runtime);
    const source = rawSource ? { ...rawSource, file: toProjectPath(rawSource.file, this.#root) } : null;
    const fallbackFrom = component && runtime?.fallbackFrom ? runtime.fallbackFrom : undefined;
    return { source, component, ...(fallbackFrom ? { fallbackFrom } : {}) };
  }

  collect(): {
    changes: StyleChangeInput[];
    contentChanges: ContentChangeInput[];
    captureTargets: CaptureTarget[];
    excluded: number;
  } {
    const wasSuspended = this.#previewSuspended;
    this.#resumePreviewIfNeeded();
    const changes = this.#tracker.beginSend(this.#log);
    const contentChanges = this.#contentTracker.beginSend(this.#contentLog);
    const captureTargets: CaptureTarget[] = [];
    for (const c of changes) {
      const rect = firstVisibleCaptureRect(this.#tracker.elementsFor(changeKey(c)));
      if (rect) captureTargets.push({ targetType: 'change', targetId: c.id, rect, url: c.pageUrl });
    }
    for (const cc of contentChanges) {
      const rect = firstVisibleCaptureRect(this.#contentTracker.elementsFor(contentChangeKey(cc)));
      if (rect) captureTargets.push({ targetType: 'content_change', targetId: cc.id, rect, url: cc.pageUrl });
    }
    // 보낼 항목이 있으면 tracker가 잠근다. 편집 필드·되돌리기 버튼을 비활성 상태로 다시 그린다.
    if (this.#isSending) this.#renderControls();
    else if (wasSuspended) this.#renderChanges();
    const excluded = this.#log.length - changes.length + (this.#contentLog.length - contentChanges.length);
    return { changes, contentChanges, captureTargets, excluded };
  }

  /**
   * 선택 요소 복사 입력(FR-3·INT-013 FR-12). 변경 내역 유무와 무관하게 선택 요소의 위치 정보이고,
   * 선택이 없으면 null이다. 선택 요소의 연결 여부는 따로 보지 않는다(E-6).
   */
  selectionPromptInput(): PromptInput | null {
    const el = this.#selected;
    if (!el) return null;
    const component = this.#runtimeInfo(el);
    // 플러그인 위치가 있으면 런타임 정보를 쓰지 않으므로 폴백 출처도 없다(NFR-1).
    const fallbackFrom = component ? this.#runtime?.fallbackFrom : undefined;
    return {
      kind: 'selection',
      selection: {
        hint: selectorHint(el),
        located: locate(el),
        pageUrl: location.href,
        component,
        ...this.#runtimeExtras(el),
        ...(fallbackFrom ? { fallbackFrom } : {}),
      },
    };
  }

  /** 변경 내역 복사 입력(FR-2·INT-013 FR-12). 내역 전체(위치 없는 항목 포함)이고, 내역이 없으면 null이다. */
  changesPromptInput(): PromptInput | null {
    return changesPromptInput(this.#log, this.#changeProps, this.#contentLog);
  }

  /** 복사 버튼 활성 조건(INT-013 FR-12). */
  copyState(): { selection: boolean; changes: boolean } {
    return { selection: this.#selected !== null, changes: this.#log.length > 0 || this.#contentLog.length > 0 };
  }

  /** 전송 성공 정산: 보낸 항목을 내역에서 뺀다. 잠금은 onSendEnd가 푼다. */
  onSent(sent: StyleChangeInput[], sentContent: ContentChangeInput[] = []): void {
    if (sent.length > 0) {
      // 새로 보낸 항목이 있으면 이전 반영 확인 결과는 의미가 없다(FR-5).
      this.#verify = [];
      this.#setLog(this.#tracker.endSend(this.#log, sent));
      this.#renderVerify();
      this.#panel.refreshVerify();
    }
    if (sentContent.length > 0) {
      this.#setContentLog(this.#contentTracker.endSend(this.#contentLog, sentContent));
    }
    if (sent.length > 0 || sentContent.length > 0) {
      let added = 0;
      for (const item of sent) {
        if (!this.#sentChangeIds.has(item.id)) added += 1;
        this.#sentChangeIds.add(item.id);
      }
      for (const item of sentContent) {
        if (!this.#sentChangeIds.has(item.id)) added += 1;
        this.#sentChangeIds.add(item.id);
      }
      if (added > 0 || this.#sentStatusSummary === null) {
        const prev = this.#sentStatusSummary;
        this.#sentStatusSummary = {
          pending: (prev?.pending ?? 0) + (added > 0 ? added : sent.length + sentContent.length),
          inProgress: prev?.inProgress ?? 0,
          applied: prev?.applied ?? 0,
        };
      }
      this.#renderChanges();
      void this.#pollStatusOnce();
    }
  }

  /** 반영 확인(FR-3·FR-4). 전송 중이면 null이고 상태를 바꾸지 않는다(E-1). */
  verifySent(read: ReadComputed): VerifyItem[] | null {
    const items = this.#tracker.verifySent(read);
    if (!items) return null;
    this.#verify = items;
    this.#renderVerify();
    this.#panel.refreshVerify();
    return items;
  }

  /** 반영 확인 버튼 활성 조건: 전송 기록 1건 이상 && 전송 중 아님(FR-2). */
  canVerify(): boolean {
    return this.#tracker.sentCount > 0 && !this.#isSending;
  }

  /** 응답 처리 끝: 잠금을 풀고 다시 그린다. */
  onSendEnd(): void {
    this.#tracker.finishSend();
    this.#contentTracker.finishSend();
    if (this.#disposed) return;
    this.#renderControls();
  }

  /** 코멘트 전송 시작: 보낼 본문과 캡처 대상을 돌려주고 상태를 `sending`으로 바꾼다(FR-3·INT-023 FR-1). */
  beginCommentSend(ids: readonly string[]): { comments: ScreenCommentInput[]; captureTargets: CaptureTarget[] } {
    const { list, payload } = beginCommentSend(this.#comments, ids);
    if (payload.length > 0) this.#setComments(list);
    const captureTargets: CaptureTarget[] = [];
    for (const c of payload) {
      const anchor = this.#commentAnchors.get(c.id);
      const targetEl = anchor && anchor.isConnected ? anchor : resolveCommentTarget(c);
      if (!targetEl) continue;
      const rect = firstVisibleCaptureRect([targetEl]);
      if (rect) captureTargets.push({ targetType: 'comment', targetId: c.id, rect, url: c.pageUrl });
    }
    return { comments: payload, captureTargets };
  }

  /** 코멘트 전송 결과 반영(성공 `sent`·실패 `failed` + 재전송 버튼, E-5). */
  finishCommentSend(ids: readonly string[], result: SendResult): void {
    if (this.#disposed) return;
    this.#setComments(finishCommentSend(this.#comments, ids, result));
    if (result.ok) void this.#pollStatusOnce();
  }

  dispose(): void {
    this.#disposed = true;
    this.#stopStatusPoll();
    this.#sentChangeIds.clear();
    this.#sentStatusSummary = null;
    this.#livePoll.dispose();
    this.#propsInspector.dispose();
    document.removeEventListener('visibilitychange', this.#onVisibilityChange);
    cancelRuntimeInfoRequest();
    this.#observer.disconnect();
    this.#highlight.dispose();
    this.#pins.dispose();
    this.#commentAnchors.clear();
    this.#verify = [];
    // 페이지 표시는 원복하고 내역은 저장소에 남긴다(NFR-3·E-6). 전송 기록도 함께 비운다(FR-6).
    // E-7: 삭제 숨김을 먼저 원복한 뒤 CSS 인라인을 원복해야 원본 display가 보장된다.
    this.#previewSuspended = false;
    this.#pseudo.dispose();
    this.#pseudoAuthored = null;
    this.#pseudoSnapshot = null;
    this.#contentTracker.restoreAll();
    this.#tracker.restoreAll();
  }

  #edit(property: string, raw: string): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 편집할 수 없습니다. 응답 후 다시 입력하세요.');
      this.#renderEditor();
      return;
    }
    const prevAnchor = this.#selected;
    const pruned = pruneSelection(this.#multi, (item) => item.isConnected);
    if (pruned !== this.#multi) {
      this.#multi = pruned;
      this.#multiNotice = undefined;
      this.#syncMultiChange(prevAnchor);
    }
    if (this.#multi.items.length === 0) {
      if (prevAnchor) {
        this.#panel.setStatus('error', '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.');
      }
      return;
    }
    const value = raw.trim();
    if (!value || !CSS.supports(property, value)) {
      this.#panel.setStatus('error', `올바르지 않은 값: ${property}: ${value || '(빈 값)'}`);
      this.#renderEditor();
      return;
    }
    const targets = this.#multi.items.filter((item): item is HTMLElement | SVGElement => item.isConnected && isStyled(item));
    if (targets.length === 0) {
      this.#panel.setStatus('error', '이 요소는 스타일을 편집할 수 없습니다.');
      return;
    }
    this.#resumePreviewIfNeeded();
    const tokenName = parseTokenRef(value);
    const viewport = currentViewport(window.innerWidth);
    const activePseudo = this.#pseudo.getActive();
    const pseudoState =
      activePseudo && targets.length === 1 && activePseudo.element === targets[0] ? activePseudo.state : undefined;
    let next = this.#log;
    for (const target of targets) {
      const token =
        tokenName !== null
          ? { name: tokenName, value: getComputedStyle(target).getPropertyValue(tokenName).trim().slice(0, TOKEN_VALUE_MAX) }
          : undefined;
      const { source, component, fallbackFrom } = this.#resolveChangeSource(target);
      const extras = this.#runtimeExtras(target);
      const styleProps = this.#runtimeEl === target ? this.#runtime?.styleProps : undefined;
      // E-7: 삭제 숨김(`display: none !important`)이 적용된 요소의 display 편집 시
      // readBefore·AppliedStyles가 실제 원본을 기록하도록 일시 해제한 뒤 편집 직후 숨김을 재적용한다.
      const suspendedRemove = property === 'display' && this.#contentTracker.suspendRemove(target as ContentElement);
      let change: LocalChange;
      try {
        let before: LocalChange['before'];
        let cssContext: CssLayerContext | undefined;
        if (pseudoState !== undefined) {
          const pseudoWinner = this.#pseudoSnapshot?.winners?.get(property);
          if (pseudoWinner) {
            const docLayers = this.#pseudoSnapshot?.documentLayers ?? [];
            const winnerUnlayered = pseudoWinner.unlayered ?? pseudoWinner.layerRank === undefined;
            const winnerLayer = !winnerUnlayered ? (pseudoWinner.layerName ?? null) : null;
            before = {
              authored: pseudoWinner.value,
              computed: getComputedStyle(target).getPropertyValue(property).trim(),
              layer: winnerLayer,
              unlayered: winnerUnlayered,
              ...(pseudoWinner.important ? { important: true } : {}),
            };
            if (docLayers.length > 0 || !winnerUnlayered) {
              cssContext = {
                documentLayers: [...docLayers],
                winningLayer: winnerLayer,
                winningUnlayered: winnerUnlayered,
                ...(pseudoWinner.important ? { winningImportant: true } : {}),
              };
            }
          } else {
            const base = readBeforeWithContext(target, property);
            before = base.before;
            cssContext = base.cssContext;
          }
        } else {
          const base = readBeforeWithContext(target, property);
          before = base.before;
          cssContext = base.cssContext;
        }
        change = {
          id: newId(),
          source,
          /** 프롬프트에만 쓰는 로컬 전용 값이다(전송 시 `sendable`이 뺀다, FR-10·NFR-2). */
          ...(component ? { component } : {}),
          ...(fallbackFrom ? { fallbackFrom } : {}),
          ...(extras.instanceCount ? { instanceCount: extras.instanceCount } : {}),
          ...(styleProps ? { styleProps } : {}),
          ...(token ? { token } : {}),
          ...(pseudoState !== undefined ? { pseudoState } : {}),
          ...(cssContext !== undefined ? { cssContext } : {}),
          selectorHint: selectorHint(target),
          property,
          // 적용 전에 읽는다(이 요소의 원래 값 판정에도 쓴다). 같은 key의 연속 편집이면 recordChange가 최초 값을 유지한다.
          before,
          after: value,
          pageUrl: location.href,
          viewport,
          createdAt: new Date().toISOString(),
          stale: false,
        };
        // 요소가 자기 원래 값으로 돌아오면 그 요소만 원복하고, 모든 요소가 원래 값이면 항목을 지운다(D-2).
        next = this.#tracker.edit(next, target, change);
      } finally {
        if (suspendedRemove) this.#contentTracker.reapplyRemove(target as ContentElement);
      }
      if (extras.props !== undefined) this.#changeProps.set(changeKey(change), extras.props);
    }
    const label = pseudoState ? `${property} (${pseudoState}): ${value}` : `${property}: ${value}`;
    this.#panel.setStatus(
      'info',
      targets.length === 1 ? `${label} 적용` : `${label} 적용 (${targets.length}개 요소)`,
    );
    this.#setLog(next);
    // display는 레이아웃 필드 구성을 바꾸므로 편집기를 다시 그린다(FR-6·FR-8).
    if (property === 'display') this.#renderEditor();
  }

  /** 텍스트 직접 편집(input 이벤트마다 호출, 포커스·커서 유지를 위해 #renderEditor를 호출하지 않는다). */
  #editText(value: string): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 편집할 수 없습니다. 응답 후 다시 입력하세요.');
      this.#renderEditor();
      return;
    }
    const el = this.#selected;
    if (!el) return;
    if (!el.isConnected) {
      this.#panel.setStatus('error', '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.');
      return;
    }
    if (!isStyled(el)) {
      this.#panel.setStatus('error', '이 요소는 텍스트를 편집할 수 없습니다.');
      return;
    }
    this.#resumePreviewIfNeeded();
    const { source, component, fallbackFrom } = this.#resolveChangeSource(el);
    const before = el.textContent ?? '';
    const change: LocalTextContentChange = {
      id: newId(),
      kind: 'text',
      source,
      ...(component ? { component } : {}),
      ...(fallbackFrom ? { fallbackFrom } : {}),
      selectorHint: selectorHint(el),
      before,
      after: value,
      diff: wordDiff(before, value),
      pageUrl: location.href,
      viewport: currentViewport(window.innerWidth),
      createdAt: new Date().toISOString(),
      stale: false,
    };
    const next = this.#contentTracker.editText(this.#contentLog, el as ContentElement, change);
    this.#setContentLog(next);
  }

  /** 선택 요소 삭제(숨김 미리보기, INT-019 FR-4·E-8). */
  #removeElement(): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 삭제할 수 없습니다. 응답 후 다시 시도하세요.');
      return;
    }
    const el = this.#selected;
    if (!el) return;
    if (!el.isConnected) {
      this.#panel.setStatus('error', '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.');
      return;
    }
    if (!isStyled(el)) {
      this.#panel.setStatus('error', '이 요소는 삭제 미리보기를 적용할 수 없습니다.');
      return;
    }
    this.#resumePreviewIfNeeded();
    if (this.#contentTracker.isRemoved(el as ContentElement)) return;
    const { source, component, fallbackFrom } = this.#resolveChangeSource(el);
    const change: LocalRemoveContentChange = {
      id: newId(),
      kind: 'remove',
      source,
      ...(component ? { component } : {}),
      ...(fallbackFrom ? { fallbackFrom } : {}),
      selectorHint: selectorHint(el),
      tag: el.tagName.toLowerCase(),
      textPreview: previewTextOf(el as ContentElement),
      pageUrl: location.href,
      viewport: currentViewport(window.innerWidth),
      createdAt: new Date().toISOString(),
      stale: false,
    };
    const next = this.#contentTracker.removeElement(this.#contentLog, el as ContentElement, change);
    this.#panel.setStatus('info', `요소 삭제 미리보기 적용: <${change.tag}>`);
    this.#setContentLog(next);
    this.#renderEditor();
  }

  #revert(id: string): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 되돌릴 수 없습니다. 응답 후 다시 시도하세요.');
      return;
    }
    const target = this.#log.find((c) => c.id === id);
    const next = this.#tracker.revert(this.#log, id);
    if (next === this.#log) return;
    // E-7: display CSS 변경 되돌리기 후 삭제 추적 중인 모든 요소의 숨김을 다시 적용한다(원본 보기 중에는 건너뜀).
    if (target?.property === 'display' && !this.#previewSuspended) this.#contentTracker.reapplyAllRemoved();
    this.#setLog(next);
    this.#renderEditor();
  }

  #revertContent(id: string): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 되돌릴 수 없습니다. 응답 후 다시 시도하세요.');
      return;
    }
    const next = this.#contentTracker.revert(this.#contentLog, id);
    if (next === this.#contentLog) return;
    this.#setContentLog(next);
    this.#renderEditor();
  }

  #revertAll(): void {
    if (this.#isSending) {
      this.#panel.setStatus('error', '전송 중에는 되돌릴 수 없습니다. 응답 후 다시 시도하세요.');
      return;
    }
    // E-7: 삭제 숨김을 먼저 원복한 뒤 CSS 인라인을 원복해야 원본 display가 보장된다.
    this.#setContentLog(this.#contentTracker.revertAll(this.#contentLog));
    this.#setLog(this.#tracker.revertAll(this.#log));
    this.#renderEditor();
  }

  /** 편집한 요소가 문서에서 분리되면 해당 항목을 stale로 표시한다(E-6·HMR·INT-019 E-4·INT-021 E-4). */
  #checkDetached(): void {
    if (this.#disposed) return;
    const activePseudo = this.#pseudo.getActive();
    if (activePseudo && !activePseudo.element.isConnected) {
      this.#clearPseudo();
    }
    const pruned = pruneSelection(this.#multi, (item) => item.isConnected);
    if (pruned !== this.#multi) {
      const prevAnchor = this.#selected;
      this.#multi = pruned;
      this.#multiNotice = undefined;
      this.#syncMultiChange(prevAnchor);
    }
    const next = this.#tracker.pruneDetached(this.#log);
    const nextContent = this.#contentTracker.pruneDetached(this.#contentLog);
    if (next === this.#log && nextContent === this.#contentLog) return;
    if (next !== this.#log) this.#setLog(next);
    if (nextContent !== this.#contentLog) this.#setContentLog(nextContent);
    this.#panel.setStatus('info', '편집한 요소가 페이지에서 교체되었습니다(새로고침·HMR). 변경 내역은 유지되지만 페이지 표시가 사라졌을 수 있습니다.');
  }

  /** 원본 보기 중 새 편집·전송 시 자동으로 변경 보기로 복귀한다(INT-025 §10 Q1). */
  #resumePreviewIfNeeded(): void {
    if (!this.#previewSuspended) return;
    this.#previewSuspended = false;
    // E-7: 스타일 인라인 재적용 후 텍스트·삭제 숨김을 재적용해야 state.prev가 오염되지 않는다.
    this.#tracker.resumePreview();
    this.#contentTracker.resumeAll();
  }

  /** 변경 내역이 0건이 되면 원본 보기 상태를 해제한다(INT-025 FR-6·E-4). */
  #resetPreviewIfEmpty(): void {
    if (!this.#previewSuspended) return;
    if (this.#log.length === 0 && this.#contentLog.length === 0) {
      this.#previewSuspended = false;
      this.#tracker.resumePreview();
      this.#contentTracker.resumeAll();
    }
  }

  /** 변경 내역을 유지한 채 모든 미전송 미리보기를 일괄 해제/재적용한다(INT-025 FR-1·FR-2). */
  #togglePreview(): void {
    if (this.#isSending) return;
    if (this.#log.length === 0 && this.#contentLog.length === 0) return;
    if (this.#previewSuspended) {
      this.#previewSuspended = false;
      // E-7: 변경 보기(재적용) — 스타일 인라인 재적용 → 텍스트·삭제 숨김 재적용
      this.#tracker.resumePreview();
      this.#contentTracker.resumeAll();
      this.#panel.setStatus('info', '변경 미리보기를 다시 적용했습니다.');
    } else {
      this.#previewSuspended = true;
      // E-7: 원본 보기(일시 해제) — 삭제 숨김·텍스트 원복 → 스타일 인라인 해제
      this.#contentTracker.suspendAll();
      this.#tracker.suspendPreview();
      this.#panel.setStatus('info', '원본 보기 중입니다. 변경 내역은 유지됩니다.');
    }
    this.#renderChanges();
    this.#renderEditor();
  }

  /** 현재 미전송 변경 내역을 JSON 또는 CSS 파일로 다운로드한다(INT-025 FR-3~5). */
  #exportChanges(format: ExportFormat): void {
    if (this.#log.length === 0 && this.#contentLog.length === 0) return;
    const meta = { pageUrl: location.href };
    const filename = buildExportFilename(format);
    if (format === 'json') {
      const content = serializeChangesJson(this.#log, this.#contentLog, meta);
      triggerBlobDownload(content, 'application/json;charset=utf-8', filename);
    } else {
      const content = serializeChangesCss(this.#log, this.#contentLog, meta);
      triggerBlobDownload(content, 'text/css;charset=utf-8', filename);
    }
    this.#panel.setStatus('info', `변경 내역을 ${filename}로 내보냈습니다.`);
  }

  #setLog(next: LocalChange[], diff: LogDiff = diffLog(this.#log, next)): void {
    this.#log = next;
    this.#resetPreviewIfEmpty();
    this.#renderChanges();
    this.#panel.refreshCopy();
    this.#sync.save(diff).catch((error: unknown) =>
      this.#panel.setStatus('error', `변경 내역을 저장하지 못했습니다: ${errorMessage(error)}`),
    );
  }

  #setContentLog(next: LocalContentChange[], diff: LogDiff = diffContentLog(this.#contentLog, next)): void {
    this.#contentLog = next;
    this.#resetPreviewIfEmpty();
    this.#renderChanges();
    this.#panel.refreshCopy();
    this.#contentSync.save(diff).catch((error: unknown) =>
      this.#panel.setStatus('error', `텍스트·삭제 변경 내역을 저장하지 못했습니다: ${errorMessage(error)}`),
    );
  }

  #renderControls(): void {
    this.#renderEditor();
    this.#renderChanges();
    this.#renderVerify();
    this.#panel.refreshVerify();
  }

  #renderEditor(): void {
    const el = this.#selected;
    let values: Record<string, string> | null = null;
    let authored: Record<string, string | null> | undefined;
    const styled = el?.isConnected && isStyled(el) ? el : null;
    if (styled) {
      const cs = getComputedStyle(styled);
      values = Object.fromEntries(EDITABLE_PROPERTIES.map(({ name }) => [name, cs.getPropertyValue(name)]));
      authored = readAuthoredMap(styled, NON_SELECT_PROPERTIES);
      const activePseudo = this.#pseudo.getActive();
      if (activePseudo && activePseudo.element === styled && this.#pseudoAuthored) {
        for (const [prop, val] of this.#pseudoAuthored) authored[prop] = val;
      }
    }
    const loadTokens = styled
      ? () => {
          const { names, capped } = collectTokenNames([...document.styleSheets, ...document.adoptedStyleSheets]);
          return { tokens: resolveTokens(styled, names), capped };
        }
      : undefined;
    const content = styled
      ? {
          text: inspectTextEditability(styled as ContentElement),
          removed: this.#contentTracker.isRemoved(styled as ContentElement),
        }
      : undefined;
    renderEditor(
      this.#panel.editorSlot,
      values,
      {
        onEdit: (property, value) => this.#edit(property, value),
        onEditText: (value) => this.#editText(value),
        onRemove: () => this.#removeElement(),
      },
      this.#isSending,
      { authored, loadTokens, content },
    );
  }

  #renderChanges(): void {
    renderChanges(
      this.#panel.changesSlot,
      this.#log,
      {
        onRevert: (id) => this.#revert(id),
        onRevertAll: () => this.#revertAll(),
        onRevertContent: (id) => this.#revertContent(id),
        onTogglePreview: () => this.#togglePreview(),
        onExport: (format) => this.#exportChanges(format),
      },
      this.#isSending,
      this.#contentLog,
      this.#previewSuspended,
      this.#sentStatusSummary,
    );
  }

  /** 서버 `/status` 1회 조회 및 5초 폴링 제어(FR-10·FR-11·FR-12·E-11). 실패는 UI에 표시하지 않는다. */
  async #pollStatusOnce(): Promise<void> {
    if (this.#disposed || this.#statusPollInFlight) return;
    if (this.#sentChangeIds.size === 0 && !this.#comments.some((c) => c.send === 'sent')) {
      this.#stopStatusPoll();
      return;
    }
    this.#statusPollInFlight = true;
    const trackedSnapshot = new Set(this.#sentChangeIds);
    try {
      const result = await this.#panel.fetchStatus();
      if (this.#disposed) return;
      if (result.ok) {
        if (trackedSnapshot.size > 0 || this.#sentChangeIds.size > 0) {
          const { nextIds, summary } = reconcileSentChangeStatus(trackedSnapshot, result.status);
          for (const id of this.#sentChangeIds) {
            if (!trackedSnapshot.has(id)) {
              nextIds.add(id);
              summary.pending += 1;
            }
          }
          this.#sentChangeIds = nextIds;
          this.#sentStatusSummary = nextIds.size > 0 ? summary : null;
          this.#renderChanges();
        }
        const merged = mergeCommentServerStatus(this.#comments, result.status.comments);
        if (merged.changed) {
          this.#comments = merged.list;
          this.#renderComments();
          this.#saveComments();
        }
      }
      this.#syncStatusPollTimer();
    } finally {
      this.#statusPollInFlight = false;
    }
  }

  #syncStatusPollTimer(): void {
    if (this.#disposed) {
      this.#stopStatusPoll();
      return;
    }
    const keepPolling = shouldContinueStatusPoll(
      this.#sentStatusSummary,
      this.#comments,
      this.#sentChangeIds.size,
    );
    if (keepPolling) {
      if (this.#statusPollTimer === null) {
        this.#statusPollTimer = setInterval(() => {
          void this.#pollStatusOnce();
        }, STATUS_POLL_INTERVAL_MS);
      }
    } else {
      this.#stopStatusPoll();
    }
  }

  #stopStatusPoll(): void {
    if (this.#statusPollTimer !== null) {
      clearInterval(this.#statusPollTimer);
      this.#statusPollTimer = null;
    }
  }

  #renderVerify(): void {
    renderVerify(this.#panel.verifySlot, this.#verify);
  }

  /** 코멘트 작성(FR-1·FR-2·E-1·E-7). 작성 즉시 전송을 시작한다(FR-3·D-S2). */
  async #submitComment(body: string): Promise<void> {
    // 런타임 정보를 기다리는 동안(최대 300ms) 같은 코멘트가 두 번 등록되지 않게 막는다.
    if (this.#disposed || this.#submittingComment) return;
    this.#submittingComment = true;
    this.#renderCommentForm();
    try {
      await this.#submitCommentOnce(body);
    } finally {
      this.#submittingComment = false;
      if (!this.#disposed) this.#renderCommentForm();
    }
  }

  async #submitCommentOnce(body: string): Promise<void> {
    if (this.#disposed) return;
    const el = this.#selected;
    if (!el) {
      this.#panel.setStatus('error', '코멘트를 남길 요소를 먼저 선택하세요.');
      this.#renderCommentForm();
      return;
    }
    if (!el.isConnected) {
      this.#panel.setStatus('error', '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.');
      this.#renderCommentForm();
      return;
    }
    const text = body.trim();
    if (text.length === 0 || text.length > COMMENT_BODY_MAX) {
      this.#panel.setStatus('error', `코멘트는 1~${COMMENT_BODY_MAX}자여야 합니다.`);
      this.#renderCommentForm();
      return;
    }
    const located = locate(el);
    const runtime = located === null ? await this.#ensureRuntime(el) : null;
    if (this.#disposed || this.#selected !== el) return;

    const runtimeSource = located === null ? runtimeSourceRefOf(runtime) : null;
    // 런타임 위치만 있으면 그 위치로 채우고 라인 정확도는 component.precision에 남긴다(Q2(a)).
    const source = located
      ? { ...located.location, inherited: located.inherited }
      : runtimeSource
        ? { ...runtimeSourceLocation(runtimeSource), inherited: false }
        : null;
    if (!source) {
      // E-1: 플러그인 위치도 런타임 위치도 없으면 고정 기준을 잃으므로 작성을 막는다(FR-8).
      this.#panel.setStatus(
        'error',
        '소스 위치 없음: 이 요소와 조상에 data-domirror 속성이 없고 React 런타임에서도 컴포넌트 위치를 찾지 못했습니다(React dev 빌드에서만 찾을 수 있습니다).',
      );
      this.#renderCommentForm();
      return;
    }
    const component = runtime?.info;
    const comment: LocalComment = {
      id: newId(),
      source,
      selectorHint: selectorHint(el),
      pageUrl: location.href,
      body: text,
      createdAt: new Date().toISOString(),
      ...(component ? { component } : {}),
      send: 'pending',
    };
    this.#commentForm.clear();
    // 작성 시 선택한 요소를 핀 위치로 고정한다(E-2).
    this.#commentAnchors.set(comment.id, el);
    this.#setComments(addComment(this.#comments, comment));
    this.#panel.setStatus('info', `코멘트를 추가했습니다: ${preview(text)}`);
    void this.#panel.sendComments([comment.id]);
  }

  #setComments(next: LocalComment[]): void {
    this.#comments = next;
    this.#renderComments();
    this.#renderCommentForm();
    this.#saveComments();
  }

  #saveComments(): void {
    const snapshot = this.#comments;
    this.#saveQueue = this.#saveQueue
      .then(() => saveComments(this.#origin, snapshot))
      .catch((error: unknown) => {
        this.#panel.setStatus('error', `코멘트를 저장하지 못했습니다: ${errorMessage(error)}`);
      });
  }

  /** 현재 페이지 코멘트 목록(FR-7·E-2·E-4·E-9)과 핀 집합을 갱신한다. */
  #renderComments(): void {
    if (this.#disposed) return;
    const page = commentsForPage(this.#comments, location.href);
    const items: CommentListItem[] = page.map((c, index) => ({
      id: c.id,
      number: index + 1,
      where: c.component?.definition?.precision === 'line-unverified'
        ? `${formatSourceLocation(c.source)} (${LINE_UNVERIFIED})`
        : formatSourceLocation(c.source),
      inherited: c.source.inherited,
      preview: preview(c.body),
      // 플러그인 위치가 없는 런타임 코멘트만 셀렉터 힌트로 재탐색한다(Q3(a)).
      missing: resolveCommentTarget(c) === null,
      sameSource: countSameSource(formatSourceLocation(c.source)),
      send: c.send,
      error: c.error,
      serverStatus: c.serverStatus,
    }));
    renderCommentList(this.#commentList, items, { onResend: (id) => void this.#panel.sendComments([id]) });
    this.#pins.update(page, this.#commentAnchors);
  }

  /** 선택·전송 상태로 작성 가능 여부를 정한다(FR-1·E-1·E-7). */
  #renderCommentForm(): void {
    if (this.#disposed) return;
    const el = this.#selected;
    const sending = this.#comments.some((c) => c.send === 'sending') || this.#submittingComment;
    if (!el) {
      this.#commentForm.setState({ canSubmit: false, hint: '페이지에서 요소를 클릭해 선택하면 코멘트를 남길 수 있습니다.' });
      return;
    }
    if (!el.isConnected) {
      this.#commentForm.setState({ canSubmit: false, hint: '선택한 요소가 페이지에서 사라졌습니다. 다시 선택하세요.' });
      return;
    }
    if (!locate(el) && !this.#runtimeHasSource()) {
      this.#commentForm.setState({
        canSubmit: false,
        hint: '소스 위치 없음: data-domirror 속성이나 React 런타임 위치가 있는 요소를 선택해야 코멘트를 남길 수 있습니다(React dev 빌드에서만 런타임 위치를 찾을 수 있습니다).',
      });
      return;
    }
    this.#commentForm.setState({ canSubmit: true, disabled: sending, hint: sending ? '코멘트 전송 중…' : undefined });
  }
}

let panel: Panel | null = null;
let picker: Picker | null = null;
let session: EditSession | null = null;
let measure: MeasureOverlay | null = null;
let explodedView: ExplodedView | null = null;
let treeView: TreeView | null = null;
let treeHoverTimer: ReturnType<typeof setTimeout> | undefined;
let hoveredTreeNodeId: string | null = null;
let treeClickSourceNodeId: string | null = null;
let treeClickSourceEl: Element | null = null;
let treeRefreshSeq = 0;

const TREE_HOVER_DEBOUNCE_MS = 30;

async function refreshComponentTree(selectedEl?: Element | null): Promise<void> {
  const currentPanel = panel;
  if (!currentPanel) return;
  treeRefreshSeq += 1;
  const seq = treeRefreshSeq;
  treeView?.setLoading(true);
  const snapshot = await requestComponentTree(selectedEl);
  if (!panel || panel !== currentPanel || seq !== treeRefreshSeq) return;
  treeView?.setLoading(false);
  if (!snapshot || !snapshot.supported) {
    currentPanel.setTreeTabEnabled(false, 'React 컴포넌트 트리를 감지하지 못해 비활성화되었습니다');
    return;
  }
  currentPanel.setTreeTabEnabled(true);
  treeView?.setSnapshot(snapshot);
}

function activate(): void {
  if (panel) return;
  // 이전 인스턴스가 정리되지 못하고 남긴 호스트가 있으면 제거한다.
  for (const stale of document.querySelectorAll(HOST_TAG)) stale.remove();
  // 패널의 전송 버튼은 세션이 만들어진 뒤에만 눌릴 수 있다(같은 동기 구간에서 생성).
  const currentPanel = createPanel({
    collect: () => current.collect(),
    onSent: (changes, contentChanges) => current.onSent(changes, contentChanges),
    onSendEnd: () => current.onSendEnd(),
    verifySent: (read) => current.verifySent(read),
    canVerify: () => current.canVerify(),
    selectionPromptInput: () => current.selectionPromptInput(),
    changesPromptInput: () => current.changesPromptInput(),
    copyState: () => current.copyState(),
    onToggleExploded: () => {
      if (!explodedView) return;
      if (explodedView.isOpen()) explodedView.close();
      else void explodedView.open();
    },
    onRootChange: (raw) => current.onRootChange(raw),
    comments: {
      beginSend: (ids) => current.beginCommentSend(ids),
      finishSend: (ids, result) => current.finishCommentSend(ids, result),
    },
  });
  const current = new EditSession(currentPanel, {
    onRuntimeSynced: (el) => {
      if (treeClickSourceEl === el && treeClickSourceNodeId !== null) {
        const clickedId = treeClickSourceNodeId;
        treeClickSourceEl = null;
        treeClickSourceNodeId = null;
        treeView?.selectNode(clickedId);
        return;
      }
      treeClickSourceEl = null;
      treeClickSourceNodeId = null;
      void refreshComponentTree(el);
    },
  });
  panel = currentPanel;
  session = current;
  // 세션이 만들어진 뒤에만 핸들러(current)를 부를 수 있다(생성자에서 부르면 TDZ).
  currentPanel.refreshCopy();
  document.documentElement.append(currentPanel.host);
  const isOwn = (target: EventTarget | null): boolean => target instanceof Node && currentPanel.host.contains(target);
  const currentMeasure = createMeasureOverlay({ overlayRoot: currentPanel.shadow, controls: currentPanel.measureSlot, isOwn });
  measure = currentMeasure;
  picker = createPicker((el) => current.select(el), {
    overlayRoot: currentPanel.shadow,
    isOwn,
    onBlocked: (reason) => current.blocked(reason),
    onAltPick: (el) => currentMeasure.handleAltPick(el),
    onMultiPick: (el) => current.toggle(el),
  });
  treeView = createTreeView(currentPanel.treeSlot, {
    onHover: (node) => {
      clearTimeout(treeHoverTimer);
      treeHoverTimer = undefined;
      if (!node || !node.hasDom) {
        hoveredTreeNodeId = null;
        picker?.highlight(null);
        return;
      }
      hoveredTreeNodeId = node.id;
      treeHoverTimer = setTimeout(() => {
        treeHoverTimer = undefined;
        void resolveTreeNodeElement(node.id).then((res) => {
          if (!panel || hoveredTreeNodeId !== node.id) return;
          picker?.highlight(res.element, res.element ? node.name : undefined);
        });
      }, TREE_HOVER_DEBOUNCE_MS);
    },
    onSelect: (node) => {
      if (treeHoverTimer !== undefined) {
        clearTimeout(treeHoverTimer);
        treeHoverTimer = undefined;
      }
      hoveredTreeNodeId = null;
      picker?.highlight(null);
      if (!node.hasDom) return;
      void resolveTreeNodeElement(node.id).then((res) => {
        if (!panel || !session) return;
        if (res.element) {
          picker?.highlight(null);
          treeClickSourceEl = res.element;
          treeClickSourceNodeId = node.id;
          treeView?.selectNode(node.id);
          session.select(res.element);
          return;
        }
        if (res.reason === 'cancelled') return;
        if (res.reason === 'stale-snapshot' || res.reason === 'disconnected') {
          currentPanel.setStatus('info', '컴포넌트 트리가 변경되어 최신 상태로 새로고침합니다.');
          void refreshComponentTree(session.selectedElement());
        } else if (res.reason === 'blocked') {
          currentPanel.setStatus('info', '최상위 문서(html/body) 또는 프레임 요소는 선택할 수 없습니다.');
        } else {
          currentPanel.setStatus('info', '이 컴포넌트에 연결된 DOM 요소를 찾을 수 없습니다.');
        }
      });
    },
    onRefresh: () => {
      void refreshComponentTree(current.selectedElement());
    },
  });
  explodedView = createExplodedView({
    overlayRoot: currentPanel.shadow,
    collectLayers: async () => {
      const [fiberSnapshot, root] = await Promise.all([requestLayerSnapshot(), current.resolveProjectRoot()]);
      if (fiberSnapshot && fiberSnapshot.layers.length > 0) return normalizeLayerSnapshot(fiberSnapshot, root);
      return collectDomFallbackLayers(document, {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        isExcluded: (el) => el === currentPanel.host || el.tagName.toUpperCase() === HOST_TAG.toUpperCase(),
      });
    },
    getSelectedElement: () => current.selectedElement(),
    onOpenChange: (open) => {
      currentPanel.setExplodedActive(open);
      if (open) picker?.stop();
      else picker?.start();
    },
    onPickElement: (el) => {
      explodedView?.close();
      current.select(el);
    },
    onBlockedOrMissing: (msg) => currentPanel.setStatus('info', msg),
  });
  picker.start();
  void refreshComponentTree();
}

function deactivate(): void {
  cancelTreeRequests();
  clearComponentTreeCache();
  clearTimeout(treeHoverTimer);
  treeHoverTimer = undefined;
  hoveredTreeNodeId = null;
  treeClickSourceEl = null;
  treeClickSourceNodeId = null;
  treeRefreshSeq += 1;
  picker?.highlight(null);
  treeView?.dispose();
  treeView = null;
  cancelLayerSnapshotRequest();
  explodedView?.dispose();
  explodedView = null;
  picker?.stop();
  picker = null;
  measure?.dispose();
  measure = null;
  session?.dispose();
  session = null;
  panel?.dispose();
  panel = null;
}

function onMessage(message: unknown, sender: chrome.runtime.MessageSender, sendResponse: () => void): void {
  if (sender.id !== chrome.runtime.id) return;
  if ((message as { type?: unknown } | null)?.type !== 'domirror:toggle') return;
  if (panel) deactivate();
  else activate();
  sendResponse();
}

const globals = globalThis as typeof globalThis & { [INSTANCE_KEY]?: () => void };
try {
  globals[INSTANCE_KEY]?.();
} catch {
  // 무효화된 이전 컨텍스트의 정리 실패는 무시하고 새 인스턴스로 대체한다.
}
globals[INSTANCE_KEY] = () => {
  deactivate();
  chrome.runtime.onMessage.removeListener(onMessage);
};

chrome.runtime.onMessage.addListener(onMessage);
activate();
